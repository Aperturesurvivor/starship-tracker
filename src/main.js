import { AIR, HAZE } from './flight/baked.js';
import * as THREE from 'three';
import { photo, loadPhoto } from './photo.js';
import { loadGround } from './ground.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { noiseVolume } from './noise.js';
import { Sky } from './sky.js';
import { buildVehicle, BOOSTER_H } from './vehicle.js';
import { SiteMap, buildApron, Ground, FLATS_Y } from './site.js';
import { buildPad } from './pad.js';
import { buildComplex, buildScrub } from './complex.js';
import { createGrass } from './grass.js';
import { splitShadows } from './shadows.js';
import { GROUND_Y, geoToScene, headingToAz } from './frame.js';
import { createPost } from './post.js';
import { createView } from './flight/view.js';
import { createUI } from './flight/ui.js';
import { level, stepDown, isBlank, openContext, note, settled, speed } from './device.js';
import { progress, stretch, stop } from './load.js';
import { JITTER } from './flight/effects.js';
import { KNOWN, COVER, currentFlight, clockOffset } from './flight/live.js';
import LAND from './flight/land.png';
import GULF from './flight/land-gulf.png';

const $ = (s) => document.querySelector(s);
const coarse = matchMedia('(pointer: coarse)').matches, pause = (ms = 0) => new Promise((r) => setTimeout(r, ms));

const renderer = new THREE.WebGLRenderer({ ...await openContext($('#view')), antialias: false });
renderer.toneMapping = THREE.AgXToneMapping; renderer.debug.checkShaderErrors = import.meta.env.MODE !== 'production'; // the check makes the first load wait for each shader
/** No picture: go to a lighter level, or say why. */
const failed = (why) => { if (import.meta.env.MODE === 'check') note(why); if (!stepDown()) { document.body.classList.remove('ready'); stop(`The 3D view cannot draw on this device: ${why}.`); } };
renderer.domElement.addEventListener('webglcontextlost', (e) => { e.preventDefault(); failed('the graphics memory ran out'); });
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.shadowMap.autoUpdate = false;

if (import.meta.env.MODE === 'check') { const g = renderer.getContext(), i = g.getExtension('WEBGL_debug_renderer_info'); note(`${i ? g.getParameter(i.UNMASKED_RENDERER_WEBGL) : ''}, texture ${renderer.capabilities.maxTextureSize}, ${g.getSupportedExtensions().filter((n) => /float/.test(n)).join(' ')}`); }
stretch(0.2, 1); progress(0.02, 'Building the vehicle');
const scene = new THREE.Scene(); scene.fog = new THREE.FogExp2(0, 0); scene.fog.color.setRGB(...AIR); // sea air between the camera and distant objects
splitShadows();
const camera = new THREE.PerspectiveCamera(30, 1, 0.5, 40000);
const noise = noiseVolume();
const uniforms = { uNoise: { value: noise }, uPhoto: photo, uFrost: { value: new THREE.Vector2() }, uFrostB: { value: new THREE.Vector2(0, 1) }, uFrostS: { value: new THREE.Vector2(0, 1) } };
const sky = new Sky(renderer, noise, coarse); scene.add(sky.mesh);
const vehicle = buildVehicle(uniforms), { stack, ship } = vehicle; scene.add(stack);
 await pause(); if (coarse) stack.traverse((o) => { if (o.userData.engine) o.castShadow = false; });
/* The launch site is large. It is built the first time that a view needs it. */
const map = new SiteMap(level > 1 ? 1024 : 2048), site = []; let pose = () => {}, pad = null, building = null;
const photos = Promise.all([loadPhoto(), loadGround(coarse, Math.min(8, renderer.capabilities.getMaxAnisotropy()))]).then(() => { fresh = true; wake(); }, () => { /* the surfaces keep their generated look */ });
let grass = null, gear = null; // vehicles and lifts: the pad is cleared for launch, from about three hours before (estimate)
const clearPad = () => { const on = mode === 'inspect' || clock.t < -10800; if (gear && gear.visible !== on) { gear.visible = on; wide.shadow.needsUpdate = shadowDirty = true; } };
/** Builds the launch site one time. A quiet build shows no bar, because the site is not in view. */
const buildSite = (quiet = false) => { document.body.classList.toggle('quiet', quiet); return building ??= makeSite(); };
const makeSite = async () => {
  if (document.body.classList.contains('ready')) stretch(0, 1); progress(0.02, 'Building the launch site'); document.body.classList.add('building'); await pause(20); map.paint(); progress(0.12); await pause();
  const P = buildPad(uniforms); pad = P.pad; pad.updateMatrixWorld(); progress(0.2); await pause();
  const trench = [[-42, -9.15], [42, -9.15], [42, 9.15], [-42, 9.15]].map(([x, z]) => { const v = new THREE.Vector3(x, 0, z).applyMatrix4(pad.matrixWorld); return [v.x, v.z]; });
  const parts = [pad, buildApron(uniforms, trench)]; progress(0.24); await pause(); parts.push(buildComplex(uniforms, P.material, P.towerGeometry)); progress(0.3); await pause(); parts.push(buildScrub(map, uniforms, FLATS_Y, coarse ? 0.4 : 1)); progress(0.34); await pause();
  for (const o of parts) { scene.add(o); site.push(o); } grass = createGrass(sky.uniforms, noise, FLATS_Y, coarse); scene.add(grass); site.push(grass); pose = P.pose; gear = parts[2].userData.gear; clearPad(); await Promise.race([photos, pause(4000)]); await compile(0.36, 'Preparing the graphics'); map.ready = true; wide.shadow.needsUpdate = shadowDirty = true; view.refresh(); document.body.classList.remove('building'); wake();
};
const ground = new Ground(uniforms, sky.uniforms, map); scene.add(ground.mesh);

