import * as THREE from './vendor/three.module.min.js';
import { createRuntimeAssets } from './assets/runtime-assets.js';

const GAME = __GAME_CONFIG__;
const RA = createRuntimeAssets(THREE);

/* ------------------------------------------------------------------ */
/* Small utilities                                                     */
/* ------------------------------------------------------------------ */
const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rand = (a, b) => a + Math.random() * (b - a);
const lerp = (a, b, t) => a + (b - a) * t;
const TAU = Math.PI * 2;

function hashStr(s) {
  let h = 2166136261;
  for (let i = 0; i < String(s).length; i++) {
    h ^= String(s).charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

function paletteFor(theme) {
  const t = String(theme || '').toLowerCase();
  const presets = [
    { keys: ['neon', 'cyber', 'synth', 'futur'], sky: 0x0a0f24, fog: 0x0a0f24, ground: 0x151b36, ground2: 0x1e2750, accent: 0x00ffd5, obstacle: 0x2a3566, player: 0xff4fd8, enemy: 0xff5a5a, sun: 0x9fd8ff },
    { keys: ['forest', 'jungle', 'nature', 'green', 'wood'], sky: 0x8ecae6, fog: 0xa8d8ea, ground: 0x3f7d3a, ground2: 0x2f5f2c, accent: 0xffd166, obstacle: 0x6b4a2f, player: 0xff8c42, enemy: 0xb23a48, sun: 0xfff3d6 },
    { keys: ['desert', 'sand', 'dune', 'egypt'], sky: 0xf6d6a8, fog: 0xe9c79b, ground: 0xd6a35c, ground2: 0xb98544, accent: 0xff6b35, obstacle: 0x8c5a2b, player: 0x2a9d8f, enemy: 0xc44536, sun: 0xfff0d0 },
    { keys: ['space', 'galaxy', 'star', 'moon', 'alien'], sky: 0x070714, fog: 0x0a0a1f, ground: 0x242440, ground2: 0x32325a, accent: 0x9d7bff, obstacle: 0x45456e, player: 0x7ee787, enemy: 0xff5d8f, sun: 0xcfd8ff },
    { keys: ['ocean', 'water', 'sea', 'ice', 'snow', 'winter', 'frost'], sky: 0x9ad7f5, fog: 0xb9e4f7, ground: 0x3a8fb7, ground2: 0x2a6f91, accent: 0xffffff, obstacle: 0xbfe9ff, player: 0xffd166, enemy: 0xef476f, sun: 0xffffff },
    { keys: ['volcano', 'lava', 'fire', 'hell', 'magma'], sky: 0x2b0f0f, fog: 0x3a1410, ground: 0x3d2320, ground2: 0x241413, accent: 0xff7b2e, obstacle: 0x5a2b22, player: 0xffd166, enemy: 0xff3b30, sun: 0xffb37b },
    { keys: ['candy', 'cute', 'pink', 'dream', 'pastel'], sky: 0xffd6ec, fog: 0xffe3f2, ground: 0xffb3d9, ground2: 0xff8fc7, accent: 0x7ee787, obstacle: 0xb388ff, player: 0x58a6ff, enemy: 0xff5d8f, sun: 0xffffff },
  ];
  for (const p of presets) if (p.keys.some((k) => t.includes(k))) return p;
  const fallback = [
    { sky: 0x7fb3d5, fog: 0x9bc4de, ground: 0x4a7c59, ground2: 0x3a6247, accent: 0xf4d35e, obstacle: 0x6b5b4b, player: 0xee964b, enemy: 0xd1495b, sun: 0xfff4dd },
    { sky: 0x1a1a2e, fog: 0x16213e, ground: 0x263859, ground2: 0x1d2b47, accent: 0x0f3460, obstacle: 0x3b4a6b, player: 0xe94560, enemy: 0xff9f1c, sun: 0xbfd7ff },
  ];
  return fallback[hashStr(t) % fallback.length];
}

/* ------------------------------------------------------------------ */
/* DOM, renderer, scene, lights                                        */
/* ------------------------------------------------------------------ */
const canvas = $('game');
// Capture mode (headless browser screenshot) skips MSAA + shadows for low-CPU/512MB hosts.
const CAPTURE_MODE = (() => {
  try {
    return window.__MAX_CAPTURE__ === true || /[?&]max_capture=1/.test(location.search);
  } catch {
    return false;
  }
})();
const renderer = new THREE.WebGLRenderer({ canvas, antialias: !CAPTURE_MODE, powerPreference: 'high-performance' });
renderer.setPixelRatio(CAPTURE_MODE ? 1 : Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = !CAPTURE_MODE;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.1, 400);
const palette = paletteFor(GAME.theme);
scene.background = new THREE.Color(palette.sky);
scene.fog = new THREE.Fog(palette.fog, 45, 135);

const hemi = new THREE.HemisphereLight(palette.sky, palette.ground, 0.9);
scene.add(hemi);
const sun = new THREE.DirectionalLight(palette.sun, 2.3);
sun.position.set(24, 38, 20);
sun.castShadow = !CAPTURE_MODE;
const shadowSize = CAPTURE_MODE ? 256 : window.innerWidth < 500 ? 512 : window.innerWidth < 900 ? 1024 : 2048;
sun.shadow.mapSize.set(shadowSize, shadowSize);
sun.shadow.camera.near = 1;
sun.shadow.camera.far = 140;
sun.shadow.camera.left = -45;
sun.shadow.camera.right = 45;
sun.shadow.camera.top = 45;
sun.shadow.camera.bottom = -45;
sun.shadow.bias = -0.0008;
scene.add(sun);
scene.add(sun.target);
const rim = new THREE.PointLight(palette.accent, 30, 60, 2);
rim.position.set(-18, 12, -16);
scene.add(rim);

// Gradient sky dome (all genres) — gives depth and a polished horizon.
const skyDome = new THREE.Mesh(
  new THREE.SphereGeometry(320, 24, 14),
  new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      topColor: { value: new THREE.Color(palette.sky).offsetHSL(0, 0.05, 0.12) },
      bottomColor: { value: new THREE.Color(palette.fog) },
      horizonColor: { value: new THREE.Color(palette.accent).lerp(new THREE.Color(palette.sky), 0.72) },
    },
    vertexShader: 'varying vec3 vWorld; void main(){ vec4 wp = modelMatrix * vec4(position,1.0); vWorld = wp.xyz; gl_Position = projectionMatrix * viewMatrix * wp; }',
    fragmentShader: 'uniform vec3 topColor; uniform vec3 bottomColor; uniform vec3 horizonColor; varying vec3 vWorld; void main(){ float h = normalize(vWorld).y; vec3 c = mix(bottomColor, horizonColor, smoothstep(-0.08, 0.18, h)); c = mix(c, topColor, smoothstep(0.12, 0.75, h)); gl_FragColor = vec4(c, 1.0); }',
  })
);
skyDome.frustumCulled = false;
skyDome.renderOrder = -10;
scene.add(skyDome);

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(CAPTURE_MODE ? 1 : Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
});

/* ------------------------------------------------------------------ */
/* Input (keyboard, mouse, pointer lock, touch)                        */
/* ------------------------------------------------------------------ */
const keys = new Set();
const input = { mx: 0, my: 0, fire: false, lookDX: 0, lookDY: 0 };
const press = { jump: false, action: false, left: false, right: false, restart: false };
let touchActive = false;
let joyPointer = null;

function isTouchDevice() {
  return 'ontouchstart' in window || (navigator.maxTouchPoints || 0) > 0 || window.matchMedia('(pointer: coarse)').matches;
}
function consume(name) {
  if (!press[name]) return false;
  press[name] = false;
  return true;
}
function moveInput() {
  let x = 0;
  let y = 0;
  if (keys.has('KeyA') || keys.has('ArrowLeft')) x -= 1;
  if (keys.has('KeyD') || keys.has('ArrowRight')) x += 1;
  if (keys.has('KeyW') || keys.has('ArrowUp')) y += 1;
  if (keys.has('KeyS') || keys.has('ArrowDown')) y -= 1;
  x += input.mx;
  y += input.my;
  const len = Math.hypot(x, y);
  if (len > 1) {
    x /= len;
    y /= len;
  }
  return { x, y };
}

window.addEventListener('keydown', (ev) => {
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(ev.code)) ev.preventDefault();
  if (ev.repeat) return;
  keys.add(ev.code);
  if (ev.code === 'Space' || ev.code === 'ArrowUp') press.jump = true;
  if (ev.code === 'KeyE' || ev.code === 'KeyF' || ev.code === 'Enter') press.action = true;
  if (ev.code === 'KeyA' || ev.code === 'ArrowLeft') press.left = true;
  if (ev.code === 'KeyD' || ev.code === 'ArrowRight') press.right = true;
  if (ev.code === 'KeyR') press.restart = true;
  unlockAudio();
});
window.addEventListener('keyup', (ev) => keys.delete(ev.code));
window.addEventListener('blur', () => {
  keys.clear();
  input.fire = false;
  input.mx = 0;
  input.my = 0;
});

function setupTouch() {
  const touch = $('touch');
  const joy = $('joy');
  const knob = $('joyKnob');
  touchActive = isTouchDevice();
  touch.classList.toggle('hidden', !touchActive);
  const center = () => {
    const r = joy.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, r: r.width / 2 };
  };
  const updateJoy = (ev) => {
    const c = center();
    let dx = ev.clientX - c.x;
    let dy = ev.clientY - c.y;
    const len = Math.hypot(dx, dy);
    const max = c.r * 0.68;
    if (len > max) {
      dx = (dx / len) * max;
      dy = (dy / len) * max;
    }
    input.mx = clamp(dx / max, -1, 1);
    input.my = clamp(-dy / max, -1, 1);
    knob.style.transform = `translate(${dx}px, ${dy}px)`;
  };
  const resetJoy = () => {
    joyPointer = null;
    input.mx = 0;
    input.my = 0;
    knob.style.transform = 'translate(0px, 0px)';
  };
  joy.addEventListener('pointerdown', (ev) => {
    ev.preventDefault();
    joyPointer = ev.pointerId;
    joy.setPointerCapture?.(ev.pointerId);
    updateJoy(ev);
    unlockAudio();
  });
  joy.addEventListener('pointermove', (ev) => {
    if (joyPointer === ev.pointerId) updateJoy(ev);
  });
  joy.addEventListener('pointerup', (ev) => {
    if (joyPointer === ev.pointerId) resetJoy();
  });
  joy.addEventListener('pointercancel', resetJoy);
  const bindButton = (id, onDown, onUp) => {
    const el = $(id);
    el.addEventListener('pointerdown', (ev) => {
      ev.preventDefault();
      el.setPointerCapture?.(ev.pointerId);
      onDown();
      unlockAudio();
    });
    const up = (ev) => {
      ev.preventDefault();
      onUp?.();
    };
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('pointerleave', up);
  };
  bindButton('btnJump', () => { press.jump = true; });
  bindButton('btnAction', () => { press.action = true; input.fire = true; }, () => { input.fire = false; });
}
setupTouch();

let audioCtx = null;
function unlockAudio() {
  try {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume();
  } catch { /* audio optional */ }
}
function sfx(freq = 440, dur = 0.08, type = 'sine', vol = 0.045, slideTo = null) {
  try {
    if (!audioCtx) return;
    const t = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t + dur);
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  } catch { /* ignore */ }
}

/* ------------------------------------------------------------------ */
/* Procedural textures and mesh helpers                                */
/* ------------------------------------------------------------------ */
function makeTexture(draw, repeatX = 1, repeatY = 1) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  draw(ctx, 256, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
  return tex;
}
function hex(c) {
  return `#${new THREE.Color(c).getHexString()}`;
}
function groundTexture(pal) {
  const base = hex(pal.ground);
  const alt = hex(pal.ground2);
  const acc = hex(pal.accent);
  return makeTexture((ctx, w, h) => {
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 420; i++) {
      const r = rand(2, 9);
      ctx.globalAlpha = rand(0.08, 0.3);
      ctx.fillStyle = i % 7 === 0 ? acc : alt;
      ctx.beginPath();
      ctx.arc(rand(0, w), rand(0, h), r, 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 0.18;
    ctx.strokeStyle = alt;
    ctx.lineWidth = 2;
    for (let x = 0; x <= w; x += 32) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, x);
      ctx.lineTo(w, x);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }, 8, 8);
}
function gridTexture(pal) {
  const base = hex(pal.ground);
  const alt = hex(pal.ground2);
  const acc = hex(pal.accent);
  return makeTexture((ctx, w, h) => {
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = alt;
    ctx.lineWidth = 4;
    for (let i = 0; i <= w; i += 32) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, h);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(w, i);
      ctx.stroke();
    }
    ctx.globalAlpha = 0.55;
    ctx.fillStyle = acc;
    for (let i = 0; i <= w; i += 64) {
      ctx.fillRect(i, 0, 2, h);
      ctx.fillRect(0, i, w, 2);
    }
    ctx.globalAlpha = 1;
  }, 12, 12);
}
function stdMat(color, opts = {}) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: opts.roughness ?? 0.72,
    metalness: opts.metalness ?? 0.08,
    emissive: opts.emissive ?? 0x000000,
    emissiveIntensity: opts.emissiveIntensity ?? 0,
    flatShading: opts.flatShading ?? true,
    transparent: opts.transparent ?? false,
    opacity: opts.opacity ?? 1,
  });
}
function addBox(parent, w, h, d, color, x, y, z, opts = {}) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), stdMat(color, opts));
  mesh.position.set(x, y, z);
  mesh.castShadow = opts.castShadow ?? true;
  mesh.receiveShadow = opts.receiveShadow ?? true;
  if (opts.rotationY) mesh.rotation.y = opts.rotationY;
  parent.add(mesh);
  return mesh;
}
function addSphere(parent, r, color, x, y, z, opts = {}) {
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(r, opts.segments || 12, opts.segments ? opts.segments : 9), stdMat(color, opts));
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}
function addPlayerMesh(parent, color) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.42, 0.72, 4, 10), stdMat(color, { roughness: 0.45, metalness: 0.2 }));
  body.position.y = 0.92;
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);
  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.18, 0.16), stdMat(0x101820, { roughness: 0.25, metalness: 0.5, emissive: palette.accent, emissiveIntensity: 0.5 }));
  visor.position.set(0, 1.16, 0.34);
  g.add(visor);
  const shadow = new THREE.Mesh(new THREE.CircleGeometry(0.5, 16), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.22, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.02;
  g.add(shadow);
  parent.add(g);
  return g;
}

function addDecor(group, pal, count = 44, radius = 34, inner = 10, kind = 'auto') {
  const style = kind === 'auto' ? (hashStr(GAME.theme) % 3) : 0;
  const treeAssets = ['rt_pine_tree', 'rt_oak_tree', 'rt_birch_tree', 'rt_palm_tree', 'rt_autumn_tree', 'rt_snowy_pine'];
  const rockAssets = ['rt_rock_medium', 'rt_rock_large', 'rt_rock_small', 'rt_boulder_mossy'];
  for (let i = 0; i < count; i++) {
    const a = (i / count) * TAU + rand(-0.08, 0.08);
    const r = rand(inner, radius);
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    const roll = i % 5;
    let mesh;
    if (roll === 3 || roll === 4) {
      mesh = RA.build(rockAssets[i % rockAssets.length]);
      mesh.scale.setScalar(rand(0.7, 1.5));
      mesh.position.set(x, 0, z);
      mesh.rotation.y = rand(0, TAU);
    } else {
      mesh = RA.build(treeAssets[(i + style) % treeAssets.length]);
      mesh.scale.setScalar(rand(0.75, 1.35));
      mesh.position.set(x, 0, z);
      mesh.rotation.y = rand(0, TAU);
    }
    group.add(mesh);
  }
  // Scatter small bushes/grass for ground detail.
  for (let i = 0; i < Math.min(36, Math.round(count * 0.8)); i++) {
    const a = rand(0, TAU);
    const r = rand(inner * 0.6, radius);
    const bush = RA.build(i % 3 === 0 ? 'rt_bush' : i % 3 === 1 ? 'rt_grass_tuft' : 'rt_flower_patch');
    bush.position.set(Math.cos(a) * r, 0, Math.sin(a) * r);
    bush.rotation.y = rand(0, TAU);
    bush.scale.setScalar(rand(0.7, 1.4));
    group.add(bush);
  }
}

/* ------------------------------------------------------------------ */
/* Game state, HUD, overlay                                            */
/* ------------------------------------------------------------------ */
const state = {
  genre: GAME.genre,
  started: false,
  running: false,
  over: false,
  score: 0,
  time: 0,
  best: 0,
  extra: '',
  world: null,
  group: null,
};
try { state.best = Number(localStorage.getItem(`maxai-best-${GAME.slug}`) || 0) || 0; } catch { /* ignore */ }

const hud = $('hud');
const overlay = $('overlay');
const overlayTitle = $('overlayTitle');
const overlayText = $('overlayText');
const overlayBadge = $('overlayBadge');
const playBtn = $('playBtn');
const controlsHint = $('controlsHint');
const crosshair = $('crosshair');

