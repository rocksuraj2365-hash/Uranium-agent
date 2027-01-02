import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { makeTempDir, makeTestConfig, makeMockProvider, toolCall, textMessage } from './helpers.js';
import { SessionStore } from '../src/sessions.js';
import { createAgent } from '../src/agent.js';
import { createAppServer } from '../server.js';
import { createZipArchive } from '../src/tools/files.js';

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
  return { root, config, base, close: () => new Promise((resolve) => server.close(resolve)) };
}

const json = (method, body) => ({
  method,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});

test('settings API: GET defaults, PATCH persistence, no secrets exposed or accepted', async () => {
  const { base, root, close, config } = await startServer({ env: { SECURITY_ALLOWED_TARGETS: 'example.com,*.example.com' } });
  try {
    const res = await fetch(`${base}/api/settings`);
    assert.equal(res.status, 200);
    const text = await res.text();
    assert.ok(!text.includes('test-gemini-key'), 'API key must never leak');
    const { settings } = JSON.parse(text);
    assert.equal(settings.provider, 'gemini');
    assert.equal(settings.autoApprove, false);
    assert.deepEqual(settings.securityAllowedTargets, ['example.com', '*.example.com']);
    assert.equal(settings.webSearchProvider, 'auto');
    assert.equal(settings.agentName, 'Max AI');
    assert.ok(settings.version);
    assert.ok(settings.workspace.root === root);

    // Secret fields rejected
    let bad = await fetch(`${base}/api/settings`, json('PATCH', { apiKey: 'sk-should-not-store' }));
    assert.equal(bad.status, 400);
    bad = await fetch(`${base}/api/settings`, json('PATCH', { GEMINI_API_KEY: 'x' }));
    assert.equal(bad.status, 400);
    bad = await fetch(`${base}/api/settings`, json('PATCH', { autoApprove: 'yes' }));
    assert.equal(bad.status, 400);
    bad = await fetch(`${base}/api/settings`, json('PATCH', { webSearchProvider: 'nope' }));
    assert.equal(bad.status, 400);
    bad = await fetch(`${base}/api/settings`, json('PATCH', { securityAllowedTargets: ['bad target!'] }));
    assert.equal(bad.status, 400);
    bad = await fetch(`${base}/api/settings`, json('PATCH', { unknownKey: 1 }));
    assert.equal(bad.status, 400);

    const ok = await fetch(
      `${base}/api/settings`,
      json('PATCH', {
        autoApprove: true,
        securityAllowedTargets: ['example.org', '*.example.org'],
        webSearchProvider: 'ddg',
        modelOverride: 'gemini-2.5-flash',
        agentName: 'Uranium',
      })
    );
    assert.equal(ok.status, 200);
    const updated = (await ok.json()).settings;
    assert.equal(updated.autoApprove, true);
    assert.deepEqual(updated.securityAllowedTargets, ['example.org', '*.example.org']);
    assert.equal(updated.webSearchProvider, 'ddg');
    assert.equal(updated.modelOverride, 'gemini-2.5-flash');
    assert.equal(updated.model, 'gemini-2.5-flash');
    assert.equal(updated.agentName, 'Uranium');

    // Persisted to data/settings.json and applied to config at request time
    const saved = JSON.parse(fs.readFileSync(path.join(root, 'data', 'settings.json'), 'utf8'));
    assert.equal(saved.autoApprove, true);
    assert.equal(saved.modelOverride, 'gemini-2.5-flash');
    assert.ok(!JSON.stringify(saved).includes('test-gemini-key'));
    assert.equal(config.autoApprove, true);
    assert.equal(config.webSearchProvider, 'ddg');
    assert.equal(config.env.SECURITY_ALLOWED_TARGETS, 'example.org,*.example.org');

    // Health reflects runtime autoApprove
    const health = await (await fetch(`${base}/health`)).json();
    assert.equal(health.autoApprove, true);
  } finally {
    await close();
  }
});

test('settings API: runtime autoApprove applies to chat approval flow', async () => {
  const { base, close } = await startServer({
    script: [toolCall('bash', { command: 'rm -f a.txt' }), textMessage('Removed automatically.')],
    files: { 'a.txt': 'data' },
  });
  try {
    await fetch(`${base}/api/settings`, json('PATCH', { autoApprove: true }));
    const res = await fetch(`${base}/api/chat`, json('POST', { message: 'remove a.txt' }));
    const data = await res.json();
    assert.equal(data.status, 'done');
    assert.equal(data.reply, 'Removed automatically.');
  } finally {
    await close();
  }
});

