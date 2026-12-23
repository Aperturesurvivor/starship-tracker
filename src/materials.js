import * as THREE from 'three';

const COMMON = /* glsl */`
precision highp sampler3D;
uniform sampler3D uNoise; uniform sampler2D uPhoto;
uniform vec2 uFrost; // amount of frost, fill level of the tanks (both 0 to 1)
varying vec3 vOP; varying vec3 vON; varying vec3 vTv; varying vec3 vBv;
float gN(vec3 p){ return texture(uNoise, p / 32.).r; }
float h11(float p){ p = fract(p * .1031); p *= p + 33.33; p *= p + p; return fract(p); }
vec3 h32(vec2 p){ vec3 q = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973)); q += dot(q, q.yxz + 33.33); return fract((q.xxy + q.yzz) * q.zyx); }
// Box-filtered line: coverage of a line of half-width w at distance d for pixel size fw.
float lineAA(float d, float w, float fw){ float e = max(fw, 1e-5); return clamp((w - d) / e + .5, 0., 1.) * min(1., 2. * w / e); }
float gRough, gMetal; vec2 gTilt;
`;

function patch(m, uniforms, { attr = '', vert = '', decl = '', body, key }) {
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vOP; varying vec3 vON; varying vec3 vTv; varying vec3 vBv; ${attr}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vOP = position; vON = normal; ${vert}
        vec3 T0 = abs(normal.y) > .98 ? vec3(1., 0., 0.) : normalize(cross(vec3(0., 1., 0.), normal));
        vec3 nn0 = normal; 
        #ifdef USE_INSTANCING
          mat3 iM3 = mat3(instanceMatrix); T0 = iM3 * T0; nn0 = iM3 * nn0; vOP = (instanceMatrix * vec4(position, 1.)).xyz;
        #endif
        vTv = normalMatrix * T0; vBv = normalMatrix * cross(nn0, T0);`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\n${COMMON}\n${decl}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n gRough = roughness; gMetal = metalness; gTilt = vec2(0.);\n${body}`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(gRough, .08, 1.);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = clamp(gMetal, 0., 1.);')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n normal = normalize(normal + vTv * gTilt.x * faceDirection + vBv * gTilt.y * faceDirection);');
  };
  m.customProgramCacheKey = () => key;
  return m;
}

/**
 * Bare stainless hull. Everything is a function of height and azimuth, so detail
 * stays sharp at any distance: ring welds, stringer rivets, oil-canning, stains, frost.
 */