const sun = new THREE.DirectionalLight(0xffffff, 1); sun.castShadow = true;
sun.shadow.mapSize.setScalar(Math.min((coarse ? 4096 : 8192) >> Math.min(level, 1), renderer.capabilities.maxTextureSize)); sun.shadow.normalBias = 0.035; sun.shadow.bias = -0.00012; sun.shadow.radius = 1.2;
// A second map covers the rest of the site at lower detail; each pixel uses one of the two.
const wide = new THREE.DirectionalLight(0xffffff, 1); wide.castShadow = true; wide.shadow.mapSize.setScalar((coarse ? 2048 : 4096) >> Math.min(level, 1)); wide.shadow.normalBias = 0.25; wide.shadow.bias = -0.0004; wide.shadow.autoUpdate = false;
const fill = new THREE.HemisphereLight(0xb9c8e6, 0x5a6272, 0); // starlight and cabin-camera gain on the night side
scene.add(sun, sun.target, wide, wide.target, fill);

const state = { sun: 13, az: headingToAz(114), sep: 0, frost: 1 };
let shadowDirty = true, baseExp = 1, ev = 1, mode = 'flight';
function light() {
  sky.setDetail(512); sky.setView(0, false); ground.radius.value = 1e6;
  applyLight(sky.update(state.sun, state.az)); fitShadow(); if (mode === 'inspect') view.inspect(state.frost, state.sep);
}
function applyLight(L, most = 1e9) {
  scene.environment = L.env;
  const m = Math.max(...L.sunColor, 1e-4); sun.color.setRGB(...L.sunColor.map((v) => v / m)); sun.intensity = m; wide.color.copy(sun.color); wide.intensity = m;
  baseExp = Math.min(most, 0.62 / (L.key * 0.085 + L.amb * 0.9 + 0.012)); fill.intensity = most > 100 ? 0 : 0.22 * THREE.MathUtils.smoothstep(baseExp, 1.5, 9);
}
function fitShadow() {
  const top = BOOSTER_H + 58 + state.sep, mid = new THREE.Vector3(-3, (GROUND_Y - 9 + top) / 2, -12);
  sun.target.position.copy(mid); sun.position.copy(mid).addScaledVector(sky.sun, 400); sun.target.updateMatrixWorld(); sun.updateMatrixWorld();
  const c = sun.shadow.camera, h = (top - GROUND_Y + 9) / 2, cs = Math.sqrt(1 - sky.sun.y ** 2), half = h * cs + 50 * Math.abs(sky.sun.y) + 2;
  c.left = -50; c.right = 50; c.top = half; c.bottom = -half; c.near = 100; c.far = 1300; c.updateProjectionMatrix(); shadowDirty = true;
  wide.target.position.set(190, 0, -40); wide.position.copy(wide.target.position).addScaledVector(sky.sun, 900); wide.target.updateMatrixWorld(); wide.updateMatrixWorld();
  const w = wide.shadow.camera; w.left = -340; w.right = 340; w.top = 340 * Math.max(0.35, sky.sun.y) + 90; w.bottom = -w.top; w.near = 100; w.far = 1900; w.updateProjectionMatrix(); wide.shadow.needsUpdate = true;
}

const controls = new OrbitControls(camera, renderer.domElement);
Object.assign(controls, { enableDamping: true, dampingFactor: 0.07, minDistance: 3, maxDistance: 2600, zoomToCursor: true, rotateSpeed: 0.55, zoomSpeed: 0.7 });

