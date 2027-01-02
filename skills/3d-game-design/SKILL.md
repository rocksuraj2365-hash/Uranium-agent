---
name: 3D Game Design
description: Build complete, good-looking Three.js 3D games (battle royale, survival, runner, platformer, FPS, io arena, maze, tower defense, sandbox) with 300 game assets, touch controls, HUD, audio, CC0 visuals and publish them with create_3d_game/host_site.
---

# 3D Game Design — Max AI Game Studio

Use this playbook whenever the user asks for a 3D game, battle royale, survival game, io-style arena, FPS, runner, platformer, maze, tower defense, sandbox or "make a game like holymolly.ai". Always ship a **complete, polished, playable game** — never a 1-second plain box/cube demo and never just code snippets.

## 0. Golden rules (read before building)
1. **Never ship a bare cube/plane demo.** Every game needs a real world, real mechanics, lighting/shadows, HUD, restart and win/lose or endless loop.
2. **Use assets on purpose.** Prefer the 116 offline procedural builders (`rt_*`) for gameplay objects because they always load; add Poly Haven CC0 textures/models only as enhancement with a procedural fallback.
3. **No CDN, no hotlinks, no runtime network dependency.** Every game must load from `/sites/<slug>/` using only local files.
4. **Verify before claiming success.** Check files, syntax, hosted URL and asset paths. If something fails, fix it and re-host; report a real blocker honestly.
5. **Spend real effort.** A battle royale/survival request deserves a full world, bots, loot, storm, HUD, audio and mobile controls — not a 5-line stub.

## 1. Asset system (300-asset library)
| Type | Count | How to use | Load reliability |
|---|---|---|---|
| Procedural runtime builders (`rt_*`) | 116 | `RA.build('rt_pine_tree')` from bundled `assets/runtime-assets.js` | **Always works offline** — use these for all gameplay objects |
| Poly Haven CC0 models (`ph_model_*`) | 100 | `download_game_asset` / proxy `/api/game-assets/file/:id` → `assets/<name>.gltf` | Needs network on first fetch; may fail → keep procedural fallback |
| Poly Haven CC0 textures (`ph_tex_*`) | 64 | proxy `/api/game-assets/file/:id` → local texture | Same — fallback to procedural CanvasTexture |
| UI sprites | 10 | catalog metadata + local SVG | Local |
| Sound cues | 10 | procedural WebAudio synth (recommended) | Local |

### Asset tools
- `get_game_asset({ id? })` — no id returns catalog summary/counts; with id returns one asset (builder name, category, tags, proxy URLs, usage hint).
- `search_game_assets({ query, type, category, limit })` — searches local 300 catalog + live Poly Haven with short timeout and local fallback. `type`: `models | textures | procedural | sprites | sounds | both`.
- `bundle_game_assets({ slug, asset_ids })` — copies `runtime-assets.js` into `sites/<slug>/assets/` and writes `assets/bundle.json` with chosen ids.
- `download_game_asset({ slug, asset_id })` — downloads via Max AI proxy/disk cache into `sites/<slug>/assets/`; for `rt_*` it copies `runtime-assets.js` and a descriptor JSON.
- `generate_game_asset` — optional Gemini-generated texture/sprite into a game site (use sparingly, keep small).
- `create_3d_game` already bundles `assets/runtime-assets.js` + vendored Three.js, so most games need **no extra asset step**.

### Correct asset loading in a game site
Every scaffolded site has:
```
sites/<slug>/
  index.html
  styles.css
  game.js            (runtime.js with config injected)
  game-manifest.json
  vendor/three.module.min.js
  vendor/three.core.min.js
  vendor/GLTFLoader.js
  vendor/BufferGeometryUtils.js
  assets/runtime-assets.js
  assets/asset-loader.js
```
Import at the top of `game.js` using **relative paths**:
```js
import * as THREE from './vendor/three.module.min.js';
import { createRuntimeAssets } from './assets/runtime-assets.js';

const RA = createRuntimeAssets(THREE);
```
Build and place an asset safely:
```js
function spawnAsset(id, x, y, z, { scale = 1, rotY = 0, fallback = 'rt_crate_wood' } = {}) {
  let obj;
  try {
    obj = RA.build(RA.has(id) ? id : fallback);
  } catch (err) {
    console.warn('asset fallback', id, err);
    obj = RA.build(fallback);
  }
  obj.position.set(x, y, z);
  obj.scale.setScalar(scale);
  obj.rotation.y = rotY;
  obj.traverse((n) => {
    if (n.isMesh) {
      n.castShadow = true;
      n.receiveShadow = true;
      if (n.material && n.material.map) n.material.map.colorSpace = THREE.SRGBColorSpace;
    }
  });
  scene.add(obj);
  return obj;
}
// example: spawnAsset('rt_pine_tree', 8, 0, -6, { scale: 1.2, rotY: 0.6 });
```
Use `RA.names` / `RA.assets` to inspect available builders. Cloning: `const copy = RA.build(id)` is cheap and creates fresh meshes; use `InstancedMesh` yourself for hundreds of identical props.

