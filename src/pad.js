import * as THREE from 'three';
import { Builder, V, mat, mulberry32 } from './geo.js';
import { parts } from './materials.js';
import { GROUND_Y as G, DECK_Y as D, PAD, headingToYaw } from './frame.js';

/* Pad 2 at Starbase. Local axes: x = along the flame trench (heading 123), z = away from the tower.
   Tower position, trench outline and tower size are survey values from OpenStreetMap. */
export const TOWER = { x: -20.0, z: -24.7, half: 5.8, top: G + 147 };
const GREY = [0.175, 0.188, 0.205], MG = [0.55, 0.25, 0.9], CLAD = [0.215, 0.225, 0.235], MC = [0.46, 0.75, 0.9], INK = [0.030, 0.034, 0.041], MI = [0.42, 0.15, 0.35];
const TAN = [0.315, 0.272, 0.212], MT = [0.78, 0.12, 0.85], RUST = [0.105, 0.066, 0.045], MR = [0.85, 0.1, 0.4], GALV = [0.36, 0.375, 0.39], MV = [0.5, 0.6, 0.6], BLK = [0.02, 0.02, 0.022], MB = [0.6, 0.1, 0.3], HOOD = [0.42, 0.455, 0.46], MH = [0.5, 0.2, 0.7];

/** Panelled face between four corners (a-b lower edge, d-c upper edge), seen counterclockwise. */
export function panels(b, a, bb, c, d, nu, nv, col, dat, rng, { gap = 0.035, rib = 0, skip = null, vary = 0.22, us = null } = {}) {
  const U = us || Array.from({ length: nu + 1 }, (_, i) => i / nu), P = (u, v) => a.clone().lerp(bb, u).lerp(d.clone().lerp(c, u), v);
  const n = bb.clone().sub(a).cross(d.clone().sub(a)).normalize(), w = Math.max(a.distanceTo(bb), d.distanceTo(c)), h = a.distanceTo(d);
  if (h < 0.06 || w < 0.06) return;
  const tri = (p, q, r, co) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([...p.toArray(), ...q.toArray(), ...r.toArray()], 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute([...n.toArray(), ...n.toArray(), ...n.toArray()], 3)); b.add(g, null, co, dat); };
  const quad = (p, q, r, s, co) => { tri(p, q, r, co); tri(p, r, s, co); };
  const back = n.clone().multiplyScalar(-0.02);
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
    if (skip && skip(i, j)) continue;
    const u0 = U[i], u1 = U[i + 1], v0 = j / nv, v1 = (j + 1) / nv, gu = gap / w, gv = gap / h, k = 1 - vary / 2 + rng() * vary, t = (rng() - 0.5) * 0.05;
    quad(...[[u0, v0], [u1, v0], [u1, v1], [u0, v1]].map(([u, v]) => P(u, v).add(back)), col.map((x) => x * 0.3));
    quad(P(u0 + gu, v0 + gv), P(u1 - gu, v0 + gv), P(u1 - gu, v1 - gv), P(u0 + gu, v1 - gv), [col[0] * (k + t), col[1] * k, col[2] * (k - t)]);
    if (rib && i) b.rib(P(u0, v0).addScaledVector(n, rib * 0.5), P(u0, v1).addScaledVector(n, rib * 0.5), rib, col.map((x) => x * 0.8), dat);
  }
}
const bar = (b, p, q, s, col, dat, s2 = s) => { // rectangular beam between two points
  const d = V().subVectors(q, p), L = d.length(), y = d.normalize(), up = Math.abs(y.y) > 0.99 ? V(1, 0, 0) : V(0, 1, 0), x = V().crossVectors(up, y).normalize(), z = V().crossVectors(x, y);
  b.box(new THREE.Matrix4().makeBasis(x, y, z).setPosition(p.clone().add(q).multiplyScalar(0.5)), 0, 0, 0, s, L, s2, col, dat);
};
function rail(b, pts, h = 1.1, col = GALV, step = 1.8) {
  for (let i = 0; i < pts.length - 1; i++) {
    const p = pts[i], q = pts[i + 1], L = p.distanceTo(q), n = Math.max(1, Math.round(L / step)), up = (v, y) => v.clone().add(V(0, y, 0));
    for (const y of [h, h * 0.5]) b.rib(up(p, y), up(q, y), 0.028, col, MV);
    for (let k = 0; k <= n; k++) { const m = p.clone().lerp(q, k / n); b.rib(m, up(m, h), 0.026, col, MV); }
  }
}

