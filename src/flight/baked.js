import * as THREE from 'three';
import { volume } from './effects.js';
import { NX, NY, NZ, unpack } from './unpack.js';

/* Launch cloud from a fluid simulation. `smoke/index.json` lists the stored moments: [mission time, box scale].
   Each moment holds the cloud surface, the light that reaches every point, the dust and the velocity.
   Between two moments the shader moves the smoke along its velocity, forward from the first and back from the second. */
export const AIR = [0.56, 0.75, 0.96], HAZE = 3.7e-4; // light and thickness of the sea air near the ground
const CELL = 2, LO = [-210, 0, -150], FADE = [24, 60]; // metres in trench axes; the last moment thins out between these times

/** `shared`: uniforms of the hand-made cloud (sun, sky, flame). The mesh writes colour and distance like that cloud. */
export function createBaked(noise, shared, coarse, { along, floorY }) {
  const ca = Math.cos(along), sa = Math.sin(along), V3 = THREE.Vector3, u = { ...shared, uFineA: { value: null }, uFineB: { value: null }, uWideA: { value: null }, uWideB: { value: null }, uFlow: { value: null }, uKA: { value: 1 }, uKB: { value: 1 }, uGo: { value: new V3() }, uThin: { value: 0 }, uOld: { value: 0 }, uTurn: { value: new THREE.Vector2(ca, sa) } };
  const m = volume(noise, u, /* glsl */`layout(location = 0) out vec4 oColour; layout(location = 1) out vec4 oDepth; precision highp sampler3D; uniform sampler3D uFineA, uFineB, uWideA, uWideB, uFlow, uLobe; uniform sampler2D uLut; uniform vec3 uSun, uSunCol, uGo; uniform vec4 uJet, uFire; uniform float uFloor, uKA, uKB, uThin, uOld; uniform vec2 uTurn;
    const vec3 SZ = vec3(${NX * CELL}., ${NY * CELL}., ${NZ * CELL}.), ORG = vec3(${LO.map((v) => v + '.').join(', ')}); const mat3 TW = mat3(.36, .48, -.8, -.8, .6, 0., .48, .64, .6);
    vec3 loc(vec3 p){ return vec3(p.x * uTurn.x + p.z * uTurn.y, p.y, -p.x * uTurn.y + p.z * uTurn.x); }
    // Lobes on lobes: x is the shape, y is the small part of it.
    vec2 billow(vec3 p){ vec3 e = TW * p * .0165 + .02 * vec3(n(p * .05), n(p * .05 + 11.), n(p * .05 + 23.)); vec2 a = texture(uLobe, e).rg, b = texture(uLobe, TW * e * 2.9 + .37).rg; return vec2(a.r * .30 + a.g * .34 + b.r * .22 + b.g * .14 + (texture(uLobe, e.yzx * .40 + .71).r - .98) * .95, b.r * .55 + b.g * .45); }
    float near(sampler3D s, vec3 p, float k){ return texture(s, (p / k - ORG) / SZ).r * 20. - 10.; }
    void main(){
      float K = max(uKA, uKB); vec3 rw = normalize(vP - uEye), org = loc(uEye); org.y = uEye.y - uFloor; vec3 rd = loc(rw), iv = 1. / rd, a = (ORG * K - org) * iv, b = ((ORG + SZ) * K - org) * iv, lo = min(a, b), hi = max(a, b);
      float t = max(max(lo.x, max(lo.y, lo.z)), 0.), end = min(hi.x, min(hi.y, hi.z)); if (end <= t) discard;
      float j = hash(gl_FragCoord.xy + uJit), T = 1., w = 0., td = 0., mu = dot(rw, uSun), g = .5 + .5 * .8775 / pow(1.1225 - .7 * mu, 1.5); vec3 L = vec3(0.), sky = textureLod(uLut, vec2(.5, .93), 0.).rgb, amb = mix(vec3(dot(sky, vec3(.33))), sky, .55); t += j * 1.4;
      vec3 sl = loc(uSun), sc = mix(vec3(dot(uSunCol, vec3(.2126, .7152, .0722))), uSunCol, .55); float was = -1., W = uGo.z, KM = mix(uKA, uKB, W); float old = uOld; vec3 dirt = mix(vec3(.66, .50, .385), vec3(.96, .885, .775), old), F1 = vec3(uFire.x, 0., uFire.y);
      for (int i = 0; i < STEPS; i++) {
        vec3 p = org + rd * t, v = (texture(uFlow, (p / uKA - ORG) / SZ).rgb - .502) * 200., pa = p - v * uGo.x, pb = p + v * uGo.y; vec4 sA = texture(uWideA, (pa / uKA - ORG) / SZ), sB = texture(uWideB, (pb / uKB - ORG) / SZ);
        float gap = min(sA.b * uKA, sB.b * uKB) * 64.; if (gap > 6. * K) { t += gap * .8 - 3. * K; if (t > end) break; continue; }
        vec2 fA = texture(uFineA, (pa / uKA - ORG) / SZ).rg, fB = texture(uFineB, (pb / uKB - ORG) / SZ).rg; float sd = mix((fA.r * 20. - 10.) * uKA, (fB.r * 20. - 10.) * uKB, W) - uThin, ds = max(.55 * KM, t * .0008), k = 0., fold = 1., self = 0., rough = smoothstep(-.45, .5, n(pa * .021 + 40.) + .5 * n(pa * .055)), AM = mix(13., 19., rough) * sqrt(KM), v0 = .6; // some faces are smooth and torn, others are full of lobes
        if (sd < -6. * KM) { t += max(ds, -sd * .8 - 4. * KM); was = -1.; if (t > end) break; continue; }
        // Each region changes its lobes at its own time, so the creases stay sharp.
        float sA1 = 1. / sqrt(uKA), sB1 = 1. / sqrt(uKB); vec3 vl = v * min(1., 26. / max(length(v), 1.)), la = p - vl * uGo.x, lb = p + vl * uGo.y; float Wl = smoothstep(0., 1., (W - .5 - .36 * n(p * .035)) * 3.6 + .5); vec2 bl = Wl < .01 ? billow(la * sA1) : Wl > .99 ? billow(lb * sB1) : mix(billow(la * sA1), billow(lb * sB1), Wl); float sf = sd + (bl.x - .56) * AM + (1. - rough) * (abs(n(pa * vec3(.10, .07, .10))) * 4. + abs(n(pa * .27)) * 2.4 - 2.2) * sqrt(KM);
        if (sf > 0. && was < 0. && T > .98) { float q = ds * .9 * clamp(sf / (sf - was), 0., 1.); t -= q; p -= rd * q; pa -= rd * q; pb -= rd * q; sf = min(sf, .1); } was = sf; // go back to the edge that this step jumped over
        float du = mix(sA.g, sB.g, W), low = 1. - smoothstep(6., 60., p.y + 26. * (bl.x - .6)), dusty = smoothstep(.13, .66, du + .34 * low * smoothstep(.02, .14, du)), haze = max(max(dusty * .8, old * .5), .28 * (1. - rough)); // dust hangs as a soft haze, steam has hard edges
        k = smoothstep(-.1, mix(.5, 5., haze * haze), sf / KM) * mix(2.2, .8, haze) / KM; fold = smoothstep(.06, .56, bl.x) * mix(.55, 1., smoothstep(.35, .75, bl.y));
        if (k > .001) { v0 = bl.x;
          // Slope towards the sun, once for the small lobes and once for the large shape.
          vec3 s1 = sl * 1.6 * sqrt(KM), s2 = sl * 7. * KM; float dn = Wl < .5 ? (billow((la + s1) * sA1).x - billow(la * sA1).x) : (billow((lb + s1) * sB1).x - billow(lb * sB1).x), d2 = mix(near(uFineA, pa + s2, uKA) * uKA, near(uFineB, pb + s2, uKB) * uKB, W) - uThin - sd;
          self = clamp(.58 - dn * mix(6., 1.6, haze), 0., 1.) * mix(clamp(.62 - .13 * d2 / KM, 0., 1.), .5, .4 * old);
          float o0 = 1. - exp(-k * ds), x = mix(fA.g, fB.g, W), x2 = x * x, open = mix(sA.r, sB.r, W); vec3 pw = uEye + rw * t, alb = mix(vec3(.985, .965, .945), dirt, dusty);
          float sun = 2.5 * x2 * g * self + .26 * x * mix(.12, 1.05, fold) + mix(.06, .55, old) * pow(x, .25);
          vec3 J = uJet.xyz - pw, m1 = pw - F1, m2 = pw + F1; m1.y -= uFire.z; m2.y -= uFire.z; float jd = dot(J, J), nr = min(dot(m1, m1), dot(m2, m2));
          vec3 col = alb * (sc * .122 * sun * mix(vec3(1.), alb, (1. - x * self) * (1. - .5 * old)) + amb * .46 * (mix(.05, 1.35, old) + .95 * open * open) * mix(mix(.10, .75, haze), 1.15, fold)) + alb * vec3(1., .36, .13) * uJet.w * .30 * exp(-jd / 4200.) / (jd + 420.) + vec3(1., .22, .03) * uFire.w * .95 * exp(-nr / 620.) * smoothstep(-.35, .5, n(pa * .07) + .5 * n(pa * .19));
          L += T * o0 * col; w += T * o0; td += T * o0 * t; T *= 1. - o0; if (T < .02) break; }
        t += ds; if (t > end) break; }
      if (w < .004) discard; { float far = td / w * ${HAZE.toFixed(6)}; L = mix(vec3(${AIR.map((v) => v.toFixed(2)).join(', ')}) * w, L, exp(-far * far)); } oColour = vec4(L, w); oDepth = vec4(td * .001, 0., 0., 1.); }`);
  Object.assign(m.material, { glslVersion: THREE.GLSL3, blending: THREE.NoBlending, defines: { STEPS: coarse ? 110 : 190 } }); m.visible = false;
  const boxOf = (k) => { const xs = [], zs = []; for (const x of [LO[0], LO[0] + NX * CELL]) for (const z of [LO[2], LO[2] + NZ * CELL]) { xs.push(k * (x * ca - z * sa)); zs.push(k * (x * sa + z * ca)); } return [[Math.min(...xs), floorY, Math.min(...zs)], [Math.max(...xs), floorY + NY * CELL * k, Math.max(...zs)]]; };

  // Moments: the files stay packed in memory. A few unpacked ones sit on the GPU in a fixed set of textures.
  const list = [], slots = [], waiting = new Map(); let started = null, worker = null, id = 0, box = null, shown = [-1, -1];
  try { worker = new Worker(new URL('./smoke.worker.js', import.meta.url), { type: 'module' }); worker.onmessage = ({ data }) => { const f = waiting.get(data.id); waiting.delete(data.id); f?.(data.failed ? null : data); }; worker.onerror = () => { worker = null; for (const f of waiting.values()) f(null); waiting.clear(); }; } catch { worker = null; }
  const open = async (blob) => { const r = worker ? await new Promise((ok) => { waiting.set(++id, ok); worker.postMessage({ id, blob }); }) : null; return r ?? unpack(blob); };
  const tex = (x, y, z, f) => { const t = new THREE.Data3DTexture(null, x, y, z); t.format = f; t.minFilter = t.magFilter = THREE.LinearFilter; t.unpackAlignment = 1; return t; };
  const slot = () => ({ at: -1, ready: false, fine: tex(NX, NY, NZ, THREE.RGFormat), wide: tex(NX / 2, NY / 2, NZ / 2, THREE.RGBAFormat), flow: tex(NX / 4, NY / 4, NZ / 4, THREE.RGBAFormat) });
  const put = (t, data) => { t.image.data = data; t.needsUpdate = true; };
  const want = (i, keep) => { // puts moment i on the GPU, in a slot that is not in `keep`
    if (i < 0 || i >= list.length || !list[i].blob || slots.some((s) => s.at === i)) return; let s = slots.length < 4 ? slots[slots.push(slot()) - 1] : slots.find((s) => !keep.includes(s.at)); if (!s) return; s.at = i; s.ready = false;
    open(list[i].blob).then((r) => { if (s.at !== i) return; put(s.fine, r.fine); put(s.wide, r.wide); put(s.flow, r.flow); s.ready = true; }).catch(() => { if (s.at === i) s.at = -1; }); };
  const o = { mesh: m, get box() { return box; }, ready: false,
    /** Gets the packed files, in order of time. */
    start(base = 'smoke/') { return started ??= (async () => { const at = await (await fetch(base + 'index.json')).json(); list.push(...at.map(([t, k]) => ({ t, k, blob: null }))); let next = 0; const run = async () => { while (next < list.length) { const f = list[next++], r = await fetch(`${base}${f.t}.webp`); if (!r.ok) throw new Error('smoke'); f.blob = await r.blob(); } }; await Promise.all([run(), run(), run(), run()]); o.ready = true; })().catch(() => { started = null; }); },
    /** Shows the cloud at mission time t. Returns 'on', 'wait' (files not on the GPU yet) or 'off' (no stored smoke for this time). */
    set(t) {
      if (!o.ready || t < list[0].t || t > FADE[1]) { m.visible = false; return 'off'; }
      let i = 0; while (i < list.length - 2 && list[i + 1].t <= t) i++; const A = list[i], B = list[i + 1], keep = [i, i + 1, i + 2, ...shown]; want(i, keep); want(i + 1, keep); want(i + 2, keep);
      const a = slots.find((s) => s.at === i && s.ready), b = slots.find((s) => s.at === i + 1 && s.ready); if (!a || !b) return m.visible ? 'on' : 'wait';
      const q = m.material.uniforms, x = Math.min(t, B.t), w = (x - A.t) / (B.t - A.t); q.uFineA.value = a.fine; q.uWideA.value = a.wide; q.uFlow.value = a.flow; q.uFineB.value = b.fine; q.uWideB.value = b.wide; q.uKA.value = A.k; q.uKB.value = B.k; q.uGo.value.set(x - A.t, B.t - Math.min(t, B.t + 15), w); { const c = Math.min(1, Math.max(0, (t - 3.5) / 9)); q.uOld.value = c * c * (3 - 2 * c); } q.uThin.value = 14 * Math.max(0, (t - FADE[0]) / (FADE[1] - FADE[0])) * B.k;
      if (shown[0] !== i || !box) { shown = [i, i + 1]; box = boxOf(Math.max(A.k, B.k)); m.setBox(...box); } m.visible = true; o.exact = true; return 'on';
    },
    /** True when the moments for time t are on the GPU. */
    has(t) { if (!o.ready) return false; let i = 0; while (i < list.length - 2 && list[i + 1].t <= t) i++; return [i, i + 1].every((k) => slots.some((s) => s.at === k && s.ready)); } };
  return o;
}
