/* Bakes webcast telemetry (flight-replay CSV, MIT) into the smooth reference ascent used by src/flight/model.js.
   usage: node tools/bake-flight.mjs telemetry.csv src/flight/ascent.json */
import { readFileSync, writeFileSync } from 'node:fs';
const [, , src, out] = process.argv, [head, ...rows] = readFileSync(src, 'utf8').trim().split('\n').map((l) => l.split(','));
const col = Object.fromEntries(head.map((h, i) => [h, i])), get = (v) => rows.filter((r) => r[col.vehicle] === v).map((r) => ({ t: +r[col.t], v: r[col.speed_kmh] === '' ? null : +r[col.speed_kmh] / 3.6, h: r[col.alt_km] === '' ? null : +r[col.alt_km] * 1000, vr: r[col.speed_status] === 'read', hr: r[col.alt_status] === 'read' }));
/** Local quadratic fit: removes the display rounding without shifting the curve. */
function smooth(p, half, breaks) {
  return p.map(({ t }) => {
    const lo = Math.max(-1e9, ...breaks.filter((b) => b <= t)), hi = Math.min(1e9, ...breaks.filter((b) => b > t));
    const q = p.filter((s) => s.y != null && Math.abs(s.t - t) <= half && s.t >= lo && s.t < hi + 0.01); if (q.length < 4) return p.find((s) => s.t === t).y;
    const A = [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]]; for (const s of q) { const x = s.t - t, w = (1 - (Math.abs(x) / (half + 1)) ** 3) ** 3, b = [1, x, x * x]; for (let i = 0; i < 3; i++) { for (let j = 0; j < 3; j++) A[i][j] += w * b[i] * b[j]; A[i][3] += w * b[i] * s.y; } }
    for (let i = 0; i < 3; i++) { const d = A[i][i]; for (let j = i; j < 4; j++) A[i][j] /= d; for (let k = 0; k < 3; k++) if (k !== i) { const f = A[k][i]; for (let j = i; j < 4; j++) A[k][j] -= f * A[i][j]; } }
    return A[0][3];
  });
}
const ship = get('ship').filter((p) => p.t <= 665);
const v = smooth(ship.map((p) => ({ t: p.t, y: p.v })), 4, [138, 146, 488]), h = smooth(ship.map((p) => ({ t: p.t, y: p.h - 100 * Math.max(0, 1 - p.t / 12) })), 9, []);
const r1 = (a) => a.map((x) => Math.round(x * 10) / 10);
writeFileSync(out, JSON.stringify({ source: 'Starship Flight 15 webcast overlay, read by flight-replay (github.com/egnaro9/flight-replay, MIT)', modelledAltitude: [139, 419], v: r1(v), h: r1(h.map((x) => Math.max(0, x))) }));
console.log(ship.length, 'samples', ship.filter((p) => p.vr).length, 'speeds read', ship.filter((p) => p.hr).length, 'altitudes read');
