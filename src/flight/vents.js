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
  const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.visible = false; o.renderOrder = 17; o.userData.far = true;
  o.set = (t, k, camera) => { o.visible = k > 0.01; if (!o.visible) return; camera.getWorldPosition(cam);
    P.forEach(([a, b, c, d, e], i) => { const R = rows[i], jet = i % 5 < 2, T = jet ? 5.5 : 11, u = (((t + a * T) % T) + T) % T / T;
      if (jet) { const s = (b - 0.5) * 2, up = (30 + 16 * e * e) * Math.sin(Math.min(1, u * 1.45) * 1.57) * (0.55 + 0.45 * c); R[0] = 50 + s * (0.8 + 2.4 * u) - u * u * 9; R[2] = 22 + (d - 0.5) * (1 + 4 * u) - u * 2; R[1] = floorY + 1 + up - Math.max(0, u - 0.6) * 30; R[3] = 0.7 + 2.7 * u; }
      else { R[0] = -5 + (b - 0.5) * 3 * (1 + 2 * u) - u * 5; R[2] = -39 + (c - 0.5) * 3 * (1 + 2 * u); R[1] = floorY + 74 - 64 * u ** 1.25; R[3] = 1.5 + 4 * u; }
      R[4] = d + e * 7; R[5] = k * Math.min(1, u * 9) * (1 - u) ** 0.8 * 0.42; R[6] = (R[0] - cam.x) ** 2 + (R[1] - cam.y) ** 2 + (R[2] - cam.z) ** 2; });
    order.sort((i, j) => rows[j][6] - rows[i][6]); order.forEach((i, j) => { const R = rows[i]; A.setXYZW(j, R[0], R[1], R[2], R[3]); B.setXY(j, R[4] % 1, R[5]); }); g.instanceCount = count; A.needsUpdate = B.needsUpdate = true; };
  return o;
}
