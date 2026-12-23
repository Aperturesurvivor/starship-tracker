import * as THREE from 'three';
import { Builder, V, mat, mulberry32 } from './geo.js';
import { GROUND_Y as G } from './frame.js';

/* Everything outside Pad 2. Positions, sizes and headings: OpenStreetMap survey, [east, south] metres from the mount. */
const TILT = -13 * Math.PI / 180; // the farm's grid is turned 13 degrees from east
const WHITE = [0.55, 0.535, 0.49], MW = [0.42, 0.05, 0.7], CONC = [0.36, 0.345, 0.315], MC = [0.88, 0, 1], PIPE = [0.42, 0.43, 0.435], MP = [0.42, 0.5, 0.7], DK = [0.035, 0.037, 0.042], MD = [0.55, 0.2, 0.6], RED = [0.42, 0.03, 0.02];

/** Plant boundary: [east, south]. Traced from the survey roads and satellite imagery. */
export const PLOT = [[-78, -157], [-57, -18], [-37, 45], [-36, 70], [-9, 66], [24, 47], [60, 28], [93, -3], [120, -16], [143, -21], [200, -2], [238, 12], [238, 20], [183, 28], [183, 57], [238, 82], [288, 92], [348, 104], [372, 92], [388, 72], [433, 25], [478, 8], [486, -10], [478, -50], [400, -72], [330, -88], [218, -114], [118, -138], [60, -152], [0, -160]];
export const VISITOR = [[32, -224], [84, -224], [90, -184], [36, -180]];

const TANKS = [ // [x, z, length, diameter, along-axis heading offset]
  ...[[260.7, -45.9], [267.4, -44.3], [275.1, -42.2], [281.6, -41.1], [288, -39.6], [294.6, -38.2], [253.8, -47.6], [247.1, -49.3], [240.4, -50.9], [231.9, -52.8], [225.1, -54.3], [218.5, -55.9], [300.8, -36.6], [307, -35.2], [341.1, -31.8], [347.4, -30.1], [388.5, -21.1], [381.5, -22.4], [375.1, -23.9], [368.8, -25.5]].map((p) => [...p, 48.4, 5.6]),
  [354, -27.5, 50, 6.1], [361.4, -25.8, 50, 6.1], [414.2, -27.5, 31.4, 7.6], [423, -25.5, 31.4, 7.6],
  ...[[51.5, -76.4], [55.2, -75.4], [58.9, -74.4], [62.7, -73.4], [66.4, -72.5]].map((p) => [...p, 39.2, 3.4]), ...[[78.6, -68.6], [82.4, -67.6], [86.1, -66.6], [89.7, -65.7], [93.7, -64.8], [97.7, -63.8]].map((p) => [...p, 26, 3.4])];
const VERTICAL = [[33.7, -60.3, 9], [29.1, -61.5, 9], [103, -92.9, 13], [98.2, -94, 13], [84.5, -97.2, 11], [80.1, -98.3, 11], [197.8, -39.5, 14], [192, -40.8, 14], [266.1, -82.3, 13], [269.7, -81.3, 13], [249.1, -85.8, 13], [234.5, -89.5, 13], [332.3, -59.6, 13]];
const VAPOR = [[259.2, -83.7], [255.9, -84.5], [252.8, -85.4], [256.7, -87.6], [253.5, -88.3], [241.2, -88], [217.5, -94.6], [218.6, -98.3], [222.3, -97.4], [221.3, -93.6], [226.3, -96.4], [225.1, -92.7], [259.9, -86.7], [263, -85.9], [262.3, -83], [306, -69.3], [310.1, -68.3], [313.9, -67.4], [318, -66.4], [322, -65.4], [326, -64.4], [328.9, -60.3]];