const at = (az, r, y) => { const a = az * Math.PI / 180; return new THREE.Vector3(Math.sin(a) * r, y, Math.cos(a) * r); };
const S = BOOSTER_H;
const VIEWS = {
  stack: { p: () => at(-19, 262, -13.5), t: () => new THREE.Vector3(-4, 52, 0), fov: 36 },
  ship: { p: () => at(84, 90, S + 24 + state.sep), t: () => new THREE.Vector3(0, S + 25 + state.sep, 0), fov: 36 },
  nose: { p: () => at(66, 34, S + 47 + state.sep), t: () => new THREE.Vector3(0, S + 43 + state.sep, 0), fov: 34 },
  tiles: { p: () => at(121, 12, S + 27.5 + state.sep), t: () => at(103, 3.9, S + 30 + state.sep), fov: 38 },
  aft: { p: () => at(141, 27, S + 7 + state.sep), t: () => at(120, 3, S + 5.5 + state.sep), fov: 40 },
  truss: { p: () => at(52, 24, 69), t: () => new THREE.Vector3(0, 69, 0), fov: 36 },
  arms: { p: () => at(-52, 62, 121), t: () => new THREE.Vector3(-1, 105, -10), fov: 44 },
  fuel: { p: () => at(-98, 52, 80), t: () => new THREE.Vector3(-6, 73, -13), fov: 38 },
  mount: { p: () => at(-14, 92, -12.6), t: () => new THREE.Vector3(0, -3, 0), fov: 36 },
  trench: { p: () => at(66, 74, 14), t: () => new THREE.Vector3(6, -9, 3), fov: 40 },
  site: { p: () => at(-58, 330, 215), t: () => new THREE.Vector3(105, -10, -30), fov: 42 },
  engines: { p: () => at(0, 5.6, -8.5), t: () => new THREE.Vector3(0, 1.6, -0.4), fov: 62, ev: 1.9 },
};
let tween = null, current = 'stack';
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
function go(name, instant = false) {
  const v = VIEWS[name]; if (!v) return; current = name;
  document.querySelectorAll('[data-view]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.view === name));
  const p1 = v.p(), t1 = v.t(), fit = Math.max(1, 1.15 / camera.aspect); p1.sub(t1).multiplyScalar(name === 'stack' ? Math.max(1, 0.62 / camera.aspect) : Math.min(2.2, fit)).add(t1); p1.y = Math.max(p1.y, GROUND_Y + 1.7);
  if (instant || matchMedia('(prefers-reduced-motion: reduce)').matches) { camera.position.copy(p1); controls.target.copy(t1); camera.fov = v.fov; ev = v.ev ?? 1; camera.updateProjectionMatrix(); controls.update(); wake(); return; }
  const sph = (p, t) => { const d = p.clone().sub(t); return [Math.atan2(d.x, d.z), d.y, Math.hypot(d.x, d.z)]; };
  const a = sph(camera.position, controls.target), b = sph(p1, t1); let da = b[0] - a[0]; da = Math.atan2(Math.sin(da), Math.cos(da));
  tween = { t: 0, a, b, da, t0: controls.target.clone(), t1, f0: camera.fov, f1: v.fov, e0: ev, e1: v.ev ?? 1 }; controls.enabled = false; wake();
}

const post = createPost(renderer, scene, camera, coarse);
/** Prepares the shaders of full-screen steps in the background. */
const quad = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-1, 3, 0, -1, -1, 0, 3, -1, 0], 3)).setAttribute('uv', new THREE.Float32BufferAttribute([0, 2, 0, 0, 2, 0], 2));
const prepare = (list, target) => { const s = new THREE.Scene(), t = renderer.getRenderTarget(); for (const m of list) s.add(new THREE.Mesh(quad, m)); renderer.setRenderTarget(target); const p = renderer.compileAsync(s, camera); renderer.setRenderTarget(t); return p; };
let steps = null;
/** Compiles the shaders in the background, so that the page stays responsive. The bar follows the number of finished shaders. */
async function compile(a, text) { const t = renderer.getRenderTarget(); renderer.setRenderTarget(post.target); const p = Promise.all([renderer.compileAsync(scene, camera), renderer.compileAsync(view.steam.userData.scene, camera), steps ??= Promise.all([prepare(post.steps(), post.target), prepare([post.grade.material], null)])]); renderer.setRenderTarget(t); progress(a, text);
  const all = renderer.info.programs, tick = setInterval(() => progress(a + (0.97 - a) * all.filter((x) => x.isReady()).length / Math.max(1, all.length)), 80); await Promise.race([p, pause(12000)]); clearInterval(tick); }
