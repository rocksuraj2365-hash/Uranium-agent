import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { makeTempDir, makeTestConfig, toolCall, textMessage } from './helpers.js';
import { SessionStore } from '../src/sessions.js';
import { createAgent } from '../src/agent.js';
import { SubagentRuntime } from '../src/subagent-runtime.js';
import { SubagentProfileStore } from '../src/subagent-profiles.js';
import { createToolkit, TOOL_NAMES } from '../src/tools/index.js';
import { deployService, buildRenderDeployRequest, createDeployHandlers } from '../src/tools/deploy.js';
import { createHostingHandlers } from '../src/tools/hosting.js';
import { createAppServer } from '../server.js';

function makeRouterProvider({ parent = [], child = [] } = {}) {
  const pQueue = [...parent];
  const cQueue = [...child];
  const calls = { parent: [], child: [] };
  return {
    provider: 'mock',
    model: 'mock-1',
    calls,
    async complete(messages, options = {}) {
      const isChild = String(messages[0]?.content || '').includes('Subagent mode');
      const bucket = isChild ? calls.child : calls.parent;
      bucket.push({ messages: JSON.parse(JSON.stringify(messages)), tools: options.tools || [] });
      const queue = isChild ? cQueue : pQueue;
      if (queue.length === 0) throw new Error(`${isChild ? 'child' : 'parent'} mock provider ran out of responses`);
      const next = queue.shift();
      const message = typeof next === 'function' ? await next(messages, options) : next;
      return { message, finishReason: message.tool_calls ? 'tool_calls' : 'stop' };
    },
  };
}

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

test('new async subagent + deploy tools are registered with valid schemas', () => {
  for (const name of [
    'spawn_subagents',
    'message_agent',
    'read_subagent',
    'steer_subagent',
    'stop_subagent',
    'list_subagents',
    'deploy_service',
    'deploy_site',
  ]) {
    assert.ok(TOOL_NAMES.includes(name), `missing tool ${name}`);
  }
});

test('spawn_subagents returns immediately queued, then appends completion message to parent session', async () => {
  const root = makeTempDir();
  const config = makeTestConfig(root);
  const store = new SessionStore(config.sessionsDir);
  const childGate = deferred();
  const childDone = deferred();
  const provider = makeRouterProvider({
    parent: [
      toolCall('spawn_subagents', {
        briefs: [{ title: 'Research A', goal: 'Find answer in a.txt', file: 'a.txt', context: 'small file' }],
      }),
      textMessage('Background job start kar diya.'),
    ],
    child: [
      async () => {
        childDone.resolve();
        await childGate.promise;
        return textMessage('Finished: answer is 42.\nBlockers: none');
      },
    ],
  });
  fs.writeFileSync(path.join(root, 'a.txt'), '42');
  const agent = createAgent({ config, provider, store });
  const res = await agent.run(null, 'delegate research');
  assert.equal(res.status, 'done');
  assert.equal(res.reply, 'Background job start kar diya.');
  await childDone.promise;

  const parentTool = res.session.messages.find((m) => m.role === 'tool');
  const payload = JSON.parse(parentTool.content);
  assert.equal(payload.jobs.length, 1);
  assert.equal(payload.jobs[0].status, 'queued');
  assert.equal(payload.jobs[0].title, 'Research A');
  const jobId = payload.jobs[0].id;

  // Parent turn finished before the child did.
  assert.equal(agent.runtime.readJob(jobId).status, 'running');
  assert.ok(!store.get(res.sessionId).messages.some((m) => m.role === 'subagent'));

  childGate.resolve();
  const finished = await agent.runtime.waitForJob(jobId);
  assert.equal(finished.status, 'completed');
  assert.match(finished.result, /answer is 42/);

  const saved = store.get(res.sessionId);
  const msg = saved.messages.find((m) => m.role === 'subagent');
  assert.ok(msg, 'completion message appended to parent session');
  assert.equal(msg.jobId, jobId);
  assert.equal(msg.title, 'Research A');
  assert.match(msg.content, /Finished: answer is 42/);
  assert.equal(msg.status, 'completed');

  // Persisted to data/subagent-jobs.json
  const jobsFile = path.join(root, 'data', 'subagent-jobs.json');
  assert.ok(fs.existsSync(jobsFile));
  const persisted = JSON.parse(fs.readFileSync(jobsFile, 'utf8'));
  assert.equal(persisted.jobs[0].id, jobId);
  assert.equal(persisted.jobs[0].status, 'completed');

  // Follow-up agent turn can see the subagent result in provider messages.
  const followProvider = makeRouterProvider({ parent: [textMessage('Noted.')] });
  const agent2 = createAgent({ config, provider: followProvider, store });
  const res2 = await agent2.run(res.sessionId, 'what did the subagent say?');
  assert.equal(res2.status, 'done');
  const sent = followProvider.calls.parent[0].messages;
  assert.ok(sent.some((m) => m.role === 'user' && /Subagent "Research A"/.test(m.content)));
});

