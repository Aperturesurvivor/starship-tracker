import * as THREE from 'three';

/* Engine plumes and entry plasma. Both are functions of mission time, so the timeline can jump anywhere. */

/** Moves the ray-march noise each frame, so that still frames average to a clean picture. */
export const JITTER = { value: 0 };
/** The image of the exhaust cloud. Plumes and vapour behind the cloud use it to fade. */
export const CLOUD = { tCloud: { value: null }, tCloudDepth: { value: null }, uCloudPx: { value: new THREE.Vector3() } };
export const BEHIND = /* glsl */`uniform sampler2D tCloud, tCloudDepth; uniform vec3 uCloudPx;
float behind(float t){ if (uCloudPx.z < .5) return 1.; vec2 q = gl_FragCoord.xy * uCloudPx.xy; float a = texture2D(tCloud, q).a; return a < .004 ? 1. : 1. - a * smoothstep(-9., 9., t - texture2D(tCloudDepth, q).r * 1000. / a); }
`;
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
  const o = volume(noise, Object.assign(u, CLOUD), BEHIND + /* glsl */`uniform vec3 uRing[3], uOn; uniform vec4 uFloor; uniform float uExit, uVac, uLen, uPow, uWide;
    void main(){
      vec3 rd = normalize(vP - uEye); vec2 h = slab(uEye, rd); h.x = max(h.x, 0.); if (h.y <= h.x) discard;
      // Spend the steps near the axis: clip to a cone around the plume.
      float len = uLen, grow = mix(.034, .62, pow(uVac, 1.6)), merge = mix(26., 9., uVac), R0 = uWide + uExit;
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
        float s = y / len, r = length(p.xz) * (1. - (1. - uVac) * .55 * smoothstep(8., 90., y) * (n(vec3(p.x * .22, p.y * .11 + uTime * 13., p.z * .22)) + .5 * n(vec3(p.x * .6, p.y * .3 + uTime * 36., p.z * .6)))), sep = smoothstep(merge * 1.6, 0., y), Rc = R0 * mix(1., .82, smoothstep(0., 40., y) * (1. - uVac)) + y * grow, q2 = r / Rc; if (sep <= 0. && (s >= 1. || q2 * q2 * 2.4 > 16.)) continue; // clear air
        float a = sep > 0. ? atan(p.x, p.z) : 0., fade = pow(max(0., 1. - s), mix(1.1, 1.7, uVac));
        float flick = n(vec3(p.x * .9, p.y * .22 + uTime * 46., p.z * .9)) + .6 * n(vec3(p.x * .3, p.y * .07 + uTime * 19., p.z * .3));
        // Separate jets, folded into one per ring.
        float jets = 0., hot = 0., rj = uExit * (1. + y * mix(.018, .26, uVac));
        if (sep > 0.) for (int q = 0; q < 3; q++) { if (uOn[q] <= 0.) continue; float seg = 6.2831853 / uRing[q].y, f = mod(a - uRing[q].z + seg * .5, seg) - seg * .5; float d = length(vec2(r * cos(f) - uRing[q].x, r * sin(f)));
          float g = exp(-pow(d / rj, 2.) * 2.2) * uOn[q]; float cell = uExit * (5.2 + .5 * sin(floor((a - uRing[q].z) / seg + .5) * 2.4 + float(q))), m = abs(fract((y + flick * .5) / cell - .25) - .5) * 2.; jets += g; hot += g * pow(m, 5.) * exp(-y / (cell * 2.2)) * (1. - uVac); }
        float core = exp(-q2 * q2 * 2.4) * smoothstep(0., merge, y) * pow(R0 / Rc, mix(.7, 1.35, uVac));
        core *= max(0., 1. + flick * mix(2.3, .35, uVac) * smoothstep(.05, .8, q2 + s * 1.6));
        vec3 cJet = mix(vec3(1.7, .95, .62), vec3(.62, .72, 1.75), uVac), cHot = mix(vec3(2.6, 1.55, .72), vec3(2.4, 1.9, 1.7), uVac), cCore = mix(mix(mix(vec3(2.5, 1.95, 1.65), vec3(2.0, .98, .80), smoothstep(.35, 1.0, q2)), vec3(1.55, .95, .92), smoothstep(.06, .6, s)), vec3(.50, .56, 1.15), uVac);
        vec3 e = cJet * jets * sep * mix(.13, .16, uVac) + cHot * hot * mix(1.2, 2.6, uVac) + cCore * core * fade * mix(.27 * smoothstep(-2., 16., y), .022, uVac);
        L += e * ds; float dw = dot(e, vec3(1.)) * ds; w += dw; td += t * dw; al += core * fade * ds * mix(.035, .0, uVac);
      }
      L *= uPow * 6.; if (w < 1e-4) discard; float a = (1. - exp(-al * uPow * 1.8)) * .9; put(uEye + rd * (td / w)); gl_FragColor = vec4(min(L, vec3(240.)), a) * behind(td / w);
    }`);
  o.material.defines = { STEPS: 30 };
  const prev = { len: 0, r: 0 };
  /** on: throttle per ring (0-1). vac: 0 at sea level, 1 in vacuum. wide: radius of the engine cluster. floor: plane in local space that the exhaust cannot cross. */
  o.set = (on, vac, wide, time, floor) => {
    const n = on.reduce((a, v, i) => a + v * rings[i][1], 0); o.visible = n > 0.02; if (!o.visible) return;
    const len = THREE.MathUtils.lerp(14 + 34 * Math.sqrt(n), 60 + 58 * Math.sqrt(n), vac), R = (wide + exit + len * THREE.MathUtils.lerp(0.034, 0.62, vac ** 1.6)) * 1.5;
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
