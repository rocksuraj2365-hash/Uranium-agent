import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { makeTempDir, makeTestConfig, makeMockProvider, toolCall, textMessage } from './helpers.js';
import { createZipArchive, listGeneratedFiles } from '../src/tools/files.js';
import { createToolkit } from '../src/tools/index.js';
import {
  matchesCron,
  nextRunAt,
  validateSchedule,
  AutomationStore,
  createScheduler,
} from '../src/automations.js';
import { SubagentProfileStore } from '../src/subagent-profiles.js';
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
  return { root, config, provider, base, close: () => new Promise((resolve) => server.close(resolve)) };
}

const post = (base, pathname, body) =>
  fetch(`${base}${pathname}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

test('create_zip: valid archive with selected files/folders and generated listing', () => {
  const root = makeTempDir();
  const config = makeTestConfig(root);
  fs.mkdirSync(path.join(root, 'src'), { recursive: true });
  fs.writeFileSync(path.join(root, 'a.txt'), 'alpha');
  fs.writeFileSync(path.join(root, 'src', 'b.txt'), 'beta');

  const info = createZipArchive(root, config.generatedDir, { name: 'bundle.zip', paths: ['a.txt', 'src'] });
  assert.equal(info.path, 'generated/bundle.zip');
  assert.equal(info.files, 2);
  const zipPath = path.join(config.generatedDir, 'bundle.zip');
  assert.ok(fs.existsSync(zipPath));
  const entries = execFileSync('unzip', ['-Z1', zipPath], { encoding: 'utf8' }).trim().split('\n').sort();
  assert.deepEqual(entries, ['a.txt', 'src/b.txt']);
  execFileSync('unzip', ['-t', zipPath], { stdio: 'pipe' });

  // Whole workspace zip when paths omitted
  const whole = createZipArchive(root, config.generatedDir, { name: 'all.zip' });
  assert.ok(whole.files >= 2);
  const wholeEntries = execFileSync('unzip', ['-Z1', path.join(config.generatedDir, 'all.zip')], { encoding: 'utf8' });
  assert.match(wholeEntries, /a\.txt/);
  assert.match(wholeEntries, /src\/b\.txt/);

  const listed = listGeneratedFiles(config.generatedDir);
  assert.ok(listed.some((f) => f.name === 'bundle.zip' && f.size === info.size));

  // traversal path rejected
  assert.throws(() => createZipArchive(root, config.generatedDir, { name: 'x.zip', paths: ['../outside'] }), /outside the workspace/);
});

test('files API: list, download attachment, traversal blocked, delete', async () => {
  const { base, root, close } = await startServer({ files: { 'generated/hello.txt': 'hello world' } });
  try {
    const list = await (await fetch(`${base}/api/files`)).json();
    assert.ok(list.files.some((f) => f.name === 'hello.txt' && f.size === 11));

    const dl = await fetch(`${base}/api/files/hello.txt`);
    assert.equal(dl.status, 200);
    assert.match(dl.headers.get('content-disposition'), /attachment; filename="hello\.txt"/);
    assert.equal(await dl.text(), 'hello world');

    const traversal = await fetch(`${base}/api/files/..%2F..%2Fpackage.json`);
    assert.ok([400, 403, 404].includes(traversal.status));
    const missing = await fetch(`${base}/api/files/nope.txt`);
    assert.equal(missing.status, 404);

    const del = await fetch(`${base}/api/files/hello.txt`, { method: 'DELETE' });
    assert.equal(del.status, 200);
    assert.equal(fs.existsSync(path.join(root, 'generated', 'hello.txt')), false);
    const delMissing = await fetch(`${base}/api/files/hello.txt`, { method: 'DELETE' });
    assert.equal(delMissing.status, 404);
  } finally {
    await close();
  }
});

test('automations: cron matcher, nextRunAt, store CRUD', () => {
  const at = new Date(2027, 0, 1, 9, 30, 0);
  assert.equal(matchesCron('*/5 * * * *', new Date(2027, 0, 1, 9, 35)), true);
  assert.equal(matchesCron('*/5 * * * *', new Date(2027, 0, 1, 9, 31)), false);
  assert.equal(matchesCron('30 9 * * 5', at), true);
  assert.equal(matchesCron('0,15,30,45 9-10 * * 1-5', at), true);
  assert.equal(matchesCron('0,15,30,45 9-10 * * 1-5', new Date(2027, 0, 2, 9, 30)), false); // Saturday
  assert.equal(nextRunAt('every 5 minutes', at), new Date(at.getTime() + 5 * 60000).toISOString());
  assert.equal(nextRunAt('*/10 * * * *', at), new Date(2027, 0, 1, 9, 40).toISOString());
  assert.equal(matchesCron('bad', at), false);
  assert.throws(() => validateSchedule('bad'), /Invalid|must be/);
  assert.throws(() => nextRunAt('99 * * * *', at), /out of range|Invalid/);

  const root = makeTempDir();
  const config = makeTestConfig(root);
  const store = new AutomationStore(config.automationsFile);
  const created = store.create({ name: 'Daily', schedule: 'every 10 minutes', prompt: 'Say hi' });
  assert.ok(created.id);
  assert.equal(created.enabled, true);
  assert.ok(created.nextRunAt);
  assert.equal(store.list().length, 1);
  assert.equal(store.get(created.id).name, 'Daily');

  const updated = store.update(created.id, { enabled: false, name: 'Daily 2' });
  assert.equal(updated.enabled, false);
  assert.equal(updated.name, 'Daily 2');
  assert.equal(updated.nextRunAt, null);
  const enabled = store.update(created.id, { enabled: true, schedule: '0 9 * * *' });
  assert.equal(enabled.enabled, true);
  assert.equal(enabled.schedule, '0 9 * * *');
  assert.ok(enabled.nextRunAt);
  assert.equal(store.delete(created.id), true);
  assert.equal(store.list().length, 0);
});

test('automations: scheduler tick runs due automations with mock agent and logs', async () => {
  const root = makeTempDir();
  const config = makeTestConfig(root);
  const store = new AutomationStore(config.automationsFile);
  const due = store.create({ name: 'Due task', schedule: 'every 1 minutes', prompt: 'run due' });
  const future = store.create({ name: 'Future task', schedule: 'every 60 minutes', prompt: 'run later' });
  const past = new Date(Date.now() - 60000).toISOString();
  store.update(due.id, { nextRunAt: past });
  store.update(future.id, { nextRunAt: new Date(Date.now() + 3600000).toISOString() });

  const provider = makeMockProvider([textMessage('due done')]);
  const sessionStore = new SessionStore(config.sessionsDir);
  const agent = createAgent({ config, provider, store: sessionStore });
  const scheduler = createScheduler({ config, agent, store });
  const results = await scheduler.tick(new Date());
  assert.equal(results.length, 1);
  assert.equal(results[0].id, due.id);
  assert.equal(results[0].status, 'done');

  const after = store.get(due.id);
  assert.equal(after.lastResult, 'due done');
  assert.ok(after.lastRunAt);
  assert.ok(new Date(after.nextRunAt).getTime() > Date.now());
  assert.equal(store.get(future.id).lastRunAt, null);
  assert.ok(fs.existsSync(config.automationLogFile));
  assert.match(fs.readFileSync(config.automationLogFile, 'utf8'), /due done/);

  // Second tick with nothing due does nothing
  const again = await scheduler.tick(new Date());
  assert.equal(again.length, 0);
});

test('automations: HTTP CRUD and run-now endpoint', async () => {
  const { base, close } = await startServer({ script: [textMessage('manual run ok')] });
  try {
    const createdRes = await post(base, '/api/automations', {
      name: 'Manual',
      schedule: 'every 30 minutes',
      prompt: 'say hi',
    });
    assert.equal(createdRes.status, 201);
    const created = (await createdRes.json()).automation;
    assert.ok(created.id);
    assert.equal(created.enabled, true);

    const list = await (await fetch(`${base}/api/automations`)).json();
    assert.equal(list.automations.length, 1);

    const patched = await fetch(`${base}/api/automations/${created.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled: false }),
    });
    assert.equal(patched.status, 200);
    assert.equal((await patched.json()).automation.enabled, false);

    const ran = await post(base, `/api/automations/${created.id}/run`, {});
    assert.equal(ran.status, 200);
    const ranData = await ran.json();
    assert.equal(ranData.status, 'done');
    assert.equal(ranData.automation.lastResult, 'manual run ok');

    const bad = await post(base, '/api/automations', { name: 'x', schedule: 'nonsense', prompt: 'p' });
    assert.equal(bad.status, 400);

    const del = await fetch(`${base}/api/automations/${created.id}`, { method: 'DELETE' });
    assert.equal(del.status, 200);
    assert.equal((await (await fetch(`${base}/api/automations`)).json()).automations.length, 0);
  } finally {
    await close();
  }
});