test('steer_subagent injects guidance into a running job; stop_subagent cancels; message_agent creates follow-up', async () => {
  const root = makeTempDir();
  const config = makeTestConfig(root);
  const store = new SessionStore(config.sessionsDir);
  const firstChildGate = deferred();
  const firstChildStarted = deferred();
  const provider = makeRouterProvider({
    parent: [toolCall('spawn_subagents', { briefs: [{ title: 'Long task', goal: 'work slowly' }] }), textMessage('Started.')],
    child: [
      async () => {
        firstChildStarted.resolve();
        await firstChildGate.promise;
        return toolCall('read_file', { path: 'a.txt' });
      },
      textMessage('Used the steer guidance and finished.'),
      textMessage('Follow-up complete.'),
      async (messages, options) => {
        await new Promise((resolve, reject) => {
          if (options.signal?.aborted) return reject(Object.assign(new Error('aborted'), { name: 'AbortError' }));
          options.signal?.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })));
        });
      },
    ],
  });
  fs.writeFileSync(path.join(root, 'a.txt'), 'hello');
  const agent = createAgent({ config, provider, store });
  const res = await agent.run(null, 'start long task');
  await firstChildStarted.promise;
  const jobId = agent.runtime.listJobs()[0].id;
  assert.equal(agent.runtime.readJob(jobId).status, 'running');

  const steer = JSON.parse(await agent.toolkit.execute('steer_subagent', { id: jobId, message: 'focus on a.txt only' }, { session: res.session }));
  assert.equal(steer.ok, true);
  firstChildGate.resolve();
  const done = await agent.runtime.waitForJob(jobId);
  assert.equal(done.status, 'completed');
  const secondChildCall = provider.calls.child[1];
  assert.ok(secondChildCall.messages.some((m) => m.role === 'user' && /Parent guidance.*focus on a\.txt only/.test(m.content)));
  assert.equal(done.result, 'Used the steer guidance and finished.');

  // message_agent on completed job -> follow-up job in same parent session
  const follow = JSON.parse(await agent.toolkit.execute('message_agent', { target: jobId, message: 'now summarize' }, { session: res.session }));
  assert.equal(follow.ok, true);
  assert.equal(follow.action, 'spawned');
  const followDone = await agent.runtime.waitForJob(follow.job.id);
  assert.equal(followDone.status, 'completed');
  assert.equal(followDone.result, 'Follow-up complete.');
  const subMsgs = store.get(res.sessionId).messages.filter((m) => m.role === 'subagent');
  assert.equal(subMsgs.length, 2);

  // stop a running job
  const stopSpawn = agent.runtime.spawnBriefs([{ title: 'Stoppable', goal: 'hang forever' }], {
    parentSessionId: res.sessionId,
    session: store.get(res.sessionId),
  });
  const stopId = stopSpawn[0].id;
  // wait until it reaches the hanging child provider call
  for (let i = 0; i < 100; i++) {
    if (agent.runtime.readJob(stopId).status === 'running' && provider.calls.child.length >= 4) break;
    await new Promise((r) => setTimeout(r, 10));
  }
  const stopped = JSON.parse(await agent.toolkit.execute('stop_subagent', { id: stopId }, { session: res.session }));
  assert.equal(stopped.ok, true);
  assert.equal(stopped.job.status, 'cancelled');
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(agent.runtime.readJob(stopId).status, 'cancelled');

  // list_subagents returns jobs and profiles
  const listed = JSON.parse(await agent.toolkit.execute('list_subagents', {}, { session: res.session }));
  assert.ok(listed.jobs.length >= 3);
  assert.ok(Array.isArray(listed.profiles));
});

