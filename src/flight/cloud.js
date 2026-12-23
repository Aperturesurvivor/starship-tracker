import * as THREE from 'three';
import { createField, sizeOf, REACH, SPAN } from './cloud-field.js';
import { lobeVolume } from '../lobes.js';
import { volume, CLOUD } from './effects.js';
import { createBaked } from './baked.js';

/* Exhaust cloud, deluge steam and landing dust. Every puff is a pure function of mission time, so the timeline can jump.
   The puffs fill a coarse 3D grid with the distance to the cloud surface, the light that gets through from the sun, and the open sky above.
   The shader then walks each view ray to that surface and adds round lobes down to about one metre.
   Shape and timing follow the Flight 16 broadcast: a low white dome from the water at T-4, then two hard-edged clouds that leave
   the trench mouths, climb as they move out, and stand as high as the ship at T+0. */


export function createCloud(noise, skyUniforms, coarse, { along, floorY }) {
  const [NX, NY, NZ] = sizeOf(coarse); let bytes = new Uint8Array(NX * NY * NZ * 4);
  const grid = new THREE.Data3DTexture(bytes, NX, NY, NZ); grid.format = THREE.RGBAFormat; grid.minFilter = grid.magFilter = THREE.LinearFilter; grid.unpackAlignment = 1; grid.needsUpdate = true;
  const u = { uGrid: { value: grid }, uLobe: { value: lobeVolume(coarse ? 48 : 64) }, uSun: skyUniforms.uSun, uSunCol: skyUniforms.uSunCol, uLut: skyUniforms.uLut, uFloor: { value: floorY }, uJet: { value: new THREE.Vector4() }, uFire: { value: new THREE.Vector4() }, uDrift: { value: new THREE.Vector3() }, uSize: { value: 1 } };
  const march = volume(noise, u, /* glsl */`layout(location = 0) out vec4 oColour; layout(location = 1) out vec4 oDepth; uniform sampler3D uGrid, uLobe; uniform sampler2D uLut; uniform vec3 uSun, uSunCol, uDrift; uniform vec4 uJet, uFire; uniform float uFloor, uSize;
    vec4 cell(vec3 p){ return texture(uGrid, (p - uLo) / (uHi - uLo)); }
    float dist(vec4 c){ return c.r * ${SPAN.toFixed(1)} - ${REACH.toFixed(1)}; }
    const mat3 TW = mat3(.36, .48, -.8, -.8, .6, 0., .48, .64, .6); // turns each octave, so no grid shows
    // Round lobes with creases. level 1 is enough to find the surface; level 2 shades it.
    float lobes(vec3 p, int level){ vec3 q = p / (78. * uSize) + .035 * vec3(n(p * .06), n(p * .06 + 11.), n(p * .06 + 23.)); vec2 a = texture(uLobe, q).rg, b = texture(uLobe, TW * q * 3.7 + .31).rg; float f = a.r * .20 + a.g * .34 + b.r * .28 + b.g * .18;
      if (level > 1) f += (texture(uLobe, TW * (TW * q) * 13.).r - .6) * .10 - .055 * abs(n(p * 1.9)) - .035 * abs(n(p * 4.3)); return f; }
    float surface(vec3 p, vec4 c, int level){ float s = dist(c); if (s < -7.2) return s + 1.; return s + (lobes(p - uDrift, level) - .66) * 20. * uSize; }
    // Hollows between the large lobes (x) and between the small lobes (y).
    vec2 folds(vec3 p){ vec3 q = p / (78. * uSize) + .035 * vec3(n(p * .06), n(p * .06 + 11.), n(p * .06 + 23.)); vec2 a = texture(uLobe, q).rg, b = texture(uLobe, TW * q * 3.7 + .31).rg; return smoothstep(vec2(.42, .36), vec2(.76, .78), vec2(a.r * .4 + a.g * .6, b.r * .6 + b.g * .4)); }
    // Flame that leaves the two trench mouths and shows through the smoke. uFire: offset of a mouth from the mount (x, z), height, strength.
    vec3 fire(vec3 p){ vec3 a = p - vec3(uFire.x, uFire.z, uFire.y), b = p + vec3(uFire.x, -uFire.z, uFire.y); float r = min(dot(a * vec3(1., 1.5, 1.), a), dot(b * vec3(1., 1.5, 1.), b)); if (r > 9000.) return vec3(0.);
      vec3 q = p - uDrift * 9.; float k = exp(-r / 700.) * smoothstep(-.55, .75, n(q * .09) + .45 * n(q * .25) + .15 - r * .00015); return mix(vec3(1., .13, .008), vec3(1., .30, .025), k) * k + vec3(1., .24, .06) * .025 * exp(-r / 2200.); }
    // Slope of the cloud surface over e metres.
    vec3 slope(vec3 p, float e){ vec2 k = vec2(1., -1.); vec3 a = p + e * k.xyy, b = p + e * k.yyx, c = p + e * k.yxy, d = p + e * k.xxx; return normalize(-(k.xyy * surface(a, cell(a), 1) + k.yyx * surface(b, cell(b), 1) + k.yxy * surface(c, cell(c), 1) + k.xxx * surface(d, cell(d), 1)) + 1e-4); }
    void main(){
      vec3 rd = normalize(vP - uEye); vec2 h = slab(uEye, rd); h.x = max(h.x, 0.); if (rd.y < -1e-4) h.y = min(h.y, (uFloor - uEye.y) / rd.y); if (h.y <= h.x) discard;
      float t = h.x + 2. * hash(gl_FragCoord.xy + uJit), j = hash(gl_FragCoord.yx + uJit + 7.), T = 1., w = 0., td = 0., t0 = t, mu = dot(rd, uSun); bool found = false; vec3 L = vec3(0.), N = vec3(0.);
      vec3 sky = textureLod(uLut, vec2(.5, .93), 0.).rgb, amb = mix(vec3(dot(sky, vec3(.33))), sky, .34);
      float back = smoothstep(.1, -.75, mu), front = mix(.80, 1.35, pow(max(mu, 0.), 5.)) * (1. - .30 * back), rim = .55 * pow(max(mu, 0.), 9.);
      for (int i = 0; i < STEPS; i++) { vec3 p = uEye + rd * t; vec4 c = cell(p); float s = surface(p, c, found ? 2 : 1), fine = .45 + t * .0011;
        if (s > 0. && !found) { found = true; float a = t0, b = t; for (int k = 0; k < 4; k++) { float m = (a + b) * .5; vec3 q = uEye + rd * m; if (surface(q, cell(q), 1) > 0.) b = m; else a = m; } vec3 q = uEye + rd * b; N = c.g < .6 ? slope(q, 2.6) + .7 * slope(q, .7 + t * .0006) : vec3(0.); t = a + fine * j; continue; } // back to the exact edge
        if (s > 0.) { // inside: thin at the edge, then dense. Light is found at each sample, so edges and hollows stay soft.
          float thick = mix(2.3 + 2.6 * smoothstep(-.1, .5, n((p - uDrift) * .05 + 9.)), 22., c.g), ds = fine * 1.5 + min(s, 6.) * .25 + c.g * 7., o0 = 1. - exp(-ds * smoothstep(0., thick, s) * mix(.95, .016, sqrt(c.g))  ); if (o0 > .001) {
          vec3 q = p + uSun * 3.2; vec4 a2 = cell(p + uSun * 11.); float od = max(dist(a2) + 1., 0.) * .055, fold = 1., firm = 1. - smoothstep(.25, .6, c.g); if (firm > 0.) { vec2 cr = folds(p - uDrift); od += firm * (max(surface(q, cell(q), 1) + 1.2, 0.) * .26 + max(surface(p + uSun * 1.1, c, 2) + .2, 0.) * .30); fold = mix(1., mix(.12, 1., cr.x) * mix(mix(.22, .95, smoothstep(-.35, .4, n((p - uDrift) * .021 + 5.))), 1.10, cr.y), firm); } od *= 1. - .75 * c.g; // thin haze needs only the coarse grid
         
          float sun = a2.a * (.60 * exp(-od) + .28 * exp(-od * .30) + .17 * exp(-od * .08)), up = max(dist(cell(p + vec3(0., 9., 0.))) + 5., 0.), open = .26 + .74 * exp(-up * .11 * (1. - .6 * c.g));
          float nl = dot(N, uSun) / 1.7, side = mix(mix(.30, 1.12, smoothstep(-.35, .85, nl)), 1., max(1. - firm, 1. - T)); sun *= side * mix(fold, 1., .22); open *= mix(.80 + .24 * N.y, 1., c.g); open *= fold; // hollows between the lobes get less light
          float d = smoothstep(.12, .78, c.b); vec3 alb = mix(vec3(.94, .945, .95), vec3(.76, .59, .50), d), warm = mix(vec3(1.), alb, clamp(od * .5, 0., 1.)); // light that has crossed the cloud turns warm
          vec3 J = uJet.xyz - p; float jd = dot(J, J);
          vec3 col = alb * warm * uSunCol * (.35 * sun * front + rim * exp(-od * 1.4) * a2.a) + alb * amb * .56 * (1. - .22 * back) * open + alb * vec3(1., .36, .13) * uJet.w * .46 * exp(-jd / 4200.) / (jd + 320.);
          col += alb * vec3(1., .74, .46) * uSunCol * .022 * smoothstep(.0, .35, c.b) * (1. - .7 * exp(-od)); // sunlight that comes through the dusty exhaust
          if (uFire.w > .01) { vec3 f = fire(p); col = col * (1. - .85 * min(f.r * 1.6, 1.)) + f * uFire.w; }
          L += T * o0 * col; w += T * o0; td += T * o0 * t; T *= 1. - o0; if (T < .02) break; }
          t += ds; }
        else { t0 = t; t += max(fine, -s * mix(.5, .8, smoothstep(-3., -7., s))); }
        if (t > h.y) break; }
      if (w < .004) discard; vec3 p = uEye + rd * (td / w); float a = smoothstep(uFloor - .5, uFloor + 2.5, p.y); oColour = vec4(L * a, w * a); oDepth = vec4(td * a * .001, 0., 0., 1.); }`);
  march.material.defines = { STEPS: coarse ? 56 : 110 }; march.material.glslVersion = THREE.GLSL3; march.material.blending = THREE.NoBlending;
  // The cloud is drawn first into its own image, at half size while the view moves. This box then puts that image into the scene at the stored distance.
  const low = new THREE.WebGLRenderTarget(4, 4, { count: 2, type: THREE.HalfFloatType, depthBuffer: false }), alone = new THREE.Scene(), size = new THREE.Vector2(), clear = new THREE.Color(); alone.add(march); alone.matrixWorldAutoUpdate = true;
  const v = { tColour: { value: low.textures[0] }, tDepth: { value: low.textures[1] }, uPx: { value: new THREE.Vector2(1, 1) } };
  const o = volume(noise, v, /* glsl */`uniform sampler2D tColour, tDepth; uniform vec2 uPx;
    void main(){ vec2 q = gl_FragCoord.xy * uPx; vec4 c = texture2D(tColour, q); if (c.a < .004) discard; put(uEye + normalize(vP - uEye) * (texture2D(tDepth, q).r * 1000. / c.a)); gl_FragColor = c; }`);
  o.renderOrder = 15; o.userData.scene = alone; o.userData.target = low;
  /** Draws the cloud image. Call it before the scene, with the final camera. */
  CLOUD.tCloud.value = low.textures[0]; CLOUD.tCloudDepth.value = low.textures[1];
  o.render = (r, camera, scale) => {
    r.getDrawingBufferSize(size); CLOUD.uCloudPx.value.set(1 / size.x, 1 / size.y, o.visible ? 1 : 0); if (!o.visible) return; v.uPx.value.set(1 / size.x, 1 / size.y); low.setSize(Math.ceil(size.x * scale), Math.ceil(size.y * scale));
    const t = r.getRenderTarget(), a = r.getClearAlpha(), auto = r.shadowMap.autoUpdate, need = r.shadowMap.needsUpdate; r.getClearColor(clear); r.shadowMap.autoUpdate = r.shadowMap.needsUpdate = false; r.setClearColor(0, 0); r.setRenderTarget(low); r.clear(); r.render(alone, camera); r.setRenderTarget(t); r.setClearColor(clear, a); r.shadowMap.autoUpdate = auto; r.shadowMap.needsUpdate = need;
  };
  const baked = createBaked(noise, u, coarse, { along, floorY }); alone.add(baked.mesh);
  o.stored = baked;
  const compute = createField(coarse, along, floorY); let has = false, shown = null, busy = false, next = null, worker = null, spare = null, last = 0;
  try { worker = new Worker(new URL('./cloud.worker.js', import.meta.url), { type: 'module' }); worker.onmessage = (e) => { busy = false; next = e.data; }; worker.onerror = () => { worker = null; }; worker.postMessage({ coarse, along, floorY }); } catch { worker = null; }
  const show = (box, t, bursts) => { shown = t; o.visible = has = !!box; if (!box) return; o.setBox(box.lo, box.hi); march.setBox(box.lo, box.hi); grid.image.data = bytes; grid.needsUpdate = true; u.uSize.value = bursts[bursts.length - 1].kind === 'ring' ? 0.8 : 1; };
  /** bursts: { from, to, kind: 'jet' | 'dome' | 'ring', size, share }. During playback a worker fills the grid. A jump in time fills it here, at once. */
  o.set = (t, bursts) => {
    u.uDrift.value.set(-3 * t, 1.6 * t, -1.35 * t); if (t < 60) { baked.start(); if (baked.set(t) === 'on') { march.visible = false; o.visible = true; o.setBox(...baked.box); shown = null; return; } } else baked.mesh.visible = false;
    march.visible = true; o.visible = has; if (shown !== null && Math.abs(shown - t) < 1e-4) return; const S = skyUniforms.uSun.value, sun = [S.x, S.y, S.z];
    if (next && Math.abs(next.t - t) < 2.5) { const old = bytes; bytes = next.bytes; show(next.box, next.t, bursts); next = null; spare = old; }
    if (!worker || shown === null || Math.abs(shown - t) > 2.5) { show(compute(t, bursts, sun, bytes), t, bursts); return; }
    if (!busy && !next) { busy = true; const b = spare ?? new Uint8Array(bytes.length); spare = null; worker.postMessage({ t: t + Math.min(0.04, Math.max(0, t - last)), bursts, sun, bytes: b }, [b.buffer]); }
    last = t;
  };
  /** Position and strength of the flame that lights the cloud. */
  o.lit = (p, k, fire) => { u.uJet.value.set(p.x, p.y, p.z, k); u.uFire.value.set(50 * Math.cos(along), 50 * Math.sin(along), floorY + 11, fire); }; return o;
}