export function steelHull(uniforms, kind) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.27, metalness: 1 });
  const ship = kind === 'ship';
  return patch(m, uniforms, {
    key: `steel-${kind}`, attr: 'attribute float aArc; varying float vArc;', vert: 'vArc = aArc;', decl: 'varying float vArc;',
    body: /* glsl */`
    float az = atan(vOP.x, vOP.z), z = vOP.y, R = length(vOP.xz), deg = degrees(az);
    float fw = length(fwidth(vOP)) * .7;
    float RH = 1.83, zz = z - ${ship ? '0.' : '2.42'};
    float ring = floor(zz / RH), fz = (fract(zz / RH) - .5) * RH, wd = RH * .5 - abs(fz);
    float rr = h11(ring * 7.3 + ${ship ? '3.' : '91.'});
    // Sheet steel: broad tone drift, rolled grain round the hull, tarnish.
    float broad = gN(vOP * .16) * .6 + gN(vOP * .47 + 9.) * .4;
    float grain = gN(vec3(az * 6., z * 22., ring)) * .6 + gN(vec3(az * 14., z * 61., ring)) * .4;
    float drip = gN(vec3(az * R * 2.6, z * .16, 4.)) + .55 * gN(vec3(az * R * 7.5, z * .4, 12.));
    vec3 col = vec3(.575, .565, .55) * (1. + (rr - .5) * .17 + broad * .16 + grain * .05 * smoothstep(.12, .02, fw));
    gRough = .215 + (h11(ring * 3.1 + 5.) - .5) * .13 + broad * .11 + grain * .05;
    // Oil-canning: thin sheet between welds and stringers never sits flat.
    vec3 q = vec3(az * R * .55, z * .62, ring * 3.7);
    vec2 e = vec2(.06, 0.);
    float c0 = gN(q), cx = gN(q + e.xyy), cy = gN(q + e.yxy);
    float damp = smoothstep(0., .5, wd);
    gTilt += vec2(c0 - cx, c0 - cy) / e.x * .021 * (.35 + damp);
    vec3 q2 = vec3(az * R * 2.1, z * 1.9, 8.);
    gTilt += vec2(gN(q2) - gN(q2 + e.xyy), gN(q2) - gN(q2 + e.yxy)) / e.x * .0075 * smoothstep(.25, .05, fw);
    // Weld shrink pulls each ring joint slightly in.
    gTilt.y += sign(fz) * exp(-wd * wd / .012) * .055 * smoothstep(.35, .05, fw);
    float weld = lineAA(wd, .011, fw), haz = exp(-wd / .035) * smoothstep(.2, .04, fw);
    // One vertical seam per ring.
    float sa = (h11(ring * 11.7) * 2. - 1.) * PI, sd = abs(atan(sin(az - sa), cos(az - sa))) * R;
    weld = max(weld, lineAA(sd, .009, fw)); haz = max(haz, exp(-sd / .03) * smoothstep(.2, .04, fw));
    col = mix(col, vec3(.30, .275, .245), weld * .62); gRough += weld * .16;
    col *= mix(vec3(1.), vec3(.80, .72, .62), haz * .45);
    // Stringer rivets (spot welds), in the sections that carry them.
    float dense = ${ship ? 'step(32.9, z) * step(z, 38.2) + step(20.1, z) * step(z, 23.7) + step(z, 5.4)' : 'step(57., z) + step(z, 15.) * step(4.95, z) + step(40., z) * step(z, 43.)'};
    dense = clamp(dense, 0., 1.);
    float sp = ${ship ? '.36' : '.40'}, pz = .115;
    float nS = floor(6.2831853 * 4.5 / sp), sx = (fract(az / 6.2831853 * nS) - .5) * sp, sy = (fract(z / pz) - .5) * pz;
    float ends = step(.10, wd);
    float riv = lineAA(length(vec2(sx, sy)), .011, fw) * dense * ends;
    col *= 1. - riv * .55;
    gTilt += vec2(sx, sy) * exp(-dot(vec2(sx, sy), vec2(sx, sy)) / .0006) * 5. * dense * ends * smoothstep(.05, .01, fw);
    col *= 1. - dense * ends * .055 * exp(-sx * sx / .003); gTilt.x += -sx * exp(-sx * sx / .004) * .35 * dense * ends * smoothstep(.3, .08, fw);
    // Handling marks and run-off stains.
    float stain = smoothstep(.25, .95, drip + broad * .5);
    col *= mix(vec3(1.), vec3(.72, .665, .59), stain * .42); gRough += stain * .10;
    float sm = smoothstep(.42, .62, gN(vec3(az * R * .9, z * .8, 31.)) + .3 * gN(vOP * 3.1));
    gRough += sm * .09; col *= 1. - sm * .05;
    ${ship ? `
    // Payload door outline and vent slots on the leeward side.
    float la = abs(abs(deg) - 180.) * .01745329 * R;               // metres from the leeward centreline
    vec2 dq = vec2(max(la - 4.0, 0.), z - 35.75);
    float door = abs(length(dq) - .425);
    float dl = lineAA(door, .014, fw); col *= 1. - dl * .85; gRough += dl * .3;
    float slot = step(la, 4.6) * step(32.45, z) * step(z, 33.15);
    float sl = (fract(la / .30) - .5) * .30; col *= 1. - slot * lineAA(abs(sl), .045, fw) * .9;
    ` : `
    // Black-painted aft skirt.
    float blk = 1. - smoothstep(4.93, 4.96, z + gN(vOP * 4.) * .012);
    col = mix(col, vec3(.022, .022, .024) * (1. + broad * .5), blk); gMetal = mix(gMetal, 0., blk); gRough = mix(gRough, .58, blk);
    `}
    float su = az / 6.2831853, ps = texture(uPhoto, vec2(su * 3., z / 31.)).b * 2., pf = texture(uPhoto, vec2(su * 6., z / 13.)).a * 2.; // photo wear, drawn out down the hull
    col *= mix(1., ps * pf, .30); gRough += (1. - ps) * .22 + (1. - pf) * .10;
    // Frost on loaded cryogenic tanks. It follows the liquid level and leaves a bare, ribbed ring at the common dome.
    if (uFrost.x > .002) {
      const vec4 TK = ${ship ? 'vec4(7.3, 20.9, 21.5, 30.7)' : 'vec4(5.7, 43.9, 45.35, 66.6)'};
      vec2 lim = z < (TK.y + TK.z) * .5 ? TK.xy : TK.zw; float s = az * R, lvl = mix(lim.x, lim.y, uFrost.y), drained = smoothstep(1., .9, uFrost.y);
      float run = gN(vec3(s * 1.5, z * .10, 3.)), fine = gN(vec3(s * 5.2, z * .28, 8.)), lump = gN(vOP * .33) * .6 + gN(vOP * 1.05 + 5.) * .3 + gN(vOP * 3.7) * .22;
      float edge = run * .55 + fine * .3;
      float hold = smoothstep(-.3, 2.4, z - lim.x + edge * .5 + (pf - 1.) * 1.6 + (ps - 1.) * 1.3 + lump * .9) * smoothstep(0., mix(2.2, 3.2, drained), lvl - z + (edge * .35 + (pf - 1.) * 1.3 + (ps - 1.) * 1.1 + lump * .6) * mix(1., 1.6, drained));
${ship ? '' : '      hold = max(hold, (.72 + .2 * lump) * smoothstep(4.2, 2.4, abs(z - 44.6)) * smoothstep(.8, 1., uFrost.x) * smoothstep(.55, .9, uFrost.y)); // cold air from above frosts the common dome too\n'}      if (hold > 0.) {
      float th = clamp(hold * 1.4 - .4 + (uFrost.x * 1.6 - 1.) + lump * 1.15 + run * .3 - .16 * smoothstep(.55, .05, wd) * (.5 + fine) - .55 * smoothstep(.18, .55, gN(vec3(s * 1.1, z * .06, 17.)) + .35 * gN(vec3(s * 3.1, z * .4, 27.))) - (h11(ring * 5.3 + 2.) - .4) * .10, 0., 1.); th *= hold; // melt streaks, and each ring holds a different amount
      th = clamp(th + ((pf - 1.) * .8 + (ps - 1.) * .5) * hold, 0., 1.); float fr = smoothstep(.0, .46, th);
      // Soft folds where the falling cold air lays the frost down, with a fine crust on top.
      vec3 q3 = vec3(s * .42, z * .34, 6.); vec2 e3 = vec2(.09, 0.);
      #define FOLD(q) (1. - abs(gN((q) + .55 * gN((q) * 1.9 + 7.))) + .22 * gN((q) * 5.1))
      float f0 = FOLD(q3); vec2 fg = vec2(f0 - FOLD(q3 + e3.xyy), f0 - FOLD(q3 + e3.yxy)) / e3.x;
      vec3 q4 = vec3(s * 6.3, z * 5.1, 2.); vec2 cg = vec2(gN(q4) - gN(q4 + e3.xyy), gN(q4) - gN(q4 + e3.yxy)) / e3.x * smoothstep(.12, .02, fw);
      vec3 ice = mix(vec3(.33, .37, .405), vec3(.50, .525, .55), smoothstep(.05, .95, th)) * (.94 + .10 * h11(ring * 2.7 + 9.)) * (1. + lump * .05 + (f0 - .75) * .07) * mix(1., pf * ps, .32);
      ice *= 1. - (weld * .5 + haz * .3) * (1.3 - th) - riv * .3 * (1.2 - th) - dense * ends * .10 * exp(-sx * sx / .003);
      gTilt = mix(gTilt, gTilt * .22 + fg * .030 + cg * .030, fr);
      col = mix(col, ice, fr * .97); gMetal *= 1. - fr; gRough = mix(gRough, .88, fr);
      // Meltwater below thin frost.
      float wet = hold * (1. - fr) * uFrost.x; col *= 1. - wet * .22; gRough *= 1. - wet * .3; }
    }
    diffuseColor.rgb = col;` });
}