function setHud(score, sub, extra = '') {
  $('hudScore').textContent = String(Math.floor(score));
  $('hudSub').textContent = sub;
  $('hudExtra').textContent = extra;
}
function showOverlay(title, text, button = '▶ Play Again') {
  overlayTitle.textContent = title;
  overlayText.textContent = text;
  playBtn.textContent = button;
  overlay.classList.remove('hidden');
  hud.classList.add('hidden');
  crosshair.classList.add('hidden');
  setExtraHud('');
  $('stormVignette')?.classList.add('hidden');
}
function hideOverlay() {
  overlay.classList.add('hidden');
  hud.classList.remove('hidden');
  const lookGenre = ['fps', 'battle-royale', 'survival'].includes(state.genre);
  crosshair.classList.toggle('hidden', !lookGenre);
  setExtraHud(extraMode());
}
function clearGroup() {
  if (!state.group) return;
  scene.remove(state.group);
  state.group.traverse((obj) => {
    if (obj.geometry) obj.geometry.dispose();
    if (obj.material) {
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (m.map) m.map.dispose();
        m.dispose();
      }
    }
  });
  state.group = null;
}
function clearCameraAttachments() {
  while (camera.children.length) {
    const c = camera.children[0];
    camera.remove(c);
    c.traverse((obj) => {
      if (obj.geometry) obj.geometry.dispose();
      if (obj.material) {
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) { if (m.map) m.map.dispose(); m.dispose(); }
      }
    });
  }
}
function newGroup() {
  clearGroup();
  clearCameraAttachments();
  camera.fov = 62;
  camera.rotation.set(0, 0, 0);
  camera.updateProjectionMatrix();
  const g = new THREE.Group();
  scene.add(g);
  state.group = g;
  return g;
}
function setExtraHud(mode) {
  const stats = $('gameStats');
  const minimap = $('minimap');
  const buildBar = $('buildBar');
  const storm = $('stormVignette');
  if (stats) stats.classList.toggle('hidden', !(mode === 'br' || mode === 'survival'));
  if (minimap) minimap.classList.toggle('hidden', mode !== 'br');
  if (buildBar) buildBar.classList.toggle('hidden', mode !== 'survival');
  if (storm) storm.classList.add('hidden');
}
function extraMode() {
  if (state.genre === 'battle-royale') return 'br';
  if (state.genre === 'survival') return 'survival';
  return '';
}
function saveBest() {
  if (state.score > state.best) {
    state.best = Math.floor(state.score);
    try { localStorage.setItem(`maxai-best-${GAME.slug}`, String(state.best)); } catch { /* ignore */ }
  }
}
function win(text) {
  if (state.over) return;
  state.over = true;
  state.running = false;
  saveBest();
  sfx(660, 0.12, 'triangle', 0.07, 990);
  setTimeout(() => sfx(990, 0.18, 'triangle', 0.06), 120);
  showOverlay('🏆 Victory!', `${text}\nScore: ${Math.floor(state.score)} · Best: ${state.best}`, '▶ Play Again');
}
function lose(text) {
  if (state.over) return;
  state.over = true;
  state.running = false;
  saveBest();
  sfx(220, 0.22, 'sawtooth', 0.06, 90);
  showOverlay('💥 Game Over', `${text}\nScore: ${Math.floor(state.score)} · Best: ${state.best}`, '▶ Play Again');
}
function controlsText(genre) {
  const map = {
    'battle-royale': 'Keyboard: WASD move · mouse look · click/Space shoot · Shift sprint · Space jump · E loot · R restart\nTouch: joystick move · drag to look · ✦ shoot · ⤒ jump',
    survival: 'Keyboard: WASD move · drag mouse to look · E/F gather or attack · 1–4 select build · B build · Q eat · Shift sprint · Space jump · R restart\nTouch: joystick move · drag to look · ✦ gather/attack · ⤒ jump · tap build buttons',
    runner: 'Keyboard: A/D or ←/→ change lane · Space jump · R restart\nTouch: joystick left/right · ⤒ jump',
    platformer: 'Keyboard: WASD/arrows move · Space jump · R restart\nTouch: joystick move · ⤒ jump',
    fps: 'Keyboard: WASD move · mouse look · click/Space shoot · R restart\nTouch: joystick move · drag to look · ✦ shoot',
    arena: 'Keyboard: WASD/arrows move · auto-aim + Space/click shoot · R restart\nTouch: joystick move · ✦ shoot',
    maze: 'Keyboard: WASD/arrows move · R restart\nTouch: joystick move · collect crystals then reach the portal',
    'tower-defense': 'Keyboard: click/tap a pad or press 1–8 to build · R restart\nTouch: tap a pad or ✦ build nearest pad',
    sandbox: 'Keyboard: WASD move · Space jump · click/E place block · R restart\nTouch: joystick move · ⤒ jump · ✦ place block',
  };
  return map[genre] || 'WASD / arrows move · Space jump · R restart';
}

/* ------------------------------------------------------------------ */
/* Genre builders and updates                                          */
/* ------------------------------------------------------------------ */
let world = null;

/* ---------------------------- RUNNER ------------------------------ */
function buildRunner() {
  const g = newGroup();
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(9, 260), stdMat(0xffffff, { roughness: 0.9 }));
  ground.material.map = groundTexture(palette);
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(0, 0, -110);
  ground.receiveShadow = true;
  g.add(ground);
  const sideMat = stdMat(palette.ground2, { roughness: 1 });
  for (const x of [-6.5, 6.5]) {
    const side = new THREE.Mesh(new THREE.BoxGeometry(4, 0.5, 260), sideMat);
    side.position.set(x, 0.05, -110);
    side.receiveShadow = true;
    g.add(side);
  }
  for (let z = 10; z > -220; z -= 16) {
    for (const x of [-9.5, 9.5]) {
      const tree = new THREE.Group();
      const trunk = addBox(tree, 0.45, 3.2, 0.45, palette.obstacle, 0, 1.6, 0);
      const leaf = new THREE.Mesh(new THREE.ConeGeometry(1.8, 4, 6), stdMat(palette.accent, { emissive: palette.accent, emissiveIntensity: 0.08 }));
      leaf.position.y = 4.4;
      leaf.castShadow = true;
      tree.add(leaf);
      tree.position.set(x + rand(-1.5, 1.5), 0, z + rand(-4, 4));
      tree.scale.setScalar(rand(0.8, 1.4));
      g.add(tree);
      trunk.castShadow = true;
    }
  }
  const player = addPlayerMesh(g, palette.player);
  player.position.set(0, 0, 0);
  world = {
    group: g, player, ground, speed: 12, spawnT: 0.3, coinT: 0.8,
    obstacles: [], coins: [], lanes: [-2.1, 0, 2.1], lane: 1, laneCd: 0, vy: 0, y: 0, air: false,
  };
  camera.fov = 64;
  camera.updateProjectionMatrix();
  camera.position.set(0, 4.8, 7.2);
  camera.lookAt(0, 1.4, -5);
  setHud(0, 'Score', `Best: ${state.best}\nLane runner`);
}
function updateRunner(dt) {
  const w = world;
  w.speed = 12 + Math.min(18, state.time * 0.55);
  w.laneCd = Math.max(0, w.laneCd - dt);
  let laneDir = 0;
  if (consume('left')) laneDir = -1;
  if (consume('right')) laneDir = 1;
  if (w.laneCd <= 0 && Math.abs(input.mx) > 0.55) {
    laneDir = input.mx > 0 ? 1 : -1;
    w.laneCd = 0.22;
  }
  if (laneDir !== 0) {
    w.lane = clamp(w.lane + laneDir, 0, 2);
    w.laneCd = Math.max(w.laneCd, 0.12);
    sfx(320, 0.05, 'square', 0.025);
  }
  if (consume('jump') && !w.air) {
    w.vy = 9.2;
    w.air = true;
    sfx(420, 0.12, 'sine', 0.04, 680);
  }
  w.vy -= 26 * dt;
  w.y += w.vy * dt;
  if (w.y <= 0) {
    w.y = 0;
    w.vy = 0;
    w.air = false;
  }
  const targetX = w.lanes[w.lane];
  w.player.position.x = lerp(w.player.position.x, targetX, clamp(dt * 12, 0, 1));
  w.player.position.y = w.y;
  w.player.rotation.z = (targetX - w.player.position.x) * -0.15;

  state.score += w.speed * dt * 0.35;
  w.ground.material.map.offset.y += w.speed * dt * 0.055;

  w.spawnT -= dt;
  if (w.spawnT <= 0) {
    w.spawnT = rand(0.5, 0.85) * (14 / w.speed);
    const lane = Math.floor(rand(0, 3));
    const isTall = Math.random() < 0.35;
    const h = isTall ? 2.6 : 1.5;
    const mesh = addBox(w.group, 1.45, h, 1.1, palette.enemy, w.lanes[lane], h / 2, -95, { emissive: palette.enemy, emissiveIntensity: 0.12 });
    mesh.userData = { lane, h };
    w.obstacles.push(mesh);
  }
  w.coinT -= dt;
  if (w.coinT <= 0) {
    w.coinT = rand(0.35, 0.75);
    const lane = Math.floor(rand(0, 3));
    const coin = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.12, 6, 14), stdMat(palette.accent, { emissive: palette.accent, emissiveIntensity: 0.6, metalness: 0.5 }));
    coin.position.set(w.lanes[lane], 1.15, -95);
    coin.rotation.x = Math.PI / 2;
    coin.castShadow = true;
    w.group.add(coin);
    w.coins.push(coin);
  }
  for (let i = w.obstacles.length - 1; i >= 0; i--) {
    const o = w.obstacles[i];
    o.position.z += w.speed * dt;
    if (o.position.z > 8) {
      w.group.remove(o);
      w.obstacles.splice(i, 1);
      continue;
    }
    if (Math.abs(o.position.z) < 0.95 && Math.abs(o.position.x - w.player.position.x) < 0.95) {
      if (w.y < o.userData.h - 0.35) {
        sfx(160, 0.3, 'sawtooth', 0.08, 60);
        lose('You hit an obstacle! Dodge with A/D and jump with Space.');
        return;
      }
    }
  }
  for (let i = w.coins.length - 1; i >= 0; i--) {
    const c = w.coins[i];
    c.position.z += w.speed * dt;
    c.rotation.z += dt * 5;
    if (c.position.z > 8) {
      w.group.remove(c);
      w.coins.splice(i, 1);
      continue;
    }
    if (Math.abs(c.position.z) < 1.05 && Math.abs(c.position.x - w.player.position.x) < 1.0 && Math.abs(c.position.y - (w.y + 1.1)) < 1.6) {
      w.group.remove(c);
      w.coins.splice(i, 1);
      state.score += 10;
      sfx(880, 0.07, 'triangle', 0.035, 1200);
    }
  }
  camera.position.x = lerp(camera.position.x, w.player.position.x * 0.45, clamp(dt * 4, 0, 1));
  camera.position.y = lerp(camera.position.y, 4.8 + w.y * 0.3, clamp(dt * 5, 0, 1));
  camera.lookAt(w.player.position.x * 0.35, 1.4 + w.y * 0.2, -6);
  setHud(state.score, 'Score', `Best: ${state.best}\nSpeed: ${w.speed.toFixed(0)}`);
}

/* -------------------------- PLATFORMER ---------------------------- */
function buildPlatformer() {
  const g = newGroup();
  const groundTex = groundTexture(palette);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(140, 140), stdMat(palette.ground2, { roughness: 1 }));
  ground.material.map = groundTex;
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -7;
  ground.receiveShadow = true;
  g.add(ground);
  const platformDefs = [
    [0, 0, 0, 10, 1, 10],
    [0, 1.4, -8, 6, 1, 6],
    [-5, 2.8, -14, 5, 1, 5],
    [0, 4.2, -20, 5, 1, 5],
    [5, 5.6, -26, 5, 1, 5],
    [0, 7, -32, 9, 1, 9],
  ];
  const platforms = [];
  for (const [x, y, z, w, h, d] of platformDefs) {
    const mesh = addBox(g, w, h, d, palette.obstacle, x, y, z, { roughness: 0.85 });
    const top = y + h / 2;
    platforms.push({ mesh, x, y, z, w, h, d, top });
    const trim = addBox(g, w + 0.1, 0.16, d + 0.1, palette.accent, x, top + 0.05, z, { emissive: palette.accent, emissiveIntensity: 0.2 });
    trim.receiveShadow = false;
  }
  const player = addPlayerMesh(g, palette.player);
  player.position.set(0, platformDefs[0][1] + 0.5, 2.5);
  const coins = [];
  const coinSpots = [[0, 1.9, -8], [-5, 3.3, -14], [0, 4.7, -20], [5, 6.1, -26], [0, 7.5, -32], [2.4, 7.5, -32]];
  for (const [x, y, z] of coinSpots) {
    const c = new THREE.Mesh(new THREE.OctahedronGeometry(0.38, 0), stdMat(palette.accent, { emissive: palette.accent, emissiveIntensity: 0.65, metalness: 0.4 }));
    c.position.set(x, y, z);
    c.castShadow = true;
    g.add(c);
    coins.push(c);
  }
  const goal = new THREE.Group();
  const pole = addBox(goal, 0.16, 3.2, 0.16, 0xdddddd, 0, 1.6, 0);
  const flag = addBox(goal, 1.2, 0.7, 0.08, palette.accent, 0.65, 2.7, 0, { emissive: palette.accent, emissiveIntensity: 0.35 });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(1.5, 0.1, 8, 24), stdMat(palette.accent, { emissive: palette.accent, emissiveIntensity: 0.8 }));
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.12;
  goal.add(ring);
  goal.position.set(0, 7.5, -33.5);
  g.add(goal);
  addDecor(g, palette, 34, 38, 13);
  world = {
    group: g, player, platforms, coins, goal, goalRing: ring, flag,
    vx: 0, vz: 0, vy: 0, grounded: true, lives: 3, collected: 0,
    start: new THREE.Vector3(0, platformDefs[0][1] + 0.5, 2.5),
  };
  camera.fov = 60;
  camera.updateProjectionMatrix();
  camera.position.set(0, 8, 13);
  camera.lookAt(0, 2, -8);
  setHud(0, 'Score', `Lives: 3\nCoins: 0/${coins.length}`);
}
function updatePlatformer(dt) {
  const w = world;
  const mv = moveInput();
  const speed = 7.4;
  w.vx = mv.x * speed;
  w.vz = -mv.y * speed;
  const p = w.player;
  const prevFeet = p.position.y;
  p.position.x += w.vx * dt;
  p.position.z += w.vz * dt;
  if (consume('jump') && w.grounded) {
    w.vy = 10.2;
    w.grounded = false;
    sfx(440, 0.11, 'sine', 0.04, 760);
  }
  w.vy -= 24 * dt;
  p.position.y += w.vy * dt;
  if (w.grounded) {
    let support = null;
    for (const pl of w.platforms) {
      if (Math.abs(p.position.x - pl.x) <= pl.w / 2 + 0.3 && Math.abs(p.position.z - pl.z) <= pl.d / 2 + 0.3 && Math.abs(p.position.y - pl.top) < 0.35) {
        support = pl;
        break;
      }
    }
    if (!support) w.grounded = false;
    else p.position.y = support.top;
  }
  if (w.vy <= 0) {
    for (const pl of w.platforms) {
      if (Math.abs(p.position.x - pl.x) <= pl.w / 2 + 0.25 && Math.abs(p.position.z - pl.z) <= pl.d / 2 + 0.25) {
        if (prevFeet >= pl.top - 0.12 && p.position.y <= pl.top + 0.25) {
          p.position.y = pl.top;
          w.vy = 0;
          w.grounded = true;
          break;
        }
      }
    }
  }
  p.position.x = clamp(p.position.x, -32, 32);
  p.position.z = clamp(p.position.z, -40, 22);
  if (p.position.y < -8) {
    w.lives -= 1;
    sfx(180, 0.2, 'sawtooth', 0.06, 80);
    if (w.lives <= 0) {
      lose('You fell into the void!');
      return;
    }
    p.position.copy(w.start);
    w.vy = 0;
    w.grounded = true;
  }
  const face = Math.atan2(w.vx, w.vz);
  if (Math.abs(w.vx) + Math.abs(w.vz) > 0.2) p.rotation.y = face;
  for (let i = w.coins.length - 1; i >= 0; i--) {
    const c = w.coins[i];
    c.rotation.y += dt * 3;
    c.position.y += Math.sin(state.time * 3 + i) * dt * 0.35;
    if (c.position.distanceTo(new THREE.Vector3(p.position.x, p.position.y + 0.9, p.position.z)) < 1.25) {
      w.group.remove(c);
      w.coins.splice(i, 1);
      w.collected += 1;
      state.score += 25;
      sfx(920, 0.08, 'triangle', 0.04, 1280);
    }
  }
  const allCoins = w.collected >= 6;
  w.goalRing.rotation.z += dt * 1.8;
  w.flag.rotation.y = Math.sin(state.time * 3) * 0.2;
  if (allCoins && Math.hypot(p.position.x - w.goal.position.x, p.position.z - w.goal.position.z) < 1.6 && Math.abs(p.position.y - w.goal.position.y) < 2) {
    win('You reached the goal with all coins!');
    return;
  }
  const desired = new THREE.Vector3(p.position.x, p.position.y + 5.2, p.position.z + 10.5);
  camera.position.lerp(desired, clamp(dt * 5, 0, 1));
  camera.lookAt(p.position.x, p.position.y + 1.2, p.position.z - 1.5);
  setHud(state.score, 'Score', `Lives: ${w.lives}\nCoins: ${w.collected}/6${allCoins ? ' ✓ go to flag' : ''}`);
}

