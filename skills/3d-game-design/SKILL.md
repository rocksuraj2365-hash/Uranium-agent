---
name: 3D Game Design
description: Build complete, good-looking Three.js 3D games (battle royale, survival, runner, platformer, FPS, io arena, maze, tower defense, sandbox) with 300 game assets, touch controls, HUD, audio, CC0 visuals and publish them with create_3d_game/host_site.
---

# 3D Game Design — Max AI Game Studio

Use this playbook whenever the user asks for a 3D game, battle royale, survival game, io-style arena, FPS, runner, platformer, maze, tower defense, sandbox or "make a game like holymolly.ai". Always ship a **complete, polished playable game** — never a 1-second plain box/cube demo and never just code snippets.

## 0. Quality checklist (non-negotiable)
- [ ] **Not a bare cube**: multi-part stylized low-poly meshes, varied materials (roughness/metalness), vertex colours or procedural textures.
- [ ] **Look**: sky gradient dome or background, fog, ACES Filmic tone mapping, directional sun + hemisphere light, real shadows, particles/clouds/animated water where useful.
- [ ] **Real mechanics**: movement, combat/gathering, enemies/AI, progression, win/lose or endless loop, restart (`R` + button).
- [ ] **HUD + audio**: score/health/ammo/resources, minimap for battle royale, procedural WebAudio SFX, start/end overlay.
- [ ] **Controls**: keyboard + mouse (pointer lock with drag fallback) **and** mobile touch joystick + action/jump buttons.
- [ ] **Reliable assets**: offline `assets/runtime-assets.js` + vendored Three.js; no CDN, no hotlinked images/models, no console errors.
- [ ] **Verify**: `node --check` edited JS, serve/open the site URL, confirm `index.html`, `game.js` and `vendor/three.module.min.js` return 200.

## 1. Fast path (recommended)
1. Pick a genre: `battle-royale | survival | runner | platformer | fps | arena | maze | tower-defense | sandbox`.
2. Call `create_3d_game` with `{ title, genre, theme, features?, assets? }`. It scaffolds `index.html`, `styles.css`, `game.js`, `game-manifest.json`, `assets/runtime-assets.js` (116 offline procedural mesh builders) and vendored Three.js (`vendor/three.module.min.js` + `vendor/three.core.min.js`) into `sites/<slug>/` via HostingStore and returns the live URL.
3. **Battle royale / survival are full games in the template** — use them directly and pass theme/features to customize palette and world. Do not downgrade them to a toy demo.
4. Assets: `search_game_assets` / `get_game_asset` (300-asset library: Poly Haven CC0 models/textures, 116 procedural Three.js builders, UI sprites, sounds) → `bundle_game_assets` to copy `runtime-assets.js` + write `assets/bundle.json` → `download_game_asset` for Poly Haven files via the Max AI proxy/disk cache. `generate_game_asset` can create textures/sprites with Gemini image generation when available.
5. For custom mechanics, edit files with `write_file`/`edit_file`, test with `node --check`, then publish with `host_site` using the same `slug` and `directory: "sites/<slug>"` (or call `create_3d_game` again to reset to the template).
6. Reply with the live URL, controls (keyboard + touch) and note it works offline/mobile. Never deploy anything else or promise a server backend.