test('subagent profiles: CRUD, tools, run with profile and file outputs', async () => {
  const root = makeTempDir();
  const config = makeTestConfig(root);
  const profileStore = new SubagentProfileStore(config.agentsFile);
  const created = profileStore.create({
    name: 'Researcher',
    description: 'Research assistant',
    systemPrompt: 'You are a careful researcher.',
    allowedTools: ['read_file', 'create_document'],
  });
  assert.equal(created.name, 'researcher');
  assert.equal(profileStore.list().length, 1);
  assert.equal(profileStore.get('researcher').description, 'Research assistant');
  assert.throws(() => profileStore.create({ name: 'researcher', systemPrompt: 'dup' }), /already exists/);
  assert.equal(profileStore.delete('researcher'), true);
  assert.equal(profileStore.list().length, 0);

  // Toolkit CRUD tools
  const toolkit = createToolkit({ config });
  const out = await toolkit.execute('create_subagent_profile', {
    name: 'writer',
    description: 'Writes docs',
    systemPrompt: 'You are a concise writer.',
    allowedTools: ['create_document'],
  });
  assert.match(out, /Created subagent profile "writer"/);
  const list = await toolkit.execute('list_subagent_profiles', {});
  assert.match(list, /writer/);

  // Run via spawn_subagent profile and verify file outputs + profile instructions
  const provider = makeMockProvider([
    toolCall('create_document', { format: 'md', filename: 'profile-note.md', content: 'hello profile' }),
    textMessage('Wrote the note.'),
  ]);
  const sessionStore = new SessionStore(config.sessionsDir);
  const agent = createAgent({ config, provider, store: sessionStore });
  const result = await agent.runSubagent({ profile: 'writer', task: 'write a note' });
  assert.match(result, /Wrote the note/);
  assert.match(result, /generated\/profile-note\.md/);
  assert.ok(fs.existsSync(path.join(config.generatedDir, 'profile-note.md')));
  const firstCall = provider.calls[0];
  assert.match(firstCall.messages[0].content, /You are a concise writer\./);
  assert.match(firstCall.messages[0].content, /Subagent mode/);
  assert.deepEqual(firstCall.tools.map((t) => t.function.name), ['create_document']);

  const missing = await agent.runSubagent({ profile: 'nope', task: 'x' });
  assert.match(missing, /not found/);

  // run_subagent_profile tool works through toolkit callback
  const provider2 = makeMockProvider([textMessage('profile tool done')]);
  const agent2 = createAgent({ config, provider: provider2, store: new SessionStore(config.sessionsDir) });
  const res = await agent2.toolkit.execute('run_subagent_profile', { name: 'writer', task: 'quick task' });
  assert.match(res, /profile tool done/);
});

test('automation tools: create/list/update/delete/run through toolkit and agent', async () => {
  const root = makeTempDir();
  const config = makeTestConfig(root);
  const provider = makeMockProvider([textMessage('tool run ok')]);
  const agent = createAgent({ config, provider, store: new SessionStore(config.sessionsDir) });

  const created = await agent.toolkit.execute('create_automation', {
    name: 'Tool auto',
    schedule: '*/15 * * * *',
    prompt: 'hello auto',
  });
  assert.match(created, /Created automation/);
  const id = created.match(/Created automation (auto-[a-f0-9]+)/)[1];
  const listed = await agent.toolkit.execute('list_automations', {});
  assert.match(listed, /Tool auto/);
  const updated = await agent.toolkit.execute('update_automation', { id, enabled: false });
  assert.match(updated, /disabled/);
  const ran = await agent.toolkit.execute('run_automation_now', { id });
  assert.match(ran, /tool run ok/);
  const del = await agent.toolkit.execute('delete_automation', { id });
  assert.match(del, /Deleted automation/);
});