test('runtime auto-deploys when brief requests deployOnComplete or profile allows deploy, and persists jobs', async () => {
  const root = makeTempDir();
  const config = makeTestConfig(root);
  const store = new SessionStore(config.sessionsDir);
  const profiles = new SubagentProfileStore(config.agentsFile);
  profiles.create({ name: 'deployer', systemPrompt: 'deploy things', deploy: true });
  const session = store.create({ title: 'parent' });
  let deployCalls = 0;
  const runtime = new SubagentRuntime({
    config,
    store,
    profiles,
    runJob: async ({ brief }) => ({ status: 'done', reply: `Done: ${brief.goal}`, files: ['generated/x.txt'] }),
    deployService: async () => {
      deployCalls++;
      return { serviceId: 'srv-test', deployId: `dep-${deployCalls}`, status: 'created' };
    },
  });
  const jobs = runtime.spawnBriefs(
    [
      { title: 'Deploy me', goal: 'finish and deploy', deployOnComplete: true },
      { title: 'Profile deploy', goal: 'profile deploy task', profile: 'deployer' },
      { title: 'Silent', goal: 'no notify', autoNotify: false },
    ],
    { parentSessionId: session.id, session }
  );
  assert.equal(jobs.length, 3);
  assert.ok(jobs.every((j) => j.status === 'queued'));
  for (const j of jobs) {
    const done = await runtime.waitForJob(j.id);
    assert.equal(done.status, 'completed');
  }
  const [j1, j2, j3] = jobs.map((j) => runtime.readJob(j.id));
  assert.equal(deployCalls, 2);
  assert.equal(j1.deploy.ok, true);
  assert.equal(j2.deploy.ok, true);
  assert.equal(j3.deploy, null);
  assert.match(j1.result, /generated\/x\.txt/);
  const saved = store.get(session.id);
  const subMsgs = saved.messages.filter((m) => m.role === 'subagent');
  assert.equal(subMsgs.length, 2, 'autoNotify:false job does not post a message');
  assert.equal(subMsgs[0].deploy.deployId, 'dep-1');

  // Reload from disk in a fresh runtime instance.
  const runtime2 = new SubagentRuntime({
    config,
    store,
    profiles,
    runJob: async () => ({ status: 'done', reply: 'x' }),
  });
  const reloaded = runtime2.readJob(j1.id);
  assert.equal(reloaded.status, 'completed');
  assert.match(reloaded.result, /finish and deploy/);
  assert.equal(reloaded.deploy.deployId, 'dep-1');
});

