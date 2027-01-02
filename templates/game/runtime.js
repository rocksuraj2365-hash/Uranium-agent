import * as THREE from './vendor/three.module.min.js';

const GAME = __GAME_CONFIG__;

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
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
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
sun.castShadow = true;
sun.shadow.mapSize.set(window.innerWidth < 700 ? 1024 : 2048, window.innerWidth < 700 ? 1024 : 2048);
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

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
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
  const trunkMat = stdMat(pal.obstacle);
  const leafMat = stdMat(pal.ground2, { emissive: pal.accent, emissiveIntensity: style === 1 ? 0.15 : 0 });
  const trunkGeo = new THREE.CylinderGeometry(0.22, 0.34, 2.2, 6);
  const leafGeo = style === 2 ? new THREE.ConeGeometry(1.5, 3.2, 6) : new THREE.IcosahedronGeometry(1.45, 0);
  const rockGeo = new THREE.DodecahedronGeometry(1, 0);
  const rockMat = stdMat(pal.obstacle, { roughness: 0.95 });
  for (let i = 0; i < count; i++) {
    const a = (i / count) * TAU + rand(-0.08, 0.08);
    const r = rand(inner, radius);
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    if (i % 3 === 2) {
      const rock = new THREE.Mesh(rockGeo, rockMat);
      const s = rand(0.6, 1.8);
      rock.scale.set(s, s * rand(0.6, 1.1), s);
      rock.position.set(x, s * 0.4, z);
      rock.rotation.set(rand(0, 3), rand(0, 3), rand(0, 3));
      rock.castShadow = true;
      rock.receiveShadow = true;
      group.add(rock);
    } else {
      const tree = new THREE.Group();
      const trunk = new THREE.Mesh(trunkGeo, trunkMat);
      trunk.position.y = 1.1;
      trunk.castShadow = true;
      tree.add(trunk);
      const leaf = new THREE.Mesh(leafGeo, leafMat);
      leaf.position.y = 3.0;
      leaf.rotation.y = rand(0, 3);
      leaf.castShadow = true;
      tree.add(leaf);
      const s = rand(0.75, 1.55);
      tree.scale.setScalar(s);
      tree.position.set(x, 0, z);
      group.add(tree);
    }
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
}
function hideOverlay() {
  overlay.classList.add('hidden');
  hud.classList.remove('hidden');
  crosshair.classList.toggle('hidden', state.genre !== 'fps');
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
function newGroup() {
  clearGroup();
  const g = new THREE.Group();
  scene.add(g);
  state.group = g;
  return g;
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
/* Boot / loop                                                         */
/* ------------------------------------------------------------------ */
const BUILDERS = {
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
  if (state.genre === 'fps') {
    canvas.requestPointerLock?.();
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
  if (state.genre === 'fps' && state.running) {
    if (document.pointerLockElement !== canvas) canvas.requestPointerLock?.();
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
  if (state.genre !== 'fps' || !state.running) return;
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
};
canvas.addEventListener('pointerup', endDrag);
canvas.addEventListener('pointercancel', endDrag);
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
