import * as THREE from 'three';
import { mulberry32 } from '../geo.js';
import { smooth, lerp } from './math.js';
import { volume, CLOUD, BEHIND } from './effects.js';

/* Everything cold: frost state, vapour round the tanks, ice that breaks off at liftoff, and the vapour collar near the speed of sound. */

/** Frost amount and tank fill of both stages at mission time t. Propellant use follows engine count; the rest is an estimate. */
export function frostState(t, T) {
  const load = smooth(-3000, -190, t), use = (a, b) => Math.min(1, Math.max(0, (t - a) / (b - a)));
  const b = lerp(lerp(lerp(lerp(load, 0.12, use(0, T.sep)), 0.07, use(T.boostOn, T.boostOff)), 0.05, use(T.landOn, T.land)), 0, smooth(T.land + 900, T.land + 5000, t));
  const s = lerp(load, 0.1, use(T.sep, T.seco));
  return {
    booster: [smooth(-3000, -2300, t) * (1 - 0.1 * smooth(0, 14, t) - 0.16 * smooth(40, 120, t)), b],
    ship: [smooth(-3200, -2500, t) * (1 - 0.08 * smooth(0, 14, t) - 0.1 * smooth(40, 120, t)) * (1 - smooth(T.seco - 120, T.seco + 700, t)), s],
  };
}