### Using real downloaded Poly Haven models/textures (now fully supported)
- `download_game_asset({ slug, asset_id: 'ph_model_rock_07' })` now downloads the **entire 1k GLTF bundle** (`.gltf` + `.bin` + textures) through the Max AI proxy/cache into `sites/<slug>/assets/<phId>/` preserving relative paths, and returns `entry` (e.g. `assets/rock_07/rock_07.gltf`), `files`, `skipped`, `size`. Never construct the Poly Haven URLs yourself.
- Every game site bundles a vendored `vendor/GLTFLoader.js`, `vendor/BufferGeometryUtils.js` and a ready helper `assets/asset-loader.js`. Import the helper relatively and load local files only:
```js
import * as THREE from './vendor/three.module.min.js';
import { createRuntimeAssets } from './assets/runtime-assets.js';
import { createAssetLoader } from './assets/asset-loader.js';

const RA = createRuntimeAssets(THREE);
const assets = createAssetLoader({ scene, runtimeAssets: RA });

// Real Poly Haven GLTF (local path from download_game_asset entry):
const rock = await assets.loadGLTF('./assets/rock_07/rock_07.gltf', {
  fallback: 'rt_rock_large',   // offline procedural fallback if file missing/corrupt
  scale: 1.4,
  position: [6, 0, -8],
  rotationY: 0.7,
});
// Texture with sRGB + fallback:
const groundTex = await assets.loadTexture('./assets/grass.jpg', { repeat: [8, 8], fallbackColor: 0x3f7d3a });
```
- **No race conditions:** `loadGLTF` returns a Promise and never rejects (on error it builds the procedural fallback). Either `await` each load before starting gameplay, or queue with `assets.queueGLTF(...)` and `await assets.waitAll()` before `startGame()`; while loading show a "Loading assets…" overlay. Never read `.geometry` from a possibly-undefined model in the render loop — use a fallback object or wait first.
- Do **not** import bare `'three'` or `'three/addons/...'`; GLTFLoader is already rewritten to import `./three.module.min.js`. Never import from jsdelivr/unpkg/CDN.
- Textures via `assets.loadTexture(url, opts)` set `colorSpace = THREE.SRGBColorSpace` and create a `CanvasTexture` fallback on error.
- Never hotlink `https://cdn.polyhaven.com/...` or `https://dl.polyhaven.org/...` in `game.js` or CSS. Browser URLs must be local (`./assets/...`) or same-origin `/api/game-assets/thumb|file/:id`.
- If a Poly Haven model fails to load or exceeds the size cap, use the procedural `rt_*` equivalent from the selection table — the game must still look complete.

