import { mulberry32 } from '../random.js';

/* The coarse 3D grid of an exhaust cloud: distance to the surface, softness, dust and sunlight. It has no link to the renderer, so a worker can run it. */

export const LIFE = 110, REACH = 8, SPAN = 28; const ease = (x) => 1 - Math.exp(-x); // metres: distance kept outside the surface, and the full range of a stored distance
export const sizeOf = (coarse) => coarse ? [84, 40, 84] : [120, 56, 120];

export function createField(coarse, along, floorY) {
  const count = coarse ? 230 : 460, [NX, NY, NZ] = sizeOf(coarse), rng = mulberry32(916), P = []; for (let i = 0; i < count; i++) P.push({ k: rng(), a: rng(), b: rng(), c: rng(), d: rng(), e: rng(), f: rng() });
  const NV = NX * NY * NZ, field = new Float32Array(NV), soft = new Float32Array(NV), dust = new Float32Array(NV), light = new Float32Array(NV);
  // Every puff carries smaller puffs on its surface: billows on billows. Directions and sizes are fixed, so the shape only grows and drifts.
  const KIDS = coarse ? 16 : 22, kid = new Float32Array(count * KIDS * 5); for (let i = 0; i < count * KIDS; i++) { const y = rng() * 1.55 - 0.55, a = rng() * 6.2832, h = Math.sqrt(Math.max(0, 1 - y * y)); kid.set([Math.cos(a) * h, y, Math.sin(a) * h, 0.17 + 0.28 * rng() ** 1.7, 0.84 + 0.24 * rng()], i * 5); }
  const R = P.map(() => new Float32Array(7)), ca = Math.cos(along), sa = Math.sin(along), part = (x) => x - Math.floor(x);

  /** Position (x, y, z), radius, softness and dust of puff p of a burst at mission time t. Returns false if it does not exist. */
  function puff(p, b, t, r) {
    const age = t - (b.from + (b.to - b.from) * p.a ** (b.kind === 'jet' ? 1.6 : 1)); if (age < 0 || age > (b.kind === 'dome' ? 9 : LIFE)) return false;
    const side = p.b < 0.54 ? 1 : -1, q = p.b < 0.54 ? p.b / 0.54 : (p.b - 0.54) / 0.46, wind = age * 3, lift = age * 1.15 * (0.5 + p.d) + (b.kind === 'jet' ? (p.b < 0.54 ? 380 : 190) * p.e ** 1.4 : 22) * ease(age / 18) * p.d, old = Math.min(1, Math.max(0, age - 9) / 62); let x, y, z, rad, s = 0, d;
    if (b.kind === 'dome') { const a = q * 6.2832, late = Math.min(1, Math.max(0, t - age - 0.2) / 2), reach = (14 + 82 * p.e * (1 - 0.62 * late)) * ease(age / 1.5) * b.size; x = Math.cos(a) * reach * 1.15; z = Math.sin(a) * reach; y = floorY + 1 + 22 * ease(age / 1.4) * p.c * (1 - 0.6 * p.e) * (1 - 0.75 * late); rad = (1 - 0.35 * late) * (5 + 12 * ease(age / 2)) * (0.6 + 0.6 * p.d) * Math.min(1, 1.6 - age / 5); s = 0.08 + 0.10 * p.f + 0.5 * Math.max(0, age - 4) / 5; d = 0.2 + 0.42 * Math.min(1, Math.max(0, t - 0.6) / 1.2); if (t > 1 && p.e > 0.55) rad *= Math.max(0.25, 1 - (t - 1) * 0.6); }
    else if (b.kind === 'ring') { const a = q * 6.2832, reach = (20 + 115 * p.e) * ease(age / 3.2) * b.size; x = Math.cos(a) * reach; z = Math.sin(a) * reach; y = floorY + 2 + (p.c < 0.4 ? 5 : (6 + 0.30 * reach) * p.c * (0.35 + 0.95 * p.k * p.k)) * ease(age / 3); rad = (4.5 + 9.5 * ease(age / 4)) * (0.30 + 1.25 * p.d ** 2.2) * b.size * (0.55 + 0.75 * (0.5 + 0.5 * Math.sin(a * 3 + 1.2))); s = 0.03 + 0.16 * p.f; d = 0.02 + 0.08 * p.e; }
    else { const ie = Math.floor(p.e * 6), ic = Math.floor(p.c * 3), pe = p.e + ((ie + 0.5) / 6 - p.e) * 0.45, pc = p.c + ((ic + 0.5) / 3 - p.c) * 0.35, tower = 0.56 + 0.66 * part(Math.sin((ie * 3 + ic + 1) * 12.99 + side * 4.1) * 43758.5); // the puffs gather into towers of different heights
      const far = (12 + 195 * pe ** 0.85 * (1 + 0.5 * ease(Math.max(0, age - 3) / 9))) * ease(age / 1.25) * b.size * (side > 0 ? 1 : 0.72), L = 28 + far, across = (pc - 0.5) * (16 + 0.46 * far), top = 5 + 0.72 * far, h = p.d ** 0.62 * top * tower * ease(age / 1.5) * (p.k * 7 % 1 < 0.3 ? 0.18 : 1); x = side * ca * L - sa * across; z = side * sa * L + ca * across; y = floorY + 4 + h; rad = (6 + 18 * ease(age / 2.1) + age * 0.25) * (0.45 + 0.75 * p.f) * (0.30 + 0.62 * Math.min(1, far / 110)) * (0.92 + 0.8 * ease(age / 16)); d = Math.min(1, Math.max(0, 1.3 * (1 - h / (top + 1)) + (p.a - 0.3) * 0.9)) * ease(age / 1.5) * Math.min(1, 0.25 + Math.max(0, t) / 5); }
    rad *= Math.min(1, 0.25 + age / 0.5) * (1 - 0.55 * old); if (t > 0.5 && y > floorY + 20) { const k = (Math.hypot(x, z) - 8) / 12; if (k <= 0) return false; rad *= Math.min(1, k); } if (rad < 2) return false;
    r[0] = x - wind; r[1] = y + lift; r[2] = z - wind * 0.45; r[3] = rad; r[4] = Math.min(0.88, s + old * 1.1); r[5] = d * (1 - 0.75 * Math.min(1, old * 2)); return true;
  }

  /** Fills `bytes` for mission time t. bursts: { from, to, kind, size, share }. sun: direction. Returns the box of the grid, or null without cloud. */
  return (t, bursts, sun, bytes) => {
    let n = 0; const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
    for (let id = 0; id < count; id++) { const p = P[id]; let k = 0, s = p.k; while (k < bursts.length - 1 && s > bursts[k].share) s -= bursts[k++].share; const r = R[n]; if (!puff(p, bursts[k], t, r)) continue; r[6] = id; for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a], r[a] - r[3] * 1.5 - 7); hi[a] = Math.max(hi[a], r[a] + r[3] * 1.5 + 7); } n++; }
    if (!n) return null; lo[1] = floorY - 1; for (let a = 0; a < 3; a++) { if (a !== 1) lo[a] = Math.floor(lo[a] / 12) * 12; hi[a] = Math.ceil(hi[a] / 12) * 12; }
    const vx = (hi[0] - lo[0]) / NX, vy = (hi[1] - lo[1]) / NY, vz = (hi[2] - lo[2]) / NZ; field.fill(-REACH); soft.fill(0); dust.fill(0);
    const splat = (x, y, z, r, s, d) => { const q = r + REACH, x0 = Math.max(0, Math.floor((x - q - lo[0]) / vx)), x1 = Math.min(NX - 1, Math.ceil((x + q - lo[0]) / vx)), y0 = Math.max(0, Math.floor((y - q - lo[1]) / vy)), y1 = Math.min(NY - 1, Math.ceil((y + q - lo[1]) / vy)), z0 = Math.max(0, Math.floor((z - q - lo[2]) / vz)), z1 = Math.min(NZ - 1, Math.ceil((z + q - lo[2]) / vz));
      for (let c = z0; c <= z1; c++) { const dz = lo[2] + (c + 0.5) * vz - z; for (let b = y0; b <= y1; b++) { const dy = lo[1] + (b + 0.5) * vy - y, m = dz * dz + dy * dy, w = q * q - m; if (w <= 0) continue; const o = Math.sqrt(w), a0 = Math.max(x0, Math.ceil((x - o - lo[0]) / vx - 0.5)), a1 = Math.min(x1, Math.floor((x + o - lo[0]) / vx - 0.5)); let v = (c * NY + b) * NX + a0; for (let a = a0; a <= a1; a++, v++) { const g = field[v]; if (g > 22) continue; const dx = lo[0] + (a + 0.5) * vx - x, f = r - Math.sqrt(m + dx * dx); if (f > g) { const k = Math.min(1, (f - g) / 5); field[v] = f; soft[v] += (s - soft[v]) * k; dust[v] += (d - dust[v]) * k; } } } } };
    for (let i = 0; i < n; i++) { const [x, y, z, r, s, d, id] = R[i]; splat(x, y, z, r, s, d); if (r < 6) continue; for (let c = 0, k = id * KIDS * 5; c < KIDS; c++, k += 5) { const l = r * kid[k + 4]; splat(x + kid[k] * l, y + kid[k + 1] * l, z + kid[k + 2] * l, r * kid[k + 3], s, d); } }
    // Light from the sun, passed from slice to slice along the axis nearest to the sun's direction.
    const alongX = Math.abs(sun[0]) > Math.abs(sun[2]), main = alongX ? sun[0] : sun[2], NA = alongX ? NX : NZ, NB = alongX ? NZ : NX, va = alongX ? vx : vz, vb = alongX ? vz : vx, step = va / Math.max(0.05, Math.abs(main)), ob = (alongX ? sun[2] : sun[0]) * step / vb, oy = sun[1] * step / vy, sb = alongX ? NX * NY : 1, sA = alongX ? 1 : NX * NY, dir = main > 0 ? 1 : -1;
    for (let k = 0; k < NA; k++) { const a = dir > 0 ? NA - 1 - k : k, base = a * sA, from = base + dir * sA; for (let c = 0; c < NB; c++) for (let b = 0; b < NY; b++) { const v = base + c * sb + b * NX; if (!k) { light[v] = 1; continue; }
      const fb = c + ob, fy = b + oy, b0 = Math.floor(fb), y0 = Math.floor(fy), wb = fb - b0, wy = fy - y0; let T = 0; for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) { const cb = b0 + i, cy = y0 + j, w = (i ? wb : 1 - wb) * (j ? wy : 1 - wy); if (cb < 0 || cb >= NB || cy < 0 || cy >= NY) { T += w; continue; } const q = from + cb * sb + cy * NX, d = field[q] - 2; T += w * light[q] * (d > 0 ? Math.exp(-Math.min(d, 8) * step * 0.034 * (1 - 0.8 * soft[q])) : 1); } light[v] = T; } }
    for (let v = 0, k = 0; v < NV; v++, k += 4) { const f = (field[v] + REACH) / SPAN * 255; bytes[k] = f > 255 ? 255 : f; bytes[k + 1] = soft[v] * 255; bytes[k + 2] = dust[v] * 255; bytes[k + 3] = light[v] * 255; }
    return { lo, hi };
  };
}