let W = 1, H = 1;
// Moving views draw at a lower scale to hold the frame rate; still views use every pixel.
const FULL = Math.min(devicePixelRatio, level > 1 ? 1.5 : coarse ? 3 : 2), MOST = FULL, LEAST = coarse ? 1 : 0.8, SLOW = coarse ? 32.5 : 27, FAST = coarse ? 26 : 18; let cap = MOST, MOVING = Math.min(MOST, coarse ? 2 : 1.35), scale = FULL, pace = 16, paced = 0;
/** Steps the moving-view scale to hold the frame rate. The gap between the limits stops it from hunting. */
function adapt(ms) {
  pace += (Math.min(ms, 100) - pace) * 0.12; if (++paced < 24) return;
  const next = pace > SLOW ? Math.max(LEAST, MOVING * 0.85) : pace < FAST ? Math.min(cap, MOVING * 1.15) : MOVING; if (next < MOVING) cap = Math.max(LEAST, MOVING * 0.94); // a scale that was too slow is not used again
  if (Math.abs(next - MOVING) > 0.01) MOVING = next; paced = 0;
}
function setScale(pr, force = false) {
  if (pr === scale && !force) return; scale = pr;
  renderer.setPixelRatio(pr); renderer.setSize(W, H, false); post.composer.setPixelRatio(pr); post.composer.setSize(W, H); ground.setSize(W * pr, H * pr);
}
function resize() {
  W = innerWidth; H = innerHeight; setScale(scale, true); camera.aspect = W / H; camera.updateProjectionMatrix(); post.grade.uniforms.uAspect.value = W / H; wake();
}

/* Render only while something changes; a still view refines for SAMPLES frames and then rests. */
const SAMPLES = 64; let still = 0, last = performance.now(), running = true; /* no frame is drawn until the shaders are ready */ const prev = new THREE.Matrix4();
const halton = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };
const stats = { ms: 0, frames: 0 };