function tank(b, x, z, L, d) {
  const r = d / 2, y = G + 1.0 + r, m = new THREE.Matrix4().makeRotationY(TILT).setPosition(x, y, z).multiply(mat(0, 0, 0, 1, 1, 1, Math.PI / 2)); // lathe axis to local z
  const e = r * 0.5, h = L / 2, pr = []; for (let i = 0; i <= 8; i++) { const t = i / 8 * Math.PI / 2; pr.push([Math.max(0.001, r * Math.sin(t)), -h + e - e * Math.cos(t)]); } const full = [...pr, ...pr.slice().reverse().map(([a, c]) => [a, -c])];
  b.lathe(full, 36, m, WHITE, MW);
  for (let k = 1; k < 8; k++) b.add(new THREE.CylinderGeometry(r + 0.012, r + 0.012, 0.09, 36, 1, true), m.clone().multiply(mat(0, -h + L * k / 8, 0)), WHITE.map((v) => v * 0.8), MW);
  const f = new THREE.Matrix4().makeRotationY(TILT).setPosition(x, 0, z);
  for (const t of [-0.36, 0, 0.36]) b.box(f, 0, G + 0.75, t * L, d * 0.8, 1.6, 0.8, CONC, MC);
  b.box(f, 0, y + r + 0.05, 0, 0.5, 0.06, L * 0.86, PIPE, MP); for (const s of [-0.42, 0.42]) { b.rod(V(0, y + r, s * L).applyMatrix4(f), V(0, y + r + 1.1, s * L).applyMatrix4(f), 0.13, PIPE, MP); b.rod(V(0, G + 0.9, s * L).applyMatrix4(f), V(0, G + 0.5, s * L * 1.16).applyMatrix4(f), 0.16, PIPE, MP); }
}
const wall = (b, pts, h, t, col, dat, y = G) => { for (let i = 0; i < pts.length - 1; i++) { const [a, c] = pts[i], [p, q] = pts[i + 1], L = Math.hypot(p - a, q - c), f = new THREE.Matrix4().makeRotationY(-Math.atan2(q - c, p - a)).setPosition((a + p) / 2, y, (c + q) / 2); const n = Math.max(1, Math.round(L / 6)); for (let k = 0; k < n; k++) b.box(f, (k + 0.5) * L / n - L / 2, h / 2, 0, L / n - 0.03, h, t, col.map((v) => v * (0.92 + ((k * 37 + i * 11) % 7) * 0.025)), dat); } };
const block = (b, x, z, w, d, deg, h, col, dat, roof) => { const f = new THREE.Matrix4().makeRotationY(-deg * Math.PI / 180).setPosition(x, 0, z); b.box(f, 0, G + h / 2, 0, w, h, d, col, dat); b.box(f, 0, G + h + 0.12, 0, w + 0.3, 0.25, d + 0.3, roof || col.map((v) => v * 1.12), dat); return f; };

