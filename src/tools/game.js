// 3D Game Studio tools: scaffold playable Three.js games, search/download CC0 assets.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  createHostingStore,
  resolvePublicBase,
  validateSlug,
  normalizeSitePath,
} from '../hosting.js';
import { assertPublicUrlResolved } from './net-guard.js';
import { captureScreenshots } from './browser.js';
import { buildGameFiles, GAME_GENRES, GENRE_LABELS, GENRE_CONTROLS } from './game-templates.js';
import { generateImage } from './image.js';
import {
  GAME_ASSET_CATALOG,
  GAME_ASSET_COUNT,
  POLYHAVEN_ASSETS,
  RUNTIME_CATALOG,
  getGameAsset,
  searchCatalog,
  listGameAssetCategories,
  loadAssetFile,
  loadAssetThumb,
  getAssetCacheDir,
  assetThumbSvg,
} from '../game-assets.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..', '..');
const RUNTIME_ASSET_MODULE = path.join(REPO_ROOT, 'public', 'game-assets', 'runtime-assets.js');

const fn = (name, description, properties = {}, required = []) => ({
  type: 'function',
  function: { name, description, parameters: { type: 'object', properties, required } },
});

export const MAX_GAME_ASSET_BYTES = 20 * 1024 * 1024;
export const POLYHAVEN_TIMEOUT_MS = 4500;

/** Curated CC0 Poly Haven assets (kept exported for backwards compatibility). */
export const CURATED_GAME_ASSETS = POLYHAVEN_ASSETS;

/** Re-export the full 300-entry catalog for tooling/tests. */
export { GAME_ASSET_CATALOG, GAME_ASSET_COUNT, getGameAsset };

const assetCache = new Map();
const ASSET_CACHE_TTL_MS = 5 * 60 * 1000;

function normalizeAsset(id, raw, type) {
  const categories = Array.isArray(raw?.categories) ? raw.categories : [];
  const tags = Array.isArray(raw?.tags) ? raw.tags : [];
  return {
    id,
    name: raw?.name || id.replace(/[_-]+/g, ' '),
    type: raw?.type || type,
    categories,
    tags,
    thumbnail: raw?.thumbnail_url || raw?.thumbnail || `https://cdn.polyhaven.com/asset_img/thumbs/${id}.png?width=320&height=320`,
    thumbnailProxy: `/api/game-assets/thumb/${encodeURIComponent(id)}`,
    license: 'CC0',
    source: 'polyhaven',
    filesUrl: `https://api.polyhaven.com/files/${id}`,
    pageUrl: `https://polyhaven.com/a/${id}`,
  };
}

function filterAssets(list, query) {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return list;
  const tokens = q.split(/\s+/).filter(Boolean);
  return list.filter((a) => {
    const hay = `${a.id} ${a.name} ${(a.categories || []).join(' ')} ${(a.tags || []).join(' ')}`.toLowerCase();
    return tokens.every((t) => hay.includes(t));
  });
}