test('deploy_service builds the correct Render API request with mocked fetch and handles missing key', async () => {
  const req = buildRenderDeployRequest({ serviceId: 'srv-123', commitId: 'abc999', clearCache: 'do_not_clear', apiKey: 'secret-test-key' });
  assert.equal(req.url, 'https://api.render.com/v1/services/srv-123/deploys');
  assert.equal(req.options.method, 'POST');
  assert.equal(req.options.headers.Authorization, 'Bearer secret-test-key');
  assert.deepEqual(JSON.parse(req.options.body), { clearCache: 'do_not_clear', commitId: 'abc999' });

  await assert.rejects(
    () => deployService({}, { env: {}, fetchImpl: async () => { throw new Error('should not fetch'); } }),
    /RENDER_API_KEY is not set/
  );

  const calls = [];
  const fetchImpl = async (url, options = {}) => {
    calls.push({ url, options });
    if (url.endsWith('/deploys')) {
      return new Response(JSON.stringify({ id: 'dep-77', status: 'created' }), { status: 201, headers: { 'Content-Type': 'application/json' } });
    }
    if (url.includes('/deploys/dep-77')) {
      return new Response(JSON.stringify({ id: 'dep-77', status: 'live' }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };
  const result = await deployService(
    { commitId: 'deadbeef' },
    {
      config: { env: { RENDER_API_KEY: 'k-test', RENDER_SERVICE_ID: 'srv-default', DEPLOY_POLL_DELAY_MS: '0', DEPLOY_HEALTH_ATTEMPTS: '1' } },
      env: { RENDER_API_KEY: 'k-test', RENDER_SERVICE_ID: 'srv-default', DEPLOY_POLL_DELAY_MS: '0', DEPLOY_HEALTH_ATTEMPTS: '1' },
      fetchImpl,
      sleepImpl: async () => {},
    }
  );
  assert.equal(calls[0].url, 'https://api.render.com/v1/services/srv-default/deploys');
  assert.equal(calls[0].options.method, 'POST');
  assert.equal(calls[0].options.headers.Authorization, 'Bearer k-test');
  assert.deepEqual(JSON.parse(calls[0].options.body), { clearCache: 'do_not_clear', commitId: 'deadbeef' });
  assert.equal(result.ok, true);
  assert.equal(result.deployId, 'dep-77');
  assert.equal(result.status, 'live');
  assert.ok(calls.some((c) => c.url.endsWith('/health')));
  // Key is never returned in the tool result.
  assert.ok(!JSON.stringify(result).includes('k-test'));
});

test('deploy_site aliases host_site and deploy tools work through the toolkit', async () => {
  const root = makeTempDir();
  const config = makeTestConfig(root);
  const toolkit = createToolkit({ config });
  const res = await toolkit.execute('deploy_site', {
    title: 'Mini site',
    slug: 'mini-site',
    files: [{ path: 'index.html', content: '<h1>Hi</h1>' }],
  });
  const parsed = JSON.parse(res);
  assert.match(parsed.url, /\/sites\/mini-site\/$/);
  assert.equal(parsed.slug, 'mini-site');
  const missing = await toolkit.execute('deploy_service', {}, {});
  assert.match(missing, /RENDER_API_KEY is not set/);
});

test('server API: subagent jobs list/read/stop/message endpoints and SSE completion events', async () => {
  const root = makeTempDir();
  const config = makeTestConfig(root);
  const store = new SessionStore(config.sessionsDir);
  const gate = deferred();
  const provider = makeRouterProvider({
    parent: [],
    child: [
      async () => {
        await gate.promise;
        return textMessage('Server job done.');
      },
      textMessage('Server follow-up done.'),
    ],
  });
  const agent = createAgent({ config, provider, store });
  const server = createAppServer({ config, provider, store, agent });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const parent = store.create({ title: 'chat parent' });
    const spawnRes = await fetch(`${base}/api/subagents/jobs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionId: parent.id, briefs: [{ title: 'API job', goal: 'do api work' }] }),
    });
    assert.equal(spawnRes.status, 202);
    const spawned = await spawnRes.json();
    const jobId = spawned.jobs[0].id;

    let list = await (await fetch(`${base}/api/subagents/jobs`)).json();
    assert.ok(list.jobs.some((j) => j.id === jobId));
    let one = await (await fetch(`${base}/api/subagents/jobs/${jobId}`)).json();
    assert.ok(['queued', 'running'].includes(one.job.status));

    gate.resolve();
    let finished = null;
    for (let i = 0; i < 100; i++) {
      one = await (await fetch(`${base}/api/subagents/jobs/${jobId}`)).json();
      if (one.job.status === 'completed') {
        finished = one.job;
        break;
      }
      await new Promise((r) => setTimeout(r, 10));
    }
    assert.ok(finished, 'job completed via API');
    assert.match(finished.result, /Server job done/);
    const parentSession = store.get(parent.id);
    assert.ok(parentSession.messages.some((m) => m.role === 'subagent' && m.jobId === jobId));

    const msgRes = await fetch(`${base}/api/subagents/jobs/${jobId}/message`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: 'follow up' }),
    });
    assert.equal(msgRes.status, 200);
    const follow = await msgRes.json();
    assert.equal(follow.action, 'spawned');
    const followDone = await agent.runtime.waitForJob(follow.job.id);
    assert.equal(followDone.status, 'completed');

    const stopRes = await fetch(`${base}/api/subagents/jobs/${jobId}/stop`, { method: 'POST' });
    assert.equal(stopRes.status, 200);
    const stopBody = await stopRes.json();
    assert.equal(stopBody.ok, false);
    assert.equal(stopBody.job.status, 'completed');
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
