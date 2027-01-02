import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { makeTempDir, makeTestConfig, makeMockProvider } from './helpers.js';
import { SessionStore } from '../src/sessions.js';
import { createAgent } from '../src/agent.js';
import { createAppServer } from '../server.js';
import { createToolkit, TOOL_NAMES, TOOL_DEFINITIONS } from '../src/tools/index.js';
import { createGameHandlers, searchGameAssets, CURATED_GAME_ASSETS } from '../src/tools/game.js';
import { GAME_GENRES, buildGameFiles } from '../src/tools/game-templates.js';

function newConfig(env = {}) {
  const root = makeTempDir('maxai-game-test-');
  const config = makeTestConfig(root, env);
  return { root, config };
}

async function startServer(config, fetchImpl) {
  const store = new SessionStore(config.sessionsDir);
  const provider = makeMockProvider([]);
  const agent = createAgent({ config, provider, store });
  const server = createAppServer({ config, provider, store, agent, fetchImpl });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  return { base, close: () => new Promise((resolve) => server.close(resolve)) };
}

test('3D game tools are registered with valid schemas', () => {
  for (const name of ['create_3d_game', 'search_game_assets', 'download_game_asset', 'list_3d_games', 'generate_game_asset']) {
    assert.ok(TOOL_NAMES.includes(name), `missing tool ${name}`);
  }
  for (const def of TOOL_DEFINITIONS.filter((d) => d.function.name.includes('game') || d.function.name === 'create_3d_game')) {
    assert.equal(def.type, 'function');
    assert.equal(typeof def.function.description, 'string');
    assert.equal(def.function.parameters.type, 'object');
    for (const req of def.function.parameters.required) {
      assert.ok(req in def.function.parameters.properties, `${def.function.name} requires unknown prop ${req}`);
    }
  }
});

test('create_3d_game scaffolds a complete playable site with vendored Three.js and serves it', async () => {
  const { root, config } = newConfig();
  const toolkit = createToolkit({ config });
  const raw = await toolkit.execute('create_3d_game', { title: 'Neon Runner', genre: 'runner', theme: 'neon', features: ['coins'] });
  const result = JSON.parse(raw);
  assert.equal(result.ok, true);
  assert.equal(result.kind, 'game');
  assert.equal(result.genre, 'runner');
  assert.equal(result.playable, true);
  assert.match(result.url, /\/sites\/neon-runner\/$/);
  const siteDir = path.join(root, 'sites', 'neon-runner');
  for (const rel of ['index.html', 'styles.css', 'game.js', 'game-manifest.json', 'vendor/three.module.min.js', 'vendor/three.core.min.js']) {
    assert.ok(fs.existsSync(path.join(siteDir, rel)), `missing ${rel}`);
  }
  const gameJs = fs.readFileSync(path.join(siteDir, 'game.js'), 'utf8');
  assert.match(gameJs, /import \* as THREE from '\.\/vendor\/three\.module\.min\.js'/);
  assert.match(gameJs, /PointerLock|requestPointerLock/);
  assert.match(gameJs, /touch/);
  assert.match(gameJs, /shadowMap/);
  assert.ok(!gameJs.includes('cdn.jsdelivr') && !gameJs.includes('unpkg.com'), 'no CDN imports');
  assert.ok(fs.statSync(path.join(siteDir, 'vendor', 'three.module.min.js')).size > 100000);

  const list = JSON.parse(await toolkit.execute('list_3d_games', {}));
  assert.equal(list.count, 1);
  assert.equal(list.games[0].slug, 'neon-runner');
  assert.equal(list.games[0].genre, 'runner');

  const { base, close } = await startServer(config);
  try {
    const index = await fetch(`${base}/sites/neon-runner/`);
    assert.equal(index.status, 200);
    const html = await index.text();
    assert.match(html, /Neon Runner/);
    assert.match(html, /id="game"/);
    const js = await fetch(`${base}/sites/neon-runner/game.js`);
    assert.equal(js.status, 200);
    assert.match(js.headers.get('content-type'), /javascript/);
    assert.match(await js.text(), /Neon Runner/);
    const vendor = await fetch(`${base}/sites/neon-runner/vendor/three.module.min.js`);
    assert.equal(vendor.status, 200);
    assert.ok((await vendor.arrayBuffer()).byteLength > 100000);

    const sites = await (await fetch(`${base}/api/sites`)).json();
    assert.equal(sites.sites[0].kind, 'game');
  } finally {
    await close();
  }
});

test('create_3d_game supports all genres and rejects unknown genres', async () => {
  const { root, config } = newConfig();
  const h = createGameHandlers({ config });
  for (const genre of GAME_GENRES) {
    const files = buildGameFiles({ title: `Test ${genre}`, slug: `test-${genre}`, genre, theme: 'forest' });
    assert.ok(files.some((f) => f.path === 'game.js'));
    assert.ok(files.some((f) => f.path === 'vendor/three.module.min.js'));
    const js = files.find((f) => f.path === 'game.js').content;
    assert.ok(js.includes(`"genre": "${genre}"`));
  }
  const res = await h.create_3d_game({ title: 'Maze', genre: 'maze', theme: 'space' });
  assert.equal(res.genre, 'maze');
  assert.ok(fs.existsSync(path.join(root, 'sites', res.slug, 'index.html')));
  await assert.rejects(() => h.create_3d_game({ title: 'Bad', genre: 'racing' }), /Unsupported genre/);
});

