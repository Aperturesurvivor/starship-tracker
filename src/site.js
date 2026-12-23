import * as THREE from 'three';
import { V, LITE } from './geo.js';
import { MAP } from './sky.js';
import { GROUND_Y } from './frame.js';
import { PLOT, VISITOR } from './complex.js';
import { photoGround } from './ground.js';
import DATA from './map-data.json';

export const FLATS_Y = GROUND_Y - 1.2;   // tidal flats lie below the filled pad
const NEAR = 1700, FAR = 9000;           // widths of the two map squares, metres
/** Shoreline of the Gulf, east of the mount, as a function of z (fit to the surveyed coastline). */
export const coastX = (z) => 762 + 0.067 * z;

/** Rasterises the surveyed outlines. Channels: scrub, water, sand, road. */
export class SiteMap {
  constructor(N = 2048) {
    this.N = N; this.layers = [NEAR, FAR].map(() => { const t = new THREE.DataTexture(new Uint8Array(N * N * 4), N, N, THREE.RGBAFormat); t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t; });
  }
  paint() {
    const N = this.N, cv = document.createElement('canvas'); cv.width = cv.height = N; const c = cv.getContext('2d', { willReadFrequently: true });
    const paint = (W, fn) => { c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = '#000'; c.fillRect(0, 0, N, N); const k = N / W; c.setTransform(k, 0, 0, k, N / 2, N / 2); c.fillStyle = c.strokeStyle = '#fff'; c.lineJoin = c.lineCap = 'round'; fn(k); return c.getImageData(0, 0, N, N).data; };
    const path = (rs) => { c.beginPath(); for (const r of rs) { for (let i = 0; i < r.length; i += 2) i ? c.lineTo(r[i], r[i + 1]) : c.moveTo(r[i], r[i + 1]); c.closePath(); } };
    const fill = (list) => { for (const rs of list) { path(rs); c.fill('evenodd'); } };
    const line = (list, w) => { c.lineWidth = w; for (const rs of list) for (const r of rs) { c.beginPath(); for (let i = 0; i < r.length; i += 2) i ? c.lineTo(r[i], r[i + 1]) : c.moveTo(r[i], r[i + 1]); c.stroke(); } };
    const plot = () => { c.fillStyle = '#000'; for (const p of [PLOT, VISITOR]) { path([p.flat()]); c.fill(); } c.fillStyle = '#fff'; };
    [NEAR, FAR].forEach((W, layer) => {
      const px = 1 / (N / W), R = paint(W, () => { fill(DATA.scrub); fill(DATA.marsh); plot(); }), Gc = paint(W, () => { fill(DATA.water); line(DATA.stream, 4); line(DATA.river, 45); plot(); }), B = paint(W, () => { fill(DATA.sand); line(DATA.track, 5); }), A = paint(W, () => { line(DATA.road, Math.max(8.5, px * 1.6)); });
      const t = this.layers[layer], d = t.image.data; for (let i = 0; i < d.length; i += 4) { d[i] = R[i]; d[i + 1] = Gc[i]; d[i + 2] = B[i]; d[i + 3] = A[i]; } t.needsUpdate = true;
    });
  }
  sample(x, z, ch) { const N = this.N, i = Math.floor((x / NEAR + 0.5) * N), j = Math.floor((z / NEAR + 0.5) * N); return i < 0 || j < 0 || i >= N || j >= N ? 0 : this.layers[0].image.data[(j * N + i) * 4 + ch] / 255; }
  scrub(x, z) { return this.sample(x, z, 0); }
  solid(x, z) { return this.sample(x, z, 3) > 0.2 || this.sample(x, z, 1) > 0.3; }
}