/* ---------- flight ---------- */
const { booster } = vehicle, view = createView({ uniforms, scene, camera, controls, noise, sky, vehicle, pose: (p) => pose(p), site, ground, coarse });
const clock = { t: 0, rate: 1, playing: true, live: true, canLive: true, camera: 'ship', offset: 0 }, old = new THREE.Vector3(), cen = new THREE.Vector3(), pq = new THREE.Quaternion();
const lit = { at: -1e9, alt: 1, y: -2, az: 0, bake: 1, by: -2, baz: 0 }, padCam = { az: 2.2, r: 1150, zoom: 1 }; let info = null, hud = 0, frameInfo = null, fresh = true;
const liveT = () => (Date.now() + clock.offset - info.T0) / 1000;
const ui = createUI({
  onSeek: (t) => { clock.live = false; clock.t = t; fresh = true; wake(); },
  onPlay: () => { clock.playing = !clock.playing; clock.live = false; wake(); }, onRate: (r) => { clock.rate = r; clock.live = false; clock.playing = true; wake(); },
  onLive: () => { clock.live = clock.playing = true; clock.rate = 1; fresh = true; wake(); }, onFocus: (k) => follow(k), onWebcast: () => webcast(),
});
function load(f) {
  const same = info?.number === f.number && info?.T0 === f.T0; if (same) return; info = f; sky.uniforms.uCover.value = COVER[f.number] ?? 0.5; view.load(f); ui.load(view.flight, f); const now = liveT(), end = view.flight.T.catch;
  clock.canLive = now > -86400 && now < end + 1800; if (!clock.canLive && clock.live) { clock.live = false; clock.t = -8; } fresh = true; wake();
}
/** Matches the mission clock and the path to the numbers on a shared webcast tab. */
let stopWebcast = null;
async function webcast() {
  if (stopWebcast) { stopWebcast(); return; } const { watchWebcast } = await import('./flight/webcast.js'); let seen = 0, gap = null, runs = 0;
  try {
    stopWebcast = await watchWebcast((r, at) => {
      if (r.t === null) { if (at - seen > 15000) clock.webcast = 'The webcast clock is not visible. Open the webcast in full screen in the shared window.'; return; }
      const d = info.T0 + r.t * 1000 - at; runs = gap !== null && Math.abs(d - gap) < 1600 ? runs + 1 : 0; gap = d; if (runs < 3) return; seen = at; clock.webcast = null;
      if (Math.abs(d - clock.offset) > 1300) clock.offset = d; // follow the delay of the video
      const f = view.flight, T = f.T, late = r.t > T.land, left = r.t > T.sep && !late ? 'booster' : 'ship'; if (r.t < 3) return;
      if ('speed' in r.left || 'alt' in r.left) f.observe(left, r.t, r.left); if ('speed' in r.right || 'alt' in r.right) f.observe('ship', r.t, r.right);
    }, () => { stopWebcast = null; clock.reading = false; clock.webcast = null; wake(); });
    clock.reading = true; clock.live = clock.playing = true; clock.webcast = 'Looking for the webcast clock.'; seen = Date.now(); wake();
  } catch { clock.webcast = null; }
}
/** Points the camera at the ship, at the booster, or from the ground near the pad. */
function follow(k) {
  if (mode !== 'flight') return; clock.camera = k; view.focus = k === 'pad' ? view.focus : k; controls.enabled = k !== 'pad'; tween = null; advance(0); const S = view.state, F = S[view.focus], up = view.centre(view.focus, cen), low = view.near && F.h < 600, joined = !S.split;
  if (k !== 'pad') { const n = new THREE.Vector3(0, 1, 0).applyQuaternion(pq.set(...F.q)), h = Math.hypot(n.x, n.z) > 0.2 ? Math.atan2(n.x, n.z) : 1.9, az = frameInfo.sun.az * Math.PI / 180, lit2 = Math.cos(h + 2.15 - az) >= Math.cos(h - 2.15 - az) ? 2.15 : -2.15, a = low ? -0.69 : h + lit2, d = (joined ? 330 : k === 'ship' ? 135 : 190) * Math.max(1, 0.9 / camera.aspect), e = low ? 0.17 : 0.26; camera.fov = 36; controls.target.copy(up); camera.position.set(Math.sin(a) * Math.cos(e) * d, Math.sin(e) * d, Math.cos(a) * Math.cos(e) * d).add(up); }
  ev = 1; camera.updateProjectionMatrix(); controls.update(); lit.at = -1e9; wake();
}
function advance(dt) {
  if (clock.live) clock.t = liveT(); else if (clock.playing) clock.t = Math.min(clock.t + dt * clock.rate, view.flight.T.catch + 20);
  const had = view.state !== null && !fresh; if (had) view.centre(view.focus, old);
  frameInfo = view.place(clock.t, info.T0 + clock.t * 1000); fresh = false; const mid = frameInfo.mid; if (!had) old.copy(controls.target);
  if (view.focus === 'booster' && clock.t > 7200) { follow('ship'); return frameInfo; } // the booster has left the tower
  if (clock.camera === 'pad' && !frameInfo.near) { follow(view.focus); return frameInfo; }
  if (clock.camera === 'pad') { camera.position.set(Math.sin(padCam.az) * padCam.r, GROUND_Y + 4, Math.cos(padCam.az) * padCam.r); controls.target.copy(mid); const d = camera.position.distanceTo(mid); camera.fov = THREE.MathUtils.clamp(2 * Math.atan((view.state.split ? 60 : 92) / d) * 57.3 * padCam.zoom * Math.max(1, 0.8 / camera.aspect), 0.25, 70); camera.lookAt(mid); }
  else { cen.copy(mid).sub(old); controls.target.add(cen); camera.position.add(cen); }
  return frameInfo;
}
const turn = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
/** Sky, light and shadow for the viewpoint. The sky table and the reflections update only after a visible change. */
function flightLight(now) {
  const f = frameInfo, alt = Math.max(2, camera.position.y + view.origin.y - FLATS_Y), e = f.sun.elev * Math.PI / 180, a = f.sun.az * Math.PI / 180, near = Math.hypot(f.flat.x, f.flat.z) < 600e3;
  sky.sun.set(Math.cos(e) * Math.sin(a), Math.sin(e), Math.cos(e) * Math.cos(a)); cen.set(camera.position.x - f.mid.x + f.flat.x, 0, camera.position.z - f.mid.z + f.flat.z);
  sky.uniforms.uDrift.value = clock.t * 2e-6;
  const ratio = (x) => Math.abs(Math.log((alt + 60) / (x + 60)));
  const full = now - lit.at > 2500 && (ratio(lit.alt) > 0.03 || turn(e, lit.y) > 0.004 || turn(a, lit.az) > 0.02) || ratio(lit.alt) > 0.4 || turn(e, lit.y) > 0.05;
  if (full || ratio(lit.bake) > 0.004 || turn(e, lit.by) > 0.0015 || turn(a, lit.baz) > 0.004) { sky.setDetail(coarse ? 160 : 256); sky.setView(alt, true, f.axes, cen, near ? 1 : 0); lit.bake = alt; lit.by = e; lit.baz = a; if (full) { applyLight(sky.update(f.sun.elev, f.sun.az), 9); Object.assign(lit, { at: now, alt, y: e, az: a }); wide.shadow.needsUpdate = true; } else sky.bakeLut(); }
  else sky.setView(lit.bake, true, f.axes, cen, near ? 1 : 0);
  // The detailed ground disc shrinks as the camera climbs; the curved Earth takes over.
  if (f.near) buildSite(); const g = f.near && alt < 13000 && !!map.ready; ground.mesh.visible = g; ground.radius.value = alt < 300 ? 26000 : alt < 2500 ? 26000 * (4400 / 26000) ** (Math.log(alt / 300) / Math.log(2500 / 300)) : 4400 * Math.max(0.01, 1 - (alt - 2500) / 10500);
  const far = !f.near || camera.position.length() > 24e3; for (const o of site) o.visible = !far; clearPad();
  sun.target.position.copy(f.mid); sun.position.copy(f.mid).addScaledVector(sky.sun, 400); sun.target.updateMatrixWorld(); sun.updateMatrixWorld(); const c = sun.shadow.camera, half = view.state.split ? 48 : 74; if (c.right !== half || c.far !== 700) { c.left = c.bottom = -half; c.right = c.top = half; c.near = 150; c.far = 700; c.updateProjectionMatrix(); }
  wide.target.position.set(190, f.near ? 0 : -1e6, -40); wide.position.copy(wide.target.position).addScaledVector(sky.sun, 900); wide.target.updateMatrixWorld(); wide.updateMatrixWorld(); const w = wide.shadow.camera, wt = 340 * Math.max(0.35, sky.sun.y) + 90; if (w.right !== 340 || Math.abs(w.top - wt) > 8) { w.left = -340; w.right = 340; w.top = wt; w.bottom = -wt; w.near = 100; w.far = 1900; w.updateProjectionMatrix(); wide.shadow.needsUpdate = true; }
  shadowDirty = true;
}
function shadowSize(n) { if (sun.shadow.mapSize.x === n) return; sun.shadow.mapSize.setScalar(n); sun.shadow.map?.dispose(); sun.shadow.map = null; }
const FINE = sun.shadow.mapSize.x;
function setMode(m) {
  mode = m; document.body.classList.toggle('inspect', m === 'inspect'); document.querySelectorAll('[data-mode]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.mode === m)); post.accum.n = 0;
  clearPad();
  if (m === 'inspect') { buildSite(); controls.enabled = true; controls.maxDistance = 2600; view.restore(); shadowSize(FINE); ground.mesh.visible = true; ship.position.y = BOOSTER_H + state.sep; const n = (id) => +$(id).value; pose({ open: n('#arms'), height: n('#height'), fuel: n('#fuel') }); light(); view.inspect(state.frost, state.sep); go(current, true); }
  else { controls.maxDistance = 20000; shadowSize(coarse ? 2048 : 4096); fresh = true; follow(clock.camera); }
}
{ let p = null; const el = renderer.domElement; el.addEventListener('pointerdown', (e) => { p = clock.camera === 'pad' && mode === 'flight' ? e.clientX : null; }); el.addEventListener('pointermove', (e) => { if (p === null || !e.buttons) return; padCam.az -= (e.clientX - p) * 0.004; p = e.clientX; wake(); });
  el.addEventListener('wheel', (e) => { if (clock.camera !== 'pad' || mode !== 'flight') return; e.preventDefault(); padCam.zoom = THREE.MathUtils.clamp(padCam.zoom * Math.exp(e.deltaY * 0.0015), 0.3, 5); wake(); }, { passive: false }); }

function wake() { if (!info) return; post.accum.n = 0; still = 0; if (!running) { running = true; last = performance.now(); requestAnimationFrame(frame); } }
// Ignores the sub-pixel tail of the orbit damping.
function hasMoved() {
  const a = prev.elements, b = camera.matrixWorld.elements, eps = camera.position.distanceTo(controls.target) * 5e-5;
  for (let i = 0; i < 16; i++) if (Math.abs(a[i] - b[i]) > (i > 11 ? eps : 5e-5)) return true;
  return false;
}
function draw() {
  JITTER.value = (JITTER.value + 5.588238) % 61;
  camera.updateMatrixWorld();
  if (hasMoved()) { post.accum.n = 0; prev.copy(camera.matrixWorld); }
  const n = post.accum.n; if (n > 0) camera.setViewOffset(W, H, halton(n, 2) - 0.5, halton(n, 3) - 0.5, W, H); else camera.clearViewOffset();
  const d = camera.position.distanceTo(controls.target); camera.near = THREE.MathUtils.clamp(d * 0.02, 0.15, mode === 'flight' ? 400 : 3); camera.far = mode === 'flight' ? 400000 : 40000; camera.updateProjectionMatrix();
  if (n > 0 && mode === 'inspect') { // sample the sun's real half-degree disc for soft shadow edges
    const r = 0.0047 * Math.sqrt(halton(n, 5)), a = 6.2832 * halton(n, 7), s = sky.sun, u = new THREE.Vector3(s.z, 0, -s.x).normalize(), v = new THREE.Vector3().crossVectors(s, u);
    sun.position.copy(s).addScaledVector(u, r * Math.cos(a)).addScaledVector(v, r * Math.sin(a)).multiplyScalar(400).add(sun.target.position); shadowDirty = true;
  }
  if (shadowDirty) { renderer.shadowMap.needsUpdate = true; shadowDirty = false; }
  renderer.toneMappingExposure = baseExp * ev; scene.fog.density = mode === 'flight' ? HAZE * Math.exp(-Math.max(0, camera.position.y) / 1400) : 0;
  grass?.track(camera.position); if (mode === 'inspect' || (ground.mesh.visible && camera.position.y < 2500)) ground.render(renderer, scene, camera); if (mode === 'flight') view.steam.render(renderer, camera, n > 0 && level < 2 ? 1 : 0.5); post.composer.render();
}
let skip = false;
function frame(now) {
  if (coarse && mode === 'flight' && clock.playing && !view.near && (skip = !skip) && now - last < 24) { requestAnimationFrame(frame); return; } // half rate in the slow phases saves the battery
  const gap = now - last;
  const dt = Math.min(0.05, (now - last) / 1000); if (import.meta.env.MODE === 'check') { stats.ms = stats.ms * 0.9 + (now - last) * 0.1; stats.frames++; } last = now;
  if (tween) {
    const w = tween; w.t = Math.min(1, w.t + dt / 1.9); const k = ease(w.t), mix = (a, b) => a + (b - a) * k;
    controls.target.lerpVectors(w.t0, w.t1, k); const a = w.a[0] + w.da * k, r = mix(w.a[2], w.b[2]);
    camera.position.set(Math.sin(a) * r, mix(w.a[1], w.b[1]), Math.cos(a) * r).add(controls.target); camera.fov = mix(w.f0, w.f1); ev = mix(w.e0, w.e1); camera.lookAt(controls.target);
    if (w.t >= 1) { tween = null; controls.enabled = true; controls.update(); }
  } else controls.update();
  const flying = mode === 'flight'; if (flying) { advance(dt); flightLight(now); if (now - hud > 120) { hud = now; ui.update(view.state, clock, view.near, view.focus); } }
  if (!flying || (view.near && clock.camera !== 'pad')) { const x = camera.position.x * 0.8368 + camera.position.z * 0.5476, z = camera.position.z * 0.8368 - camera.position.x * 0.5476, lo = Math.abs(x) < 41 && Math.abs(z) < 9 ? GROUND_Y - 6 : GROUND_Y + 0.6; if (camera.position.y < lo) camera.position.y = lo; }
  const run = flying && clock.playing; if (run) post.accum.n = 0;
  const moved = tween || run || (camera.updateMatrixWorld(), hasMoved());
  if (moved && still === 0 && document.visibilityState === 'visible') adapt(coarse && flying && clock.playing && !view.near ? gap * 0.54 : gap); // the slow phases run at half rate on purpose
  still = moved ? 0 : still + 1; setScale(still > 5 ? FULL : MOVING);
  post.accum.live = !!moved; draw(); post.accum.live = false;
  if (scale === FULL && post.accum.n >= SAMPLES && !tween && !run) { running = false; return; }
  requestAnimationFrame(frame);
}
controls.addEventListener('start', () => { tween = null; if (mode === 'inspect') document.querySelectorAll('[data-view]').forEach((b) => b.setAttribute('aria-pressed', false)); wake(); });
controls.addEventListener('change', () => { if (!running) wake(); });

/* Interface */
document.querySelectorAll('[data-view]').forEach((b) => b.addEventListener('click', () => go(b.dataset.view)));
const bind = (id, fn) => $(id).addEventListener('input', (e) => { fn(+e.target.value); wake(); });
bind('#sun', (v) => { state.sun = v; light(); });
bind('#dir', (v) => { state.az = headingToAz(v); light(); });
bind('#sep', (v) => { const d = v - state.sep; state.sep = v; ship.position.y = BOOSTER_H + v; view.inspect(state.frost, v); if (camera.position.y > BOOSTER_H + 4 && controls.target.y > BOOSTER_H + 4) { camera.position.y += d; controls.target.y += d; } fitShadow(); });
bind('#frost', (v) => { state.frost = v; view.inspect(v, state.sep); });
const posed = (k) => (v) => { state[k] = v; pose({ [k]: v }); shadowDirty = true; wide.shadow.needsUpdate = true; };
bind('#arms', posed('open')); bind('#height', posed('height')); bind('#fuel', posed('fuel'));
$('#save').addEventListener('click', () => { setScale(FULL); for (let i = post.accum.n; i < SAMPLES; i++) draw(); const a = document.createElement('a'); a.download = `starship-${current}.png`; a.href = renderer.domElement.toDataURL('image/png'); a.click(); });
addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.target.matches('input')) return;
  if (e.key === 'h') document.body.classList.toggle('bare');
  if (mode === 'flight') { if (e.key === ' ' && !e.target.matches('button, select')) { e.preventDefault(); $('#play').click(); } return; }
  const k = document.querySelectorAll('[data-view]')[+e.key - 1]; if (k) go(k.dataset.view);
});
const panel = (open) => { document.body.classList.toggle('open', open); for (const b of [$('#more'), $('#tools')]) b.setAttribute('aria-expanded', open); $('#tools').textContent = open ? 'Close' : 'More'; };
for (const b of [$('#more'), $('#tools')]) b.addEventListener('click', () => panel(!document.body.classList.contains('open')));
renderer.domElement.addEventListener('pointerdown', () => { if (mode === 'flight') panel(false); });
addEventListener('resize', resize);