async function fetchPolyHavenType(type, fetchImpl) {
  const key = `type:${type}`;
  const cached = assetCache.get(key);
  if (cached && Date.now() - cached.at < ASSET_CACHE_TTL_MS) return cached.data;
  const res = await fetchImpl(`https://api.polyhaven.com/assets?t=${encodeURIComponent(type)}`, {
    headers: { Accept: 'application/json', 'User-Agent': 'max-ai-game-studio' },
    signal: AbortSignal.timeout(POLYHAVEN_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`Poly Haven API HTTP ${res.status}`);
  const data = await res.json();
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('Poly Haven API returned unexpected JSON');
  const list = Object.entries(data)
    .slice(0, 600)
    .map(([id, raw]) => normalizeAsset(id, raw, type));
  assetCache.set(key, { at: Date.now(), data: list });
  return list;
}

/**
 * Search the 300-entry Max AI game asset catalog (Poly Haven CC0 + procedural
 * runtime builders + UI sprites + sounds). Optionally merges live Poly Haven
 * results (short timeout) and always falls back to the local catalog.
 * @returns {Promise<{assets:object[], query:string, type:string, source:string, count:number, total:number, matched:number}>}
 */
export async function searchGameAssets({ query = '', type = 'models', category = '', limit = 12, offset = 0, fetchImpl = globalThis.fetch, live = true } = {}) {
  const rawType = String(type || 'models').toLowerCase();
  const wanted = ['models', 'textures', 'ui', 'sounds'].includes(rawType)
    ? rawType
    : ['both', 'all'].includes(rawType) ? 'both' : 'models';
  const max = Math.max(1, Math.min(400, Number(limit) || 12));
  const q = String(query || '').trim();
  const cat = String(category || '').trim();
  const catalog = searchCatalog({ query: q, type: wanted, category: cat, limit: max, offset });
  let assets = catalog.assets;
  let source = 'catalog';

  // Live Poly Haven enrichment (never required; short timeout, catalog is the source of truth).
  if (live && !cat && q && typeof fetchImpl === 'function' && (wanted === 'both' || wanted === 'models' || wanted === 'textures')) {
    try {
      const types = wanted === 'both' ? ['models', 'textures'] : [wanted];
      const lists = await Promise.all(types.map((t) => fetchPolyHavenType(t, fetchImpl)));
      const liveFiltered = filterAssets(lists.flat(), q);
      if (liveFiltered.length) {
        const seen = new Set(assets.map((a) => a.id));
        const extra = liveFiltered
          .filter((a) => !seen.has(a.id))
          .map((a) => ({ ...a, thumbnailProxy: `/api/game-assets/thumb/${encodeURIComponent(a.id)}?ph=1` }));
        assets = [...extra.slice(0, Math.min(4, max)), ...assets].slice(0, max);
        source = 'polyhaven';
      } else if (!assets.length) {
        source = 'catalog';
      }
    } catch {
      source = 'fallback';
    }
  }
  return {
    assets,
    query: q,
    type: wanted,
    category: cat || null,
    source,
    count: assets.length,
    matched: catalog.matched,
    total: GAME_ASSET_COUNT,
    catalogCount: GAME_ASSET_COUNT,
  };
}

function safeAssetFilename(name, fallback = 'asset') {
  const base = path.basename(String(name || fallback));
  const cleaned = base.replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 90);
  return cleaned || `${fallback}.bin`;
}

function extFromUrl(url, fallback = 'bin') {
  try {
    const ext = path.extname(new URL(url).pathname).replace(/^\./, '').toLowerCase();
    if (/^[a-z0-9]{1,6}$/.test(ext)) return ext;
  } catch { /* ignore */ }
  return fallback;
}

async function validateAssetUrl(url) {
  let parsed;
  try {
    parsed = new URL(String(url));
  } catch {
    throw new Error('Invalid asset URL.');
  }
  if (parsed.protocol !== 'https:') throw new Error('Only public HTTPS asset URLs are allowed.');
  if (parsed.username || parsed.password) throw new Error('URLs with embedded credentials are not allowed.');
  await assertPublicUrlResolved(parsed.toString());
  return parsed;
}

function pickFileFromPolyHaven(files, kind = 'auto') {
  const candidates = [];
  const walk = (node, trail) => {
    if (!node || typeof node !== 'object') return;
    if (typeof node.url === 'string' && node.url.startsWith('https://')) {
      candidates.push({ url: node.url, size: Number(node.size) || 0, trail: trail.join('/') });
      return;
    }
    for (const [k, v] of Object.entries(node)) {
      if (v && typeof v === 'object') walk(v, [...trail, k]);
    }
  };
  if (files?.gltf && kind !== 'texture') {
    const res = files.gltf['1k'] ? '1k' : Object.keys(files.gltf)[0];
    if (res && files.gltf[res]) walk(files.gltf[res], ['gltf', res]);
  }
  if (!candidates.length || kind === 'texture') {
    const texKey = Object.keys(files || {}).find((k) => !['gltf', 'blend', 'fbx', 'usd'].includes(k.toLowerCase()));
    if (texKey) {
      const res = files[texKey]['1k'] ? '1k' : Object.keys(files[texKey])[0];
      if (res && files[texKey][res]) walk(files[texKey][res], [texKey, res]);
    }
  }
  if (!candidates.length) walk(files, []);
  if (!candidates.length) throw new Error('No downloadable file found for this Poly Haven asset.');
  candidates.sort((a, b) => {
    const score = (c) => (/\.(gltf|glb|jpg|jpeg|png|webp)$/i.test(c.url) ? 0 : 1) + (c.size > MAX_GAME_ASSET_BYTES ? 10 : 0);
    return score(a) - score(b);
  });
  return candidates[0];
}

async function downloadToSite({ slug, url, filename, config, fetchImpl, store, extra = {} }) {
  const s = validateSlug(slug);
  store.getSite(s); // must exist
  const parsed = await validateAssetUrl(url);
  const res = await fetchImpl(parsed.toString(), {
    headers: { 'User-Agent': 'max-ai-game-studio' },
    signal: AbortSignal.timeout(Math.min(20000, config.requestTimeoutMs || 15000)),
    redirect: 'follow',
  });
  if (!res.ok) throw new Error(`Asset download failed: HTTP ${res.status}`);
  const lengthHeader = Number(res.headers?.get?.('content-length') || 0);
  if (lengthHeader > MAX_GAME_ASSET_BYTES) {
    throw new Error(`Asset is too large (${lengthHeader} bytes). Limit is ${Math.round(MAX_GAME_ASSET_BYTES / (1024 * 1024))}MB.`);
  }
  const buffer = Buffer.from(await res.arrayBuffer());
  if (buffer.length > MAX_GAME_ASSET_BYTES) {
    throw new Error(`Asset is too large (${buffer.length} bytes). Limit is ${Math.round(MAX_GAME_ASSET_BYTES / (1024 * 1024))}MB.`);
  }
  if (!buffer.length) throw new Error('Asset download returned an empty file.');
  if (filename && (/[\\/]/.test(filename) || filename.includes('..'))) {
    throw new Error('Unsafe asset filename: path separators and ".." are not allowed.');
  }
  const name = safeAssetFilename(filename || `${extra.id || 'asset'}.${extFromUrl(parsed.toString())}`);
  const rel = normalizeSitePath(`assets/${name}`);
  const dir = store.siteDir(s);
  const abs = path.resolve(dir, rel);
  if (!abs.startsWith(dir + path.sep)) throw new Error('Unsafe asset path.');
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, buffer);
  const publicBase = resolvePublicBase(config.env || process.env, '');
  return {
    ok: true,
    slug: s,
    assetId: extra.id || null,
    path: rel,
    size: buffer.length,
    url: `${publicBase}/sites/${s}/${rel}`,
    license: 'CC0',
  };
}