## 2. Asset selection playbook
| Theme / genre | Nature & world | Props / structures | Characters / items |
|---|---|---|---|
| Battle Royale (forest/temperate) | `rt_pine_tree`, `rt_oak_tree`, `rt_bush`, `rt_rock_medium`, `rt_rock_large`, `rt_grass_tuft`, `rt_cloud_cluster` | `rt_house_small`, `rt_cabin`, `rt_wall_stone`, `rt_crate_loot`, `rt_barrel`, `rt_streetlight` | `rt_player_soldier`, `rt_assault_rifle`, `rt_medkit`, `rt_ammo_box`, `rt_armor_vest` |
| Battle Royale (desert/urban) | `rt_cactus`, `rt_rock_large`, `rt_driftwood` | `rt_house_two_story`, `rt_wall_brick`, `rt_dumpster`, `rt_road_barrier`, `rt_traffic_cone`, `rt_crate_metal` | `rt_player_soldier`, `rt_sniper_rifle`, `rt_crate_loot` |
| Survival (forest/camp) | `rt_pine_tree`, `rt_berry_bush`, `rt_mushroom_cluster`, `rt_stump`, `rt_log`, `rt_rock_medium`, `rt_reeds`, `rt_water_plane` | `rt_campfire`, `rt_tent`, `rt_cabin`, `rt_wall_wood`, `rt_spike_trap`, `rt_cooking_pot`, `rt_torch` | `rt_player_hero`, `rt_axe`, `rt_pickaxe`, `rt_enemy_zombie` |
| Survival (snow) | `rt_snowy_pine`, `rt_snow_rock`, `rt_rock_medium` | `rt_cabin`, `rt_campfire`, `rt_tent`, `rt_lantern_post` | `rt_player_hero`, `rt_axe`, `rt_enemy_zombie` |
| io arena / sci-fi | `rt_crystal_cluster`, `rt_rock_small` | `rt_portal_ring`, `rt_pillar_ruin`, `rt_wall_stone` | `rt_player_hero`, `rt_enemy_slime`, `rt_orb_energy`, `rt_enemy_drone` |
| Runner / city | `rt_bush`, `rt_streetlight` | `rt_building_skyscraper`, `rt_building_shop`, `rt_road_barrier`, `rt_crate_wood`, `rt_traffic_cone` | `rt_player_hero`, `rt_coin_gold`, `rt_obstacle_spike` |
| Maze / ruins | `rt_vine_pillar`, `rt_rock_small` | `rt_wall_stone`, `rt_gate_arch`, `rt_torch`, `rt_pillar_ruin` | `rt_player_hero`, `rt_crystal_blue`, `rt_orb_energy` |
| Tower defense / medieval | `rt_pine_tree`, `rt_rock_medium` | `rt_tower_guard`, `rt_tower_round`, `rt_wall_stone`, `rt_gate_arch`, `rt_house_small` | `rt_player_soldier`, `rt_enemy_goblin`, `rt_enemy_orc` |
| Sandbox / meadow | `rt_oak_tree`, `rt_flower_patch`, `rt_grass_tuft`, `rt_bush`, `rt_rock_small`, `rt_cloud_puff` | `rt_bench`, `rt_well`, `rt_house_small`, `rt_fence_segment`, `rt_crate_wood` | `rt_player_hero`, `rt_star_pickup` |

For any asset id not listed, call `search_game_assets` or `get_game_asset` instead of guessing.

## 3. Recommended build flow
1. Load this skill (`load_skill 3d-game-design`).
2. Pick genre: `battle-royale | survival | runner | platformer | fps | arena | maze | tower-defense | sandbox`.
3. Fast path: `create_3d_game({ title, genre, theme, features?, assets? })` → complete game scaffolded in `sites/<slug>/` and hosted; returns live URL. Battle Royale and Survival templates are full games with terrain, bots/enemies, storm/day-night, loot/building, HUD, minimap, touch controls.
4. For custom requests: edit `sites/<slug>/game.js` (or `index.html`/`styles.css`) with `write_file`/`edit_file`, then `host_site({ slug, directory: 'sites/<slug>' })` (or re-run `create_3d_game` only when resetting to template).
5. Add selected assets: usually the template already uses `RA.build(...)`; for new features call `bundle_game_assets` if you add ids and optionally `download_game_asset` for Poly Haven files.
6. Run `node --check` on edited JS files and verify with a quick HTTP check that `index.html`, `game.js`, `vendor/three.module.min.js`, `assets/runtime-assets.js` return 200.
7. Reply with the exact live URL, controls (keyboard + touch), and what was built.

## 4. Three.js architecture
- **ES modules**: `<script type="module" src="./game.js">`, relative imports only.
- **Renderer**: `WebGLRenderer({ canvas, antialias: true })`, `setPixelRatio(Math.min(devicePixelRatio, 2))`, resize handler, `shadowMap.enabled = true`, `shadowMap.type = THREE.PCFSoftShadowMap`, `toneMapping = THREE.ACESFilmicToneMapping`, `outputColorSpace = THREE.SRGBColorSpace`.
- **Loop**: `renderer.setAnimationLoop(frame)` with `THREE.Clock`; `dt = Math.min(clock.getDelta(), 0.05)` so tab switches don't tunnel physics. Separate `build*()` and `update*(dt)`.
- **Scene/camera/lights**: perspective camera (60–72° FPS), gradient sky dome or background, `HemisphereLight` + shadow-casting `DirectionalLight` + optional accent `PointLight`, fog for depth, `flatShading: true` low-poly look.
- **State machine**: start overlay → running → win/lose overlay → restart. Reset score, timers, entity arrays and meshes cleanly. `R` restarts.

