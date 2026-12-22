/* Small double-precision helpers. No three.js here, so the flight model can run in a test or a worker. */
export const RAD = Math.PI / 180, R_EARTH = 6371000, WE = 7.2921159e-5, MU = 3.986004418e14;
export const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], scale = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a) => Math.hypot(a[0], a[1], a[2]), unit = (a) => scale(a, 1 / (len(a) || 1));
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); }, lerp = (a, b, t) => a + (b - a) * t;
/** Monotone cubic through [x, y] keys (Fritsch-Carlson): no overshoot between keys. */
export function curve(keys, m0 = null, m1 = null) {
  const n = keys.length, d = [], m = []; for (let i = 0; i < n - 1; i++) d.push((keys[i + 1][1] - keys[i][1]) / (keys[i + 1][0] - keys[i][0]));
  for (let i = 0; i < n; i++) { if (!i) m.push(m0 ?? d[0]); else if (i === n - 1) m.push(m1 ?? d[n - 2]); else if (d[i - 1] * d[i] <= 0) m.push(0); else { const a = keys[i][0] - keys[i - 1][0], b = keys[i + 1][0] - keys[i][0], w = 2 * b + a, v = b + 2 * a; m.push((w + v) / (w / d[i - 1] + v / d[i])); } }
  return (x) => { if (x <= keys[0][0]) return keys[0][1]; if (x >= keys[n - 1][0]) return keys[n - 1][1]; let lo = 0, hi = n - 1; while (hi - lo > 1) { const k = (lo + hi) >> 1; keys[k][0] <= x ? lo = k : hi = k; } const h = keys[hi][0] - keys[lo][0], t = (x - keys[lo][0]) / h, t2 = t * t, t3 = t2 * t; return (2 * t3 - 3 * t2 + 1) * keys[lo][1] + (t3 - 2 * t2 + t) * h * m[lo] + (-2 * t3 + 3 * t2) * keys[hi][1] + (t3 - t2) * h * m[hi]; };
}
/** Smooth lookup in an array sampled once per `dt` seconds. */
export function table(a, dt = 1) { return (t) => { const x = clamp(t / dt, 0, a.length - 1), i = Math.min(a.length - 2, Math.floor(x)), f = x - i, p1 = a[i], p2 = a[i + 1], p0 = i ? a[i - 1] : 2 * p1 - p2, p3 = i + 2 < a.length ? a[i + 2] : 2 * p2 - p1; return p1 + 0.5 * f * (p2 - p0 + f * (2 * p0 - 5 * p1 + 4 * p2 - p3 + f * (3 * (p1 - p2) + p3 - p0))); }; }

/* Quaternions [x, y, z, w] */
export const qmul = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
export function qslerp(a, b, t) { let c = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3], s = 1; if (c < 0) { c = -c; s = -1; } let p = 1 - t, q = t; if (c < 0.9995) { const o = Math.acos(c), n = Math.sin(o); p = Math.sin(p * o) / n; q = Math.sin(q * o) / n; } const r = a.map((v, i) => v * p + b[i] * q * s), l = Math.hypot(...r); return r.map((v) => v / l); }
export const qrot = (q, v) => { const t = scale(cross(q, v), 2); return add(add(v, t, q[3]), cross(q, t)); };
/** Shortest rotation that takes unit vector a to unit vector b. */
export function qfrom(a, b) { const c = cross(a, b), w = 1 + dot(a, b); if (w < 1e-6) return [1, 0, 0, 0]; const l = Math.hypot(...c, w); return [c[0] / l, c[1] / l, c[2] / l, w / l]; }
/** Rotation whose columns are x, y, z. */
export function qbasis(x, y, z) { const m = [x[0], y[0], z[0], x[1], y[1], z[1], x[2], y[2], z[2]], tr = m[0] + m[4] + m[8]; let q; if (tr > 0) { const s = 2 * Math.sqrt(tr + 1); q = [(m[7] - m[5]) / s, (m[2] - m[6]) / s, (m[3] - m[1]) / s, s / 4]; } else if (m[0] > m[4] && m[0] > m[8]) { const s = 2 * Math.sqrt(1 + m[0] - m[4] - m[8]); q = [s / 4, (m[1] + m[3]) / s, (m[2] + m[6]) / s, (m[7] - m[5]) / s]; } else if (m[4] > m[8]) { const s = 2 * Math.sqrt(1 + m[4] - m[0] - m[8]); q = [(m[1] + m[3]) / s, s / 4, (m[5] + m[7]) / s, (m[2] - m[6]) / s]; } else { const s = 2 * Math.sqrt(1 + m[8] - m[0] - m[4]); q = [(m[2] + m[6]) / s, (m[5] + m[7]) / s, s / 4, (m[3] - m[1]) / s]; } return q; }

/* Sphere geometry: unit vectors in the Earth-fixed frame (z = north pole). */
export const vecOf = (lat, lon) => [Math.cos(lat * RAD) * Math.cos(lon * RAD), Math.cos(lat * RAD) * Math.sin(lon * RAD), Math.sin(lat * RAD)];
export const geoOf = (p) => ({ lat: Math.asin(clamp(p[2] / len(p), -1, 1)) / RAD, lon: Math.atan2(p[1], p[0]) / RAD });
/** Local axes at a unit vector: east, up, south (the scene's x, y, z). */
export function axes(u) { const e = unit([-u[1], u[0], 0]), n = cross(u, e); return { e, u, s: scale(n, -1), n }; }
export const go = (u, headingDeg, arc) => { const { e, n } = axes(u), d = add(scale(n, Math.cos(headingDeg * RAD)), e, Math.sin(headingDeg * RAD)); return unit(add(scale(u, Math.cos(arc)), d, Math.sin(arc))); };
export const arcOf = (a, b) => Math.atan2(len(cross(a, b)), dot(a, b));
export const headingOf = (a, b) => { const { e, n } = axes(a); return (Math.atan2(dot(b, e), dot(b, n)) / RAD + 360) % 360; };