test('memory API: list, create, read, update, delete with path safety', async () => {
  const { base, root, close } = await startServer({
    files: { 'memory/profile.md': '# Profile\n\n- Name: Test\n' },
  });
  try {
    let list = await (await fetch(`${base}/api/memory`)).json();
    assert.ok(list.pages.some((p) => p.name === 'profile.md' && p.title === 'Profile'));

    // Create
    let res = await fetch(`${base}/api/memory`, json('POST', { name: 'topics/project', content: '# Project\n\n- Uses Node' }));
    assert.equal(res.status, 201);
    assert.equal((await res.json()).page.name, 'topics/project.md');
    assert.ok(fs.existsSync(path.join(root, 'memory', 'topics', 'project.md')));

    // Duplicate create rejected
    res = await fetch(`${base}/api/memory`, json('POST', { name: 'topics/project', content: 'x' }));
    assert.equal(res.status, 409);

    // Read + update
    res = await fetch(`${base}/api/memory/topics/project.md`);
    assert.equal(res.status, 200);
    assert.match((await res.json()).page.content, /Uses Node/);

    res = await fetch(`${base}/api/memory/topics/project.md`, json('PUT', { content: '# Project\n\n- Updated' }));
    assert.equal(res.status, 200);
    res = await fetch(`${base}/api/memory/topics/project.md`);
    assert.match((await res.json()).page.content, /Updated/);

    // Path traversal / invalid names blocked
    for (const bad of ['../outside.md', '..%2foutside.md', 'topics/../../evil.md', 'a\\b.md']) {
      const r = await fetch(`${base}/api/memory/${bad}`);
      assert.ok([400, 404].includes(r.status), `expected blocked for ${bad}, got ${r.status}`);
    }
    const badPut = await fetch(`${base}/api/memory/${encodeURIComponent('../escape')}`, json('PUT', { content: 'x' }));
    assert.ok([400, 403].includes(badPut.status));
    assert.equal(fs.existsSync(path.join(root, 'outside.md')), false);
    assert.equal(fs.existsSync(path.join(root, 'escape.md')), false);

    // Delete
    res = await fetch(`${base}/api/memory/topics/project.md`, { method: 'DELETE' });
    assert.equal(res.status, 200);
    assert.equal((await fetch(`${base}/api/memory/topics/project.md`)).status, 404);
  } finally {
    await close();
  }
});

test('skills API: lists skills with frontmatter description and reads content', async () => {
  const { base, close } = await startServer({
    files: {
      'skills/alpha/SKILL.md': '---\nname: Alpha Skill\ndescription: Does alpha things\n---\n# Alpha\n\nBody text',
      'skills/beta/SKILL.md': '# Beta\n\nBeta description line',
      'skills/empty/readme.txt': 'not a skill',
    },
  });
  try {
    const list = await (await fetch(`${base}/api/skills`)).json();
    assert.equal(list.skills.length, 2);
    const alpha = list.skills.find((s) => s.name === 'alpha');
    assert.equal(alpha.title, 'Alpha Skill');
    assert.equal(alpha.description, 'Does alpha things');
    const beta = list.skills.find((s) => s.name === 'beta');
    assert.match(beta.description, /Beta description/);

    const one = await (await fetch(`${base}/api/skills/alpha`)).json();
    assert.match(one.skill.content, /Body text/);
    assert.equal((await fetch(`${base}/api/skills/missing`)).status, 404);
    assert.ok([400, 404].includes((await fetch(`${base}/api/skills/..%2F..%2Fpackage`)).status));
  } finally {
    await close();
  }
});