/** Integration tower, around its own centre. */
export function towerGeometry() {
  const b = new Builder(), rng = mulberry32(3), H = TOWER.half, c = H - 0.75, base = G + 12, BAY = 9.05, N = 14, topY = base + BAY * N, clad = 5;
  // Speed-core base: a solid steel-faced block with sloped blast skirts on the two back sides.
  const B = 6.3, q = (x0, z0, x1, z1, y0, y1, nu, nv, o = 0) => panels(b, V(x0, y0, z0), V(x1, y0, z1), V(x1, y1, z1), V(x0, y1, z0), nu, nv, TAN.map((t) => t * 0.8), MT, rng);
  q(-B, B, B, B, G, base, 3, 5); q(B, B, B, -B, G, base, 3, 5); q(B, -B, -B, -B, G + 10.4, base, 3, 1); q(-B, -B, -B, B, G + 10.4, base, 3, 1);
  { const o = B + 5.7, y1 = G + 10.4;
    panels(b, V(B, G, -o), V(-o, G, -o), V(-B, y1, -B), V(B, y1, -B), 5, 4, TAN, MT, rng); panels(b, V(-o, G, -o), V(-o, G, B), V(-B, y1, B), V(-B, y1, -B), 5, 4, TAN, MT, rng);
    panels(b, V(B, G, -B), V(B, G, -o), V(B, y1, -B + 0.01), V(B, y1, -B), 2, 3, TAN, MT, rng); panels(b, V(-o, G, B), V(-B, G, B), V(-B, y1, B), V(-B - 0.01, y1, B), 2, 3, TAN, MT, rng); }
  b.box(null, 0, base + 0.05, 0, 2 * B, 0.1, 2 * B, TAN, MT);
  // Rain and blast lip where the cladding meets the base.
  b.box(null, 0, base + 0.25, H + 0.62, 2 * H + 0.6, 0.12, 0.9, HOOD, MH, 0.5); b.box(null, H + 0.62, base + 0.25, 0, 0.9, 0.12, 2 * H + 0.6, HOOD, MH, 0, 0, -0.5);
  // Box columns with splice plates.
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    b.box(null, sx * c, (base + topY + 1) / 2, sz * c, 1.5, topY - base + 1, 1.5, GREY, MG);
    for (let k = 1; k < N; k++) b.box(null, sx * c, base + k * BAY + 1.3, sz * c, 1.56, 0.5, 1.56, GREY.map((v) => v * 0.86), MG);
  }
  const faces = [[0, 1], [1, 0], [0, -1], [-1, 0]]; // outward normals: +z, +x (pad side), -z, -x
  faces.forEach(([nx, nz], f) => {
    const P = (s, y, o = 0) => V(nx * (c + o) + nz * s, y, nz * (c + o) - nx * s), start = f < 2 ? clad : 0;
    for (let k = start; k <= N; k++) bar(b, P(-c, base + k * BAY), P(c, base + k * BAY), 0.55, GREY, MG, 0.75);
    for (let k = start; k < N; k++) {
      const y0 = base + k * BAY + 0.3, y1 = y0 + BAY - 0.6, ym = (y0 + y1) / 2, e = c - 0.7;
      for (const s of [-1, 1]) {
        bar(b, P(s * e, y0, 0.08), P(0, ym, 0.08), 0.42, GREY, MG); bar(b, P(s * e, y1, 0.08), P(0, ym, 0.08), 0.42, GREY, MG);
        bar(b, P(0, ym), P(s * e, ym), 0.26, GREY, MG);
        for (const [y, g] of [[y0, 1], [y1, -1]]) b.box(new THREE.Matrix4().makeBasis(V(nz, 0, -nx), V(0, 1, 0), V(nx, 0, nz)).setPosition(P(s * (e - 0.25), y + g * 0.28, 0.08)), 0, 0, 0, 1.5, 1.15, 0.5, GREY.map((v) => v * 0.93), MG, 0, 0, s * g * -0.55);
      }
      b.box(new THREE.Matrix4().makeBasis(V(nz, 0, -nx), V(0, 1, 0), V(nx, 0, nz)).setPosition(P(0, ym, 0.08)), 0, 0, 0, 1.35, 1.35, 0.5, GREY.map((v) => v * 0.93), MG, 0, 0, Math.PI / 4);
    }
    if (f < 2) { // stainless blast cladding, plate by plate
      const rows = 8, rh = BAY * clad / rows, w = 2 * H - 0.5;
      for (let r = 0; r < rows; r++) {
        const y0 = base + r * rh, a = P(-w / 2, y0, 0.9), d = P(w / 2, y0, 0.9);
        panels(b, a, d, d.clone().setY(y0 + rh), a.clone().setY(y0 + rh), 9, 1, CLAD, MC, rng, { vary: 0.42, gap: 0.02 });
        for (let i = 0; i < 26; i++) b.box(new THREE.Matrix4().makeBasis(V(nz, 0, -nx), V(0, 1, 0), V(nx, 0, nz)).setPosition(P((i / 25 - 0.5) * (w - 0.8), y0, 0.95)), 0, 0, 0, 0.17, 0.3 + (i % 3 ? 0 : 0.22), 0.1, BLK, MB);
      }
      b.box(null, nx * (H - 0.1), base + BAY * clad + 0.1, nz * (H - 0.1), nz ? w : 0.8, 0.25, nx ? w : 0.8, GREY, MG);
    }
  });
  // Rusted carriage rails on three columns.
  for (const [x, z, nx, nz] of [[-H + 0.45, H, 0, 1], [H - 0.45, H, 0, 1], [H, H - 0.45, 1, 0], [H, -H + 0.45, 1, 0]]) {
    b.box(null, x + nx * 0.24, (base + topY) / 2, z + nz * 0.24, nx ? 0.4 : 0.42, topY - base, nz ? 0.4 : 0.42, RUST, MR);
    for (let y = base; y < topY; y += 2.2) b.box(null, x + nx * 0.3, y, z + nz * 0.3, nx ? 0.36 : 0.52, 0.16, nz ? 0.36 : 0.52, RUST.map((v) => v * 0.6), MR);
  }
  // Floors, stairs, lift shaft and risers inside the lattice.
  for (let k = 0; k <= N; k++) {
    const y = base + k * BAY;
    b.box(null, -1.4, y + 0.02, 0, 6.6, 0.1, 9, [0.2, 0.2, 0.2], MG); b.box(null, 3.4, y + 0.02, -2.4, 3.2, 0.1, 4.4, [0.2, 0.2, 0.2], MG);
    for (const z of [-3, 0, 3]) bar(b, V(-c, y - 0.2, z), V(c, y - 0.2, z), 0.24, GREY, MG, 0.36);
    if (k >= clad) rail(b, [V(-4.6, y, -4.4), V(4.6, y, -4.4)]), rail(b, [V(-4.6, y, 4.3), V(1.8, y, 4.3), V(1.8, y, -0.2), V(4.8, y, -0.2)]), rail(b, [V(-4.6, y, -4.3), V(-4.6, y, 4.3)]);
    if (k < N) { const ym = y + BAY / 2, s = 0.34; // switchback stair
      for (const z of [-0.45, 0.45]) { bar(b, V(-3.6, y, 2 + z), V(1.2, ym, 2 + z), 0.07, GALV, MV, 0.26); bar(b, V(1.2, ym, 3.3 + z), V(-3.6, y + BAY, 3.3 + z), 0.07, GALV, MV, 0.26); }
      for (let i = 0; i < 15; i++) { const t = (i + 0.5) / 15; b.box(null, -3.6 + 4.8 * t, y + BAY / 2 * t, 2, s, 0.05, 0.9, GALV, MV); b.box(null, 1.2 - 4.8 * t, ym + BAY / 2 * t, 3.3, s, 0.05, 0.9, GALV, MV); }
      b.box(null, 1.7, ym, 2.65, 1.1, 0.08, 2.2, GALV, MV); }
  }
  for (const [x, z] of [[-3.7, -3.8], [-1.6, -3.8], [-3.7, -1.7], [-1.6, -1.7]]) bar(b, V(x, base, z), V(x, topY + 2, z), 0.2, GALV, MV);
  for (let y = base + 2; y < topY; y += 2.2) for (const [p, q] of [[[-3.7, -3.8], [-1.6, -3.8]], [[-1.6, -3.8], [-1.6, -1.7]], [[-3.7, -1.7], [-1.6, -1.7]]]) b.rib(V(p[0], y, p[1]), V(q[0], y, q[1]), 0.05, GALV, MV);
  const sqdY = 75.3; // propellant risers stop at the ship fuel arm; vents and power go on up
  for (const [x, z, r, t, cc] of [[-4.0, 5.0, 0.32, sqdY, [0.72, 0.71, 0.68]], [-3.2, 5.0, 0.24, sqdY - 3, [0.72, 0.71, 0.68]], [2.6, -4.9, 0.2, topY, GALV], [3.2, -4.9, 0.14, topY, GALV], [3.7, -4.9, 0.1, topY, BLK], [-5.0, -2.6, 0.16, topY, GALV], [-5.0, -2.0, 0.12, topY, [0.55, 0.52, 0.46]], [-5.0, 1.2, 0.2, sqdY, GALV]]) {
    b.rod(V(x, base, z), V(x, t, z), r, cc, [0.4, 0.3, 0.6]);
    for (let y = base + 4.4; y < t; y += BAY / 2) b.add(new THREE.CylinderGeometry(r * 1.35, r * 1.35, 0.14, 14), mat(x, y, z), GALV, MV);
  }
  for (const x of [1.2, 1.7]) b.box(null, x, (base + topY) / 2, -4.95, 0.42, topY - base, 0.1, BLK, MB); // cable trays
  // Crown: clad roof house over the hoist sheaves, with masts and lights.
  { const y0 = topY, y1 = TOWER.top - 1.6, w = H + 0.35, dk = [0.15, 0.155, 0.165];
    b.box(null, 0, y0 + 0.6, 0, 2 * w, 0.5, 2 * w, GREY, MG);
    for (const [nx, nz] of faces) { const P = (s, y) => V(nx * w + nz * s, y, nz * w - nx * s); panels(b, P(-w, y0 + 1.9), P(w, y0 + 1.9), P(w, y1), P(-w, y1), 11, 2, dk, [0.5, 0.6, 0.6], rng, { rib: 0.05 }); for (let s = -w; s <= w + 0.01; s += w / 3) bar(b, P(s, y0 + 0.8), P(s, y0 + 2), 0.25, GREY, MG); }
    b.box(null, 0, y1 + 0.1, 0, 2 * w + 0.5, 0.2, 2 * w + 0.5, dk, [0.5, 0.6, 0.6]); rail(b, [V(-w, y1 + 0.2, -w), V(w, y1 + 0.2, -w), V(w, y1 + 0.2, w), V(-w, y1 + 0.2, w), V(-w, y1 + 0.2, -w)]);
    for (const [x, z, h] of [[-w, -w, 1.4], [w, -w, 1.4], [-w, w, 1.4], [w, w, 1.4], [0, -w, 0.8]]) b.rod(V(x, y1, z), V(x, TOWER.top + h * 2, z), 0.05, GALV, MV);
    const f = V(1, 0, 1).normalize(); // hoist sheave beams over the front corner
    for (const s of [-1.1, 1.1]) { const side = V(f.z, 0, -f.x).multiplyScalar(s); bar(b, V(0, y0 + 1.4, 0).add(side), f.clone().multiplyScalar(11.4).setY(y0 + 1.4).add(side), 0.7, INK, MI, 1.2); }
    for (const t of [9.6, 10.7]) b.add(new THREE.CylinderGeometry(0.85, 0.85, 1.7, 28), new THREE.Matrix4().makeBasis(f, V(f.z, 0, -f.x), V(0, 1, 0)).setPosition(f.clone().multiplyScalar(t).setY(y0 + 1.3)), [0.12, 0.12, 0.12], MV); }
  return b.build();
}

