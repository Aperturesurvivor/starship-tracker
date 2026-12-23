import * as THREE from 'three';
import { createFlight, CATCH, STACK, PADV, R } from './model.js';
import { RAD, WE, arcOf, headingOf, axes, dot, scale, add, vecOf, geoOf, clamp, smooth, len } from './math.js';
import { createPlume, createPlasma } from './effects.js';
import { createCloud, createVeil } from './cloud.js';
import { createVents } from './vents.js';
import { frostState, createVapour, createIce } from './cold.js';
import { createTorch } from './torch.js';
import { GROUND_Y } from '../frame.js';

/** Unit vector to the sun in the Earth-fixed frame (about 0.01 degree). */
export function sunVector(ms) {
  const d = ms / 86400000 - 10957.5, g = (357.529 + 0.98560028 * d) * RAD, L = 280.459 + 0.98564736 * d, l = (L + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD, e = (23.439 - 3.6e-7 * d) * RAD;
  const ra = Math.atan2(Math.cos(e) * Math.sin(l), Math.cos(l)), dec = Math.asin(Math.sin(e) * Math.sin(l)), gm = (280.46061837 + 360.98564736629 * d) * RAD; return vecOf(dec / RAD, (ra - gm) / RAD);
}
const NEAR_LIMIT = 60e3;

/** Drives the 3D scene from the flight model. The scene stays a flat map near the pad and follows the vehicle far from it. */
export function createView({ uniforms, scene, camera, controls, noise, sky, vehicle, pose, site, ground, coarse }) {
  const { stack, booster, ship } = vehicle, origin = new THREE.Vector3();
  const plumeB = createPlume(noise, [[4.4, 20, 9], [2.5, 10, 0], [1.1, 3, 0]], 0.65), plumeS = createPlume(noise, [[1.05, 3, 60], [1.05, 1, 180], [2.95, 3, 0]], 0.68), plasma = createPlasma(noise);
  const steam = createCloud(noise, sky.uniforms, coarse, { along: 33.2 * RAD, floorY: GROUND_Y }), veil = createVeil(noise, sky.uniforms, coarse), vents = createVents(noise, sky.uniforms, coarse ? 90 : 240, GROUND_Y); if (coarse) { plumeB.material.defines.STEPS = plumeS.material.defines.STEPS = 18; plasma.material.defines.STEPS = 26; }
  const vapour = createVapour(noise, sky.uniforms, coarse), ice = createIce(coarse ? 260 : 900, sky.uniforms), torch = createTorch(noise), sunB = new THREE.Vector3(), all = [plumeB, plumeS, plasma, veil, steam, vents, vapour, ice, torch];
  for (const o of all) { o.visible = false; scene.add(o); }
  /** The exhaust as a light on the pad, the tower and the clouds. */
  const glow = new THREE.PointLight(0xffa25a, 0, 700, 1.9); scene.add(glow); let flight = null, T0 = 0, S = null, focus = 'ship', near = true; const pad = { open: 0.86, height: 127, fuel: 1 };
  const pf2 = new THREE.Vector3(), q = new THREE.Quaternion(), v = new THREE.Vector3(), w = new THREE.Vector3(), pl = new THREE.Vector4();
  /** Position on the flat map round the pad: x east, z south, y height. */
  const flat = (p) => { const a = arcOf(PADV, p.dir) * R, h = headingOf(PADV, p.dir) * RAD; return v.set(a * Math.sin(h), p.h, -a * Math.cos(h)); };
  /** Position relative to another point, in that point's local axes. */
  const relative = (p, o) => { const ax = axes(o.dir), d = add(scale(p.dir, R + p.h), scale(o.dir, R + o.h), -1); return v.set(dot(d, ax.e), dot(d, ax.u), dot(d, ax.s)); };

  function place(t, ms) {
    S = flight.state(t); const F = S[focus], pf = flat(F), isNear = Math.hypot(pf.x, pf.z) < NEAR_LIMIT && F.h < NEAR_LIMIT; w.copy(pf); pf2.copy(pf);
    if (isNear) origin.set(0, 0, 0); else origin.copy(w);
    near = isNear; const gone = S.t > 7200;
    for (const [k, o] of [['ship', ship], ['booster', booster]]) {
      const s = S[k]; o.visible = !(k === 'booster' && gone) && (k === focus || arcOf(s.dir, F.dir) * R < 400e3); if (!o.visible) continue;
      if (isNear) o.position.copy(flat(s)); else if (k === focus) o.position.set(0, 0, 0); else o.position.copy(relative(s, F));
      o.position.x += s.base[0]; o.position.y += s.base[1]; o.position.z += s.base[2]; o.quaternion.set(...s.q); o.updateMatrixWorld(true);
    }
    const T = flight.T;
    // Launch site: arms, fuel arm.
    const atPad = isNear; for (const o of site) o.visible = atPad;
    if (atPad) { const bc = smooth(T.land - 60, T.land - 25, t), bs = smooth(T.land - 3, T.land + 1.5, t), sc = smooth(T.catch - 60, T.catch - 25, t), ss = smooth(T.catch - 3, T.catch + 1.5, t), rest = smooth(1200, 7000, t) * (1 - sc);
      const n = { fuel: 1 - smooth(9, 24, t), height: 127 - 26.6 * sc, open: gone || t > T.catch - 60 ? 0.86 + (0.2 - 0.86) * ss : 0.86 + (0.2 - 0.86) * bs };
      if (['open', 'height', 'fuel'].some((k) => Math.abs(n[k] - pad[k]) > 1e-4)) { Object.assign(pad, n); pose(pad); } }
    // Exhaust
    const vac = (h) => 1 - Math.exp(-Math.max(0, h) / 11000), B = S.booster, H = S.ship, floorOf = (o, s) => { const up = v.set(0, 1, 0).applyQuaternion(q.copy(o.quaternion).invert()); return pl.set(up.x, up.y, up.z, isNear ? o.position.y - GROUND_Y + (Math.hypot(o.position.x, o.position.z) < 60 ? -2 : 0) : 1e6); };
    const e = B.engines, ignite = t < 0 ? smooth(-2.5, -0.4, t) : 1, on = e >= 33 ? [ignite, ignite, ignite] : e >= 13 ? [0, 1, 1] : e >= 5 ? [0, 0.2, 1] : t > T.land - 1 && t < T.land + 5 ? [0, 0, 0.014 * (1 - smooth(T.land + 1, T.land + 5, t))] : [0, 0, 0]; // after the cutoff the last propellant burns off below the engines
    plumeB.position.copy(booster.position); plumeB.quaternion.copy(booster.quaternion); plumeB.set(booster.visible ? on : [0, 0, 0], vac(B.h), e >= 33 ? 4.4 : e >= 13 ? 2.5 : 1.3, t, floorOf(booster, B));
    torch.position.copy(booster.position); torch.quaternion.copy(booster.quaternion); torch.set(isNear && booster.visible ? smooth(T.land - 1.2, T.land - .4, t) * (1 - smooth(T.land + 2.5, T.land + 6, t)) : 0, t);
    const thr = H.throttle ?? 1; plumeS.position.copy(ship.position); plumeS.quaternion.copy(ship.quaternion); plumeS.set(ship.visible ? [H.sl > 1 ? thr : 0, H.sl === 1 ? 1 : 0, H.vac ? thr : 0] : [0, 0, 0], vac(H.h), H.vac ? 2.95 : 1.05, t, floorOf(ship, H));
    // Entry heating: grows with speed cubed and the square root of density.
    const heat = t > T.entry - 60 && t < T.transonic ? Math.min(1.3, Math.sqrt(Math.exp(-(H.h - 60e3) / 7200)) * (H.speed / 7000) ** 3 * 1.1) * smooth(108e3, 88e3, H.h) : 0;
    if (heat > 0.004 && ship.visible) { const a = flight.state(t - 0.25).ship, d = relative(H, a).normalize(); plasma.position.copy(ship.position); plasma.quaternion.copy(ship.quaternion); plasma.set(heat, d.clone().applyQuaternion(q.copy(ship.quaternion).invert()), t); } else plasma.visible = false;
    { const nB = booster.visible ? on[0] * 20 + on[1] * 10 + on[2] * 3 : 0, nS = ship.visible && isNear ? H.sl * thr : 0, b = nB >= nS, k = isNear ? (b ? nB : nS) : 0, src = b ? booster : ship; v.set(0, -9 - 0.4 * k, 0).applyQuaternion(src.quaternion).add(src.position); v.y = Math.max(v.y, GROUND_Y + 5); const fl = 1 + 0.07 * Math.sin(t * 61) + 0.05 * Math.sin(t * 97.3);
      glow.position.copy(v); glow.intensity = v.y < 900 ? 9000 * Math.sqrt(k / 33) * fl : 0; steam.lit(v, 24000 * Math.sqrt(k / 33) * fl, 12 * (k / 33) * fl * (1 - smooth(50, 170, src.position.y))); }
    if (isNear) steam.set(t, t < T.land - 60 ? [{ from: -5, to: 8, kind: 'dome', size: 1, share: 0.18 }, { from: -1.7, to: 7, kind: 'jet', size: 1, share: 1 }] : t < 7200 ? [{ from: T.land - 8, to: T.land + 1, kind: 'ring', size: 0.78, share: 1 }] : [{ from: T.catch - 9, to: T.catch + 0.5, kind: 'ring', size: 0.7, share: 1 }]); else steam.visible = false;
    veil.set(isNear ? smooth(T.land - 12, T.land - 2, t) * (1 - smooth(T.land + 25, T.land + 80, t)) : 0, t - T.land);
    if (isNear) vents.set(t, t < 0 ? smooth(-240, -200, t) * (1 - smooth(-2.2, -.8, t)) : 0, camera); else vents.visible = false;
    // Frost, vapour and falling ice.
    const cold = frostState(t, T); uniforms.uFrostB.value.set(...cold.booster); uniforms.uFrostS.value.set(...cold.ship);
    const ax = axes(F.dir), s = sunVector(ms), l = [dot(s, ax.e), dot(s, ax.u), dot(s, ax.s)];
    if (isNear && booster.visible) {
      const joined = !S.split, up = 1 - smooth(1, 26, B.speed), caught = smooth(T.land, T.land + 8, t) * (1 - smooth(T.land + 500, T.land + 2400, t)), pre = t < T.sep ? smooth(-2900, -1500, t) : 0, mach = B.speed / Math.max(300, 343 - B.h * 0.004), collar = joined && B.h < 16e3 ? Math.exp(-(((mach - 1.03) / 0.11) ** 2)) : 0;
      vapour.position.copy(booster.position); vapour.quaternion.copy(booster.quaternion); sunB.set(l[0], l[1], l[2]).applyQuaternion(q.copy(booster.quaternion).invert());
      vapour.set({ sheet: Math.max(pre * up, caught * 0.5), ship: joined ? pre * (t < 0 ? 0.45 : 1) : 0, vents: Math.max(pre * (1 - smooth(-3, 6, t)), caught * 0.5), cone: collar, rush: joined ? smooth(1, 7, t) * (1 - smooth(45, 85, t)) : 0, high: smooth(9, 20, t), fill: cold.booster[1], top: joined ? 104 : 71 }, t, sunB);
    } else vapour.visible = false;
    if (isNear) ice.set(t, GROUND_Y + 0.2); else ice.visible = false;
    return { S, F, near, axes: ax, flat: pf2, sun: { elev: Math.asin(clamp(l[1], -1, 1)) / RAD, az: Math.atan2(l[0], l[2]) / RAD }, mid: centre(focus, new THREE.Vector3()) };
  }
  /** Middle of the vehicle, for the camera and the shadow frustum. */
  function centre(k, out) { const T = flight.T, x = smooth(T.sep, T.sep + 5, S.t), o = k === 'ship' ? ship : booster; return out.set(0, k === 'ship' ? -32 + 55 * x : 40 - 12 * x, 0).applyQuaternion(o.quaternion).add(o.position); }
  return { place, centre, steam, refresh() { pad.open = -1; }, origin, get near() { return near; }, get state() { return S; }, get flight() { return flight; }, get T0() { return T0; }, get focus() { return focus; }, set focus(k) { focus = k; },
    load(opts) { T0 = opts.T0; flight = createFlight(opts);
      const at = (t) => { const b = flight.state(t).booster, p = flat(b); return [p.x + b.base[0], p.y + b.base[1], p.z + b.base[2]]; };
      ice.plan((t) => { const a = at(t), b = at(t + 0.2); return { p: a, v: a.map((x, i) => (b[i] - x) / 0.2) }; }); }, hide() { glow.intensity = 0; for (const o of all) o.visible = false; },
    /** Frost and vapour in the inspection mode, from the slider. */
    inspect(k, sep = 0) { uniforms.uFrostB.value.set(k, 1); uniforms.uFrostS.value.set(k, 1); vapour.position.set(0, 0, 0); vapour.quaternion.identity(); const on = sep < 0.05 ? k : 0; vapour.set({ sheet: on, ship: 1, vents: on * 0.8, top: 104 }, 40, sky.sun); },
    restore() { this.hide(); origin.set(0, 0, 0); for (const o of site) o.visible = true; booster.visible = ship.visible = true; booster.position.set(0, 0, 0); booster.quaternion.identity(); ship.quaternion.identity(); ship.position.set(0, STACK, 0); stack.updateMatrixWorld(true); Object.assign(pad, { open: -1 }); } };
}
export { CATCH };
