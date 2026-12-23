import * as THREE from 'three';
import { mulberry32, V } from './geo.js';
import { MAP } from './sky.js';
import { photoGround } from './ground.js';
import { PLOT, VISITOR } from './complex.js';
import DATA from './map-data.json';

/* Dry marsh grass round a low camera. A fixed set of tufts wraps round the viewer; the aerial photo decides where they grow. */
const SPAN = 1700;
function mask() { // bare places: filled plots, roads, water
  const N = 512, cv = document.createElement('canvas'); cv.width = cv.height = N; const c = cv.getContext('2d'), k = N / SPAN; c.setTransform(k, 0, 0, k, N / 2, N / 2); c.fillStyle = c.strokeStyle = '#f00';
  const path = (r) => { c.beginPath(); for (let i = 0; i < r.length; i += 2) i ? c.lineTo(r[i], r[i + 1]) : c.moveTo(r[i], r[i + 1]); };
  for (const p of [PLOT, VISITOR]) { path(p.flat()); c.closePath(); c.fill(); } c.lineWidth = 11; for (const rs of DATA.road) for (const r of rs) { path(r); c.stroke(); }
  for (const rs of DATA.water) { c.beginPath(); for (const r of rs) { for (let i = 0; i < r.length; i += 2) i ? c.lineTo(r[i], r[i + 1]) : c.moveTo(r[i], r[i + 1]); c.closePath(); } c.fill('evenodd'); }
  const t = new THREE.CanvasTexture(cv); t.flipY = false; return t;
}
function tuft(rng, blades, h, spread) {
  const p = [], s = []; for (let i = 0; i < blades; i++) { const a = rng() * 6.283, r = Math.sqrt(rng()) * spread, x = Math.cos(a) * r, z = Math.sin(a) * r, t = rng() * 6.283, w = h * 0.030, hh = h * (0.45 + 0.75 * rng()) * (1 - 0.35 * r / spread), l = 0.15 + 0.5 * rng(), dx = Math.cos(t) * w, dz = Math.sin(t) * w, k = rng(); p.push(x - dx, 0, z - dz, x + dx, 0, z + dz, x + Math.cos(a) * l * hh, hh, z + Math.sin(a) * l * hh); s.push(0, k, 0, k, 1, k); }
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('aTip', new THREE.Float32BufferAttribute(s, 2)); return g;
}
export function createGrass(sky, noise, floorY, coarse) {
  const rng = mulberry32(8081), group = new THREE.Group(), bare = mask(), shared = { ...photoGround, uBare: { value: bare }, uNoise: { value: noise }, uSun: sky.uSun, uSunCol: sky.uSunCol, uLut: sky.uLut, uCam: { value: new THREE.Vector3() } };
  for (const [count, size, blades, h, spread] of [[coarse ? 3500 : 11000, 130, coarse ? 12 : 20, 0.62, 0.42], [coarse ? 7000 : 26000, 760, coarse ? 14 : 24, 0.95, 1.5]]) {
    const g = tuft(rng, blades, h, spread), d = new Float32Array(count * 4); for (let i = 0; i < count; i++) d.set([rng() * size, rng() * size, 0.55 + 0.8 * rng(), rng()], i * 4); g.setAttribute('aAt', new THREE.InstancedBufferAttribute(d, 4)); g.instanceCount = count;
    const m = new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { ...shared, uSize: { value: size } },
      vertexShader: /* glsl */`precision highp sampler3D; attribute vec4 aAt; attribute vec2 aTip; uniform sampler2D uGNear, uBare; uniform sampler3D uNoise; uniform vec3 uCam; uniform float uSize; varying vec3 vW, vN; varying vec3 vK; varying float vDry;
        void main(){ vec2 c = aAt.xy + uSize * floor((uCam.xz - aAt.xy) / uSize + .5); vec3 air = textureLod(uGNear, c / 4096. + .5, 1.).rgb / vec3(.57, .48, .35); float al = dot(air, vec3(.3, .5, .2)), pat = texture(uNoise, vec3(c * .045, 3.) / 32.).r + .6 * texture(uNoise, vec3(c * .16, 9.) / 32.).r;
          float grow = smoothstep(.95, .55, al + pat * .32); vec2 b = c / ${SPAN}. + .5; if (max(abs(c.x), abs(c.y)) < ${SPAN / 2}.) grow *= 1. - step(.4, texture(uBare, b).r); if (max(abs(c.x), abs(c.y)) > 2030.) grow = 0.;
          float edge = smoothstep(.5, .42, max(abs(c.x - uCam.x), abs(c.y - uCam.z)) / uSize), s = aAt.z * edge * (grow < .25 ? 0. : .45 + .75 * grow), a = aAt.w * 6.283; vec3 q = position * s; q.xz = mat2(cos(a), sin(a), -sin(a), cos(a)) * q.xz; q.x -= aTip.x * s * .10;
          vW = vec3(c.x, ${floorY.toFixed(2)}, c.y) + q; vN = normalize(vec3(q.x, .7 * s + .01, q.z)); vK = vec3(aTip, aAt.w); vDry = pat; gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.); }`,
      fragmentShader: /* glsl */`uniform sampler2D uLut; uniform vec3 uSun, uSunCol, uCam; varying vec3 vW, vN, vK; varying float vDry; ${MAP}
        void main(){ vec3 base = mix(vec3(.112, .100, .042), vec3(.255, .188, .090), clamp(.55 + vDry * .7 + (vK.y - .5) * .9, 0., 1.)) * mix(.32, 1.12, vK.x) * (.75 + .5 * vK.z); vec3 v = normalize(uCam - vW), n = normalize(vN);
          float l = .30 + .55 * max(dot(n, uSun), 0.) + .35 * pow(max(dot(-v, uSun), 0.), 3.) * vK.x; vec3 sky = textureLod(uLut, vec2(.5, .93), 0.).rgb; vec3 c = base * (uSunCol * l * .3183 + mix(vec3(dot(sky, vec3(.33))), sky, .5) * 1.3);
          vec3 hz = textureLod(uLut, skyUV(normalize(vec3(-v.x, .012, -v.z))), 0.).rgb; float d = length(uCam - vW); gl_FragColor = vec4(mix(c, hz, 1. - exp(-pow(d / 6500., 1.15))), 1.); }` });
    m.uniforms.uDip = sky.uDip; const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.userData.far = true; group.add(o);
  }
  /** The tufts follow the camera and stop above 90 m, where the photo is enough. */
  group.track = (p) => { group.visible = p.y < floorY + 90; shared.uCam.value.copy(p); }; return group;
}