/** One catch arm. Pivot at the origin, arm along +x; side = +1 or -1 puts the catch rail on that z side. */
function armGeometry(side) {
  const b = new Builder(), L = 27, W = 1.3, d1 = 6.8, d2 = 14.2, r = 0.42, xs = [0, 6.2, 12.4, 18.6, 24.8];
  const tube = (p, q, rr) => b.rod(p, q, rr, INK, MI);
  for (const z of [-W, W]) {
    tube(V(0, 0, z), V(L, 0, z), r); tube(V(7.6, -d1, z), V(24.8, -d1, z), r * 1.02); tube(V(7.6, -d1, z), V(0, -d2 + 0.6, z), r * 1.05); tube(V(0, 0.4, z), V(0, -d2, z), 0.5);
    b.add(new THREE.SphereGeometry(r * 1.02, 18, 12), mat(7.6, -d1, z), INK, MI);
    for (let i = 1; i < xs.length; i++) { const y = i === 1 ? -d1 - 0.7 : -d1; tube(V(xs[i], 0, z), V(xs[i], i === 1 ? -8.0 : y, z), 0.3); tube(V(xs[i - 1], i % 2 ? (i === 1 ? -0.2 : 0) : (i === 2 ? -8 : -d1), z), V(xs[i], i % 2 ? (i === 1 ? -7.9 : -d1) : 0, z), 0.32); }
    tube(V(L - 0.4, 0, z), V(24.8, -d1, z), 0.3); tube(V(0, -7.2, z), V(6.2, 0, z), 0.3); tube(V(0, -7.4, z), V(6.0, -8.3, z), 0.26);
    for (const x of [xs[4], 7.6]) b.add(new THREE.CylinderGeometry(r * 1.15, r * 1.15, 0.2, 20), mat(x === 7.6 ? 7.6 : 25.2, -d1, z, 1, 1, 1, 0, 0, Math.PI / 2), INK, MI);
  }
  for (const x of [...xs, L - 0.2]) { tube(V(x, 0, -W), V(x, 0, W), 0.24); if (x > 5) tube(V(Math.min(x, 24.8), x < 7 ? -8.1 : -d1, -W), V(Math.min(x, 24.8), x < 7 ? -8.1 : -d1, W), 0.24); }
  for (let i = 1; i < xs.length; i++) { tube(V(xs[i - 1], 0, -W), V(xs[i], 0, W), 0.16); if (i > 1) tube(V(xs[i - 1], -d1, W), V(xs[i], -d1, -W), 0.16); }
  for (const y of [-3.4, -7.4, -11, -d2 + 0.2]) tube(V(0, y, -W), V(0, y, W), 0.3);
  // Catch rail: a box beam on shock absorbers along the inner top edge.
  const z = side * (W + 0.62);
  b.box(null, 17.6, 0.55, z, 18.4, 0.72, 0.62, [0.11, 0.12, 0.135], [0.45, 0.4, 0.6]); b.box(null, 17.6, 0.95, z, 18.4, 0.09, 0.74, [0.30, 0.29, 0.28], [0.4, 0.9, 0.8]);
  for (let x = 9; x < 27; x += 1.45) { b.box(null, x, 0.1, z - side * 0.22, 0.2, 0.7, 0.9, INK, MI); b.rod(V(x, -0.55, z), V(x, 0.3, z), 0.13, GALV, MV); }
  b.box(null, 26.95, 0.55, z, 0.14, 1.0, 0.9, INK, MI);
  for (let x = 20.6; x < 26.2; x += 0.42) b.box(null, x, 1.12, z, 0.3, 0.28, 0.5, BLK, MB); // cable carriers on the rail
  // Walkway and handrail on the outer side, ladders, camera masts.
  const oz = -side * (W + 0.55); b.box(null, 13, 0.36, oz, 25.5, 0.07, 0.95, [0.16, 0.165, 0.17], MG); rail(b, [V(0.4, 0.4, oz - side * 0.45), V(25.7, 0.4, oz - side * 0.45)]);
  for (const x of [8.2, 14.2, 21.4]) { for (const s of [-0.23, 0.23]) b.rib(V(x + s, 0.3, -side * (W + 0.5)), V(x + s, -d1 + 0.2, -side * (W + 0.5)), 0.03, [0.42, 0.33, 0.08], MV); for (let y = -d1 + 0.4; y < 0.2; y += 0.34) b.rib(V(x - 0.23, y, -side * (W + 0.5)), V(x + 0.23, y, -side * (W + 0.5)), 0.018, [0.42, 0.33, 0.08], MV); }
  for (const x of [4, 15.5]) { b.rod(V(x, 0.4, oz), V(x, 3.1, oz), 0.06, GALV, MV); b.box(null, x + 0.1, 3.2, oz, 0.5, 0.26, 0.3, [0.6, 0.6, 0.6], MB); }
  // Vehicle stabiliser hanging from the lower chord.
  for (const x of [22.4]) { const sz = side * W; b.box(null, x, -d1 - 2.0, sz, 0.42, 3.9, 0.42, INK, MI); b.rod(V(x - 4.6, -d1 - 0.2, sz), V(x - 0.1, -d1 - 3.4, sz), 0.15, INK, MI); b.box(null, x, -d1 - 1.7, sz + side * 0.3, 0.34, 1.5, 0.3, GALV, MV); b.box(null, x, -d1 - 4.0, sz + side * 0.3, 0.9, 0.3, 0.7, [0.5, 0.5, 0.5], MB); }
  // Electromechanical swing actuator.
  b.rod(V(0.9, -4.8, side * 0.3), V(5.6, -4.8, side * 0.3), 0.24, [0.6, 0.6, 0.585], [0.4, 0.2, 0.5]); b.add(new THREE.CylinderGeometry(0.62, 0.62, 1.2, 8), mat(0.9, -4.8, side * 0.3, 1, 1, 1, 0, 0, Math.PI / 2), [0.62, 0.62, 0.6], [0.4, 0.1, 0.5]);
  return b.build();
}