const tex = (url, key) => new THREE.TextureLoader().load(url, (t) => { t.flipY = true; t.generateMipmaps = false; t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = THREE.RepeatWrapping; sky.uniforms[key].value = t; lit.at = -1e9; lit.alt = 1; wake(); });
tex(LAND, 'uLand'); tex(GULF, 'uGulf'); sky.uniforms.uSite.value = map.layers[1]; progress(0.06); await pause();
sky.pmrem.compileCubemapShader(); await Promise.race([Promise.all([prepare([sky.bake.material], sky.lut), prepare([sky.material], sky.cubeRT)]), pause(6000)]); progress(0.12); await noise.userData.ready;
document.querySelectorAll('[data-mode]').forEach((b) => b.addEventListener('click', () => { if (b.dataset.mode !== mode) { panel(false); setMode(b.dataset.mode); } }));
progress(0.16); load(KNOWN); resize(); clock.playing = false; setMode('flight'); progress(0.2); await pause(); advance(0); flightLight(performance.now()); if (view.near) { stretch(0.36, 1); await buildSite(); } else await compile(0.2, 'Preparing the graphics'); progress(0.98); await pause(30); clock.playing = true; draw(); running = false; if (renderer.getContext().isContextLost() || isBlank(renderer.domElement)) failed('the first frame is empty'); else { progress(1, '', 0.2); wake(); document.body.classList.add('ready'); pause(8000).then(() => { settled(); draw(); if (renderer.getContext().isContextLost() || isBlank(renderer.domElement)) failed('the picture went blank'); }); } if (!coarse) pause(2500).then(() => buildSite(true));
const refresh = async () => { const f = await currentFlight(); load(f); }; refresh(); setInterval(refresh, 5 * 60e3); clockOffset().then((o) => { clock.offset = o; });

