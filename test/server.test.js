import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { makeTempDir, makeTestConfig, makeMockProvider, toolCall, textMessage } from './helpers.js';
import { SessionStore } from '../src/sessions.js';
import { createAgent } from '../src/agent.js';
import { createAppServer } from '../server.js';

async function startServer({ script = [], env = {}, files = {} } = {}) {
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
  const server = createAppServer({ config, provider, store, agent });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  return {
    root,
    config,
    provider,
    base,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

const post = (base, pathname, body, headers = {}) =>
  fetch(`${base}${pathname}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });

test('server: /health and static UI', async () => {
  const { base, close, root } = await startServer();
  try {
    const health = await (await fetch(`${base}/health`)).json();
    assert.equal(health.ok, true);
    assert.equal(health.provider, 'gemini');
    assert.equal(health.autoApprove, false);
    assert.equal(health.workspace, root);

    const page = await fetch(`${base}/`);
    assert.equal(page.status, 200);
    const html = await page.text();
    assert.match(html, /Uranium Agent/);
    assert.match(html, /id="messages"/);

    const js = await fetch(`${base}/app.js`);
    assert.equal(js.status, 200);
    assert.match(js.headers.get('content-type'), /javascript/);

    const traversal = await fetch(`${base}/..%2f..%2fpackage.json`);
    assert.ok([403, 404].includes(traversal.status));
  } finally {
    await close();
  }
});

test('server: chat, session list, session fetch and delete', async () => {
  const { base, close } = await startServer({ script: [textMessage('Hello from mock!'), textMessage('Fresh session.')] });
  try {
    assert.equal((await fetch(`${base}/api/chat`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })).status, 400);

    const res = await post(base, '/api/chat', { message: 'hi there' });
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.status, 'done');
    assert.equal(data.reply, 'Hello from mock!');
    assert.ok(data.sessionId);
    assert.equal(data.messages.length, 2);

    const list = await (await fetch(`${base}/api/sessions`)).json();
    assert.equal(list.sessions.length, 1);
    assert.equal(list.sessions[0].id, data.sessionId);

    const one = await (await fetch(`${base}/api/sessions/${data.sessionId}`)).json();
    assert.equal(one.session.messages[1].content, 'Hello from mock!');

    const del = await fetch(`${base}/api/sessions/${data.sessionId}`, { method: 'DELETE' });
    assert.equal(del.status, 200);
    assert.equal((await fetch(`${base}/api/sessions/${data.sessionId}`)).status, 404);
    const fresh = await post(base, '/api/chat', { message: 'x', sessionId: 'missing' });
    assert.equal(fresh.status, 200);
    assert.notEqual((await fresh.json()).sessionId, 'missing');
  } finally {
    await close();
  }
});

test('server: approval flow — pending, wrong id, deny, then approve', async () => {
  const { base, close, root } = await startServer({
    script: [
      toolCall('bash', { command: 'rm -f a.txt' }),
      textMessage('Denied, ok.'),
      toolCall('bash', { command: 'rm -f a.txt' }),
      textMessage('Removed.'),
    ],
    files: { 'a.txt': 'data' },
  });
  try {
    // Turn 1: deny
    let res = await post(base, '/api/chat', { message: 'delete a.txt' });
    let data = await res.json();
    assert.equal(data.status, 'pending_approval');
    assert.equal(data.approval.name, 'bash');
    assert.ok(fs.existsSync(path.join(root, 'a.txt')));
    const sessionId = data.sessionId;

    // Chat while pending is rejected by the agent
    const blocked = await post(base, '/api/chat', { message: 'hello', sessionId });
    assert.equal(blocked.status, 409);
    assert.match((await blocked.json()).error, /pending approval/);

    const wrong = await post(base, '/api/approve', { sessionId, approvalId: 'apr-nope', approved: true });
    assert.equal(wrong.status, 409);

    res = await post(base, '/api/approve', { sessionId, approvalId: data.approval.id, approved: false });
    data = await res.json();
    assert.equal(data.status, 'done');
    assert.equal(data.reply, 'Denied, ok.');
    assert.equal(data.approval, null);
    assert.ok(fs.existsSync(path.join(root, 'a.txt')));

    // Approving when nothing is pending
    const none = await post(base, '/api/approve', { sessionId, approvalId: 'x', approved: true });
    assert.equal(none.status, 409);

    // Turn 2: approve
    res = await post(base, '/api/chat', { message: 'delete a.txt again', sessionId });
    data = await res.json();
    assert.equal(data.status, 'pending_approval');
    assert.ok(fs.existsSync(path.join(root, 'a.txt')));

    res = await post(base, '/api/approve', { sessionId, approvalId: data.approval.id, approved: true });
    data = await res.json();
    assert.equal(data.status, 'done');
    assert.equal(data.reply, 'Removed.');
    assert.equal(fs.existsSync(path.join(root, 'a.txt')), false);
  } finally {
    await close();
  }
});

test('server: AGENT_TOKEN protects API routes', async () => {
  const { base, close } = await startServer({ script: [textMessage('secret ok')], env: { AGENT_TOKEN: 'tok-123' } });
  try {
    const noAuth = await post(base, '/api/chat', { message: 'hi' });
    assert.equal(noAuth.status, 401);
    const withAuth = await post(base, '/api/chat', { message: 'hi' }, { 'x-agent-token': 'tok-123' });
    assert.equal(withAuth.status, 200);
    assert.equal((await withAuth.json()).reply, 'secret ok');
    const health = await fetch(`${base}/health`);
    assert.equal(health.status, 200);
  } finally {
    await close();
  }
});

test('server: missing provider returns 503 with a helpful message', async () => {
  const root = makeTempDir();
  const config = makeTestConfig(root, { AI_PROVIDER: 'gemini', GEMINI_API_KEY: '', GROK_API_KEY: '' });
  assert.equal(config.provider, null);
  const store = new SessionStore(config.sessionsDir);
  const server = createAppServer({ config, provider: null, store, agent: null });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const health = await (await fetch(`${base}/health`)).json();
    assert.equal(health.provider, null);
    assert.match(health.providerError, /GEMINI_API_KEY is missing/);
    const res = await post(base, '/api/chat', { message: 'hi' });
    assert.equal(res.status, 503);
    assert.match((await res.json()).error, /GEMINI_API_KEY/);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

async function readSseEvents(res) {
  const text = await res.text();
  return text
    .split('\n\n')
    .filter((block) => block.trim())
    .map((block) => {
      const line = block
        .split('\n')
        .find((l) => l.startsWith('data:'));
      return JSON.parse(line.slice(5).trim());
    });
}

test('server: SSE chat streams status, tool_start, tool_end and done events', async () => {
  const { base, close, root } = await startServer({
    script: [toolCall('list_dir', {}), textMessage('Listing done.')],
    files: { 'alpha.txt': 'hello' },
  });
  try {
    const res = await post(
      base,
      '/api/chat',
      { message: 'list files' },
      { Accept: 'text/event-stream' }
    );
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type'), /text\/event-stream/);
    const events = await readSseEvents(res);
    const types = events.map((e) => e.type);
    assert.ok(types.includes('status'), 'status event expected');
    assert.ok(types.includes('tool_start'), 'tool_start event expected');
    assert.ok(types.includes('tool_end'), 'tool_end event expected');
    assert.equal(types[types.length - 1], 'done');

    const start = events.find((e) => e.type === 'tool_start');
    assert.equal(start.name, 'list_dir');
    assert.equal(typeof start.args, 'object');
    assert.ok(!JSON.stringify(start.args).includes(root), 'workspace path must not be pre-filled');

    const end = events.find((e) => e.type === 'tool_end');
    assert.equal(end.name, 'list_dir');
    assert.equal(end.ok, true);
    assert.match(end.summary, /alpha\.txt/);

    const done = events.find((e) => e.type === 'done');
    assert.equal(done.status, 'done');
    assert.equal(done.reply, 'Listing done.');
    assert.ok(done.sessionId);
    assert.equal(done.messages.length, 4);
    assert.equal(done.approval, null);
  } finally {
    await close();
  }
});

test('server: body.stream=true also enables SSE and non-stream JSON still works', async () => {
  const { base, close } = await startServer({
    script: [textMessage('streamed'), textMessage('plain')],
  });
  try {
    const streamed = await post(base, '/api/chat', { message: 'hi', stream: true });
    assert.equal(streamed.status, 200);
    assert.match(streamed.headers.get('content-type'), /text\/event-stream/);
    const events = await readSseEvents(streamed);
    assert.ok(events.some((e) => e.type === 'status'));
    const done = events.find((e) => e.type === 'done');
    assert.equal(done.reply, 'streamed');

    const plain = await post(base, '/api/chat', { message: 'hi again' });
    assert.equal(plain.status, 200);
    assert.match(plain.headers.get('content-type'), /application\/json/);
    const data = await plain.json();
    assert.equal(data.status, 'done');
    assert.equal(data.reply, 'plain');
  } finally {
    await close();
  }
});

test('server: SSE approval flow emits approval_required then tool events on resume', async () => {
  const { base, close, root } = await startServer({
    script: [toolCall('bash', { command: 'rm -f a.txt' }), textMessage('Removed.')],
    files: { 'a.txt': 'data' },
  });
  try {
    const res = await post(
      base,
      '/api/chat',
      { message: 'delete a.txt' },
      { Accept: 'text/event-stream' }
    );
    const events = await readSseEvents(res);
    assert.ok(events.some((e) => e.type === 'approval_required'));
    const done = events.find((e) => e.type === 'done');
    assert.equal(done.status, 'pending_approval');
    assert.equal(done.approval.name, 'bash');
    assert.ok(fs.existsSync(path.join(root, 'a.txt')));

    const resumed = await post(
      base,
      '/api/approve',
      { sessionId: done.sessionId, approvalId: done.approval.id, approved: true },
      { Accept: 'text/event-stream' }
    );
    assert.equal(resumed.status, 200);
    assert.match(resumed.headers.get('content-type'), /text\/event-stream/);
    const resumeEvents = await readSseEvents(resumed);
    assert.ok(resumeEvents.some((e) => e.type === 'tool_start' && e.name === 'bash'));
    assert.ok(resumeEvents.some((e) => e.type === 'tool_end' && e.name === 'bash' && e.ok === true));
    const finalDone = resumeEvents.find((e) => e.type === 'done');
    assert.equal(finalDone.status, 'done');
    assert.equal(finalDone.reply, 'Removed.');
    assert.equal(fs.existsSync(path.join(root, 'a.txt')), false);
  } finally {
    await close();
  }
});

test('server: SSE requires auth like JSON chat when AGENT_TOKEN is set', async () => {
  const { base, close } = await startServer({
    script: [textMessage('secret ok')],
    env: { AGENT_TOKEN: 'tok-123' },
  });
  try {
    const denied = await post(
      base,
      '/api/chat',
      { message: 'hi' },
      { Accept: 'text/event-stream' }
    );
    assert.equal(denied.status, 401);
    const allowed = await post(
      base,
      '/api/chat',
      { message: 'hi' },
      { Accept: 'text/event-stream', 'x-agent-token': 'tok-123' }
    );
    assert.equal(allowed.status, 200);
    const events = await readSseEvents(allowed);
    assert.equal(events.find((e) => e.type === 'done').reply, 'secret ok');
  } finally {
    await close();
  }
});