const HEX = /* glsl */`
// Hexagonal tile field. Returns the edge distance; id = tile centre in metres.
float hexTile(vec2 p, float w, out vec2 g, out vec2 id){
  vec2 r = vec2(1., 1.7320508) * w, h = r * .5;
  vec2 a = mod(p, r) - h, b = mod(p - h, r) - h;
  g = dot(a, a) < dot(b, b) ? a : b; id = p - g;
  return w * .5 - max(abs(g.x), dot(abs(g), vec2(.5, .8660254)));
}
void shadeTile(inout vec3 outCol, float d, vec2 g, vec2 id, float fw, float w){
  vec3 rn = h32(floor(id / w * 4. + .5) + 17.);
  vec3 col = vec3(.0125, .0132, .0148) * (.80 + rn.x * .36);
  if (rn.y > .9975) col = vec3(.034, .034, .035);                 // replaced tile, not yet coated
  float rough = .24 + rn.z * .10, lod = smoothstep(.30, .06, fw);
  float n1 = gN(vOP * 1.1) * .6 + gN(vOP * 3.3) * .4, n2 = gN(vOP * 9.);
  col *= 1. + n1 * .16 + n2 * .16 * lod;
  float dust = smoothstep(.2, .9, gN(vec3(vOP.x * 1.7, vOP.y * .2, vOP.z * 1.7)) + n1 * .5);
  col += vec3(.022, .021, .020) * dust * .22; rough += dust * .14;
  gTilt += (rn.xy - .5) * .034 * lod;                              // tiles never sit perfectly flush
  gTilt += normalize(g + 1e-5) * smoothstep(.016, .002, d) * .42 * smoothstep(.035, .008, fw);
  float gap = lineAA(d, .0055, fw);
  col = mix(col, vec3(.10, .095, .088) * .35, gap * .9); rough = mix(rough, .95, gap);
  float chip = smoothstep(.74, .86, gN(vOP * 5.7) + .4 * gN(vOP * 17.)) * smoothstep(.05, .0, d) * lod;
  col = mix(col, vec3(.21, .20, .185), chip * .7);
  outCol = col; gRough = rough; gMetal = 0.;
}`;