## 5. Controllers
- **FPS / Battle Royale**: pointer lock on canvas click (`requestPointerLock`), yaw/pitch from `movementX/Y` clamped; WASD relative to yaw; drag-look fallback when pointer lock is unavailable (and on touch); crosshair + weapon viewmodel; shooting with muzzle flash, tracers, recoil and hit feedback.
- **Third-person / runner / survival**: follow camera behind character with lerp, character faces movement/camera yaw, gravity + jump, terrain/ground clamp, tool/weapon in hand.
- **Top-down / io arena**: fixed angled camera follows player, world-axis WASD, auto-aim nearest enemy or fire toward facing.
- **Touch/mobile**: virtual joystick (pointer events, normalized −1..1), jump button (`press.jump`), action/fire button (`press.action`/`input.fire`), `touch-action: none`, safe-area padding, `viewport-fit=cover`. Hide touch UI on fine-pointer desktops but keep it available on coarse pointers.
- **Keyboard**: WASD + arrows, Space jump/shoot, E/F action/gather/loot, Shift sprint, 1–4 build select, B place, Q eat, R restart. Consume one-shot presses so a key doesn't repeat forever.

## 6. Physics & collisions
- Keep it simple and deterministic: AABB/box overlap, sphere distance checks, circular collider push-out, lane checks, grid-cell collision for mazes. No physics engine needed.
- Gravity: `vy -= 24 * dt`; integrate position; clamp to terrain height or platform top. Platform landing: previous feet ≥ top and new feet ≤ top with horizontal overlap.
- Raycasts: `Raycaster.setFromCamera(new THREE.Vector2(0,0), camera)` for FPS hitscan; `intersectObjects` for tower-defense pads; `ray.intersectPlane` for sandbox placement.
- Always cap delta time and entity counts; recycle/free removed objects to avoid leaks.

## 7. Genre recipes
- **Battle Royale**: large hilly vertex-coloured terrain, sky/fog/sun/clouds, instanced grass, trees/rocks/buildings/loot crates, third-person soldier + weapon viewmodel, WASD+mouse look, sprint, jump, hitscan shooting with tracers/recoil/muzzle flash, 15 bots with chase/storm/wander AI, shrinking purple storm cylinder that damages outside the zone, health/armor/ammo HUD, canvas minimap, kill counter + alive count, win/lose screen, restart, mobile touch controls.
- **Survival**: day/night cycle (sky/fog/sun/hemisphere lerp), gatherable trees/rocks/berry bushes with respawn, wood/stone/food inventory, crafting/building placement (campfire, wood wall, spike trap, shelter) with costs, hunger + health, campfire light/healing, zombies spawning at night and burning at dawn, build bar, score, win after surviving 3 nights, restart, mobile touch controls.
- **Runner**: 3 lanes, endless forward speed ramp, obstacles + coins spawned ahead and moved toward camera, jump/slide, score = distance + coins, lose on hit.
- **Platformer**: platform list with tops, gravity/jump, collectibles, goal flag, lives + respawn, win when all coins + goal.
- **FPS arena**: arena walls/cover, enemy waves spawning on perimeter and chasing, hitscan shooting, health + score + wave counter, win after N waves or lose at 0 HP.
- **io-style arena**: bots + player projectiles + collectible orbs that grow score, auto-aim, respawn bots, elimination goal or endless, health bar.
- **Maze**: recursive-backtracker grid maze, instanced wall meshes, collect crystals, exit portal opens when all collected, timer lose condition.
- **Tower defense**: waypoint path, build pads, click/tap or 1–8 to build towers, waves follow path, towers target/fire projectiles, gold/lives/waves, win after final wave.
- **Sandbox**: open terrain, place/stack blocks with click/E or touch, collect stars, endless score, jump + follow camera.

## 8. HUD, UI, audio
- HUD: big score counter, sub-label, extra info (health/lives/wave/timer), restart button, pointer-events only on buttons. Overlay card with title, theme badge, controls hint, Play/Play Again button.
- Battle Royale/Survival use `#gameStats` (bar rows + chips), `#minimap` (battle royale), `#buildBar` (survival) and `#stormVignette` (storm warning).
- Procedural textures via `<canvas>` → `CanvasTexture` (ground noise/grid, emissive accents) so no external files are required.
- Audio: WebAudio synth (`OscillatorNode` + `GainNode` envelope) for jump/collect/hit/shoot/win/lose; unlock `AudioContext` on first user gesture; wrap in try/catch so silent failures are fine.
- Accessibility: clear contrast, large touch targets, visible controls hint, responsive layout.

