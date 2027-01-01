import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { makeTempDir, makeTestConfig, makeMockProvider, toolCall, textMessage } from './helpers.js';
import { SessionStore } from '../src/sessions.js';
import { createAgent } from '../src/agent.js';
import { createAppServer } from '../server.js';

function setup({ script = [], env = {}, files = {} } = {}) {
  const root = makeTempDir('maxai-approve-all-');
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

async function startServer({ script = [], env = {}, files = {} } = {}) {
  const root = makeTempDir('maxai-approve-all-server-');
  for (const [rel, content] of Object.entries(files)) {
    const abs = path.join(root, rel);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, content);
  }
  const config = makeTestConfig(root, env);
  const store = new SessionStore(config.sessionsDir);
  const provider = makeMockProvider(script);
  const agent = createAgent({ config, provider, store });
  const server = createAppServer({ config, provider, store, agent });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  return { root, config, provider, store, agent, base, close: () => new Promise((resolve) => server.close(resolve)) };
}

const post = (base, pathname, body, headers = {}) =>
  fetch(`${base}${pathname}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });

async function readSseEvents(res) {
  const text = await res.text();
  return text
    .split('\n\n')
    .filter((block) => block.trim() && !block.trim().startsWith(':'))
    .map((block) => {
      const line = block.split('\n').find((l) => l.startsWith('data:'));
      return line ? JSON.parse(line.slice(5).trim()) : null;
    })
    .filter(Boolean);
}

test('approveAll approves the pending tool and auto-approves subsequent risky tools in that session', async () => {
  const { agent, store, provider, root } = setup({
    script: [
      toolCall('bash', { command: 'rm -f one.txt' }),
      toolCall('bash', { command: 'rm -f two.txt' }),
      textMessage('Both removed.'),
    ],
    files: { 'one.txt': '1', 'two.txt': '2' },
  });
  const first = await agent.run(null, 'remove both');
  assert.equal(first.status, 'pending_approval');
  assert.equal(store.get(first.sessionId).autoApprove, false);
  assert.ok(fs.existsSync(path.join(root, 'one.txt')));

  const events = [];
  const second = await agent.resume(first.sessionId, {
    approvalId: first.approval.id,
    approved: true,
    approveAll: true,
    onEvent: (e) => events.push(e),
  });
  assert.equal(second.status, 'done');
  assert.equal(second.reply, 'Both removed.');
  assert.equal(fs.existsSync(path.join(root, 'one.txt')), false);
  assert.equal(fs.existsSync(path.join(root, 'two.txt')), false);
  assert.equal(provider.calls.length, 3);
  // Only the first risky tool asked for approval; the second ran automatically.
  assert.equal(events.filter((e) => e.type === 'approval_required').length, 0);
  assert.ok(events.some((e) => e.type === 'approval_resolved' && e.approved === true && e.autoApprove === true));
  const toolStarts = events.filter((e) => e.type === 'tool_start' && e.name === 'bash');
  assert.equal(toolStarts.length, 2);
  // Persisted on the session and exposed by the store.
  const saved = store.get(first.sessionId);
  assert.equal(saved.autoApprove, true);
});

test('deny still works and does not turn on auto-approve', async () => {
  const { agent, store, root } = setup({
    script: [toolCall('bash', { command: 'rm -f keep.txt' }), textMessage('Denied, not removed.')],
    files: { 'keep.txt': 'safe' },
  });
  const first = await agent.run(null, 'delete keep.txt');
  assert.equal(first.status, 'pending_approval');
  const second = await agent.resume(first.sessionId, {
    approvalId: first.approval.id,
    approved: false,
    approveAll: true,
  });
  assert.equal(second.status, 'done');
  assert.ok(fs.existsSync(path.join(root, 'keep.txt')));
  assert.equal(store.get(first.sessionId).autoApprove, false);
  const toolMsg = second.session.messages.find((m) => m.role === 'tool');
  assert.match(toolMsg.content, /User denied/);
});

test('server: approveAll via SSE emits approval_resolved, persists flag and auto-approves next risky tool', async () => {
  const { base, close, root, store } = await startServer({
    script: [
      toolCall('bash', { command: 'rm -f a.txt' }),
      toolCall('bash', { command: 'rm -f b.txt' }),
      textMessage('Both gone.'),
    ],
    files: { 'a.txt': 'a', 'b.txt': 'b' },
  });
  try {
    const chatRes = await post(base, '/api/chat', { message: 'remove a and b' }, { Accept: 'text/event-stream' });
    const chatEvents = await readSseEvents(chatRes);
    const done = chatEvents.find((e) => e.type === 'done');
    assert.equal(done.status, 'pending_approval');
    assert.equal(done.autoApprove, false);
    const sessionId = done.sessionId;

    const approveRes = await post(
      base,
      '/api/approve',
      { sessionId, approvalId: done.approval.id, approved: true, approveAll: true },
      { Accept: 'text/event-stream' }
    );
    const approveEvents = await readSseEvents(approveRes);
    const resolved = approveEvents.find((e) => e.type === 'approval_resolved');
    assert.ok(resolved);
    assert.equal(resolved.approved, true);
    assert.equal(resolved.autoApprove, true);
    const finalDone = approveEvents.find((e) => e.type === 'done');
    assert.equal(finalDone.status, 'done');
    assert.equal(finalDone.reply, 'Both gone.');
    assert.equal(finalDone.autoApprove, true);
    assert.equal(fs.existsSync(path.join(root, 'a.txt')), false);
    assert.equal(fs.existsSync(path.join(root, 'b.txt')), false);
    assert.equal(store.get(sessionId).autoApprove, true);
    assert.equal(store.get(sessionId).pending, null);

    const fetched = await (await fetch(`${base}/api/sessions/${sessionId}`)).json();
    assert.equal(fetched.session.autoApprove, true);
  } finally {
    await close();
  }
});

test('server: toggle auto-approve off via POST /api/sessions/:id/auto-approve makes risky tools pause again', async () => {
  const { base, close, root, store } = await startServer({
    script: [
      toolCall('bash', { command: 'rm -f one.txt' }),
      textMessage('First done.'),
      toolCall('bash', { command: 'rm -f two.txt' }),
      textMessage('Paused again.'),
      textMessage('Denied.'),
    ],
    files: { 'one.txt': '1', 'two.txt': '2' },
  });
  try {
    let res = await post(base, '/api/chat', { message: 'remove one' });
    let data = await res.json();
    assert.equal(data.status, 'pending_approval');
    const sessionId = data.sessionId;

    res = await post(base, '/api/approve', {
      sessionId,
      approvalId: data.approval.id,
      approved: true,
      approveAll: true,
    });
    data = await res.json();
    assert.equal(data.status, 'done');
    assert.equal(data.autoApprove, true);
    assert.equal(fs.existsSync(path.join(root, 'one.txt')), false);

    // Turn off auto-approve for this session.
    const off = await post(base, `/api/sessions/${sessionId}/auto-approve`, { enabled: false });
    assert.equal(off.status, 200);
    const offData = await off.json();
    assert.equal(offData.autoApprove, false);
    assert.equal(store.get(sessionId).autoApprove, false);

    // Next risky tool must pause again.
    res = await post(base, '/api/chat', { message: 'remove two', sessionId });
    data = await res.json();
    assert.equal(data.status, 'pending_approval');
    assert.equal(data.approval.name, 'bash');
    assert.ok(fs.existsSync(path.join(root, 'two.txt')));

    // Deny still works after toggling off.
    res = await post(base, '/api/approve', {
      sessionId,
      approvalId: data.approval.id,
      approved: false,
    });
    data = await res.json();
    assert.equal(data.status, 'done');
    assert.ok(fs.existsSync(path.join(root, 'two.txt')));
    assert.equal(store.get(sessionId).autoApprove, false);
  } finally {
    await close();
  }
});

test('a brand new session starts with autoApprove off even if another session enabled it', async () => {
  const { base, close } = await startServer({
    script: [
      toolCall('bash', { command: 'rm -f a.txt' }),
      textMessage('done one'),
      toolCall('bash', { command: 'rm -f b.txt' }),
      textMessage('done two'),
    ],
    files: { 'a.txt': 'a', 'b.txt': 'b' },
  });
  try {
    let res = await post(base, '/api/chat', { message: 'remove a' });
    let data = await res.json();
    const firstId = data.sessionId;
    res = await post(base, '/api/approve', {
      sessionId: firstId,
      approvalId: data.approval.id,
      approved: true,
      approveAll: true,
    });
    data = await res.json();
    assert.equal(data.autoApprove, true);

    // New session: risky tool must still ask for approval.
    res = await post(base, '/api/chat', { message: 'remove b' });
    data = await res.json();
    assert.notEqual(data.sessionId, firstId);
    assert.equal(data.status, 'pending_approval');
    assert.equal(data.autoApprove, false);
  } finally {
    await close();
  }
});