/** Cold vapour: a thin falling sheet on the tanks and three vents that drift with the wind. Drawn in booster coordinates. */
export function createVapour(noise, skyUniforms, coarse) {
  const u = { uSun: { value: new THREE.Vector3(0, 1, 0) }, uSunCol: skyUniforms.uSunCol, uLut: skyUniforms.uLut, uWind: { value: new THREE.Vector2(-0.906, -0.423) }, uAmt: { value: new THREE.Vector4() }, uTop: { value: 104 }, uFill: { value: 1 }, uCone: { value: 0 }, uRush: { value: 0 }, uHigh: { value: 0 } };
  const o = volume(noise, Object.assign(u, CLOUD), BEHIND + /* glsl */`uniform sampler2D uLut; uniform vec3 uSun, uSunCol; uniform vec2 uWind; uniform vec4 uAmt; uniform float uTop, uFill, uCone, uRush, uHigh;
    // x: vapour density, y: distance to the hull.
    const float NM = 1.05; // the noise never leaves -NM to NM, so a sum that cannot reach its limit stops early
    float gV; // height inside the plume, -1 at its underside
    float dens(vec3 p, bool fine){
      float r = length(p.xz), d = max(r - 4.5, 0.), w = dot(p.xz, uWind) / max(r, 1.), out0 = 0.;
      if (uAmt.x > .01 && d < 9.) {
        float fill = mix(5., 64., uFill), zone = smoothstep(4., 9., p.y) * smoothstep(fill + .5, fill - 2., p.y) * (1. - .8 * smoothstep(1.3, .4, abs(p.y - 44.6)));
        float lee = smoothstep(-.15, -.5, p.z / max(r, 1.)); zone = max(zone, uAmt.y * lee * smoothstep(77., 82., p.y) * smoothstep(103.5, 101., p.y));
        float th = .16 + .22 * fract(-p.y * .031) + 1.15 * smoothstep(-.1, 1., w);
        float thin = zone * uAmt.x * exp(-d / (th * 1.35)) * .95; if (thin > .0002) { vec3 q = vec3(p.x * .5, p.y * .46 + uTime * 1.0, p.z * .5); float e = n(q * .5 + 9.) + .8 * abs(n(q)) + .45 * abs(n(q * 2.3 + 3.)) - .42; if (fine) e += .28 * abs(n(q * 5.1));
        out0 = thin * smoothstep(.0, .55, e + .22 * w); }
      }
      if (uRush > .01 && d < 6.) { // in flight the cold air is stripped off the hull and runs down it as a ragged white sheath
        float down = clamp((64. - p.y) / 64., 0., 1.), th = .30 + .50 * down + 1.1 * max(0., n(vec3(p.x * .22, p.y * .09 + uTime * 3., p.z * .22))), zone = p.y < 71. ? smoothstep(mix(-16., -44., uHigh), mix(0., -14., uHigh), p.y) * smoothstep(70.5, 62., p.y + 5. * n(vec3(p.x, p.y * .2 + uTime * 6., p.z))) : .5 * uAmt.y * smoothstep(-.2, -.7, p.z / max(r, 1.)) * smoothstep(77., 82., p.y) * smoothstep(103.5, 99., p.y);
        float k = zone * uRush * exp(-d / th) * 3.2; if (k > .0002) { vec3 q = vec3(p.x * .55, p.y * .20 + uTime * 11., p.z * .55); float e = n(q) + .8 * abs(n(q * 2.1 + 3.)) + (fine ? .5 * abs(n(q * 4.7)) : .1); out0 += k * smoothstep(-.35, .75, e); }
      }
      if (uAmt.z > .01) for (int i = 0; i < 3; i++) {
        vec4 v = i == 0 ? vec4(-2.6, 60.0, -2.4, 1.25) : i == 1 ? vec4(-4.2, 4.2, -2.2, .7) : vec4(-1.8, 80.2, -4.6, .34 * uAmt.y);
        if (v.y > uTop) continue; vec3 q = p - v.xyz; float s = dot(q.xz, uWind); if (s < -2.5 || s > 40.) continue; float far = smoothstep(1., 20., s), rad = ((i == 0 ? 3.2 : 1.5) + 8.2 * (1. - exp(-max(s, 0.) * .13))) * v.w, sag = (i == 1 ? -.06 * s : 2.7 * s * s / (s + 5.)) * mix(.45, 1., v.w), c = q.x * uWind.y - q.z * uWind.x;
        vec2 gone = max(abs(vec2(c, q.y + sag)) - vec2(6., 7.) * NM * far, 0.); if (dot(gone, gone) > 4. * rad * rad) continue;
        q.y += n(vec3(s * .16 - uTime * .5, float(i) * 9., uTime * .09)) * 7. * far; // the wind bends each cloud on its own
        c += n(vec3(s * .14 - uTime * .45, float(i) * 9. + 4., uTime * .08)) * 6. * far;
        float e2 = length(vec2(c, q.y + sag)) / rad; if (e2 > 2.) continue; if (fine) gV = (q.y + sag) / rad;
        vec3 m = vec3(p.x - uWind.x * uTime * 3.2, p.y + uTime * .7, p.z - uWind.y * uTime * 3.2) * .15; float lo = .10 + .016 * max(s, 0.), b = 1.25 * n(m) - .42; if (1. - e2 + (b + 1.8 * NM) * .95 <= lo) continue; b += .95 * abs(n(m * 2.1 + 3.)); if (1. - e2 + (b + .85 * NM) * .95 <= lo) continue; b += .5 * abs(n(m * 4.6)); if (1. - e2 + (b + .35 * NM) * .95 <= lo) continue; if (fine) b += .28 * abs(n(m * 9.6)) + .07 * abs(n(m * 21.));
        float g = 1. - e2 + b * .95; out0 += .55 * smoothstep(lo, .62 + .05 * max(s, 0.), g) * smoothstep(-2.5, .5, s) * smoothstep(30., 8., s) * exp(-max(s, 0.) / 12.) * uAmt.z * (i == 2 ? .6 : 1.25);
      }
      if (uCone > .01) for (int i = 0; i < 2; i++) { // condensation collars behind the shoulders of the ship and the booster
        float y0 = i == 0 ? 113. : 66., h = y0 - p.y; if (h < 0. || h > 15.) continue; float puff = n(vec3(p.x * .45, p.y * .2 + uTime * 40., p.z * .45)) + .5 * n(vec3(p.x * 1.1, p.y * .5 + uTime * 90., p.z * 1.1)), rc = 4.5 + 3.4 * (1. - exp(-h * .28)), k = (r - rc) / (.55 + h * .16 + .5 * puff);
        out0 += uCone * exp(-k * k) * smoothstep(0., 2., h) * exp(-h / 4.5) * max(0., .8 + puff * .6) * (i == 0 ? .13 : .15);
      }
      return out0;
    }
    void main(){
      vec3 rd = normalize(vP - uEye); vec2 h = slab(uEye, rd); h.x = max(h.x, 0.);
      // The hull ends the ray.
      float A = max(dot(rd.xz, rd.xz), 1e-5), B = dot(uEye.xz, rd.xz), C = dot(uEye.xz, uEye.xz) - 20.3, D = B * B - A * C, tc = -B / A;
      if (D > 0. && C > 0.) { float t = (-B - sqrt(D)) / A, y = uEye.y + rd.y * t; if (t > 0. && y > .3 && y < uTop) h.y = min(h.y, t); }
      if (h.y <= h.x) discard; tc = clamp(tc, h.x, h.y);
      float R0 = max(4.5, length(uEye.xz + rd.xz * tc)) / sqrt(A), ka = atan((h.x - tc) / R0), kb = atan((h.y - tc) / R0), j = hash(gl_FragCoord.xy + uJit), T = 1., w = 0., td = 0.; vec3 L = vec3(0.);
      vec3 sky = textureLod(uLut, vec2(.5, .93), 0.).rgb, amb = mix(vec3(dot(sky, vec3(.33))), sky, .55); float mu = dot(rd, uSun), ph = .85 + .5 * pow(max(mu, 0.), 6.);
      for (int i = 0; i < STEPS; i++) {
        float k0 = mix(ka, kb, (float(i) + j) / float(STEPS)), t = tc + R0 * tan(k0), ck = cos(k0), ds = (kb - ka) / float(STEPS) * R0 / (ck * ck); vec3 p = uEye + rd * t;
        gV = 1.; float s = dens(p, true); if (s < THIN) continue;
        float s1 = dens(p + uSun * 1.6, false), s2 = FAR_SHADE == 1 ? dens(p + uSun * 5., false) : s1 * .9, sh = exp(-(s1 * 2.2 + s2 * 4.5) * .75), under = mix(.42, 1., smoothstep(-1.1, .5, gV));
        float a = dot(uSun.xz, uSun.xz), b = dot(p.xz, uSun.xz), miss = length(p.xz - uSun.xz * b / max(a, 1e-4)); if (b < 0.) sh *= mix(.12, 1., smoothstep(3.9, 4.8, miss));
        float o0 = 1. - exp(-s * ds * .95); float cut = 1.; if (uRush > .01 && p.y < 72.) { vec3 b = vec3(p.x, p.y + uTime * 26., p.z); b.xz += 1.5 * vec2(n(b * vec3(.3, .16, .3)), n(b.zxy * vec3(.3, .3, .16) + 7.)); float ridge = .9 * n(b * vec3(.7, .22, .7)) + .8 * n(b * vec3(1.5, .5, 1.5) + 4.) - .55 * abs(n(b * vec3(2.6, 1.1, 2.6))) + .1; cut = mix(1., mix(mix(.30, .80, uHigh), mix(1.08, 1.35, uHigh), smoothstep(-.6, .7, ridge)), min(uRush * 1.6, 1.)); } // streaks and folds in the fast sheath
        vec3 c = cut * vec3(.93, .945, .96) * (uSunCol * (.012 + .21 * sh * ph) + amb * 1.9 * under * (.55 + .45 * exp(-s1 * 2.)) + vec3(1., .36, .11) * uRush * 3.6 * exp(-max(p.y, 0.) / 15.)); // the exhaust lights the vapour next to the engines
        L += T * o0 * c; w += T * o0; td += T * o0 * t; T *= 1. - o0; if (T < THIN * 6.) break;
      }
      if (w < .004) discard; put(uEye + rd * max(0., td / w - 2.2)); gl_FragColor = vec4(L, w) * behind(td / w);
    }`);
  o.material.defines = { STEPS: coarse ? 28 : 48, THIN: coarse ? '.010' : '.003', FAR_SHADE: coarse ? 0 : 1 }; o.renderOrder = 18; let box = '';
  /** sheet: falling film. ship: 1 while the ship is stacked and loaded. vents: strength. cone: collar strength. sun: direction in booster axes. */
  o.set = ({ sheet = 0, ship = 0, vents = 0, cone = 0, fill = 1, top = 104, rush = 0, high = 0 }, time, sun) => {
    o.visible = sheet > 0.01 || vents > 0.01 || cone > 0.01 || rush > 0.01; if (!o.visible) return; u.uRush.value = rush; u.uHigh.value = high;
    u.uAmt.value.set(sheet, ship, vents, 0); u.uCone.value = cone; u.uFill.value = fill; u.uTop.value = top; o.material.uniforms.uTime.value = ((time % 600) + 600) % 600; u.uSun.value.copy(sun);
    const k = cone > 0.01 ? 'cone' : `${top}${high > 0.01}`; if (k !== box) { box = k; if (cone > 0.01) o.setBox([-22, 40, -22], [22, 114, 22]); else o.setBox([-48, high > 0.01 ? -46 : -14, -32], [12, Math.min(top + 2, 105), 12]); }
  };
  return o;
}

