/* Runs in a worker, so it imports nothing. */
function mulberry32(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const F = new Float32Array(1), U = new Uint32Array(F.buffer);
/** Float to half float, for values below 65504. */
function half(v) { F[0] = v; const x = U[0], s = (x >> 16) & 0x8000, e = ((x >> 23) & 255) - 112, m = x & 0x7fffff; return e <= 0 ? (e < -10 ? s : s | ((m | 0x800000) >> (14 - e))) : s | (e << 10) | (m >> 13); }
export function noiseData(seed = 7) {
  const N = 128, C = 32, S = N / C, rng = mulberry32(seed);
  const gx = new Float32Array(C ** 3), gy = new Float32Array(C ** 3), gz = new Float32Array(C ** 3);
  for (let i = 0; i < C ** 3; i++) {
    const z = rng() * 2 - 1, a = rng() * Math.PI * 2, r = Math.sqrt(1 - z * z);
    gx[i] = Math.cos(a) * r; gy[i] = Math.sin(a) * r; gz[i] = z;
  }
  const f = new Float32Array(S), s = new Float32Array(S);
  for (let i = 0; i < S; i++) { const t = (i + 0.5) / S; f[i] = t; s[i] = t * t * t * (t * (t * 6 - 15) + 10); }
  const data = new Uint16Array(N ** 3);
  let o = 0;
  const G = (i, j, k, x, y, z) => { const q = (i % C) + C * ((j % C) + C * (k % C)); return gx[q] * x + gy[q] * y + gz[q] * z; };
  const mix = (a, b, t) => a + (b - a) * t;
  for (let z = 0; z < N; z++) { const k = (z / S) | 0, fz = f[z % S], sz = s[z % S];
    for (let y = 0; y < N; y++) { const j = (y / S) | 0, fy = f[y % S], sy = s[y % S];
      for (let x = 0; x < N; x++) { const i = (x / S) | 0, fx = f[x % S], sx = s[x % S];
        const v = mix(
          mix(mix(G(i, j, k, fx, fy, fz), G(i + 1, j, k, fx - 1, fy, fz), sx), mix(G(i, j + 1, k, fx, fy - 1, fz), G(i + 1, j + 1, k, fx - 1, fy - 1, fz), sx), sy),
          mix(mix(G(i, j, k + 1, fx, fy, fz - 1), G(i + 1, j, k + 1, fx - 1, fy, fz - 1), sx), mix(G(i, j + 1, k + 1, fx, fy - 1, fz - 1), G(i + 1, j + 1, k + 1, fx - 1, fy - 1, fz - 1), sx), sy), sz);
        data[o++] = half(v * 1.5);
      } } }
  return data;
}
