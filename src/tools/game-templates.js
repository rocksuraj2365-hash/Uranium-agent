// Builds complete self-contained Three.js game sites from the templates/game folder.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..', '..');
const TEMPLATE_DIR = path.join(REPO_ROOT, 'templates', 'game');
const VENDOR_DIR = path.join(REPO_ROOT, 'public', 'vendor');

export const GAME_GENRES = ['battle-royale', 'survival', 'runner', 'platformer', 'fps', 'arena', 'maze', 'tower-defense', 'sandbox'];

export const GENRE_LABELS = {
  'battle-royale': 'Battle Royale',
  survival: 'Survival Craft',
  runner: 'Endless Runner',
  platformer: '3D Platformer',
  fps: 'FPS Arena',
  arena: 'io-style Arena',
  maze: 'Maze Escape',
  'tower-defense': 'Tower Defense',
  sandbox: 'Creative Sandbox',
};

export const GENRE_CONTROLS = {
  'battle-royale': 'WASD move, mouse/drag look, click/Space shoot, Shift sprint, Space jump, E open loot crates',
  survival: 'WASD move, mouse/drag look, E/F gather/attack, 1–4 build, B place, Q eat, Shift sprint, Space jump',
  runner: 'A/D or ←/→ change lane, Space jump',
  platformer: 'WASD/arrows move, Space jump',
  fps: 'WASD move, mouse look, click shoot',
  arena: 'WASD/arrows move, auto-aim, Space/click shoot',
  maze: 'WASD/arrows move, collect crystals, find the portal',
  'tower-defense': 'Click a pad or press 1–8 to build towers',
  sandbox: 'WASD move, Space jump, click/E place blocks',
};

export function readThreeVendorFiles() {
  const names = ['three.module.min.js', 'three.core.min.js', 'GLTFLoader.js', 'BufferGeometryUtils.js'];
  const files = [];
  for (const name of names) {
    let abs = path.join(VENDOR_DIR, name);
    if (!fs.existsSync(abs)) abs = path.join(REPO_ROOT, 'node_modules', 'three', 'build', name);
    if (!fs.existsSync(abs)) {
      throw new Error(`Vendored Three.js file missing: public/vendor/${name}. Run npm install three and copy node_modules/three/build/${name}.`);
    }
    files.push({ path: `vendor/${name}`, content: fs.readFileSync(abs) });
  }
  return files;
}

export function buildGameFiles({ title, slug, genre, theme, features = [], assets = [] } = {}) {
  if (!GAME_GENRES.includes(genre)) throw new Error(`Unsupported genre: ${genre}`);
  const safeTitle = String(title || 'My 3D Game').slice(0, 80);
  const safeTheme = String(theme || 'neon').slice(0, 60);
  const featureList = (Array.isArray(features) ? features : String(features || '').split(','))
    .map((f) => String(f).trim())
    .filter(Boolean)
    .slice(0, 12);
  const assetList = (Array.isArray(assets) ? assets : [])
    .map((a) => (typeof a === 'string' ? { id: a } : a))
    .filter((a) => a && (a.id || a.url || a.name))
    .slice(0, 30);

  const config = {
    title: safeTitle,
    slug: slug || 'game',
    genre,
    theme: safeTheme,
    features: featureList,
    assets: assetList,
    tagline: `${GENRE_LABELS[genre]} · ${safeTheme} theme${featureList.length ? ` · ${featureList.join(', ')}` : ''}`,
    builtAt: new Date().toISOString(),
  };

  const indexTpl = fs.readFileSync(path.join(TEMPLATE_DIR, 'index.html'), 'utf8');
  const css = fs.readFileSync(path.join(TEMPLATE_DIR, 'styles.css'), 'utf8');
  const runtimeTpl = fs.readFileSync(path.join(TEMPLATE_DIR, 'runtime.js'), 'utf8');
  if (!runtimeTpl.includes('__GAME_CONFIG__')) throw new Error('Game runtime template is missing __GAME_CONFIG__ placeholder.');

  const indexHtml = indexTpl
    .replaceAll('__GAME_TITLE__', safeTitle.replace(/[<>&]/g, ''))
    .replaceAll('__GAME_GENRE__', genre.replace('-', ' '));
  const gameJs = runtimeTpl.replace('__GAME_CONFIG__', JSON.stringify(config, null, 2));
  const manifest = JSON.stringify(
    {
      title: safeTitle,
      slug: config.slug,
      kind: 'game',
      genre,
      theme: safeTheme,
      features: featureList,
      assets: assetList,
      engine: 'three.js (vendored, offline)',
      controls: GENRE_CONTROLS[genre],
      builtAt: config.builtAt,
    },
    null,
    2
  );

  const runtimeAssetsPath = path.join(REPO_ROOT, 'public', 'game-assets', 'runtime-assets.js');
  const runtimeAssets = fs.existsSync(runtimeAssetsPath)
    ? fs.readFileSync(runtimeAssetsPath, 'utf8')
    : '';
  const assetLoaderPath = path.join(REPO_ROOT, 'public', 'game-assets', 'asset-loader.js');
  const assetLoader = fs.existsSync(assetLoaderPath)
    ? fs.readFileSync(assetLoaderPath, 'utf8')
    : '';

  return [
    { path: 'index.html', content: indexHtml },
    { path: 'styles.css', content: css },
    { path: 'game.js', content: gameJs },
    { path: 'assets/runtime-assets.js', content: runtimeAssets },
    ...(assetLoader ? [{ path: 'assets/asset-loader.js', content: assetLoader }] : []),
    { path: 'game-manifest.json', content: manifest },
    { path: 'README.md', content: `# ${safeTitle}\n\nPlayable 3D ${GENRE_LABELS[genre]} (${safeTheme} theme) built by Max AI Game Studio.\n\n- Controls: ${GENRE_CONTROLS[genre]} (keyboard + touch)\n- Fully offline: Three.js is vendored in \`vendor/\`.\n- Restart with R or the on-screen Restart button.\n` },
    ...readThreeVendorFiles(),
  ];
}