/** Pump and valve skids: rows of upright vessels joined by pipe racks. */
function plant(b, x, z, w, d, deg, rng, dense = 1) {
  const f = new THREE.Matrix4().makeRotationY(-deg * Math.PI / 180).setPosition(x, 0, z), P = (u, y, v) => V(u, G + y, v).applyMatrix4(f), cols = Math.round(w / 6), rows = Math.max(2, Math.round(d / 5));
  for (let i = 0; i <= cols; i++) for (let j = 0; j <= rows; j++) { const u = (i / cols - 0.5) * (w - 1), v = (j / rows - 0.5) * (d - 1); b.box(f, u, G + 2.4, v, 0.24, 4.8, 0.24, DK, MD); if (i < cols) b.box(f, u + (w - 1) / cols / 2, G + 4.7, v, (w - 1) / cols, 0.26, 0.2, DK, MD); if (j < rows) b.box(f, u, G + 4.45, v + (d - 1) / rows / 2, 0.2, 0.26, (d - 1) / rows, DK, MD); }
  for (let j = 0; j < d / 0.95 * dense; j++) { const v = (rng() - 0.5) * (d - 2), y = 1 + Math.floor(rng() * 3) * 1.8 + rng() * 0.4, r = 0.09 + rng() * 0.2, u0 = -w / 2 + rng() * w * 0.4, u1 = w / 2 - rng() * w * 0.4, c = rng() > 0.45 ? PIPE : WHITE; b.rod(P(u0, y, v), P(u1, y, v), r, c, MP); b.rod(P(u0, y, v), P(u0, 0, v), r, c, MP); b.rod(P(u1, y, v), P(u1, 0.2, v), r, c, MP); }
  for (let i = 0; i < w / 1.3 * dense; i++) { const u = (rng() - 0.5) * (w - 2), y = 4.95 + rng() * 0.5, r = 0.08 + rng() * 0.14; b.rod(P(u, y, -d / 2 + 1 + rng() * 3), P(u, y, d / 2 - 1 - rng() * 3), r, rng() > 0.5 ? PIPE : WHITE, MP); }
  const nx = Math.floor(w / 3.4), nz = Math.max(1, Math.floor(d / 4.2)); for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) { const u = (i + 0.5) / nx * w - w / 2, v = (j + 0.5) / nz * d - d / 2, h = 2.4 + rng() * 2; b.rod(P(u, 0.4, v), P(u, h, v), 0.46, rng() > 0.4 ? DK : WHITE, MD); b.add(new THREE.SphereGeometry(0.46, 14, 7, 0, 6.3, 0, 1.6), f.clone().multiply(mat(u, G + h, v)), DK, MD); b.box(f, u + 1.2, G + 0.55, v, 1.6, 1.1, 1.1, [0.16, 0.165, 0.17], MD); if (rng() > 0.4) b.box(f, u + 1.2, G + 1.35, v + 0.2, 0.42, 0.42, 0.42, RED, MD); }
  b.box(f, 0, G + 0.12, 0, w, 0.24, d, CONC, MC);
}
function hopper(b, x, z) { // Starhopper: 9 m tank section on three legs
  const f = mat(x, G - 0.2, z), S = [0.44, 0.44, 0.44], M = [0.36, 0.9, 1];
  b.lathe([[0, 4], [4.5, 4.2], [4.5, 13.4], [4.3, 15], [3.4, 16.6], [1.8, 17.7], [0, 18]], 72, f, S, M); for (let k = 1; k < 6; k++) b.add(new THREE.TorusGeometry(4.51, 0.025, 6, 72), f.clone().multiply(mat(0, 4.2 + k * 1.83, 0, 1, 1, 1, Math.PI / 2)), S.map((v) => v * 0.7), M);
  for (let k = 0; k < 3; k++) { const r = f.clone().multiply(new THREE.Matrix4().makeRotationY(k * 2.0944 + 0.4)), s = new THREE.Shape([[4.2, 13.6], [5.2, 13], [9.2, 0.6], [8.4, 0.6], [4.2, 3.4]].map((p) => new THREE.Vector2(...p))); b.add(new THREE.ExtrudeGeometry(s, { depth: 1.9, bevelEnabled: true, bevelSize: 0.12, bevelThickness: 0.12, bevelSegments: 3 }), r.clone().multiply(mat(0, 0, -0.95)), S, M); b.box(r, 8.8, 0.35, 0, 2.2, 0.7, 2.2, [0.2, 0.2, 0.2], MP); }
}

/** Ground equipment left on the pad: generators, lifts, barriers, crates, cable runs and hoses. Positions are invented.
    Machines, hoses and crates go in `gear`, which is hidden near launch, when the real pad is cleared. */
