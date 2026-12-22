import * as THREE from 'three';
import { mulberry32 } from '../geo.js';

/* Engine plumes, entry plasma and pad steam. All three are functions of mission time, so the timeline can jump anywhere. */

/** Moves the ray-march noise each frame, so that still frames average to a clean picture. */
export const JITTER = { value: 0 };
const VERT = /* glsl */`varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`;
const MARCH = /* glsl */`precision highp sampler3D; uniform sampler3D uNoise; uniform vec3 uEye, uLo, uHi; uniform mat4 uPV; uniform float uTime, uJit; varying vec3 vP;
float n(vec3 p){ return texture(uNoise, p / 32.).r; }
float hash(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }
vec2 slab(vec3 o, vec3 d){ vec3 a = (uLo - o) / d, b = (uHi - o) / d, l = min(a, b), h = max(a, b); return vec2(max(max(l.x, l.y), l.z), min(min(h.x, h.y), h.z)); }
void put(vec3 p){ vec4 c = uPV * vec4(p, 1.); gl_FragDepth = clamp(c.z / c.w * .5 + .5, 0., 1.); }`;

export function volume(noise, uniforms, body) {
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, side: THREE.BackSide, vertexShader: VERT, fragmentShader: MARCH + body,
    uniforms: { uNoise: { value: noise }, uEye: { value: new THREE.Vector3() }, uLo: { value: new THREE.Vector3() }, uHi: { value: new THREE.Vector3() }, uPV: { value: new THREE.Matrix4() }, uTime: { value: 0 }, uJit: JITTER, ...uniforms } });
  const o = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), m), inv = new THREE.Matrix4(); o.frustumCulled = false; o.renderOrder = 20; o.userData.far = true;
  o.geometry = o.geometry.clone(); const base = o.geometry.attributes.position.array.slice();
  o.setBox = (lo, hi) => { const a = o.geometry.attributes.position; for (let i = 0; i < base.length; i += 3) a.setXYZ(i / 3, base[i] < 0 ? lo[0] : hi[0], base[i + 1] < 0 ? lo[1] : hi[1], base[i + 2] < 0 ? lo[2] : hi[2]); a.needsUpdate = true; m.uniforms.uLo.value.set(...lo); m.uniforms.uHi.value.set(...hi); };
  o.onBeforeRender = (r, s, cam) => { inv.copy(o.matrixWorld).invert(); m.uniforms.uEye.value.setFromMatrixPosition(cam.matrixWorld).applyMatrix4(inv); m.uniforms.uPV.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse).multiply(o.matrixWorld); m.uniformsNeedUpdate = true; };
  return o;
}