/** Carriage that rides the tower's front corner. Tower-centred axes, y = 0 at the arm top chord. */
function carriageGeometry(piv) {
  const b = new Builder(), H = TOWER.half + 0.75, f = V(1, 0, 1).normalize(), tube = (p, q, r) => b.rod(p, q, r, INK, MI);
  for (const s of [-1, 1]) {
    const far = s > 0 ? V(H, 0, -H + 0.6) : V(-H + 0.6, 0, H), near = s > 0 ? V(H + 0.3, 0, H - 0.8) : V(H - 0.8, 0, H + 0.3), P = piv[s > 0 ? 0 : 1], at = (p, y) => p.clone().setY(y);
    for (const y of [0.2, -2.2, -13.6, -11.4]) { tube(at(far, y), at(near, y), 0.27); tube(at(near, y), at(P, y), 0.34); }
    for (const [y0, y1] of [[0.2, -2.2], [-13.6, -11.4]]) for (let i = 0; i < 6; i++) { const a = far.clone().lerp(near, i / 6), c = far.clone().lerp(near, (i + 1) / 6); tube(at(a, i % 2 ? y0 : y1), at(c, i % 2 ? y1 : y0), 0.12); tube(at(a, y0), at(a, y1), 0.12); }
    tube(at(near, 0.6), at(near, -14), 0.42); tube(at(far, 0.4), at(far, -2.4), 0.3); tube(at(far, -11.2), at(far, -13.8), 0.3);
    tube(at(near, -2.2), at(P, -7), 0.24); tube(at(near, -11.4), at(P, -7), 0.24);
    for (const y of [-1, -12.5]) { b.box(null, far.x, y, far.z, 1.1, 1.5, 1.1, INK, MI); b.add(new THREE.CylinderGeometry(0.42, 0.42, 0.5, 20), new THREE.Matrix4().makeBasis(s > 0 ? V(0, 0, 1) : V(-1, 0, 0), s > 0 ? V(1, 0, 0) : V(0, 0, 1), V(0, 1, 0)).setPosition(at(far, y - 1)), [0.2, 0.2, 0.2], MV); }
    const o = s > 0 ? V(0.9, 0, 0) : V(0, 0, 0.9), w0 = at(far, 0.5).add(o), w1 = at(near, 0.5).add(o); // service walkway
    b.box(new THREE.Matrix4().setPosition(w0.clone().add(w1).multiplyScalar(0.5)), 0, 0, 0, s > 0 ? 1 : w0.distanceTo(w1), 0.08, s > 0 ? w0.distanceTo(w1) : 1, [0.2, 0.2, 0.2], MG); rail(b, [w0.clone().addScaledVector(o, 0.5), w1.clone().addScaledVector(o, 0.5)]);
  }
  for (const y of [0.2, -4.6, -9.4, -13.6]) tube(piv[0].clone().setY(y), piv[1].clone().setY(y), 0.36);
  const [p, q] = piv; for (const [a, c] of [[0.2, -4.6], [-4.6, -9.4], [-9.4, -13.6]]) { const m = p.clone().add(q).multiplyScalar(0.5); tube(p.clone().setY(a), m.clone().setY(c), 0.24); tube(q.clone().setY(a), m.clone().setY(c), 0.24); }
  // Hoist block.
  const hb = f.clone().multiplyScalar(10.2); for (const s of [-0.5, -0.17, 0.17, 0.5]) b.add(new THREE.CylinderGeometry(1.0, 1.0, 0.2, 30), new THREE.Matrix4().makeBasis(f, V(f.z, 0, -f.x), V(0, 1, 0)).setPosition(hb.clone().add(V(f.z, 0, -f.x).multiplyScalar(s)).setY(3.2)), [0.1, 0.1, 0.11], MV);
  for (const s of [-0.7, 0.7]) b.box(new THREE.Matrix4().makeBasis(f, V(0, 1, 0), V(-f.z, 0, f.x)).setPosition(hb.clone().add(V(f.z, 0, -f.x).multiplyScalar(s)).setY(2.4)), 0, 0, 0, 1.5, 4.4, 0.12, INK, MI);
  return b.build();
}