function clutter(b, gear, rng) {
  const at = (x, z, a) => new THREE.Matrix4().makeRotationY(a).setPosition(x, G, z), rub = [0.02, 0.02, 0.022], MRB = [0.8, 0, 0.6], grey = [0.30, 0.31, 0.32], MP2 = [0.5, 0.1, 0.8];
  const wheels = (f, us, v, r) => { for (const u of us) for (const s of [-v, v]) gear.add(new THREE.CylinderGeometry(r, r, 0.3, 14), f.clone().multiply(mat(u, r, s, 1, 1, 1, Math.PI / 2)), rub, MRB); };
  const generator = (x, z, a, c) => { const f = at(x, z, a); gear.box(f, 0, 0.75, 0, 6.4, 0.25, 2.2, rub, MD); gear.box(f, 0.3, 2.05, 0, 5.4, 2.3, 2.1, c, MP2); for (let i = 0; i < 7; i++) gear.box(f, -1.7 + i * 0.62, 1.9, 1.07, 0.42, 1.5, 0.05, c.map((v) => v * 0.45), MD); gear.rod(V(2.2, 3.2, 0.4).applyMatrix4(f), V(2.2, 3.9, 0.4).applyMatrix4(f), 0.11, PIPE, MP); wheels(f, [-1.5, -0.5], 1.0, 0.45); gear.box(f, 3.9, 0.7, 0, 1.6, 0.14, 0.14, rub, MD); };
  const lift = (x, z, a, c) => { const f = at(x, z, a), P = (u, y) => V(u, y, 0).applyMatrix4(f); wheels(f, [-1.2, 1.2], 1.0, 0.48); gear.box(f, 0, 0.75, 0, 3.4, 0.5, 1.5, grey, MD); gear.box(f, -0.5, 1.55, 0, 2.2, 1.1, 1.9, c, MP2); gear.rod(P(-1.4, 2.2), P(3.6, 2.7), 0.24, c, MP2); gear.rod(P(3.6, 2.7), P(4.6, 1.5), 0.13, c, MP2); gear.box(f, 5.2, 1.2, 0, 1.0, 0.12, 1.9, grey, MD); for (const [u, v] of [[4.75, -0.9], [4.75, 0.9], [5.65, -0.9], [5.65, 0.9]]) gear.box(f, u, 1.75, v, 0.05, 1.1, 0.05, c, MD); gear.box(f, 5.2, 2.3, 0.9, 1, 0.05, 0.05, c, MD); gear.box(f, 5.2, 2.3, -0.9, 1, 0.05, 0.05, c, MD); };
  const barriers = (x0, z0, x1, z1) => { const L = Math.hypot(x1 - x0, z1 - z0), n = Math.round(L / 3.3), a = -Math.atan2(z1 - z0, x1 - x0); for (let i = 0; i < n; i++) { if (rng() < 0.12) continue; const t = (i + 0.5) / n, f = at(x0 + (x1 - x0) * t + (rng() - 0.5) * 0.3, z0 + (z1 - z0) * t + (rng() - 0.5) * 0.3, a + (rng() - 0.5) * 0.08), k = 0.75 + rng() * 0.3, c = CONC.map((v) => v * k); b.box(f, 0, 0.16, 0, 3.05, 0.32, 0.62, c, MC); b.box(f, 0, 0.55, 0, 3.05, 0.56, 0.26, c, MC); } };
  const crates = (x, z, n) => { for (let i = 0; i < n; i++) { const f = at(x + (rng() - 0.5) * 7, z + (rng() - 0.5) * 7, rng() * 3), h = 0.5 + rng() * 1.1, c = [[0.30, 0.22, 0.13], [0.34, 0.34, 0.33], [0.06, 0.12, 0.22], [0.42, 0.41, 0.38]][Math.floor(rng() * 4)]; gear.box(f, 0, 0.08, 0, 1.3, 0.14, 1.1, [0.2, 0.15, 0.09], MC); gear.box(f, 0, 0.15 + h / 2, 0, 1.15, h, 1.0, c, MC); } };
  const hose = (pts, r, c = rub) => { for (const k of [0, 1, 2]) gear.pipe(pts.map(([x, z], i) => V(x + k * r * 2.4 + (rng() - 0.5) * 0.5, G + r + (i % 2) * 0.02, z + k * r * 2.1 + (rng() - 0.5) * 0.5)), r, c, MRB); };
  const YEL = [0.30, 0.20, 0.045], BLU = [0.045, 0.085, 0.15], ORG = [0.28, 0.10, 0.035];
  generator(52, 8, 0.4, [0.5, 0.5, 0.48]); generator(56, 1.5, 0.45, YEL); generator(-34, -38, 1.4, [0.42, 0.42, 0.41]); generator(66, -30, -0.23, [0.5, 0.5, 0.48]); generator(108, -30, -0.23, BLU);
  lift(38, 24, 2.2, BLU); lift(44, -14, 0.7, ORG); lift(-30, -48, 1.1, BLU); lift(76, -22, 2.9, ORG);
  barriers(46, 30, 78, 6); barriers(-34, 30, -36, 60); barriers(62, -44, 100, -34); barriers(-50, -60, -44, -30);
  crates(58, 16, 9); crates(-28, -56, 8); crates(74, -14, 7); crates(-26, 52, 6); crates(118, -28, 8);
  hose([[52, 6], [44, 7], [38, 2], [31, 4]], 0.09); hose([[56, 0], [47, -5], [40, -4], [31, -8]], 0.07); hose([[66, -28], [52, -26], [40, -32], [24, -34], [8, -36]], 0.1); hose([[-33, -36], [-31, -28], [-28, -24]], 0.08); hose([[40, 22], [34, 25], [27, 21]], 0.06, YEL);
}