/** Exhaust of one stage. `rings` = [radius, engine count, phase in degrees] for up to three rings of engines. */
export function createPlume(noise, rings, exit) {
  const u = { uRing: { value: rings.map(([r, n, a]) => new THREE.Vector3(r, n, a * Math.PI / 180)) }, uOn: { value: new THREE.Vector3() }, uExit: { value: exit }, uVac: { value: 0 }, uLen: { value: 100 }, uFloor: { value: new THREE.Vector4(0, 1, 0, 1e6) }, uPow: { value: 0 }, uWide: { value: 4 } };
  const o = volume(noise, u, /* glsl */`uniform vec3 uRing[3], uOn; uniform vec4 uFloor; uniform float uExit, uVac, uLen, uPow, uWide;
    void main(){
      vec3 rd = normalize(vP - uEye); vec2 h = slab(uEye, rd); h.x = max(h.x, 0.); if (h.y <= h.x) discard;
      // Spend the steps near the axis: clip to a cone around the plume.
      float len = uLen, grow = mix(.085, .62, uVac), merge = mix(26., 9., uVac), R0 = uWide + uExit;
      float Rm = R0 + len * grow * 1.25; float A = dot(rd.xz, rd.xz), B = dot(uEye.xz, rd.xz), C = dot(uEye.xz, uEye.xz) - Rm * Rm, D = B * B - A * C; if (D <= 0.) discard;
      h.x = max(h.x, (-B - sqrt(D)) / A); h.y = min(h.y, (-B + sqrt(D)) / A); if (h.y <= h.x) discard;
      float tc = clamp(-B / max(A, 1e-6), h.x, h.y), j = hash(gl_FragCoord.xy + uJit); vec3 L = vec3(0.); float al = 0., w = 0., td = 0.; const int N = STEPS;
      // Sample density peaks where the ray passes closest to the axis.
      float ka = atan((h.x - tc) / R0), kb = atan((h.y - tc) / R0);
      // Only the samples inside the cone of gas can add light. The sample positions do not change.
      int i0 = 0, i1 = N; { float K = 1.68, c0 = R0 - grow * uEye.y, c1 = -grow * rd.y, a2 = A - K * K * c1 * c1, b2 = B - K * K * c0 * c1, c2 = dot(uEye.xz, uEye.xz) - K * K * c0 * c0;
        if (a2 > 1e-5) { float d2 = b2 * b2 - a2 * c2; if (d2 <= 0.) discard; d2 = sqrt(d2); float ta = (-b2 - d2) / a2, tb = (-b2 + d2) / a2; if (tb <= h.x || ta >= h.y) discard;
          i0 = max(0, int(floor((atan((ta - tc) / R0) - ka) / (kb - ka) * float(N))) - 1); i1 = min(N, int(ceil((atan((tb - tc) / R0) - ka) / (kb - ka) * float(N))) + 1); } }
      for (int i = i0; i < i1; i++) {
        float k0 = mix(ka, kb, (float(i) + j) / float(N)), t = tc + R0 * tan(k0), ds = (kb - ka) / float(N) * R0 / pow(cos(k0), 2.);
        vec3 p = uEye + rd * t; float y = -p.y; if (y < 0. || dot(p, uFloor.xyz) + uFloor.w < 0.) continue;
        float s = y / len, r = length(p.xz), sep = smoothstep(merge * 1.6, 0., y), Rc = R0 * mix(1., .82, smoothstep(0., 40., y) * (1. - uVac)) + y * grow, q2 = r / Rc; if (sep <= 0. && (s >= 1. || q2 * q2 * 2.4 > 16.)) continue; // clear air
        float a = sep > 0. ? atan(p.x, p.z) : 0., fade = pow(max(0., 1. - s), 1.7);
        float flick = n(vec3(p.x * .9, p.y * .22 + uTime * 46., p.z * .9)) + .6 * n(vec3(p.x * .3, p.y * .07 + uTime * 19., p.z * .3));
        // Separate jets, folded into one per ring.
        float jets = 0., hot = 0., rj = uExit * (1. + y * mix(.018, .26, uVac));
        if (sep > 0.) for (int q = 0; q < 3; q++) { if (uOn[q] <= 0.) continue; float seg = 6.2831853 / uRing[q].y, f = mod(a - uRing[q].z + seg * .5, seg) - seg * .5; float d = length(vec2(r * cos(f) - uRing[q].x, r * sin(f)));
          float g = exp(-pow(d / rj, 2.) * 2.2) * uOn[q]; float cell = uExit * (5.2 + .5 * sin(floor((a - uRing[q].z) / seg + .5) * 2.4 + float(q))), m = abs(fract((y + flick * .5) / cell - .25) - .5) * 2.; jets += g; hot += g * pow(m, 5.) * exp(-y / (cell * 2.2)) * (1. - uVac); }
        float core = exp(-q2 * q2 * 2.4) * smoothstep(0., merge, y) * pow(R0 / Rc, mix(.7, 1.35, uVac));
        core *= max(0., 1. + flick * mix(2.3, .35, uVac) * smoothstep(.05, .8, q2 + s * 1.6));
        vec3 cJet = mix(vec3(1.7, .95, .62), vec3(.62, .72, 1.75), uVac), cHot = vec3(2.4, 1.9, 1.7), cCore = mix(mix(mix(vec3(2.7, 1.75, .95), vec3(2.2, .62, .09), smoothstep(.35, 1.0, q2)), vec3(1.7, .48, .10), smoothstep(.06, .6, s)), vec3(.50, .56, 1.15), uVac);
        vec3 e = cJet * jets * sep * mix(.75, .16, uVac) + cHot * hot * 2.6 + cCore * core * fade * mix(.30, .022, uVac);
        L += e * ds; float dw = dot(e, vec3(1.)) * ds; w += dw; td += t * dw; al += core * fade * ds * mix(.035, .0, uVac);
      }
      L *= uPow * 6.; if (w < 1e-4) discard; float a = (1. - exp(-al * uPow)) * .85; put(uEye + rd * (td / w)); gl_FragColor = vec4(min(L, vec3(240.)), a);
    }`);
  o.material.defines = { STEPS: 30 };
  const prev = { len: 0, r: 0 };
  /** on: throttle per ring (0-1). vac: 0 at sea level, 1 in vacuum. wide: radius of the engine cluster. floor: plane in local space that the exhaust cannot cross. */
  o.set = (on, vac, wide, time, floor) => {
    const n = on.reduce((a, v, i) => a + v * rings[i][1], 0); o.visible = n > 0.02; if (!o.visible) return;
    const len = THREE.MathUtils.lerp(14 + 34 * Math.sqrt(n), 60 + 58 * Math.sqrt(n), vac), R = (wide + exit + len * THREE.MathUtils.lerp(0.085, 0.62, vac)) * 1.4;
    u.uOn.value.set(...on); u.uVac.value = vac; u.uLen.value = len; u.uWide.value = wide; u.uPow.value = 1; o.material.uniforms.uTime.value = time % 600; u.uFloor.value.copy(floor);
    if (Math.abs(prev.len - len) > 0.5 || Math.abs(prev.r - R) > 0.5) { o.setBox([-R, -len, -R], [R, 0, R]); prev.len = len; prev.r = R; }
  };
  return o;
}