/* ------------------------------ FPS ------------------------------- */
function buildFPS() {
  const g = newGroup();
  while (camera.children.length) camera.remove(camera.children[0]);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(54, 54), stdMat(0xffffff, { roughness: 0.9 }));
  floor.material.map = gridTexture(palette);
  floor.material.map.repeat.set(8, 8);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  g.add(floor);
  const wallMat = palette.obstacle;
  for (const [x, z, w, d] of [[0, -27, 56, 1.4], [0, 27, 56, 1.4], [-27, 0, 1.4, 56], [27, 0, 1.4, 56]]) {
    addBox(g, w, 5, d, wallMat, x, 2.5, z);
  }
  const covers = [[-9, -8, 3, 2, 3], [8, -10, 4, 3, 2], [-12, 9, 2, 2, 4], [10, 10, 3, 2, 3], [0, 0, 4, 2.2, 4], [-4, 17, 4, 2.5, 2], [16, -2, 2, 3, 5]];
  for (const [x, z, w, h, d] of covers) {
    addBox(g, w, h, d, palette.obstacle, x, h / 2, z, { emissive: palette.accent, emissiveIntensity: 0.05 });
  }
  addDecor(g, palette, 26, 42, 30);
  const gun = new THREE.Group();
  addBox(gun, 0.16, 0.16, 0.62, 0x2b3442, 0.24, -0.22, -0.46, { castShadow: false, receiveShadow: false });
  addBox(gun, 0.12, 0.2, 0.2, 0x1c232d, 0.24, -0.32, -0.3, { castShadow: false, receiveShadow: false });
  const muzzle = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffe28a }));
  muzzle.position.set(0.24, -0.2, -0.8);
  muzzle.visible = false;
  gun.add(muzzle);
  camera.add(gun);
  if (!camera.parent) scene.add(camera);
  world = {
    group: g, gun, muzzle, yaw: 0, pitch: 0, pos: new THREE.Vector3(0, 0, 8), health: 100,
    enemies: [], wave: 0, spawnQueue: 0, spawnT: 0, fireCd: 0, killCount: 0, muzzleT: 0,
    raycaster: new THREE.Raycaster(),
  };
  camera.fov = 72;
  camera.updateProjectionMatrix();
  camera.position.set(0, 1.7, 8);
  camera.rotation.order = 'YXZ';
  camera.rotation.set(0, 0, 0);
  setHud(0, 'Score', `❤ Health: 100\nWave: 0`);
}
function spawnFPSWave() {
  const w = world;
  w.wave += 1;
  w.spawnQueue = 3 + w.wave;
  w.spawnT = 0;
  sfx(260, 0.2, 'square', 0.04, 420);
}
function spawnFPSEnemy() {
  const w = world;
  const a = rand(0, TAU);
  const r = rand(17, 23);
  const color = palette.enemy;
  const mesh = new THREE.Group();
  const body = addSphere(mesh, 0.8, color, 0, 1.0, 0, { emissive: color, emissiveIntensity: 0.18 });
  const eye = addBox(mesh, 0.55, 0.16, 0.12, 0xffffff, 0, 1.15, 0.72, { emissive: 0xffffff, emissiveIntensity: 0.6, castShadow: false });
  mesh.position.set(Math.cos(a) * r, 0, Math.sin(a) * r);
  mesh.userData = { hp: 2 + Math.floor(w.wave / 2), speed: rand(2.2, 3.4) + w.wave * 0.12, bob: rand(0, 6) };
  w.group.add(mesh);
  w.enemies.push(mesh);
}
function updateFPS(dt) {
  const w = world;
  w.fireCd = Math.max(0, w.fireCd - dt);
  w.muzzleT = Math.max(0, w.muzzleT - dt);
  w.muzzle.visible = w.muzzleT > 0;
  const mv = moveInput();
  const forward = new THREE.Vector3(-Math.sin(w.yaw), 0, -Math.cos(w.yaw));
  const right = new THREE.Vector3(Math.cos(w.yaw), 0, -Math.sin(w.yaw));
  const speed = 8.5;
  const step = new THREE.Vector3()
    .addScaledVector(right, mv.x * speed * dt)
    .addScaledVector(forward, mv.y * speed * dt);
  w.pos.add(step);
  w.pos.x = clamp(w.pos.x, -24.5, 24.5);
  w.pos.z = clamp(w.pos.z, -24.5, 24.5);

  // Mouse / touch look.
  if (document.pointerLockElement === canvas) {
    w.yaw -= input.lookDX * 0.0022;
    w.pitch = clamp(w.pitch - input.lookDY * 0.0022, -1.2, 1.2);
  } else {
    w.yaw -= input.lookDX * 0.004;
    w.pitch = clamp(w.pitch - input.lookDY * 0.004, -1.2, 1.2);
  }
  input.lookDX = 0;
  input.lookDY = 0;

  camera.position.set(w.pos.x, 1.7, w.pos.z);
  camera.rotation.set(w.pitch, w.yaw, 0);

  if (w.spawnQueue <= 0 && w.enemies.length === 0) {
    if (w.wave === 0) spawnFPSWave();
    else if (w.wave >= 5) {
      win(`You cleared all ${w.wave} waves!`);
      return;
    } else spawnFPSWave();
  }
  w.spawnT -= dt;
  if (w.spawnQueue > 0 && w.spawnT <= 0) {
    spawnFPSEnemy();
    w.spawnQueue -= 1;
    w.spawnT = 0.55;
  }

  // Shooting.
  const wantShoot = input.fire || keys.has('Space') || consume('action');
  if (wantShoot && w.fireCd <= 0) {
    w.fireCd = 0.2;
    w.muzzleT = 0.06;
    sfx(520, 0.06, 'square', 0.045, 180);
    w.raycaster.setFromCamera(new THREE.Vector2(0, 0), camera);
    const hits = w.raycaster.intersectObjects(w.enemies, true);
    if (hits.length) {
      let target = hits[0].object;
      while (target.parent && !w.enemies.includes(target)) target = target.parent;
      if (w.enemies.includes(target)) {
        target.userData.hp -= 1;
        sfx(180, 0.06, 'triangle', 0.04);
        if (target.userData.hp <= 0) {
          w.group.remove(target);
          w.enemies.splice(w.enemies.indexOf(target), 1);
          state.score += 100;
          w.killCount += 1;
          sfx(760, 0.1, 'triangle', 0.05, 1100);
        }
      }
    }
  }

  for (const e of w.enemies) {
    const dir = new THREE.Vector3(w.pos.x - e.position.x, 0, w.pos.z - e.position.z);
    const dist = dir.length();
    if (dist > 0.01) dir.normalize();
    e.position.addScaledVector(dir, e.userData.speed * dt);
    e.position.y = Math.abs(Math.sin(state.time * 4 + e.userData.bob)) * 0.18;
    e.rotation.y = Math.atan2(dir.x, dir.z);
    if (dist < 1.55) {
      w.health -= 24 * dt;
      if (w.health <= 0) {
        lose(`The swarm got you on wave ${w.wave}.`);
        return;
      }
    }
  }
  setHud(state.score, 'Score', `❤ Health: ${Math.max(0, Math.ceil(w.health))}\nWave: ${Math.max(1, w.wave)}/5 · Enemies: ${w.enemies.length + w.spawnQueue}`);
}

/* ----------------------------- ARENA ------------------------------ */
function buildArena() {
  const g = newGroup();
  const arena = new THREE.Mesh(new THREE.CircleGeometry(34, 48), stdMat(0xffffff, { roughness: 0.85 }));
  arena.material.map = gridTexture(palette);
  arena.material.map.repeat.set(10, 10);
  arena.rotation.x = -Math.PI / 2;
  arena.receiveShadow = true;
  g.add(arena);
  const border = new THREE.Mesh(new THREE.TorusGeometry(34, 0.5, 8, 64), stdMat(palette.accent, { emissive: palette.accent, emissiveIntensity: 0.6 }));
  border.rotation.x = Math.PI / 2;
  border.position.y = 0.15;
  g.add(border);
  const player = addPlayerMesh(g, palette.player);
  player.position.set(0, 0, 0);
  const bots = [];
  const orbs = [];
  const bullets = [];
  const spawnBot = () => {
    const a = rand(0, TAU);
    const r = rand(12, 28);
    const bot = addPlayerMesh(g, palette.enemy);
    bot.scale.setScalar(0.95);
    bot.position.set(Math.cos(a) * r, 0, Math.sin(a) * r);
    bot.userData = { hp: 30, maxHp: 30, speed: rand(2.2, 3.6), shootT: rand(0.8, 2.2), hitT: 0 };
    bots.push(bot);
  };
  for (let i = 0; i < 5; i++) spawnBot();
  for (let i = 0; i < 26; i++) {
    const a = rand(0, TAU);
    const r = rand(4, 30);
    const orb = new THREE.Mesh(new THREE.IcosahedronGeometry(0.45, 0), stdMat(palette.accent, { emissive: palette.accent, emissiveIntensity: 0.8 }));
    orb.position.set(Math.cos(a) * r, 1.0, Math.sin(a) * r);
    orb.castShadow = true;
    g.add(orb);
    orbs.push(orb);
  }
  world = { group: g, player, bots, orbs, bullets, hp: 100, kills: 0, shootCd: 0, spawnT: 2, aimAngle: 0 };
  camera.fov = 55;
  camera.updateProjectionMatrix();
  camera.position.set(0, 27, 18);
  camera.lookAt(0, 0, 0);
  setHud(0, 'Score', '❤ Health: 100\nEliminations: 0/12');
}
function arenaShoot(from, target, owner, color, speed = 26, dmg = 10) {
  const dir = new THREE.Vector3().subVectors(target, from);
  dir.y = 0;
  if (dir.lengthSq() < 0.001) dir.set(0, 0, -1);
  dir.normalize();
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 6), stdMat(color, { emissive: color, emissiveIntensity: 0.9 }));
  mesh.position.copy(from);
  mesh.position.y = 1.1;
  world.group.add(mesh);
  world.bullets.push({ mesh, vel: dir.multiplyScalar(speed), owner, life: 1.8, dmg });
}
function updateArena(dt) {
  const w = world;
  const mv = moveInput();
  const p = w.player;
  const speed = 9.5;
  p.position.x += mv.x * speed * dt;
  p.position.z -= mv.y * speed * dt;
  const distFromCenter = Math.hypot(p.position.x, p.position.z);
  if (distFromCenter > 32) {
    p.position.x *= 32 / distFromCenter;
    p.position.z *= 32 / distFromCenter;
  }
  p.position.y = 0;
  // Pick nearest bot for aim.
  let nearest = null;
  let nearestDist = Infinity;
  for (const b of w.bots) {
    const d = b.position.distanceTo(p.position);
    if (d < nearestDist) {
      nearestDist = d;
      nearest = b;
    }
  }
  if (nearest) {
    const targetAngle = Math.atan2(nearest.position.x - p.position.x, nearest.position.z - p.position.z);
    w.aimAngle = targetAngle;
  }
  p.rotation.y = lerp(p.rotation.y, w.aimAngle, clamp(dt * 10, 0, 1));

  w.shootCd = Math.max(0, w.shootCd - dt);
  const shooting = input.fire || keys.has('Space') || consume('action');
  if (w.shootCd <= 0 && (nearest || shooting)) {
    const dir = nearest
      ? new THREE.Vector3().subVectors(nearest.position, p.position).normalize()
      : new THREE.Vector3(Math.sin(p.rotation.y), 0, Math.cos(p.rotation.y));
    const muzzle = p.position.clone().addScaledVector(dir, 0.9);
    arenaShoot(muzzle, muzzle.clone().addScaledVector(dir, 10), 'player', palette.accent, 30, 12);
    w.shootCd = 0.28;
    sfx(560, 0.05, 'square', 0.03, 240);
  }

  // Orbs.
  for (let i = w.orbs.length - 1; i >= 0; i--) {
    const o = w.orbs[i];
    o.rotation.y += dt * 2.5;
    o.position.y = 1 + Math.sin(state.time * 3 + i) * 0.18;
    if (Math.hypot(o.position.x - p.position.x, o.position.z - p.position.z) < 1.1) {
      w.group.remove(o);
      w.orbs.splice(i, 1);
      state.score += 5;
      p.scale.setScalar(Math.min(1.35, p.scale.x + 0.01));
      sfx(980, 0.06, 'triangle', 0.03, 1300);
      const a = rand(0, TAU);
      const r = rand(8, 29);
      const orb = new THREE.Mesh(new THREE.IcosahedronGeometry(0.45, 0), stdMat(palette.accent, { emissive: palette.accent, emissiveIntensity: 0.8 }));
      orb.position.set(Math.cos(a) * r, 1, Math.sin(a) * r);
      orb.castShadow = true;
      w.group.add(orb);
      w.orbs.push(orb);
    }
  }

  // Bots.
  w.spawnT -= dt;
  if (w.bots.length < 6 && w.spawnT <= 0) {
    const a = rand(0, TAU);
    const r = rand(20, 30);
    const bot = addPlayerMesh(w.group, palette.enemy);
    bot.scale.setScalar(0.95);
    bot.position.set(Math.cos(a) * r, 0, Math.sin(a) * r);
    bot.userData = { hp: 30, maxHp: 30, speed: rand(2.2, 3.6), shootT: rand(0.8, 2.2), hitT: 0 };
    w.bots.push(bot);
    w.spawnT = 2.2;
  }
  for (const b of w.bots) {
    const d = new THREE.Vector3(p.position.x - b.position.x, 0, p.position.z - b.position.z);
    const dist = d.length();
    if (dist > 0.01) d.normalize();
    b.position.addScaledVector(d, b.userData.speed * dt);
    b.rotation.y = Math.atan2(d.x, d.z);
    b.userData.shootT -= dt;
    if (b.userData.shootT <= 0 && dist < 26) {
      b.userData.shootT = rand(1.2, 2.4);
      arenaShoot(b.position.clone(), p.position.clone(), 'bot', palette.enemy, 15, 8);
    }
    if (dist < 1.25) {
      w.hp -= 18 * dt;
      if (w.hp <= 0) {
        lose('A bot took you down. Collect orbs and keep moving!');
        return;
      }
    }
  }

  // Bullets.
  for (let i = w.bullets.length - 1; i >= 0; i--) {
    const b = w.bullets[i];
    b.mesh.position.addScaledVector(b.vel, dt);
    b.life -= dt;
    let dead = b.life <= 0;
    if (!dead && b.owner === 'player') {
      for (let j = w.bots.length - 1; j >= 0; j--) {
        const bot = w.bots[j];
        if (Math.hypot(b.mesh.position.x - bot.position.x, b.mesh.position.z - bot.position.z) < 0.9) {
          bot.userData.hp -= b.dmg;
          dead = true;
          sfx(300, 0.05, 'triangle', 0.03);
          if (bot.userData.hp <= 0) {
            w.group.remove(bot);
            w.bots.splice(j, 1);
            w.kills += 1;
            state.score += 50;
            sfx(700, 0.1, 'triangle', 0.05, 1050);
            if (w.kills >= 12) {
              win('Arena Champion! You eliminated 12 bots.');
              return;
            }
          }
          break;
        }
      }
    } else if (!dead && b.owner === 'bot') {
      if (Math.hypot(b.mesh.position.x - p.position.x, b.mesh.position.z - p.position.z) < 0.85) {
        w.hp -= b.dmg;
        dead = true;
        sfx(220, 0.08, 'square', 0.04);
        if (w.hp <= 0) {
          lose('A bot took you down. Collect orbs and keep moving!');
          return;
        }
      }
    }
    if (dead) {
      w.group.remove(b.mesh);
      w.bullets.splice(i, 1);
    }
  }

  const desired = new THREE.Vector3(p.position.x, 26, p.position.z + 18);
  camera.position.lerp(desired, clamp(dt * 4.5, 0, 1));
  camera.lookAt(p.position.x, 0.8, p.position.z);
  setHud(state.score, 'Score', `❤ Health: ${Math.max(0, Math.ceil(w.hp))}\nEliminations: ${w.kills}/12`);
}

