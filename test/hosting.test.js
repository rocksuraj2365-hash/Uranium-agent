import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { makeTempDir, makeTestConfig, makeMockProvider } from './helpers.js';
import { SessionStore } from '../src/sessions.js';
import { createAgent } from '../src/agent.js';
import { createAppServer } from '../server.js';
import {
  HostingStore,
  HostingError,
  MAX_SITE_BYTES,
  validateSlug,
  normalizeSitePath,
} from '../src/hosting.js';
import { createToolkit, TOOL_NAMES } from '../src/tools/index.js';

async function startServer({ env = {}, files = {} } = {}) {
  const root = makeTempDir();
  for (const [rel, content] of Object.entries(files)) {
    const abs = path.join(root, rel);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, content);
  }
  const config = makeTestConfig(root, env);
  const store = new SessionStore(config.sessionsDir);
  const provider = makeMockProvider([]);
  const agent = createAgent({ config, provider, store });
  const server = createAppServer({ config, provider, store, agent });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  return {
    root,
    config,
    base,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

const postJson = (base, pathname, body, headers = {}) =>
  fetch(`${base}${pathname}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });

test('hosting: slug validation and path normalization', () => {
  assert.equal(validateSlug('my-site-1'), 'my-site-1');
  assert.throws(() => validateSlug('A'), HostingError);
  assert.throws(() => validateSlug('BadSlug'), HostingError);
  assert.throws(() => validateSlug('a'), HostingError);
  assert.throws(() => validateSlug('a'.repeat(49)), HostingError);
  assert.throws(() => validateSlug('-abc'), HostingError);
  assert.throws(() => validateSlug('abc-'), HostingError);
  assert.throws(() => validateSlug('../etc'), HostingError);

  assert.equal(normalizeSitePath('assets/logo.png'), 'assets/logo.png');
  assert.throws(() => normalizeSitePath('../secret.txt'), HostingError);
  assert.throws(() => normalizeSitePath('/etc/passwd'), HostingError);
  assert.throws(() => normalizeSitePath('.env'), HostingError);
  assert.throws(() => normalizeSitePath('.env.local'), HostingError);
  assert.throws(() => normalizeSitePath('keys/private.pem'), HostingError);
});

test('hosting store: create, metadata, list, files, zip and delete', () => {
  const root = makeTempDir();
  const store = new HostingStore({ workspaceRoot: root, env: {} });
  const created = store.createSite({
    slug: 'demo-site',
    title: 'Demo Site',
    files: [
      { path: 'index.html', content: '<h1>Hello</h1>' },
      { path: 'assets/logo.png', content: { base64: Buffer.from([1, 2, 3, 4]).toString('base64') } },
    ],
  });
  assert.equal(created.slug, 'demo-site');
  assert.equal(created.entry, 'index.html');
  assert.equal(created.fileCount, 2);
  assert.equal(created.files.length, 2);
  assert.ok(fs.existsSync(path.join(root, 'sites', 'demo-site', 'index.html')));
  assert.deepEqual(
    [...fs.readFileSync(path.join(root, 'sites', 'demo-site', 'assets', 'logo.png'))],
    [1, 2, 3, 4]
  );

  const metaFile = JSON.parse(fs.readFileSync(path.join(root, 'data', 'sites.json'), 'utf8'));
  assert.equal(metaFile.sites.length, 1);
  assert.equal(metaFile.sites[0].slug, 'demo-site');
  assert.equal(metaFile.sites[0].title, 'Demo Site');
  assert.ok(metaFile.sites[0].createdAt);
  assert.ok(metaFile.sites[0].updatedAt);
  assert.equal(metaFile.sites[0].entry, 'index.html');
  assert.equal(metaFile.sites[0].fileCount, 2);
  assert.ok(metaFile.sites[0].size > 0);

  // Reload from data/sites.json on startup.
  const reloaded = new HostingStore({ workspaceRoot: root, env: {} });
  assert.equal(reloaded.listSites().length, 1);
  assert.equal(reloaded.getSite('demo-site').title, 'Demo Site');

  const files = store.listFiles('demo-site').map((f) => f.path).sort();
  assert.deepEqual(files, ['assets/logo.png', 'index.html']);
  const zip = store.createZip('demo-site');
  assert.equal(zip.buffer.subarray(0, 2).toString(), 'PK');

  // Updating preserves createdAt and replaces files.
  const updated = store.createSite({
    slug: 'demo-site',
    title: 'Demo Site v2',
    files: [{ path: 'index.html', content: '<h1>v2</h1>' }],
  });
  assert.equal(updated.createdAt, created.createdAt);
  assert.equal(updated.fileCount, 1);
  assert.ok(!fs.existsSync(path.join(root, 'sites', 'demo-site', 'assets', 'logo.png')));

  store.deleteSite('demo-site');
  assert.equal(store.listSites().length, 0);
  assert.ok(!fs.existsSync(path.join(root, 'sites', 'demo-site')));
  assert.throws(() => store.getSite('demo-site'), /not found/i);
});

test('hosting store: directory publishing and size limit', () => {
  const root = makeTempDir();
  fs.mkdirSync(path.join(root, 'my-app', 'assets'), { recursive: true });
  fs.writeFileSync(path.join(root, 'my-app', 'index.html'), '<h1>dir</h1>');
  fs.writeFileSync(path.join(root, 'my-app', 'assets', 'app.js'), 'console.log(1)');
  fs.writeFileSync(path.join(root, 'my-app', '.env'), 'SECRET=1');
  fs.mkdirSync(path.join(root, 'my-app', 'node_modules', 'x'), { recursive: true });
  fs.writeFileSync(path.join(root, 'my-app', 'node_modules', 'x', 'index.js'), 'skip');

  const store = new HostingStore({ workspaceRoot: root, env: {} });
  const site = store.createSite({ title: 'My App', directory: 'my-app' });
  assert.match(site.slug, /^my-app$/);
  assert.equal(site.fileCount, 2);
  const files = store.listFiles(site.slug).map((f) => f.path).sort();
  assert.deepEqual(files, ['assets/app.js', 'index.html']);

  assert.throws(
    () => store.createSite({
      slug: 'too-big',
      title: 'Too Big',
      files: [{ path: 'index.html', content: Buffer.alloc(MAX_SITE_BYTES + 1, 65) }],
    }),
    (err) => err instanceof HostingError && err.statusCode === 413
  );
  assert.throws(
    () => store.createSite({ slug: 'bad', title: 'Bad', files: [{ path: '../x', content: 'x' }] }),
    /Invalid file path/
  );
  assert.throws(
    () => store.createSite({ slug: 'bad', title: 'Bad', directory: '../outside' }),
    /outside the workspace/
  );
});

test('hosting server: public serving, SPA fallback, cache headers and traversal blocked', async () => {
  const { base, close } = await startServer({
    files: {
      'site-src/index.html': '<!doctype html><title>SPA</title><div id="root">home</div>',
      'site-src/assets/app.js': 'console.log("hi")',
      'site-src/style.css': 'body{color:red}',
    },
  });
  try {
    const create = await postJson(base, '/api/sites', {
      slug: 'my-site',
      title: 'My Site',
      directory: 'site-src',
    });
    assert.ok([200, 201].includes(create.status));
    const created = await create.json();
    assert.equal(created.slug, 'my-site');
    assert.match(created.url, /\/sites\/my-site\/$/);

    const list = await (await fetch(`${base}/api/sites`)).json();
    assert.equal(list.sites.length, 1);
    assert.equal(list.sites[0].slug, 'my-site');
    assert.ok(list.sites[0].url);

    const one = await (await fetch(`${base}/api/sites/my-site`)).json();
    assert.equal(one.site.title, 'My Site');
    assert.equal(one.files.length, 3);
    assert.equal(one.site.fileCount, 3);

    const index = await fetch(`${base}/sites/my-site/`);
    assert.equal(index.status, 200);
    assert.match(index.headers.get('content-type'), /text\/html/);
    assert.match(index.headers.get('cache-control'), /no-cache/);
    assert.match(await index.text(), /SPA/);

    const js = await fetch(`${base}/sites/my-site/assets/app.js`);
    assert.equal(js.status, 200);
    assert.match(js.headers.get('content-type'), /javascript/);
    assert.match(js.headers.get('cache-control'), /max-age/);

    const css = await fetch(`${base}/sites/my-site/style.css`);
    assert.match(css.headers.get('content-type'), /text\/css/);

    // Extensionless SPA route falls back to index.html.
    const spa = await fetch(`${base}/sites/my-site/dashboard/settings`);
    assert.equal(spa.status, 200);
    assert.match(await spa.text(), /SPA/);

    // Missing asset with extension does not fall back.
    const missing = await fetch(`${base}/sites/my-site/assets/missing.js`);
    assert.equal(missing.status, 404);

    // Traversal attempts are blocked.
    for (const p of [
      '/sites/my-site/..%2f..%2fpackage.json',
      '/sites/my-site/%2e%2e/%2e%2e/package.json',
      '/sites/my-site/assets/..%2f..%2f..%2fdata%2fsites.json',
    ]) {
      const res = await fetch(`${base}${p}`);
      assert.ok([400, 403, 404].includes(res.status), `${p} -> ${res.status}`);
    }

    // /sites public index lists the site.
    const indexPage = await fetch(`${base}/sites`);
    assert.equal(indexPage.status, 200);
    assert.match(await indexPage.text(), /My Site/);

    // Zip download.
    const zip = await fetch(`${base}/api/sites/my-site/zip`);
    assert.equal(zip.status, 200);
    assert.match(zip.headers.get('content-type'), /application\/zip/);
    assert.equal(Buffer.from(await zip.arrayBuffer()).subarray(0, 2).toString(), 'PK');

    // Redeploy with same slug updates content.
    const redeploy = await postJson(base, '/api/sites/my-site/redeploy', {
      files: [{ path: 'index.html', content: '<h1>updated</h1>' }],
    });
    assert.equal(redeploy.status, 200);
    assert.match(await (await fetch(`${base}/sites/my-site/`)).text(), /updated/);

    const del = await fetch(`${base}/api/sites/my-site`, { method: 'DELETE' });
    assert.equal(del.status, 200);
    assert.equal((await fetch(`${base}/sites/my-site/`)).status, 404);
    assert.equal((await fetch(`${base}/api/sites`)).status, 200);
  } finally {
    await close();
  }
});

test('hosting server: validation errors and secret files rejected', async () => {
  const { base, close } = await startServer();
  try {
    const badSlug = await postJson(base, '/api/sites', {
      slug: 'Bad Slug!',
      title: 'x',
      files: [{ path: 'index.html', content: 'hi' }],
    });
    assert.equal(badSlug.status, 400);

    const secret = await postJson(base, '/api/sites', {
      slug: 'secret-site',
      title: 'x',
      files: [{ path: '.env', content: 'TOKEN=abc' }],
    });
    assert.equal(secret.status, 400);
    assert.match((await secret.json()).error, /secret|blocked/i);

    const traversal = await postJson(base, '/api/sites', {
      slug: 'trav-site',
      title: 'x',
      files: [{ path: '../../evil.html', content: 'x' }],
    });
    assert.equal(traversal.status, 400);

    const missing = await fetch(`${base}/api/sites/does-not-exist`);
    assert.equal(missing.status, 404);
  } finally {
    await close();
  }
});

test('hosting tools: host_site with files and directory, list_sites and delete_site', async () => {
  assert.ok(TOOL_NAMES.includes('host_site'));
  assert.ok(TOOL_NAMES.includes('list_sites'));
  assert.ok(TOOL_NAMES.includes('delete_site'));

  const root = makeTempDir();
  fs.mkdirSync(path.join(root, 'dist'), { recursive: true });
  fs.writeFileSync(path.join(root, 'dist', 'index.html'), '<h1>Built</h1>');
  fs.writeFileSync(path.join(root, 'dist', 'app.js'), 'console.log("built")');
  const config = makeTestConfig(root, { PUBLIC_URL: 'https://example.test' });
  const toolkit = createToolkit({ config });

  assert.equal(toolkit.approvalFor('host_site', { title: 'x' }), null);
  assert.equal(toolkit.approvalFor('delete_site', { slug: 'x' }), null);

  const fileRes = JSON.parse(
    await toolkit.execute('host_site', {
      title: 'My Portfolio',
      files: [
        { path: 'index.html', content: '<h1>Portfolio</h1>' },
        { path: 'img/pixel.png', content: { base64: Buffer.from([9, 8, 7]).toString('base64') } },
      ],
    })
  );
  assert.equal(fileRes.slug, 'my-portfolio');
  assert.equal(fileRes.url, 'https://example.test/sites/my-portfolio/');
  assert.equal(fileRes.files, 2);
  assert.ok(fileRes.note);
  assert.ok(fs.existsSync(path.join(root, 'sites', 'my-portfolio', 'index.html')));
  assert.ok(fs.existsSync(path.join(root, 'sites', 'my-portfolio', 'img', 'pixel.png')));

  const dirRes = JSON.parse(
    await toolkit.execute('host_site', { slug: 'built-app', title: 'Built App', directory: 'dist' })
  );
  assert.equal(dirRes.slug, 'built-app');
  assert.equal(dirRes.files, 2);
  assert.match(dirRes.url, /\/sites\/built-app\/$/);

  const listed = JSON.parse(await toolkit.execute('list_sites', {}));
  assert.equal(listed.count, 2);
  assert.ok(listed.sites.some((s) => s.slug === 'my-portfolio'));
  assert.ok(listed.sites.every((s) => s.url.startsWith('https://example.test/sites/')));

  // Auto slug collision gets a suffix instead of overwriting.
  const again = JSON.parse(
    await toolkit.execute('host_site', {
      title: 'My Portfolio',
      files: [{ path: 'index.html', content: '<h1>Second</h1>' }],
    })
  );
  assert.equal(again.slug, 'my-portfolio-2');

  const removed = JSON.parse(await toolkit.execute('delete_site', { slug: 'my-portfolio' }));
  assert.equal(removed.ok, true);
  assert.equal(JSON.parse(await toolkit.execute('list_sites', {})).count, 2);
});

test('hosting: separate store instances (server vs agent tool) see each other\'s sites', () => {
  const root = makeTempDir();
  const config = makeTestConfig(root);
  const toolStore = new HostingStore({ workspaceRoot: config.workspaceRoot, sitesDir: config.sitesDir, dataFile: config.sitesFile });
  const serverStore = new HostingStore({ workspaceRoot: config.workspaceRoot, sitesDir: config.sitesDir, dataFile: config.sitesFile });
  assert.equal(serverStore.listSites().length, 0);

  toolStore.createSite({
    slug: 'live-site',
    title: 'Live Site',
    files: [{ path: 'index.html', content: '<h1>Hello live</h1>' }],
  });

  assert.equal(serverStore.listSites().length, 1);
  assert.equal(serverStore.hasSite('live-site'), true);
  const resolved = serverStore.resolveRequest('live-site', '');
  assert.equal(resolved.contentType, 'text/html; charset=utf-8');
  assert.match(fs.readFileSync(resolved.abs, 'utf8'), /Hello live/);

  serverStore.deleteSite('live-site');
  assert.equal(toolStore.listSites().length, 0);
});