/** Glowing gas round the ship during entry. */
export function createPlasma(noise) {
  const u = { uFlow: { value: new THREE.Vector3(0, 0, 1) }, uHeat: { value: 0 } };
  const o = volume(noise, u, /* glsl */`uniform vec3 uFlow; uniform float uHeat;
    float hull(vec3 p){ float y = clamp(p.y, 1., 47.); float r = 4.5 * (1. - .75 * smoothstep(38., 51., p.y)); return length(p - vec3(0., y, 0.)) - r; }
    void main(){ vec3 rd = normalize(vP - uEye); vec2 h = slab(uEye, rd); h.x = max(h.x, 0.); if (h.y <= h.x) discard; float j = hash(gl_FragCoord.xy + uJit), ds = (h.y - h.x) / float(STEPS); vec3 L = vec3(0.); float w = 0., td = 0.;
      for (int i = 0; i < STEPS; i++) { float t = h.x + (float(i) + j) * ds; vec3 p = uEye + rd * t; float along = dot(p - vec3(0., 24., 0.), uFlow); vec3 q = p; float back = max(0., -along); // uFlow points into the wind
        float d = hull(p); if (d < 0.) break; vec3 nrm = normalize(p - vec3(0., clamp(p.y, 1., 47.), 0.)); float wind = dot(nrm, uFlow);
        float shock = exp(-pow((d - .9) / .8, 2.)) * smoothstep(-.25, .8, wind); vec3 fl = p + uFlow * uTime * 60.; float st = n(fl * vec3(.22)) + .5 * n(fl * .6);
        float wake = exp(-max(0., d - back * .10) * .42) * smoothstep(3., 12., back) * exp(-back * .030) * (.55 + st * 1.5);
        vec3 e = vec3(2.2, .82, .42) * shock * .55 + mix(vec3(1.5, .34, .30), vec3(.75, .20, .55), smoothstep(8., 60., back)) * max(wake, 0.) * .055; L += e * ds; float dw = (shock + wake) * ds; w += dw; td += t * dw; }
      L *= uHeat * 2.2; if (dot(L, vec3(1.)) < 1e-3) discard; put(uEye + rd * (td / max(w, 1e-5))); gl_FragColor = vec4(L, 0.); }`);
  o.material.defines = { STEPS: 44 }; o.setBox([-60, -45, -60], [60, 105, 60]);
  o.set = (heat, flow, time) => { o.visible = heat > 0.004; u.uHeat.value = heat; u.uFlow.value.copy(flow); o.material.uniforms.uTime.value = time % 600; }; return o;
}