if (import.meta.env.MODE === 'check') { let f0 = 0; setInterval(() => { speed(`${stats.frames - f0} frames per second, scale ${scale.toFixed(2)}`); f0 = stats.frames; }, 1000); }
if (import.meta.env.MODE === 'check') window.__app = { cam(o, n = 24) { this.at(o.t, o.k ?? 'booster', 1); controls.enabled = false; const c = view.centre(view.focus, new THREE.Vector3()), p = o.p, e = o.pitch, y = o.yaw; const put = () => { camera.fov = o.fov; camera.position.set(...p); camera.up.set(0, 1, 0); camera.lookAt(p[0] + Math.sin(y) * Math.cos(e), p[1] + Math.sin(e), p[2] + Math.cos(y) * Math.cos(e)); camera.rotateZ(-(o.roll ?? 0)); camera.updateProjectionMatrix(); controls.target.copy(camera.getWorldDirection(new THREE.Vector3())).multiplyScalar(camera.position.distanceTo(c)).add(camera.position); }; put(); lit.at = -1e9; lit.alt = 1; for (let i = 0; i < 3; i++) { advance(0); put(); flightLight(performance.now()); } this.shot(n); running = true; }, vehicle, at(t, k = clock.camera, n = 10) { clock.live = clock.playing = false; clock.t = t; fresh = true; follow(k); lit.at = -1e9; lit.alt = 1; setScale(FULL); post.accum.n = 0; for (let i = 0; i < n; i++) { advance(0); flightLight(performance.now()); draw(); } ui.update(view.state, clock, view.near, view.focus); }, clock, view, ui, setMode, follow, load, advance, flightLight, sky, ground, state, geoToScene, buildSite, go, draw, wake, light, camera, controls, renderer, scene, post, stats, uniforms, ship, sun,
  get scale() { return scale; }, shot(n = 32) { setScale(FULL); post.accum.n = 0; for (let i = 0; i < n; i++) draw(); } };
