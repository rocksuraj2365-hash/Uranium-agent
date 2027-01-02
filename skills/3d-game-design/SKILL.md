---
name: 3D Game Design
description: Build complete playable Three.js 3D games (runner, platformer, FPS, io arena, maze, tower defense, sandbox) with touch controls, HUD, audio, CC0 assets and publish them with create_3d_game/host_site.
---

# 3D Game Design — Max AI Game Studio

Use this playbook whenever the user asks for a 3D game, browser game, io-style arena, FPS, runner, platformer, maze, tower defense, sandbox or "make a game like holymolly.ai". Always ship a **complete playable game**, never just code snippets.

## 1. Fast path (recommended)
1. Pick a genre: `runner | platformer | fps | arena | maze | tower-defense | sandbox`.
2. Call `create_3d_game` with `{ title, genre, theme, features?, assets? }`. It scaffolds `index.html`, `styles.css`, `game.js`, `game-manifest.json` and vendored Three.js (`vendor/three.module.min.js` + `vendor/three.core.min.js`) into `sites/<slug>/` via HostingStore and returns the live URL.
3. Optional real assets: `search_game_assets` (Poly Haven CC0, no key) → `download_game_asset` with the game slug + asset id into `sites/<slug>/assets/`. `generate_game_asset` can create textures/sprites with Gemini image generation when available.
4. For custom mechanics, edit files with `write_file`/`edit_file`, test with `node --check`, then publish with `host_site` using the same `slug` and `directory: "sites/<slug>"` (or call `create_3d_game` again to reset to the template).
5. Reply with the live URL, controls (keyboard + touch) and note it works offline/mobile. Never deploy anything else or promise a server backend.

## 2. Three.js architecture
- **ES modules**: `<script type="module" src="./game.js">`, `import * as THREE from './vendor/three.module.min.js'`. Never rely on a CDN — games must work offline. If you add `OrbitControls`/loaders, vendor them locally too.
- **Renderer**: `WebGLRenderer({ canvas, antialias: true })`, `setPixelRatio(Math.min(devicePixelRatio, 2))`, resize handler, `shadowMap.enabled = true`, `shadowMap.type = THREE.PCFSoftShadowMap`, ACES tone mapping, `outputColorSpace = SRGBColorSpace`.
- **Loop**: `renderer.setAnimationLoop(frame)` with `THREE.Clock`; `dt = Math.min(clock.getDelta(), 0.05)` so tab switches don't tunnel physics. Separate `build*()` and `update*(dt)` functions.
- **Scene/camera/lights**: perspective camera (60–72° FPS), `HemisphereLight` + `DirectionalLight` (castShadow, shadow camera bounds, 1024/2048 map) + optional accent `PointLight`. Add fog for depth. Keep meshes low-poly (`flatShading: true`).
- **State machine**: start overlay → running → win/lose overlay → restart. Reset score, timers, entity arrays and meshes cleanly. `R` restarts.

## 3. Controllers
- **FPS**: pointer lock on canvas click (`requestPointerLock`), `camera.rotation.order = 'YXZ'`, yaw/pitch from `movementX/Y` clamped ±1.2 rad; WASD relative to yaw; fallback drag-look for touch/mouse when pointer lock is unavailable. Crosshair + gun mesh child of camera.
- **Third-person / runner**: follow camera with lerp, character faces movement, lane lerp for runners, gravity + jump, ground clamp.
- **Top-down / io arena**: fixed angled camera follows player (`camera.position.lerp`), world-axis WASD, auto-aim nearest enemy or fire toward facing.
- **Touch/mobile**: virtual joystick (pointer events, normalized −1..1), jump button (`press.jump`), action/fire button (`press.action`/`input.fire`), `touch-action: none`, safe-area padding, `viewport-fit=cover`. Hide touch UI on fine-pointer desktops but keep it available on coarse pointers.
- **Keyboard**: WASD + arrows, Space jump/shoot, E/F/click action, R restart. Consume one-shot presses so a key doesn't repeat forever.