test('subagents API: list, create, delete profiles in data/agents.json', async () => {
  const { base, root, close } = await startServer();
  try {
    let list = await (await fetch(`${base}/api/subagents`)).json();
    assert.deepEqual(list.profiles, []);

    let res = await fetch(`${base}/api/subagents`, json('POST', {
      name: 'Researcher',
      description: 'Finds sources',
      systemPrompt: 'You research carefully.',
      allowedTools: ['web_search', 'read_file'],
    }));
    assert.equal(res.status, 201);
    const created = (await res.json()).profile;
    assert.equal(created.name, 'researcher');
    assert.deepEqual(created.allowedTools, ['web_search', 'read_file']);
    assert.ok(fs.existsSync(path.join(root, 'data', 'agents.json')));

    res = await fetch(`${base}/api/subagents`, json('POST', {
      name: 'Researcher', description: 'dup', systemPrompt: 'x',
    }));
    assert.equal(res.status, 409);

    res = await fetch(`${base}/api/subagents`, json('POST', { name: 'bad', description: 'no prompt' }));
    assert.equal(res.status, 400);

    list = await (await fetch(`${base}/api/subagents`)).json();
    assert.equal(list.profiles.length, 1);

    res = await fetch(`${base}/api/subagents/researcher`, { method: 'DELETE' });
    assert.equal(res.status, 200);
    assert.equal((await fetch(`${base}/api/subagents/researcher`, { method: 'DELETE' })).status, 404);
  } finally {
    await close();
  }
});

test('preview API: content types, inline disposition, range requests and traversal blocked', async () => {
  const root = makeTempDir();
  const png = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c489', 'hex');
  const { base, close } = await startServer({
    files: {
      'site/index.html': '<h1>Hello site</h1>',
      'notes.md': '# Notes',
      'data.json': '{"a":1}',
      'video.mp4': '0123456789ABCDEF',
      'generated/pic.png': png,
      'generated/my shot.jpg': Buffer.from([0xff, 0xd8, 0xff, 0xd9]),
      '.env': 'TOKEN=supersecret',
      'data/settings.json': '{"autoApprove":true}',
    },
  });
  void root;
  try {
    let res = await fetch(`${base}/api/preview/site/index.html`);
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type'), /text\/html/);
    assert.match(res.headers.get('content-disposition'), /^inline/);
    assert.match(await res.text(), /Hello site/);

    res = await fetch(`${base}/api/preview/notes.md`);
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type'), /text\/markdown/);

    res = await fetch(`${base}/api/preview/data.json`);
    assert.match(res.headers.get('content-type'), /application\/json/);

    res = await fetch(`${base}/api/preview/generated/pic.png`);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('content-type'), 'image/png');
    assert.match(res.headers.get('content-disposition'), /^inline/);

    res = await fetch(`${base}/api/preview/generated/my%20shot.jpg`);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('content-type'), 'image/jpeg');
    assert.match(res.headers.get('content-disposition'), /^inline/);

    // Range support for video
    res = await fetch(`${base}/api/preview/video.mp4`, { headers: { Range: 'bytes=0-3' } });
    assert.equal(res.status, 206);
    assert.equal(res.headers.get('content-range'), 'bytes 0-3/16');
    assert.equal(await res.text(), '0123');

    // Traversal blocked
    for (const bad of ['..%2F..%2Fpackage.json', '%2e%2e/%2e%2e/etc/passwd', '..%2Fserver.js']) {
      const r = await fetch(`${base}/api/preview/${bad}`);
      assert.ok([400, 403, 404].includes(r.status), `expected blocked for ${bad}, got ${r.status}`);
    }
    assert.ok((await fetch(`${base}/api/preview/.env`)).status === 403);
    assert.ok((await fetch(`${base}/api/preview/data/settings.json`)).status === 403);
    assert.equal((await fetch(`${base}/api/preview/missing.txt`)).status, 404);
  } finally {
    await close();
  }
});

test('files API: zip metadata lists entries and listing includes preview URLs', async () => {
  const { base, root, config, close } = await startServer({
    files: { 'alpha.txt': 'alpha', 'generated/hello.txt': 'hello' },
  });
  try {
    createZipArchive(root, config.generatedDir, { name: 'bundle.zip', paths: ['alpha.txt'] });
    const list = await (await fetch(`${base}/api/files`)).json();
    const hello = list.files.find((f) => f.name === 'hello.txt');
    assert.ok(hello.previewUrl.startsWith('/api/preview/generated/'));
    assert.equal(hello.type, 'txt');

    const meta = await (await fetch(`${base}/api/files/bundle.zip/meta`)).json();
    assert.equal(meta.meta.type, 'zip');
    assert.ok(meta.meta.entries.some((e) => e.name === 'alpha.txt'));
  } finally {
    await close();
  }
});