/** Ship fuel (quick-disconnect) arm. Pivot at the origin on the tower corner, arm along +x, y = 0 at the ship's plate. */
function fuelArmGeometry(L) {
  const b = new Builder(), tube = (p, q, r = 0.2) => b.rod(p, q, r, INK, MI), M = 17.2, W = 1.9, top = 1.1, low = -4.6;
  for (const z of [-W, W]) {
    tube(V(0, top, z), V(M, top, z), 0.24); tube(V(0, low, z), V(M, low, z), 0.24); tube(V(0, top + 0.6, z), V(0, -12.4, z), 0.3); tube(V(0, -12, z), V(6.4, low - 2.6, z), 0.26); tube(V(6.4, low - 2.6, z), V(M - 0.5, low, z), 0.22);
    const xs = [0, 4.4, 9, 13.2, M]; for (let i = 0; i < 4; i++) { tube(V(xs[i], top, z), V(xs[i + 1], low, z)); tube(V(xs[i + 1], top, z), V(xs[i + 1], low, z)); }
    tube(V(0, low, z), V(6.4, low - 2.6, z), 0.18); tube(V(4.4, low, z), V(6.4, low - 2.6, z), 0.16); tube(V(9, low, z), V(6.4, low - 2.6, z), 0.18); tube(V(0, -12, z), V(4.4, low, z), 0.18);
    // Tip section
    tube(V(M, top - 0.4, z * 0.85), V(L - 4.4, top - 0.7, z * 0.85), 0.15); tube(V(M, low + 0.6, z * 0.85), V(L - 4.4, low + 1.5, z * 0.85), 0.15);
    for (let i = 0; i < 5; i++) { const x0 = M + (L - 4.4 - M) * i / 5, x1 = M + (L - 4.4 - M) * (i + 1) / 5, y = (x) => low + 0.6 + 0.9 * (x - M) / (L - 4.4 - M), t = (x) => top - 0.4 - 0.3 * (x - M) / (L - 4.4 - M); tube(V(x0, i % 2 ? y(x0) : t(x0), z * 0.85), V(x1, i % 2 ? t(x1) : y(x1), z * 0.85), 0.09); tube(V(x1, y(x1), z * 0.85), V(x1, t(x1), z * 0.85), 0.09); }
    rail(b, [V(0.4, top + 0.25, z * 1.18), V(M, top + 0.25, z * 1.18), V(L - 4.2, top - 0.2, z * 1.1)]);
  }
  for (const x of [0, 4.4, 9, 13.2, M]) for (const y of [top, low]) tube(V(x, y, -W), V(x, y, W), 0.16);
  for (const y of [-7.5, -12]) tube(V(0, y, -W), V(0, y, W), 0.24); tube(V(6.4, low - 2.6, -W), V(6.4, low - 2.6, W), 0.2);
  const deck = [0.33, 0.33, 0.325]; b.box(null, M / 2, top + 0.2, 0, M, 0.1, 2 * W + 0.7, deck, MG); b.box(null, M / 2, low + 0.35, 0, M, 0.1, 2 * W, deck, MG); b.box(null, (M + L - 4.4) / 2, top - 0.3, 0, L - 4.4 - M, 0.1, 2 * W + 0.3, deck, MG, 0, 0, -0.03);
  b.box(null, (M + L - 4.4) / 2, low + 0.7, 0, L - 4.4 - M + 1, 0.14, 2 * W, [0.38, 0.35, 0.30], MT, 0, 0, 0.12);
  // Propellant runs along the arm, valve frames, then flexible hoses to the plate.
  const white = [0.70, 0.69, 0.655], MW = [0.45, 0.1, 0.6];
  for (const [y, z, r] of [[-0.9, -1.1, 0.26], [-1.7, -1.1, 0.2], [-0.9, 1.1, 0.26], [-1.7, 1.0, 0.16], [-2.6, 0.9, 0.1], [-2.6, -0.9, 0.1]]) { b.rod(V(-0.6, y, z), V(L - 5.4, y, z * 0.8), r, r > 0.18 ? white : GALV, MW); for (let x = 1.4; x < L - 6; x += 2.3) b.add(new THREE.CylinderGeometry(r * 1.45, r * 1.45, 0.12, 14), mat(x, y, z, 1, 1, 1, 0, 0, Math.PI / 2), GALV, MV); }
  for (let x = 1.1; x < M; x += 1.1) for (const z of [-1.62, 1.62]) { b.rib(V(x, top, z), V(x, low + 0.4, z), 0.05, GALV, MV); if (Math.round(x / 1.1) % 3) b.box(null, x + 0.5, -0.4 - (Math.round(x * 7) % 4) * 0.6, z, 0.5, 0.55, 0.3, white, MW); }
  for (const [y, z] of [[-1.5, 1.5], [-4.4, 1.5], [-7.3, 1.5]]) b.pipe([V(-0.8, y, z), V(-1.7, y - 0.3, z + 0.7), V(-1.7, y - 1.6, z + 0.7), V(-0.8, y - 2.0, z)], 0.3, white, MW); // expansion loops at the hinge
  // Tip carriage and plate housing.
  const T = L - 4.4; b.box(null, T + 0.4, -0.4, 0, 1.4, 1.6, 2.4, GALV, MV); b.box(null, T + 1.7, -0.3, 0, 1.4, 0.5, 1.5, [0.2, 0.2, 0.2], MV);
  for (const z of [-0.45, 0.45]) { b.rod(V(T + 0.8, 0.5, z), V(L - 0.35, 0.18, z * 0.7), 0.09, GALV, MV); b.rod(V(T + 0.8, -0.7, z), V(L - 0.35, -0.2, z * 0.7), 0.09, GALV, MV); }
  for (let i = 0; i < 5; i++) { const z = (i - 2) * 0.28; b.pipe([V(T - 0.6, -0.6, z * 2), V(T + 1.2, -1.2 - (i % 2) * 0.25, z * 1.4), V(L - 1.3, -0.9, z), V(L - 0.4, -0.05, z * 0.6)], i % 2 ? 0.07 : 0.12, i % 2 ? BLK : white, MW); }
  b.box(null, L - 0.24, 0, 0, 0.36, 1.05, 0.95, GALV, MV); b.box(null, L - 0.5, 0.65, 0, 0.8, 0.1, 1.3, HOOD, MH, 0, 0, -0.25);
  return b.build();
}