/** Plates of ice that the engine start shakes off. The path of each plate is a closed function of its age, so no plate stores a state. */
export function createIce(count, skyUniforms) {
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -0.7, 0, 0.2, -1, 0.1, 1, -0.2, 0, 0.55, 0.9, 0.12, -0.6, 0.75, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3, 0, 3, 4]);
  const P = new Float32Array(count * 4), V = new Float32Array(count * 4), K = new Float32Array(count * 4);
  g.setAttribute('aP', new THREE.InstancedBufferAttribute(P, 4)); g.setAttribute('aV', new THREE.InstancedBufferAttribute(V, 4)); g.setAttribute('aK', new THREE.InstancedBufferAttribute(K, 4)); g.instanceCount = count;
  const m = new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { uT: { value: 0 }, uFloor: { value: 0 }, uSun: skyUniforms.uSun, uSunCol: skyUniforms.uSunCol, uLut: skyUniforms.uLut },
    vertexShader: /* glsl */`attribute vec4 aP, aV, aK; uniform float uT, uFloor; varying vec3 vN; void main(){
      float a = uT - aP.w, k = 9.81 / aV.w, e = (1. - exp(-k * a)) / k; vec3 c = aP.xyz + vec3(aV.x, 0., aV.z) * e + vec3(-3.1, 0., -1.4) * (a - e) + vec3(0., (aV.y + aV.w) * e - aV.w * a, 0.);
      float s = aK.x * step(0., a) * step(uFloor, c.y); vec3 ax = normalize(aK.yzw - .5); float th = a * (3. + 6. * aK.y) + aK.z * 6.28, co = cos(th), si = sin(th);
      vec3 q = position * s; q = q * co + cross(ax, q) * si + ax * dot(ax, q) * (1. - co); vec3 n = vec3(0., 0., 1.); vN = n * co + cross(ax, n) * si + ax * ax.z * (1. - co); gl_Position = projectionMatrix * viewMatrix * vec4(c + q, 1.); }`,
    fragmentShader: /* glsl */`uniform vec3 uSun, uSunCol; uniform sampler2D uLut; varying vec3 vN; void main(){ vec3 sky = textureLod(uLut, vec2(.5, .93), 0.).rgb; float l = dot(normalize(vN), uSun); gl_FragColor = vec4(vec3(.86, .89, .92) * (uSunCol * (.05 + .26 * abs(l)) + sky * 2.4), 1.); }` });
  const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.visible = false; o.userData.far = true;
  /** where(t): position and velocity of the booster base on the scene map. */
  o.plan = (where) => { const rng = mulberry32(4243);
    for (let i = 0; i < count; i++) { const born = -1.7 + 11 * rng() ** 1.7, y = rng() < 0.72 ? 6 + 57 * rng() : 80 + 22 * rng(), lee = y > 70, a = lee ? Math.PI + (rng() - 0.5) * 2 : rng() * 6.2832, w = where(born), out = 0.4 + 1.6 * rng(), sx = Math.sin(a), cz = Math.cos(a), size = 0.02 + 0.09 * rng() ** 3;
      P.set([w.p[0] + sx * 4.65, w.p[1] + y, w.p[2] + cz * 4.65, born], i * 4); V.set([w.v[0] + sx * out, w.v[1], w.v[2] + cz * out, 9 + 15 * Math.sqrt(size)], i * 4); K.set([size, rng(), rng(), rng()], i * 4); }
    for (const k of ['aP', 'aV', 'aK']) g.attributes[k].needsUpdate = true; };
  o.set = (t, floor) => { o.visible = t > -1.8 && t < 34; m.uniforms.uT.value = t; m.uniforms.uFloor.value = floor; };
  return o;
}