/* ------------------------------ MAZE ------------------------------ */
function buildMaze() {
  const g = newGroup();
  const cols = 11;
  const rows = 11;
  const cell = 4;
  const grid = Array.from({ length: rows }, () => Array(cols).fill(1));
  const stack = [[1, 1]];
  grid[1][1] = 0;
  const dirs = [[0, -2], [2, 0], [0, 2], [-2, 0]];
  while (stack.length) {
    const [cx, cy] = stack[stack.length - 1];
    const options = [];
    for (const [dx, dy] of dirs) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx > 0 && ny > 0 && nx < cols - 1 && ny < rows - 1 && grid[ny][nx] === 1) options.push([nx, ny, cx + dx / 2, cy + dy / 2]);
    }
    if (!options.length) {
      stack.pop();
      continue;
    }
    const [nx, ny, wx, wy] = options[Math.floor(Math.random() * options.length)];
    grid[ny][nx] = 0;
    grid[wy][wx] = 0;
    stack.push([nx, ny]);
  }
  // A couple of extra openings make it more fun.
  for (let i = 0; i < 4; i++) {
    const x = Math.floor(rand(1, cols - 1));
    const y = Math.floor(rand(1, rows - 1));
    if (x % 2 === 0 || y % 2 === 0) grid[y][x] = 0;
  }
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(cols * cell, rows * cell), stdMat(0xffffff, { roughness: 0.95 }));
  floor.material.map = groundTexture(palette);
  floor.material.map.repeat.set(10, 10);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  g.add(floor);
  const wallGeo = new THREE.BoxGeometry(cell, 4, cell);
  const wallMat = stdMat(palette.obstacle, { roughness: 0.85 });
  const wallPositions = [];
  const openCells = [];
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const wx = (x - (cols - 1) / 2) * cell;
      const wz = (y - (rows - 1) / 2) * cell;
      if (grid[y][x] === 1) wallPositions.push([wx, wz]);
      else openCells.push([wx, wz, x, y]);
    }
  }
  const walls = new THREE.InstancedMesh(wallGeo, wallMat, wallPositions.length);
  walls.castShadow = true;
  walls.receiveShadow = true;
  const dummy = new THREE.Object3D();
  wallPositions.forEach(([x, z], i) => {
    dummy.position.set(x, 2, z);
    dummy.updateMatrix();
    walls.setMatrixAt(i, dummy.matrix);
  });
  walls.instanceMatrix.needsUpdate = true;
  g.add(walls);
  // Neon wall trim strips on top of a few walls for atmosphere.
  for (let i = 0; i < wallPositions.length; i += 7) {
    const [x, z] = wallPositions[i];
    const trim = addBox(g, cell * 0.9, 0.1, 0.14, palette.accent, x, 4.06, z, { emissive: palette.accent, emissiveIntensity: 0.9, castShadow: false });
    trim.receiveShadow = false;
  }
  const startCell = [1, 1];
  const endCell = [cols - 2, rows - 2];
  const toWorld = (cx, cy) => [(cx - (cols - 1) / 2) * cell, (cy - (rows - 1) / 2) * cell];
  const [sx, sz] = toWorld(...startCell);
  const [ex, ez] = toWorld(...endCell);
  const player = addPlayerMesh(g, palette.player);
  player.position.set(sx, 0, sz);
  const torch = new THREE.PointLight(palette.accent, 22, 16, 2);
  torch.position.set(0, 2.2, 0);
  player.add(torch);
  const exit = new THREE.Group();
  const portal = new THREE.Mesh(new THREE.TorusGeometry(1.25, 0.18, 10, 28), stdMat(palette.accent, { emissive: palette.accent, emissiveIntensity: 0.9 }));
  portal.position.y = 1.7;
  const core = new THREE.Mesh(new THREE.CircleGeometry(1.05, 24), new THREE.MeshBasicMaterial({ color: palette.accent, transparent: true, opacity: 0.28, side: THREE.DoubleSide }));
  core.position.y = 1.7;
  exit.add(portal, core);
  exit.position.set(ex, 0, ez);
  g.add(exit);
  const crystals = [];
  const spots = openCells.filter(([, , x, y]) => !(x <= 2 && y <= 2) && !(x >= cols - 3 && y >= rows - 3));
  for (let i = 0; i < 8 && spots.length; i++) {
    const idx = Math.floor(rand(0, spots.length));
    const [x, z] = spots.splice(idx, 1)[0];
    const c = new THREE.Mesh(new THREE.OctahedronGeometry(0.45, 0), stdMat(palette.accent, { emissive: palette.accent, emissiveIntensity: 0.8, metalness: 0.4 }));
    c.position.set(x, 1.2, z);
    c.castShadow = true;
    g.add(c);
    crystals.push(c);
  }
  addDecor(g, palette, 24, 44, 32);
  world = { group: g, player, grid, cols, rows, cell, crystals, exit, portal, total: crystals.length, collected: 0, timeLeft: 80, gridW: cols * cell, gridH: rows * cell };
  camera.fov = 58;
  camera.updateProjectionMatrix();
  camera.position.set(sx, 19, sz + 14);
  camera.lookAt(sx, 1, sz);
  setHud(0, 'Score', `⏱ 80s\nCrystals: 0/${crystals.length}`);
}
function mazeBlocked(w, x, z) {
  const cx = Math.floor((x + w.gridW / 2) / w.cell);
  const cy = Math.floor((z + w.gridH / 2) / w.cell);
  if (cx < 0 || cy < 0 || cx >= w.cols || cy >= w.rows) return true;
  return w.grid[cy][cx] === 1;
}
function updateMaze(dt) {
  const w = world;
  const p = w.player;
  const mv = moveInput();
  const speed = 7.2;
  const nx = p.position.x + mv.x * speed * dt;
  const nz = p.position.z - mv.y * speed * dt;
  const r = 0.55;
  const tryMove = (x, z) => {
    for (const [ox, oz] of [[r, 0], [-r, 0], [0, r], [0, -r], [r * 0.7, r * 0.7], [-r * 0.7, r * 0.7], [r * 0.7, -r * 0.7], [-r * 0.7, -r * 0.7]]) {
      if (mazeBlocked(w, x + ox, z + oz)) return false;
    }
    return true;
  };
  if (tryMove(nx, p.position.z)) p.position.x = nx;
  if (tryMove(p.position.x, nz)) p.position.z = nz;
  if (Math.abs(mv.x) + Math.abs(mv.y) > 0.1) p.rotation.y = Math.atan2(mv.x, -mv.y);
  w.timeLeft -= dt;
  if (w.timeLeft <= 0) {
    lose('Time ran out in the maze!');
    return;
  }
  for (let i = w.crystals.length - 1; i >= 0; i--) {
    const c = w.crystals[i];
    c.rotation.y += dt * 2.4;
    c.position.y = 1.2 + Math.sin(state.time * 3 + i) * 0.18;
    if (Math.hypot(c.position.x - p.position.x, c.position.z - p.position.z) < 1.15) {
      w.group.remove(c);
      w.crystals.splice(i, 1);
      w.collected += 1;
      state.score += 25;
      sfx(900, 0.07, 'triangle', 0.04, 1250);
    }
  }
  w.portal.rotation.z += dt * 1.6;
  const open = w.collected >= w.total;
  w.exit.visible = true;
  w.portal.material.emissiveIntensity = open ? 1.4 : 0.35;
  if (open && Math.hypot(p.position.x - w.exit.position.x, p.position.z - w.exit.position.z) < 1.5) {
    state.score += Math.floor(w.timeLeft) * 5;
    win('You escaped the maze with all crystals!');
    return;
  }
  const desired = new THREE.Vector3(p.position.x, 20, p.position.z + 15);
  camera.position.lerp(desired, clamp(dt * 5, 0, 1));
  camera.lookAt(p.position.x, 1, p.position.z);
  setHud(state.score, 'Score', `⏱ ${Math.max(0, Math.ceil(w.timeLeft))}s\nCrystals: ${w.collected}/${w.total}${open ? ' ✓ exit open' : ''}`);
}

/* -------------------------- TOWER DEFENSE ------------------------- */
function buildTowerDefense() {
  const g = newGroup();
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(56, 56), stdMat(0xffffff, { roughness: 0.95 }));
  ground.material.map = groundTexture(palette);
  ground.material.map.repeat.set(12, 12);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  g.add(ground);
  const waypoints = [
    new THREE.Vector3(-24, 0, -14),
    new THREE.Vector3(-10, 0, -14),
    new THREE.Vector3(-10, 0, -4),
    new THREE.Vector3(4, 0, -4),
    new THREE.Vector3(4, 0, 10),
    new THREE.Vector3(16, 0, 10),
    new THREE.Vector3(16, 0, 18),
    new THREE.Vector3(23, 0, 18),
  ];
  for (let i = 0; i < waypoints.length - 1; i++) {
    const a = waypoints[i];
    const b = waypoints[i + 1];
    const mid = a.clone().add(b).multiplyScalar(0.5);
    const len = a.distanceTo(b);
    const horiz = Math.abs(b.x - a.x) > Math.abs(b.z - a.z);
    const seg = addBox(g, horiz ? len + 2.4 : 2.4, 0.16, horiz ? 2.4 : len + 2.4, palette.ground2, mid.x, 0.08, mid.z, { receiveShadow: true, castShadow: false });
    seg.material.emissive = new THREE.Color(palette.accent);
    seg.material.emissiveIntensity = 0.06;
  }
  const base = new THREE.Group();
  addBox(base, 4, 3, 4, palette.accent, 0, 1.5, 0, { emissive: palette.accent, emissiveIntensity: 0.25 });
  addBox(base, 3, 0.5, 3, palette.obstacle, 0, 3.2, 0);
  base.position.set(23, 0, 18);
  g.add(base);
  const padPositions = [[-17, -7], [-4, -10], [-2, 3], [9, 2], [10, 15], [0, 14], [-16, 5], [18, 4]];
  const pads = [];
  for (const [x, z] of padPositions) {
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(1.45, 1.65, 0.3, 16), stdMat(palette.obstacle, { emissive: palette.accent, emissiveIntensity: 0.12 }));
    pad.position.set(x, 0.16, z);
    pad.receiveShadow = true;
    pad.castShadow = true;
    pad.userData = { x, z, built: false, tower: null };
    g.add(pad);
    pads.push(pad);
  }
  addDecor(g, palette, 30, 40, 27);
  world = {
    group: g, waypoints, pads, enemies: [], towers: [], bullets: [], particles: [],
    gold: 170, lives: 20, wave: 0, maxWaves: 6, waveT: 2.2, spawnQueue: 0, spawnT: 0,
    active: false, raycaster: new THREE.Raycaster(), pointer: new THREE.Vector2(), padMeshes: pads,
  };
  camera.fov = 50;
  camera.updateProjectionMatrix();
  camera.position.set(0, 30, 25);
  camera.lookAt(0, 0, 1);
  setHud(0, 'Gold', `💰 170 gold\n❤ Lives: 20 · Wave: 0/6\nClick a pad or press 1–8 to build (50g)`);
}
function buildTower(pad) {
  const w = world;
  if (pad.userData.built) return;
  if (w.gold < 50) {
    sfx(180, 0.12, 'square', 0.04);
    return;
  }
  w.gold -= 50;
  pad.userData.built = true;
  const tower = new THREE.Group();
  addBox(tower, 1.2, 1.1, 1.2, palette.obstacle, 0, 0.75, 0);
  const turret = addBox(tower, 1.5, 0.65, 1.5, palette.accent, 0, 1.65, 0, { emissive: palette.accent, emissiveIntensity: 0.2 });
  const barrel = addBox(tower, 0.3, 0.3, 1.4, 0x222a35, 0, 1.7, 0.9);
  tower.add(barrel);
  tower.position.set(pad.position.x, 0.3, pad.position.z);
  tower.userData = { cooldown: 0, range: 10.5, damage: 16, turret, barrel, pad };
  w.group.add(tower);
  w.towers.push(tower);
  pad.userData.tower = tower;
  pad.material.emissiveIntensity = 0.55;
  sfx(600, 0.09, 'triangle', 0.04, 880);
  state.score += 10;
}
function spawnTDEnemy() {
  const w = world;
  const hp = 26 + w.wave * 20;
  const mesh = new THREE.Group();
  addSphere(mesh, 0.62, palette.enemy, 0, 0.9, 0, { emissive: palette.enemy, emissiveIntensity: 0.2 });
  addBox(mesh, 0.4, 0.14, 0.14, 0xffffff, 0, 1.05, 0.52, { emissive: 0xffffff, emissiveIntensity: 0.5, castShadow: false });
  const barBg = addBox(mesh, 1.2, 0.1, 0.1, 0x1a2029, 0, 1.9, 0, { castShadow: false, receiveShadow: false });
  const bar = addBox(mesh, 1.15, 0.12, 0.12, palette.accent, 0, 1.9, 0.01, { emissive: palette.accent, emissiveIntensity: 0.5, castShadow: false, receiveShadow: false });
  mesh.position.copy(w.waypoints[0]);
  mesh.userData = { hp, maxHp: hp, speed: 2.2 + w.wave * 0.18, wp: 1, bar, barBg, hitT: 0 };
  w.group.add(mesh);
  w.enemies.push(mesh);
}
function updateTowerDefense(dt) {
  const w = world;
  // Build via number keys or action button.
  for (let i = 0; i < w.pads.length; i++) {
    if (keys.has(`Digit${i + 1}`) && !w.pads[i].userData.built) buildTower(w.pads[i]);
  }
  if (consume('action')) {
    const next = w.pads.find((p) => !p.userData.built);
    if (next) buildTower(next);
  }
  // Wave flow.
  if (w.wave < w.maxWaves) {
    if (!w.active && w.enemies.length === 0) {
      w.waveT -= dt;
      if (w.waveT <= 0) {
        w.wave += 1;
        w.active = true;
        w.spawnQueue = 4 + w.wave * 2;
        w.spawnT = 0;
        sfx(320, 0.18, 'square', 0.04, 460);
      }
    }
    if (w.active && w.spawnQueue > 0) {
      w.spawnT -= dt;
      if (w.spawnT <= 0) {
        spawnTDEnemy();
        w.spawnQueue -= 1;
        w.spawnT = 0.62;
      }
    }
    if (w.active && w.spawnQueue === 0 && w.enemies.length === 0) {
      w.active = false;
      state.score += 50 + w.wave * 15;
      w.gold += 40;
      w.waveT = 2.4;
      if (w.wave >= w.maxWaves) {
        win(`You defended the base through all ${w.maxWaves} waves!`);
        return;
      }
    }
  }
  // Enemies follow path.
  for (let i = w.enemies.length - 1; i >= 0; i--) {
    const e = w.enemies[i];
    const target = w.waypoints[e.userData.wp];
    if (!target) {
      w.group.remove(e);
      w.enemies.splice(i, 1);
      w.lives -= 1;
      sfx(150, 0.18, 'sawtooth', 0.05, 70);
      if (w.lives <= 0) {
        lose('The enemies reached your base!');
        return;
      }
      continue;
    }
    const dir = new THREE.Vector3().subVectors(target, e.position);
    dir.y = 0;
    const dist = dir.length();
    if (dist < 0.25) {
      e.userData.wp += 1;
    } else {
      dir.normalize();
      e.position.addScaledVector(dir, e.userData.speed * dt);
      e.rotation.y = Math.atan2(dir.x, dir.z);
    }
    e.userData.hitT = Math.max(0, e.userData.hitT - dt);
    e.position.y = Math.abs(Math.sin(state.time * 5 + i)) * 0.14;
    const ratio = clamp(e.userData.hp / e.userData.maxHp, 0, 1);
    e.userData.bar.scale.x = Math.max(0.05, ratio);
    e.userData.bar.position.x = -(1 - ratio) * 0.55;
    e.userData.bar.material.color.set(ratio > 0.5 ? palette.accent : 0xffb347);
    e.userData.bar.material.emissive.set(ratio > 0.5 ? palette.accent : 0xffb347);
  }
  // Towers acquire targets and shoot.
  for (const t of w.towers) {
    t.userData.cooldown -= dt;
    let target = null;
    let best = Infinity;
    for (const e of w.enemies) {
      const d = e.position.distanceTo(t.position);
      if (d < t.userData.range && d < best) {
        best = d;
        target = e;
      }
    }
    if (target) {
      const ang = Math.atan2(target.position.x - t.position.x, target.position.z - t.position.z);
      t.rotation.y = lerp(t.rotation.y, ang, clamp(dt * 8, 0, 1));
      if (t.userData.cooldown <= 0) {
        t.userData.cooldown = 0.55;
        const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 6), stdMat(palette.accent, { emissive: palette.accent, emissiveIntensity: 1 }));
        mesh.position.copy(t.position).add(new THREE.Vector3(0, 1.8, 0));
        w.group.add(mesh);
        w.bullets.push({ mesh, target, speed: 24, dmg: t.userData.damage, life: 2.2 });
        sfx(680, 0.04, 'square', 0.025, 420);
      }
    }
  }
  for (let i = w.bullets.length - 1; i >= 0; i--) {
    const b = w.bullets[i];
    b.life -= dt;
    const t = b.target;
    if (!t || !w.enemies.includes(t) || b.life <= 0) {
      w.group.remove(b.mesh);
      w.bullets.splice(i, 1);
      continue;
    }
    const targetPos = t.position.clone();
    targetPos.y = 1.0;
    const dir = targetPos.sub(b.mesh.position);
    const dist = dir.length();
    if (dist < 0.55) {
      t.userData.hp -= b.dmg;
      t.userData.hitT = 0.1;
      sfx(240, 0.04, 'triangle', 0.025);
      if (t.userData.hp <= 0) {
        w.group.remove(t);
        const idx = w.enemies.indexOf(t);
        if (idx >= 0) w.enemies.splice(idx, 1);
        w.gold += 12;
        state.score += 30;
        sfx(540, 0.07, 'triangle', 0.035, 800);
      }
      w.group.remove(b.mesh);
      w.bullets.splice(i, 1);
      continue;
    }
    dir.normalize();
    b.mesh.position.addScaledVector(dir, b.speed * dt);
  }
  const waveLabel = w.wave === 0 ? 'Get ready…' : `Wave ${w.wave}/${w.maxWaves}${w.active ? ' · active' : w.wave < w.maxWaves ? ` · next in ${Math.max(0, w.waveT).toFixed(1)}s` : ''}`;
  setHud(w.gold, 'Gold', `💰 ${w.gold} gold · +50g per wave\n❤ Lives: ${w.lives}\n${waveLabel}\nTowers: ${w.towers.length}/${w.pads.length}`);
}
// Tower-defense pointer build handler.
function handleTDBuildAtPointer(ev) {
  if (!world || state.genre !== 'tower-defense' || !state.running) return;
  const rect = canvas.getBoundingClientRect();
  world.pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
  world.pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
  world.raycaster.setFromCamera(world.pointer, camera);
  const hits = world.raycaster.intersectObjects(world.padMeshes, false);
  if (hits.length) buildTower(hits[0].object);
}