/** Tile shell laid over the ship's hull; fragments outside the tiled zone are discarded. */
export function tileShell(uniforms) {
  const m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.4, metalness: 0, ior: 1.5 });
  return patch(m, uniforms, {
    key: 'tiles', attr: 'attribute float aArc; varying float vArc;', vert: 'vArc = aArc;',
    decl: `varying float vArc;\n${HEX}
    float inBox(vec2 p, vec2 c, vec2 h){ vec2 q = abs(p - c) - h; return max(q.x, q.y); }
    bool tiled(float deg, float z){
      float a = abs(deg);
      float edge = z < 39.5 ? mix(108., 105., smoothstep(0., 9., z)) : 128.;
      edge = max(edge, z < 16.4 ? mix(112., 105., smoothstep(12.5, 16.4, z)) : 0.);
      if (z > 48.9) edge = 181.;
      if (a < edge) return true;
      float x = (a - 142.) * .01745329 * 4.5;                      // leeward test patches
      if (inBox(vec2(x, z), vec2(0., 28.45), vec2(1.15, 1.2)) < 0.) return true;
      return inBox(vec2(x, z), vec2(.0, 13.25), vec2(1.8, 1.5)) < 0.;
    }`,
    body: /* glsl */`
    float az = atan(vOP.x, vOP.z), z = vOP.y, R = length(vOP.xz), fw = length(fwidth(vOP)) * .7;
    float w = .262, row = w * .8660254 * 8.;
    float barrel = step(vArc, 38.4), band = floor((vArc - 38.4) / row) * (1. - step(vArc, 38.4));
    // On the nose the tile count steps down band by band, as on the real vehicle.
    float zc = 38.4 + (band + .5) * row * .955;
    float hh = clamp(zc - 38.4, 0., 13.6), Rb = max(.45, sqrt(max(0., 592.4 - hh * hh)) - 19.84);
    float Rt = barrel > .5 ? 4.5 : Rb;
    float N = floor(6.2831853 * Rt / w); vec2 g, id;
    vec2 p = vec2(az / 6.2831853 * N * w, vArc - 38.4);
    float d = hexTile(p, w, g, id);
    float ida = id.x / w / N * 360., idz = z - g.y;
    if (!tiled(ida, idz)) discard;
    if (barrel < .5) { float bd = (vArc - 38.4) - band * row; d = min(d, min(bd, row - bd)); }
    shadeTile(diffuseColor.rgb, d, g, id + band * 31., fw, w);` });
}

