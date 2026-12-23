/* The curved Earth as the sky shader sees it below the horizon. Coastlines are Natural Earth; land colours and clouds are procedural. */
export const EARTH = /* glsl */`
const float ER = 6371e3; uniform mat3 uFrame; uniform vec3 uSunE; uniform vec2 uCam; uniform float uNear, uDrift; uniform sampler2D uLand, uGulf, uSite, uGFar, uGWide, uGRegion, uGEarth;
float hs(vec3 p){ p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
vec3 stars(vec3 d){ vec3 e = uFrame * d * 190., c = floor(e); float h = hs(c); vec3 o = vec3(hs(c + 7.), hs(c + 13.), hs(c + 29.)) * .6 + .2; float r = length(e - c - o); return vec3(.9, .95, 1.) * step(.988, h) * smoothstep(.13, .0, r) * (.05 + 1.6 * pow(fract(h * 977.), 9.)); }
float f3(vec3 p, int o){ float a = .5, s = 0.; for (int i = 0; i < max(2, o - CUT); i++) { s += a * n(p); p = p.yzx * 2.03 + 3.7; a *= .52; } return s; }
float landAt(vec3 g, vec2 q){ float lat = degrees(asin(clamp(g.z, -1., 1.))), lon = degrees(atan(g.y, g.x)); lon += q.x; lat += q.y;
  vec2 r = vec2((lon + 112.) / 32., (lat - 14.) / 18.); if (r.x > .004 && r.x < .996 && r.y > .004 && r.y < .996) return textureLod(uGulf, r, 0.).r; return textureLod(uLand, vec2(lon / 360. + .5, lat / 180. + .5), 0.).r; }
float cloudAt(vec3 g, int o){ float lat = g.z; vec3 w = g * 9. + uDrift; vec3 q = w + 1.4 * vec3(f3(w, 4), f3(w + 11., 4), f3(w + 23., 4)); float belt = .10 * exp(-pow((lat - .09) / .10, 2.)) + .10 * smoothstep(.5, .75, abs(lat)) - .09 * exp(-pow((abs(lat) - .40) / .12, 2.));
  float big = f3(q, 6) + belt, sml = f3(g * 260., o); return smoothstep(.02, .30, big + sml * .42 * smoothstep(-.35, .12, big)); }
vec3 earth(vec3 d, vec3 haze){
  float H = max(uAlt, 2.), b = (ER + H) * d.y, c = H * (2. * ER + H), D = max(b * b - c, 0.), t = c / (-b + sqrt(D)); vec3 l = vec3(d.x * t, 0., d.z * t); l.y = sqrt(max(0., ER * ER - dot(l.xz, l.xz))); vec3 nl = l / ER, g = uFrame * nl;
  float fp = t / max(.03, -d.y) * .0008, mu = dot(g, uSunE), view = max(.02, dot(nl, -d));   // metres per pixel, roughly
  float km = f3(g * 1800., 4), hm = f3(g * 14000., fp < 300. ? 5 : 2), co = f3(g * 420., 5); vec2 jit = vec2(co + km * .4, f3(g * 420. + 31., 5)) * .05;
  float land = smoothstep(.35, .65, landAt(g, jit)), lat = degrees(asin(g.z)), dry = smoothstep(-.12, .22, f3(g * 14. + 5., 5) + .20 * exp(-pow((abs(lat) - 24.) / 9., 2.)) - .10 * exp(-pow(lat / 11., 2.)));
  vec3 green = mix(vec3(.036, .060, .024), vec3(.082, .098, .044), .5 + km), sand = mix(vec3(.30, .225, .145), vec3(.40, .33, .235), .5 + co), ld = mix(green, sand, dry) * (1. + km * .5 + hm * .35);
  { float lon = degrees(atan(g.y, g.x)); vec3 gl = textureLod(uGEarth, vec2(lon / 360. + .5, .5 - lat / 180.), 0.).rgb; vec2 rq = vec2((lon + 97.15803) / 15.99, (25.99676 - lat) / 14.42); float kr = smoothstep(.5, .44, max(abs(rq.x), abs(rq.y)));
    if (kr > 0.) gl = mix(gl, textureLod(uGRegion, rq + .5, 0.).rgb, kr); ld = (gl * 1.25 + .012) * (1. + km * .35 + hm * .25); }
  ld = mix(ld, vec3(.62, .66, .70), smoothstep(60., 72., abs(lat) + co * 9.));
  vec2 P = uCam + l.xz; float r = length(P), here = uNear * smoothstep(60e3, 25e3, r);                                                                   // around the launch site: tidal flats and lagoons
  if (here > 0.) { float ex = P.x - (762. + .067 * P.y), sh = f3(vec3(P * .00042, 3.), 6) + .35 * f3(vec3(P * .004, 9.), 4); vec3 flat3 = mix(vec3(.24, .195, .14), vec3(.135, .13, .068), smoothstep(-.12, .16, f3(vec3(P * .0011, 8.), 6)));
    float wet = smoothstep(.05, .12, sh); if (r < 6200.) { vec4 m = texture(uSite, P / 9000. + .5); float k = smoothstep(4450., 4100., max(abs(P.x), abs(P.y))); flat3 = mix(flat3, mix(vec3(.24, .195, .14), vec3(.135, .13, .068), m.r), k); flat3 = mix(flat3, vec3(.4, .345, .26), m.b * k); flat3 = mix(flat3, vec3(.21, .2, .185), smoothstep(.4, .6, m.a) * k); wet = mix(wet, max(m.g, wet * (1. - m.r) * .4), k); }
    float q9 = max(abs(P.x), abs(P.y)); if (q9 < 39e3) { vec3 ph = textureLod(uGWide, P / 80000. + .5, 0.).rgb; if (q9 < 9900.) ph = mix(ph, textureLod(uGFar, P / 20000. + .5, clamp(log2(fp / 9.8), 0., 6.)).rgb, smoothstep(9900., 8800., q9));
      vec3 rl = ph / vec3(.57, .48, .35); float kq = smoothstep(39e3, 30e3, q9); flat3 = mix(flat3, vec3(.292, .252, .204) * pow(max(rl, vec3(.02)), vec3(1.4)), kq); wet = mix(wet, smoothstep(.92, 1.2, ph.b / max(ph.r, .01)) * .8, kq * smoothstep(4100., 5200., q9)); }
    float cst = smoothstep(fp + 25., -fp - 25., ex + f3(vec3(P * .003, 1.), 4) * 60.); land = mix(land, cst * (1. - wet * .92), here); ld = mix(ld, flat3 * (1. + hm * .25), here); float beach = cst * smoothstep(-90., -20., ex); ld = mix(ld, vec3(.44, .38, .285), beach * here); }
  float shelf = smoothstep(.0, .5, landAt(g, jit * 6.)); vec3 sea = mix(vec3(.006, .021, .044), vec3(.022, .062, .066), shelf);
  float m0 = max(mu, 0.), am = 1. / (m0 + .15 * pow(max(.5, 93.885 - degrees(acos(clamp(mu, -1., 1.)))), -1.253)); vec3 ex0 = vec3(5.8e-6, 13.5e-6, 33.1e-6) * 8000. + .0026, Ts = exp(-ex0 * min(am, 40.)) * smoothstep(-.02, .05, mu);
  vec3 sunI = vec3(20.) * Ts * m0, amb = vec3(.55, .85, 1.35) * smoothstep(-.16, .5, mu) * 1.1 + vec3(.020, .026, .036);   // moonlight and airglow keep the night side readable
  vec3 col = ld * (sunI / 3.1416 + amb); float wave = f3(g * 90000., fp < 60. ? 4 : 1) * .02 / (1. + fp * .02); vec3 hv = normalize(uSunE - uFrame * d), F = vec3(.02 + .98 * pow(1. - max(view, .16), 5.));
  float sl = max(dot(hv, normalize(g + wave)), 0.), glint = (pow(sl, 900.) * 9. + pow(sl, 90.) * .55) * (.6 + .5 * co); vec3 wat = sea * (sunI / 3.1416 + amb) * 1.5 + amb * F * .9 + vec3(20.) * Ts * glint * (.05 + F * 2.);
  col = mix(wat, col, land);
  float up = smoothstep(2500., 11000., uAlt); if (up > 0.) { float cl = cloudAt(g, fp < 900. ? 7 : 5), sh = cloudAt(normalize(g + uSunE * .0016), 4); cl *= mix(1., smoothstep(9e3, 160e3, r), uNear); col *= 1. - .55 * sh * up * (1. - cl) * step(.0, mu) * mix(1., smoothstep(9e3, 160e3, r), uNear); vec3 cc = vec3(.80) * (sunI / 3.1416 * (.72 + .5 * (cl - sh)) + amb * .8); col = mix(col, cc, cl * up * .94); }
  float lift = (1. - exp(-H / 8000.)), liftM = 1. - exp(-H / 1200.), path = 1. / (view + .02 + .1 * pow(1. - view, 8.)); vec3 T = exp(-(vec3(5.8e-6, 13.5e-6, 33.1e-6) * 8000. * lift + 1.9e-6 * 1.1 * 1200. * liftM) * path);
  float seam = smoothstep(.035, .004, view) * (1. - smoothstep(1500., 9000., H)); // soft sea horizon at low altitude
  return mix(col * T + haze, textureLod(uLut, skyUV(vec3(d.x, .010 - sin(uDip), d.z)), 0.).rgb * vec3(.90, .92, .94), seam * .9); }`;