/* ---------------------------- SANDBOX ----------------------------- */
function buildSandbox() {
  const g = newGroup();
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(90, 90), stdMat(0xffffff, { roughness: 0.95 }));
  ground.material.map = groundTexture(palette);
  ground.material.map.repeat.set(18, 18);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  g.add(ground);
  addDecor(g, palette, 54, 44, 9);
  const player = addPlayerMesh(g, palette.player);
  player.position.set(0, 0, 0);
  const blocks = [];
  const blockColors = [palette.accent, palette.obstacle, palette.enemy, palette.player, 0x58a6ff];
  const stars = [];
  const spawnStar = () => {
    const a = rand(0, TAU);
    const r = rand(6, 32);
    const star = new THREE.Mesh(new THREE.IcosahedronGeometry(0.5, 0), stdMat(0xffe066, { emissive: 0xffe066, emissiveIntensity: 0.9 }));
    star.position.set(Math.cos(a) * r, 1.4, Math.sin(a) * r);
    star.castShadow = true;
    g.add(star);
    stars.push(star);
  };
  for (let i = 0; i < 10; i++) spawnStar();
  world = {
    group: g, player, blocks, blockColors, stars, blockType: 0,
    vy: 0, grounded: true, yaw: 0.6, raycaster: new THREE.Raycaster(), pointer: new THREE.Vector2(), placed: 0,
  };
  camera.fov = 58;
  camera.updateProjectionMatrix();
  camera.position.set(0, 8, 12);
  camera.lookAt(0, 1, 0);
  setHud(0, 'Score', '★ Stars: 0\nBlocks placed: 0\n1–5 select block · click/E place');
}
function updateSandbox(dt) {
  const w = world;
  const p = w.player;
  const mv = moveInput();
  const speed = 7.6;
  p.position.x = clamp(p.position.x + mv.x * speed * dt, -42, 42);
  p.position.z = clamp(p.position.z - mv.y * speed * dt, -42, 42);
  if (consume('jump') && w.grounded) {
    w.vy = 9.6;
    w.grounded = false;
    sfx(440, 0.1, 'sine', 0.04, 720);
  }
  w.vy -= 24 * dt;
  p.position.y += w.vy * dt;
  if (p.position.y <= 0) {
    p.position.y = 0;
    w.vy = 0;
    w.grounded = true;
  }
  if (Math.abs(mv.x) + Math.abs(mv.y) > 0.1) p.rotation.y = Math.atan2(mv.x, -mv.y);
  for (let i = 1; i <= 5; i++) {
    if (keys.has(`Digit${i}`)) w.blockType = i - 1;
  }
  if (consume('action')) {
    const fx = p.position.x + Math.sin(p.rotation.y) * 2.2;
    const fz = p.position.z + Math.cos(p.rotation.y) * 2.2;
    placeBlock(Math.round(fx / 2) * 2, Math.round(fz / 2) * 2);
  }
  for (let i = w.stars.length - 1; i >= 0; i--) {
    const s = w.stars[i];
    s.rotation.y += dt * 2.4;
    s.position.y = 1.4 + Math.sin(state.time * 3 + i) * 0.22;
    if (Math.hypot(s.position.x - p.position.x, s.position.z - p.position.z) < 1.25) {
      w.group.remove(s);
      w.stars.splice(i, 1);
      state.score += 15;
      sfx(940, 0.07, 'triangle', 0.04, 1300);
      spawnStar();
    }
  }
  const desired = new THREE.Vector3(p.position.x, p.position.y + 7.2, p.position.z + 10.5);
  camera.position.lerp(desired, clamp(dt * 4.5, 0, 1));
  camera.lookAt(p.position.x, p.position.y + 1.2, p.position.z);
  setHud(state.score, 'Score', `★ Stars: ${w.stars.length}\nBlocks placed: ${w.placed}\nBlock color: ${w.blockType + 1} (keys 1–5)`);
}
function placeBlock(x, z) {
  const w = world;
  const color = w.blockColors[w.blockType % w.blockColors.length];
  const existing = w.blocks.find((b) => Math.abs(b.position.x - x) < 0.1 && Math.abs(b.position.z - z) < 0.1);
  if (existing) {
    existing.position.y += 2;
    existing.userData.level += 1;
    if (existing.userData.level > 5) existing.position.y = 1;
  } else {
    const block = addBox(w.group, 2, 2, 2, color, x, 1, z, { emissive: color, emissiveIntensity: 0.08 });
    block.userData = { level: 1 };
    w.blocks.push(block);
  }
  w.placed += 1;
  state.score += 5;
  sfx(360, 0.06, 'square', 0.025, 520);
}
function handleSandboxPlaceAtPointer(ev) {
  if (!world || state.genre !== 'sandbox' || !state.running) return;
  const rect = canvas.getBoundingClientRect();
  world.pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
  world.pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
  world.raycaster.setFromCamera(world.pointer, camera);
  const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const point = new THREE.Vector3();
  if (world.raycaster.ray.intersectPlane(groundPlane, point)) {
    placeBlock(Math.round(point.x / 2) * 2, Math.round(point.z / 2) * 2);
  }
}

/* ------------------------------------------------------------------ */
/* Shared helpers for Battle Royale & Survival                         */
/* ------------------------------------------------------------------ */
function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function buildTerrainMesh(size, seg, heightFn, colorFn) {
  const geo = new THREE.PlaneGeometry(size, size, seg, seg);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const tmp = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const y = heightFn(x, z);
    pos.setY(i, y);
    colorFn(x, y, z, tmp);
    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.94, metalness: 0.02, flatShading: true });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  return mesh;
}

function spawnBurst(w, x, y, z, color, count = 10, speed = 4, size = 0.1) {
  if (!w || !w.particles) return;
  for (let i = 0; i < count; i++) {
    const geo = new THREE.BoxGeometry(size, size, size);
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.95 });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    w.group.add(mesh);
    const a = Math.random() * TAU;
    const up = 0.5 + Math.random() * 1.2;
    w.particles.push({
      mesh,
      vx: Math.cos(a) * speed * (0.4 + Math.random() * 0.6),
      vy: speed * up,
      vz: Math.sin(a) * speed * (0.4 + Math.random() * 0.6),
      life: 0.35 + Math.random() * 0.45,
      maxLife: 0.8,
    });
  }
}

function updateBursts(w, dt) {
  if (!w || !w.particles) return;
  for (let i = w.particles.length - 1; i >= 0; i--) {
    const p = w.particles[i];
    p.life -= dt;
    if (p.life <= 0) {
      w.group.remove(p.mesh);
      p.mesh.geometry.dispose();
      p.mesh.material.dispose();
      w.particles.splice(i, 1);
      continue;
    }
    p.vy -= 12 * dt;
    p.mesh.position.x += p.vx * dt;
    p.mesh.position.y += p.vy * dt;
    p.mesh.position.z += p.vz * dt;
    p.mesh.material.opacity = Math.max(0, p.life / 0.7);
    p.mesh.rotation.x += dt * 7;
    p.mesh.rotation.y += dt * 5;
  }
}

function addTracer(w, from, to, color = 0xffe28a) {
  if (!w || !w.tracers) return;
  const geo = new THREE.BufferGeometry().setFromPoints([from.clone(), to.clone()]);
  const mat = new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.95 });
  const line = new THREE.Line(geo, mat);
  w.group.add(line);
  w.tracers.push({ line, ttl: 0.09, max: 0.09 });
}

function updateTracers(w, dt) {
  if (!w || !w.tracers) return;
  for (let i = w.tracers.length - 1; i >= 0; i--) {
    const t = w.tracers[i];
    t.ttl -= dt;
    if (t.ttl <= 0) {
      w.group.remove(t.line);
      t.line.geometry.dispose();
      t.line.material.dispose();
      w.tracers.splice(i, 1);
    } else {
      t.line.material.opacity = Math.max(0, t.ttl / t.max);
    }
  }
}

function makeGroundPrompt(text) {
  const el = $('overlayText');
  return { el, text };
}

/* ------------------------------------------------------------------ */
/* BATTLE ROYALE                                                       */
/* ------------------------------------------------------------------ */
function brHeight(x, z) {
  return Math.sin(x * 0.05) * 2.2 + Math.cos(z * 0.055) * 1.8 + Math.sin((x + z) * 0.028) * 1.4 + Math.sin(x * 0.13 + z * 0.07) * 0.5;
}

function buildBattleRoyale() {
  const g = newGroup();
  const rng = mulberry32(hashStr(GAME.theme + ':' + GAME.slug) || 1337);
  camera.fov = 68;
  camera.updateProjectionMatrix();
  camera.rotation.order = 'YXZ';
  if (!camera.parent) scene.add(camera);

  // Varied low-poly terrain with vertex colours.
  const ground = buildTerrainMesh(230, 84, brHeight, (x, y, z, c) => {
    const h = clamp((y + 5) / 10, 0, 1);
    if (h < 0.3) c.setHex(0x7fa863);
    else if (h < 0.52) c.setHex(0x4f8a4a);
    else if (h < 0.72) c.setHex(0x6b7a4f);
    else c.setHex(0x8a857c);
    c.offsetHSL(0, 0, (rng() - 0.5) * 0.07);
  });
  g.add(ground);

  // Clouds drifting overhead.
  const clouds = [];
  for (let i = 0; i < 11; i++) {
    const c = RA.build(i % 3 === 0 ? 'rt_cloud_cluster' : 'rt_cloud_puff');
    c.position.set((rng() - 0.5) * 230, 44 + rng() * 18, (rng() - 0.5) * 230);
    c.scale.setScalar(1.6 + rng() * 2.4);
    c.traverse((o) => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; } });
    g.add(c);
    clouds.push(c);
  }

  // Instanced grass for a lush ground cover.
  const grassGeo = new THREE.ConeGeometry(0.16, 0.8, 4);
  grassGeo.translate(0, 0.4, 0);
  const grass = new THREE.InstancedMesh(grassGeo, new THREE.MeshStandardMaterial({ color: 0x63b35a, roughness: 0.9, flatShading: true }), 720);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < 720; i++) {
    const x = (rng() - 0.5) * 180;
    const z = (rng() - 0.5) * 180;
    dummy.position.set(x, brHeight(x, z), z);
    dummy.rotation.set(0, rng() * TAU, 0);
    dummy.scale.setScalar(0.65 + rng() * 1.15);
    dummy.updateMatrix();
    grass.setMatrixAt(i, dummy.matrix);
  }
  grass.instanceMatrix.needsUpdate = true;
  g.add(grass);

  const colliders = [];
  const scatter = (assets, count, minR, maxR, sMin, sMax, collide) => {
    for (let i = 0; i < count; i++) {
      const a = rng() * TAU;
      const r = minR + rng() * (maxR - minR);
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      if (Math.hypot(x, z) < 7) continue;
      const mesh = RA.build(assets[Math.floor(rng() * assets.length)]);
      const s = sMin + rng() * (sMax - sMin);
      mesh.scale.setScalar(s);
      mesh.position.set(x, brHeight(x, z), z);
      mesh.rotation.y = rng() * TAU;
      g.add(mesh);
      if (collide) colliders.push({ x, z, r: collide * s });
    }
  };
  scatter(['rt_pine_tree', 'rt_oak_tree', 'rt_birch_tree', 'rt_autumn_tree', 'rt_snowy_pine'], 52, 10, 98, 0.9, 1.5, 0.75);
  scatter(['rt_rock_medium', 'rt_rock_large', 'rt_rock_small', 'rt_boulder_mossy'], 30, 8, 100, 0.9, 1.8, 0.9);
  scatter(['rt_bush', 'rt_berry_bush', 'rt_fern', 'rt_mushroom_cluster'], 34, 6, 95, 0.9, 1.6, 0);

  // Buildings and landmarks.
  const buildings = [
    [-30, -26, 'rt_house_small', 5.2], [30, -20, 'rt_cabin', 4.8], [-16, 36, 'rt_house_two_story', 5.8],
    [38, 32, 'rt_tower_round', 3.4], [-46, 14, 'rt_warehouse', 5.6], [10, -48, 'rt_watchtower', 2.6],
    [58, -6, 'rt_bunker', 3.6], [-8, -62, 'rt_house_small', 5.0],
  ];
  for (const [x, z, asset, radius] of buildings) {
    const b = RA.build(asset);
    b.position.set(x, brHeight(x, z), z);
    b.rotation.y = rng() * TAU;
    g.add(b);
    colliders.push({ x, z, r: radius });
  }
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * TAU + 0.4;
    const x = Math.cos(a) * 62;
    const z = Math.sin(a) * 62;
    const wall = RA.build(i % 2 ? 'rt_fence_segment' : 'rt_wall_stone');
    wall.position.set(x, brHeight(x, z), z);
    wall.rotation.y = -a + Math.PI / 2;
    g.add(wall);
  }
  for (const [x, z] of [[-18, 2], [22, 10], [-6, -30], [42, -40]]) {
    const lamp = RA.build('rt_streetlight');
    lamp.position.set(x, brHeight(x, z), z);
    g.add(lamp);
  }
  for (const [x, z] of [[-22, -12], [16, 22]]) {
    const fire = RA.build('rt_campfire');
    fire.position.set(x, brHeight(x, z), z);
    fire.scale.setScalar(1.1);
    g.add(fire);
  }

  // Loot crates scattered across the island.
  const loot = [];
  const lootKinds = ['ammo', 'health', 'armor', 'ammo', 'weapon'];
  for (let i = 0; i < 26; i++) {
    const a = rng() * TAU;
    const r = 9 + rng() * 88;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    const mesh = RA.build('rt_crate_loot');
    mesh.position.set(x, brHeight(x, z), z);
    mesh.rotation.y = rng() * TAU;
    mesh.scale.setScalar(1.05);
    g.add(mesh);
    loot.push({ mesh, opened: false, kind: lootKinds[Math.floor(rng() * lootKinds.length)] });
  }

  // Player character + held weapon + first-person style viewmodel.
  const player = new THREE.Group();
  const hero = RA.build('rt_player_soldier');
  hero.rotation.y = Math.PI;
  player.add(hero);
  const heldGun = RA.build('rt_assault_rifle');
  heldGun.position.set(0.5, 1.02, 0.3);
  heldGun.rotation.set(0.08, Math.PI / 2, 0.05);
  heldGun.scale.setScalar(0.72);
  player.add(heldGun);
  player.position.set(0, brHeight(0, 0), 0);
  g.add(player);

  const vm = new THREE.Group();
  const vmGun = RA.build('rt_assault_rifle');
  vmGun.scale.setScalar(0.5);
  vmGun.position.set(0.26, -0.22, -0.62);
  vmGun.traverse((o) => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; } });
  vm.add(vmGun);
  const muzzle = new THREE.Mesh(new THREE.SphereGeometry(0.075, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffe28a }));
  muzzle.position.set(0.26, -0.19, -1.2);
  muzzle.visible = false;
  vm.add(muzzle);
  camera.add(vm);

  // Bots.
  const botAssets = ['rt_bot_soldier', 'rt_bot_scout', 'rt_bot_soldier'];
  const bots = [];
  for (let i = 0; i < 15; i++) {
    const a = (i / 15) * TAU + rng() * 0.4;
    const r = 16 + rng() * 72;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    const mesh = RA.build(botAssets[i % botAssets.length]);
    mesh.position.set(x, brHeight(x, z), z);
    mesh.rotation.y = rng() * TAU;
    g.add(mesh);
    bots.push({
      mesh,
      name: i % 3 === 0 ? 'Scout' : 'Soldier',
      hp: 100,
      speed: 2.1 + rng() * 1.5,
      shootCd: 1.2 + rng() * 2.2,
      wanderT: rng() * 3,
      dir: rng() * TAU,
      phase: rng() * 6,
    });
  }

  // Storm wall.
  const stormWall = new THREE.Mesh(
    new THREE.CylinderGeometry(1, 1, 96, 64, 1, true),
    new THREE.MeshBasicMaterial({ color: 0x9d4edd, transparent: true, opacity: 0.17, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending })
  );
  stormWall.position.y = 32;
  stormWall.renderOrder = 3;
  g.add(stormWall);
  const stormTop = new THREE.Mesh(
    new THREE.CylinderGeometry(1.008, 1.008, 1.4, 64, 1, true),
    new THREE.MeshBasicMaterial({ color: 0xe9d5ff, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending })
  );
  stormTop.position.y = 56;
  g.add(stormTop);

  world = {
    group: g,
    rng,
    clouds,
    colliders,
    loot,
    bots,
    particles: [],
    tracers: [],
    player,
    heldGun,
    vm,
    muzzle,
    pos: new THREE.Vector3(0, brHeight(0, 0), 0),
    yaw: 0,
    pitch: 0.08,
    vy: 0,
    onGround: true,
    health: 100,
    armor: 50,
    ammo: 30,
    reserve: 120,
    damage: 34,
    fireCd: 0,
    reload: 0,
    muzzleT: 0,
    recoil: 0,
    killCount: 0,
    toast: '',
    toastT: 0,
    hudT: 0,
    stormTick: 0,
    storm: { radius: 95, minRadius: 13, center: { x: 0, z: 0 }, shrinkStart: 20, shrinkRate: 0.95 },
    stormWall,
    stormTop,
  };
  camera.position.set(0, brHeight(0, 0) + 4, 7);
  camera.lookAt(0, brHeight(0, 0) + 1.4, 0);
  updateBRHud();
  drawBRMinimap();
}

