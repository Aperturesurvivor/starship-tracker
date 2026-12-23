import * as THREE from 'three';
import { mulberry32 } from './geo.js';

/** Tiling volume of round lobes with sharp creases between them (inverted cell noise). Red: 4 cells per side. Green: 8 cells per side. */
export function lobeVolume(N = 64) {
  const data = new Uint8Array(N * N * N * 2), rng = mulberry32(5150);
  [4, 8].forEach((C, ch) => {
    const pt = new Float32Array(C * C * C * 3); for (let i = 0; i < pt.length; i++) pt[i] = 0.12 + 0.76 * rng();
    for (let z = 0, o = ch; z < N; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++, o += 2) {
      const px = (x + 0.5) / N * C, py = (y + 0.5) / N * C, pz = (z + 0.5) / N * C, cx = px | 0, cy = py | 0, cz = pz | 0; let best = 9;
      for (let k = -1; k < 2; k++) for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) { const q = (((cz + k + C) % C) * C + ((cy + j + C) % C)) * C + ((cx + i + C) % C), dx = cx + i + pt[q * 3] - px, dy = cy + j + pt[q * 3 + 1] - py, dz = cz + k + pt[q * 3 + 2] - pz, d = dx * dx + dy * dy + dz * dz; if (d < best) best = d; }
      data[o] = 255 * Math.sqrt(Math.max(0, 1 - best / 1.15));
    }
  });
  const t = new THREE.Data3DTexture(data, N, N, N); t.format = THREE.RGFormat; t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping; t.minFilter = t.magFilter = THREE.LinearFilter; t.unpackAlignment = 1; t.needsUpdate = true; return t;
}
