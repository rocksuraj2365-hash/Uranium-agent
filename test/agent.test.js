import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { makeTempDir, makeTestConfig, makeMockProvider, toolCall, textMessage } from './helpers.js';
import { SessionStore } from '../src/sessions.js';
import {
  createAgent,
  PENDING,
  trimMessages,
  truncateToolResult,
  previewToolArgs,
  summarizeToolResult,
} from '../src/agent.js';

function setup({ script = [], env = {}, files = {} } = {}) {
  const root = makeTempDir();
  for (const [rel, content] of Object.entries(files)) {
    const abs = path.join(root, rel);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, content);
  }
  const config = makeTestConfig(root, env);
  const store = new SessionStore(config.sessionsDir);
  const provider = makeMockProvider(script);
  const agent = createAgent({ config, provider, store });
  return { root, config, store, provider, agent };
}

test('simple text reply is returned and the session is persisted', async () => {
  const { agent, store } = setup({ script: [textMessage('Namaste! Kya kaam hai?')] });
  const res = await agent.run(null, 'hello');
  assert.equal(res.status, 'done');
  assert.equal(res.reply, 'Namaste! Kya kaam hai?');
  assert.ok(res.sessionId);
  const saved = store.get(res.sessionId);
  assert.equal(saved.messages.length, 2);
  assert.equal(saved.messages[0].role, 'user');
  assert.equal(saved.messages[1].role, 'assistant');
  assert.equal(saved.title, 'hello');
});