export const GAME_TOOL_DEFINITIONS = [
  fn(
    'create_3d_game',
    'Build and publish a COMPLETE, polished 3D Three.js game to the built-in hosting platform (sites/<slug>/) and return its live URL. Scaffolds index.html, styles.css, game.js, assets/runtime-assets.js (116 offline procedural mesh builders) and locally vendored Three.js (no CDN, works offline). Full games include rich multi-part low-poly worlds, sky/fog/ACES tone mapping, shadows, particles, keyboard + mouse + touch controls, HUD/minimap, restart, win/lose or endless loop. Genres: battle-royale, survival, runner, platformer, fps, arena, maze, tower-defense, sandbox. Use this whenever the user asks for a 3D game — never output a bare cube demo or code snippets.',
    {
      title: { type: 'string', description: 'Game title, e.g. "Neon Runner".' },
      slug: { type: 'string', description: 'Optional URL slug (2-48 lowercase letters, numbers, hyphens). Auto-generated from title when omitted.' },
      genre: { type: 'string', enum: GAME_GENRES, description: 'Game genre: battle-royale | survival | runner | platformer | fps | arena | maze | tower-defense | sandbox.' },
      theme: { type: 'string', description: 'Visual theme, e.g. neon, forest, desert, space, ocean, volcano, candy.' },
      features: {
        type: 'array',
        items: { type: 'string' },
        description: 'Optional extra features / design notes, e.g. ["double jump", "boss wave", "power-ups"].',
      },
      assets: {
        type: 'array',
        items: { type: 'string' },
        description: 'Optional asset ids (from search_game_assets / get_game_asset, e.g. "rt_pine_tree" or "ph_model_rock_07") to record in the manifest and bundle. Procedural rt_* assets always work offline via assets/runtime-assets.js; Poly Haven assets can be added with download_game_asset.',
      },
    },
    ['title', 'genre']
  ),
  fn(
    'search_game_assets',
    'Search the 300-asset Max AI game library: Poly Haven CC0 models/textures, 116 offline procedural Three.js builders (trees, rocks, crates, weapons, vehicles, buildings, characters, pickups), UI sprites and sounds. Returns id, name, type, categories, tags, thumbnail, thumbnailProxy, license, source and runtimeBuilder. Works even when the Poly Haven API is unreachable (local catalog fallback).',
    {
      query: { type: 'string', description: 'Search words, e.g. "rock", "tree", "brick", "metal".' },
      type: { type: 'string', enum: ['models', 'textures', 'ui', 'sounds', 'both', 'all'], description: 'Asset type (default models).' },
      category: { type: 'string', description: 'Optional category filter: nature, props, buildings, vehicles, weapons, pickups, characters, environments, ui-sprites, sounds, terrain, rock, wood, metal...' },
      limit: { type: 'integer', description: 'Max results (1-300, default 12).' },
    },
    ['query']
  ),
  fn(
    'download_game_asset',
    'Download/bundle an asset into an existing hosted game site at sites/<slug>/assets/. Supports catalog ids (ph_model_rock_07 or raw Poly Haven id rock_07) via the Max AI proxy + disk cache, procedural rt_* assets (copies runtime-assets.js and writes a descriptor), or a direct public HTTPS url. Enforces HTTPS only, SSRF/private-network blocking, timeout and size limits.',
    {
      slug: { type: 'string', description: 'Existing site slug (create the game first with create_3d_game).' },
      asset_id: { type: 'string', description: 'Catalog asset id from search_game_assets, e.g. "rt_pine_tree", "ph_model_rock_07" or raw Poly Haven id "rock_07".' },
      url: { type: 'string', description: 'Direct public HTTPS file URL (alternative to asset_id).' },
      filename: { type: 'string', description: 'Optional output filename inside assets/.' },
      kind: { type: 'string', enum: ['auto', 'model', 'texture'], description: 'Preferred file kind for Poly Haven assets.' },
    },
    ['slug']
  ),
  fn(
    'get_game_asset',
    'Get full details for one catalog asset by id (including runtimeBuilder for procedural assets, thumbnail proxy URL, license, tags). Omit id to get the catalog summary: total count, categories and featured procedural assets.',
    {
      id: { type: 'string', description: 'Asset id, e.g. "rt_pine_tree" or "ph_model_rock_07".' },
    },
    []
  ),
  fn(
    'bundle_game_assets',
    'Bundle selected catalog assets into an existing game site: copies the offline runtime-assets.js module into sites/<slug>/assets/ and writes assets/bundle.json with resolved metadata for the chosen ids. Use before customizing game.js.',
    {
      slug: { type: 'string', description: 'Existing game site slug.' },
      asset_ids: { type: 'array', items: { type: 'string' }, description: 'Catalog asset ids to bundle, e.g. ["rt_pine_tree", "rt_rock_medium", "rt_crate_loot"].' },
      all: { type: 'boolean', description: 'Bundle ALL 300 catalog assets in one call (ignores asset_ids).' },
    },
    ['slug']
  ),
  fn(
    'list_3d_games',
    'List hosted 3D games (sites marked kind:"game") with slug, title, genre, theme, size, updated time and live play URL.',
    {},
    []
  ),
  fn(
    'generate_game_asset',
    'Generate a texture, sprite or background image with the Gemini image tool and save it into an existing game site at sites/<slug>/assets/. Requires GEMINI_API_KEY.',
    {
      slug: { type: 'string', description: 'Existing game site slug.' },
      prompt: { type: 'string', description: 'Image prompt, e.g. "seamless stylized grass texture, top-down, game art".' },
      name: { type: 'string', description: 'Optional output filename (e.g. grass.png).' },
      aspect_ratio: { type: 'string', description: 'Optional aspect ratio hint, e.g. "1:1" or "16:9".' },
    },
    ['slug', 'prompt']
  ),
];