## 2. Three.js architecture
- **ES modules**: `<script type="module" src="./game.js">`, `import * as THREE from './vendor/three.module.min.js'`, `import { createRuntimeAssets } from './assets/runtime-assets.js'`. Never rely on a CDN — games must work offline.
- **Runtime assets**: `const RA = createRuntimeAssets(THREE); const tree = RA.build('rt_pine_tree');` returns a real `THREE.Group` with multiple meshes/materials. Use `RA.names` / `search_game_assets` to pick builders (trees, rocks, crates, weapons, vehicles, buildings, characters, pickups, clouds, terrain, particles).
- **Renderer**: `WebGLRenderer({ canvas, antialias: true })`, `setPixelRatio(Math.min(devicePixelRatio, 2))`, resize handler, `shadowMap.enabled = true`, `shadowMap.type = THREE.PCFSoftShadowMap`, `toneMapping = ACESFilmicToneMapping`, `outputColorSpace = SRGBColorSpace`.
- **Loop**: `renderer.setAnimationLoop(frame)` with `THREE.Clock`; `dt = Math.min(clock.getDelta(), 0.05)` so tab switches don't tunnel physics. Separate `build*()` and `update*(dt)` functions.
- **Scene/camera/lights**: perspective camera (60–72° FPS), gradient sky dome, `HemisphereLight` + shadow-casting `DirectionalLight` + optional accent `PointLight`; fog for depth; `flatShading: true` low-poly look.
- **State machine**: start overlay → running → win/lose overlay → restart. Reset score, timers, entity arrays and meshes cleanly. `R` restarts.

## 3. Controllers
- **FPS / Battle Royale**: pointer lock on canvas click (`requestPointerLock`), yaw/pitch from `movementX/Y` clamped; WASD relative to yaw; drag-look fallback when pointer lock is unavailable (and on touch); crosshair + weapon viewmodel; shooting with muzzle flash, tracers, recoil and hit feedback.
- **Third-person / runner / survival**: follow camera behind character with lerp, character faces movement/camera yaw, gravity + jump, terrain/ground clamp, tool/weapon in hand.
- **Top-down / io arena**: fixed angled camera follows player, world-axis WASD, auto-aim nearest enemy or fire toward facing.
- **Touch/mobile**: virtual joystick (pointer events, normalized −1..1), jump button (`press.jump`), action/fire button (`press.action`/`input.fire`), `touch-action: none`, safe-area padding, `viewport-fit=cover`. Hide touch UI on fine-pointer desktops but keep it available on coarse pointers.
- **Keyboard**: WASD + arrows, Space jump/shoot, E/F action/gather/loot, Shift sprint, 1–4 build select, B place, Q eat, R restart. Consume one-shot presses so a key doesn't repeat forever.

## 4. Physics & collisions
- Keep it simple and deterministic: AABB/box overlap, sphere distance checks, circular collider push-out, lane checks, grid-cell collision for mazes. No physics engine needed.
- Gravity: `vy -= 24 * dt`; integrate position; clamp to terrain height or platform top. Platform landing: previous feet ≥ top and new feet ≤ top with horizontal overlap.
- Raycasts: `Raycaster.setFromCamera(new THREE.Vector2(0,0), camera)` for FPS hitscan; `intersectObjects` for tower-defense pads; `ray.intersectPlane` for sandbox placement.
- Always cap delta time and entity counts; recycle/free removed objects to avoid leaks.

## 5. Genre recipes
- **Battle Royale**: large hilly vertex-coloured terrain, sky/fog/sun/clouds, instanced grass, trees/rocks/buildings/loot crates, third-person soldier + weapon viewmodel, WASD+mouse look, sprint, jump, hitscan shooting with tracers/recoil/muzzle flash, 15 bots with simple chase/storm/wander AI, shrinking purple storm cylinder that damages outside the zone, health/armor/ammo HUD, canvas minimap, kill counter + alive count, win/lose screen, restart, mobile touch controls.
- **Survival**: day/night cycle (sky/fog/sun/hemisphere lerp), gatherable trees/rocks/berry bushes with respawn, wood/stone/food inventory, crafting/building placement (campfire, wood wall, spike trap, shelter) with costs, hunger + health, campfire light/healing, zombies spawning at night and burning at dawn, build bar, score, win after surviving 3 nights, restart, mobile touch controls.
- **Runner**: 3 lanes, endless forward speed ramp, obstacles + coins spawned ahead and moved toward camera, jump/slide, score = distance + coins, lose on hit.
- **Platformer**: platform list with tops, gravity/jump, collectibles, goal flag, lives + respawn, win when all coins + goal.
- **FPS arena**: arena walls/cover, enemy waves spawning on perimeter and chasing, hitscan shooting, health + score + wave counter, win after N waves or lose at 0 HP.
- **io-style arena**: bots + player projectiles + collectible orbs that grow score, auto-aim, respawn bots, elimination goal or endless, health bar.
- **Maze**: recursive-backtracker grid maze, instanced wall meshes, collect crystals, exit portal opens when all collected, timer lose condition.
- **Tower defense**: waypoint path, build pads, click/tap or 1–8 to build towers, waves follow path, towers target/fire projectiles, gold/lives/waves, win after final wave.
- **Sandbox**: open terrain, place/stack blocks with click/E or touch, collect stars, endless score, jump + follow camera.