test('agent sends system prompt + tools and executes a read_file tool call', async () => {
  const { agent, provider, root } = setup({
    script: [toolCall('read_file', { path: 'hello.txt' }), textMessage('File me "hi there" likha hai.')],
    files: { 'hello.txt': 'hi there\n' },
  });
  const res = await agent.run(null, 'read hello.txt');
  assert.equal(res.status, 'done');
  assert.equal(res.reply, 'File me "hi there" likha hai.');
  assert.equal(provider.calls.length, 2);

  const first = provider.calls[0];
  assert.equal(first.messages[0].role, 'system');
  assert.match(first.messages[0].content, /Uranium/);
  assert.match(first.messages[0].content, new RegExp(root.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  assert.ok(first.tools.some((t) => t.function.name === 'bash'));

  const toolMsg = provider.calls[1].messages.find((m) => m.role === 'tool');
  assert.match(toolMsg.content, /hi there/);
  assert.equal(res.session.messages.filter((m) => m.role === 'tool').length, 1);
});

test('write_file and edit_file tools run and change workspace files', async () => {
  const { agent, root } = setup({
    script: [
      toolCall('write_file', { path: 'out/notes.md', content: 'alpha\nbeta\n' }),
      toolCall('edit_file', { path: 'out/notes.md', old_text: 'beta', new_text: 'gamma' }),
      textMessage('Done'),
    ],
  });
  const res = await agent.run(null, 'make notes');
  assert.equal(res.status, 'done');
  assert.equal(fs.readFileSync(path.join(root, 'out', 'notes.md'), 'utf8'), 'alpha\ngamma\n');
});

test('file tools cannot escape the workspace through the agent loop', async () => {
  const { agent, root } = setup({
    script: [toolCall('read_file', { path: '../outside-secret.txt' }), textMessage('Blocked')],
  });
  const outside = path.join(path.dirname(root), 'outside-secret.txt');
  fs.writeFileSync(outside, 'top secret');
  try {
    const res = await agent.run(null, 'read outside');
    assert.equal(res.status, 'done');
    const toolMsg = res.session.messages.find((m) => m.role === 'tool');
    assert.match(toolMsg.content, /^Error:.*outside the workspace root/);
    assert.ok(!toolMsg.content.includes('top secret'));
  } finally {
    fs.rmSync(outside, { force: true });
  }
});

test('risky bash pauses for approval; denying skips execution and tells the model', async () => {
  const { agent, provider, root, store } = setup({
    script: [toolCall('bash', { command: 'rm -f victim.txt' }), textMessage('Okay, nahi karunga.')],
    files: { 'victim.txt': 'keep me' },
  });
  const first = await agent.run(null, 'delete victim.txt');
  assert.equal(first.status, PENDING);
  assert.equal(first.approval.name, 'bash');
  assert.equal(first.approval.args.command, 'rm -f victim.txt');
  assert.ok(first.approval.reasons.length > 0);
  assert.ok(fs.existsSync(path.join(root, 'victim.txt')), 'file must not be deleted before approval');
  assert.equal(provider.calls.length, 1, 'provider must not be called again while waiting for approval');

  // Pending state is persisted so the server can resume after a restart.
  const saved = store.get(first.sessionId);
  assert.equal(saved.pending.id, first.approval.id);

  const second = await agent.resume(first.sessionId, { approvalId: first.approval.id, approved: false });
  assert.equal(second.status, 'done');
  assert.equal(second.reply, 'Okay, nahi karunga.');
  assert.ok(fs.existsSync(path.join(root, 'victim.txt')));
  const toolMsg = provider.calls[1].messages.find((m) => m.role === 'tool');
  assert.match(toolMsg.content, /User denied this action/);
  assert.equal(store.get(first.sessionId).pending, null);
});

test('approving a risky bash command executes it and continues the loop', async () => {
  const { agent, root } = setup({
    script: [toolCall('bash', { command: 'rm -f victim.txt' }), textMessage('Deleted.')],
    files: { 'victim.txt': 'bye' },
  });
  const first = await agent.run(null, 'delete victim.txt');
  assert.equal(first.status, PENDING);
  const second = await agent.resume(first.sessionId, { approvalId: first.approval.id, approved: true });
  assert.equal(second.status, 'done');
  assert.equal(second.reply, 'Deleted.');
  assert.equal(fs.existsSync(path.join(root, 'victim.txt')), false);
  const toolMsg = second.session.messages.find((m) => m.role === 'tool');
  assert.match(toolMsg.content, /exit_code: 0/);
});

test('AUTO_APPROVE=1 runs risky bash commands without pausing', async () => {
  const { agent, root } = setup({
    script: [toolCall('bash', { command: 'rm -f victim.txt' }), textMessage('Deleted.')],
    files: { 'victim.txt': 'bye' },
    env: { AUTO_APPROVE: '1' },
  });
  const res = await agent.run(null, 'delete victim.txt');
  assert.equal(res.status, 'done');
  assert.equal(fs.existsSync(path.join(root, 'victim.txt')), false);
});

test('non-risky bash runs immediately without approval', async () => {
  const { agent } = setup({
    script: [toolCall('bash', { command: 'echo safe-output' }), textMessage('Ran it.')],
  });
  const res = await agent.run(null, 'echo something');
  assert.equal(res.status, 'done');
  const toolMsg = res.session.messages.find((m) => m.role === 'tool');
  assert.match(toolMsg.content, /safe-output/);
});

test('multiple tool calls in one turn: approval pauses in the middle and resume finishes the rest', async () => {
  const multi = {
    role: 'assistant',
    content: '',
    tool_calls: [
      { id: 'call_read', type: 'function', function: { name: 'read_file', arguments: '{"path":"a.txt"}' } },
      { id: 'call_rm', type: 'function', function: { name: 'bash', arguments: '{"command":"rm -f b.txt"}' } },
      { id: 'call_list', type: 'function', function: { name: 'list_dir', arguments: '{}' } },
    ],
  };
  const { agent, provider, root } = setup({
    script: [multi, textMessage('All done.')],
    files: { 'a.txt': 'AAA', 'b.txt': 'BBB' },
  });
  const first = await agent.run(null, 'do three things');
  assert.equal(first.status, PENDING);
  // read_file ran before the pause; rm and list_dir did not.
  assert.equal(first.session.messages.filter((m) => m.role === 'tool').length, 1);
  assert.ok(fs.existsSync(path.join(root, 'b.txt')));

  const second = await agent.resume(first.sessionId, { approvalId: first.approval.id, approved: true });
  assert.equal(second.status, 'done');
  assert.equal(fs.existsSync(path.join(root, 'b.txt')), false);
  // After the resume, the remaining tool call runs and the next model call sees all three results.
  assert.equal(provider.calls.length, 2);
  const toolMsgs = provider.calls[1].messages.filter((m) => m.role === 'tool');
  assert.deepEqual(toolMsgs.map((m) => m.tool_call_id), ['call_read', 'call_rm', 'call_list']);
  assert.equal(second.session.messages.filter((m) => m.role === 'tool').length, 3);
  assert.match(toolMsgs[0].content, /AAA/);
  assert.match(toolMsgs[1].content, /exit_code: 0/);
  assert.match(toolMsgs[2].content, /a\.txt/);
});

test('two approvals in one turn pause twice', async () => {
  const { agent, root } = setup({
    script: [
      toolCall('bash', { command: 'rm -f one.txt' }),
      toolCall('bash', { command: 'rm -f two.txt' }),
      textMessage('Both gone.'),
    ],
    files: { 'one.txt': '1', 'two.txt': '2' },
  });
  const first = await agent.run(null, 'remove both');
  assert.equal(first.status, PENDING);
  const second = await agent.resume(first.sessionId, { approvalId: first.approval.id, approved: true });
  assert.equal(second.status, PENDING);
  assert.equal(second.approval.args.command, 'rm -f two.txt');
  assert.ok(fs.existsSync(path.join(root, 'two.txt')));
  const third = await agent.resume(first.sessionId, { approvalId: second.approval.id, approved: true });
  assert.equal(third.status, 'done');
  assert.equal(fs.existsSync(path.join(root, 'one.txt')), false);
  assert.equal(fs.existsSync(path.join(root, 'two.txt')), false);
});

test('resume rejects a wrong approval id and a missing pending request', async () => {
  const { agent } = setup({
    script: [toolCall('bash', { command: 'rm -f x.txt' }), textMessage('ok')],
  });
  const first = await agent.run(null, 'go');
  await assert.rejects(
    () => agent.resume(first.sessionId, { approvalId: 'apr-wrong', approved: true }),
    /does not match/
  );
  const ok = await agent.resume(first.sessionId, { approvalId: first.approval.id, approved: false });
  assert.equal(ok.status, 'done');
  await assert.rejects(() => agent.resume(first.sessionId, { approved: true }), /No pending approval/);
});

test('a session with a pending approval refuses new messages until resolved', async () => {
  const { agent } = setup({
    script: [toolCall('bash', { command: 'rm -f x.txt' }), textMessage('ok')],
  });
  const first = await agent.run(null, 'go');
  await assert.rejects(() => agent.run(first.sessionId, 'another message'), /pending approval/);
  await agent.resume(first.sessionId, { approvalId: first.approval.id, approved: false });
  // Now a new turn works again (script has one message left -> reuse fresh provider not needed).
});

test('spawn_subagent runs a child agent with its own prompt and returns its answer', async () => {
  const script = [
    toolCall('spawn_subagent', { task: 'Find the answer in a.txt', context: 'It is a small file.' }),
    // child call: system prompt is in subagent mode
    textMessage('Subagent says: the answer is 42.'),
    textMessage('Parent final: 42 mil gaya.'),
  ];
  const { agent, provider } = setup({ script, files: { 'a.txt': '42' } });
  const res = await agent.run(null, 'use a subagent');
  assert.equal(res.status, 'done');
  assert.equal(res.reply, 'Parent final: 42 mil gaya.');
  assert.equal(provider.calls.length, 3);

  const childCall = provider.calls[1];
  assert.match(childCall.messages[0].content, /Subagent mode/);
  assert.match(childCall.messages[1].content, /Find the answer in a\.txt/);
  assert.match(childCall.messages[1].content, /It is a small file/);
  const childTools = childCall.tools.map((t) => t.function.name);
  assert.ok(!childTools.includes('spawn_subagent'));
  assert.ok(childTools.includes('read_file'));

  const parentToolMsg = provider.calls[2].messages.find((m) => m.role === 'tool');
  assert.match(parentToolMsg.content, /the answer is 42/);
});

test('subagent risky bash commands are denied, not paused', async () => {
  const script = [
    toolCall('spawn_subagent', { task: 'delete things' }),
    toolCall('bash', { command: 'rm -rf everything' }),
    textMessage('Subagent could not delete.'),
    textMessage('The subagent was blocked.'),
  ];
  const { agent, provider, root } = setup({ script, files: { 'everything/keep.txt': 'safe' } });
  const res = await agent.run(null, 'try deleting via subagent');
  assert.equal(res.status, 'done');
  assert.ok(fs.existsSync(path.join(root, 'everything', 'keep.txt')));
  // The child's second provider call contains the denied tool result.
  const childSecond = provider.calls[2];
  assert.match(childSecond.messages[0].content, /Subagent mode/);
  const denied = childSecond.messages.find((m) => m.role === 'tool');
  assert.match(denied.content, /^Denied: risky bash command blocked inside a subagent/);
});

test('max iterations stops a runaway tool loop', async () => {
  const loopCall = () => toolCall('read_file', { path: 'a.txt' }, 'call_loop');
  const { agent } = setup({
    script: [loopCall(), loopCall(), loopCall(), loopCall()],
    files: { 'a.txt': 'x' },
    env: { MAX_ITERATIONS: '3' },
  });
  const res = await agent.run(null, 'loop forever');
  assert.equal(res.status, 'max_iterations');
  assert.match(res.reply, /stopped after 3 steps/);
});

test('malformed tool arguments are returned to the model as an error, not thrown', async () => {
  const bad = {
    role: 'assistant',
    content: '',
    tool_calls: [{ id: 'call_bad', type: 'function', function: { name: 'read_file', arguments: '{not json' } }],
  };
  const { agent } = setup({ script: [bad, textMessage('Sorry, retrying.')] });
  const res = await agent.run(null, 'read something');
  assert.equal(res.status, 'done');
  const toolMsg = res.session.messages.find((m) => m.role === 'tool');
  assert.match(toolMsg.content, /Invalid JSON arguments/);
});

test('provider errors reject the run but keep the user message saved', async () => {
  const { agent, store } = setup({ script: [] });
  await assert.rejects(() => agent.run(null, 'hello'), /ran out of scripted responses/);
  const sessions = store.list();
  assert.equal(sessions.length, 1);
  assert.equal(store.get(sessions[0].id).messages[0].content, 'hello');
});

test('trimMessages keeps the current turn and drops old turns at user boundaries', () => {
  const old = [];
  for (let i = 0; i < 10; i++) {
    old.push({ role: 'user', content: `old question ${i} ${'x'.repeat(200)}` });
    old.push({ role: 'assistant', content: `old answer ${i} ${'y'.repeat(200)}` });
  }
  const current = [
    { role: 'user', content: 'latest question' },
    { role: 'assistant', content: '', tool_calls: [{ id: 'c1', type: 'function', function: { name: 'bash', arguments: '{}' } }] },
    { role: 'tool', tool_call_id: 'c1', content: 'result' },
  ];
  const trimmed = trimMessages([...old, ...current], 1200);
  assert.ok(trimmed.length >= 3);
  assert.equal(trimmed[trimmed.length - 3].content, 'latest question');
  assert.equal(trimmed[0].role, 'user');
  assert.ok(JSON.stringify(trimmed).length <= 1400);
});

test('truncateToolResult caps long output and notes how much was dropped', () => {
  const out = truncateToolResult('a'.repeat(100), 40);
  assert.ok(out.startsWith('a'.repeat(40)));
  assert.match(out, /truncated 60 chars/);
  assert.equal(truncateToolResult('short', 40), 'short');
});

test('agent onEvent emits status, tool_start, tool_end and approval events without changing run() signature', async () => {
  const { agent } = setup({
    script: [toolCall('list_dir', {}), textMessage('Done.')],
  });
  const events = [];
  const res = await agent.run(null, 'list files', { onEvent: (e) => events.push(e) });
  assert.equal(res.status, 'done');
  const types = events.map((e) => e.type);
  assert.equal(types[0], 'status');
  assert.ok(types.indexOf('tool_start') > 0);
  assert.ok(types.indexOf('tool_end') > types.indexOf('tool_start'));
  const start = events.find((e) => e.type === 'tool_start');
  assert.equal(start.name, 'list_dir');
  const end = events.find((e) => e.type === 'tool_end');
  assert.equal(end.name, 'list_dir');
  assert.equal(end.ok, true);
  assert.equal(typeof end.summary, 'string');

  const approvalSetup = setup({
    script: [toolCall('bash', { command: 'rm -f x.txt' }), textMessage('ok')],
  });
  const approvalEvents = [];
  const first = await approvalSetup.agent.run(null, 'delete x', {
    onEvent: (e) => approvalEvents.push(e),
  });
  assert.equal(first.status, PENDING);
  const required = approvalEvents.find((e) => e.type === 'approval_required');
  assert.ok(required);
  assert.equal(required.approval.id, first.approval.id);

  const resumeEvents = [];
  await approvalSetup.agent.resume(first.sessionId, {
    approvalId: first.approval.id,
    approved: false,
    onEvent: (e) => resumeEvents.push(e),
  });
  assert.ok(resumeEvents.some((e) => e.type === 'tool_end' && e.name === 'bash' && e.ok === false));
});

test('tool argument previews truncate long strings and never leak secrets', () => {
  const long = 'x'.repeat(500);
  const preview = previewToolArgs({
    path: long,
    apiKey: 'super-secret-api-key',
    nested: { token: 'abc', note: `use ${process.env.GEMINI_API_KEY || 'sk-abcdefghijklmnopqrstuvwxyz'}` },
  });
  assert.ok(preview.path.length <= 201);
  assert.ok(preview.path.endsWith('…'));
  assert.equal(preview.apiKey, '[redacted]');
  assert.equal(preview.nested.token, '[redacted]');
  assert.ok(!preview.nested.note.includes('sk-abcdefghijklmnopqrstuvwxyz'));
  const summary = summarizeToolResult(`Error: ${long}`);
  assert.ok(summary.length <= 201);
});
