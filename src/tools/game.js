// 3D Game Studio tools: scaffold playable Three.js games, search/download CC0 assets.
import fs from 'node:fs';
import path from 'node:path';
import {
  createHostingStore,
  resolvePublicBase,
  validateSlug,
  normalizeSitePath,
} from '../hosting.js';
import { assertPublicUrlResolved } from './net-guard.js';
import { buildGameFiles, GAME_GENRES, GENRE_LABELS, GENRE_CONTROLS } from './game-templates.js';
import { generateImage } from './image.js';

const fn = (name, description, properties = {}, required = []) => ({
  type: 'function',
  function: { name, description, parameters: { type: 'object', properties, required } },
});

export const MAX_GAME_ASSET_BYTES = 20 * 1024 * 1024;
export const POLYHAVEN_TIMEOUT_MS = 4500;

/** Curated CC0 Poly Haven assets used when the public API is unreachable or returns nothing. */
export const CURATED_GAME_ASSETS = [
  { id: 'rock_07', name: 'Rock 07', type: 'models', categories: ['rocks', 'nature'], tags: ['rock', 'stone', 'boulder'], thumbnail: 'https://cdn.polyhaven.com/asset_img/thumbs/rock_07.png?width=320&height=320' },
  { id: 'island_tree_02', name: 'Island Tree 02', type: 'models', categories: ['nature', 'trees'], tags: ['tree', 'island', 'palm'], thumbnail: 'https://cdn.polyhaven.com/asset_img/thumbs/island_tree_02.png?width=320&height=320' },
  { id: 'tree_small_02', name: 'Tree Small 02', type: 'models', categories: ['nature', 'trees'], tags: ['tree', 'forest', 'small'], thumbnail: 'https://cdn.polyhaven.com/asset_img/thumbs/tree_small_02.png?width=320&height=320' },
  { id: 'barrel_01', name: 'Barrel 01', type: 'models', categories: ['props', 'industrial'], tags: ['barrel', 'prop', 'metal'], thumbnail: 'https://cdn.polyhaven.com/asset_img/thumbs/barrel_01.png?width=320&height=320' },
  { id: 'wooden_crate_01', name: 'Wooden Crate 01', type: 'models', categories: ['props', 'wood'], tags: ['crate', 'box', 'wood'], thumbnail: 'https://cdn.polyhaven.com/asset_img/thumbs/wooden_crate_01.png?width=320&height=320' },
  { id: 'lantern_01', name: 'Lantern 01', type: 'models', categories: ['props', 'lighting'], tags: ['lantern', 'lamp', 'light'], thumbnail: 'https://cdn.polyhaven.com/asset_img/thumbs/lantern_01.png?width=320&height=320' },
  { id: 'potted_plant_04', name: 'Potted Plant 04', type: 'models', categories: ['props', 'plants'], tags: ['plant', 'pot', 'interior'], thumbnail: 'https://cdn.polyhaven.com/asset_img/thumbs/potted_plant_04.png?width=320&height=320' },
  { id: 'stone_fire_pit', name: 'Stone Fire Pit', type: 'models', categories: ['props', 'camp'], tags: ['fire', 'camp', 'stone'], thumbnail: 'https://cdn.polyhaven.com/asset_img/thumbs/stone_fire_pit.png?width=320&height=320' },
  { id: 'grass_medium_01', name: 'Grass Medium 01', type: 'textures', categories: ['nature', 'grass'], tags: ['grass', 'ground', 'terrain'], thumbnail: 'https://cdn.polyhaven.com/asset_img/thumbs/grass_medium_01.png?width=320&height=320' },
  { id: 'brown_mud_leaves_01', name: 'Brown Mud Leaves 01', type: 'textures', categories: ['nature', 'mud'], tags: ['mud', 'ground', 'forest'], thumbnail: 'https://cdn.polyhaven.com/asset_img/thumbs/brown_mud_leaves_01.png?width=320&height=320' },
  { id: 'rock_face_03', name: 'Rock Face 03', type: 'textures', categories: ['rock', 'cliff'], tags: ['rock', 'cliff', 'wall'], thumbnail: 'https://cdn.polyhaven.com/asset_img/thumbs/rock_face_03.png?width=320&height=320' },
  { id: 'forest_floor', name: 'Forest Floor', type: 'textures', categories: ['nature', 'forest'], tags: ['forest', 'ground', 'leaves'], thumbnail: 'https://cdn.polyhaven.com/asset_img/thumbs/forest_floor.png?width=320&height=320' },
  { id: 'brick_wall_001', name: 'Brick Wall 001', type: 'textures', categories: ['brick', 'wall'], tags: ['brick', 'wall', 'building'], thumbnail: 'https://cdn.polyhaven.com/asset_img/thumbs/brick_wall_001.png?width=320&height=320' },
  { id: 'metal_plate_02', name: 'Metal Plate 02', type: 'textures', categories: ['metal', 'industrial'], tags: ['metal', 'plate', 'sci-fi'], thumbnail: 'https://cdn.polyhaven.com/asset_img/thumbs/metal_plate_02.png?width=320&height=320' },
  { id: 'wood_planks_02', name: 'Wood Planks 02', type: 'textures', categories: ['wood', 'planks'], tags: ['wood', 'planks', 'floor'], thumbnail: 'https://cdn.polyhaven.com/asset_img/thumbs/wood_planks_02.png?width=320&height=320' },
].map((a) => ({
  ...a,
  license: 'CC0',
  source: 'polyhaven',
  filesUrl: `https://api.polyhaven.com/files/${a.id}`,
  pageUrl: `https://polyhaven.com/a/${a.id}`,
}));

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
 * Search Poly Haven CC0 assets with timeout and curated fallback.
 * @returns {Promise<{assets:object[], query:string, type:string, source:string, count:number}>}
 */
