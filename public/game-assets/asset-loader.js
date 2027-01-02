// Max AI Game Studio — reliable real-asset loader for hosted games.
// Loads local GLTF/GLB models and textures from ./assets/ with LoadingManager,
// shadow setup, async race protection and an offline procedural fallback.
//
// Usage in game.js:
//   import * as THREE from './vendor/three.module.min.js';
//   import { createRuntimeAssets } from './assets/runtime-assets.js';
//   import { createAssetLoader } from './assets/asset-loader.js';
//   const RA = createRuntimeAssets(THREE);
//   const assets = createAssetLoader({ scene, THREE, runtimeAssets: RA });
//   // later, before/while building the world:
//   const model = await assets.loadGLTF('./assets/rock_07/rock_07.gltf', { fallback: 'rt_rock_large', scale: 1, position: [4, 0, -6] });
//   // or fire all loads and await once before starting gameplay:
//   await assets.waitAll();

import * as THREE from '../vendor/three.module.min.js';
import { GLTFLoader } from '../vendor/GLTFLoader.js';
import { createRuntimeAssets } from './runtime-assets.js';

const DEFAULT_FALLBACK = 'rt_crate_wood';

export function createRuntimeAssetFactory(three = THREE) {
  return createRuntimeAssets(three);
}

/**
 * Create an asset loader bound to a scene.
 * @param {{ scene: any, runtimeAssets?: any, onProgress?: Function, onError?: Function }} options
 */
export function createAssetLoader({ scene, runtimeAssets, onProgress, onError } = {}) {
  if (!scene) throw new Error('createAssetLoader needs a scene.');
  const RA = runtimeAssets || createRuntimeAssets(THREE);
  const manager = new THREE.LoadingManager();
  manager.onProgress = (url, loaded, total) => {
    try { onProgress?.({ url, loaded, total }); } catch { /* ignore */ }
  };
  manager.onError = (url) => {
    try { onError?.({ url }); } catch { /* ignore */ }
  };
  const gltfLoader = new GLTFLoader(manager);
  const textureLoader = new THREE.TextureLoader(manager);
  const pending = [];

  function applyShadows(root) {
    root.traverse((node) => {
      if (node.isMesh) {
        node.castShadow = true;
        node.receiveShadow = true;
        const mats = Array.isArray(node.material) ? node.material : [node.material];
        for (const m of mats) {
          if (!m) continue;
          if (m.map) m.map.colorSpace = THREE.SRGBColorSpace;
          if (m.emissiveMap) m.emissiveMap.colorSpace = THREE.SRGBColorSpace;
          m.needsUpdate = true;
        }
      }
    });
  }

  function buildFallback(fallbackId = DEFAULT_FALLBACK, opts = {}) {
    const id = fallbackId && RA.has(fallbackId) ? fallbackId : DEFAULT_FALLBACK;
    const obj = RA.build(id);
    obj.userData.fallback = true;
    if (opts.scale) obj.scale.multiplyScalar(opts.scale);
    if (opts.position) obj.position.set(...opts.position);
    if (opts.rotationY) obj.rotation.y = opts.rotationY;
    return obj;
  }

  /**
   * Load a local GLTF/GLB model safely. Never rejects: on any error returns a procedural fallback.
   * @param {string} url relative path like './assets/rock_07/rock_07.gltf'
   * @param {{ position?: number[], rotationY?: number, scale?: number, fallback?: string, name?: string }} opts
   */
  async function loadGLTF(url, opts = {}) {
    try {
      if (!url || /^https?:\/\//i.test(url)) throw new Error('Only local ./assets/ paths are allowed (no remote URLs/CDN).');
      const gltf = await gltfLoader.loadAsync(url);
      const root = gltf.scene || gltf.scenes?.[0];
      if (!root) throw new Error('GLTF has no scene.');
      applyShadows(root);
      if (opts.scale) root.scale.multiplyScalar(opts.scale);
      if (opts.position) root.position.set(...opts.position);
      if (opts.rotationY) root.rotation.y = opts.rotationY;
      if (opts.name) root.name = opts.name;
      root.userData.assetUrl = url;
      scene.add(root);
      return root;
    } catch (err) {
      try { onError?.({ url, error: err }); } catch { /* ignore */ }
      const fallback = buildFallback(opts.fallback || DEFAULT_FALLBACK, opts);
      scene.add(fallback);
      return fallback;
    }
  }

  /**
   * Load a local texture with sRGB color space and fallback color on error.
   */
  async function loadTexture(url, opts = {}) {
    try {
      if (!url || /^https?:\/\//i.test(url)) throw new Error('Only local ./assets/ paths are allowed.');
      const tex = await textureLoader.loadAsync(url);
      tex.colorSpace = THREE.SRGBColorSpace;
      if (opts.repeat) {
        tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
        tex.repeat.set(opts.repeat[0] ?? 1, opts.repeat[1] ?? 1);
      }
      return tex;
    } catch (err) {
      try { onError?.({ url, error: err }); } catch { /* ignore */ }
      const color = opts.fallbackColor ?? 0x4a7c59;
      const c = document.createElement('canvas');
      c.width = c.height = 64;
      const g = c.getContext('2d');
      g.fillStyle = '#' + Number(color).toString(16).padStart(6, '0');
      g.fillRect(0, 0, 64, 64);
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      return tex;
    }
  }

  /** Queue a GLTF load and await all queued loads with waitAll(). */
  function queueGLTF(url, opts = {}) {
    const p = loadGLTF(url, opts);
    pending.push(p);
    return p;
  }

  /** Await every queued load; never throws (each load has its own fallback). */
  async function waitAll() {
    const results = await Promise.allSettled(pending.splice(0));
    return results.map((r) => (r.status === 'fulfilled' ? r.value : null));
  }

  return {
    manager,
    gltfLoader,
    textureLoader,
    runtimeAssets: RA,
    loadGLTF,
    loadTexture,
    queueGLTF,
    waitAll,
    safeBuild: (id, opts) => buildFallback(id, opts),
    applyShadows,
  };
}

export default createAssetLoader;
