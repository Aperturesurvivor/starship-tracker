import ASCENT from './ascent.json' with { type: 'json' };
import { RAD, R_EARTH as R, WE, MU, add, scale, dot, cross, len, unit, clamp, smooth, lerp, curve, table, qmul, qslerp, qrot, qfrom, qbasis, vecOf, geoOf, axes, go, arcOf, headingOf } from './math.js';

/* Where Starship is, and how it points, at a mission time.

   Measured: speed, altitude and pitch of the reference ascent (webcast overlay and its attitude ball).
   Published: event times. Derived: attitude under thrust, from the acceleration that path needs.
   Estimated: everything else. Each state says which one applies in `source`. */

const LAT = 25.9967609, LON = -97.1580349, PADV = vecOf(LAT, LON), UP = [0, 1, 0];
const INC = 30.5 * RAD, H_ORBIT = 277e3, J2K = 1.5 * 1.08263e-3;
/** Heights of the booster and ship base above y = 0 when the arms hold them (m). */
export const CATCH = { booster: 67, ship: 47.3 }, STACK = 72.3;
const hms = (s) => { const [h, m, x] = s.split(':').map(Number); return h * 3600 + m * 60 + x; };

/** Event times (s). The defaults are the published Flight 16 timeline. */
export const TIMELINE = { maxq: 58, meco: 138, sep: 140, boostOn: 145, boostOff: 182, landOn: 364, land: 389, seco: 488, insOn: hms('00:25:56'), insOff: hms('00:26:16'), deployOn: hms('00:34:47'), deployOff: hms('01:15:10'), deorbitOn: hms('21:35:27'), deorbitOff: hms('21:35:37'), entry: hms('22:10:01'), transonic: hms('22:29:07'), subsonic: hms('22:29:47'), flipOn: hms('22:31:51'), flip: hms('22:31:52'), two: hms('22:32:01'), one: hms('22:32:08'), catch: hms('22:32:09') };
export const EVENTS = [['Liftoff', 0], ['Max Q', 'maxq'], ['Hot staging', 'sep'], ['Boostback', 'boostOn'], ['Booster catch', 'land'], ['Engine cutoff', 'seco'], ['Orbit insertion', 'insOn'], ['Satellite deploy', 'deployOn'], ['Deorbit burn', 'deorbitOn'], ['Entry', 'entry'], ['Transonic', 'transonic'], ['Landing flip', 'flip'], ['Ship catch', 'catch']];

