import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { makeTempDir, makeTestConfig, makeMockProvider } from './helpers.js';
import { SessionStore } from '../src/sessions.js';
import { createAgent } from '../src/agent.js';
import { createAppServer } from '../server.js';
import { createToolkit, TOOL_NAMES } from '../src/tools/index.js';
import { createGameHandlers, searchGameAssets, GAME_ASSET_CATALOG } from '../src/tools/game.js';
import {
  GAME_ASSET_COUNT,
  POLYHAVEN_ASSETS,
  RUNTIME_CATALOG,
  getGameAsset,
  listGameAssetCategories,
  searchCatalog,
  loadAssetThumb,
  loadAssetFile,
  assetThumbSvg,
  getAssetCacheDir,
} from '../src/game-assets.js';
import { RUNTIME_ASSETS, createRuntimeAssets } from '../public/game-assets/runtime-assets.js';
import { GAME_GENRES, buildGameFiles } from '../src/tools/game-templates.js';

function newConfig(env = {}) {
  const root = makeTempDir('maxai-assets-test-');
  const config = makeTestConfig(root, env);
  config.assetCacheDir = path.join(root, 'data', 'asset-cache');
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

test('asset catalog has 250-300 entries with complete metadata and categories', () => {
  assert.ok(GAME_ASSET_COUNT >= 250, `expected >=250 assets, got ${GAME_ASSET_COUNT}`);
  assert.ok(GAME_ASSET_COUNT <= 300, `expected <=300 assets, got ${GAME_ASSET_COUNT}`);
  assert.equal(GAME_ASSET_COUNT, GAME_ASSET_CATALOG.length);
  assert.ok(POLYHAVEN_ASSETS.length >= 100);
  assert.ok(RUNTIME_CATALOG.length >= 100);
  const ids = new Set();
  for (const a of GAME_ASSET_CATALOG) {
    assert.ok(a.id && !ids.has(a.id), `duplicate or missing id: ${a.id}`);
    ids.add(a.id);
    assert.ok(a.name && a.type && Array.isArray(a.categories) && a.categories.length);
    assert.ok(Array.isArray(a.tags) && a.tags.length);
    assert.ok(a.thumbnail && a.thumbnailProxy);
    assert.ok(a.license && a.source);
  }
  const types = new Set(GAME_ASSET_CATALOG.map((a) => a.type));
  for (const t of ['models', 'textures', 'ui', 'sounds']) assert.ok(types.has(t), `missing type ${t}`);
  const cats = new Set(listGameAssetCategories().map((c) => c.name));
  for (const c of ['nature', 'props', 'buildings', 'vehicles', 'weapons', 'pickups', 'characters', 'environments', 'ui-sprites', 'sounds', 'procedural', 'polyhaven']) {
    assert.ok(cats.has(c), `missing category ${c}`);
  }
  const ph = GAME_ASSET_CATALOG.filter((a) => a.source === 'polyhaven');
  assert.ok(ph.every((a) => a.license === 'CC0' && a.phId && a.filesUrl && a.pageUrl));
  assert.ok(ph.every((a) => a.thumbnail.startsWith('https://cdn.polyhaven.com/')));
  assert.ok(ph.every((a) => a.thumbnailProxy === `/api/game-assets/thumb/${a.id}`));
  const proc = GAME_ASSET_CATALOG.filter((a) => a.source === 'max-procedural');
  assert.ok(proc.every((a) => a.thumbnail.startsWith('/api/game-assets/thumb/')));
  const found = searchCatalog({ query: 'rock', type: 'models', limit: 20 });
  assert.ok(found.matched > 0 && found.assets.length > 0);
  assert.ok(getGameAsset('rt_pine_tree') && getGameAsset('ph_model_rock_07'));
});

test('runtime asset module builds 100+ real Three.js meshes offline', () => {
  assert.ok(RUNTIME_ASSETS.length >= 100);
  assert.equal(RUNTIME_ASSETS.length, RUNTIME_CATALOG.length);
  const RA = createRuntimeAssets(THREE);
  assert.equal(RA.count, RUNTIME_ASSETS.length);
  assert.ok(RA.names.length >= 100);
  for (const entry of RUNTIME_ASSETS) {
    const obj = RA.build(entry.id);
    assert.ok(obj && obj.isObject3D, `${entry.id} did not build`);
    let meshes = 0;
    let materials = new Set();
    obj.traverse((o) => { if (o.isMesh) { meshes += 1; materials.add(o.material); } });
    assert.ok(meshes >= 1, `${entry.id} has no meshes`);
    assert.ok(materials.size >= 1, `${entry.id} has no materials`);
    assert.equal(obj.userData.assetId, entry.id);
  }
  assert.equal(RA.build('rt_pine_tree').isGroup, true);
  assert.throws(() => RA.build('does_not_exist'), /Unknown runtime asset/);
  const scaled = RA.build('rt_crate_wood', { scale: 2 });
  assert.equal(scaled.scale.x, 2);
});

test('thumbnails are proxied + disk-cached with local SVG fallback', async () => {
  const { config, root } = newConfig();
  const cacheDir = getAssetCacheDir(config);
  // Poly Haven offline -> SVG fallback, cached on disk.
  let calls = 0;
  const failingFetch = async () => { calls += 1; throw new Error('offline'); };
  const fallback = await loadAssetThumb('ph_model_rock_07', { config, fetchImpl: failingFetch });
  assert.equal(fallback.source, 'local-svg-fallback');
  assert.match(fallback.contentType, /image\/svg\+xml/);
  assert.match(fallback.body.toString('utf8'), /<svg/);
  assert.ok(fs.existsSync(path.join(cacheDir, 'thumbs', 'ph_model_rock_07.svg')));
  // Second call is served from disk without refetching.
  const cached = await loadAssetThumb('ph_model_rock_07', { config, fetchImpl: failingFetch });
  assert.equal(cached.cached, true);
  assert.equal(calls, 1);

  // Poly Haven online -> proxied image bytes cached as png.
  const pngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4]);
  let fetchedUrl = '';
  const okFetch = async (url) => {
    fetchedUrl = String(url);
    return new Response(pngBytes, { status: 200, headers: { 'Content-Type': 'image/png' } });
  };
  const live = await loadAssetThumb('ph_model_pine_tree_01', { config, fetchImpl: okFetch });
  assert.equal(live.source, 'polyhaven-proxy');
  assert.equal(live.contentType, 'image/png');
  assert.match(fetchedUrl, /cdn\.polyhaven\.com/);
  assert.ok(fs.existsSync(path.join(cacheDir, 'thumbs', 'ph_model_pine_tree_01.png')));
  const liveCached = await loadAssetThumb('ph_model_pine_tree_01', { config, fetchImpl: async () => { throw new Error('should not fetch'); } });
  assert.equal(liveCached.source, 'disk-cache');

  // Procedural asset -> generated SVG.
  const proc = await loadAssetThumb('rt_pine_tree', { config, fetchImpl: failingFetch });
  assert.equal(proc.source, 'local-svg');
  assert.match(proc.body.toString('utf8'), /Stylized Pine Tree/);
  assert.match(assetThumbSvg(getGameAsset('snd_gunshot')), /<svg/);
  assert.equal(await loadAssetThumb('nope_missing', { config, fetchImpl: failingFetch }), null);
  assert.ok(root);
});

