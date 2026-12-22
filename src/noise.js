import * as THREE from 'three';

/** Tileable gradient noise volume, 32 cells per repeat. One fetch gives one octave. The data arrive later, from a worker. */
export function noiseVolume() {
  const N = 128;
  const t = new THREE.Data3DTexture(null, N, N, N);
  t.format = THREE.RedFormat; t.type = THREE.HalfFloatType;
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping;
  const fill = (d) => { t.image.data = d; t.needsUpdate = true; };
  t.userData.ready = new Promise((done) => {
    const local = () => import('./noise-data.js').then((m) => { fill(m.noiseData()); done(); });
    try { const w = new Worker(new URL('./noise.worker.js', import.meta.url), { type: 'module' }); w.onmessage = (e) => { fill(e.data); w.terminate(); done(); }; w.onerror = local; } catch { local(); }
  });
  return t;
}