export function createFlight({ timeline = {} } = {}) {
  const T = { ...TIMELINE, ...timeline };

  /* ---------- ascent: reference data, retimed to this flight's cutoff events ---------- */
  const warp = curve([[0, 0], [T.sep, 141], [T.seco, 490], [T.seco + 170, 660]]), vRef = table(ASCENT.v), hRef = table(ASCENT.h), NA = 660;
  const vA = [], hA = [], sA = [];
  for (let i = 0, h = 0, s = 0; i <= NA; i++) {
    const w = warp(i), v = vRef(w) * smooth(0, 3, i + 0.6), k = smooth(24, 44, i), prev = hA[i - 1] ?? 0;
    const g = Math.acos(clamp(1 - 1.6e-4 * i * i * 0.36, -1, 1)); h += (i ? (v + vA[i - 1]) / 2 : 0) * Math.cos(g * 1.0);
    vA.push(v); hA.push(lerp(h, hRef(w), k)); const vh = i ? hA[i] - prev : 0; s += i ? Math.sqrt(Math.max(0, ((v + vA[i - 1]) / 2) ** 2 - vh * vh)) * R / (R + hA[i]) : 0; sA.push(s);
  }
  const vAsc = table(vA), hAsc = table(hA), sAsc = table(sA);

  /* ---------- orbit: circular, in a plane that contains the pad at launch ---------- */
  const u0 = Math.PI - Math.asin(Math.sin(LAT * RAD) / Math.sin(INC)), lam = (u) => Math.atan2(Math.cos(INC) * Math.sin(u), Math.cos(u)), node0 = LON * RAD - lam(u0) + WE * 60;
  const kJ = J2K * (6378137 / (6378137 + H_ORBIT)) ** 2, n0 = Math.sqrt(MU / (6378137 + H_ORBIT) ** 3), raan = -kJ * n0 * Math.cos(INC), nu = n0 * (1 + kJ * (2 - 2.5 * Math.sin(INC) ** 2) + kJ * (1 - 1.5 * Math.sin(INC) ** 2));
  const onPlane = (u, t) => { const l = node0 + raan * t + lam(u) - WE * t; return [Math.cos(Math.asin(Math.sin(INC) * Math.sin(u))) * Math.cos(l), Math.cos(Math.asin(Math.sin(INC) * Math.sin(u))) * Math.sin(l), Math.sin(INC) * Math.sin(u)]; };
  let uSeco = u0; for (let k = 0; k < 40; k++) uSeco += sAsc(T.seco) / R - arcOf(PADV, onPlane(uSeco, T.seco)); // same distance flown as the reference
  const bearing = headingOf(PADV, onPlane(uSeco, T.seco));

  /* ---------- ship return: speed and height keys, then a path that ends at the arms ---------- */
  const e = T.entry, D = T.catch - e, tr = T.transonic, sb = T.subsonic, fl = T.flipOn;
  const vRet = curve([[e, 7143], [e + D * .18, 7190], [e + D * .36, 6980], [e + D * .50, 6200], [e + D * .60, 4700], [e + D * .69, 2900], [e + D * .76, 1700], [e + D * .81, 900], [tr, 335], [sb, 235], [sb + (fl - sb) * .5, 128], [fl, 82], [fl + 6, 52], [T.two, 32], [T.one - 1, 4], [T.catch, 0]]);
  const hRet = curve([[T.deorbitOn, H_ORBIT], [T.deorbitOn + (e - T.deorbitOn) * .5, 218e3], [e, 106e3], [e + D * .18, 84e3], [e + D * .36, 74.5e3], [e + D * .50, 68e3], [e + D * .60, 60e3], [e + D * .69, 49e3], [e + D * .76, 39e3], [e + D * .81, 31e3], [tr, 23.2e3], [sb, 16.6e3], [sb + (fl - sb) * .5, 7.4e3], [fl, 1010], [fl + 6, 560], [T.two, 330], [T.one - 1, CATCH.ship + 3], [T.catch, CATCH.ship]], -5, 0);
  const NR = 1400, dRet = new Array(NR + 1).fill(0), stepR = D / NR; // distance still to fly
  for (let i = NR - 1; i >= 0; i--) { const t = e + (i + 0.5) * stepR, vz = (hRet(t + .5) - hRet(t - .5)); dRet[i] = dRet[i + 1] + Math.sqrt(Math.max(0, vRet(t) ** 2 - vz * vz)) * stepR * R / (R + hRet(t)); }
  const toGo = (t) => table(dRet, stepR)(t - e);
  // Reported route: in from the west over northern Mexico, past the island, then a turn south to the tower.
  const route = (E, heading) => { const L = arcOf(E, PADV), pts = [E, go(E, heading, L * .33), go(E, heading, L * .66), vecOf(28.75, -103.6), vecOf(27.55, -98.7), vecOf(26.72, -97.02), vecOf(26.3, -96.98), PADV], N = 600, P = [], A = [0];
    const f = (x) => { const s = clamp(x, 0, 1) * (pts.length - 1), i = Math.min(pts.length - 2, Math.floor(s)), q = s - i, p = (k) => pts[clamp(k, 0, pts.length - 1)], m = (k) => { const a = p(k - 1), b = p(k), c = p(k + 1), l0 = Math.sqrt(arcOf(a, b)) || 1e-9, l1 = Math.sqrt(arcOf(b, c)) || 1e-9; return { a, b, c, l0, l1 }; };
      const l = arcOf(p(i), p(i + 1)), tan = (k) => { const { a, b, c } = m(k), d0 = arcOf(a, b), d1 = arcOf(b, c); if (!d0) return scale(add(c, b, -1), 1 / d1); if (!d1) return scale(add(b, a, -1), 1 / d0); return scale(add(scale(add(b, a, -1), d1 / d0), scale(add(c, b, -1), d0 / d1)), 1 / (d0 + d1)); };
      const q2 = q * q, q3 = q2 * q, a = p(i), b = p(i + 1), ta = tan(i), tb = tan(i + 1); return unit(add(add(scale(a, 2 * q3 - 3 * q2 + 1), scale(b, -2 * q3 + 3 * q2)), add(scale(ta, (q3 - 2 * q2 + q) * l), scale(tb, (q3 - q2) * l)))); };
    for (let i = 0; i <= N; i++) { P.push(f(i / N)); if (i) A.push(A[i - 1] + arcOf(P[i - 1], P[i]) * R); }
    return { total: A[N], at: (go) => { const s = A[N] - go; if (s <= 0) return P[0]; let lo = 0, hi = N; while (hi - lo > 1) { const k = (lo + hi) >> 1; A[k] <= s ? lo = k : hi = k; } const f = (s - A[lo]) / (A[hi] - A[lo] || 1); return unit(add(scale(P[lo], 1 - f), P[hi], f)); } }; };
  // The phase drift is solved so that the entry point is exactly one entry distance from the pad.
  const uOrb = (t, drift) => uSeco + nu * (t - T.seco) + drift * smooth(T.seco, T.entry, t);
  let drift = 0, back = null; const aim = () => { const E = onPlane(uOrb(e, drift), e), E2 = onPlane(uOrb(e + 5, drift), e + 5); back = route(E, headingOf(E, E2)); }; for (let k = 0; k < 30; k++) { aim(); drift += clamp((back.total - toGo(e)) / R, -0.3, 0.3) * 0.8; } aim();

  const fit = back.total / toGo(e);

  /* ---------- booster ---------- */
  const s0 = sAsc(T.sep), vh0 = sAsc(T.sep + .5) - sAsc(T.sep - .5), vz0 = hAsc(T.sep + .5) - hAsc(T.sep - .5), sBack = 101e3 * (s0 / 66e3), hAt = [[T.sep, hAsc(T.sep)], [150, 64.6e3], [160, 71.6e3], [172, 78.8e3], [T.boostOff, 83.9e3], [195, 88.9e3], [210, 91.6e3], [222, 92.3e3], [240, 90.7e3], [255, 87e3], [270, 81.1e3], [285, 73.7e3], [300, 63e3], [315, 50.7e3], [330, 36.3e3], [342, 23.5e3], [348, 17.3e3], [354, 11.6e3], [T.landOn - 2, 5.2e3], [T.landOn + 3, 2.6e3], [T.landOn + 9, 900], [T.landOn + 15, 260], [T.land - 5, 66], [T.land, CATCH.booster]];
  const hB = curve(hAt, vz0, 0), sB = (() => { const slope = (sBack - 900) / (T.landOn - 8 - T.boostOff), q = curve([[T.boostOff, sBack], [T.landOn - 8, 900], [T.landOn + 8, 42], [T.land - 4, 3], [T.land, 0]], -slope, 0), H = T.boostOff - T.sep;
    return (t) => { if (t >= T.boostOff) return q(t); const x = (t - T.sep) / H, a = s0, b = sBack, x2 = x * x, x3 = x2 * x; return (2 * x3 - 3 * x2 + 1) * a + (x3 - 2 * x2 + x) * H * vh0 + (-2 * x3 + 3 * x2) * b + (x3 - x2) * H * -slope; }; })();

  /* ---------- positions ---------- */
  const place = (dir, h) => ({ dir, h });
  const ascentPos = (t) => place(go(PADV, bearing, sAsc(t) / R), hAsc(t));
  const hCoast = curve([[T.seco + 60, hAsc(T.seco + 60)], [T.seco + 420, 234e3], [T.insOn, H_ORBIT]], hAsc(T.seco + 60.5) - hAsc(T.seco + 59.5), 0), hUp = (t) => t < T.seco + 60 ? hAsc(t) : lerp(hAsc(t), hCoast(t), smooth(T.seco + 60, T.seco + 110, t));
  function shipPos(t) {
    if (t <= 0) return place(PADV, 0);
    if (t < T.seco + 120) { const a = ascentPos(t); if (t <= T.seco) return a; const o = onPlane(uOrb(t, drift), t), k = smooth(T.seco, T.seco + 120, t); return place(unit(add(scale(a.dir, 1 - k), o, k)), hUp(t)); }
    if (t < T.deorbitOn) return place(onPlane(uOrb(t, drift), t), t < T.insOn ? hUp(t) : H_ORBIT);
    if (t < e) return place(onPlane(uOrb(t, drift), t), hRet(t));
    return place(back.at(toGo(Math.min(t, T.catch)) * fit), hRet(t));
  }
  const boosterPos = (t) => t <= T.sep ? ascentPos(Math.max(0, t)) : place(go(PADV, bearing, sB(Math.min(t, T.land)) / R), hB(t));
  const xyz = (p) => scale(p.dir, R + p.h);

  /* ---------- attitude ---------- */
  /** Direction of thrust along a path, as local east-up-south: what the engines must push to fly it. */
  function thrustDir(pos, t, d) {
    const spin = (p, x) => { const c = Math.cos(WE * x), s = Math.sin(WE * x); return [p[0] * c - p[1] * s, p[0] * s + p[1] * c, p[2]]; };
    const a = spin(xyz(pos(t - d)), -d), b = xyz(pos(t)), c = spin(xyz(pos(t + d)), d), acc = scale(add(add(a, c), b, -2), 1 / (d * d)), f = add(acc, unit(b), MU / dot(b, b)), x = axes(unit(b)); return unit([dot(f, x.e), dot(f, x.u), dot(f, x.s)]);
  }
  const tilt = (elev, heading) => [Math.cos(elev) * Math.sin(heading * RAD), Math.sin(elev), -Math.cos(elev) * Math.cos(heading * RAD)];
  const elevOf = (n) => Math.asin(clamp(n[1], -1, 1)), NP = T.seco + 1, raw = [];
  for (let t = 0; t < NP; t++) { const d = t < 40 ? 4 : 6, lo = t < T.sep ? 0 : T.sep, hi = t < T.sep ? T.sep : T.seco; const n = thrustDir(ascentPos, clamp(t, lo + d, hi - d), d); raw.push(elevOf(n)); }
  const pitch = raw.map((_, t) => { let s = 0, w = 0; const W = t < T.sep ? 9 : 22; for (let k = -W; k <= W; k++) { const j = t + k; if (j < 0 || j >= NP || (j < T.sep) !== (t < T.sep)) continue; const g = Math.exp(-3 * (k / W) ** 2); s += raw[j] * g; w += g; } return s / w; });
  // Pitch read off the attitude ball of the Flight 15 webcast (README: attitude).
  const ball = curve([[0, 90], [9, 89.6], [30, 77.8], [64, 61.6], [139, 40.4], [152, 37.5]], 0); for (let t = 0; t < NP; t++) pitch[t] = lerp(ball(t) * RAD, pitch[t], smooth(T.sep + 2, T.sep + 40, t));
  const pitchAt = table(pitch), headAt = (pos, t) => { const a = pos(t - 1).dir, b = pos(t + 1).dir; return arcOf(a, b) < 1e-9 ? bearing : headingOf(a, b); };
  const upright = [0, 0, 0, 1], roll = (deg) => [0, Math.sin(-deg * RAD / 2), 0, Math.cos(deg * RAD / 2)], along = (elev, heading, spin = 0) => qmul(qfrom(UP, tilt(elev, heading)), roll(spin));
  const SPIN = 110, spinUp = (t) => SPIN * smooth(33, 60, t); // the ball shows the tiles turn to the upper side after T+30
  /** Nose and belly directions (local) to a rotation. Body: y = nose, z = heat shield side. */
  const pose2 = (nose, belly) => { const y = unit(nose), x = unit(cross(y, belly)), z = cross(x, y); return qbasis(x, y, z); };
  const blend = (t, keys) => { let q = keys[0][2](t); for (const [a, b, f] of keys.slice(1)) { if (t <= a) break; q = qslerp(q, f(t), smooth(a, b, t)); } return q; };
  const launch = (t) => t <= 0 ? upright : along(pitchAt(t), lerp(bearing, headAt(ascentPos, Math.max(60, t)), smooth(60, 120, t)), spinUp(t));
  const prograde = (t) => { const h = headAt(shipPos, t); return pose2(tilt(0, h), [0, -1, 0]); };
  const yawed = (t) => { const h = headAt(shipPos, t), k = smooth(T.deorbitOn - 600, T.deorbitOn - 480, t) - smooth(T.deorbitOff + 120, T.deorbitOff + 300, t); return pose2(tilt(0, h + 180 * k), [0, -1, 0]); };
  const glide = (t) => { const p = shipPos(t), a = shipPos(t - .5), b = shipPos(t + .5), g = Math.atan2(b.h - a.h, Math.max(1, arcOf(a.dir, b.dir) * R)), h = headAt(shipPos, Math.min(t, T.catch - 25)), aoa = lerp(66, 62, smooth(e, tr, t)) * RAD, el = g + aoa; return pose2(tilt(el, h), tilt(el - Math.PI / 2, h)); };
  const flop = () => pose2([0, 0.05, 1], [0, -1, 0]);
  const shipAtt = [[0, 0, launch], [T.seco + 30, T.seco + 150, prograde], [T.deorbitOn - 601, T.deorbitOn - 600, yawed], [e - 500, e - 120, glide], [tr, sb + 30, flop], [T.flip - 0.5, T.flip + 6, () => upright]];
  const bSpin = (t) => SPIN * (1 - smooth(T.boostOff + 5, T.boostOff + 60, t));
  // The nose goes up and over: 57 degrees at T+145 on the ball, then tail toward the ocean.
  const over = (t) => along(lerp(pitchAt(T.sep - 2), 168 * RAD, smooth(T.sep, T.sep + 22, t)), bearing, bSpin(t));
  const fall = (t) => { const vz = hB(t + .5) - hB(t - .5), vh = sB(t + .5) - sB(t - .5); return along(Math.atan2(Math.max(20, -vz), clamp(-vh * -1, -900, 900) * -1), bearing); };
  const boostAtt = [[0, 0, launch], [T.sep, T.sep + 1, over], [T.boostOff + 2, T.boostOff + 45, (t) => along(100 * RAD, bearing, bSpin(t))], [262, 310, fall], [T.landOn - 4, T.landOn + 14, () => upright]];

  /* ---------- live corrections from webcast readings ---------- */
  const LOG = { ship: [], booster: [] }; // {t, dh: height correction, kv: speed ratio}
  const fix = (t, k) => { const L = LOG[k]; if (!L.length) return { dh: 0, kv: 1 }; let a = L[0], b = L[L.length - 1]; if (t >= b.t) a = b; else if (t > a.t) { let lo = 0, hi = L.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; L[m].t <= t ? lo = m : hi = m; } a = L[lo]; b = L[hi]; } else b = a;
    const x = b.t > a.t ? (t - a.t) / (b.t - a.t) : 0, end = k === 'ship' ? T.catch : T.land, fade = (t > b.t ? 1 - smooth(b.t + 20, b.t + 90, t) : t < a.t ? 1 - smooth(0, 30, a.t - t) : b.t - a.t > 60 ? 1 - smooth(20, 30, Math.min(t - a.t, b.t - t)) : 1) * (1 - smooth(end - 25, end - 8, t)); return { dh: lerp(a.dh, b.dh, x) * fade, kv: 1 + (lerp(a.kv, b.kv, x) - 1) * fade, on: fade > 0.01 }; };

  function source(t) { return t < T.sep ? 'reference' : t < T.seco + 170 ? 'reference' : t < T.deorbitOn ? 'orbit' : 'estimate'; }
  const speed = (pos, t) => { const d = .5, a = xyz(pos(t - d)), b = xyz(pos(t + d)); return len(add(b, a, -1)) / (2 * d); };
  /** Everything the viewer needs at mission time t (s). Heights are above the pad's zero level. */
  function state(t) {
    const f = fix(t, 'ship'), fb = fix(t, t > T.sep ? 'booster' : 'ship'), sp = shipPos(t), split = t > T.sep, bp = split ? boosterPos(t) : sp;
    const q = blend(t, shipAtt), sl = t < T.sep - 1 ? 0 : t < T.seco ? 3 : t >= T.insOn && t < T.insOff ? 1 : t >= T.deorbitOn && t < T.deorbitOff ? 1 : t >= T.flipOn && t < T.two ? 3 : t >= T.two && t < T.one ? 2 : t >= T.one && t < T.catch ? 1 : 0;
    const be = t < -2.5 ? 0 : t < 0 ? 33 : t < T.meco ? 33 : t < T.boostOn ? 5 : t < T.boostOn + 4 ? 13 : t < T.boostOff ? 33 : t < T.landOn ? 0 : t < T.landOn + 7 ? 13 : t < T.land ? 5 : 0;
    // Turns are about the centre of mass: shift the base so that point stays on the path.
    const nose = (r) => qrot(r, UP), bq = split ? blend(t, boostAtt) : q, nR = nose(q), nB = nose(bq), ref = split ? unit(add(scale(tilt(pitchAt(T.sep), bearing), 1 - smooth(200, 290, t)), UP, smooth(200, 290, t))) : nB, sref = t > e ? UP : nR;
    return { t, source: f.on ? 'webcast' : source(t), sourceB: fb.on ? 'webcast' : 'estimate', split,
      ship: { base: add(add(scale(nR, STACK * (1 - smooth(T.seco, T.seco + 100, t))), sref, 20), nR, -20), dir: sp.dir, h: Math.max(0, sp.h + f.dh), q, speed: (t <= 0 ? 0 : t < T.seco ? vAsc(t) : speed(shipPos, t)) * f.kv, sl, vac: t >= T.sep - 1 && t < T.seco - 1 ? 3 : 0, throttle: smooth(0, 1.2, t - (T.sep - 1)), landed: t >= T.catch },
      booster: { base: add(scale(ref, 30), nB, -30), dir: bp.dir, h: Math.max(0, bp.h + fb.dh), q: bq, speed: (t <= 0 ? 0 : split ? speed(boosterPos, t) : vAsc(t)) * fb.kv, engines: be, landed: t >= T.land } };
  }
  /** Mission phase in plain words. */
  function phase(t) { const p = [[-1e9, 'Before launch'], [0, 'Ascent'], [T.sep, 'Ship ascent, booster return'], [T.land, 'Ship ascent'], [T.seco, 'Coast'], [T.insOn, 'Orbit insertion burn'], [T.insOff, 'In orbit'], [T.deployOn, 'In orbit, satellite deploy'], [T.deployOff, 'In orbit'], [T.deorbitOn, 'Deorbit burn'], [T.deorbitOff, 'Coast to entry'], [T.entry, 'Atmospheric entry'], [T.subsonic, 'Belly flop'], [T.flipOn, 'Landing burn'], [T.catch, 'Flight complete']]; let r = p[0][1]; for (const [a, n] of p) if (t >= a) r = n; return r; }
  /** Adds a webcast reading (m/s, m) for 'ship' or 'booster'. Wrong-looking values are dropped. */
  function observe(k, t, { speed: v = null, alt = null }) {
    const L = LOG[k], pos = k === 'ship' ? shipPos : boosterPos, h = pos(t).h, vm = t <= 0 ? 0 : k === 'ship' && t < T.seco ? vAsc(t) : speed(pos, t); while (L.length && L[L.length - 1].t >= t) L.pop(); const p = L[L.length - 1], near = p && t - p.t < 15, f = { t, dh: near ? p.dh : 0, kv: near ? p.kv : 1 }, blend = near ? 0.2 : 1; let ok = false;
    if (alt !== null && Math.abs(alt - h) < 3000 + 0.35 * h) { const step = alt < 100e3 ? 50 : 500, d = alt - h; f.dh += ((Math.abs(d) < step ? 0 : d) - f.dh) * blend; ok = true; }
    if (v !== null && vm > 15 && v / vm > 0.6 && v / vm < 1.7) { f.kv += (v / vm - f.kv) * blend; ok = true; }
    if (ok) { L.push(f); if (L.length > 20000) L.shift(); } return ok;
  }
  return { T, state, phase, observe, bearing, drift, entryRange: back.total, pitch, ground: (t) => geoOf(shipPos(t).dir), groundBooster: (t) => geoOf(boosterPos(t).dir), events: EVENTS.map(([n, k]) => [n, typeof k === 'number' ? k : T[k]]) };
}
export { LAT, LON, PADV, R };