test('asset file proxy caches files and handles procedural descriptors + unsafe URLs', async () => {
  const { config } = newConfig();
  const cacheDir = getAssetCacheDir(config);
  const proc = await loadAssetFile({ id: 'rt_pine_tree', config, fetchImpl: async () => { throw new Error('no'); } });
  assert.match(proc.contentType, /application\/json/);
  const desc = JSON.parse(proc.body.toString('utf8'));
  assert.equal(desc.type, 'procedural');
  assert.equal(desc.runtimeBuilder, 'pineTree');

  const fileBytes = Buffer.from('GLTFDATA');
  let apiCalls = 0;
  let fileCalls = 0;
  const proxyFetch = async (url) => {
    const u = String(url);
    if (u.includes('api.polyhaven.com/files/')) {
      apiCalls += 1;
      return new Response(JSON.stringify({ gltf: { '1k': { gltf: { url: 'https://dl.polyhaven.org/file/rock_07_1k.gltf', size: fileBytes.length } } } }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (u.startsWith('https://dl.polyhaven.org/')) {
      fileCalls += 1;
      return new Response(fileBytes, { status: 200, headers: { 'Content-Type': 'model/gltf+json' } });
    }
    throw new Error(`unexpected url ${u}`);
  };
  const got = await loadAssetFile({ id: 'ph_model_rock_07', config, fetchImpl: proxyFetch });
  assert.equal(got.source, 'proxy');
  assert.equal(got.body.toString('utf8'), 'GLTFDATA');
  assert.equal(got.contentType, 'model/gltf+json');
  assert.ok(fs.existsSync(path.join(cacheDir, 'files', 'ph_model_rock_07.bin')));
  const cached = await loadAssetFile({ id: 'ph_model_rock_07', config, fetchImpl: proxyFetch });
  assert.equal(cached.source, 'disk-cache');
  assert.equal(apiCalls, 1);
  assert.equal(fileCalls, 1);

  const badProto = await loadAssetFile({ id: 'ph_model_rock_07', url: 'http://example.com/a.gltf', config, fetchImpl: proxyFetch });
  assert.equal(badProto.status, 400);
  const missing = await loadAssetFile({ id: 'no_such_asset', config, fetchImpl: proxyFetch });
  assert.equal(missing.status, 404);
});

test('/api/game-assets exposes 300 assets and proxy thumb/file endpoints work', async () => {
  const { config, root } = newConfig();
  const offline = async () => { throw new Error('offline'); };
  const { base, close } = await startServer(config, offline);
  try {
    const res = await fetch(`${base}/api/game-assets?type=both&limit=60`);
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.ok(data.count >= 250, `count ${data.count}`);
    assert.equal(data.total, GAME_ASSET_COUNT);
    assert.equal(data.catalogCount, GAME_ASSET_COUNT);
    assert.equal(data.assets.length, 60);
    assert.ok(Array.isArray(data.categories) && data.categories.length > 5);
    assert.ok(data.assets.every((a) => a.id && a.thumbnailProxy));

    const filtered = await (await fetch(`${base}/api/game-assets?type=models&category=weapons&limit=50`)).json();
    assert.ok(filtered.assets.length >= 10);
    assert.ok(filtered.assets.every((a) => a.categories.includes('weapons')));

    const thumbPh = await fetch(`${base}/api/game-assets/thumb/ph_model_rock_07`);
    assert.equal(thumbPh.status, 200);
    assert.match(thumbPh.headers.get('content-type'), /image\/svg\+xml/);
    assert.match(await thumbPh.text(), /<svg/);

    const thumbRt = await fetch(`${base}/api/game-assets/thumb/rt_pine_tree`);
    assert.equal(thumbRt.status, 200);
    assert.match(thumbRt.headers.get('content-type'), /image\/svg\+xml/);

    const thumbMissing = await fetch(`${base}/api/game-assets/thumb/not_a_real_asset`);
    assert.equal(thumbMissing.status, 404);

    const fileProc = await fetch(`${base}/api/game-assets/file/rt_crate_loot`);
    assert.equal(fileProc.status, 200);
    const desc = await fileProc.json();
    assert.equal(desc.runtimeBuilder, 'crateLoot');

    const fileBad = await fetch(`${base}/api/game-assets/file/ph_model_rock_07?url=${encodeURIComponent('http://example.com/x.gltf')}`);
    assert.equal(fileBad.status, 400);
  } finally {
    await close();
  }
  // Thumb cache was written under data/asset-cache.
  assert.ok(fs.existsSync(path.join(root, 'data', 'asset-cache', 'thumbs', 'ph_model_rock_07.svg')));
});

test('game asset tools: search, get, bundle and download procedural/Poly Haven assets', async () => {
  for (const name of ['get_game_asset', 'bundle_game_assets', 'search_game_assets', 'download_game_asset', 'create_3d_game']) {
    assert.ok(TOOL_NAMES.includes(name), `missing tool ${name}`);
  }
  const { config, root } = newConfig();
  const offline = async () => { throw new Error('offline'); };
  const h = createGameHandlers({ config, fetchImpl: offline });

  const searched = await h.search_game_assets({ query: 'pine', type: 'models', limit: 10 });
  assert.ok(searched.assets.length > 0);
  assert.ok(searched.total >= 250);
  assert.ok(searched.assets.some((a) => a.id === 'rt_pine_tree'));
  const summary = await h.get_game_asset({});
  assert.ok(summary.count >= 250);
  assert.ok(summary.categories.length > 5);
  const one = await h.get_game_asset({ id: 'rt_pine_tree' });
  assert.equal(one.asset.runtimeBuilder, 'pineTree');
  assert.match(one.thumbUrl, /\/api\/game-assets\/thumb\/rt_pine_tree/);
  await assert.rejects(() => h.get_game_asset({ id: 'nope' }), /Unknown game asset/);

  const game = await h.create_3d_game({ title: 'Asset Bundle Test', genre: 'battle-royale', theme: 'forest', assets: ['rt_pine_tree', 'ph_model_rock_07'] });
  const bundled = await h.bundle_game_assets({ slug: game.slug, asset_ids: ['rt_pine_tree', 'rt_crate_loot', 'missing_asset'] });
  assert.equal(bundled.ok, true);
  assert.equal(bundled.count, 2);
  assert.deepEqual(bundled.missing, ['missing_asset']);
  assert.ok(fs.existsSync(path.join(root, 'sites', game.slug, 'assets', 'runtime-assets.js')));
  const bundle = JSON.parse(fs.readFileSync(path.join(root, 'sites', game.slug, 'assets', 'bundle.json'), 'utf8'));
  assert.equal(bundle.count, 2);
  assert.equal(bundle.assets[0].runtimeBuilder, 'pineTree');

  const dlProc = await h.download_game_asset({ slug: game.slug, asset_id: 'rt_rock_medium' });
  assert.equal(dlProc.ok, true);
  assert.equal(dlProc.procedural, true);
  assert.equal(dlProc.runtimeBuilder, 'rockMedium');
  assert.ok(fs.existsSync(path.join(root, 'sites', game.slug, 'assets', 'rt_rock_medium.asset.json')));
  assert.ok(fs.existsSync(path.join(root, 'sites', game.slug, 'assets', 'runtime-assets.js')));

  const fileBytes = Buffer.from('GLTFDATA');
  const proxyFetch = async (url) => {
    const u = String(url);
    if (u.includes('api.polyhaven.com/files/')) {
      return new Response(JSON.stringify({ gltf: { '1k': { gltf: { url: 'https://dl.polyhaven.org/file/rock_07_1k.gltf' } } } }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    return new Response(fileBytes, { status: 200, headers: { 'Content-Type': 'model/gltf+json' } });
  };
  const h2 = createGameHandlers({ config, fetchImpl: proxyFetch });
  const dlPh = await h2.download_game_asset({ slug: game.slug, asset_id: 'ph_model_rock_07' });
  assert.equal(dlPh.ok, true);
  assert.equal(dlPh.path, 'assets/rock_07/rock_07.gltf');
  assert.equal(dlPh.license, 'CC0');
  assert.equal(fs.readFileSync(path.join(root, 'sites', game.slug, 'assets', 'rock_07', 'rock_07.gltf'), 'utf8'), 'GLTFDATA');
});

test('battle-royale and survival games are complete, bundled offline and served', async () => {
  const { config, root } = newConfig();
  const h = createGameHandlers({ config });
  const br = await h.create_3d_game({ title: 'Storm Island Royale', genre: 'battle-royale', theme: 'forest' });
  assert.equal(br.ok, true);
  assert.equal(br.genre, 'battle-royale');
  assert.equal(br.assetLibrary, GAME_ASSET_COUNT);
  assert.ok(br.runtimeAssets >= 100);
  const brDir = path.join(root, 'sites', br.slug);
  for (const rel of ['index.html', 'styles.css', 'game.js', 'assets/runtime-assets.js', 'vendor/three.module.min.js', 'vendor/three.core.min.js']) {
    assert.ok(fs.existsSync(path.join(brDir, rel)), `missing ${rel}`);
  }
  const brJs = fs.readFileSync(path.join(brDir, 'game.js'), 'utf8');
  for (const kw of ['battle-royale', 'storm', 'minimap', 'loot', 'tracer', 'armor', 'ammo', 'bot', 'requestPointerLock', 'touch', 'shadowMap', 'createRuntimeAssets', 'ACESFilmicToneMapping']) {
    assert.match(brJs, new RegExp(kw, 'i'), `battle-royale game missing ${kw}`);
  }
  const brHtml = fs.readFileSync(path.join(brDir, 'index.html'), 'utf8');
  assert.match(brHtml, /id="minimap"/);
  assert.match(brHtml, /id="gameStats"/);
  assert.match(brHtml, /id="stormVignette"/);

  const sv = await h.create_3d_game({ title: 'Wilderness Survival', genre: 'survival', theme: 'forest' });
  assert.equal(sv.genre, 'survival');
  const svDir = path.join(root, 'sites', sv.slug);
  const svJs = fs.readFileSync(path.join(svDir, 'game.js'), 'utf8');
  for (const kw of ['survival', 'hunger', 'campfire', 'zombie', 'dayLength', 'buildBar', 'wood', 'stone', 'food', 'createRuntimeAssets', 'touch']) {
    assert.match(svJs, new RegExp(kw, 'i'), `survival game missing ${kw}`);
  }
  assert.match(fs.readFileSync(path.join(svDir, 'index.html'), 'utf8'), /id="buildBar"/);
  assert.match(fs.readFileSync(path.join(svDir, 'game-manifest.json'), 'utf8'), /"genre": "survival"/);

  const list = JSON.parse(await (await createToolkit({ config }).execute('list_3d_games', {})).toString());
  assert.equal(list.count, 2);
  assert.ok(list.games.some((g) => g.genre === 'battle-royale'));
  assert.ok(list.games.some((g) => g.genre === 'survival'));

  const { base, close } = await startServer(config);
  try {
    for (const [slug, word] of [[br.slug, 'Storm Island Royale'], [sv.slug, 'Wilderness Survival']]) {
      const index = await fetch(`${base}/sites/${slug}/`);
      assert.equal(index.status, 200);
      assert.match(await index.text(), new RegExp(word));
      const js = await fetch(`${base}/sites/${slug}/game.js`);
      assert.equal(js.status, 200);
      assert.match(js.headers.get('content-type'), /javascript/);
      const runtime = await fetch(`${base}/sites/${slug}/assets/runtime-assets.js`);
      assert.equal(runtime.status, 200);
      const text = await runtime.text();
      assert.match(text, /createRuntimeAssets/);
      assert.match(text, /rt_pine_tree/);
      const vendor = await fetch(`${base}/sites/${slug}/vendor/three.module.min.js`);
      assert.equal(vendor.status, 200);
    }
  } finally {
    await close();
  }
});

test('Game Studio UI includes Battle Royale + Survival templates, category filter and proxy thumbnails', () => {
  const index = fs.readFileSync(path.join(process.cwd(), 'public', 'index.html'), 'utf8');
  for (const genre of GAME_GENRES) assert.match(index, new RegExp(`data-genre="${genre}"`));
  assert.match(index, /Battle Royale/);
  assert.match(index, /Survival/);
  assert.match(index, /id="gameAssetCategory"/);
  assert.match(index, /300 assets/);
  const app = fs.readFileSync(path.join(process.cwd(), 'public', 'app.js'), 'utf8');
  assert.match(app, /\/api\/game-assets\/thumb\//);
  assert.match(app, /thumbnailProxy/);
  assert.match(app, /gameAssetCategory/);
  const skill = fs.readFileSync(path.join(process.cwd(), 'skills', '3d-game-design', 'SKILL.md'), 'utf8');
  for (const word of ['battle royale', 'survival', 'Quality checklist', 'runtime-assets.js', '300-asset', 'never a 1-second plain box']) {
    assert.match(skill, new RegExp(word, 'i'));
  }
  const prompt = fs.readFileSync(path.join(process.cwd(), 'src', 'prompt.js'), 'utf8');
  assert.match(prompt, /battle-royale/);
  assert.match(prompt, /survival/);
  assert.match(prompt, /Quality checklist/);
});

test('3D game skill and prompt teach correct asset loading and error prevention', () => {
  const skill = fs.readFileSync(path.join(process.cwd(), 'skills', '3d-game-design', 'SKILL.md'), 'utf8');
  for (const word of [
    'Common errors and fixes',
    'RA.has(',
    'SRGBColorSpace',
    'never hotlink',
    'Unknown runtime asset',
    'node --check',
    'relative paths',
    'fallback',
    'download_game_asset',
    'bundle_game_assets',
  ]) {
    assert.match(skill, new RegExp(word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'));
  }
  const prompt = fs.readFileSync(path.join(process.cwd(), 'src', 'prompt.js'), 'utf8');
  for (const word of ['load_skill 3d-game-design', 'RA.has(id)', 'never hotlink remote URLs', 'before publishing', 'exact blocker']) {
    assert.match(prompt, new RegExp(word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'));
  }
});

test('Game Studio asset click opens preview modal and sends build/place prompts directly', () => {
  const app = fs.readFileSync(path.join(process.cwd(), 'public', 'app.js'), 'utf8');
  for (const word of ['openAssetModal', 'assetBuildPrompt', 'Is asset se game banao', 'Existing game me lagao', 'sendMessage(assetBuildPrompt']) {
    assert.ok(app.includes(word), `app.js missing: ${word}`);
  }
  assert.doesNotMatch(app, /card\.addEventListener\('click', \(\) => \{\s*prefillChat/);
  const css = fs.readFileSync(path.join(process.cwd(), 'public', 'styles.css'), 'utf8');
  assert.match(css, /\.asset-modal/);
});

test('bundle_game_assets supports all:true (all 300 assets) and UI has load-all + multi-select controls', async () => {
  const { root, config } = newConfig();
  const h = createGameHandlers({ config, fetchImpl: async () => new Response('{}', { status: 404 }) });
  const game = await h.create_3d_game({ title: 'Bundle All Test', genre: 'sandbox', theme: 'forest' });
  const res = await h.bundle_game_assets({ slug: game.slug, all: true });
  assert.equal(res.count, 300);
  const bundle = JSON.parse(fs.readFileSync(path.join(root, 'sites', game.slug, 'assets', 'bundle.json'), 'utf8'));
  assert.equal(bundle.assets.length, 300);
  const index = fs.readFileSync(path.join(process.cwd(), 'public', 'index.html'), 'utf8');
  for (const id of ['gameAssetLoadAll', 'gameAssetSelectAll', 'gameAssetClearSel', 'gameAssetUseSelected', 'gameAssetUseTarget', 'gameAssetSelectedCount']) {
    assert.ok(index.includes(`id="${id}"`), `index missing ${id}`);
  }
  for (const word of ['Load all 300 assets', 'Select all 300', 'Use selected']) {
    assert.ok(index.includes(word), `index missing ${word}`);
  }
  const app = fs.readFileSync(path.join(process.cwd(), 'public', 'app.js'), 'utf8');
  for (const word of ['selectedAssetPrompt', 'bundle_game_assets', 'all: true', 'game-asset-check', 'loadGameAssets(\'\', \'\', { all: true })']) {
    assert.ok(app.includes(word), `app missing ${word}`);
  }
});

test('real Poly Haven GLTF bundle downloads gltf + bin + textures and games bundle GLTFLoader/asset-loader', async () => {
  const { root, config } = newConfig();
  const calls = [];
  const fakeFetch = async (url) => {
    calls.push(String(url));
    if (String(url) === 'https://api.polyhaven.com/files/rock_07') {
      return new Response(JSON.stringify({
        gltf: {
          '1k': {
            gltf: {
              url: 'https://dl.polyhaven.org/file/rock_07_1k.gltf',
              include: {
                'rock_07.bin': { url: 'https://dl.polyhaven.org/file/rock_07.bin' },
                'textures/rock_07_diff_1k.jpg': { url: 'https://dl.polyhaven.org/file/rock_07_diff_1k.jpg' },
              },
            },
          },
        },
      }), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    if (String(url).endsWith('.gltf')) return new Response('{"asset":{"version":"2.0"}}', { status: 200 });
    if (String(url).endsWith('.bin')) return new Response('BINDATA', { status: 200 });
    return new Response('JPGDATA', { status: 200 });
  };
  const h = createGameHandlers({ config, fetchImpl: fakeFetch });
  const game = await h.create_3d_game({ title: 'Real Asset Test', genre: 'sandbox', theme: 'forest' });
  const res = await h.download_game_asset({ slug: game.slug, asset_id: 'ph_model_rock_07' });
  assert.equal(res.ok, true);
  assert.equal(res.source, 'polyhaven-bundle');
  assert.equal(res.entry, 'assets/rock_07/rock_07.gltf');
  assert.ok(res.files.includes('assets/rock_07/rock_07.bin'));
  assert.ok(res.files.includes('assets/rock_07/textures/rock_07_diff_1k.jpg'));
  assert.ok(fs.existsSync(path.join(root, 'sites', game.slug, 'assets/rock_07/rock_07.gltf')));
  assert.ok(fs.existsSync(path.join(root, 'sites', game.slug, 'assets/rock_07/textures/rock_07_diff_1k.jpg')));
  // Game site bundles vendored loader + helper with relative imports only.
  assert.ok(fs.existsSync(path.join(root, 'sites', game.slug, 'vendor/GLTFLoader.js')));
  assert.ok(fs.existsSync(path.join(root, 'sites', game.slug, 'vendor/BufferGeometryUtils.js')));
  const helper = fs.readFileSync(path.join(root, 'sites', game.slug, 'assets/asset-loader.js'), 'utf8');
  assert.match(helper, /GLTFLoader/);
  assert.match(helper, /loadGLTF/);
  assert.match(helper, /waitAll/);
  const loader = fs.readFileSync(path.join(root, 'sites', game.slug, 'vendor/GLTFLoader.js'), 'utf8');
  assert.match(loader, /from '\.\/three\.module\.min\.js'/);
  assert.doesNotMatch(loader, /from 'three'/);
});