const NOISE = /* glsl */`precision highp sampler3D; uniform sampler3D uNoise; uniform sampler2D uPhoto;
  float lum(float a, float k){ return pow(max(a * 2., .02), k); } // photo detail as a multiplier
  float n3(vec3 p){ return texture(uNoise, p / 32.).r; }
  float fbm(vec2 p, int o, float fw){ float a = .5, s = 0.; mat2 m = mat2(1.6, 1.2, -1.2, 1.6); for (int i = 0; i < ${LITE ? 'min(o, 4)' : 'o'}; i++) { if (fw > .9) break; s += a * (1. - smoothstep(.55, .9, fw)) * n3(vec3(p, float(i) * 3.7 + 1.)); p = m * p; fw *= 2.; a *= .5; } return s; }
  float ln(float d, float w, float fw){ return clamp((w - d) / max(fw, 1e-4) + .5, 0., 1.) * min(1., 2. * w / max(fw, 1e-4)); }`;

/** Poured-concrete pad with the trench opening cut out. */
export function buildApron(uniforms, trench) {
  const tri = (p, hole) => { const s = new THREE.Shape(p.map(([x, z]) => new THREE.Vector2(x, -z))); if (hole) s.holes.push(new THREE.Path(hole.map(([x, z]) => new THREE.Vector2(x, -z)))); return new THREE.ShapeGeometry(s).rotateX(-Math.PI / 2); };
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92, metalness: 0 });
  m.onBeforeCompile = (s) => {
    s.uniforms.uNoise = uniforms.uNoise; s.uniforms.uPhoto = uniforms.uPhoto;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW = (modelMatrix * vec4(position, 1.)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n varying vec3 vW; float pud, rgh; ${NOISE}`).replace('#include <color_fragment>', `
      vec2 P = vW.xz; float fw = max(length(dFdx(P)), length(dFdy(P)));
      vec2 T = vec2(P.x * .8368 + P.y * .5476, -P.x * .5476 + P.y * .8368);              // trench axes
      float med = fbm(P * .11 + 40., 7, fw * .11), fin = fbm(P * 1.7, 6, fw * 1.7), gr = fbm(P * 14., 4, fw * 14.), big = fbm(P * .02 + 7., 5, fw * .02);
      vec2 sl = (fract(T / 7.5) - .5) * 7.5, sid = floor(T / 7.5); float jd = 3.75 - max(abs(sl.x), abs(sl.y)), js = fract(sin(dot(sid, vec2(12.98, 78.2))) * 43758.5);
      vec2 pid = floor(T / vec2(30., 22.5)); float pour = fract(sin(dot(pid, vec2(41.3, 17.7))) * 9471.3);
      vec3 c = vec3(.300, .286, .260) * (.84 + js * .10 + pour * .16) * (1. + med * .42 + fin * .14 + gr * .13 + big * .25);
      c *= 1. - ln(jd, .03, fw) * .75; c *= mix(vec3(1.), vec3(.66, .60, .52), smoothstep(.08, .5, fbm(vec2(T.x * .05, T.y * .42) + 21., 6, fw * .42)) * .55); // joints, and water marks along the fall of the slab
      float crack = abs(fbm(P * .31 + 9., 6, fw * .31)); c *= 1. - ln(crack * 2.2, .006, fw) * .45 * step(js, .35);
      // Exhaust stain fans out from both trench mouths and round the mount.
      float sc = smoothstep(46., 4., length(T * vec2(.62, 1.)) + med * 26.) * .55 + smoothstep(34., 0., abs(T.y) + med * 14.) * smoothstep(115., 40., abs(T.x)) * .35; c *= mix(vec3(1.), vec3(.50, .455, .41), clamp(sc, 0., 1.));
      float oil = smoothstep(.16, .42, fbm(P * .23 + 77., 6, fw * .23)); c *= 1. - oil * .46;
      float tyre = smoothstep(.12, .0, abs(fract(length(P - vec2(38., -4.)) / 2.1 + med * .25) - .5) - .06) * smoothstep(20., 9., abs(length(P - vec2(38., -4.)) - 13.)) * smoothstep(-.1, .3, fbm(P * .06 + 3., 4, fw)); c *= 1. - tyre * .22;
      vec4 ph1 = texture(uPhoto, T / 30.), ph2 = texture(uPhoto, vec2(T.y, -T.x) / 43. + .37), ph3 = texture(uPhoto, T.yx / 5.3); c *= lum(ph1.b, 1.7) * lum(ph2.a, 1.5) * mix(1., lum(ph3.a, 1.), .6);
      // Painted lay-down boxes.
      vec2 bx = abs(T - vec2(29., -17.)) - vec2(13., 7.5); float bd = abs(max(bx.x, bx.y)); c = mix(c, vec3(.62), ln(bd, .07, fw) * .7 * smoothstep(-.35, .1, fin + gr));
      float pn = fbm(P * .075 + 31., 7, fw * .075) + fin * .02; pud = smoothstep(.31, .33, pn) * smoothstep(12., 20., length(P)); float damp = smoothstep(.12, .33, pn);
      c *= 1. - damp * .30; c = mix(c, c * .5, pud); rgh = mix(mix(.92, .6, damp), .035, pud); float dirt = smoothstep(62., 84., P.y + med * 14.) * (1. - pud * .5); c = mix(c, vec3(.20, .155, .105) * (1. + med * .5 + fin * .4 + gr * .4) * lum(ph1.r, .9), dirt); rgh = mix(rgh, .95, dirt); diffuseColor.rgb = c; // graded earth south of the mount`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = rgh;')
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n material.specularF90 = mix(.06, 1., pud);'); // rough ground has no bright rim at flat angles
  };
  const g = new THREE.Group(); for (const [p, h] of [[PLOT, trench], [VISITOR, null]]) { const o = new THREE.Mesh(tri(p, h), m); o.position.y = GROUND_Y; o.receiveShadow = true; g.add(o); } return g;
}