/** Billowing steam and dust at the pad. Every puff is a pure function of mission time. */
export function createSteam(noise, skyUniforms, count, { along, floorY }) {
  const rng = mulberry32(916), P = []; for (let i = 0; i < count; i++) P.push({ k: rng(), a: rng(), b: rng(), c: rng(), d: rng(), e: rng() });
  const half = () => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    const A = new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4), B = new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4); A.setUsage(THREE.DynamicDrawUsage); B.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aPos', A); g.setAttribute('aDat', B); return { g, A, B, n: 0 }; };
  const halves = [half(), half()]; // puffs behind the flame, then puffs in front of it
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uNoise: { value: noise }, uSun: skyUniforms.uSun, uSunCol: skyUniforms.uSunCol, uLut: skyUniforms.uLut, uFloor: { value: floorY }, uFire: { value: 0 }, uJet: { value: new THREE.Vector4(0, 0, 0, 0) }, uCam: { value: new THREE.Vector3() } },
    vertexShader: /* glsl */`attribute vec4 aPos, aDat; varying vec2 vQ; varying vec4 vD; varying vec3 vR, vU, vF; varying float vY; varying vec3 vC; void main(){ vC = aPos.xyz; vQ = position.xy; vD = aDat; vec4 c = viewMatrix * vec4(aPos.xyz, 1.); c.xy += position.xy * aPos.w; vR = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]); vU = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]); vF = cross(vR, vU); vY = aPos.y + (vR.y * position.x + vU.y * position.y) * aPos.w; gl_Position = projectionMatrix * c; }`,
    fragmentShader: /* glsl */`precision highp sampler3D; uniform sampler3D uNoise; uniform sampler2D uLut; uniform vec3 uSun, uSunCol; uniform float uFloor, uFire; uniform vec4 uJet; uniform vec3 uCam; varying vec3 vC; varying vec2 vQ; varying vec4 vD; varying vec3 vR, vU, vF; varying float vY;
      float n(vec3 p){ return texture(uNoise, p / 32.).r; }
      void main(){ float r2 = dot(vQ, vQ); if (r2 > 1.) discard; vec3 p = vec3(vQ * 1.5, vD.x * 31.); p.z += vD.z * .35; float f = n(p) * .85 + abs(n(p * 2.1)) * .85 + abs(n(p * 4.3)) * .5 + abs(n(p * 8.7)) * .28 + abs(n(p * 17.)) * .14 - .5; float d = 1. - sqrt(r2) + f * .62, ao = mix(.42, 1., smoothstep(-.38, .42, f)) * mix(.62, 1., smoothstep(uFloor, uFloor + 34., vY));
        float a = smoothstep(.16, .34, d) * vD.y * smoothstep(1., .72, r2); a *= smoothstep(uFloor - 1., uFloor + 5., vY); if (a < .004) discard;
        float z = sqrt(1. - r2); vec3 q = normalize(vR * (vQ.x + n(p * 1.7 + 5.) * .9) + vU * (vQ.y + n(p * 1.7 + 9.) * .9) + vF * z); float l = dot(q, uSun);
        vec3 sky = textureLod(uLut, vec2(.5, .93), 0.).rgb, amb = mix(vec3(dot(sky, vec3(.33))), sky, .5) * (2.2 + q.y * .8); float sh = smoothstep(-.7, .9, l + f * .5);
        float back = pow(max(dot(normalize(vC - uCam), uSun), 0.), 3.), thin = exp(-max(d - .16, 0.) * 2.6); vec3 alb = mix(vec3(.90, .895, .885), vec3(.60, .525, .43), vD.w), J = uJet.xyz - (vC + q * 6.); float jd = dot(J, J);
        vec3 c = alb * (uSunCol * (.012 + .30 * sh * sh * ao + back * (.03 + .42 * thin)) + amb * 1.2 * mix(ao, 1., .25)); c += alb * vec3(1., .43, .13) * uJet.w * exp(-jd / 5200.) * (.35 + .65 * smoothstep(-.3, 1., dot(q, normalize(J)) + f * .3)) / (jd + 260.); c += vec3(2.4, .8, .24) * uFire * vD.z * (.6 + f); gl_FragColor = vec4(c, a); }` });
  const o = new THREE.Group(); halves.forEach((h, i) => { const e = new THREE.Mesh(h.g, m); e.frustumCulled = false; e.renderOrder = i ? 24 : 15; o.add(e); }); o.userData.far = true; const jet = m.uniforms.uJet.value, cam = new THREE.Vector3(), rows = P.map(() => new Float32Array(9)), order = P.map((_, i) => i);
  /** bursts: [start, end, strength] windows in mission time. origin: where they start. */
  o.set = (t, bursts, camera, idle = 0) => {
    let live = 0, fire = 0; camera.getWorldPosition(cam); m.uniforms.uCam.value.copy(cam);
    for (let i = 0; i < count; i++) { const p = P[i], R = rows[i]; R[4] = 0; R[8] = -1; let k = p.k * bursts.length | 0; const [t0, t1, s] = bursts[k], born = t0 + (t1 - t0) * p.a, age = t - born;
      if (idle > 0 && t < 40 && i % 5 < 2) { // chill-down vapour that rolls out of the trench before liftoff
        const a = ((t + p.a * 42) % 42 + 42) % 42; if (t - a > -2.6) { if (age < 0 || age > 95) continue; } else { const w = a * 2.6; R[0] = -14 + (p.b - 0.5) * 22 - w; R[2] = -8 + (p.c - 0.5) * 16 - w * 0.45; R[3] = (4 + 11 * (1 - Math.exp(-a / 8))) * (0.5 + p.d); R[1] = floorY + R[3] * 0.4 + a * 0.35 * p.e; R[4] = Math.min(1, a / 2) * Math.max(0, 1 - a / 42) ** 1.3 * idle; R[5] = p.b + p.c * 7; R[6] = 0; R[7] = 0.02; R[8] = (R[0] - cam.x) ** 2 + (R[1] - cam.y) ** 2 + (R[2] - cam.z) ** 2; live++; continue; } }
      if (age < 0 || age > 95) continue;
      const side = p.b < 0.5 ? -1 : 1, spread = (p.c - 0.5) * (p.d < 0.35 ? 5.4 : 1.1), dx = Math.cos(along + spread) * side, dz = Math.sin(along + spread) * side, reach = (30 + 175 * p.e ** 1.9) * s, u = 1 - Math.exp(-age / (2.6 + 4 * p.d)), wind = age * 3.1;
      R[0] = dx * (9 + reach * u) - wind; R[2] = dz * (9 + reach * u) - wind * 0.45; R[1] = floorY + 3 + p.d * 7 * s + (1 - Math.exp(-age / 16)) * (18 + 62 * p.c) * s; R[3] = (7.5 + 36 * (1 - Math.exp(-age / 9)) + age * 0.35) * (0.34 + 0.5 * p.d + 1.25 * p.d ** 6 + 0.75 * p.e * p.e) * (0.45 + 0.55 * s); const rr = Math.hypot(R[0], R[2]), low = p.c < 0.34; if (low) R[1] = floorY + 2 + R[3] * 0.32;
      R[4] = Math.min(1, age / 0.5) * Math.min(1, 1.35 * Math.max(0, 1 - age / 95) ** 1.5) * 0.97 * Math.min(1, 0.4 + s) * (age > 1.5 ? Math.min(1, Math.max(0.3, (rr - 7) / 11)) : 1); R[5] = p.b + p.c * 7; R[6] = Math.max(0, 1 - age / 1.6) * (u < 0.35 ? 1 : 0.2); R[7] = 0.12 + 0.55 * p.e * (p.d < 0.35 ? 1 : 0.4); R[8] = (R[0] - cam.x) ** 2 + (R[1] - cam.y) ** 2 + (R[2] - cam.z) ** 2; live++; fire = Math.max(fire, R[6]); }
    o.visible = live > 0; if (!live) return; order.sort((a, b) => rows[b][8] - rows[a][8]); const near = (jet.x - cam.x) ** 2 + (jet.z - cam.z) ** 2; for (const h of halves) h.n = 0;
    for (let i = 0; i < live; i++) { const R = rows[order[i]], h = halves[(R[0] - cam.x) ** 2 + (R[2] - cam.z) ** 2 < near ? 1 : 0], k = h.n++; h.A.setXYZW(k, R[0], R[1], R[2], R[3]); h.B.setXYZW(k, R[5], R[4], R[6], R[7]); } for (const h of halves) { h.g.instanceCount = h.n; h.A.needsUpdate = h.B.needsUpdate = true; } m.uniforms.uFire.value = 1;
  };
  /** Position and strength of the flame that lights the cloud. */
  o.lit = (p, k) => m.uniforms.uJet.value.set(p.x, p.y, p.z, k); return o;
}