/** Thin old exhaust high above the pad when the booster comes back. */
export function createVeil(noise, skyUniforms, coarse) {
  const u = { uAmt: { value: 0 }, uSun: skyUniforms.uSun, uSunCol: skyUniforms.uSunCol, uLut: skyUniforms.uLut, uShift: { value: new THREE.Vector3() } };
  const o = volume(noise, u, /* glsl */`uniform float uAmt; uniform vec3 uSun, uSunCol, uShift; uniform sampler2D uLut;
    void main(){ vec3 rd = normalize(vP - uEye); vec2 h = slab(uEye, rd); h.x = max(h.x, 0.); if (h.y <= h.x) discard; float j = hash(gl_FragCoord.xy + uJit), ds = (h.y - h.x) / float(STEPS), od = 0., td = 0.; vec3 m = (uLo + uHi) * .5, s = (uHi - uLo) * .5;
      for (int i = 0; i < STEPS; i++) { float t = h.x + (float(i) + j) * ds; vec3 p = uEye + rd * t, q = p + uShift, e = (p - m) / s; float k = smoothstep(1., .15, length(e)); if (k <= 0.) continue; float a = .5 + .75 * n(q * .055) + .45 * n(q * .13 + 9.) + .2 * n(q * .33); float d = k * max(a + k * .45 - .25, 0.) * ds; od += d; td += d * t; }
      float a = (1. - exp(-od * .0052)) * uAmt; float mu = max(dot(rd, uSun), 0.); a = max(a, smoothstep(.99990, .99997, mu) * smoothstep(.1, .4, a)); if (a < .003) discard; vec3 sky = textureLod(uLut, vec2(.5, .93), 0.).rgb;
      put(uEye + rd * (td / od)); gl_FragColor = vec4((sky * .95 + uSunCol * (.062 + .06 * pow(mu, 6.) + .05 * pow(mu, 40.) + .10 * pow(mu, 500.) + .12 * pow(mu, 4000.))) * a, a); }`);
  o.material.defines = { STEPS: coarse ? 7 : 14 }; o.renderOrder = 14; o.setBox([-560, 40, -230], [20, 520, 420]);
  o.set = (k, time) => { o.visible = k > 0.01; u.uAmt.value = k; u.uShift.value.set(3 * time, 0, 1.35 * time); }; return o;
}