function brToast(w, text) {
  w.toast = text;
  w.toastT = 2.2;
}

function applyBRDamage(w, dmg) {
  if (w.armor > 0) {
    const absorbed = Math.min(w.armor, dmg * 0.55);
    w.armor -= absorbed;
    dmg -= absorbed;
  }
  w.health -= dmg;
}

function startBRReload(w) {
  if (w.reload > 0 || w.reserve <= 0 || w.ammo >= 30) return;
  w.reload = 1.05;
  brToast(w, 'Reloading…');
  sfx(300, 0.08, 'sine', 0.03, 220);
}

function openBRLoot(w, crate) {
  crate.opened = true;
  const p = crate.mesh.position;
  spawnBurst(w, p.x, p.y + 0.6, p.z, 0xffd166, 14, 5);
  sfx(760, 0.12, 'triangle', 0.05, 1120);
  state.score += 25;
  if (crate.kind === 'ammo') { w.reserve += 45; brToast(w, '+45 ammo'); }
  else if (crate.kind === 'health') { w.health = Math.min(100, w.health + 35); brToast(w, '+35 health'); }
  else if (crate.kind === 'armor') { w.armor = Math.min(100, w.armor + 35); brToast(w, '+35 armor'); }
  else { w.damage = Math.min(60, w.damage + 6); w.reserve += 30; brToast(w, 'Weapon upgraded! +30 ammo'); }
  w.group.remove(crate.mesh);
  w.loot = w.loot.filter((l) => l !== crate);
}

function killBRBot(w, bot) {
  const p = bot.mesh.position;
  spawnBurst(w, p.x, p.y + 1.0, p.z, 0xff5d5d, 16, 5.5);
  spawnBurst(w, p.x, p.y + 1.0, p.z, 0xffd166, 8, 3.5);
  w.group.remove(bot.mesh);
  const idx = w.bots.indexOf(bot);
  if (idx >= 0) w.bots.splice(idx, 1);
  w.killCount += 1;
  state.score += 150;
  brToast(w, `Eliminated ${bot.name}! (${w.bots.length} left)`);
  sfx(780, 0.14, 'triangle', 0.055, 1180);
}

function updateBRHud() {
  const w = world;
  if (!w || state.genre !== 'battle-royale') return;
  const stats = $('gameStats');
  if (stats) {
    const hp = Math.max(0, Math.ceil(w.health));
    const armor = Math.max(0, Math.ceil(w.armor));
    const storm = w.storm;
    const d = Math.hypot(w.pos.x - storm.center.x, w.pos.z - storm.center.z);
    const inStorm = d > storm.radius;
    stats.innerHTML =
      `<div class="stat-row"><span class="stat-label">Health</span><div class="stat-bar"><div class="stat-fill hp" style="width:${hp}%"></div></div><span class="stat-val">${hp}</span></div>` +
      `<div class="stat-row"><span class="stat-label">Armor</span><div class="stat-bar"><div class="stat-fill armor" style="width:${armor}%"></div></div><span class="stat-val">${armor}</span></div>` +
      `<div class="stat-chips"><span class="stat-chip">🔫 ${w.ammo}/${w.reserve}</span><span class="stat-chip">💀 ${w.killCount} kills</span><span class="stat-chip">👥 ${w.bots.length + 1} alive</span><span class="stat-chip" style="${inStorm ? 'color:#fca5a5;border-color:#ef4444' : ''}">${inStorm ? '⚠ In the storm!' : '🟣 Zone ' + Math.round(storm.radius) + 'm'}</span></div>` +
      (w.toastT > 0 ? `<div class="stat-chips"><span class="stat-chip" style="border-color:#7ee787;color:#7ee787">${w.toast}</span></div>` : '');
  }
  const alive = w.bots.length + 1;
  setHud(state.score, 'Score', `💀 Kills: ${w.killCount} · 👥 Alive: ${alive}\n🔫 Ammo: ${w.ammo}/${w.reserve} · 🛡 ${Math.max(0, Math.ceil(w.armor))}`);
}

function drawBRMinimap() {
  const cv = $('minimap');
  const w = world;
  if (!cv || !w || state.genre !== 'battle-royale') return;
  const ctx = cv.getContext('2d');
  const size = cv.width;
  const scale = size / 230;
  const cx = size / 2;
  const cy = size / 2;
  ctx.clearRect(0, 0, size, size);
  ctx.fillStyle = 'rgba(10, 24, 18, 0.86)';
  ctx.fillRect(0, 0, size, size);
  ctx.strokeStyle = 'rgba(255,255,255,0.07)';
  ctx.lineWidth = 1;
  for (let i = 0; i <= 4; i++) {
    const p = (i / 4) * size;
    ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, size); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, p); ctx.lineTo(size, p); ctx.stroke();
  }
  const st = w.storm;
  ctx.beginPath();
  ctx.arc(cx + st.center.x * scale, cy + st.center.z * scale, st.radius * scale, 0, TAU);
  ctx.fillStyle = 'rgba(157, 78, 221, 0.16)';
  ctx.fill();
  ctx.strokeStyle = '#c084fc';
  ctx.lineWidth = 2;
  ctx.stroke();
  for (const l of w.loot) {
    ctx.fillStyle = '#ffd166';
    ctx.fillRect(cx + l.mesh.position.x * scale - 1.5, cy + l.mesh.position.z * scale - 1.5, 3, 3);
  }
  for (const b of w.bots) {
    ctx.beginPath();
    ctx.arc(cx + b.mesh.position.x * scale, cy + b.mesh.position.z * scale, 2.6, 0, TAU);
    ctx.fillStyle = '#ff5d5d';
    ctx.fill();
  }
  const px = cx + w.pos.x * scale;
  const py = cy + w.pos.z * scale;
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(-w.yaw);
  ctx.beginPath();
  ctx.moveTo(0, -7);
  ctx.lineTo(4.5, 5.5);
  ctx.lineTo(0, 3);
  ctx.lineTo(-4.5, 5.5);
  ctx.closePath();
  ctx.fillStyle = '#7ee787';
  ctx.fill();
  ctx.restore();
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.font = 'bold 10px system-ui, sans-serif';
  ctx.fillText('N', cx - 3, 12);
}

function updateBattleRoyale(dt) {
  const w = world;
  if (!w) return;
  w.fireCd = Math.max(0, w.fireCd - dt);
  w.muzzleT = Math.max(0, w.muzzleT - dt);
  w.toastT = Math.max(0, w.toastT - dt);
  w.recoil = Math.max(0, w.recoil - dt * 0.5);
  if (w.muzzle) w.muzzle.visible = w.muzzleT > 0;
  if (w.vm) {
    w.vm.position.z = w.recoil * 0.6;
    w.vm.rotation.x = w.recoil * 0.8;
  }
  if (w.reload > 0) {
    w.reload -= dt;
    if (w.reload <= 0) {
      const need = Math.min(30 - w.ammo, w.reserve);
      w.ammo += need;
      w.reserve -= need;
      sfx(520, 0.1, 'sine', 0.03, 720);
    }
  }

  // Mouse / touch look.
  const locked = document.pointerLockElement === canvas;
  const sens = locked ? 0.0022 : 0.004;
  w.yaw -= input.lookDX * sens;
  w.pitch = clamp(w.pitch - input.lookDY * sens, -0.75, 0.95);
  input.lookDX = 0;
  input.lookDY = 0;

  // Movement.
  const mv = moveInput();
  const forward = new THREE.Vector3(-Math.sin(w.yaw), 0, -Math.cos(w.yaw));
  const right = new THREE.Vector3(Math.cos(w.yaw), 0, -Math.sin(w.yaw));
  const sprint = keys.has('ShiftLeft') || keys.has('ShiftRight');
  const speed = sprint ? 11.2 : 7.2;
  const move = new THREE.Vector3().addScaledVector(right, mv.x).addScaledVector(forward, mv.y);
  if (move.lengthSq() > 1) move.normalize();
  w.pos.addScaledVector(move, speed * dt);
  w.pos.x = clamp(w.pos.x, -108, 108);
  w.pos.z = clamp(w.pos.z, -108, 108);
  for (const c of w.colliders) {
    const dx = w.pos.x - c.x;
    const dz = w.pos.z - c.z;
    const d = Math.hypot(dx, dz);
    if (d < c.r && d > 0.001) {
      w.pos.x = c.x + (dx / d) * c.r;
      w.pos.z = c.z + (dz / d) * c.r;
    }
  }
  const groundY = brHeight(w.pos.x, w.pos.z);
  if (consume('jump') && w.onGround) {
    w.vy = 8.4;
    w.onGround = false;
    sfx(340, 0.1, 'sine', 0.035, 540);
  }
  w.vy -= 24 * dt;
  w.pos.y += w.vy * dt;
  if (w.pos.y <= groundY) {
    w.pos.y = groundY;
    w.vy = 0;
    w.onGround = true;
  } else {
    w.onGround = false;
  }

  // Storm shrink.
  const st = w.storm;
  st.radius = Math.max(st.minRadius, 95 - Math.max(0, state.time - st.shrinkStart) * st.shrinkRate);
  const distCenter = Math.hypot(w.pos.x - st.center.x, w.pos.z - st.center.z);
  const inStorm = distCenter > st.radius;
  if (inStorm) {
    applyBRDamage(w, 9 * dt);
    w.stormTick += dt;
    if (w.stormTick > 0.55) {
      w.stormTick = 0;
      sfx(85, 0.16, 'sawtooth', 0.025, 60);
    }
    if (w.health <= 0) {
      $('stormVignette')?.classList.add('hidden');
      lose(`The storm consumed you. Kills: ${w.killCount} · Alive: ${w.bots.length + 1}`);
      return;
    }
  }
  $('stormVignette')?.classList.toggle('hidden', !inStorm);
  const pulse = 0.15 + Math.sin(state.time * 3) * 0.05;
  w.stormWall.scale.set(st.radius, 1, st.radius);
  w.stormWall.position.set(st.center.x, 32, st.center.z);
  w.stormWall.material.opacity = pulse;
  w.stormTop.scale.set(st.radius, 1, st.radius);
  w.stormTop.position.set(st.center.x, 56, st.center.z);

  // Player + camera.
  w.player.position.copy(w.pos);
  w.player.rotation.y = w.yaw + Math.PI;
  const camDist = 6.4;
  const camHeight = 2.7 + w.pitch * 2.4;
  const desired = new THREE.Vector3(w.pos.x - forward.x * camDist, w.pos.y + camHeight, w.pos.z - forward.z * camDist);
  desired.y = Math.max(desired.y, brHeight(desired.x, desired.z) + 0.9);
  camera.position.lerp(desired, 1 - Math.exp(-dt * 12));
  const lookAt = new THREE.Vector3(w.pos.x + forward.x * 8, w.pos.y + 1.55 + w.pitch * 4.5, w.pos.z + forward.z * 8);
  camera.lookAt(lookAt);
  if (w.vm) {
    w.vm.position.y = Math.sin(state.time * 7) * 0.007;
    w.vm.rotation.z = Math.sin(state.time * 3.5) * 0.01;
  }

  // Clouds drift.
  for (const c of w.clouds) {
    c.position.x += dt * 0.7;
    if (c.position.x > 125) c.position.x = -125;
  }

  // Loot interaction.
  let nearLoot = null;
  for (const l of w.loot) {
    const d = Math.hypot(w.pos.x - l.mesh.position.x, w.pos.z - l.mesh.position.z);
    if (d < 2.6) {
      nearLoot = l;
      l.mesh.rotation.y += dt * 1.6;
      break;
    }
  }
  let actionPressed = consume('action');
  if (nearLoot && (actionPressed || keys.has('KeyE'))) {
    openBRLoot(w, nearLoot);
    actionPressed = false;
  }

  // Shooting.
  const wantShoot = input.fire || keys.has('Space') || actionPressed;
  if (wantShoot && w.fireCd <= 0 && w.reload <= 0) {
    if (w.ammo <= 0) {
      startBRReload(w);
    } else {
      w.ammo -= 1;
      w.fireCd = 0.12;
      w.muzzleT = 0.06;
      w.recoil = Math.min(0.16, w.recoil + 0.05);
      sfx(170, 0.07, 'square', 0.045, 85);
      const rayOrigin = camera.position.clone();
      const rayDir = new THREE.Vector3();
      camera.getWorldDirection(rayDir);
      let hitBot = null;
      let hitT = 110;
      for (const b of w.bots) {
        const ox = b.mesh.position.x - rayOrigin.x;
        const oy = b.mesh.position.y + 1.05 - rayOrigin.y;
        const oz = b.mesh.position.z - rayOrigin.z;
        const t = ox * rayDir.x + oy * rayDir.y + oz * rayDir.z;
        if (t < 1.5 || t > hitT) continue;
        const cx = ox - rayDir.x * t;
        const cy = oy - rayDir.y * t;
        const cz = oz - rayDir.z * t;
        if (Math.hypot(cx, cy, cz) < 1.0) {
          hitT = t;
          hitBot = b;
        }
      }
      const end = rayOrigin.clone().addScaledVector(rayDir, hitBot ? hitT : 95);
      const muzzleWorld = new THREE.Vector3(w.pos.x + forward.x * 0.9 + right.x * 0.3, w.pos.y + 1.55, w.pos.z + forward.z * 0.9 + right.z * 0.3);
      addTracer(w, muzzleWorld, end, 0xffe28a);
      if (hitBot) {
        hitBot.hp -= w.damage;
        spawnBurst(w, hitBot.mesh.position.x, hitBot.mesh.position.y + 1.1, hitBot.mesh.position.z, 0xff5d5d, 8, 4.2);
        sfx(240, 0.05, 'triangle', 0.04);
        if (hitBot.hp <= 0) killBRBot(w, hitBot);
      }
      if (w.ammo <= 0 && w.reserve > 0) startBRReload(w);
    }
  }

  // Bots AI.
  for (let i = w.bots.length - 1; i >= 0; i--) {
    const b = w.bots[i];
    const bp = b.mesh.position;
    const dx = w.pos.x - bp.x;
    const dz = w.pos.z - bp.z;
    const dist = Math.hypot(dx, dz);
    const toCx = st.center.x - bp.x;
    const toCz = st.center.z - bp.z;
    const centerDist = Math.hypot(toCx, toCz);
    let vx = 0;
    let vz = 0;
    if (centerDist > st.radius * 0.82 && centerDist > 0.01) {
      vx = toCx / centerDist;
      vz = toCz / centerDist;
    } else if (dist < 44 && dist > 4.2) {
      vx = dx / dist;
      vz = dz / dist;
    } else {
      b.wanderT -= dt;
      if (b.wanderT <= 0) {
        b.wanderT = rand(2, 5);
        b.dir = rand(0, TAU);
      }
      vx = Math.cos(b.dir) * 0.55;
      vz = Math.sin(b.dir) * 0.55;
    }
    const nx = bp.x + vx * b.speed * dt;
    const nz = bp.z + vz * b.speed * dt;
    if (Math.hypot(nx - st.center.x, nz - st.center.z) < st.radius + 2) {
      bp.x = clamp(nx, -108, 108);
      bp.z = clamp(nz, -108, 108);
    }
    for (const c of w.colliders) {
      const cdx = bp.x - c.x;
      const cdz = bp.z - c.z;
      const cd = Math.hypot(cdx, cdz);
      if (cd < c.r && cd > 0.001) {
        bp.x = c.x + (cdx / cd) * c.r;
        bp.z = c.z + (cdz / cd) * c.r;
      }
    }
    bp.y = brHeight(bp.x, bp.z) + Math.abs(Math.sin(state.time * 5 + b.phase)) * 0.06;
    b.mesh.rotation.y = Math.atan2(dx, dz);
    b.shootCd -= dt;
    if (dist < 46 && dist > 3 && b.shootCd <= 0) {
      b.shootCd = rand(1.2, 2.4);
      const from = new THREE.Vector3(bp.x, bp.y + 1.45, bp.z);
      const to = new THREE.Vector3(w.pos.x, w.pos.y + 1.15, w.pos.z);
      addTracer(w, from, to, 0xff7b7b);
      sfx(120, 0.05, 'square', 0.018, 70);
      if (Math.random() < 0.5) {
        applyBRDamage(w, 4 + Math.random() * 5);
        sfx(200, 0.04, 'triangle', 0.03);
        if (w.health <= 0) {
          $('stormVignette')?.classList.add('hidden');
          lose(`Eliminated by a ${b.name}. Kills: ${w.killCount} · Alive: ${w.bots.length + 1}`);
          return;
        }
      }
    }
    if (Math.hypot(bp.x - st.center.x, bp.z - st.center.z) > st.radius) {
      b.hp -= 9 * dt;
      if (b.hp <= 0) killBRBot(w, b);
    }
  }

  updateBursts(w, dt);
  updateTracers(w, dt);

  if (w.bots.length === 0) {
    state.score += 500 + Math.max(0, Math.ceil(w.health)) * 2;
    win(`Victory Royale! You are the last one standing with ${w.killCount} eliminations.`);
    return;
  }
  w.hudT -= dt;
  if (w.hudT <= 0) {
    w.hudT = 0.12;
    updateBRHud();
    drawBRMinimap();
  }
}