export async function searchGameAssets({ query = '', type = 'models', limit = 12, fetchImpl = globalThis.fetch } = {}) {
  const wanted = ['models', 'textures'].includes(type) ? type : type === 'both' ? 'both' : 'models';
  const types = wanted === 'both' ? ['models', 'textures'] : [wanted];
  const max = Math.max(1, Math.min(48, Number(limit) || 12));
  const q = String(query || '').trim();
  let source = 'polyhaven';
  let pool = [];
  try {
    const results = await Promise.all(types.map((t) => fetchPolyHavenType(t, fetchImpl)));
    pool = results.flat();
  } catch {
    source = 'fallback';
    pool = CURATED_GAME_ASSETS.filter((a) => wanted === 'both' || a.type === wanted);
  }
  let filtered = filterAssets(pool, q).slice(0, max);
  if (!filtered.length && source === 'polyhaven' && q) {
    // Unknown query on live API: fall back to curated list only if it has a match.
    const fallback = filterAssets(CURATED_GAME_ASSETS.filter((a) => wanted === 'both' || a.type === wanted), q).slice(0, max);
    if (fallback.length) {
      filtered = fallback;
      source = 'fallback';
    }
  }
  return { assets: filtered, query: q, type: wanted, source, count: filtered.length };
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
    'Build and publish a COMPLETE playable 3D Three.js game to the built-in hosting platform (sites/<slug>/) and return its live URL. Scaffolds index.html, styles.css, game.js and a locally vendored Three.js (no CDN, works offline). Includes keyboard + touch controls, HUD/score, restart, real lighting/shadows, procedural textures, win/lose or endless loop. Genres: runner, platformer, fps, arena, maze, tower-defense, sandbox. Use this whenever the user asks for a 3D game — never just return code snippets.',
    {
      title: { type: 'string', description: 'Game title, e.g. "Neon Runner".' },
      slug: { type: 'string', description: 'Optional URL slug (2-48 lowercase letters, numbers, hyphens). Auto-generated from title when omitted.' },
      genre: { type: 'string', enum: GAME_GENRES, description: 'Game genre: runner | platformer | fps | arena | maze | tower-defense | sandbox.' },
      theme: { type: 'string', description: 'Visual theme, e.g. neon, forest, desert, space, ocean, volcano, candy.' },
      features: {
        type: 'array',
        items: { type: 'string' },
        description: 'Optional extra features / design notes, e.g. ["double jump", "boss wave", "power-ups"].',
      },
      assets: {
        type: 'array',
        items: { type: 'string' },
        description: 'Optional CC0 asset ids (from search_game_assets) to record in the game manifest. Use download_game_asset after creation to add files under assets/.',
      },
    },
    ['title', 'genre']
  ),
  fn(
    'search_game_assets',
    'Search free CC0 3D models and textures on Poly Haven (public API, no key). Returns id, name, categories, tags, thumbnail, page and file URLs. Falls back to a curated CC0 asset list if the API is unavailable.',
    {
      query: { type: 'string', description: 'Search words, e.g. "rock", "tree", "brick", "metal".' },
      type: { type: 'string', enum: ['models', 'textures', 'both'], description: 'Asset type (default models).' },
      limit: { type: 'integer', description: 'Max results (1-48, default 12).' },
    },
    ['query']
  ),
  fn(
    'download_game_asset',
    'Download a CC0 asset (Poly Haven asset_id or direct public HTTPS url) into an existing hosted game site at sites/<slug>/assets/. Enforces public HTTPS only, SSRF/private-network blocking, timeout and 20MB size limit.',
    {
      slug: { type: 'string', description: 'Existing site slug (create the game first with create_3d_game).' },
      asset_id: { type: 'string', description: 'Poly Haven asset id from search_game_assets, e.g. "rock_07".' },
      url: { type: 'string', description: 'Direct public HTTPS file URL (alternative to asset_id).' },
      filename: { type: 'string', description: 'Optional output filename inside assets/.' },
      kind: { type: 'string', enum: ['auto', 'model', 'texture'], description: 'Preferred file kind for Poly Haven assets.' },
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
        note: `Complete playable 3D ${GENRE_LABELS[genre]} published (${site.fileCount} files, ${Math.round(site.size / 1024)}KB). Live at ${url} — open it in a browser. Three.js is vendored locally so it works offline. Re-run create_3d_game or host_site with the same slug to update.`,
      };
    },

    async search_game_assets(args = {}) {
      const result = await searchGameAssets({
        query: args.query || '',
        type: args.type || 'models',
        limit: args.limit || 12,
        fetchImpl,
      });
      return {
        ...result,
        note: result.source === 'fallback'
          ? 'Poly Haven API unavailable — showing curated built-in CC0 assets.'
          : 'Live Poly Haven CC0 assets. Use download_game_asset with an id to add files to a game site.',
      };
    },

    async download_game_asset(args = {}) {
      const slug = validateSlug(args.slug);
      let url = args.url ? String(args.url) : '';
      let assetId = args.asset_id ? String(args.asset_id).trim() : '';
      let filename = args.filename || '';
      if (!url) {
        if (!assetId || !/^[a-zA-Z0-9_-]{1,80}$/.test(assetId)) {
          throw new Error('Provide a valid asset_id or a public HTTPS url.');
        }
        const filesRes = await fetchImpl(`https://api.polyhaven.com/files/${encodeURIComponent(assetId)}`, {
          headers: { Accept: 'application/json', 'User-Agent': 'max-ai-game-studio' },
          signal: AbortSignal.timeout(POLYHAVEN_TIMEOUT_MS),
        });
        if (!filesRes.ok) throw new Error(`Poly Haven files API HTTP ${filesRes.status} for "${assetId}".`);
        const filesJson = await filesRes.json();
        const picked = pickFileFromPolyHaven(filesJson, args.kind || 'auto');
        url = picked.url;
        if (!filename) filename = `${assetId}.${extFromUrl(url, 'gltf')}`;
      }
      return downloadToSite({ slug, url, filename, config, fetchImpl, store, extra: { id: assetId || null } });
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
