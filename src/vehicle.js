import * as THREE from 'three';
import { Builder, V, mat, dir, cyl, hullFrame, hullLathe, mulberry32, LITE } from './geo.js';
import { steelHull, tileShell, tileFlat, parts } from './materials.js';

// Heights in metres. Booster y = 0 at the outer nozzle exits, ship y = 0 at its aft skirt.
// Figures follow the measured V3 data listed in the README.
export const BOOSTER_H = 72.3, SHIP_H = 52.1;
const R = 4.5;

const STEEL = [0.56, 0.55, 0.535], DULL = [0.36, 0.35, 0.335], DARK = [0.03, 0.03, 0.032], BLACK = [0.014, 0.014, 0.015], IRON = [0.17, 0.155, 0.14];
const M_STEEL = [0.32, 1, 0.5], M_DULL = [0.45, 1, 0.8], M_PAINT = [0.55, 0, 0.4], M_IRON = [0.42, 1, 0.6];

/* Raptor 3 */
function raptor(vac) {
  const b = new Builder();
  const exit = vac ? 1.2 : 0.65, Ln = vac ? 3.0 : 1.42, off = vac ? 1.58 : 0; // throat height above the exit
  const bell = (f) => { const t = 1 - f; return 0.12 + (exit - 0.12) * Math.pow(t, vac ? 0.56 : 0.6); }; // f=0 exit, 1 throat
  const out = [], inn = [];
  const N = LITE ? 14 : 46, seg = (n) => LITE ? Math.round(n * 0.45) : n; // rings along the bell, points round it
  for (let i = 0; i <= N; i++) { const f = i / N; out.push([bell(f) + 0.018, f * Ln]); inn.push([bell(f), f * Ln]); }
  out.push([0.15, Ln + 0.06], [0.205, Ln + 0.18], [0.215, Ln + 0.42], [0.21, Ln + 0.55]);
  b.lathe(out, seg(56), null, vac ? [0.42, 0.37, 0.32] : [0.40, 0.375, 0.35], [0.30, 1, 0.5]);
  b.lathe(inn.slice().reverse(), seg(48), null, [0.22, 0.13, 0.085], [0.42, 1, 0.3]);
  b.lathe([[0, Ln * 0.985], [0.12, Ln * 0.985]], seg(20), null, [0.02, 0.018, 0.016], [0.8, 0, 0]);
  b.lathe([[exit, 0], [exit + 0.03, -0.004], [exit + 0.034, 0.03], [exit + 0.018, 0.055]], seg(56), null, STEEL, M_STEEL);
  // Coolant channel ribs and stiffening hoops.
  const ribs = LITE ? 0 : vac ? 90 : 60;
  for (let i = 0; i < ribs; i++) {
    const a = (i / ribs) * Math.PI * 2;
    for (let k = 0; k < 4; k++) {
      const f0 = 0.03 + k * 0.21, f1 = f0 + 0.21, r0 = bell(f0) + 0.018, r1 = bell(f1) + 0.018;
      b.rib(V(Math.sin(a) * r0, f0 * Ln, Math.cos(a) * r0), V(Math.sin(a) * r1, f1 * Ln, Math.cos(a) * r1), vac ? 0.011 : 0.0085, [0.44, 0.40, 0.36], [0.34, 1, 0.4]);
    }
  }
  for (const f of vac ? [0.03, 0.28, 0.6] : [0.05, 0.38, 0.7]) b.add(new THREE.TorusGeometry(bell(f) + 0.03, 0.022, LITE ? 4 : 8, seg(56)), mat(0, f * Ln, 0, 1, 1, 1, Math.PI / 2), STEEL, M_STEEL);
  // Powerhead: chamber, manifold disk, two turbopump stacks, preburners, main lines.
  const y = Ln, rAt = (d) => bell(1 - d / Ln);
  b.lathe([[0.2, y + 0.5], [0.33, y + 0.53], [0.345, y + 0.6], [0.33, y + 0.67], [0.24, y + 0.7], [0.235, y + 1.0], [0.27, y + 1.04], [0.27, y + 1.12], [0.12, y + 1.16], [0, y + 1.16]], seg(32), null, STEEL, M_STEEL);
  const pump = (x, z, r, y0, y1, c) => b.lathe([[0, y0], [r * 0.6, y0], [r * 0.95, y0 + 0.07], [r, y0 + 0.16], [r * 0.82, y0 + 0.2], [r * 0.82, y0 + 0.42], [r * 1.12, y0 + 0.46], [r * 1.12, y0 + 0.56], [r * 0.86, y0 + 0.6], [r * 0.86, y1 - 0.1], [r * 0.55, y1], [0, y1]], seg(24), mat(x, 0, z), c, M_STEEL);
  pump(0.33, 0.04, 0.165, y + 0.28, y + 1.34, [0.5, 0.48, 0.45]);
  pump(-0.31, -0.05, 0.19, y + 0.36, y + 1.42, [0.45, 0.44, 0.43]);
  b.pipe([V(0.33, y + 0.3, 0.04), V(0.44, y + 0.05, 0.12), V(rAt(0.26) + 0.1, y - 0.26, 0.13), V(rAt(0.5) + 0.09, y - 0.5, 0.05)], 0.05, DULL, M_DULL);
  b.pipe([V(-0.31, y + 0.38, -0.05), V(-0.42, y + 0.1, 0.12), V(-rAt(0.1) - 0.09, y - 0.1, 0.2), V(-rAt(0.36) - 0.05, y - 0.36, 0.12)], 0.045, DULL, M_DULL);
  b.pipe([V(0.33, y + 1.28, 0.04), V(0.24, y + 1.46, 0.02), V(0.05, y + 1.44, 0), V(0, y + 1.2, 0)], 0.075, STEEL, M_STEEL);
  b.pipe([V(-0.31, y + 1.38, -0.05), V(-0.22, y + 1.5, -0.1), V(-0.06, y + 1.4, -0.12), V(-0.02, y + 1.1, -0.1)], 0.085, STEEL, M_STEEL);
  b.pipe([V(0.2, y + 0.6, 0.26), V(0.05, y + 0.72, 0.36), V(-0.15, y + 0.66, 0.31), V(-0.28, y + 0.85, 0.12)], 0.028, DULL, M_DULL);
  b.pipe([V(0.4, y + 0.8, -0.1), V(0.24, y + 0.9, -0.3), V(-0.1, y + 0.8, -0.34), V(-0.32, y + 0.62, -0.24)], 0.032, DULL, M_DULL);
  b.box(null, 0.05, y + 0.86, 0.27, 0.22, 0.26, 0.1, DARK, M_PAINT);
  b.box(null, -0.12, y + 0.82, -0.28, 0.2, 0.2, 0.1, DARK, M_PAINT);
  return b.build();
}