/* ------------------------------------------------------------------ */
/* SURVIVAL                                                            */
/* ------------------------------------------------------------------ */
function survivalHeight(x, z) {
  return Math.sin(x * 0.07) * 1.3 + Math.cos(z * 0.08) * 1.1 + Math.sin((x - z) * 0.035) * 0.9;
}

const SV_BUILDS = [
  { id: 'campfire', name: 'Campfire', icon: '🔥', cost: { wood: 5, stone: 2 }, asset: 'rt_campfire', key: '1' },
  { id: 'wall', name: 'Wood Wall', icon: '🧱', cost: { wood: 4, stone: 0 }, asset: 'rt_wall_wood', key: '2' },
  { id: 'spikes', name: 'Spike Trap', icon: '⚔️', cost: { wood: 3, stone: 3 }, asset: 'rt_fence_gate', key: '3' },
  { id: 'tent', name: 'Shelter', icon: '⛺', cost: { wood: 8, stone: 4 }, asset: 'rt_tent', key: '4' },
];

function buildSurvival() {
  const g = newGroup();
  const rng = mulberry32(hashStr('survival:' + GAME.theme + ':' + GAME.slug) || 4242);
  camera.fov = 66;
  camera.updateProjectionMatrix();
  camera.rotation.order = 'YXZ';
  if (!camera.parent) scene.add(camera);

  const ground = buildTerrainMesh(150, 64, survivalHeight, (x, y, z, c) => {
    const h = clamp((y + 3) / 6, 0, 1);
    if (h < 0.35) c.setHex(0x7aa85e);
    else if (h < 0.65) c.setHex(0x4f8a4a);
    else c.setHex(0x6f7a50);
    c.offsetHSL(0, 0, (rng() - 0.5) * 0.06);
  });
  g.add(ground);

  // Small animated pond.
  const pond = RA.build('rt_water_plane');
  pond.position.set(22, survivalHeight(22, -18) - 0.4, -18);
  pond.scale.set(4.5, 1, 4.5);
  g.add(pond);

  const clouds = [];
  for (let i = 0; i < 8; i++) {
    const c = RA.build(i % 3 === 0 ? 'rt_cloud_cluster' : 'rt_cloud_puff');
    c.position.set((rng() - 0.5) * 160, 36 + rng() * 14, (rng() - 0.5) * 160);
    c.scale.setScalar(1.4 + rng() * 2.0);
    c.traverse((o) => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; } });
    g.add(c);
    clouds.push(c);
  }

  const grassGeo = new THREE.ConeGeometry(0.15, 0.75, 4);
  grassGeo.translate(0, 0.37, 0);
  const grass = new THREE.InstancedMesh(grassGeo, new THREE.MeshStandardMaterial({ color: 0x63b35a, roughness: 0.9, flatShading: true }), 520);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < 520; i++) {
    const x = (rng() - 0.5) * 130;
    const z = (rng() - 0.5) * 130;
    dummy.position.set(x, survivalHeight(x, z), z);
    dummy.rotation.set(0, rng() * TAU, 0);
    dummy.scale.setScalar(0.6 + rng() * 1.1);
    dummy.updateMatrix();
    grass.setMatrixAt(i, dummy.matrix);
  }
  grass.instanceMatrix.needsUpdate = true;
  g.add(grass);

  // Gatherable resource nodes.
  const nodes = [];
  const addNode = (asset, kind, x, z, scale = 1) => {
    const mesh = RA.build(asset);
    mesh.scale.setScalar(scale);
    mesh.position.set(x, survivalHeight(x, z), z);
    mesh.rotation.y = rng() * TAU;
    g.add(mesh);
    nodes.push({ mesh, kind, hp: kind === 'food' ? 2 : 3, maxHp: kind === 'food' ? 2 : 3, active: true, respawn: 0, x, z, baseY: mesh.position.y, scale });
  };
  for (let i = 0; i < 46; i++) {
    const a = rng() * TAU;
    const r = 9 + rng() * 48;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    if (Math.hypot(x, z) < 8 || Math.hypot(x - 22, z + 18) < 8) continue;
    addNode(['rt_pine_tree', 'rt_oak_tree', 'rt_birch_tree', 'rt_autumn_tree'][i % 4], 'wood', x, z, 0.95 + rng() * 0.55);
  }
  for (let i = 0; i < 22; i++) {
    const a = rng() * TAU;
    const r = 8 + rng() * 48;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    if (Math.hypot(x, z) < 7) continue;
    addNode(i % 3 === 0 ? 'rt_rock_large' : 'rt_rock_medium', 'stone', x, z, 0.9 + rng() * 0.7);
  }
  for (let i = 0; i < 14; i++) {
    const a = rng() * TAU;
    const r = 7 + rng() * 38;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    if (Math.hypot(x, z) < 5) continue;
    addNode('rt_berry_bush', 'food', x, z, 1.1 + rng() * 0.4);
  }

  // Spawn campfire.
  const spawnFire = RA.build('rt_campfire');
  spawnFire.position.set(3, survivalHeight(3, 3), 3);
  g.add(spawnFire);

  // Player.
  const player = new THREE.Group();
  const hero = RA.build('rt_player_hero');
  hero.rotation.y = Math.PI;
  player.add(hero);
  const tool = RA.build('rt_axe');
  tool.position.set(0.5, 1.0, 0.28);
  tool.rotation.set(0.4, Math.PI / 2, 0.3);
  tool.scale.setScalar(0.85);
  player.add(tool);
  player.position.set(0, survivalHeight(0, 0), 0);
  g.add(player);

  // Build bar (click/tap to build).
  const bar = $('buildBar');
  if (bar) {
    bar.innerHTML = SV_BUILDS.map((b, i) => `<button class="build-btn" type="button" data-build="${i}"><span>${b.icon} ${b.name}</span><small>${b.cost.wood ? '🪵' + b.cost.wood + ' ' : ''}${b.cost.stone ? '🪨' + b.cost.stone : ''} · ${b.key}</small></button>`).join('') +
      `<button class="build-btn" type="button" data-build="eat"><span>🍖 Eat</span><small>Q · restores hunger</small></button>`;
    bar.querySelectorAll('button').forEach((btn) => {
      btn.addEventListener('click', (ev) => {
        ev.preventDefault();
        const idx = btn.dataset.build;
        if (idx === 'eat') { eatSurvival(); return; }
        tryBuildSurvival(Number(idx));
      });
    });
  }

  world = {
    group: g,
    rng,
    clouds,
    pond,
    nodes,
    structures: [],
    particles: [],
    tracers: [],
    zombies: [],
    player,
    tool,
    pos: new THREE.Vector3(0, survivalHeight(0, 0), 0),
    yaw: 0,
    pitch: 0.1,
    vy: 0,
    onGround: true,
    health: 100,
    hunger: 100,
    wood: 8,
    stone: 4,
    food: 1,
    kills: 0,
    selectedBuild: 0,
    attackCd: 0,
    swingT: 0,
    spawnT: 4,
    toast: '',
    toastT: 0,
    hudT: 0,
    nightFactor: 0,
    dayTime: 0,
    dayLength: 96,
    night: false,
    nightCount: 0,
    campfires: [spawnFire],
    spawnFire,
  };
  camera.position.set(0, survivalHeight(0, 0) + 4, 7);
  camera.lookAt(0, survivalHeight(0, 0) + 1.4, 0);
  updateSVHud();
}

function svToast(text) {
  if (!world) return;
  world.toast = text;
  world.toastT = 2.4;
}

function eatSurvival() {
  const w = world;
  if (!w) return;
  if (w.food <= 0) { svToast('No food! Gather berries from bushes.'); sfx(160, 0.1, 'square', 0.03); return; }
  if (w.hunger >= 99) { svToast('Not hungry right now.'); return; }
  w.food -= 1;
  w.hunger = Math.min(100, w.hunger + 38);
  w.health = Math.min(100, w.health + 6);
  sfx(520, 0.1, 'sine', 0.04, 700);
  svToast('Ate some food (+hunger)');
  updateSVHud();
}

function canAfford(w, build) {
  return w.wood >= build.cost.wood && w.stone >= build.cost.stone;
}

function tryBuildSurvival(index) {
  const w = world;
  if (!w || state.over || !state.running) return;
  const build = SV_BUILDS[index];
  if (!build) return;
  w.selectedBuild = index;
  if (!canAfford(w, build)) {
    svToast(`Need ${build.cost.wood} wood + ${build.cost.stone} stone for ${build.name}.`);
    sfx(140, 0.12, 'square', 0.03);
    return;
  }
  w.wood -= build.cost.wood;
  w.stone -= build.cost.stone;
  const forward = new THREE.Vector3(-Math.sin(w.yaw), 0, -Math.cos(w.yaw));
  const x = w.pos.x + forward.x * 2.8;
  const z = w.pos.z + forward.z * 2.8;
  const y = survivalHeight(x, z);
  const mesh = RA.build(build.asset);
  mesh.position.set(x, y, z);
  mesh.rotation.y = w.yaw + Math.PI;
  w.group.add(mesh);
  const entry = { mesh, kind: build.id, x, z, r: build.id === 'tent' ? 2.2 : build.id === 'wall' ? 1.6 : 0.8, hp: 100, trapCd: 0 };
  w.structures.push(entry);
  if (build.id === 'campfire') w.campfires.push(mesh);
  state.score += 30;
  spawnBurst(w, x, y + 0.6, z, 0xd9b382, 10, 3.5);
  sfx(420, 0.12, 'triangle', 0.045, 620);
  svToast(`Built ${build.name}!`);
  updateSVHud();
}

function updateSVHud() {
  const w = world;
  if (!w || state.genre !== 'survival') return;
  const stats = $('gameStats');
  if (stats) {
    const hp = Math.max(0, Math.ceil(w.health));
    const hunger = Math.max(0, Math.ceil(w.hunger));
    const day = Math.floor(state.time / w.dayLength) + 1;
    const phase = w.night ? '🌙 Night' : '☀️ Day';
    stats.innerHTML =
      `<div class="stat-row"><span class="stat-label">Health</span><div class="stat-bar"><div class="stat-fill hp" style="width:${hp}%"></div></div><span class="stat-val">${hp}</span></div>` +
      `<div class="stat-row"><span class="stat-label">Hunger</span><div class="stat-bar"><div class="stat-fill hunger" style="width:${hunger}%"></div></div><span class="stat-val">${hunger}</span></div>` +
      `<div class="stat-chips"><span class="stat-chip">🪵 Wood ${w.wood}</span><span class="stat-chip">🪨 Stone ${w.stone}</span><span class="stat-chip">🍖 Food ${w.food}</span><span class="stat-chip">${phase} · Day ${day}/3</span><span class="stat-chip">💀 ${w.kills}</span></div>` +
      (w.toastT > 0 ? `<div class="stat-chips"><span class="stat-chip" style="border-color:#7ee787;color:#7ee787">${w.toast}</span></div>` : '');
  }
  setHud(state.score, 'Score', `🪵 ${w.wood} · 🪨 ${w.stone} · 🍖 ${w.food}\n${w.night ? '🌙 Night' : '☀️ Day'} ${Math.floor(state.time / w.dayLength) + 1}/3 · 💀 ${w.kills}`);
  const bar = $('buildBar');
  if (bar) {
    const buttons = bar.querySelectorAll('button[data-build]');
    buttons.forEach((btn) => {
      const idx = btn.dataset.build;
      if (idx === 'eat') { btn.classList.toggle('active', w.food > 0 && w.hunger < 85); return; }
      btn.classList.toggle('active', Number(idx) === w.selectedBuild);
    });
  }
}

function svApplyDamage(w, dmg) {
  w.health -= dmg;
  if (w.health <= 0) {
    lose(`You didn't survive the night. Days survived: ${Math.floor(state.time / w.dayLength) + 1} · Kills: ${w.kills}`);
    return true;
  }
  return false;
}

function spawnZombie(w) {
  const a = rand(0, TAU);
  const r = rand(18, 30);
  const x = w.pos.x + Math.cos(a) * r;
  const z = w.pos.z + Math.sin(a) * r;
  const mesh = RA.build('rt_enemy_zombie');
  mesh.position.set(x, survivalHeight(x, z), z);
  mesh.scale.setScalar(rand(0.95, 1.15));
  w.group.add(mesh);
  w.zombies.push({ mesh, hp: 3 + Math.floor(w.nightCount / 2), speed: rand(1.9, 2.8) + w.nightCount * 0.12, attackCd: 0, phase: rand(0, 6) });
}

