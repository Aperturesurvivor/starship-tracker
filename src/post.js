import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { Pass, FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { N8AOPass } from 'n8ao';
import { level, canDraw } from './device.js';

const VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';

/** While the camera is still, averages sub-pixel-shifted frames into one supersampled image. */
class AccumulatePass extends Pass {
  constructor(type) {
    super(); this.n = 0; const o = { type, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter };
    this.a = new THREE.WebGLRenderTarget(4, 4, o); this.b = this.a.clone();
    this.mat = new THREE.ShaderMaterial({ uniforms: { tNew: { value: null }, tOld: { value: null }, k: { value: 1 } }, vertexShader: VS, depthTest: false,
      fragmentShader: 'uniform sampler2D tNew, tOld; uniform float k; varying vec2 vUv; void main(){ vec4 a = min(texture2D(tNew, vUv), vec4(60.)); gl_FragColor = k >= 1. ? a : mix(texture2D(tOld, vUv), a, k); }' });
    this.copy = new THREE.ShaderMaterial({ uniforms: { t: { value: null } }, vertexShader: VS, depthTest: false, fragmentShader: 'uniform sampler2D t; varying vec2 vUv; void main(){ gl_FragColor = texture2D(t, vUv); }' });
    this.q = new FullScreenQuad(this.mat);
  }
  /** A moving view keeps nothing for the next frame, so the pass is left out. */
  get live() { return !this.enabled; } set live(v) { this.enabled = !v; if (v) this.n = 0; }
  setSize(w, h) { this.a.setSize(w, h); this.b.setSize(w, h); this.n = 0; }
  render(r, write, read) {
    this.mat.uniforms.tNew.value = read.texture; this.mat.uniforms.tOld.value = this.a.texture; this.mat.uniforms.k.value = 1 / (this.n + 1); this.n++;
    this.q.material = this.mat; r.setRenderTarget(this.b); this.q.render(r); [this.a, this.b] = [this.b, this.a];
    this.copy.uniforms.t.value = this.a.texture; this.q.material = this.copy; r.setRenderTarget(this.renderToScreen ? null : write); this.q.render(r);
  }
}

export function createPost(renderer, scene, camera, coarse = false) {
  const gl = renderer.getContext(), full = canDraw(gl, gl.RGBA32F, gl.RGBA, gl.FLOAT) && canDraw(gl, gl.R32F, gl.RED, gl.FLOAT); renderer.resetState();
  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType }));
  const useAO = full && level === 0, ao = useAO ? new N8AOPass(scene, camera, 4, 4) : new RenderPass(scene, camera);
  if (useAO) {
  Object.assign(ao.configuration, { aoRadius: 2.2, distanceFalloff: 0.6, intensity: 3.2, gammaCorrection: false, aoSamples: 16, denoiseSamples: 8, denoiseRadius: 8 });
  if (coarse) Object.assign(ao.configuration, { halfRes: true, aoSamples: 8, denoiseSamples: 4 });
  ao.beautyRenderTarget.samples = coarse ? 2 : 4; ao.beautyRenderTarget.dispose();
  } else { composer.renderTarget2.samples = level < 2 ? 4 : 2; composer.renderTarget2.resolveDepthBuffer = false; // only the buffer that the scene draws into needs edge samples
    const run = composer.render.bind(composer); composer.render = (d) => { composer.readBuffer = composer.renderTarget2; composer.writeBuffer = composer.renderTarget1; run(d); }; }
  const accum = new AccumulatePass(full && !coarse ? THREE.FloatType : THREE.HalfFloatType), bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.022, 0.55, 1.2);
  // The last pass adds the glow, applies the tone curve and sharpens in one step, which saves two full-size images per frame.
  const glow = level < 2, blend = bloom._fsQuad.render; bloom._fsQuad.render = function (r) { if (this.material !== bloom.blendMaterial) blend.call(this, r); };
  bloom.materialHighPassFilter.fragmentShader = bloom.materialHighPassFilter.fragmentShader.replace('texture2D( tDiffuse, vUv )', 'min( texture2D( tDiffuse, vUv ), vec4( 60. ) )');
  const grade = new ShaderPass({ uniforms: { tDiffuse: { value: null }, tGlow: { value: null }, uAspect: { value: 1 }, uSharp: { value: coarse ? 0.75 : 0.4 }, uLook: { value: new THREE.Vector4(0.52, 1.04, 0.06, 0.20) } }, vertexShader: VS,
    defines: { GLOW: glow ? 1 : 0 },
    fragmentShader: /* glsl */`uniform sampler2D tDiffuse, tGlow; uniform float uAspect, uSharp; uniform vec4 uLook; varying vec2 vUv;
      float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      // Video camera response: a short toe, a straight middle and a soft shoulder. Bright colours lose some saturation, as on a sensor.
      vec3 film(vec3 c){ c *= toneMappingExposure * uLook.x; c = mix(c, vec3(dot(c, vec3(.2126, .7152, .0722))), uLook.z); return clamp(c * (2.51 * c + .03) / (c * (2.43 * c + .59) + .14), 0., 1.); }
      // Broadcast contrast: black falls to zero early and white clips, as in the launch coverage.
      vec3 punch(vec3 c){ c = clamp(c * 1.09 - .028, 0., 1.); c = mix(c, c * c * (3. - 2. * c), .34); float l = dot(c, vec3(.2126, .7152, .0722)), b = clamp((c.b - max(c.r, c.g * .92)) * 2.6, 0., 1.); c = mix(c, vec3(l), .30 * b); c.g += .030 * b; return c; } // a broadcast camera shows a less violet, quieter blue
      vec3 tone(vec2 p){ vec3 c = min(texture2D(tDiffuse, p).rgb, vec3(60.));
        #if GLOW
          c += texture2D(tGlow, p).rgb;
        #endif
        return punch(sRGBTransferOETF(vec4(film(c), 1.)).rgb); }
      void main(){ vec3 c = tone(vUv); vec2 q = vUv - .5, px = 1. / vec2(textureSize(tDiffuse, 0));
        vec3 n = tone(vUv + vec2(0., px.y)), s = tone(vUv - vec2(0., px.y)), e = tone(vUv + vec2(px.x, 0.)), w = tone(vUv - vec2(px.x, 0.));
        vec3 lo = min(c, min(min(n, s), min(e, w))), hi = max(c, max(max(n, s), max(e, w))); c = clamp(c + (c - (n + s + e + w) * .25) * uSharp, lo - .035, hi + .035); // sharpens, with the thin edge line that a video camera adds
        float l = dot(c, vec3(.2126, .7152, .0722)); c = max(mix(vec3(l), c, uLook.y), 0.);
        c *= 1. - dot(q * vec2(uAspect, 1.), q * vec2(uAspect, 1.)) * uLook.w;
        c += (h(gl_FragCoord.xy) - .5) * .024 * (1. - l * .6); gl_FragColor = vec4(c, 1.); }` });
  if (glow) grade.uniforms.tGlow.value = bloom.renderTargetsHorizontal[0].texture;
  for (const p of level < 2 ? [ao, accum, bloom, grade] : [ao, grade]) composer.addPass(p);
  /** The materials of the full-screen steps, so that their shaders can be prepared before the first frame. */
  const steps = () => [...Object.values(ao).map((q) => q?.material), accum.mat, accum.copy, ...(glow ? [bloom.materialHighPassFilter, ...bloom.separableBlurMaterials, bloom.compositeMaterial] : [])].filter((m) => m?.isMaterial);
  return { steps, composer, accum: level < 2 ? accum : { live: false, get n() { return 1e6; }, set n(v) {} }, bloom, grade, ao, target: useAO ? ao.beautyRenderTarget : composer.renderTarget2 };
}