/** Launch mount, service bunker and flame trench. */
function mountGeometry() {
  const b = new Builder(), rng = mulberry32(11), T = 9.15, X = 11.8, ZF = 10.9, F = G - 9.2, E = 42, TB = 26;
  const pn = (a, bb, c, d, nu, nv, col = TAN, o = {}) => panels(b, V(...a), V(...bb), V(...c), V(...d), nu, nv, col, MT, rng, o);
  // Service bunker: sloped speed-core walls, raised ribs, two doors in front.
  const us = [0, 0.11, 0.22, 0.4, 0.5, 0.6, 0.78, 0.89, 1], door = (i, j) => (i === 2 || i === 5) && j < 2, nv = 9, h = D - G;
  pn([-10.2, G, 22.2], [10.2, G, 22.2], [9, D, ZF], [-9, D, ZF], 8, nv, TAN, { us, skip: door, rib: 0.07 });
  pn([10.2, G, 22.2], [TB - 0.5, G, 12.6], [X, D, ZF], [9, D, ZF], 6, nv, TAN, { rib: 0.06 }); pn([-TB + 0.5, G, 12.6], [-10.2, G, 22.2], [-9, D, ZF], [-X, D, ZF], 6, nv, TAN, { rib: 0.06 });
  for (const [i, s] of [[2, -1], [5, 1]]) { // door bays
    const y1 = G + h * 2 / nv, k = 2 / nv, L = (v) => 20.4 - 2.4 * v, x0 = -L(0) / 2 + us[i] * L(0), x1 = -L(0) / 2 + us[i + 1] * L(0), z1 = 22.2 - 11.3 * k;
    b.box(null, (x0 + x1) / 2, (G + y1) / 2, z1 - 0.1, x1 - x0, y1 - G, 0.2, [0.33, 0.36, 0.37], MH); b.box(null, (x0 + x1) / 2, G + 1.75, z1 + 0.05, x1 - x0 - 0.7, 3.4, 0.1, [0.40, 0.43, 0.44], MH); b.box(null, (x0 + x1) / 2 + 0.6, G + 1.6, z1 + 0.14, 0.12, 0.35, 0.08, BLK, MB);
    for (const x of [x0, x1]) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([x, G, z1, x, G, 22.2, x, y1, z1], 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute([1, 0, 0, 1, 0, 0, 1, 0, 0], 3)); b.add(g, null, TAN, MT); }
    vent(x0 + 1.2 * 0 + (x1 - x0) / 2 - s * 0.0, y1 + 0.9, z1 - 0.5, 3.3, 1.7, 0);
  }
  function vent(x, y, z, w, d, ry) { // wedge-shaped steel vent hood
    const s = new THREE.Shape([[0, 0], [d, -0.25], [d, 0.12], [0, 1.25]].map((p) => new THREE.Vector2(...p))), g = new THREE.ExtrudeGeometry(s, { depth: w, bevelEnabled: false });
    const m = mat(x, y, z, 1, 1, 1, 0, ry, 0).multiply(mat(-w / 2, 0, 0, 1, 1, 1, 0, -Math.PI / 2, 0)).multiply(mat(0, 0, -w));
    b.add(g, m, HOOD, MH); b.box(mat(x, y, z, 1, 1, 1, 0, ry, 0), 0, -0.1, d - 0.05, w - 0.25, 0.2, 0.1, BLK, MB);
  }
  vent(-4.4, D - 2.6, ZF + 1.1, 1.7, 1.4, 0); vent(5.2, D - 2.6, ZF + 1.1, 1.7, 1.4, 0); vent(14.4, D - 4.4, 12.4, 1.8, 1.4, 0.85); vent(-14.4, D - 4.4, 12.4, 1.8, 1.4, -0.85);
  // Thick wing walls each side of the trench, sloping from the deck to the ground.
  for (const s of [-1, 1]) for (const x of [-1, 1]) {
    const z0 = s * T, z1 = s > 0 ? 12.2 : -(T + 1.7), zt = s > 0 ? ZF : -(T + 1.7), a = [x * TB, G, z0], c = [x * TB, G, z1], d = [x * X, D, zt], e = [x * X, D, z0], f = (s > 0) === (x > 0);
    if (f) pn(a, c.map((v) => v), d, e, 1, 10); else pn(c, a, e, d, 1, 10);
    // Vertical faces: trench side for both, outer side for the tower wall.
    const tri = (z, nrm) => { for (let k = 0; k < 10; k++) { const t0 = k / 10, t1 = (k + 1) / 10, xa = x * (X + (TB - X) * t0), xb = x * (X + (TB - X) * t1), ya = D - h * t0, yb = D - h * t1, q = [[xa, F, z], [xb, F, z], [xb, yb, z], [xa, ya, z]]; if ((x > 0) !== (nrm > 0)) [q[0], q[1], q[2], q[3]] = [q[1], q[0], q[3], q[2]]; if (nrm * s > 0) q.forEach((p) => { p[1] = Math.max(p[1], G); }); pn(...q, 1, 6, TAN.map((v) => v * 0.86)); } };
    tri(z0, -s); if (s < 0) tri(z1, s);
    // Low kerb walls and lower trench walls out to the exits.
    b.box(null, x * (TB + E) / 2, G + 0.35, s * (T + 0.35), E - TB, 0.7, 0.7, TAN, MT);
    const q = [[x * TB, F, z0], [x * E, F, z0], [x * E, G + 0.7, z0], [x * TB, G + 0.7, z0]]; pn(...((x > 0) === (s < 0) ? q : [q[1], q[0], q[3], q[2]]), 7, 4, TAN.map((v) => v * 0.86));
    const w = [[-X * 0, F, z0], [x * X, F, z0], [x * X, D - 3.2, z0], [0, D - 3.2, z0]]; pn(...((x > 0) === (s < 0) ? w : [w[1], w[0], w[3], w[2]]), 4, 9, TAN.map((v) => v * 0.8));
  }
  pn([X, G, -(T + 1.7)], [-X, G, -(T + 1.7)], [-X, D, -(T + 1.7)], [X, D, -(T + 1.7)], 7, 7, TAN);
  // Deck: water-cooled steel plate box with the round opening.
  { const sh = new THREE.Shape([[-X, -(T + 1.7)], [X, -(T + 1.7)], [X, ZF], [-X, ZF]].map(([x, z]) => new THREE.Vector2(x, -z))), hole = new THREE.Path(); hole.absarc(0, 0, 6.55, 0, Math.PI * 2, true); sh.holes.push(hole);
    b.add(new THREE.ExtrudeGeometry(sh, { depth: 3.2, bevelEnabled: false, curveSegments: 80 }), mat(0, D - 3.2, 0, 1, 1, 1, -Math.PI / 2), [0.35, 0.325, 0.285], [0.62, 0.45, 1]);
    for (let i = -5; i <= 5; i++) for (const [z0, z1] of [[-(T + 1.6), -7.4], [7.4, ZF - 0.1]]) b.rib(V(i * 2.2, D + 0.01, z0), V(i * 2.2, D + 0.01, z1), 0.03, TAN.map((v) => v * 0.6), MT);
    for (const x of [-1, 1]) { b.rod(V(x * (X + 0.25), D - 0.95, -T), V(x * (X + 0.25), D - 0.95, T), 0.85, [0.34, 0.315, 0.28], [0.6, 0.4, 1]); // deck water manifold over each trench mouth
      for (let z = -T + 0.9; z < T; z += 1.22) { const s = new THREE.Shape([[0, 0], [1.1, 0], [0, -1.3]].map((p) => new THREE.Vector2(...p))); b.add(new THREE.ExtrudeGeometry(s, { depth: 0.1, bevelEnabled: false }), mat(x * (X - 0.02), D - 1.5, z, x, 1, 1), HOOD, MH); } }
    b.lathe([[6.55, D - 3.2], [6.55, D + 0.02], [6.75, D + 0.14], [7.0, D + 0.02]], 96, null, [0.36, 0.47, 0.43], [0.5, 0.2, 0.9]);
    b.lathe([[6.2, D - 4.4], [6.55, D - 3.2]], 96, null, [0.36, 0.47, 0.43], [0.5, 0.2, 0.9]); for (let k = 0; k < 40; k++) { const a = k * Math.PI / 20; b.rib(V(Math.sin(a) * 6.2, D - 4.4, Math.cos(a) * 6.2), V(Math.sin(a + 0.08) * 6.5, D - 3.3, Math.cos(a + 0.08) * 6.5), 0.06, [0.36, 0.33, 0.2], MT); }
    for (const x of [-1, 1]) for (const z of [-1, 1]) { b.box(null, x * 8.6, (D - 3.2 + F) / 2, z * (T - 0.8), 1.6, D - 3.2 - F, 1.6, TAN.map((v) => v * 0.85), MT); } }
  // Twenty hold-down arms, each under a hinged blast hood.
  for (let k = 0; k < 20; k++) {
    const a = k * Math.PI / 10 + yaw0, f = new THREE.Matrix4().makeRotationY(a), GR = [0.36, 0.47, 0.43], MGr = [0.5, 0.2, 0.7], ST = [0.33, 0.31, 0.29], SD = [0.42, 1, 0.8]; // z = outward
    for (const x of [-0.5, 0.5]) { const s = new THREE.Shape([[6.6, -3.0], [6.6, 0.5], [6.2, 0.62], [5.35, 0.2], [5.1, -0.9], [5.6, -2.2]].map((p) => new THREE.Vector2(...p))); b.add(new THREE.ExtrudeGeometry(s, { depth: 0.09, bevelEnabled: false }), f.clone().multiply(mat(x + 0.045, D - 0.5, 0, 1, 1, 1, 0, -Math.PI / 2, 0)), GR, MGr); }
    b.box(f, 0, D + 0.05, 5.35, 0.62, 0.62, 1.1, ST, SD, 0.35); b.box(f, 0, 2.72, 4.68, 0.4, 0.26, 0.42, ST, SD); b.add(new THREE.CylinderGeometry(0.26, 0.26, 1.2, 20), f.clone().multiply(mat(0, D - 0.35, 5.8, 1, 1, 1, 0, 0, Math.PI / 2)), GALV, MV);
    b.rod(V(0, D - 2.5, 5.9).applyMatrix4(f), V(0, D - 0.4, 5.3).applyMatrix4(f), 0.16, GALV, MV); b.rod(V(0, D - 1.5, 5.6).applyMatrix4(f), V(0, D - 0.4, 5.3).applyMatrix4(f), 0.09, [0.6, 0.6, 0.6], [0.15, 1, 0.1]);
    const hs = new THREE.Shape([[7.35, 0], [5.02, 1.12], [4.92, 1.02], [4.92, 0.62], [5.1, 0.7], [7.1, -0.05]].map((p) => new THREE.Vector2(...p))), v = 0.8 + ((k * 7) % 5) * 0.09;
    b.add(new THREE.ExtrudeGeometry(hs, { depth: 1.36, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 2 }), f.clone().multiply(mat(0.68, D, 0, 1, 1, 1, 0, -Math.PI / 2, 0)), [0.36 * v, 0.35 * v, 0.35 * v], [0.55, 0.5, 1]);
    for (const [x, r] of [[-0.45, 6.6], [0.45, 6.6], [0, 5.5]]) b.add(new THREE.CylinderGeometry(0.06, 0.06, 0.08, 10), f.clone().multiply(mat(x, D + (7.35 - r) * 0.48 + 0.03, r, 1, 1, 1, 0.45)), [0.35, 0.05, 0.04], MB);
  }
  // Two booster fuel hoods at 45 degrees each side of the face away from the tower.
  for (const s of [-1, 1]) {
    const f = new THREE.Matrix4().makeRotationY(yaw0 + s * Math.PI / 4).setPosition(0, D, 0), w = 1.75;
    const ext = (pts, wd, col, m) => b.add(new THREE.ExtrudeGeometry(new THREE.Shape(pts.map((p) => new THREE.Vector2(...p))), { depth: wd * 2, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 2 }), f.clone().multiply(mat(wd, 0, 0, 1, 1, 1, 0, -Math.PI / 2, 0)), col, m);
    ext([[5.7, 0], [5.7, 4.1], [7.6, 4.45], [7.6, 0]], w, TAN.map((v) => v * 0.8), MT); ext([[7.6, 0], [7.6, 4.4], [11.2, 1.55], [11.2, 0]], w * 0.98, HOOD, MH);
    b.box(f, 0, -2.2, 10.1, 2 * w - 0.05, 4.6, 2.25, HOOD, MH); if (s < 0) b.box(f, 0, -4.2, 11.4, 2 * w - 0.05, 3.6, 2.6, HOOD, MH); else ext([[8.9, -4.4], [11.2, -4.4], [10.4, -7.2], [8.9, -7.2]], w * 0.95, HOOD.map((v) => v * 0.8), MH);
    b.box(f, 0, 2.3, 5.68, 1.7, 2.3, 0.1, BLK, MB); for (const x of [-0.6, 0.6]) b.box(f, x, 2.3, 5.55, 0.5, 2.0, 0.3, GALV, MV); b.rod(V(-0.35, 3.75, 5.75).applyMatrix4(f), V(-0.35, 3.75, 4.7).applyMatrix4(f), 0.2, GALV, MV); b.rod(V(0.35, 3.75, 5.75).applyMatrix4(f), V(0.35, 3.75, 4.7).applyMatrix4(f), 0.2, GALV, MV); b.box(f, 0, 3.75, 4.82, 1.2, 0.9, 0.24, GALV, MV);
    for (let i = 0; i < 4; i++) b.box(f, 0, 4.42 - (i * 0.95 + 0.4) * 0.792, 7.6 + i * 0.95 + 0.4, 2 * w, 0.05, 0.06, HOOD.map((v) => v * 0.7), MH);
  }
  // Flame diverter: two buckets of water pipes that fall away from a drilled ridge cap.
  { const R = 0.19, n = Math.floor(T / R), prof = []; for (let i = 0; i <= 26; i++) { const t = i / 26; prof.push([0.5 + 13.5 * Math.pow(t, 1.55), G + 0.4 - 9.6 * (1 - Math.pow(1 - t, 2.3))]); }
    for (const x of [-1, 1]) { const pos = [], nor = [], K = 4;
      const pt = (i, j) => { const w = j / K * Math.PI, a = prof[Math.max(0, i - 1)], c = prof[Math.min(26, i + 1)], dx = c[0] - a[0], dy = c[1] - a[1], l = Math.hypot(dx, dy), nx = -dy / l, ny = dx / l, m = Math.floor(j / K + 1e-6), th = (w % Math.PI); return [prof[i], nx, ny]; };
      for (let q = 0; q < 2 * n; q++) for (let i = 0; i < 26; i++) for (let j = 0; j < K; j++) { const vs = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j], [i + 1, j + 1], [i, j + 1]].map(([ii, jj]) => { const [p, nx, ny] = pt(ii, 0), th = jj / K * Math.PI, s = Math.sin(th) * R, z = -T + (q + 0.5) * R - Math.cos(th) * R / 2 + 0.05; return [[x * (p[0] + nx * s), p[1] + ny * s, z], [x * nx * Math.sin(th), ny * Math.sin(th), -Math.cos(th)]]; }); if (x < 0) vs.reverse(); for (const [p, m] of vs) { pos.push(...p); nor.push(...m); } }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); b.add(g, null, [0.33, 0.27, 0.21], [0.5, 0.8, 1]); }
    b.rod(V(0, G + 0.35, -T), V(0, G + 0.35, T), 0.78, [0.36, 0.33, 0.3], [0.45, 0.9, 1]);
    for (const x of [-1, 1]) { const a = [[x * 13.6, F, T], [x * 13.6, F, -T], [x * E, G, -T], [x * E, G, T]]; pn(...(x < 0 ? a : [a[1], a[0], a[3], a[2]]), 8, 9, TAN.map((v) => v * 0.92)); } }
  return b.build();
}
const yaw0 = -headingToYaw(PAD.trenchHeading); // turns site axes back to the vehicle's compass axes