/** Tiles on flat parts (flaps, fairings): projected on the dominant plane. */
export function tileFlat(uniforms) {
  const m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.4, metalness: 0, ior: 1.5 });
  return patch(m, uniforms, {
    key: 'tileflat', decl: HEX, body: /* glsl */`
    vec3 an = abs(vON); float fw = length(fwidth(vOP)) * .7; vec2 g, id;
    vec2 p = an.z > an.x && an.z > an.y ? vOP.xy : an.x > an.y ? vOP.zy : vOP.xz;
    float d = hexTile(p, .262, g, id);
    shadeTile(diffuseColor.rgb, d, g, id, fw, .262);` });
}

/** Everything else: per-vertex colour, roughness, metalness with a little grime. */
export function parts(uniforms, { side = THREE.FrontSide } = {}) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.4, metalness: 1, side });
  return patch(m, uniforms, {
    key: `parts-${side}`, attr: 'attribute vec3 aData; varying vec3 vData;', vert: 'vData = aData;', decl: 'varying vec3 vData;',
    body: /* glsl */`
    float n = gN(vOP * 1.3) * .5 + gN(vOP * 4.1) * .3 + gN(vOP * 13.) * .2;
    float drip = gN(vec3(vOP.x * 4., vOP.y * .5, vOP.z * 4.));
    gRough = vData.x + n * .16 + max(drip, 0.) * .08; gMetal = vData.y;
    diffuseColor.rgb *= 1. + n * .28;
    diffuseColor.rgb *= mix(vec3(1.), vec3(.62, .52, .42), smoothstep(.1, .8, drip + n * .5) * vData.z * (1. - abs(normalize(vON).y)));
    vec3 an = abs(vON); vec2 wuv = an.y > .75 ? vOP.xz : vec2(an.x > an.z ? vOP.z : vOP.x, vOP.y); // grime from photos of worn concrete
    float gri = pow(texture(uPhoto, wuv / 9.).a * 2., 1.2) * pow(texture(uPhoto, wuv.yx / 23. + .2).a * 2., 1.3); diffuseColor.rgb *= mix(1., gri, .8 * vData.z); gRough += (1. - min(gri, 1.)) * .15;
    gTilt += vec2(gN(vOP * 2.3 + 4.), gN(vOP * 2.3 + 14.)) * .03 + vec2(gN(vOP * .8 + 24.), gN(vOP * .8 + 34.)) * .035;` });
}