export function buildComplex(uniforms, material, towerGeo) {
  const near = new Builder(), far = new Builder(), gear = new Builder(), rng = mulberry32(21), group = new THREE.Group();
  for (const t of TANKS) tank(t[0] < 110 ? near : far, ...t);
  for (const [x, z, h] of VERTICAL) { const b = x < 110 ? near : far; b.lathe([[0.7, 0.3], [1.4, 1.1], [1.4, h - 0.5], [0.8, h - 0.08], [0, h]].map(([r, y]) => [r, y + G + 0.8]), 30, mat(x, 0, z), WHITE, MW); for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2 + 0.7; b.rod(V(x + Math.cos(a) * 1.2, G, z + Math.sin(a) * 1.2), V(x + Math.cos(a) * 1.2, G + 2.4, z + Math.sin(a) * 1.2), 0.1, PIPE, MP); } b.rod(V(x + 1.55, G + 0.5, z), V(x + 1.55, G + h, z), 0.09, PIPE, MP); }
  for (const [x, z] of VAPOR) { const f = new THREE.Matrix4().makeRotationY(TILT).setPosition(x, 0, z); for (let i = 0; i < 6; i++) for (const [w, d] of [[0.05, 2.1], [2.1, 0.05]]) far.box(f, w > 1 ? 0 : (i - 2.5) * 0.42, G + 4.6, w > 1 ? (i - 2.5) * 0.42 : 0, w, 7.6, d, [0.25, 0.26, 0.27], MP); far.box(f, 0, G + 0.5, 0, 2.3, 0.5, 2.3, CONC, MC); }
  // Tank farm pipe racks along both ends of the tank rows.
  for (const [ax, az, bx, bz, n] of [[222, -28, 306, -9, 7], [214, -82, 312, -60, 9], [340, -55, 392, -44, 6], [334, -6, 384, 5, 5]]) for (let i = 0; i < n; i++) { const o = i * 0.55, y = G + 1.2 + (i % 3) * 0.7; far.rod(V(ax - o * 0.2, y, az + o), V(bx - o * 0.2, y, bz + o), 0.14 + (i % 4) * 0.05, i % 2 ? PIPE : WHITE, MP); if (i < 2) for (let t = 0; t <= 1; t += 0.06) far.box(null, ax + (bx - ax) * t, G + 1.3, az + (bz - az) * t + 1.6, 0.2, 2.6, 3.6, DK, MD); }
  plant(far, 188.8, -90.3, 52, 24, -13, rng, 1.3); plant(far, 181, -63.7, 58, 20, -13, rng, 1.3); plant(near, 90.4, -90.7, 30, 14, 14, rng, 1.2); plant(near, 24.6, -94.5, 24, 30, -13, rng, 1.2); plant(far, 336, -68, 38, 12, -13, rng); plant(far, 412, -52, 40, 14, -13, rng);
  block(far, 176.9, -43.6, 59.3, 4, -13, 4.5, DK, MD); plant(far, 172, -34.5, 50, 8, -13, rng, 1.2);
  // Pipe bridge from the tank farm to the tower and the mount bunker.
  for (let i = 0; i < 5; i++) { const o = i * 0.62; near.rod(V(146 - o, G + 0.7 + (i % 2) * 0.5, -40 + o), V(20, G + 0.7 + (i % 2) * 0.5, -50 + o * 1.2), 0.24, i % 2 ? PIPE : WHITE, MP); }
  // Buildings.
  const tan = [0.42, 0.40, 0.36], steel = [0.20, 0.205, 0.215], MS = [0.6, 0.3, 0.7];
  const mb = block(far, 132.5, -125.4, 51, 19.5, -13, 6.8, tan, MC); for (let i = -3; i <= 3; i++) far.box(mb, i * 6.6, G + 2.2, 9.8, 3.6, 4.2, 0.12, steel, MS);
  block(near, 80.9, -118.1, 37, 9.3, -20, 4.3, steel, MS, [0.44, 0.45, 0.46]); block(near, 57.1, -128.6, 12.6, 8.7, -20, 4.1, tan, MC); block(near, 80.6, -136, 33.8, 8, -13, 4.4, steel, MS); block(near, 40.3, -149, 9, 5.8, -13, 3, [0.5, 0.49, 0.46], MC); block(far, 232.4, -104.5, 30.7, 5.9, -13, 4, [0.32, 0.33, 0.34], MS);
  { const f = block(near, 212.6, 50.3, 30, 18, 51, 7, [0.72, 0.72, 0.70], [0.8, 0, 0.4], [0.78, 0.78, 0.76]); for (let i = -3; i <= 3; i++) near.box(f, i * 4.6, G + 3.5, 9.05, 0.2, 7, 0.1, [0.5, 0.5, 0.5], MC); }
  for (let i = 0; i < 9; i++) block(near, 28 + (i % 3) * 7, -118 - Math.floor(i / 3) * 6, 6.1, 2.44, -13 + (i % 2) * 90, 2.6, [[0.45, 0.2, 0.08], [0.10, 0.16, 0.26], [0.42, 0.42, 0.42]][i % 3], [0.65, 0.2, 1]);
  // Site walls: concrete blast wall beside the pad and farm, dark screen wall along the highway.
  wall(near, [[94.2, -41.4], [56.2, -51], [21.6, -59.9], [16.6, -63.6]], 5.5, 0.8, CONC, MC); wall(far, [[290.3, -10.3], [144.2, -43.9]], 5.5, 0.8, CONC, MC);
  wall(far, [[4, -160], [60, -152], [118, -138], [218, -114], [330, -88], [398, -72]], 3.6, 0.3, DK, [0.6, 0.3, 0.7]); wall(near, [[-34, -159.5], [-78, -157], [-57, -18]], 2.4, 0.2, DK, [0.6, 0.3, 0.7]);
  // Low kerb round the pad and the retaining edge below it.
  { const k = [...PLOT, PLOT[0]]; wall(far, k, 1.7, 0.5, CONC.map((v) => v * 0.9), MC, G - 1.4); for (let i = 1; i < 9; i++) wall(near, [k[i], k[i + 1]], 0.5, 0.42, CONC, MC); wall(far, [...VISITOR, VISITOR[0]], 1.5, 0.4, CONC, MC, G - 1.35); }
  clutter(near, gear, mulberry32(58));
  hopper(near, 64.1, -204);
  // Light masts and a few pickup trucks.
  for (const [x, z] of [[-48, 2], [-28, 58], [44, 32], [30, -66], [110, -30], [150, -30], [250, -10], [320, -80], [420, 20], [-60, -100], [10, -130]]) { const b = x < 110 ? near : far; b.rod(V(x, G, z), V(x, G + 22, z), 0.2, PIPE, MP, 0.11); b.box(null, x, G + 22, z, 2.8, 0.14, 0.3, PIPE, MP); for (const s of [-1.1, -0.4, 0.4, 1.1]) b.box(null, x + s, G + 21.8, z + 0.1, 0.5, 0.36, 0.3, [0.6, 0.6, 0.58], MD, 0.5); }
  // Pickup truck: side profile with wheel arches, glazed cab, open bed.
  const prof = (() => { const h = new THREE.Shape(); h.moveTo(-2.8, 0.5); for (const u of [-1.75, 1.8]) { h.lineTo(u - 0.5, 0.42); h.absarc(u, 0.42, 0.5, Math.PI, 0, true); } h.lineTo(2.78, 0.46); h.lineTo(2.82, 0.92); h.quadraticCurveTo(2.75, 1.08, 2.5, 1.12); h.lineTo(1.35, 1.2); h.lineTo(-0.95, 1.2); h.lineTo(-2.8, 1.16); h.closePath(); return new THREE.ExtrudeGeometry(h, { depth: 1.78, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.08, bevelSegments: 3, curveSegments: 10 }).translate(0, 0, -0.89); })();
  const cabin = (inset) => { const h = new THREE.Shape([[1.38, 1.18], [0.55, 1.78], [-0.62, 1.8], [-0.92, 1.18]].map((p) => new THREE.Vector2(...p))), g = new THREE.ExtrudeGeometry(h, { depth: 1.66, bevelEnabled: true, bevelSize: 0.04, bevelThickness: 0.06, bevelSegments: 3 }).translate(0, 0, -0.83), p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) * (1 - 0.2 * Math.max(0, p.getY(i) - 1.18)) * inset); g.computeVertexNormals(); return g; }, cab = cabin(1);
  const truck = (b, x, z, a, c) => { const f = new THREE.Matrix4().makeRotationY(a).setPosition(x, G, z), M = [0.26, 0.15, 0.3], K = [0.018, 0.02, 0.024], W = [0.08, 0, 0];
    b.add(prof, f, c, M); b.add(cab, f, K, W); b.box(f, -0.04, 1.835, 0, 1.2, 0.05, 1.5, c, M); for (const s of [-1, 1]) { for (const [u0, y0, u1, y1] of [[1.36, 1.2, 0.56, 1.8], [-0.9, 1.2, -0.63, 1.8], [0.2, 1.2, 0.16, 1.8]]) b.rib(V(u0, y0, s * 0.9).applyMatrix4(f), V(u1, y1, s * 0.79).applyMatrix4(f), 0.045, c, M); b.box(f, 0.95, 1.28, s * 1.04, 0.14, 0.18, 0.22, K, M); b.box(f, 2.84, 0.84, s * 0.68, 0.05, 0.2, 0.36, [0.8, 0.8, 0.78], [0.1, 0, 0]); b.box(f, -2.86, 0.92, s * 0.8, 0.04, 0.34, 0.16, [0.35, 0.01, 0.01], [0.15, 0, 0]); }
    b.box(f, -1.86, 1.2, 0, 1.75, 0.03, 1.5, K, [0.9, 0, 0]); b.box(f, 2.86, 0.62, 0, 0.1, 0.2, 1.7, [0.4, 0.4, 0.4], MP); b.box(f, 2.85, 0.86, 0, 0.05, 0.26, 0.96, K, M);
    for (const u of [-1.75, 1.8]) for (const s of [-0.84, 0.84]) { const w = f.clone().multiply(mat(u, 0.42, s, 1, 1, 1, Math.PI / 2)); b.add(new THREE.CylinderGeometry(0.42, 0.42, 0.26, 26), w, [0.018, 0.018, 0.018], [0.9, 0, 0.3]); b.add(new THREE.CylinderGeometry(0.25, 0.25, 0.28, 18), w, [0.4, 0.4, 0.41], [0.35, 0.8, 0.2]); } };
  const paint = [[0.62, 0.62, 0.61], [0.05, 0.05, 0.055], [0.30, 0.31, 0.32], [0.20, 0.03, 0.025], [0.045, 0.06, 0.10]];
  for (let i = 0; i < 26; i++) truck(gear, -46 + (i % 2) * 11 + rng(), -128 + Math.floor(i / 2) * 3.3, 0.12 + (rng() > 0.5 ? Math.PI : 0), paint[Math.floor(rng() * 5)]);
  truck(gear, 12, 47, 0.6, paint[0]); truck(gear, -18, 40, 2.2, paint[1]); truck(gear, 52, -28, -0.23, paint[2]); for (const [x, z, a, k] of [[62, 11, 0.5, 0], [65, 8, 0.5, 3], [84, -10, 2.7, 0], [88, -24, -0.2, 1], [-32, -66, 1.3, 2], [30, 36, 2.4, 4], [102, -18, 0.1, 2], [132, -26, 2.9, 0]]) truck(gear, x, z, a, paint[k]);
  const mk = (g) => { const o = new THREE.Mesh(g, material); o.castShadow = o.receiveShadow = true; o.userData.far = true; group.add(o); return o; };
  mk(near.build()); mk(far.build()); group.userData.gear = mk(gear.build());
  // Tower 1 at Pad 1, 340 m east. It reuses the Pad 2 tower; its own mount is not modelled.
  const t1 = mk(towerGeo); t1.position.set(330, 0, 70.3); t1.rotation.y = (90 - (123.2 - 88.7)) * Math.PI / 180;
  // Its catch arms rest low, and a lattice-boom crane works beside it (Flight 16 ground cameras).
  if (towerGeo.userData.arm) { const f = V(-0.45, 0, 0.89); for (const s of [1, -1]) { const a = mk(towerGeo.userData.arm(s)); a.scale.x = 0.78; a.position.set(330 + f.x * 10.4, G + 24, 70.3 + f.z * 10.4).add(V(f.z, 0, -f.x).multiplyScalar(s * 7.3)); a.rotation.y = Math.atan2(-f.z, f.x) + s * 0.25; } }
  { const c = new Builder(), tan = [0.42, 0.27, 0.11], mt = [0.6, 0.2, 0.5], foot = V(338, G + 2.6, 128), tip = V(352, G + 47, 131), ax = tip.clone().sub(foot), u = V(0, 0, 1), w = ax.clone().normalize().cross(u).normalize();
    const at = (k, a, d) => foot.clone().addScaledVector(ax, k).addScaledVector(u, a * 1.7).addScaledVector(w, d * 1.7), C = [[-1, -1], [1, -1], [1, 1], [-1, 1]], n = 18;
    for (const [a, d] of C) c.rod(at(0, a, d), at(1, a * 0.4, d * 0.4), 0.26, tan, mt);
    for (let i = 0; i < n; i++) for (let j = 0; j < 4; j++) { const p = C[j], q = C[(j + 1) % 4]; c.rib(at(i / n, p[0], p[1]), at((i + 1) / n, q[0], q[1]), 0.16, tan, mt); }
    c.box(null, 336, G + 2.8, 128, 9, 3.0, 4.4, tan, mt); for (const z of [-3.2, 3.2]) c.box(null, 338, G + 0.75, 128 + z, 10.5, 1.5, 1.3, [0.05, 0.05, 0.05], [0.9, 0, 0.4]);
    c.rib(tip, V(331, G + 9, 127), 0.05, [0.1, 0.1, 0.1], [0.6, 0.4, 0]); c.rib(tip, V(335, G + 14, 84), 0.3, [0.1, 0.1, 0.1], [0.6, 0.4, 0]); mk(c.build()); }
  return group;
}