## 6. HUD, UI, audio
- HUD: big score counter, sub-label, extra info (health/lives/wave/timer), restart button, pointer-events only on buttons. Overlay card with title, theme badge, controls hint, Play/Play Again button.
- Battle Royale/Survival use `#gameStats` (bar rows + chips), `#minimap` (battle royale), `#buildBar` (survival) and `#stormVignette` (storm warning).
- Procedural textures via `<canvas>` → `CanvasTexture` (ground noise/grid, emissive accents) so no external files are required. Procedural geometry via runtime asset builders + boxes/capsules/spheres/cones/icosahedrons.
- Audio: WebAudio synth (`OscillatorNode` + `GainNode` envelope) for jump/collect/hit/shoot/win/lose; unlock `AudioContext` on first user gesture; wrap in try/catch so silent failures are fine.
- Accessibility: clear contrast, large touch targets, visible controls hint, responsive layout.

## 7. Performance
- Low-poly primitives, `flatShading`, shared geometries/materials, `InstancedMesh` for grass/walls/decor, cap `pixelRatio` at 2, shadow map 1024 on mobile / 2048 desktop, limited shadow casters, fog to hide far plane, cap entity arrays. Avoid per-frame allocations in hot loops (reuse vectors).

## 8. Real CC0 assets (300-asset library)
- `search_game_assets({ query, type, category, limit })` searches the local catalog (300 entries: 164 Poly Haven CC0 models/textures, 116 procedural builders, 10 UI sprites, 10 sounds) and optionally merges live Poly Haven results with a short timeout; always falls back to the local catalog.
- Thumbnails: `/api/game-assets/thumb/:id` proxies + disk-caches Poly Haven thumbnails (`data/asset-cache/thumbs/`) with a short timeout and local SVG fallback; procedural assets always get generated SVG thumbnails. Never make the browser fetch Poly Haven directly.
- Files: `/api/game-assets/file/:id` proxies + disk-caches Poly Haven files (`data/asset-cache/files/`); `?url=` accepts public HTTPS only (SSRF guard); procedural ids return a JSON descriptor.
- `download_game_asset({ slug, asset_id })` resolves catalog ids (`rt_*`, `ph_model_*`, raw Poly Haven id) through the proxy and saves into `sites/<slug>/assets/`; procedural `rt_*` ids copy `runtime-assets.js` and write a descriptor. `bundle_game_assets({ slug, asset_ids })` copies the runtime module and writes `assets/bundle.json`.
- After download, reference assets in `game.js` relative to the site root (e.g. `./assets/rock_07.gltf`) with a locally vendored loader, or use procedural runtime builders if loading fails. Never hotlink remote images/models at runtime.
- Kenney.nl (CC0) packs and generated textures (`generate_game_asset`) are good alternatives. Always include a procedural fallback.

## 9. Publishing & checks
- `create_3d_game` returns `<public-base>/sites/<slug>/`; verify with `GET /api/sites` or `list_3d_games` (filters `kind: "game"`).
- Run `node --check` on edited JS; keep total site under 25MB (vendored Three.js ≈ 700KB + runtime assets ≈ 50KB). Do not publish `.env`, keys or credentials.
- If a headless browser is available, smoke-test the generated game for console errors; otherwise verify static assets and the served HTML/JS.
- Reply concisely with the live URL, genre, controls and any next customization the user can ask for.