/* Grid fin: lattice of thin diagonal plates in an octagon; toothed lower edge. Local x = outward, z = around. */
function gridFin() {
  const b = new Builder(), C = [0.21, 0.195, 0.18], D = [0.4, 1, 0.7];
  const L = 3.9, W = 1.75, cr = 1.35, co = 0.85, pitch = 0.31, H = 0.5, T = 0.018;
  const poly = [[0, -0.42], [cr, -W], [L - co, -W], [L, -(W - co)], [L, W - co], [L - co, W], [cr, W], [0, 0.42]];
  const inside = (x, z) => { for (let i = 0; i < 8; i++) { const [ax, az] = poly[i], [bx, bz] = poly[(i + 1) % 8]; if ((bx - ax) * (z - az) - (bz - az) * (x - ax) < -1e-6) return false; } return true; };
  const plate = (x0, z0, x1, z1, phase, t = T, deep = 0.21) => {
    const len = Math.hypot(x1 - x0, z1 - z0), n = Math.max(2, Math.ceil(len / pitch * 6)), sh = new THREE.Shape();
    sh.moveTo(0, H); sh.lineTo(len, H);
    for (let i = n; i >= 0; i--) { const s = (i / n) * len, u = (((s + phase) / pitch) % 1 + 1) % 1; sh.lineTo(s, deep * Math.pow(Math.sin(u * Math.PI), 0.7)); }
    const g = new THREE.ExtrudeGeometry(sh, { depth: t * 2, bevelEnabled: false });
    const m = mat(x0, 0, z0, 1, 1, 1, 0, -Math.atan2(z1 - z0, x1 - x0), 0).multiply(mat(0, 0, -t));
    b.add(g, m, C, D);
  };
  const s2 = Math.SQRT1_2;
  for (const s of [1, -1]) for (let k = -20; k <= 20; k++) {
    // Line x*s2 + s*z*s2 = c, clipped to the octagon by marching.
    const c = k * pitch + 0.02; let a = null, e = null;
    for (let t = -5; t <= 5; t += 0.01) { const x = c * s2 + t * s2, z = s * (c * s2 - t * s2); if (inside(x, z)) { if (a === null) a = t; e = t; } }
    if (a !== null && e - a > 0.12) plate(c * s2 + a * s2, s * (c * s2 - a * s2), c * s2 + e * s2, s * (c * s2 - e * s2), a);
  }
  for (let i = 0; i < 8; i++) { const [ax, az] = poly[i], [bx, bz] = poly[(i + 1) % 8]; plate(ax, az, bx, bz, 0, 0.028, 0.12); }
  plate(cr, -W, cr, W, 0, 0.03, 0.14);
  const tri = new THREE.Shape([new THREE.Vector2(0, -0.42), new THREE.Vector2(cr, -0.12), new THREE.Vector2(cr, 0.12), new THREE.Vector2(0, 0.42)]);
  b.add(new THREE.ExtrudeGeometry(tri, { depth: H * 0.86, bevelEnabled: false }), mat(0, H * 0.95, 0, 1, 1, 1, Math.PI / 2), C, D);
  return b.build();
}