/** Salt-marsh shrubs and grass on the mapped scrub areas near the pad. */
export function buildScrub(map, uniforms, groundY, share = 1) {
  const rng = mulberry32(77), leaf = (n, h, w, spread, lean) => { const p = [], nn = [], c = []; for (let i = 0; i < n; i++) { const a = rng() * 6.283, r = Math.sqrt(rng()) * spread, x = Math.cos(a) * r, z = Math.sin(a) * r, l = lean * (0.4 + rng()), hh = h * (0.5 + rng() * 0.7) * (1 - 0.4 * r / spread), t = rng() * 6.283, dx = Math.cos(t) * w, dz = Math.sin(t) * w, y0 = lean > 0.6 ? hh * 0.35 * rng() : 0; p.push(x - dx, y0, z - dz, x + dx, y0, z + dz, x + Math.cos(a) * l * hh, y0 + hh, z + Math.sin(a) * l * hh); for (let k = 0; k < 3; k++) { const o = V(Math.cos(a) * 0.5, 1, Math.sin(a) * 0.5).normalize(); nn.push(o.x, o.y, o.z); const s = (k === 2 ? 1.25 : 0.45) * (0.75 + rng() * 0.5); c.push(s, s, s); } } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nn, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); return g; };
  const group = new THREE.Group(), m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0, side: THREE.DoubleSide });
  const make = (geo, count, R, size, tint) => {
    const all = [], q = new THREE.Quaternion(), col = new THREE.Color(); let k = 0;
    for (let i = 0; i < count * 40 && k < count; i++) { const a = rng() * 6.283, r = 45 + (R - 45) * Math.pow(rng(), 0.8), x = Math.cos(a) * r + 15, z = Math.sin(a) * r + 20; if (map.scrub(x, z) < 0.55 || map.solid(x, z)) continue; const s = size * (0.5 + rng() * 0.9); q.setFromAxisAngle(V(0, 1, 0), rng() * 6.283); all.push([Math.floor((a / 6.283) * 12) % 12, new THREE.Matrix4().compose(V(x, groundY - 0.04, z), q, V(s, s * (0.7 + rng() * 0.5), s)), tint(col, rng) ?? col.clone()]); k++; }
    all.length = Math.round(k * share); // twelve sectors round the pad, so that plants outside the view are not drawn
    for (let w = 0; w < 12; w++) { const l = all.filter((x) => x[0] === w); if (!l.length) continue; const o = new THREE.InstancedMesh(geo, m, l.length); l.forEach((x, i) => { o.setMatrixAt(i, x[1]); o.setColorAt(i, x[2]); });
      o.computeBoundingSphere(); o.receiveShadow = true; o.castShadow = false; o.userData.far = true; group.add(o); }
  };
  make(leaf(40, 0.62, 0.028, 0.5, 0.45), 9500, 300, 1.0, (c, r) => { const t = r(); c.setRGB(0.19 + t * 0.13, 0.155 + t * 0.08, 0.07 + t * 0.03); });
  make(leaf(210, 0.55, 0.10, 0.85, 0.75), 1900, 420, 1.05, (c, r) => { const t = r(); c.setRGB(0.10 + t * 0.07, 0.10 + t * 0.05, 0.048); });
  return group;
}