async function downloadPolyHavenModelBundle({ slug, siteDir, phId, assetId, asset, fetchImpl, publicBaseUrl }) {
  const filesRes = await fetchImpl(`https://api.polyhaven.com/files/${encodeURIComponent(phId)}`, {
    headers: { Accept: 'application/json', 'User-Agent': 'max-ai-game-studio' },
    signal: AbortSignal.timeout(POLYHAVEN_TIMEOUT_MS),
  });
  if (!filesRes || !filesRes.ok) return null;
  const filesJson = await filesRes.json();
  const gltfTree = filesJson?.gltf;
  if (!gltfTree) return null;
  const resKey = gltfTree['1k'] ? '1k' : Object.keys(gltfTree)[0];
  const node = gltfTree[resKey]?.gltf;
  if (!node?.url) return null;
  const baseRel = `assets/${phId}`;
  const downloads = [{ rel: `${phId}.gltf`, url: node.url }];
  for (const [rel, info] of Object.entries(node.include || {})) {
    if (info?.url) downloads.push({ rel, url: info.url });
  }
  const saved = [];
  const skipped = [];
  let total = 0;
  const perFileLimit = 15 * 1024 * 1024;
  for (const d of downloads) {
    const cleanRel = String(d.rel).replace(/\\/g, '/').replace(/^\/+/, '');
    if (!cleanRel || cleanRel.includes('..')) continue;
    const rel = normalizeSitePath(path.posix.join(baseRel, cleanRel));
    if (!rel.startsWith(baseRel + '/')) continue;
    try {
      const res = await fetchImpl(d.url, {
        headers: { 'User-Agent': 'max-ai-game-studio', Accept: '*/*' },
        signal: AbortSignal.timeout(20000),
        redirect: 'follow',
      });
      if (!res || !res.ok) { skipped.push(cleanRel); continue; }
      const len = Number(res.headers?.get?.('content-length') || 0);
      if (len > perFileLimit || total + len > MAX_GAME_ASSET_BYTES) { skipped.push(cleanRel); continue; }
      const buf = Buffer.from(await res.arrayBuffer());
      if (!buf.length || buf.length > perFileLimit || total + buf.length > MAX_GAME_ASSET_BYTES) { skipped.push(cleanRel); continue; }
      const abs = path.resolve(siteDir, rel);
      if (!abs.startsWith(siteDir + path.sep)) continue;
      fs.mkdirSync(path.dirname(abs), { recursive: true });
      fs.writeFileSync(abs, buf);
      total += buf.length;
      saved.push(rel);
    } catch {
      skipped.push(cleanRel);
    }
  }
  if (!saved.some((f) => f.endsWith('.gltf'))) return null;
  const entry = `${baseRel}/${phId}.gltf`;
  return {
    ok: true,
    slug,
    assetId: assetId || asset?.id || null,
    path: entry,
    entry,
    files: saved,
    skipped,
    size: total,
    url: `${publicBaseUrl}/sites/${slug}/${entry}`,
    license: asset?.license || 'CC0',
    source: 'polyhaven-bundle',
    cached: false,
    note: `Real Poly Haven GLTF saved with its .bin/textures in ${baseRel}/. Load locally in game.js: import { createAssetLoader } from './assets/asset-loader.js'; const assets = createAssetLoader({ scene, THREE, runtimeAssets: RA }); await assets.loadGLTF('./${entry}', { fallback: 'rt_rock_large', scale: 1, position: [0, 0, 0] });`,
  };
}