test('search_game_assets uses curated CC0 fallback when Poly Haven API fails', async () => {
  const failingFetch = async () => { throw new Error('network down'); };
  const result = await searchGameAssets({ query: 'rock', type: 'both', limit: 10, fetchImpl: failingFetch });
  assert.equal(result.source, 'fallback');
  assert.ok(result.assets.length > 0);
  assert.ok(CURATED_GAME_ASSETS.length >= 10);
  for (const a of result.assets) {
    assert.equal(a.license, 'CC0');
    assert.match(a.id + a.name + a.categories.join(' '), /rock/i);
  }
  // Live API mapping with a mocked Poly Haven response.
  const liveFetch = async () => new Response(JSON.stringify({
    custom_tree: { name: 'Custom Tree', categories: ['nature'], tags: ['tree'], thumbnail_url: 'https://cdn.polyhaven.com/asset_img/thumbs/custom_tree.png' },
  }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  const live = await searchGameAssets({ query: 'tree', type: 'models', fetchImpl: liveFetch });
  assert.equal(live.source, 'polyhaven');
  assert.equal(live.assets[0].id, 'custom_tree');
  assert.equal(live.assets[0].license, 'CC0');
});

test('download_game_asset rejects unsafe/private URLs and downloads safe public HTTPS into assets/', async () => {
  const { root, config } = newConfig();
  const h = createGameHandlers({ config });
  const game = await h.create_3d_game({ title: 'Asset Test', genre: 'sandbox', theme: 'neon' });
  for (const url of ['http://example.com/a.png', 'file:///etc/passwd', 'https://127.0.0.1/a.png', 'https://localhost/a.png', 'https://10.0.0.5/a.png', 'https://[::1]/a.png']) {
    await assert.rejects(() => h.download_game_asset({ slug: game.slug, url }), /HTTPS|private|Invalid|localhost|local/i, url);
  }
  const safeFetch = async () => new Response(Buffer.from('PNGDATA'), { status: 200, headers: { 'Content-Type': 'image/png', 'Content-Length': '7' } });
  const h2 = createGameHandlers({ config, fetchImpl: safeFetch });
  const ok = await h2.download_game_asset({ slug: game.slug, url: 'https://8.8.8.8/rock.png', filename: 'rock.png' });
  assert.equal(ok.ok, true);
  assert.equal(ok.path, 'assets/rock.png');
  assert.equal(ok.license, 'CC0');
  assert.equal(fs.readFileSync(path.join(root, 'sites', game.slug, 'assets', 'rock.png'), 'utf8'), 'PNGDATA');
  await assert.rejects(() => h2.download_game_asset({ slug: game.slug, url: 'https://8.8.8.8/a.png', filename: '../../evil.png' }), /Unsafe|Invalid/);
  await assert.rejects(() => h2.download_game_asset({ slug: 'missing-site', url: 'https://8.8.8.8/a.png' }), /not found/i);
});

test('/api/game-assets endpoint returns cached/fallback CC0 assets', async () => {
  const { config } = newConfig();
  const failingFetch = async () => { throw new Error('offline'); };
  const { base, close } = await startServer(config, failingFetch);
  try {
    const res = await fetch(`${base}/api/game-assets?q=tree&type=both&limit=6`);
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.source, 'fallback');
    assert.ok(Array.isArray(data.assets));
    assert.ok(data.assets.length > 0);
    assert.ok(data.assets.every((a) => a.license === 'CC0'));
    assert.match(data.assets[0].thumbnail, /^https:\/\//);
  } finally {
    await close();
  }
});

test('Game Studio UI and skill exist with Three.js hero, templates, games list and asset library', () => {
  const index = fs.readFileSync(path.join(process.cwd(), 'public', 'index.html'), 'utf8');
  assert.match(index, /data-section="game"/);
  assert.match(index, /id="view-game"/);
  assert.match(index, /3D Game Studio/);
  assert.match(index, /id="gameHeroCanvas"/);
  assert.match(index, /game-studio\.js/);
  for (const genre of ['runner', 'platformer', 'fps', 'arena', 'maze', 'tower-defense']) {
    assert.match(index, new RegExp(`data-genre="${genre}"`));
  }
  assert.match(index, /id="gamesGrid"/);
  assert.match(index, /id="gameAssetsGrid"/);
  assert.match(index, /id="gameAssetSearch"/);
  assert.match(index, /CC0/);
  const hero = fs.readFileSync(path.join(process.cwd(), 'public', 'game-studio.js'), 'utf8');
  assert.match(hero, /from '\/vendor\/three\.module\.min\.js'/);
  assert.ok(!hero.includes('cdn.jsdelivr') && !hero.includes('unpkg.com'));
  const app = fs.readFileSync(path.join(process.cwd(), 'public', 'app.js'), 'utf8');
  assert.match(app, /\/api\/game-assets/);
  assert.match(app, /loadGames/);
  assert.match(app, /makeGameCard/);
  assert.match(app, /data-game-prompt|gameTemplates/);
  const css = fs.readFileSync(path.join(process.cwd(), 'public', 'styles.css'), 'utf8');
  assert.match(css, /\.game-hero/);
  assert.match(css, /\.game-template-grid/);
  assert.match(css, /\.game-asset-grid/);
  assert.ok(fs.existsSync(path.join(process.cwd(), 'public', 'vendor', 'three.module.min.js')));
  assert.ok(fs.existsSync(path.join(process.cwd(), 'public', 'vendor', 'three.core.min.js')));

  const skill = fs.readFileSync(path.join(process.cwd(), 'skills', '3d-game-design', 'SKILL.md'), 'utf8');
  assert.match(skill, /^---\nname: 3D Game Design\ndescription: /);
  for (const word of ['Three.js', 'pointer lock', 'collision', 'runner', 'tower defense', 'touch', 'Poly Haven', 'CC0', 'create_3d_game']) {
    assert.match(skill, new RegExp(word, 'i'));
  }
  const pkg = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'package.json'), 'utf8'));
  assert.ok(pkg.dependencies && pkg.dependencies.three);
});