/** Flat panel with rounded edges. pts are [out, up]; taper thins it toward the outboard edge. */
function slab(pts, th, taper = 1, span = 1) {
  const r = th / 2 * 0.98, c = pts.reduce((a, p) => [a[0] + p[0] / pts.length, a[1] + p[1] / pts.length], [0, 0]);
  const n = pts.length, area = pts.reduce((a, p, i) => { const q = pts[(i + 1) % n]; return a + p[0] * q[1] - q[0] * p[1]; }, 0), s = area > 0 ? 1 : -1;
  const line = pts.map((p, i) => { const q = pts[(i + 1) % n], dx = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dx, dy); return [p[0] - s * dy / l * r, p[1] + s * dx / l * r, dx / l, dy / l]; });
  const inner = line.map((b, i) => { const a = line[(i + n - 1) % n], d = a[2] * b[3] - a[3] * b[2], t = ((b[0] - a[0]) * b[3] - (b[1] - a[1]) * b[2]) / d; return new THREE.Vector2(a[0] + a[2] * t, a[1] + a[3] * t); });
  const g = new THREE.ExtrudeGeometry(new THREE.Shape(inner), { depth: 0.001, bevelEnabled: true, bevelThickness: th / 2, bevelSize: r, bevelSegments: 7, curveSegments: 4 });
  if (taper !== 1) { const p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) * THREE.MathUtils.lerp(1, taper, THREE.MathUtils.clamp(p.getX(i) / span, 0, 1))); }
  return g;
}

function tube(rTop, y0, y1, n = 2) { const a = []; for (let i = 0; i <= n; i++) a.push([rTop, y0 + (y1 - y0) * i / n]); return a; }