## 4. Physics & collisions
- Keep it simple and deterministic: AABB/box overlap, sphere distance checks, lane checks, grid-cell collision for mazes. No physics engine needed; vendor `cannon-es` only for complex stacked/ragdoll needs.
- Gravity: `vy -= 24 * dt`; integrate position; clamp to ground/platform top. Platform landing: previous feet ≥ top and new feet ≤ top with horizontal overlap.
- Raycasts: `Raycaster.setFromCamera(new THREE.Vector2(0,0), camera)` for FPS hitscan; `intersectObjects` for tower-defense pads; `ray.intersectPlane` for sandbox placement.
- Always cap delta time and entity counts; recycle/free removed objects to avoid leaks.

## 5. Genre recipes
- **Runner**: 3 lanes, endless forward speed ramp, obstacles + coins spawned ahead and moved toward camera, jump/slide, score = distance + coins, lose on hit.
- **Platformer**: platform list with tops, gravity/jump, collectibles, goal flag, lives + respawn, win when all coins + goal.
- **FPS arena**: arena walls/cover, enemy waves spawning on perimeter and chasing, hitscan shooting, health + score + wave counter, win after N waves or lose at 0 HP.
- **io-style arena**: bots + player projectiles + collectible orbs that grow score, auto-aim, respawn bots, elimination goal or endless, health bar.
- **Maze**: recursive-backtracker grid maze, instanced wall meshes, collect crystals, exit portal opens when all collected, timer lose condition.
- **Tower defense**: waypoint path, build pads, click/tap or 1–8 to build towers, waves follow path, towers target/fire projectiles, gold/lives/waves, win after final wave.
- **Sandbox**: open terrain, place/stack blocks with click/E or touch, collect stars, endless score, jump + follow camera.

## 6. HUD, UI, audio
- HUD: big score/gold counter, sub-label, extra info (health/lives/wave/timer), restart button, pointer-events only on buttons. Overlay card with title, theme badge, controls hint, Play/Play Again button.
- Procedural textures via `<canvas>` → `CanvasTexture` (ground noise/grid, emissive accents) so no external files are required. Procedural geometry: boxes, capsules, spheres, cones, icosahedrons, torus.
- Audio: WebAudio synth (`OscillatorNode` + `GainNode` envelope) for jump/collect/hit/win/lose; unlock `AudioContext` on first user gesture; wrap in try/catch so silent failures are fine. Optional free CC0 audio can be downloaded into `assets/`.
- Accessibility: clear contrast, large touch targets, visible controls hint, responsive layout.

## 7. Performance
- Low-poly primitives, `flatShading`, shared geometries/materials, `InstancedMesh` for repeated walls/decor, cap `pixelRatio` at 2, shadow map 1024 on mobile / 2048 desktop, limited shadow casters, fog to hide far plane, cap entity arrays. Avoid per-frame allocations in hot loops (reuse vectors).

## 8. Real CC0 assets
- `search_game_assets` queries `https://api.polyhaven.com/assets?t=models|textures` with a short timeout and curated fallback list (all Poly Haven assets are CC0). Returns id/name/categories/tags/thumbnail/files URL.
- `download_game_asset({ slug, asset_id })` resolves `https://api.polyhaven.com/files/<id>`, picks a glTF/texture file, and saves into `sites/<slug>/assets/` with public-HTTPS-only, SSRF guard, timeout and 20MB limit. Direct `url` is also supported.
- After download, reference assets in `game.js` relative to the site root (e.g. `./assets/rock_07.gltf`) with `GLTFLoader` vendored locally, or use procedural fallbacks if loading fails. Never hotlink remote images/models at runtime.
- Kenney.nl (CC0) packs and generated textures (`generate_game_asset`) are good alternatives. Always include a procedural fallback.

## 9. Publishing & checks
- `create_3d_game` returns `<public-base>/sites/<slug>/`; verify with `GET /api/sites` or `list_3d_games` (filters `kind: "game"`).
- Run `node --check` on edited JS; keep total site under 25MB (vendored Three.js ≈ 700KB). Do not publish `.env`, keys or credentials.
- Reply concisely with the live URL, genre, controls and any next customization the user can ask for.
