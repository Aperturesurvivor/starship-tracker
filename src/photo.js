import * as THREE from 'three';
import url from './surfaces.jpg';

/* Light and dark detail from four photo textures (Poly Haven, CC0), packed in one file as grey squares:
   red = dirt flats, green = coastal scrub, blue = worn slab with tyre marks, alpha = dirty concrete.
   Each channel is scaled so that its mean is 0.5; the shaders multiply their own colour by 2 x the value. */
const N = 1024;
const make = (data, n) => { const t = new THREE.DataTexture(data, n, n, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t; };

/** A plain texture until the photo file arrives. Without the file, the surfaces keep their generated look. */
export const photo = { value: make(new Uint8Array([128, 128, 128, 128]), 1) };

export async function loadPhoto() {
  const img = new Image(); img.src = url; await img.decode();
  const cv = document.createElement('canvas'); cv.width = cv.height = N; const c = cv.getContext('2d', { willReadFrequently: true }), out = new Uint8Array(N * N * 4);
  for (let k = 0; k < 4; k++) {
    c.drawImage(img, (k % 2) * N, (k >> 1) * N, N, N, 0, 0, N, N); const d = c.getImageData(0, 0, N, N).data; let sum = 0;
    for (let i = 0; i < d.length; i += 4) sum += d[i]; const gain = 128 / (sum / (N * N));
    for (let i = 0; i < d.length; i += 4) out[i + k] = Math.min(255, d[i] * gain);
  }
  cv.width = cv.height = 1; const old = photo.value; photo.value = make(out, N); old.dispose();
}