export function createGameHandlers({ config, fetchImpl = globalThis.fetch }) {
  const store = createHostingStore(config);
  const publicBase = () => resolvePublicBase(config.env || process.env, '');

  return {
    async create_3d_game(args = {}) {
      const title = String(args.title || '').trim() || 'My 3D Game';
      const genre = String(args.genre || '').trim().toLowerCase();
      if (!GAME_GENRES.includes(genre)) {
        throw new Error(`Unsupported genre "${args.genre}". Use one of: ${GAME_GENRES.join(', ')}.`);
      }
      const slug = args.slug ? validateSlug(args.slug) : store.uniqueSlug(title);
      const theme = String(args.theme || 'neon').trim() || 'neon';
      const features = Array.isArray(args.features) ? args.features : args.features ? [String(args.features)] : [];
      const assets = Array.isArray(args.assets) ? args.assets : args.assets ? [args.assets] : [];
      const files = buildGameFiles({ title, slug, genre, theme, features, assets });
      const site = store.createSite({
        slug,
        title,
        files,
        kind: 'game',
        genre,
        theme,
        entry: 'index.html',
      });
      const url = `${publicBase()}/sites/${site.slug}/`;
      let screenshot = null;
      let screenshotError = null;
      try {
        screenshot = await captureScreenshots(
          { site: site.slug, width: 1280, height: 800, wait_ms: 1500, play: true },
          { config }
        );
      } catch (err) {
        screenshotError = err?.message || String(err);
      }
      return {
        ok: true,
        url,
        slug: site.slug,
        title: site.title,
        genre,
        genreLabel: GENRE_LABELS[genre],
        theme,
        kind: 'game',
        files: site.fileCount,
        fileCount: site.fileCount,
        size: site.size,
        controls: GENRE_CONTROLS[genre],
        playable: true,
        assetLibrary: GAME_ASSET_COUNT,
        runtimeAssets: RUNTIME_CATALOG.length,
        screenshots: screenshot?.screenshots || [],
        consoleErrors: screenshot?.consoleErrors || [],
        screenshotError,
        note: `Complete playable 3D ${GENRE_LABELS[genre]} published (${site.fileCount} files, ${Math.round(site.size / 1024)}KB). Live at ${url} — open it in a browser. Three.js + 116 procedural runtime assets are bundled locally so it works offline. Re-run create_3d_game or host_site with the same slug to update.${screenshot?.screenshots?.length ? ' Gameplay screenshots are shown inline in chat.' : ''}`,
      };
    },

    async search_game_assets(args = {}) {
      const result = await searchGameAssets({
        query: args.query || '',
        type: args.type || 'models',
        category: args.category || '',
        limit: args.limit || 12,
        fetchImpl,
      });
      return {
        ...result,
        categories: listGameAssetCategories().slice(0, 24),
        note: result.source === 'fallback'
          ? `Poly Haven live API unavailable — showing the local ${GAME_ASSET_COUNT}-asset catalog (Poly Haven CC0 + offline procedural builders).`
          : `Showing ${result.assets.length} of ${GAME_ASSET_COUNT} assets (${result.source}). Use download_game_asset / bundle_game_assets with an id to add assets to a game site.`,
      };
    },

    async download_game_asset(args = {}) {
      const slug = validateSlug(args.slug);
      const siteDir = store.siteDir(slug);
      store.getSite(slug);
      const assetId = args.asset_id ? String(args.asset_id).trim() : '';
      const explicitUrl = args.url ? String(args.url) : '';
      let filename = args.filename ? String(args.filename) : '';
      const asset = assetId ? getGameAsset(assetId) : null;
      const publicBaseUrl = publicBase();

      // Procedural runtime asset: copy the offline module + write a descriptor.
      if (!explicitUrl && asset && asset.source === 'max-procedural') {
        const relModule = 'assets/runtime-assets.js';
        const absModule = path.resolve(siteDir, relModule);
        if (!absModule.startsWith(siteDir + path.sep)) throw new Error('Unsafe asset path.');
        fs.mkdirSync(path.dirname(absModule), { recursive: true });
        fs.copyFileSync(RUNTIME_ASSET_MODULE, absModule);
        const rel = normalizeSitePath(`assets/${safeAssetFilename(asset.id)}.asset.json`);
        const abs = path.resolve(siteDir, rel);
        if (!abs.startsWith(siteDir + path.sep)) throw new Error('Unsafe asset path.');
        const descriptor = {
          id: asset.id,
          name: asset.name,
          type: 'procedural',
          runtimeBuilder: asset.runtimeBuilder,
          runtimeModule: './runtime-assets.js',
          build: `import { createRuntimeAssets } from './assets/runtime-assets.js'; const RA = createRuntimeAssets(THREE); scene.add(RA.build('${asset.id}'));`,
          license: asset.license,
          source: asset.source,
        };
        fs.writeFileSync(abs, JSON.stringify(descriptor, null, 2));
        return {
          ok: true,
          slug,
          assetId: asset.id,
          path: rel,
          runtimeModule: relModule,
          runtimeBuilder: asset.runtimeBuilder,
          procedural: true,
          size: fs.statSync(abs).size,
          url: `${publicBaseUrl}/sites/${slug}/${rel}`,
          license: asset.license,
          source: 'procedural',
          note: `Procedural asset ready offline. Use createRuntimeAssets(THREE).build('${asset.id}') from assets/runtime-assets.js.`,
        };
      }

      if (!explicitUrl) {
        const phId = asset?.phId || (!asset && assetId && !assetId.startsWith('rt_') ? assetId : '');
        const isModel = (!asset && phId) || (asset && asset.type === 'models');
        const kindWanted = String(args.kind || 'auto').toLowerCase();
        if (phId && isModel && (kindWanted === 'auto' || kindWanted === 'model' || kindWanted === 'gltf')) {
          const bundle = await downloadPolyHavenModelBundle({
            slug,
            siteDir,
            phId,
            assetId,
            asset,
            fetchImpl,
            publicBaseUrl,
          });
          if (bundle) return bundle;
        }
      }

      let result;
      if (!explicitUrl) {
        if (!assetId || !/^[a-zA-Z0-9_-]{1,80}$/.test(assetId)) {
          throw new Error('Provide a valid asset_id or a public HTTPS url.');
        }
        if (asset && asset.phId) {
          result = await loadAssetFile({ id: asset.id, config, fetchImpl, kind: args.kind || 'auto' });
          if (!filename && result.body) filename = `${asset.phId}.${extFromUrl(result.filename || asset.thumbnail, 'gltf')}`;
        } else {
          // Raw Poly Haven id not present in the catalog: resolve files API then proxy/download.
          const filesRes = await fetchImpl(`https://api.polyhaven.com/files/${encodeURIComponent(assetId)}`, {
            headers: { Accept: 'application/json', 'User-Agent': 'max-ai-game-studio' },
            signal: AbortSignal.timeout(POLYHAVEN_TIMEOUT_MS),
          });
          if (!filesRes.ok) throw new Error(`Poly Haven files API HTTP ${filesRes.status} for "${assetId}".`);
          const picked = pickFileFromPolyHaven(await filesRes.json(), args.kind || 'auto');
          if (!picked) throw new Error('No downloadable file found for this Poly Haven asset.');
          if (!filename) filename = `${assetId}.${extFromUrl(picked.url, 'gltf')}`;
          result = await loadAssetFile({ url: picked.url, config, fetchImpl });
        }
      } else {
        result = await loadAssetFile({ url: explicitUrl, config, fetchImpl });
      }
      if (result.error || !result.body) throw new Error(result.error || 'Asset download failed.');

      if (filename && (/[\\/]/.test(filename) || filename.includes('..'))) {
        throw new Error('Unsafe asset filename: path separators and ".." are not allowed.');
      }
      const name = safeAssetFilename(filename || result.filename || `${assetId || 'asset'}.bin`);
      const rel = normalizeSitePath(`assets/${name}`);
      const abs = path.resolve(siteDir, rel);
      if (!abs.startsWith(siteDir + path.sep)) throw new Error('Unsafe asset path.');
      fs.mkdirSync(path.dirname(abs), { recursive: true });
      fs.writeFileSync(abs, result.body);
      return {
        ok: true,
        slug,
        assetId: assetId || null,
        path: rel,
        size: result.body.length,
        url: `${publicBaseUrl}/sites/${slug}/${rel}`,
        license: asset?.license || 'CC0',
        source: result.source || 'proxy',
        cached: Boolean(result.cached),
        note: 'Asset saved into site assets/. Reference it from game.js with a path relative to the site root.',
      };
    },

    async get_game_asset(args = {}) {
      const id = args.id ? String(args.id).trim() : '';
      if (!id) {
        return {
          ok: true,
          count: GAME_ASSET_COUNT,
          total: GAME_ASSET_COUNT,
          categories: listGameAssetCategories(),
          featured: RUNTIME_CATALOG.filter((a) => ['rt_pine_tree', 'rt_rock_medium', 'rt_crate_loot', 'rt_house_small', 'rt_assault_rifle', 'rt_bot_soldier', 'rt_campfire', 'rt_health_pack'].includes(a.id)),
          note: `Max AI game asset library has ${GAME_ASSET_COUNT} assets: ${POLYHAVEN_ASSETS.length} Poly Haven CC0, ${RUNTIME_CATALOG.length} offline procedural Three.js builders, 10 UI sprites and 10 sound cues.`,
        };
      }
      const asset = getGameAsset(id);
      if (!asset) throw new Error(`Unknown game asset "${id}". Use search_game_assets to find ids.`);
      const primaryTag = (asset.tags || [])[0] || asset.type;
      const related = GAME_ASSET_CATALOG
        .filter((a) => a.id !== asset.id && (a.categories || []).includes((asset.categories || [])[0]) && (a.tags || []).includes(primaryTag))
        .slice(0, 8)
        .map((a) => ({ id: a.id, name: a.name, type: a.type }));
      return {
        ok: true,
        asset,
        thumbUrl: `/api/game-assets/thumb/${encodeURIComponent(asset.id)}`,
        fileUrl: `/api/game-assets/file/${encodeURIComponent(asset.id)}`,
        related,
      };
    },

    async bundle_game_assets(args = {}) {
      const slug = validateSlug(args.slug);
      const siteDir = store.siteDir(slug);
      store.getSite(slug);
      const ids = args.all
        ? GAME_ASSET_CATALOG.map((a) => a.id)
        : (Array.isArray(args.asset_ids) ? args.asset_ids : args.asset_ids ? [args.asset_ids] : [])
            .map((x) => String(x).trim())
            .filter(Boolean)
            .slice(0, 400);
      const resolved = [];
      const missing = [];
      for (const id of ids) {
        const a = getGameAsset(id);
        if (a) resolved.push(a);
        else missing.push(id);
      }
      const relModule = 'assets/runtime-assets.js';
      const absModule = path.resolve(siteDir, relModule);
      if (!absModule.startsWith(siteDir + path.sep)) throw new Error('Unsafe asset path.');
      fs.mkdirSync(path.dirname(absModule), { recursive: true });
      fs.copyFileSync(RUNTIME_ASSET_MODULE, absModule);
      const rel = normalizeSitePath('assets/bundle.json');
      const abs = path.resolve(siteDir, rel);
      const bundle = {
        slug,
        generatedAt: new Date().toISOString(),
        catalogCount: GAME_ASSET_COUNT,
        runtimeModule: './runtime-assets.js',
        count: resolved.length,
        assets: resolved.map((a) => ({
          id: a.id,
          name: a.name,
          type: a.type,
          categories: a.categories,
          tags: a.tags,
          license: a.license,
          source: a.source,
          runtimeBuilder: a.runtimeBuilder || null,
          thumbnailProxy: a.thumbnailProxy || a.thumbnail,
          fileUrl: `/api/game-assets/file/${encodeURIComponent(a.id)}`,
        })),
      };
      fs.writeFileSync(abs, JSON.stringify(bundle, null, 2));
      return {
        ok: true,
        slug,
        count: resolved.length,
        missing,
        path: rel,
        runtimeModule: relModule,
        url: `${publicBase()}/sites/${slug}/${rel}`,
        note: 'Runtime asset module copied to assets/runtime-assets.js and bundle manifest written. Procedural assets build offline via createRuntimeAssets(THREE).build(id).',
      };
    },

    async list_3d_games() {
      const base = publicBase();
      const games = store
        .listSites()
        .filter((s) => s.kind === 'game')
        .map((s) => ({
          ...s,
          url: `${base}/sites/${s.slug}/`,
          genre: s.genre || null,
          theme: s.theme || null,
          controls: s.genre ? GENRE_CONTROLS[s.genre] : undefined,
        }));
      return { games, count: games.length };
    },

    async generate_game_asset(args = {}) {
      const slug = validateSlug(args.slug);
      store.getSite(slug);
      const prompt = String(args.prompt || '').trim();
      if (!prompt) throw new Error('prompt is required.');
      const result = await generateImage(
        { prompt, aspect_ratio: args.aspect_ratio || '' },
        { config, fetchImpl }
      );
      const match = String(result).match(/Image saved to (.+?)(?: \(|$)/);
      if (!match) throw new Error(`Unexpected image tool response: ${String(result).slice(0, 120)}`);
      const srcAbs = path.resolve(config.workspaceRoot, match[1].trim());
      if (!fs.existsSync(srcAbs)) throw new Error('Generated image file was not found.');
      const ext = path.extname(srcAbs) || '.png';
      const name = safeAssetFilename(args.name || `generated-${Date.now()}${ext}`);
      const finalName = path.extname(name) ? name : `${name}${ext}`;
      const rel = normalizeSitePath(`assets/${finalName}`);
      const dir = store.siteDir(slug);
      const dest = path.resolve(dir, rel);
      if (!dest.startsWith(dir + path.sep)) throw new Error('Unsafe asset path.');
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.copyFileSync(srcAbs, dest);
      return {
        ok: true,
        slug,
        path: rel,
        size: fs.statSync(dest).size,
        url: `${publicBase()}/sites/${slug}/${rel}`,
        note: 'Generated image saved into site assets/. Reference it from game.js or CSS if you customize the game.',
      };
    },
  };
}
