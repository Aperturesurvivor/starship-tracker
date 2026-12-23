import * as THREE from 'three';
import { mulberry32 } from '../geo.js';

/* Two thin vapour streams before launch: a white jet at the east mouth of the trench, and cold vapour that falls down the tower
   from the ship fuel arm. Positions are solved from two Flight 16 ground cameras. */
export function createVents(noise, sky, count, floorY) {
  const rng = mulberry32(33), P = Array.from({ length: count }, () => [rng(), rng(), rng(), rng(), rng()]), rows = P.map(() => new Float32Array(7)), order = P.map((_, i) => i), cam = new THREE.Vector3();
  const g = new THREE.InstancedBufferGeometry(), A = new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4), B = new THREE.InstancedBufferAttribute(new Float32Array(count * 2), 2); A.setUsage(THREE.DynamicDrawUsage); B.setUsage(THREE.DynamicDrawUsage);
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('aPos', A); g.setAttribute('aDat', B);
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uNoise: { value: noise }, uSun: sky.uSun, uSunCol: sky.uSunCol, uLut: sky.uLut },
    vertexShader: 'attribute vec4 aPos; attribute vec2 aDat; varying vec2 vQ, vD; varying vec3 vN, vR, vU; void main(){ vQ = position.xy; vD = aDat; vec4 c = viewMatrix * vec4(aPos.xyz, 1.); c.xy += position.xy * aPos.w; vR = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]); vU = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]); vN = cross(vR, vU); gl_Position = projectionMatrix * c; }',
    fragmentShader: /* glsl */`precision highp sampler3D; uniform sampler3D uNoise; uniform sampler2D uLut; uniform vec3 uSun, uSunCol; varying vec2 vQ, vD; varying vec3 vN, vR, vU; float n(vec3 p){ return texture(uNoise, p / 32.).r; }
      void main(){ float r2 = dot(vQ, vQ); if (r2 > 1.) discard; vec3 p = vec3(vQ * vec2(1.7, .9), vD.x * 31.); float f = n(p) + .6 * abs(n(p * 2.3)) + .35 * abs(n(p * 5.1)) + .2 * abs(n(p * 10.7)); float a = smoothstep(.05, .75, 1. - sqrt(r2) + (f - .35) * .7) * smoothstep(1., .5, r2) * vD.y; if (a < .004) discard;
        vec3 N = normalize(vR * vQ.x + vU * vQ.y + vN * sqrt(1. - r2)), sky = textureLod(uLut, vec2(.5, .93), 0.).rgb; gl_FragColor = vec4(vec3(.93, .935, .94) * (uSunCol * (.05 + .15 * smoothstep(-.6, 1., dot(N, uSun) + f * .4)) + mix(vec3(dot(sky, vec3(.33))), sky, .6) * 1.3), a); }` });
  // Water vent beside the pad: two spires that fall back as mist. One upright sheet that turns to the camera.
  const jet = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uNoise: { value: noise }, uSun: sky.uSun, uSunCol: sky.uSunCol, uLut: sky.uLut, uT: { value: 0 }, uK: { value: 0 }, uLee: { value: 1 } },
    vertexShader: 'varying vec2 vM; void main(){ vM = vec2(position.x * 56., position.y * 50.); gl_Position = projectionMatrix * modelViewMatrix * vec4(position.x * 56., position.y * 50., 0., 1.); }',
    fragmentShader: /* glsl */`precision highp sampler3D; uniform sampler3D uNoise; uniform sampler2D uLut; uniform vec3 uSun, uSunCol; uniform float uT, uK, uLee; varying vec2 vM; float n(vec3 p){ return texture(uNoise, p / 32.).r; }
      float spire(vec2 p, float top, float foot, float lean, float s){ float h = top * (1. + .05 * n(vec3(uT * .8, s, 2.)) + .10 * n(vec3(p.x * .9, uT * .7, s * 9.))) - p.y; if (h < 0.) return 0.; float c = foot + lean * p.y / top + .5 * n(vec3(p.y * .16 - uT * 1.4, s * 3., uT * .3)), w = min(.5 + .20 * h, 1.4 + .20 * p.y) + .5 * n(vec3(p.y * .5 - uT * 3., s * 5., 1.)) * smoothstep(0., 6., h);
        float e = (p.x - c) / max(w, .12); return smoothstep(1.25, -.25, abs(e) + .55 * n(vec3(p.x * .9, p.y * .22 + uT * 2.2, s * 7. + uT * .5)) + .30 * n(vec3(p.x * 2.1, p.y * .7 + uT * 4., s * 3.))) * smoothstep(0., 9., h); }
      void main(){ vec2 p = vec2(vM.x * uLee, vM.y); float a = max(spire(p, 38., 4., -4.4, 1.), spire(p, 33., 4.6, -.6, 2.)), m = p.x - 3.5 + p.y * .10;
        float fall = n(vec3(p.x * .22 + uT * .25, p.y * .10 + uT * .5, uT * .1)) + .5 * n(vec3(p.x * .6 + uT * .3, p.y * .12 + uT, 5.)), mist = smoothstep(3., -3., m) * smoothstep(-20., -5., m + 3. * fall) * smoothstep(33., 20., p.y - m * .25 + 4. * fall) * smoothstep(0., 9., p.y) * (.42 + .22 * fall);
        float al = clamp(max(a * .80, 0.) + max(mist, 0.) * (1. - a), 0., 1.) * uK; if (al < .004) discard; vec3 sky = textureLod(uLut, vec2(.5, .93), 0.).rgb; float lit = mix(.62, 1., smoothstep(-.5, .8, n(vec3(p.x * .5, p.y * .14 + uT * 1.6, 9.)) + a * .5));
        gl_FragColor = vec4(vec3(.90, .90, .895) * (uSunCol * .125 * lit + mix(vec3(dot(sky, vec3(.33))), sky, .5) * 1.15), al); }` }));
  jet.position.set(50, floorY + 0.5, 22); jet.frustumCulled = false; jet.renderOrder = 16; jet.userData.far = true;
  const o = new THREE.Mesh(g, m); o.add(jet); o.frustumCulled = false; o.visible = false; o.renderOrder = 17; o.userData.far = true;
  o.set = (t, k, camera) => { o.visible = k > 0.01; if (!o.visible) return; camera.getWorldPosition(cam);
    { const dx = cam.x - 50, dz = cam.z - 22; jet.rotation.y = Math.atan2(dx, dz); const q = jet.material.uniforms; q.uT.value = ((t % 600) + 600) % 600; q.uK.value = k * Math.min(1, Math.max(0, (t + 15) / 3)); q.uLee.value = Math.cos(jet.rotation.y) * -0.906 + Math.sin(jet.rotation.y) * 0.423 < 0 ? 1 : -1; } // the mist drifts with the wind
    P.forEach(([a, b, c, d, e], i) => { const R = rows[i], T = 11, u = (((t + a * T) % T) + T) % T / T;
      { R[0] = -5 + (b - 0.5) * 3 * (1 + 2 * u) - u * 5; R[2] = -39 + (c - 0.5) * 3 * (1 + 2 * u); R[1] = floorY + 74 - 64 * u ** 1.25; R[3] = 1.5 + 4 * u; }
      R[4] = d + e * 7; R[5] = k * Math.min(1, u * 9) * (1 - u) ** 0.8 * 0.26; R[6] = (R[0] - cam.x) ** 2 + (R[1] - cam.y) ** 2 + (R[2] - cam.z) ** 2; });
    order.sort((i, j) => rows[j][6] - rows[i][6]); order.forEach((i, j) => { const R = rows[i]; A.setXYZW(j, R[0], R[1], R[2], R[3]); B.setXY(j, R[4] % 1, R[5]); }); g.instanceCount = count; A.needsUpdate = B.needsUpdate = true; };
  return o;
}
