import * as THREE from 'three';
import { EARTH } from './flight/earth.js';
import { photoGround } from './ground.js';

/* Single-scattering atmosphere, shared by the sky shader (GLSL) and the sun colour (JS). */
const RE = 6360e3, RA = 6440e3, HR = 8000, HM = 1200;
const BR = [5.8e-6, 13.5e-6, 33.1e-6], BM = 1.0e-6, BO = [0.65e-6, 1.88e-6, 0.085e-6];

export function sunTransmittance(mu, alt = 50) {
  // March from the ground toward the sun.
  let dr = 0, dm = 0, dO = 0; const r0 = RE + Math.max(50, alt), sn = Math.sqrt(1 - mu * mu), dip = Math.sqrt(2 * Math.max(0, alt) / RE); if (r0 > RA && mu > 0) return [1, 1, 1];
  const b = r0 * mu, L = -b + Math.sqrt(Math.max(0, b * b - r0 * r0 + RA * RA)), N = 400, dt = L / N;
  for (let i = 0; i < N; i++) { const t = (i + 0.5) * dt, h = Math.max(0, Math.hypot(r0 + t * mu, t * sn) - RE); dr += Math.exp(-h / HR) * dt; dm += Math.exp(-h / HM) * dt; dO += Math.max(0, 1 - Math.abs(h - 25e3) / 15e3) * dt; }
  const hide = THREE.MathUtils.smoothstep(mu, -dip - 0.012, -dip + 0.012);
  return BR.map((br, i) => Math.exp(-(br * dr + BM * 1.1 * dm + BO[i] * dO)) * hide);
}

const ATMOS = /* glsl */`
const float RE = 6360e3, RA = 6440e3, HR = 8000., HM = 1200.;
const vec3 BR = vec3(5.8e-6, 13.5e-6, 33.1e-6), BO = vec3(.65e-6, 1.88e-6, .085e-6); const float BM = 1.0e-6;
vec3 dens(float h){ return vec3(exp(-h / HR), exp(-h / HM), max(0., 1. - abs(h - 25e3) / 15e3)); }
vec3 ext(vec3 d){ return BR * d.x + BM * 1.1 * d.y + BO * d.z; }
uniform float uAlt;
vec3 atmosphere(vec3 rd, vec3 sd){
  float hc = max(uAlt, 60.); vec3 ro = vec3(0., RE + hc, 0.);
  float b = ro.y * rd.y, top = b * b + (RA - RE - hc) * (RA + RE + hc), low = b * b - hc * (2. * RE + hc); if (top < 0.) return vec3(0.);
  float near = hc > RA - RE ? max(0., -b - sqrt(top)) : 0.; if (hc > RA - RE && b > 0.) return vec3(0.); ro += rd * near; b = dot(ro, rd);
  float L = -b + sqrt(top); if (low > 0. && b < 0.) L = min(L, -b - sqrt(low)); float warp = mix(3., 1., smoothstep(4e3, 6e4, hc));
  float mu = dot(rd, sd), pr = .0596831 * (1. + mu * mu), g = .78, pm = .1193662 * (1. - g * g) * (1. + mu * mu) / ((2. + g * g) * pow(1. + g * g - 2. * g * mu, 1.5));
  vec3 od = vec3(0.), sR = vec3(0.), sM = vec3(0.), ms = vec3(0.); float t0 = 0.;
  for (int i = 0; i < 40; i++) {
    float f = (float(i) + 1.) / 40., t1 = L * pow(f, warp), dt = t1 - t0, t = .5 * (t0 + t1); t0 = t1;
    vec3 p = ro + rd * t; float r = length(p); vec3 d = dens(max(r - RE, 0.)) * dt; od += d;
    float bs = dot(p, sd), disc = bs * bs - r * r + RE * RE;
    float lit = bs < 0. ? smoothstep(3e11, -3e11, disc) : 1.;
    float Ls = -bs + sqrt(max(0., bs * bs - r * r + RA * RA)); vec3 ol = vec3(0.); float s0 = 0.;
    for (int j = 0; j < 12; j++) { float q = (float(j) + 1.) / 12., s1 = Ls * q * q, ds = s1 - s0; ol += dens(max(length(p + sd * (.5 * (s0 + s1))) - RE, 0.)) * ds; s0 = s1; }
    vec3 T = exp(-ext(od)), S = exp(-ext(ol)) * lit;
    sR += d.x * T * S; sM += d.y * T * S;
    ms += (d.x * BR + d.y * BM) * T * exp(-ext(ol) * .28) * smoothstep(-.18, .25, sd.y);
  }
  return (sR * BR * pr + sM * BM * pm + ms * vec3(.052, .058, .070)) * mix(vec3(.50, .51, .56), vec3(1.), smoothstep(-.02, .40, rd.y + smoothstep(2e3, 2e4, hc)));
}`;

const VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';
// Elevation is warped so most texels sit near the horizon.
const MAP = /* glsl */`uniform float uDip;
vec2 skyUV(vec3 d){ float e = asin(clamp(d.y, -1., 1.)) + uDip; e /= e > 0. ? 1.5707963 + uDip : 1.5707963 - uDip; return vec2(atan(d.x, d.z) / 6.2831853 + .5, .5 + .5 * sign(e) * sqrt(abs(e))); }`;

export class Sky {
  constructor(renderer, noise, coarse = false) {
    this.renderer = renderer;
    this.lut = new THREE.WebGLRenderTarget(512, 512, { type: THREE.HalfFloatType, depthBuffer: false, wrapS: THREE.RepeatWrapping });
    this.sun = new THREE.Vector3(0, 1, 0); this.alt = { value: 0 }; this.dip = { value: 0 };
    this.bake = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
      uniforms: { uSun: { value: this.sun }, uAlt: this.alt, uDip: this.dip }, vertexShader: VERT, depthTest: false, depthWrite: false,
      fragmentShader: `uniform vec3 uSun; uniform float uDip; varying vec2 vUv; ${ATMOS}
        void main(){ float s = vUv.y * 2. - 1., e = s * abs(s); e = (abs(e) < .0004 ? .0004 : e); e = e * (e > 0. ? 1.5707963 + uDip : 1.5707963 - uDip) - uDip; float a = (vUv.x - .5) * 6.2831853;
          gl_FragColor = vec4(atmosphere(vec3(cos(e) * sin(a), sin(e), cos(e) * cos(a)), uSun) * 20., 1.); }` }));
    this.bakeScene = new THREE.Scene(); this.bakeScene.add(this.bake); this.cam = new THREE.Camera();
    this.uniforms = { uLut: { value: this.lut.texture }, uSun: { value: this.sun }, uNoise: { value: noise }, uSunCol: { value: new THREE.Vector3() }, uDisc: { value: 1 }, uGround: { value: new THREE.Vector3() }, uCloud: { value: 1 }, uCover: { value: 1 }, ...photoGround, uAlt: this.alt, uDip: this.dip,
      uFly: { value: 0 }, uFrame: { value: new THREE.Matrix3() }, uSunE: { value: new THREE.Vector3(0, 1, 0) }, uCam: { value: new THREE.Vector2() }, uNear: { value: 1 }, uLand: { value: null }, uGulf: { value: null }, uSite: { value: null }, uDrift: { value: 0 } };
    this.material = new THREE.ShaderMaterial({
      uniforms: this.uniforms, defines: { CUT: coarse ? 2 : 0 }, side: THREE.BackSide, depthWrite: false, depthFunc: THREE.LessEqualDepth,
      vertexShader: 'varying vec3 vD; void main(){ vD = position; gl_Position = (projectionMatrix * vec4(mat3(viewMatrix) * position, 1.)).xyww; }',
      fragmentShader: /* glsl */`precision highp sampler3D; uniform sampler2D uLut; uniform sampler3D uNoise; uniform vec3 uSun, uSunCol, uGround; uniform float uDisc, uCloud, uCover; varying vec3 vD; uniform float uAlt, uFly; ${MAP}
        float n(vec3 p){ return texture(uNoise, p / 32.).r; }
        float fbm(vec2 p, int oct){ float a = .5, s = 0.; mat2 m = mat2(1.6, 1.2, -1.2, 1.6); vec3 q; for (int i = 0; i < oct; i++) { s += a * n(vec3(p, float(i) * 5.3)); p = m * p; a *= .53; } return s; }
        ${EARTH}
        void main(){
          vec3 d = normalize(vD); float hor = -sin(uDip); vec3 sky = textureLod(uLut, skyUV(vec3(d.x, uFly > .5 ? d.y : max(d.y, .0008), d.z)), 0.).rgb;
          vec3 col = sky; float mu = max(dot(d, uSun), 0.);
          if (uFly > .5 && d.y < hor) { col = earth(d, sky); }
          else if (d.y > 0.) {
            float t = 1. / (d.y + .045);                                      // flattened shell
            vec2 p = d.xz * t;
            // High cirrus, combed by the wind.
            if (uCloud > 0.) { // no cloud work above the clouds
            float cover = uCover > .01 ? smoothstep(-.25, .4, fbm(p * .33 + 3., 3) + .06) : 0., ci = -1.; if (cover > 0.) { vec2 w = p + .9 * vec2(fbm(p * .7, 3), fbm(p * .7 + 9., 3)); ci = fbm(vec2(w.x * .55 + w.y * .35, w.y * 2.6 - w.x * 1.1), 6); }
            float a = smoothstep(.0, .55, ci + .12) * cover * .62 * uCover;
            // A few low cumulus banks toward the horizon.
            float cu = -1.; if (d.y < .42 && uCover > .01) cu = fbm(p * 1.05 + 21., 7) + .12 * smoothstep(.3, .05, d.y) - .16;
            float b = smoothstep(.03, .20, cu) * smoothstep(.42, .10, d.y) * .85 * smoothstep(.0, .3, uCover);
            float cu2 = 0.; if (b > 0.) cu2 = fbm(p * 1.05 + 21. + normalize(uSun.xz + 1e-4) * .16, 6) - .16;
            float shade = exp(-max(cu2, 0.) * 5.);
            // Broken mid-level cloud: cells inside wide fields, lit from the sun side.
            vec2 cp = p * 1.15 + .5 * vec2(fbm(p * .9 + 40., 3), fbm(p * .9 + 51., 3)), sd = normalize(uSun.xz + 1e-4) * .05; float field = fbm(p * .26 + 63., 3) * 1.5 + .03;
            float ac = uCover > .01 ? fbm(cp * 1.7, 9 - CUT) * 1.05 + abs(fbm(cp * 5.2 + 8., 5 - CUT)) * .35 + field - .05 : -1.; float e = smoothstep(.02, .42, ac) * .92 * uCover, ac2 = 0.; if (e > 0.) ac2 = fbm((cp + sd) * 1.7, 4) * 1.05 + field; float body = exp(-max(ac2 - .02, 0.) * 2.1);
            float phase = .10 + .85 * pow(mu, 5.) * .5 + 1.6 * pow(mu, 60.) * .5;
            vec3 amb = textureLod(uLut, skyUV(normalize(vec3(-uSun.x, .8, -uSun.z))), 0.).rgb;
            if (uAlt > 3e4) sky += stars(d) * smoothstep(3e4, 9e4, uAlt); col = sky; vec3 cCi = uSunCol * phase * .42 + amb * 1.1;
            vec3 cCu = uSunCol * (phase * .5 + .05) * shade + amb * 1.0 + sky * .25;
            float haze = exp(-.055 * t);
            col = mix(col, cCi, a * haze * uCloud);
            vec3 cAc = uSunCol * (phase * .62 + .055) * body + amb * mix(1.0, .72, smoothstep(.1, .8, ac)); col = mix(col, mix(sky, cAc, haze), e * mix(.35, 1., haze) * uCloud);
            col = mix(col, mix(sky, cCu, haze), b * uCloud);
            float vis = 1. - max(max(a * .5, b), e * .8) * uCloud;
            col += uSunCol * uDisc * 900. * smoothstep(.99998, .999992, dot(d, uSun)) * vis;
            } else { if (uAlt > 3e4) sky += stars(d) * smoothstep(3e4, 9e4, uAlt); col = sky + uSunCol * uDisc * 900. * smoothstep(.99998, .999992, dot(d, uSun)); }
          } else if (uFly > .5) col = sky;
          else if (uDisc > .5) col = textureLod(uLut, skyUV(vec3(d.x, .012, d.z)), 0.).rgb;
          else {
            // Wet flats as seen by the hull: mirrored sky at grazing angles, silt below.
            vec3 up = textureLod(uLut, skyUV(vec3(d.x, max(-d.y, .01), d.z)), 0.).rgb;
            float pn = fbm(d.xz / max(-d.y, .03) * 1.3, 4);
            col = mix(uGround * (.55 + pn * .5), up, (.03 + .72 * pow(1. + d.y, 6.)) * smoothstep(-.25, .12, pn + .06));
          }
          // The environment map lights the parts: haze and ground bounce make real skylight less blue than the zenith.
          if (uDisc < .5) { float l = dot(col, vec3(.2126, .7152, .0722)); col = mix(vec3(l) * vec3(1.03, 1., .95), col, .52); }
          gl_FragColor = vec4(min(col, vec3(600.)), 1.);
        }` });
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 64, 48), this.material); this.mesh.frustumCulled = false; this.mesh.renderOrder = 10;
    this.envScene = new THREE.Scene(); this.envMesh = new THREE.Mesh(this.mesh.geometry, this.material); this.envMesh.frustumCulled = false; this.envMesh.scale.setScalar(1); this.envScene.add(this.envMesh);
    this.cubeRT = new THREE.WebGLCubeRenderTarget(coarse ? 128 : 256, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    this.cube = new THREE.CubeCamera(0.1, 10, this.cubeRT); this.pmrem = new THREE.PMREMGenerator(renderer);
  }
  /** Moves the viewpoint: camera height (m), and the frame that turns local directions into Earth-fixed ones. */
  setView(alt, fly, axes = null, cam = null, near = 0) {
    this.alt.value = alt; this.dip.value = fly ? Math.acos(RE / (RE + Math.max(alt, 60))) : 0; const u = this.uniforms; u.uFly.value = fly ? 1 : 0; u.uCloud.value = 1 - THREE.MathUtils.smoothstep(alt, 6000, 13000);
    if (axes) { const { e, u: up, s } = axes; u.uFrame.value.set(e[0], up[0], s[0], e[1], up[1], s[1], e[2], up[2], s[2]); u.uSunE.value.copy(this.sun).applyMatrix3(u.uFrame.value); } if (cam) u.uCam.value.set(cam.x, cam.z); u.uNear.value = near;
  }
  /** Changes the sky table size: small while the viewpoint moves, large for still views. */
  setDetail(n) { if (this.lut.width !== n) this.lut.setSize(n, n); }
  bakeLut() { const r = this.renderer, prev = r.getRenderTarget(); r.setRenderTarget(this.lut); r.render(this.bakeScene, this.cam); r.setRenderTarget(prev); }
  /** Returns direct sun colour (irradiance scale) and the prefiltered environment. */
  update(elevDeg, azDeg) {
    const e = elevDeg * Math.PI / 180, a = azDeg * Math.PI / 180, r = this.renderer;
    this.sun.set(Math.cos(e) * Math.sin(a), Math.sin(e), Math.cos(e) * Math.cos(a));
    const T = sunTransmittance(this.sun.y, this.alt.value); this.uniforms.uSunCol.value.set(...T).multiplyScalar(20);
    this.bakeLut();
    const N = this.lut.width, px = this.px?.length === N * 4 ? this.px : (this.px = new Uint16Array(N * 4)), up = [0, 0, 0]; let n = 0;
    for (const v of [0.72, 0.85, 0.95]) { r.readRenderTargetPixels(this.lut, 0, (v * N) | 0, N, 1, px); for (let i = 0; i < 8; i++) { for (let k = 0; k < 3; k++) up[k] += THREE.DataUtils.fromHalfFloat(px[(((i + 0.5) * N / 8) | 0) * 4 + k]); n++; } }
    const amb = up.map((v) => v / n), mu = Math.max(0, this.sun.y), alb = [0.25, 0.222, 0.185];
    this.uniforms.uGround.value.set(...alb.map((k, i) => k * (T[i] * 20 * mu / Math.PI + amb[i])));
    this.uniforms.uDisc.value = 0; this.cube.update(r, this.envScene); this.uniforms.uDisc.value = 1;
    this.env?.dispose(); this.env = this.pmrem.fromCubemap(this.cubeRT.texture);
    const lum = (c) => c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722;
    return { env: this.env.texture, sunColor: T.map((t) => t * 20), ambient: amb, key: lum(T) * 20, amb: lum(amb) };
  }
}
export { MAP };
