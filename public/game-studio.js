// 3D Game Studio hero viewport — uses locally vendored Three.js (no CDN).
import * as THREE from '/vendor/three.module.min.js';

const canvas = document.getElementById('gameHeroCanvas');
if (canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.1;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(45, 16 / 9, 0.1, 100);
  camera.position.set(5.4, 4.2, 7.6);
  camera.lookAt(0, 0.7, 0);

  const hemi = new THREE.HemisphereLight(0x9fd8ff, 0x1b2a3d, 1.1);
  scene.add(hemi);
  const key = new THREE.DirectionalLight(0xfff3d6, 2.6);
  key.position.set(6, 10, 5);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.camera.left = -8;
  key.shadow.camera.right = 8;
  key.shadow.camera.top = 8;
  key.shadow.camera.bottom = -8;
  key.shadow.bias = -0.001;
  scene.add(key);
  const rim = new THREE.PointLight(0x7ee787, 40, 20, 2);
  rim.position.set(-5, 3, -4);
  scene.add(rim);

  const world = new THREE.Group();
  scene.add(world);

  const mat = (color, opts = {}) =>
    new THREE.MeshStandardMaterial({
      color,
      roughness: opts.roughness ?? 0.65,
      metalness: opts.metalness ?? 0.15,
      flatShading: true,
      emissive: opts.emissive ?? 0x000000,
      emissiveIntensity: opts.emissiveIntensity ?? 0,
    });

  // Floating low-poly island.
  const island = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 2.1, 1.1, 7), mat(0x2f5f3f));
  island.position.y = -0.55;
  island.castShadow = true;
  island.receiveShadow = true;
  world.add(island);
  const rockBase = new THREE.Mesh(new THREE.ConeGeometry(2.0, 2.6, 7), mat(0x4a3b32));
  rockBase.position.y = -2.2;
  rockBase.rotation.y = 0.4;
  rockBase.castShadow = true;
  world.add(rockBase);

  // Track ring.
  const ring = new THREE.Mesh(new THREE.TorusGeometry(2.55, 0.16, 8, 36), mat(0x58a6ff, { emissive: 0x58a6ff, emissiveIntensity: 0.35 }));
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.08;
  ring.receiveShadow = true;
  world.add(ring);

  // Player robot.
  const bot = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.42, 0.7, 4, 10), mat(0x7ee787, { roughness: 0.35, metalness: 0.3 }));
  body.position.y = 1.05;
  body.castShadow = true;
  bot.add(body);
  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.18, 0.16), mat(0x0b0f14, { emissive: 0x7ee787, emissiveIntensity: 0.8 }));
  visor.position.set(0, 1.28, 0.34);
  bot.add(visor);
  const pack = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.5, 0.24), mat(0x2b3a4d));
  pack.position.set(0, 1.05, -0.38);
  pack.castShadow = true;
  bot.add(pack);
  bot.position.set(0, 0.1, 0.2);
  world.add(bot);

  // Trees.
  for (const [x, z, s] of [[-1.9, -0.7, 1.1], [1.9, -1.1, 0.9], [-1.1, 1.5, 0.75], [2.1, 1.2, 0.8]]) {
    const tree = new THREE.Group();
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.2, 0.9, 6), mat(0x6b4a2f));
    trunk.position.y = 0.45;
    trunk.castShadow = true;
    tree.add(trunk);
    const top = new THREE.Mesh(new THREE.ConeGeometry(0.62, 1.5, 6), mat(0x4caf50, { emissive: 0x4caf50, emissiveIntensity: 0.08 }));
    top.position.y = 1.45;
    top.castShadow = true;
    tree.add(top);
    tree.position.set(x, 0, z);
    tree.scale.setScalar(s);
    world.add(tree);
  }

  // Crystals.
  const crystals = [];
  const crystalPos = [[-2.4, 1.3, 1.0], [2.5, 1.0, -0.6], [0.9, 1.6, -2.0], [-0.8, 1.1, -1.7]];
  for (const [x, y, z] of crystalPos) {
    const c = new THREE.Mesh(new THREE.OctahedronGeometry(0.34, 0), mat(0xffd166, { emissive: 0xffd166, emissiveIntensity: 0.55, metalness: 0.4 }));
    c.position.set(x, y, z);
    c.castShadow = true;
    world.add(c);
    crystals.push(c);
  }

  // Floating cubes.
  const cubes = [];
  for (let i = 0; i < 5; i++) {
    const cube = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.38, 0.38), mat(i % 2 ? 0xff5d8f : 0x58a6ff, { emissive: i % 2 ? 0xff5d8f : 0x58a6ff, emissiveIntensity: 0.2 }));
    cube.castShadow = true;
    const a = (i / 5) * Math.PI * 2;
    cube.position.set(Math.cos(a) * 3.9, 2.2 + Math.sin(i * 2.1) * 0.6, Math.sin(a) * 3.9);
    world.add(cube);
    cubes.push(cube);
  }

  const resize = () => {
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(1, rect.width);
    const h = Math.max(1, rect.height);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  resize();
  window.addEventListener('resize', resize);

  let visible = true;
  if ('IntersectionObserver' in window) {
    new IntersectionObserver((entries) => {
      visible = entries.some((e) => e.isIntersecting);
    }, { threshold: 0.02 }).observe(canvas);
  }

  const clock = new THREE.Clock();
  let heroTime = 0;
  renderer.setAnimationLoop(() => {
    const dt = Math.min(clock.getDelta(), 0.05);
    if (!visible) return;
    heroTime += dt;
    world.rotation.y += dt * 0.32;
    bot.position.y = 0.1 + Math.sin(heroTime * 2.2) * 0.12;
    bot.rotation.y = Math.sin(heroTime * 0.8) * 0.35;
    crystals.forEach((c, i) => {
      c.rotation.y += dt * 1.6;
      c.position.y += Math.sin(heroTime * 2 + i) * dt * 0.28;
    });
    cubes.forEach((c, i) => {
      c.rotation.x += dt * 0.7;
      c.rotation.y += dt * 0.9;
      c.position.y += Math.sin(heroTime * 1.5 + i) * dt * 0.22;
    });
    ring.material.emissiveIntensity = 0.3 + Math.sin(heroTime * 2.4) * 0.12;
    renderer.render(scene, camera);
  });
}