export function buildPad(uniforms) {
  const pad = new THREE.Group(); pad.rotation.y = headingToYaw(PAD.trenchHeading);
  const m = parts(uniforms, { side: THREE.DoubleSide }), mesh = (g) => { const o = new THREE.Mesh(g, m); o.castShadow = o.receiveShadow = true; return o; };
  pad.add(mesh(mountGeometry()));
  const tower = new THREE.Group(); tower.position.set(TOWER.x, 0, TOWER.z); pad.add(tower);
  const tg = towerGeometry(); tower.add(mesh(tg));

  // Catch arms on their carriage. The pivots straddle the tower's front corner.
  const f = V(TOWER.x, 0, TOWER.z).negate().normalize(), side = V(f.z, 0, -f.x), piv = [1, -1].map((s) => f.clone().multiplyScalar(10.4).addScaledVector(side, s * 7.3));
  const carriage = new THREE.Group(); tower.add(carriage); carriage.add(mesh(carriageGeometry(piv)));
  const fwd = Math.atan2(-f.z, f.x), arms = [1, -1].map((s, i) => { const g = new THREE.Group(); g.position.copy(piv[i]); const a = mesh(armGeometry(s)); a.scale.x = 0.78; g.add(a); carriage.add(g); return g; });
  const cables = mesh((() => { const b = new Builder(), u = V(1, 0, 1).normalize(), p = u.clone().multiplyScalar(10.2), t = V(u.z, 0, -u.x); for (const s of [-0.5, -0.17, 0.17, 0.5]) for (const e of [-0.9, 0.9]) { const q = p.clone().addScaledVector(t, s).addScaledVector(u, e); b.rib(q.clone(), q.clone().setY(1), 0.035, BLK, MB); } return b.build(); })()); tower.add(cables);

  // Ship fuel arm on the west corner.
  const hinge = V(-TOWER.half - 0.9, 75.35, TOWER.half + 0.9), qd = V(0, 0, -4.72).applyAxisAngle(V(0, 1, 0), -pad.rotation.y).sub(tower.position).setY(hinge.y), dv = qd.clone().sub(hinge), sqd = new THREE.Group();
  sqd.position.copy(hinge); sqd.add(mesh(fuelArmGeometry(dv.length()))); tower.add(sqd); const qdYaw = Math.atan2(-dv.z, dv.x);
  { const b = new Builder(); for (const y of [1.2, -4.6, -12]) { for (const p of [V(-5, 0, 5), V(-5.6, 0, 3), V(-3, 0, 5.6)]) b.rod(hinge.clone().add(V(0, y, 0)), p.setY(75.35 + y), 0.26, INK, MI); b.add(new THREE.CylinderGeometry(0.62, 0.62, 1.1, 24), mat(hinge.x, 75.35 + y, hinge.z), INK, MI); } b.rod(hinge.clone().add(V(0, 1.6, 0)), hinge.clone().add(V(0, -12.6, 0)), 0.34, INK, MI); tower.add(mesh(b.build())); }

  /** open: 0 = arms closed on the vehicle, 1 = fully open. height: top chord above the ground. fuel: 1 = connected, 0 = swung clear. */
  function pose({ open, height, fuel }) {
    if (height !== undefined) { carriage.position.y = G + height; const y0 = carriage.position.y + 3, y1 = TOWER.top - 7; cables.position.y = y0; cables.scale.y = Math.max(0.1, y1 - y0); }
    if (open !== undefined) arms.forEach((a, i) => { a.rotation.y = fwd + (i ? -1 : 1) * open * 0.98; });
    if (fuel !== undefined) sqd.rotation.y = qdYaw - (1 - fuel) * 1.35;
  }
  pose({ open: 0.86, height: 127, fuel: 1 });
  tg.userData.arm = armGeometry; return { pad, pose, towerGeometry: tg, material: m };
}