## 9. Performance
- Low-poly primitives, `flatShading`, shared geometries/materials, `InstancedMesh` for grass/walls/decor, cap `pixelRatio` at 2, shadow map 1024 on mobile / 2048 desktop, limited shadow casters, fog to hide far plane, cap entity arrays. Avoid per-frame allocations in hot loops (reuse vectors).

## 10. Common errors and fixes
| Symptom | Cause | Fix |
|---|---|---|
| Blank/black screen | JS error, wrong import path, WebGL not initialized | Open console; import `./vendor/three.module.min.js` and `./assets/runtime-assets.js`; check `three.core.min.js` is next to module (it is bundled) |
| `Failed to resolve module specifier "three"` | Imported bare `'three'` or CDN | Always relative `./vendor/three.module.min.js` |
| 404 `assets/runtime-assets.js` | Missing bundle or wrong path | Re-run `create_3d_game` same slug or `bundle_game_assets`; import `./assets/runtime-assets.js` |
| `Unknown runtime asset: X` | Guessed id | Use `RA.has(id)` + fallback or `search_game_assets`/`get_game_asset`; ids start `rt_` |
| Asset/model doesn't appear | Not added to scene, wrong scale/position, loader not vendored | `scene.add(obj)`, set position near player, avoid GLTFLoader unless vendored locally; use `rt_*` |
| CORS / mixed content on asset | Hotlinked Poly Haven/CDN URL | Use local `./assets/...` or same-origin `/api/game-assets/thumb|file/:id`; never direct remote URLs |
| Texture too dark / washed | Wrong color space | `texture.colorSpace = THREE.SRGBColorSpace`; use ACES tone mapping |
| Storm/day-night or timers speed up after tab switch | Unclamped delta | `dt = Math.min(clock.getDelta(), 0.05)` |
| Pointer look not working | Pointer lock blocked | Add drag-look fallback (mousedown + movement) and touch look |
| Lag on mobile | Too many shadow casters/draw calls, pixelRatio 3+ | `setPixelRatio(Math.min(dpr, 2))`, InstancedMesh, lower shadow map on mobile, fog/far plane |
| Game "too simple" | Only a cube/plane | Add world decor via `RA.build`, terrain variation, lights/shadows, particles, HUD, enemies, win/lose |
| 404 on hosted page | Published wrong directory/slug or stale hosting store | `host_site({ slug, directory: 'sites/<slug>' })`; check `/api/sites` and open `/sites/<slug>/` |

## 11. Pre-publish verification checklist (Quality checklist)
- [ ] `node --check sites/<slug>/game.js` passes.
- [ ] Files exist: `index.html`, `styles.css`, `game.js`, `vendor/three.module.min.js`, `vendor/three.core.min.js`, `assets/runtime-assets.js`.
- [ ] `index.html` uses relative `./styles.css` and `<script type="module" src="./game.js">`.
- [ ] `game.js` imports only relative local modules; no `http(s)://` asset URLs or CDN imports.
- [ ] Every `RA.build('rt_...')` id exists (use `RA.has` or fallback wrapper).
- [ ] Real GLTF loads use `assets/asset-loader.js` with local `./assets/...` paths, `await`/`waitAll()` before gameplay, and a procedural `fallback` id; no bare `'three'` imports and no remote asset URLs.
- [ ] Site is under 25MB.
- [ ] Open `/sites/<slug>/` (or curl) and confirm HTML/JS/vendor/assets return 200.
- [ ] create_3d_game returns gameplay screenshots automatically; if missing or after edits, call `browser_screenshot({site:"<slug>", play:true})` and check the inline screenshots + `consoleErrors` (no blank canvas / JS errors).
- [ ] Reply with the live URL, genre, controls, mobile note, and mention the screenshots shown in chat.

## 12. Publishing
- `create_3d_game` returns `<public-base>/sites/<slug>/`; verify with `list_3d_games` (filters `kind: "game"`).
- Updating an existing game: edit files then `host_site({ slug, directory: 'sites/<slug>' })` (or re-run `create_3d_game` same slug to reset template).
- Do not publish `.env`, keys or credentials. Keep the game static — no server-side processes or databases.