export function buildVehicle(uniforms) {
  const mParts = parts(uniforms), mSide2 = parts(uniforms, { side: THREE.DoubleSide }), mTile = tileFlat(uniforms), mShell = tileShell(uniforms);
  const mesh = (g, m, cast = true) => { const o = new THREE.Mesh(g, m); o.castShadow = cast; o.receiveShadow = true; return o; };
  const booster = new THREE.Group(), ship = new THREE.Group();
  const rng = mulberry32(39);
  const slGeo = raptor(false), vacGeo = raptor(true);
  const engines = (geo, list) => { const i = new THREE.InstancedMesh(geo, mSide2, list.length); list.forEach(([a, r, y], k) => i.setMatrixAt(k, hullFrame(a, r, y))); i.castShadow = i.receiveShadow = true; i.computeBoundingSphere(); i.userData.engine = true; return i; };

  /* ---------------- Super Heavy ---------------- */
  booster.add(mesh(hullLathe([...tube(R, 2.75, 68.3, 6)]), steelHull({ ...uniforms, uFrost: uniforms.uFrostB }, 'booster')));
  const E = [];
  for (let k = 0; k < 20; k++) E.push([9 + 18 * k, 4.4, 0]);
  for (let k = 0; k < 10; k++) E.push([18 + 36 * k, 2.5, -0.2]);
  for (const a of [0, 108, 252]) E.push([a, 1.1, -0.5]);
  booster.add(engines(slGeo, E));

  const b = new Builder();
  // Thrust plate: tapers down toward the centre trio.
  b.lathe([[0, 2.42], [1.7, 2.46], [3.2, 2.7], [4.46, 2.76], [4.5, 2.9]], 96, null, [0.10, 0.095, 0.09], [0.6, 0.8, 1]);
  for (const [a, r, y] of E) b.lathe([[0.29, y + 2.5], [0.29, 2.95]], 18, hullFrame(a, r, 0), DARK, M_PAINT);
  for (let k = 0; k < 20; k++) { // inlet shields and conduit band
    const f = hullFrame(9 + 18 * k, R, 0);
    b.box(f, 0, 3.02, 0.07, 0.56, 0.52, 0.26, BLACK, M_PAINT); b.box(f, 0, 3.02, 0.17, 0.44, 0.4, 0.09, BLACK, M_PAINT);
    b.box(hullFrame(18 * k, R, 0), 0, 3.05, 0, 0.15, 0.24, 0.03, [0.004, 0.004, 0.004], [0.9, 0, 0]);
  }
  for (const [y, r] of [[3.53, 0.07], [3.88, 0.035], [4.0, 0.022], [4.1, 0.022], [4.2, 0.022], [4.43, 0.04], [4.68, 0.045], [4.91, 0.04]])
    b.add(new THREE.TorusGeometry(R + r + 0.05, r, LITE ? 5 : 9, LITE ? 90 : 220), mat(0, y, 0, 1, 1, 1, Math.PI / 2), BLACK, M_PAINT);
  for (let k = 0; k < 40; k++) b.box(hullFrame(9 * k, R, 0), 0, 4.1, 0.075, 0.22, 0.45, 0.17, [0.02, 0.02, 0.021], M_PAINT);
  // Chines: tall pair beside the raceway, short pair on the fin side.
  for (const [a, top] of [[160, 36.8], [200, 36.8], [59, 28.8], [301, 28.8]]) {
    const f = hullFrame(a, R, 0), s = new THREE.Shape([[-0.78, -0.12], [0.78, -0.12], [0.5, 1.22], [0.36, 1.35], [-0.36, 1.35], [-0.5, 1.22]].map((p) => new THREE.Vector2(...p)));
    const g = new THREE.ExtrudeGeometry(s, { depth: 1, bevelEnabled: false, steps: 1 }); g.rotateX(-Math.PI / 2); g.scale(1, 1, -1); // y = along hull, z = out
    const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const t = p.getY(i) > 0.5, o = Math.max(0, p.getZ(i)) / 1.35; p.setY(i, t ? top - o * 2.7 : 4.97 + o * 0.9); }
    const ng = g.toNonIndexed ? (g.index ? g.toNonIndexed() : g) : g; ng.computeVertexNormals();
    // The mirrored scale flips winding: rebuild outward normals.
    const q = ng.attributes.position, nn = ng.attributes.normal; const A = V(), B = V(), Cc = V();
    for (let i = 0; i < q.count; i += 3) { A.fromBufferAttribute(q, i); B.fromBufferAttribute(q, i + 1); Cc.fromBufferAttribute(q, i + 2); q.setXYZ(i + 1, Cc.x, Cc.y, Cc.z); q.setXYZ(i + 2, B.x, B.y, B.z); for (let k = 0; k < 3; k++) nn.setXYZ(i + k, -nn.getX(i + k), -nn.getY(i + k), -nn.getZ(i + k)); }
    b.add(ng, f, STEEL, [0.36, 1, 0.7]);
    for (let y = 6.4; y < top - 3.2; y += 1.83) { b.box(f, 0, y, 1.355, 0.7, 0.03, 0.02, DULL, M_DULL); for (const s of [-1, 1]) b.box(f, s * 0.645, y, 0.62, 0.02, 0.03, 1.2, DULL, M_DULL, 0, s * -0.205, 0); }
    for (let y = 7; y < top - 4; y += 5.5) b.box(f, 0, y, 1.36, 0.42, 0.9, 0.03, DULL, M_DULL);
  }
  // Raceway, tower side.
  { const f = hullFrame(180, R, 0);
    b.box(f, 0, 52, 0.13, 0.72, 32, 0.28, STEEL, M_STEEL); b.box(f, 0, 52, 0.28, 0.5, 31.8, 0.06, DULL, M_DULL);
    for (let y = 36.4; y < 68; y += 0.92) b.box(f, 0, y, 0.16, 0.78, 0.05, 0.31, DULL, M_DULL);
    b.rod(V(0, 5, 0.12).applyMatrix4(f), V(0, 36, 0.12).applyMatrix4(f), 0.09, STEEL, M_STEEL);
    for (let y = 6; y < 36; y += 1.83) b.box(f, 0, y, 0.09, 0.32, 0.07, 0.2, DULL, M_DULL);
  }
  // Two booster fuel plates, 45 degrees each side of the face away from the tower (Pad 2 layout).
  for (const a of [45, 315]) { const f = hullFrame(a, R, 0);
    b.box(f, 0, 5.75, 0.12, 0.95, 1.25, 0.24, [0.5, 0.49, 0.47], [0.5, 1, 1]); b.box(f, 0, 5.75, 0.26, 0.7, 0.95, 0.06, DARK, M_PAINT);
    for (const [x, y] of [[-0.18, 0.2], [0.18, 0.2], [0, -0.2]]) b.add(new THREE.CylinderGeometry(0.12, 0.14, 0.14, 20), f.clone().multiply(mat(x, 5.75 + y, 0.33, 1, 1, 1, Math.PI / 2)), STEEL, M_STEEL); }
  // Hot-staging truss.
  const topY = 72.1, br = 68.25;
  b.add(new THREE.TorusGeometry(R - 0.12, 0.13, LITE ? 6 : 12, LITE ? 90 : 220), mat(0, topY + 0.02, 0, 1, 1, 1.2, Math.PI / 2), STEEL, M_STEEL);
  b.lathe([[4.24, 71.95], [4.5, 71.95], [4.5, 72.3], [4.2, 72.3], [4.2, 71.95]], 200, null, STEEL, M_STEEL);
  for (let k = 0; k < 20; k++) {
    const f = hullFrame(18 * k, R - 0.12, br); // clevis
    for (const s of [-1, 1]) b.box(f, s * 0.1, 0.02, 0.06, 0.05, 0.62, 0.3, DARK, M_PAINT);
    b.box(f, 0, -0.24, 0.06, 0.27, 0.14, 0.3, DARK, M_PAINT);
    for (const s of [-1, 1]) {
      const lo = cyl(18 * k + s * 0.9, R - 0.1, br + 0.12), hi = cyl(18 * k + s * (9 - 2.5), R - 0.12, topY - 0.12);
      const d = V().subVectors(hi, lo), p1 = lo.clone().addScaledVector(d, 0.1), p2 = lo.clone().addScaledVector(d, 0.9);
      b.rod(p1, p2, 0.112, STEEL, [0.3, 1, 0.8]); b.rod(p1, lo, 0.112, STEEL, M_STEEL, 0.03); b.rod(p2, hi, 0.112, STEEL, M_STEEL, 0.03);
    }
    b.box(hullFrame(18 * k + 9, R - 0.12, topY - 0.16), 0, 0, 0, 0.95, 0.18, 0.2, DARK, M_PAINT);
  }
  // Forward dome with riveted steel shield plates.
  { const prof = []; for (let i = 0; i <= 26; i++) { const t = i / 26 * Math.PI / 2; prof.push([Math.max(0.001, R * Math.cos(t)), 68.3 + 1.9 * Math.sin(t)]); }
    b.lathe(prof, 120, null, [0.42, 0.37, 0.32], [0.4, 1, 1]);
    for (let k = 0; k < 16; k++) for (let i = 0; i < 12; i++) { const A = prof[i * 2 + 1], B = prof[i * 2 + 3] || prof[26]; b.rod(cyl(k * 22.5, A[0], A[1] + 0.006), cyl(k * 22.5, B[0], B[1] + 0.006), 0.012, DULL, M_DULL); }
    for (const i of [6, 12, 18]) b.add(new THREE.TorusGeometry(prof[i][0], 0.014, 6, 120), mat(0, prof[i][1], 0, 1, 1, 1, Math.PI / 2), DULL, M_DULL); }
  // Grid-fin bearings, ports, catch pins.
  const fin = gridFin(), FY = 65.1;
  for (const a of [0, 90, 270]) {
    const f = hullFrame(a, R, 0);
    const disc = (r, z0, z1, y, c, d) => b.add(new THREE.CylinderGeometry(r, r, z1 - z0, 40), f.clone().multiply(mat(0, y, (z0 + z1) / 2, 1, 1, 1, Math.PI / 2)), c, d);
    disc(0.78, -0.1, 0.05, FY + 0.25, STEEL, M_STEEL); disc(0.6, 0, 0.17, FY + 0.25, IRON, M_IRON); disc(0.3, 0.1, 0.42, FY + 0.25, DULL, M_DULL);
    for (let i = 0; i < 28; i++) { const t = i / 28 * 6.2832; b.box(f, Math.cos(t) * 0.68, FY + 0.25 + Math.sin(t) * 0.68, 0.07, 0.05, 0.05, 0.07, DULL, M_DULL); }
    disc(0.2, 0, 0.05, 67.35, DULL, M_DULL); disc(0.13, 0.02, 0.07, 67.35, BLACK, M_PAINT);
    for (let i = 0; i < 12; i++) { const t = i / 12 * 6.2832; disc; b.box(f, Math.cos(t) * 0.17, 67.35 + Math.sin(t) * 0.17, 0.055, 0.025, 0.025, 0.03, STEEL, M_STEEL); }
    if (a) { b.box(f, 0, FY - 0.1, 0.5, 0.16, 0.34, 0.18, IRON, M_IRON); b.box(f, a === 270 ? -0.25 : -0.25, FY - 0.24, 0.5, 0.52, 0.11, 0.15, STEEL, M_STEEL); }
    const g = mesh(fin, mSide2); const o = dir(a), t = V().crossVectors(o, V(0, 1, 0));
    g.applyMatrix4(new THREE.Matrix4().makeBasis(o, V(0, 1, 0), t).setPosition(o.clone().multiplyScalar(R + 0.22).setY(FY)));
    booster.add(g);
  }
  booster.add(mesh(b.build(), mSide2));

  /* ---------------- Ship ---------------- */
  const rho2 = 592.4, off = 19.84, NB = 38.4, ogive = (h) => Math.sqrt(rho2 - h * h) - off;
  let hs = 12.5; for (; hs < 13.6; hs += 0.002) { const th = Math.asin(hs / Math.sqrt(rho2)), rs = ogive(hs) / Math.cos(th); if (hs + rs * (1 - Math.sin(th)) <= 13.7 + 1e-3 && rs < 1.6) break; }
  const shipProfile = (o) => {
    const pr = tube(R + o, 0, NB, 5);
    for (let i = 1; i <= 44; i++) { const h = hs * i / 44, r = ogive(h), n = h / Math.sqrt(rho2); pr.push([r + o * Math.sqrt(1 - n * n), NB + h + o * n]); }
    const th = Math.asin(hs / Math.sqrt(rho2)), rs = ogive(hs) / Math.cos(th), yc = NB + hs - rs * Math.sin(th);
    for (let i = 1; i <= 16; i++) { const t = th + (Math.PI / 2 - th) * i / 16; pr.push([Math.max(1e-3, (rs + o) * Math.cos(t)), yc + (rs + o) * Math.sin(t)]); }
    return pr;
  };
  ship.add(mesh(hullLathe(shipProfile(0)), steelHull({ ...uniforms, uFrost: uniforms.uFrostS }, 'ship')));
  const shell = mesh(hullLathe(shipProfile(0.055)), mShell, false); ship.add(shell);

  const S = new Builder();
  S.lathe([[4.47, 0], [4.47, 4.2]], 160, null, DULL, M_DULL);                       // inside of the skirt
  S.lathe([[4.5, 0], [4.47, -0.01], [4.4, 0], [4.4, 0.16]], 160, null, STEEL, M_STEEL);
  S.lathe([[0, 2.6], [1.9, 2.7], [2.6, 3.7], [4.47, 4.2]], 90, null, [0.2, 0.19, 0.18], [0.5, 1, 1]);
  ship.add(engines(slGeo, [[60, 1.05, 0.2], [180, 1.05, 0.2], [300, 1.05, 0.2]]), engines(vacGeo, [[0, 2.95, 0.08], [120, 2.95, 0.08], [240, 2.95, 0.08]]));
  // Raceways 15 degrees each side of the leeward line, with vent hoods at the foot.
  for (const a of [165, 195]) {
    const f = hullFrame(a, R, 0);
    S.box(f, 0, 19.4, 0.1, 0.56, 31, 0.22, STEEL, M_STEEL); S.box(f, 0, 34.95, 0.07, 0.42, 0.3, 0.16, STEEL, M_STEEL);
    for (let y = 4.2; y < 34.8; y += 0.46) S.box(f, 0, y, 0.12, 0.62, 0.045, 0.24, DULL, M_DULL);
    for (const x of [-0.17, 0.17]) S.rod(V(x, 4, 0.24).applyMatrix4(f), V(x, 34.6, 0.24).applyMatrix4(f), 0.028, DULL, M_DULL);
    for (const y of [21.5, 29.3]) S.box(f, 0, y, 0.14, 0.72, 0.42, 0.32, [0.42, 0.25, 0.13], [0.36, 1, 0.5]);
    S.box(f, 0, 3.4, 0.17, 0.78, 1.7, 0.36, STEEL, M_STEEL); S.box(f, 0, 2.54, 0.2, 0.64, 0.03, 0.3, [0.005, 0.005, 0.005], [0.9, 0, 0]);
    const g = hullFrame(a + (a < 180 ? -3 : 3), R, 0); S.rod(V(0, 4, 0.07).applyMatrix4(g), V(0, 33.6, 0.07).applyMatrix4(g), 0.035, STEEL, M_STEEL);
    for (let y = 5; y < 33; y += 1.83) S.box(g, 0, y, 0.05, 0.16, 0.05, 0.12, DULL, M_DULL);
  }
  // Docking drogues: all four point straight out to leeward.
  for (const [a, y] of [[140, 34.5], [220, 34.5], [156, 2.55], [204, 2.55]]) {
    const c = cyl(a, R, y), x = c.x, z = c.z, m = mat(x, y, z - 0.42, 1, 1, 1, Math.PI / 2);
    S.add(new THREE.CylinderGeometry(0.4, 0.4, 1.3, 44, 1, true), m.clone().multiply(mat(0, 0.45, 0)), STEEL, M_STEEL);
    S.lathe([[0.4, 0], [0.31, 0], [0.31, 0.06], [0.25, 0.2], [0.09, 0.42], [0.035, 0.44], [0.035, 0.6]].map(([r, h]) => [r, h]), 44, m.clone().multiply(mat(0, -0.2, 0)), [0.05, 0.05, 0.053], [0.5, 0.3, 0.2]);
  }
  // Ship quick-disconnect plate.
  { const f = hullFrame(180, R, 0); S.box(f, 0, 3.05, 0.03, 1.0, 1.15, 0.1, DULL, M_DULL);
    for (const s of [-1, 1]) { S.box(f, s * 0.19, 3.05, 0.1, 0.27, 0.87, 0.08, STEEL, M_STEEL); S.box(f, s * 0.44, 3.05, 0.16, 0.06, 1.1, 0.24, IRON, M_IRON);
      S.add(new THREE.CylinderGeometry(0.1, 0.1, 0.16, 24), f.clone().multiply(mat(s * 0.19, 3.1, 0.18, 1, 1, 1, Math.PI / 2)), DARK, M_PAINT); }
    for (let i = 0; i < 8; i++) S.add(new THREE.CylinderGeometry(0.028, 0.028, 0.08, 12), f.clone().multiply(mat(0.13 + (i % 2) * 0.1, 2.74 + (i >> 1) * 0.07, 0.16, 1, 1, 1, Math.PI / 2)), DARK, M_PAINT); }

  /* Flaps */
  const T = new Builder(), TC = [1, 1, 1], TD = [0.6, 0, 0];
  for (const s of [1, -1]) {
    // Aft flap. Local x = outward, y = up, z = toward leeward.
    const o = dir(90 * s), lee = V(0, 0, -1), hand = new THREE.Matrix4().makeBasis(o, V(0, 1, 0), lee);
    const root = 5.12, pts = [[0, 0.35], [3.4, 0.35], [3.4, 8.6], [0.42, 13.95], [0, 14.1]];
    T.add(slab(pts, 0.62, 0.5, 3.4), hand.clone().setPosition(o.x * root, 0, 0.02), TC, TD);
    // Static aero strip on the windward side of the hinge and its cap.
    T.add(slab([[-0.35, 0.3], [0.72, 0.3], [0.72, 14.2], [-0.35, 14.2]], 0.34), hand.clone().setPosition(o.x * 4.42, 0, 0.3), TC, TD);
    { const cap = [], n = 22, seg = 26; // streamlined leading-edge cap
      for (let i = 0; i <= n; i++) { const t = i / n, w = Math.pow(1 - t, 0.62); cap.push([t, w]); }
      const pos = [], idx = [];
      cap.forEach(([t, w], i) => { for (let k = 0; k <= seg; k++) { const a = -Math.PI / 2 + Math.PI * k / seg; pos.push(o.x * (4.38 + Math.cos(a) * 0.86 * w), 14.0 + t * 1.85, Math.sin(a) * 0.44 * Math.max(w, 0.02)); if (i < n && k < seg) { const q = i * (seg + 1) + k; idx.push(q, q + 1, q + seg + 2, q, q + seg + 2, q + seg + 1); } } });
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(s > 0 ? idx.slice().reverse() : idx); g.computeVertexNormals(); T.add(g, null, TC, TD);
      const under = new THREE.CylinderGeometry(0.86, 0.86, 0.04, 30); T.add(under, mat(o.x * 4.38, 14.0, 0, 1, 1, 0.5), TC, TD); }
    // Hinges, visible from leeward.
    for (const [y, h, w] of [[1.5, 0.7, 0.3], [5.0, 1.5, 0.42], [8.9, 0.7, 0.3], [12.4, 0.7, 0.3]]) {
      S.box(hand, 4.72, y, 0.02, 0.62, h, w, IRON, M_IRON); S.add(new THREE.CylinderGeometry(0.15, 0.15, h * 1.25, 22), hand.clone().multiply(mat(4.98, y, 0.1)), STEEL, M_STEEL);
      S.box(hand, 4.62, y, 0.22, 0.3, h * 0.55, 0.12, STEEL, M_STEEL);
    }
    for (const [x, z] of [[4.62, 0.02], [4.74, 0.0]]) S.rod(V(o.x * x, 0.4, -z), V(o.x * x, 14, -z), 0.045, DULL, M_DULL);

    // Forward flap, plane turned 22 degrees to leeward of the side.
    const hAz = 98 * s, d = dir(112 * s), H0 = cyl(hAz, 4.06, 43.3), H1 = cyl(hAz, 2.3, 48.6);
    const e1 = d.clone(), hv = V().subVectors(H1, H0), e2 = hv.clone().addScaledVector(e1, -hv.dot(e1)).normalize(), e3 = V().crossVectors(e1, e2);
    if (e3.z > 0) e3.negate();
    const fr = new THREE.Matrix4().makeBasis(e1, e2, e3).setPosition(H0);
    const hx = hv.dot(e1), hy = hv.dot(e2), g = 0.34;
    const outline = [[g, -0.12], [3.75, -0.95], [3.75, 1.1], [hx + g + 0.12, hy], [hx + g - 0.1, hy - 0.1]];
    T.add(slab(outline, 0.3), fr, TC, TD);
    // Bare steel leeward face, set in from the tiled edge.
    const cx = 1.55, cy = 1.1, inset = outline.map(([x, y]) => { const dx = cx - x, dy = cy - y, l = Math.hypot(dx, dy); return new THREE.Vector2(x + dx / l * 0.26, y + dy / l * 0.26); });
    S.add(new THREE.ExtrudeGeometry(new THREE.Shape(inset), { depth: 0.03, bevelEnabled: true, bevelSize: 0.015, bevelThickness: 0.015, bevelSegments: 2 }), fr.clone().multiply(mat(0, 0, 0.145)), STEEL, M_STEEL);
    for (let i = 0; i < 5; i++) { const x = 0.6 + i * 0.62, lo = 0.18 - 0.244 * x + 0.3, hi = 4.22 - 0.832 * x - 0.35; S.box(fr, x, (lo + hi) / 2, 0.19, 0.022, hi - lo, 0.012, DULL, M_DULL); }
    // Hinge barrel, blocks and the slim fixed strip.
    const P = (t, x, z) => V(hx * t + x, hy * t, z).applyMatrix4(fr);
    S.rod(P(0.0, 0.16, 0.0), P(1, 0.16, 0.0), 0.075, IRON, M_IRON);
    for (const [t, h, w] of [[0.1, 0.45, 0.3], [0.5, 1.0, 0.42], [0.88, 0.4, 0.28]]) S.box(fr.clone().multiply(mat(hx * t + 0.12, hy * t, 0.03, 1, 1, 1, 0, 0, Math.atan2(-hx, hy))), 0, 0, 0, 0.42, h, w, IRON, M_IRON);
    T.box(fr.clone().multiply(mat(hx * 0.5 + 0.02, hy * 0.5, -0.16, 1, 1, 1, 0, 0, Math.atan2(-hx, hy))), 0, 0, 0, 0.46, 5.5, 0.12, TC, TD);

    // Catch pin fairing.
    const cf = hullFrame(90 * s, R - 0.06, 39.0), w = [[-0.75, 0, 0], [0.75, 0, 0], [0.75, 0.95, 0], [-0.75, 0.95, 0], [-0.275, 0, 0.5], [0.275, 0, 0.5], [0.275, 0.17, 0.5], [-0.275, 0.17, 0.5]];
    const cg = new THREE.BufferGeometry(), F = [[4, 5, 6, 7], [7, 6, 2, 3], [0, 1, 5, 4], [0, 4, 7, 3], [5, 1, 2, 6]], cp = [];
    for (const [A, B, C2, D2] of F) for (const i of [A, B, C2, A, C2, D2]) cp.push(...w[i]);
    cg.setAttribute('position', new THREE.Float32BufferAttribute(cp, 3)); cg.computeVertexNormals(); T.add(cg, cf, TC, TD);
    S.box(cf, 0, -0.05, 0.36, 0.33, 0.1, 0.24, STEEL, M_STEEL);
  }
  const tiles = mesh(T.build(), mTile); tiles.material.side = THREE.DoubleSide; ship.add(tiles);
  ship.add(mesh(S.build(), mSide2));
  ship.position.y = BOOSTER_H;
  const stack = new THREE.Group(); stack.add(booster, ship);
  return { stack, booster, ship };
}