function updateSurvival(dt) {
  const w = world;
  if (!w) return;
  w.attackCd = Math.max(0, w.attackCd - dt);
  w.swingT = Math.max(0, w.swingT - dt);
  w.toastT = Math.max(0, w.toastT - dt);

  // Day/night cycle.
  const t = state.time % w.dayLength;
  const frac = t / w.dayLength;
  let nightFactor;
  if (frac < 0.5) nightFactor = 0;
  else if (frac < 0.6) nightFactor = (frac - 0.5) / 0.1;
  else if (frac < 0.94) nightFactor = 1;
  else nightFactor = 1 - (frac - 0.94) / 0.06;
  const dusk = clamp(1 - Math.abs(frac - 0.56) / 0.12, 0, 1);
  w.nightFactor = nightFactor;
  const wasNight = w.night;
  w.night = nightFactor > 0.5;
  if (w.night && !wasNight) {
    w.nightCount += 1;
    sfx(90, 0.5, 'sawtooth', 0.04, 55);
    svToast(`Night ${w.nightCount} falls… zombies are coming!`);
  } else if (!w.night && wasNight) {
    svToast('Dawn breaks — you survived the night!');
    sfx(660, 0.25, 'triangle', 0.04, 880);
  }
  const dayColors = { sky: new THREE.Color(palette.sky), fog: new THREE.Color(palette.fog), sun: new THREE.Color(palette.sun) };
  const nightSky = new THREE.Color(0x0a1024);
  const nightFog = new THREE.Color(0x0d1428);
  const nightSun = new THREE.Color(0x8fa8ff);
  const skyMix = dayColors.sky.clone().lerp(nightSky, nightFactor);
  const fogMix = dayColors.fog.clone().lerp(nightFog, nightFactor);
  scene.background.copy(skyMix);
  scene.fog.color.copy(fogMix);
  scene.fog.near = 20;
  scene.fog.far = 110 - nightFactor * 30;
  sun.color.copy(dayColors.sun.clone().lerp(nightSun, nightFactor));
  sun.intensity = 2.2 * (1 - nightFactor) + 0.35;
  hemi.intensity = 0.85 * (1 - nightFactor) + 0.25;
  if (skyDome?.material?.uniforms) {
    skyDome.material.uniforms.topColor.value.copy(skyMix).offsetHSL(0, 0.05, 0.1);
    skyDome.material.uniforms.bottomColor.value.copy(fogMix);
    skyDome.material.uniforms.horizonColor.value.copy(fogMix).lerp(new THREE.Color(0xff9a6b), dusk * 0.45);
  }
  const sunAngle = frac * TAU - Math.PI / 2;
  sun.position.set(Math.cos(sunAngle) * 55, Math.max(4, Math.sin(sunAngle) * 55 + 12), 18);
  sun.target.position.set(w.pos.x, 0, w.pos.z);

  // Look.
  const locked = document.pointerLockElement === canvas;
  const sens = locked ? 0.0022 : 0.004;
  w.yaw -= input.lookDX * sens;
  w.pitch = clamp(w.pitch - input.lookDY * sens, -0.6, 0.85);
  input.lookDX = 0;
  input.lookDY = 0;

  // Movement.
  const mv = moveInput();
  const forward = new THREE.Vector3(-Math.sin(w.yaw), 0, -Math.cos(w.yaw));
  const right = new THREE.Vector3(Math.cos(w.yaw), 0, -Math.sin(w.yaw));
  const sprint = keys.has('ShiftLeft') || keys.has('ShiftRight');
  const speed = sprint ? 9.2 : 6.4;
  const move = new THREE.Vector3().addScaledVector(right, mv.x).addScaledVector(forward, mv.y);
  if (move.lengthSq() > 1) move.normalize();
  w.pos.addScaledVector(move, speed * dt);
  w.pos.x = clamp(w.pos.x, -68, 68);
  w.pos.z = clamp(w.pos.z, -68, 68);
  for (const s of w.structures) {
    if (s.kind === 'campfire' || s.kind === 'spikes') continue;
    const dx = w.pos.x - s.x;
    const dz = w.pos.z - s.z;
    const d = Math.hypot(dx, dz);
    if (d < s.r && d > 0.001) {
      w.pos.x = s.x + (dx / d) * s.r;
      w.pos.z = s.z + (dz / d) * s.r;
    }
  }
  const groundY = survivalHeight(w.pos.x, w.pos.z);
  if (consume('jump') && w.onGround) {
    w.vy = 8.0;
    w.onGround = false;
    sfx(340, 0.1, 'sine', 0.035, 520);
  }
  w.vy -= 24 * dt;
  w.pos.y += w.vy * dt;
  if (w.pos.y <= groundY) {
    w.pos.y = groundY;
    w.vy = 0;
    w.onGround = true;
  } else {
    w.onGround = false;
  }

  // Hunger + campfire warmth/healing.
  w.hunger = Math.max(0, w.hunger - dt * 0.65);
  if (w.hunger <= 0) {
    if (svApplyDamage(w, dt * 5)) return;
  }
  let nearFire = false;
  for (const fire of w.campfires) {
    if (!fire) continue;
    const d = Math.hypot(w.pos.x - fire.position.x, w.pos.z - fire.position.z);
    if (d < 6) nearFire = true;
    const light = fire.userData?.light || fire.children?.find?.((c) => c.isPointLight);
    if (light) light.intensity = (10 + Math.sin(state.time * 9 + fire.position.x) * 3) * (0.6 + nightFactor * 0.9);
  }
  if (nearFire && w.health < 100) w.health = Math.min(100, w.health + dt * 3.2);

  // Keyboard build shortcuts.
  if (keys.has('KeyB') && w.attackCd <= 0) {
    w.attackCd = 0.4;
    tryBuildSurvival(w.selectedBuild);
  }
  if (keys.has('KeyQ') && w.attackCd <= 0) {
    w.attackCd = 0.4;
    eatSurvival();
  }
  for (let i = 0; i < 4; i++) {
    if (keys.has(`Digit${i + 1}`)) {
      w.selectedBuild = i;
      updateSVHud();
    }
  }

  // Player + camera.
  w.player.position.copy(w.pos);
  w.player.rotation.y = w.yaw + Math.PI;
  if (w.tool) {
    w.tool.rotation.x = 0.4 - Math.sin(Math.min(1, w.swingT / 0.25) * Math.PI) * 1.1;
  }
  const camDist = 6.0;
  const camHeight = 2.6 + w.pitch * 2.2;
  const desired = new THREE.Vector3(w.pos.x - forward.x * camDist, w.pos.y + camHeight, w.pos.z - forward.z * camDist);
  desired.y = Math.max(desired.y, survivalHeight(desired.x, desired.z) + 0.8);
  camera.position.lerp(desired, 1 - Math.exp(-dt * 12));
  camera.lookAt(w.pos.x + forward.x * 8, w.pos.y + 1.4 + w.pitch * 4, w.pos.z + forward.z * 8);

  // Animate water + clouds + nodes.
  if (w.pond) {
    w.pond.position.y = survivalHeight(22, -18) - 0.35 + Math.sin(state.time * 1.6) * 0.06;
    w.pond.rotation.y = Math.sin(state.time * 0.4) * 0.05;
  }
  for (const c of w.clouds) {
    c.position.x += dt * 0.6;
    if (c.position.x > 95) c.position.x = -95;
  }
  for (const n of w.nodes) {
    if (!n.active) {
      n.respawn -= dt;
      if (n.respawn <= 0) {
        n.active = true;
        n.hp = n.maxHp;
        n.mesh.visible = true;
        n.mesh.scale.setScalar(n.scale);
        n.mesh.rotation.z = 0;
      }
    }
  }

  // Gather / attack (E/F/action).
  const actionPressed = consume('action');
  if (actionPressed && w.attackCd <= 0) {
    w.attackCd = 0.38;
    w.swingT = 0.25;
    sfx(260, 0.06, 'triangle', 0.03, 160);
    let node = null;
    let bestD = 3.4;
    for (const n of w.nodes) {
      if (!n.active) continue;
      const d = Math.hypot(w.pos.x - n.x, w.pos.z - n.z);
      if (d < bestD) { bestD = d; node = n; }
    }
    if (node) {
      node.hp -= 1;
      const nx = node.x, nz = node.z;
      const ny = survivalHeight(nx, nz) + 1.0;
      spawnBurst(w, nx, ny, nz, node.kind === 'wood' ? 0xb08a5a : node.kind === 'stone' ? 0x9a978c : 0xd9364a, 7, 3.2);
      sfx(node.kind === 'wood' ? 190 : node.kind === 'stone' ? 120 : 420, 0.08, 'square', 0.04, 90);
      if (node.hp <= 0) {
        node.active = false;
        node.respawn = 45;
        node.mesh.visible = false;
        if (node.kind === 'wood') { w.wood += 3; svToast('+3 wood'); state.score += 15; }
        else if (node.kind === 'stone') { w.stone += 3; svToast('+3 stone'); state.score += 15; }
        else { w.food += 2; svToast('+2 food'); state.score += 10; }
        spawnBurst(w, nx, ny, nz, 0x7ee787, 10, 4);
      }
    } else {
      // Melee attack nearest zombie in front.
      let target = null;
      let bestD = 3.2;
      for (const z of w.zombies) {
        const dx = z.mesh.position.x - w.pos.x;
        const dz = z.mesh.position.z - w.pos.z;
        const d = Math.hypot(dx, dz);
        if (d < bestD) { bestD = d; target = z; }
      }
      if (target) {
        target.hp -= 1;
        spawnBurst(w, target.mesh.position.x, target.mesh.position.y + 1.0, target.mesh.position.z, 0x7ee787, 8, 3.6);
        sfx(220, 0.06, 'square', 0.04, 110);
        if (target.hp <= 0) {
          spawnBurst(w, target.mesh.position.x, target.mesh.position.y + 1.0, target.mesh.position.z, 0xff5d5d, 12, 4.5);
          w.group.remove(target.mesh);
          const idx = w.zombies.indexOf(target);
          if (idx >= 0) w.zombies.splice(idx, 1);
          w.kills += 1;
          state.score += 50;
          svToast('Zombie down! +50');
          sfx(760, 0.12, 'triangle', 0.05, 1050);
        }
      }
    }
  }

  // Spike traps damage zombies.
  for (const s of w.structures) {
    if (s.kind !== 'spikes') continue;
    s.trapCd = Math.max(0, (s.trapCd || 0) - dt);
    if (s.trapCd > 0) continue;
    for (const z of [...w.zombies]) {
      if (Math.hypot(z.mesh.position.x - s.x, z.mesh.position.z - s.z) < 1.8) {
        z.hp -= 1;
        s.trapCd = 0.5;
        spawnBurst(w, z.mesh.position.x, z.mesh.position.y + 0.8, z.mesh.position.z, 0xffd166, 5, 3);
        if (z.hp <= 0) {
          w.group.remove(z.mesh);
          const idx = w.zombies.indexOf(z);
          if (idx >= 0) w.zombies.splice(idx, 1);
          w.kills += 1;
          state.score += 50;
        }
        break;
      }
    }
  }

  // Zombies at night.
  if (w.night) {
    w.spawnT -= dt;
    const maxZombies = 6 + w.nightCount * 2;
    if (w.spawnT <= 0 && w.zombies.length < maxZombies) {
      w.spawnT = Math.max(1.4, 4.2 - w.nightCount * 0.5);
      spawnZombie(w);
    }
  }
  for (let i = w.zombies.length - 1; i >= 0; i--) {
    const z = w.zombies[i];
    const zp = z.mesh.position;
    const dx = w.pos.x - zp.x;
    const dz = w.pos.z - zp.z;
    const dist = Math.hypot(dx, dz);
    if (dist > 0.01) {
      const sp = z.speed * (w.night ? 1 : 0.7);
      zp.x += (dx / dist) * sp * dt;
      zp.z += (dz / dist) * sp * dt;
    }
    for (const s of w.structures) {
      if (s.kind !== 'wall' && s.kind !== 'tent') continue;
      const cdx = zp.x - s.x;
      const cdz = zp.z - s.z;
      const cd = Math.hypot(cdx, cdz);
      if (cd < s.r && cd > 0.001) {
        zp.x = s.x + (cdx / cd) * s.r;
        zp.z = s.z + (cdz / cd) * s.r;
      }
    }
    zp.y = survivalHeight(zp.x, zp.z) + Math.abs(Math.sin(state.time * 5 + z.phase)) * 0.08;
    z.mesh.rotation.y = Math.atan2(dx, dz);
    z.attackCd = Math.max(0, z.attackCd - dt);
    if (dist < 1.7 && z.attackCd <= 0) {
      z.attackCd = 1.1;
      spawnBurst(w, w.pos.x, w.pos.y + 1.1, w.pos.z, 0xff5d5d, 6, 3);
      sfx(150, 0.1, 'sawtooth', 0.04, 80);
      if (svApplyDamage(w, 11 + w.nightCount)) return;
    }
    if (!w.night) {
      z.hp -= dt * 2.5;
      if (z.hp <= 0) {
        spawnBurst(w, zp.x, zp.y + 1, zp.z, 0xffa64d, 8, 3);
        w.group.remove(z.mesh);
        w.zombies.splice(i, 1);
      }
    }
  }

  updateBursts(w, dt);
  updateTracers(w, dt);

  // Win after surviving 3 nights.
  if (state.time >= w.dayLength * 3) {
    state.score += 600 + w.kills * 25 + w.wood * 2 + w.stone * 2;
    win(`You survived 3 nights! Kills: ${w.kills} · Wood ${w.wood} · Stone ${w.stone}`);
    return;
  }
  w.hudT -= dt;
  if (w.hudT <= 0) {
    w.hudT = 0.15;
    updateSVHud();
  }
}

/* ------------------------------------------------------------------ */
/* Boot / loop                                                         */
/* ------------------------------------------------------------------ */
const BUILDERS = {
  'battle-royale': { build: buildBattleRoyale, update: updateBattleRoyale },
  survival: { build: buildSurvival, update: updateSurvival },
  runner: { build: buildRunner, update: updateRunner },
  platformer: { build: buildPlatformer, update: updatePlatformer },
  fps: { build: buildFPS, update: updateFPS },
  arena: { build: buildArena, update: updateArena },
  maze: { build: buildMaze, update: updateMaze },
  'tower-defense': { build: buildTowerDefense, update: updateTowerDefense },
  sandbox: { build: buildSandbox, update: updateSandbox },
};
const genreImpl = BUILDERS[state.genre] || BUILDERS.arena;

function restart() {
  if (document.pointerLockElement === canvas) document.exitPointerLock?.();
  state.started = true;
  state.running = true;
  state.over = false;
  state.score = 0;
  state.time = 0;
  world = null;
  clearGroup();
  input.mx = 0;
  input.my = 0;
  input.fire = false;
  input.lookDX = 0;
  input.lookDY = 0;
  for (const k of Object.keys(press)) press[k] = false;
  genreImpl.build();
  hideOverlay();
  window.__MAX_GAME_STARTED__ = true;
  if (['fps', 'battle-royale'].includes(state.genre)) {
    if (!touchActive) canvas.requestPointerLock?.();
  }
  sfx(520, 0.08, 'sine', 0.035, 760);
}
function finish() {
  if (!state.started) {
    state.started = true;
    restart();
  } else restart();
}
playBtn.addEventListener('click', () => {
  unlockAudio();
  finish();
});
$('hudRestart').addEventListener('click', () => restart());

// Mouse look and pointer lock for FPS, plus pointer placement for sandbox/tower-defense.
let dragId = null;
let dragX = 0;
let dragY = 0;
canvas.addEventListener('pointerdown', (ev) => {
  unlockAudio();
  const lookGenre = ['fps', 'battle-royale', 'survival'].includes(state.genre);
  const lockGenre = state.genre === 'fps' || state.genre === 'battle-royale';
  if (lookGenre && state.running) {
    if (ev.pointerType === 'mouse' && lockGenre && document.pointerLockElement !== canvas) canvas.requestPointerLock?.();
    if (ev.pointerType === 'mouse' && ev.button === 0) {
      if (state.genre === 'survival') press.action = true;
      else input.fire = true;
    }
    dragId = ev.pointerId;
    dragX = ev.clientX;
    dragY = ev.clientY;
  } else if (state.genre === 'tower-defense') {
    handleTDBuildAtPointer(ev);
  } else if (state.genre === 'sandbox' && state.running && ev.pointerType === 'mouse') {
    handleSandboxPlaceAtPointer(ev);
  }
});
canvas.addEventListener('pointermove', (ev) => {
  if (!['fps', 'battle-royale', 'survival'].includes(state.genre) || !state.running) return;
  if (document.pointerLockElement === canvas) return;
  if (dragId === ev.pointerId) {
    input.lookDX += ev.clientX - dragX;
    input.lookDY += ev.clientY - dragY;
    dragX = ev.clientX;
    dragY = ev.clientY;
  }
});
const endDrag = (ev) => {
  if (dragId === ev.pointerId) dragId = null;
  if (ev.pointerType === 'mouse') input.fire = false;
};
canvas.addEventListener('pointerup', endDrag);
canvas.addEventListener('pointercancel', endDrag);
window.addEventListener('mouseup', () => { input.fire = false; });
document.addEventListener('mousemove', (ev) => {
  if (document.pointerLockElement === canvas) {
    input.lookDX += ev.movementX || 0;
    input.lookDY += ev.movementY || 0;
  }
});
document.addEventListener('pointerlockchange', () => {
  if (state.genre === 'fps' && state.running && document.pointerLockElement !== canvas) {
    // Keep playing with drag-look if pointer lock is unavailable.
  }
});

// Initial preview build + overlay.
overlayBadge.textContent = `${GAME.genre.replace('-', ' ')} · ${GAME.theme}`;
overlayTitle.textContent = GAME.title;
overlayText.textContent = GAME.tagline || 'A complete playable 3D mini-game built with Three.js.';
controlsHint.textContent = controlsText(state.genre);
genreImpl.build();
state.running = false;
window.__MAX_GAME_READY__ = true;
playBtn.textContent = '▶ Play';
setHud(0, 'Score', '');

const clock = new THREE.Clock();
function frame() {
  const dt = Math.min(clock.getDelta(), 0.05);
  if (consume('restart')) {
    restart();
  }
  if (state.running && !state.over && world) {
    state.time += dt;
    genreImpl.update(dt);
  } else if (world && state.group) {
    // Gentle idle rotation of collectibles / scene while overlay is visible.
    if (state.genre === 'arena' || state.genre === 'maze') {
      camera.position.x = Math.sin(state.time * 0.15) * 2 + camera.position.x * 0.99;
    }
  }
  renderer.render(scene, camera);
}
renderer.setAnimationLoop(frame);
window.addEventListener('beforeunload', () => {
  try { renderer.setAnimationLoop(null); } catch { /* ignore */ }
});
