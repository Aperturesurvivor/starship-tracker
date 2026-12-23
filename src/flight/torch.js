import { volume, CLOUD, BEHIND } from './effects.js';

/** Ragged orange flame below the engines after the landing burn, from propellant that burns in the open air. Origin: the engine plane. */
export function createTorch(noise) {
  const u = { uAmt: { value: 0 } }, o = volume(noise, Object.assign(u, CLOUD), BEHIND + /* glsl */`uniform float uAmt;
    void main(){ vec3 rd = normalize(vP - uEye); vec2 h = slab(uEye, rd); h.x = max(h.x, 0.); if (h.y <= h.x) discard; float ds = (h.y - h.x) / 28., j = hash(gl_FragCoord.xy + uJit), w = 0., td = 0.; vec3 L = vec3(0.);
      for (int i = 0; i < 28; i++) { float t = h.x + (float(i) + j) * ds; vec3 p = uEye + rd * t; float y = -p.y; vec2 c = vec2(-1.5 + 1.1 * n(vec3(uTime * .9, y * .22 + uTime * 1.7, 3.)), .5 + .7 * n(vec3(5., y * .2 + uTime * 1.5, uTime * .8)));
        float wide = .15 + 1.75 * smoothstep(1.2, 5.5, y) * smoothstep(13., 6.5, y), e = n(vec3(p.x * .62, p.y * .42 + uTime * 3.4, p.z * .62)) + .6 * n(vec3(p.x * 1.5, p.y * 1.05 + uTime * 6., p.z * 1.5)) + .35 * n(vec3(p.x * 3.4, p.y * 2.4 + uTime * 9., p.z * 3.4));
        float d = smoothstep(.0, .42, 1. - length(p.xz - c) / wide + e * 1.05 - .28); if (d <= 0.) continue; vec3 q = mix(vec3(1., .13, .008), vec3(1., .31, .035), d * d) * d * ds * 5.5; L += q; w += q.r; td += q.r * t; }
      if (w < .01) discard; put(uEye + rd * (td / w)); gl_FragColor = vec4(L * uAmt, min(w * .12, .7) * uAmt) * behind(td / w); }`);
  o.renderOrder = 19; o.setBox([-6, -13.5, -3.6], [3.4, 0, 4.6]); o.visible = false;
  o.set = (k, time) => { o.visible = k > 0.01; u.uAmt.value = k; o.material.uniforms.uTime.value = time % 600; }; return o;
}