/** Tidal flats, scrub, road, beach and Gulf, with a true planar reflection in the water. */
export class Ground {
  constructor(uniforms, skyUniforms, map) {
    this.rt = new THREE.WebGLRenderTarget(8, 8, { type: THREE.HalfFloatType, samples: LITE ? 0 : 2, resolveDepthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    this.radius = { value: 1e6 }; this.cam = new THREE.PerspectiveCamera(); this.tm = new THREE.Matrix4();
    const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, metalness: 0, fog: false }); // the ground mixes in the sky at its own distance
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, { uNoise: uniforms.uNoise, uPhoto: uniforms.uPhoto, uRefl: { value: this.rt.texture }, uTM: { value: this.tm }, uMap: { value: map.layers[0] }, uFar: { value: map.layers[1] }, uLut: skyUniforms.uLut, uDip: skyUniforms.uDip, uRad: this.radius, uAlt: skyUniforms.uAlt, uGNear: photoGround.uGNear, uGFar: photoGround.uGFar });
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW; varying vec4 vR; uniform mat4 uTM;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvec4 wp = modelMatrix * vec4(position, 1.); vW = wp.xyz; vR = uTM * wp;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        ${NOISE} uniform sampler2D uRefl, uLut; varying vec3 vW; varying vec4 vR; ${MAP}
        uniform float uRad, uAlt; float wet, gDist, foam, calm, sea0, sheen; vec2 rip; uniform sampler2D uMap, uFar, uGNear, uGFar; const float NEARW = ${NEAR}., FARW = ${FAR}.;`)
        .replace('#include <color_fragment>', `#include <color_fragment>
        vec2 P = vW.xz; float fa = length(dFdx(P)), fb = length(dFdy(P)), fw = min(max(fa, fb), sqrt(fa * fb) * 1.1) * .8; /* flat angles keep the detail across the view */ gDist = length(vW - cameraPosition);
        vec2 T = vec2(P.x * .8368 + P.y * .5476, -P.x * .5476 + P.y * .8368); if (abs(T.x) < 41.9 && abs(T.y) < 9.1) discard;   // flame trench
        if (length(P) > uRad * (.72 + .28 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))))) discard;
        float big = fbm(P * .012, 6, fw * .012), med = fbm(P * .11 + 40., 7, fw * .11), fin = fbm(P * 1.7, 6, fw * 1.7), gr = fbm(P * 14., 4, fw * 14.);
        vec2 wq = P + vec2(fbm(P * .06 + 5., 6, fw * .06), fbm(P * .06 + 55., 6, fw * .06)) * 13. + vec2(fin, gr) * 1.1;
        vec2 un = wq / NEARW + .5, uf = (P + (wq - P) * 2.) / FARW + .5; float inN = step(max(abs(P.x), abs(P.y)), NEARW * .5 - 14.);
        vec4 mp = mix(texture(uFar, uf), texture(uMap, un), inN); float road = mix(texture(uFar, P / FARW + .5).a, texture(uMap, P / NEARW + .5).a, inN);
        float ex = P.x - (762. + .067 * P.y) + fbm(vec2(P.y * .02, 3.), 5, 0.) * 26.;   // metres seaward of the shoreline
        float surf = smoothstep(150., 0., ex) * step(0., ex), sea = smoothstep(-1., 1., ex);
        vec2 P2 = vec2(P.x * .81 + P.y * .59, -P.x * .59 + P.y * .81); vec4 ph1 = texture(uPhoto, P / 20.), ph2 = texture(uPhoto, P2 / 71. + .31), ph3 = texture(uPhoto, P2.yx / vec2(420., 190.)); // three scales hide the repeat
        sheen = 0.; float south = smoothstep(380., 620., P.y); vec3 c = vec3(0.); float water = 1., damp = 1.; wet = 1.; if (sea < 1.) { // open water needs none of the land
        // Silt, algae mats, salt crust
        float strand = fbm(vec2(P.x * .021 + med * .5, P.y * .0052) + 3., 8, fw * .021), ridge = fbm(vec2(P.x * .010, P.y * .0030) + 71., 9, fw * .010); // everything here is drawn out along the coast
        vec3 mud = mix(vec3(.170, .138, .098), vec3(.355, .300, .228), smoothstep(-.3, .3, strand + med * .6)) * (1. + fin * .42 + gr * .42);
        mud = mix(mud, vec3(.088, .092, .055), smoothstep(.05, .30, fbm(vec2(P.x * .05, P.y * .018) + 15., 8, fw * .05)) * .7);
        mud = mix(mud, vec3(.50, .475, .43), smoothstep(.06, .26, fbm(P * .021 + 60., 7, fw * .021)) * .45);
        mud *= lum(ph1.r, .9) * lum(ph2.r, 1.2) * lum(ph3.r, .9); float leaf = (ph1.g - .5) * 1.1 + (ph2.g - .5) * 1.2;
        float veg = smoothstep(.42, .58, mp.r + med * .5 + fin * .25 + gr * .12 + leaf * .35); veg = max(veg, smoothstep(.02, .07, ridge + med * .22 + fin * .07 + gr * .03 - .03) * (1. - smoothstep(.3, .6, mp.g)) * (1. - smoothstep(.2, .6, mp.b))); vec3 sc = vec3(0.); if (veg > 0.) { float tuft = fbm(P * .55 + 11., 7, fw * .55), dry = smoothstep(-.2, .3, fbm(P * .03 + 90., 6, fw * .03));
        float clump = fbm(P * 3.1 + 5., 5, fw * 3.1); sc = mix(vec3(.046, .047, .022), vec3(.158, .130, .074), clamp(dry * .55 + tuft * .8 + clump * .5, 0., 1.)) * max(.25, 1. + fin * .9 + gr * .8 + clump * .6); sc = mix(sc, mud * .8, smoothstep(.0, .42, tuft + clump * .3) * .30); sc *= 1. + .5 * fbm(P * .19 + 33., 6, fw * .19) + .35 * med; sc *= lum(ph1.g, 1.1) * lum(ph2.g, 1.3) * lum(ph3.g, .9); } // stands of taller, darker brush
        vec3 snd = vec3(.47, .405, .305) * (1. + fin * .10 + gr * .14 + med * .16);
        float bch = max(smoothstep(.45, .6, mp.b), smoothstep(-62., -40., ex + med * 20.) * (1. - sea)); c = mix(mud, sc, veg); c = mix(c, snd, bch);
        // The aerial photo sets the colour. The generated layers above only add detail finer than one photo pixel.
        float kn = smoothstep(2040., 1900., max(abs(P.x), abs(P.y))); vec3 air = mix(texture(uGFar, P / 20000. + .5).rgb, texture(uGNear, P / 4096. + .5).rgb, kn), rel = air / vec3(.57, .48, .35);
        float al = dot(rel, vec3(.3, .5, .2)), grown = smoothstep(.72, .40, al) * (1. - smoothstep(.3, .6, mp.g)), fine = smoothstep(2.5, .3, fw);
        float lvl0 = 0.; vec3 pc = mix(vec3(.240, .184, .122), vec3(.330, .285, .235), smoothstep(80., 900., gDist)) * pow(max(rel, vec3(.02)), vec3(1.45)); pc = mix(vec3(dot(pc, vec3(.3, .6, .1))), pc, .92);
        float dm = clamp(dot(mud, vec3(.33)) / .20, .45, 1.8), dv = veg > .3 ? clamp(dot(sc, vec3(.33)) / .075, .3, 2.2) : 1. + med * .4 + fin * .5; pc *= mix(1., mix(dm, dv, grown), .35 + .5 * fine); pc = mix(pc, pc * vec3(.86, 1.0, .72), grown * .7);
        // The tidal flats on the flight day: even grey-brown mud, and dark marsh islands with sharp outlines from the survey.
        float isl = smoothstep(.44, .56, mp.r + med * .10 + fin * .06), flats = (1. - smoothstep(.3, .6, mp.b)) * smoothstep(.0, 1., gDist / 500.);
        lvl0 = .30 * mix(.45, 1., smoothstep(20., 80., cameraPosition.y)) * smoothstep(900., 2000., P.y + med * 60. + big * 500.) * smoothstep(700., 200., P.x) * (1. - isl);
        float rim = smoothstep(.30, .42, mp.r + med * .10 + fin * .06) * (1. - isl); sheen = flats * (1. - isl) * smoothstep(-.16, .30, big * 1.1 + med * .35 + strand * .3 - rim * .25) * smoothstep(30., 160., cameraPosition.y);
        vec3 mudE = vec3(.205, .200, .186) * pow(max(rel, vec3(.05)), vec3(.55)) * (1. + med * .10 + big * .12), islE = vec3(.082, .094, .062) * (1. + med * .30 + fin * .35 + big * .3) * pow(max(al, .1), .4);
        mudE *= 1. - .42 * rim; pc = mix(pc, mix(mudE, islE, isl), flats * .9); grown = mix(grown, isl, flats * .85);
        c = mix(pc, snd, bch * .55); veg = max(grown, veg * .3);
        float rd = smoothstep(.45, .55, road); vec3 asp = vec3(.215, .205, .19) * (1. + med * .3 + fin * .14 + gr * .16); c = mix(c, asp, rd);
        c = mix(c, snd * .55, smoothstep(-14., 0., ex) * (1. - sea) * .8);
        float lvl = strand * .62 + big * .35 + med * .26 + fin * .05 + gr * .012;
        float dryLand = max(max(veg, bch), rd), apron = 0.; vec2 pq = P - vec2(40., 30.);
        lvl += lvl0 + mix(-.22, .16 * smoothstep(.7, 1., al), south); water = max(smoothstep(.45, .55, mp.g), smoothstep(-.03, .02, lvl - .15) * (1. - dryLand)); water = max(water, sea);
        damp = max(smoothstep(-.20, .02, lvl - .08) * (1. - dryLand), smoothstep(-18., 0., ex));
        c = mix(c, vec3(.47, .45, .41), smoothstep(-.10, -.03, lvl - .08) * smoothstep(.02, -.03, lvl - .08) * (1. - dryLand) * .45); damp *= mix(.35, 1., south); c *= 1. - damp * .46; { float low = smoothstep(.055, .012, (cameraPosition.y - vW.y) / gDist) * smoothstep(60., 260., gDist) * (1. - rd * smoothstep(900., 400., gDist)) * smoothstep(40., 12., cameraPosition.y - vW.y); vec3 belt = vec3(.150, .100, .042) * (1. + med * .5 + big * .5 + fin * .3); c = mix(c, belt, low * .9); water *= 1. - low * .75; damp *= 1. - low; } // at a flat angle the dry grass hides the mud
        wet = water * mix(smoothstep(.0, .09, lvl - .11) * .55 + .45, 1., max(sea, smoothstep(.5, .7, mp.g))); }
        vec3 deep = mix(vec3(.060, .072, .045), vec3(.040, .085, .080), sea) * (1. + big * .5); deep = mix(deep, vec3(.16, .17, .125), surf * .75); c = mix(c, mix(c * mix(.42, .80, south), deep, max(sea, smoothstep(.6, .9, mp.g) * .6)), wet);
        // Breaking waves in ragged lines along the beach
        float br = 0.; if (ex > -8. - fw && ex < 152. + fw) { float wv = ex + fbm(vec2(P.y * .012, 8.), 5, 0.) * 44.; br = 1.5 * pow(max(0., sin(wv * .115)), 4.5) * smoothstep(.0, .35, fbm(vec2(P.y * .02, floor(wv * .0183) * 7.), 5, 0.) + .32) * smoothstep(-.35, .15, fin + med) * surf * smoothstep(2., 12., ex); br = max(br, ln(abs(ex - 1.5 - med * 4.), 1.2, fw) * .6); }
        foam = br; c = mix(c, vec3(.62, .64, .63), br);
        diffuseColor.rgb = c;
        float keep2 = 1. - smoothstep(.06, .45, fw), keep1 = 1. - smoothstep(.2, 1.4, fw); calm = 1. - keep1; sea0 = sea; // waves smaller than a pixel become blur
        rip = vec2(0.); if (wet > 0.) rip = vec2(n3(vec3(P * 2.2, 1.)), n3(vec3(P * 2.2, 9.))) * .6 * keep2 + vec2(n3(vec3(P * .7, 21.)), n3(vec3(P * .7, 29.))) * keep1 + vec2(n3(vec3(P * .13, 41.)), n3(vec3(P * .13, 49.))) * .5 * (1. - smoothstep(1., 7., fw));
        rip *= mix(mix(.0035, .008, water), .075, sea) * mix(1., .55, smoothstep(300., 3000., gDist)); wet *= 1. - foam;`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(.95, .5, damp);')
        .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n material.specularF90 = .05 + .25 * damp * wet;')
        .replace('#include <opaque_fragment>', `
          vec3 vd = normalize(cameraPosition - vW); vec3 wn = normalize(vec3(rip.x, 1., rip.y));
          float F = .02 + .98 * pow(1. - max(dot(vd, wn), 0.), 5.); F = mix(F, min(F, .02 + .98 * pow(max(.93 - vd.y, 0.), 6.)), 1. - sea0);
          vec2 ruv = vR.xy / vR.w + vec2(rip.x, rip.y * 2.2) * smoothstep(0., 60., gDist) ;
          vec3 rf = min(textureLod(uRefl, ruv, .4 + calm * mix(.8, 3.2, sea0)).rgb, vec3(60.)); vec3 rb = min(textureLod(uRefl, ruv + rip * 3., 4.).rgb, vec3(20.));
          float rough = calm * sea0; vec3 open = textureLod(uLut, skyUV(normalize(vec3(-vd.x, vd.y + .20, -vd.z))), 0.).rgb;
          float chop = 0.; if (rough > .01) chop = fbm(vec2(vW.x * .05, vW.z * .016), 6, 0.) + .8 * fbm(vec2(vW.x * .006, vW.z * .0017) + 9., 5, 0.);
          rf = mix(rf, open * (.95 + chop * .55), rough); F = mix(F, .05 + .40 * pow(1. - vd.y, 7.), rough); rf *= mix(vec3(1.), vec3(.80, .86, .86), sea0); rf = mix(vec3(dot(rf, vec3(.3, .6, .1))), rf, mix(.62, .9, sea0));
          float hot = dot(rf, vec3(.2126, .7152, .0722)), top = .75 * dot(textureLod(uLut, skyUV(vec3(-vd.x, .5, -vd.z)), 0.).rgb, vec3(.2126, .7152, .0722)) + .02; rf *= min(1., (top + (hot - top) * .45) / max(hot, 1e-4)); // broken water spreads the glare
          outgoingLight = mix(outgoingLight, rf, F * wet); { vec3 sk = textureLod(uLut, skyUV(normalize(vec3(-vd.x, max(vd.y, .05), -vd.z))), 0.).rgb; outgoingLight = mix(outgoingLight, mix(vec3(dot(sk, vec3(.3, .6, .1))) * vec3(1.03, 1., .96), sk, .06) * 1.7, sheen * (.08 + 1.05 * pow(1. - vd.y, 2.2)) * (1. - foam)); } // a thin film of water on the mud shows the sky
          outgoingLight = mix(outgoingLight, rb, F * .06 * max(damp, .05) * (1. - wet));
          vec3 hd = -vd; vec3 hz = textureLod(uLut, skyUV(normalize(vec3(hd.x, .012, hd.z))), 0.).rgb;
          if (uDip > 0.) { // in flight: the same air as the curved Earth beyond this disc
            float view = max(.02, vd.y), path = 1. / (view + .02 + .1 * pow(1. - view, 8.)), lift = 1. - exp(-uAlt / 8000.), liftM = 1. - exp(-uAlt / 1200.);
            outgoingLight = outgoingLight * exp(-(vec3(5.8e-6, 13.5e-6, 33.1e-6) * 8000. * lift + 1.9e-6 * 1.1 * 1200. * liftM) * path) + textureLod(uLut, skyUV(hd), 0.).rgb;
            outgoingLight = mix(outgoingLight, textureLod(uLut, skyUV(vec3(hd.x, .010 - sin(uDip), hd.z)), 0.).rgb * vec3(.90, .92, .94), smoothstep(5000., 24000., gDist) * (1. - smoothstep(1500., 9000., uAlt)) * .9);
          } else outgoingLight = mix(outgoingLight, hz, 1. - exp(-pow(gDist / 6500., 1.15)));
          #include <opaque_fragment>`);
    };
    this.mesh = new THREE.Mesh(new THREE.CircleGeometry(26000, 128).rotateX(-Math.PI / 2), m); this.mesh.position.y = FLATS_Y; this.mesh.receiveShadow = true;
  }
  setSize(w, h) { this.rt.setSize(Math.round(w * (LITE ? 0.4 : 0.75)), Math.round(h * (LITE ? 0.4 : 0.75))); }
  render(renderer, scene, camera) {
    const y = FLATS_Y, c = this.cam; if (camera.position.y <= y) return;
    const p = camera.getWorldPosition(V()), d = camera.getWorldDirection(V()), u = V(0, 1, 0).applyQuaternion(camera.quaternion);
    c.position.set(p.x, 2 * y - p.y, p.z); c.up.set(u.x, -u.y, u.z).negate().negate();
    c.lookAt(p.x + d.x, 2 * y - (p.y + d.y), p.z + d.z); c.updateMatrixWorld(); c.projectionMatrix.copy(camera.projectionMatrix); c.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
    this.tm.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse);
    const hidden = []; scene.traverse((o) => { if (o.visible && (o.userData.engine || o.userData.far)) { o.visible = false; hidden.push(o); } }); // hidden by the mount in the mirror
    this.mesh.visible = false; const t = renderer.getRenderTarget(); renderer.setRenderTarget(this.rt); renderer.clear(); renderer.render(scene, c); renderer.setRenderTarget(t); this.mesh.visible = true; for (const o of hidden) o.visible = true;
  }
}
