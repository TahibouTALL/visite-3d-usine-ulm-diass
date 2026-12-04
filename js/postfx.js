// Post-traitements allégés de la qualité haute.
// - Occlusion ambiante (GTAO) calculée à partir de la profondeur de la passe principale : la scène n'est pas dessinée
//   une seconde fois. Les normales sont reconstruites une fois, en demi-résolution, puis l'occlusion et son débruitage
//   sont calculés en demi-résolution.
// - Halo lumineux (bloom) calculé à résolution réduite.
// - Une seule passe finale (FinalPass) applique l'occlusion, ajoute le halo, puis fait le mappage des tons et la
//   conversion sRGB, directement vers l'écran : aucun mélange dans l'image anticrénelée, aucune copie intermédiaire.
// En mode « incrusté » (capture vidéo, avec flou de profondeur), les passes se mélangent dans l'image comme avant.
import * as THREE from 'three';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
export { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
export { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
export { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
export { BokehPass } from 'three/addons/postprocessing/BokehPass.js';

const quadVS = `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

// normales de vue reconstruites depuis la profondeur (différences finies, côté de plus faible discontinuité)
const NormalFromDepthShader = {
  uniforms: { tDepth: { value: null }, resolution: { value: new THREE.Vector2() }, cameraProjectionMatrixInverse: { value: new THREE.Matrix4() } },
  vertexShader: quadVS,
  fragmentShader: `
    #include <packing>
    varying vec2 vUv;
    uniform sampler2D tDepth; uniform vec2 resolution; uniform mat4 cameraProjectionMatrixInverse;
    float depthAt(vec2 uv) { return textureLod(tDepth, uv, 0.0).x; }
    vec3 viewPos(vec2 uv, float d) { vec4 v = cameraProjectionMatrixInverse * vec4(vec3(uv, d) * 2.0 - 1.0, 1.0); return v.xyz / v.w; }
    void main() {
      vec2 px = 1.0 / resolution;
      float c0 = depthAt(vUv);
      if (c0 >= 1.0) { gl_FragColor = vec4(0.5, 0.5, 1.0, 1.0); return; }   // ciel : profondeur 1 (pas d'occlusion)
      vec2 ul = vUv - vec2(px.x, 0.0), ur = vUv + vec2(px.x, 0.0), ub = vUv - vec2(0.0, px.y), ut = vUv + vec2(0.0, px.y);
      float l = depthAt(ul), r = depthAt(ur), b = depthAt(ub), t = depthAt(ut);
      vec3 ce = viewPos(vUv, c0);
      vec3 dx = abs(l - c0) < abs(r - c0) ? ce - viewPos(ul, l) : viewPos(ur, r) - ce;
      vec3 dy = abs(b - c0) < abs(t - c0) ? ce - viewPos(ub, b) : viewPos(ut, t) - ce;
      gl_FragColor = vec4(packNormalToRGB(normalize(cross(dx, dy))), c0);   // normale + profondeur, en demi-résolution
    }`
};

export class DepthAOPass extends GTAOPass {
  constructor(scene, camera, width, height, scale = 0.5, inline = false) {
    // tampon de normales du GTAO d'origine réduit au minimum : il n'est jamais dessiné
    super(scene, camera, 2, 2);
    this.aoScale = scale;
    this.inline = inline;
    this.needsSwap = false;
    this._depth = null;
    // normales et profondeur réunies dans une texture de demi-résolution : l'occlusion y lit ses échantillons
    // (4 fois moins de pixels que la profondeur pleine résolution, bien plus rapide à parcourir)
    this.nrmTarget = new THREE.WebGLRenderTarget(2, 2, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, type: THREE.FloatType, generateMipmaps: false });
    this.nrmMaterial = new THREE.ShaderMaterial({ uniforms: THREE.UniformsUtils.clone(NormalFromDepthShader.uniforms), vertexShader: NormalFromDepthShader.vertexShader, fragmentShader: NormalFromDepthShader.fragmentShader, depthTest: false, depthWrite: false });
    this.setSize(width, height);
  }
  get aoTexture() { return this.pdRenderTarget.texture; }
  _useDepth(tex) {
    if (this._depth === tex) return;
    this._depth = tex;
    this.setGBuffer(this.nrmTarget.texture, this.nrmTarget.texture);   // normale (rgb) et profondeur (w) lues dans nrmTarget
    this.nrmMaterial.uniforms.tDepth.value = tex;
    this.gtaoMaterial.needsUpdate = true; this.pdMaterial.needsUpdate = true;
  }
  setSize(width, height) {
    this._fw = width; this._fh = height;
    const w = Math.max(1, Math.round(width * this.aoScale)), h = Math.max(1, Math.round(height * this.aoScale));
    this.width = w; this.height = h;
    this.gtaoRenderTarget.setSize(w, h);
    this.pdRenderTarget.setSize(w, h);
    this.nrmTarget.setSize(w, h);
    this.nrmMaterial.uniforms.resolution.value.set(width, height);
    this.gtaoMaterial.uniforms.resolution.value.set(w, h);
    this.pdMaterial.uniforms.resolution.value.set(w, h);
  }
  render(renderer, writeBuffer, readBuffer) {
    if (!readBuffer.depthTexture) return;
    this._useDepth(readBuffer.depthTexture);
    const cam = this.camera, u = this.gtaoMaterial.uniforms;
    this.nrmMaterial.uniforms.cameraProjectionMatrixInverse.value.copy(cam.projectionMatrixInverse);
    this.renderPass(renderer, this.nrmMaterial, this.nrmTarget);
    u.cameraNear.value = cam.near; u.cameraFar.value = cam.far;
    u.cameraProjectionMatrix.value.copy(cam.projectionMatrix);
    u.cameraProjectionMatrixInverse.value.copy(cam.projectionMatrixInverse);
    u.cameraWorldMatrix.value.copy(cam.matrixWorld);
    this.renderPass(renderer, this.gtaoMaterial, this.gtaoRenderTarget, 0xffffff, 1.0);
    this.pdMaterial.uniforms.cameraProjectionMatrixInverse.value.copy(cam.projectionMatrixInverse);
    this.renderPass(renderer, this.pdMaterial, this.pdRenderTarget, 0xffffff, 1.0);
    if (this.inline) {   // capture vidéo : occlusion appliquée tout de suite sur l'image
      this.blendMaterial.uniforms.intensity.value = this.blendIntensity;
      this.blendMaterial.uniforms.tDiffuse.value = this.pdRenderTarget.texture;
      this.renderPass(renderer, this.blendMaterial, readBuffer);
    }
  }
  dispose() { super.dispose(); this.nrmTarget.dispose(); this.nrmMaterial.dispose(); }
}

export class LightBloomPass extends UnrealBloomPass {
  constructor(resolution, strength, radius, threshold, scale = 0.5, inline = false) {
    super(resolution, strength, radius, threshold);
    this.bloomScale = scale;
    this.inline = inline;
  }
  get bloomTexture() { return this.renderTargetsHorizontal[0].texture; }
  setSize(width, height) {
    this._fw = width; this._fh = height;
    super.setSize(Math.max(2, Math.round(width * this.bloomScale)), Math.max(2, Math.round(height * this.bloomScale)));
  }
  render(renderer, writeBuffer, readBuffer, deltaTime, maskActive) {
    if (this.inline) return super.render(renderer, writeBuffer, readBuffer, deltaTime, maskActive);
    // halo calculé sans être mélangé à l'image (la passe finale l'ajoute)
    renderer.getClearColor(this._oldClearColor);
    this.oldClearAlpha = renderer.getClearAlpha();
    const oldAutoClear = renderer.autoClear;
    renderer.autoClear = false;
    renderer.setClearColor(this.clearColor, 0);
    this.highPassUniforms.tDiffuse.value = readBuffer.texture;
    this.highPassUniforms.luminosityThreshold.value = this.threshold;
    this.fsQuad.material = this.materialHighPassFilter;
    renderer.setRenderTarget(this.renderTargetBright); renderer.clear(); this.fsQuad.render(renderer);
    let input = this.renderTargetBright;
    for (let i = 0; i < this.nMips; i++) {
      const m = this.separableBlurMaterials[i];
      this.fsQuad.material = m;
      m.uniforms.colorTexture.value = input.texture; m.uniforms.direction.value = UnrealBloomPass.BlurDirectionX;
      renderer.setRenderTarget(this.renderTargetsHorizontal[i]); renderer.clear(); this.fsQuad.render(renderer);
      m.uniforms.colorTexture.value = this.renderTargetsHorizontal[i].texture; m.uniforms.direction.value = UnrealBloomPass.BlurDirectionY;
      renderer.setRenderTarget(this.renderTargetsVertical[i]); renderer.clear(); this.fsQuad.render(renderer);
      input = this.renderTargetsVertical[i];
    }
    this.fsQuad.material = this.compositeMaterial;
    this.compositeMaterial.uniforms.bloomStrength.value = this.strength;
    this.compositeMaterial.uniforms.bloomRadius.value = this.radius;
    this.compositeMaterial.uniforms.bloomTintColors.value = this.bloomTintColors;
    renderer.setRenderTarget(this.renderTargetsHorizontal[0]); renderer.clear(); this.fsQuad.render(renderer);
    renderer.setClearColor(this._oldClearColor, this.oldClearAlpha);
    renderer.autoClear = oldAutoClear;
  }
}

// Passe finale : image * occlusion + halo, puis mappage des tons et sRGB (réglages du moteur de rendu)
export class FinalPass extends Pass {
  constructor(ao, bloom) {
    super();
    this.ao = ao; this.bloom = bloom; this.fxaa = true; this.sharpen = 0;
    this.material = new THREE.ShaderMaterial({
      uniforms: { tDiffuse: { value: null }, tAO: { value: null }, tBloom: { value: null }, aoIntensity: { value: 0 }, bloomOn: { value: 0 }, fxaaOn: { value: 0 }, sharpen: { value: 0 }, rcp: { value: new THREE.Vector2(1, 1) } },
      vertexShader: quadVS,
      fragmentShader: `
        varying vec2 vUv;
        uniform sampler2D tDiffuse, tAO, tBloom; uniform float aoIntensity, bloomOn, fxaaOn, sharpen; uniform vec2 rcp;
        // anticrénelage FXAA (paliers sans multi-échantillonnage) : luminance estimée après compression des hautes lumières
        float lumaOf(vec3 c) { return dot(c / (1.0 + c), vec3(0.299, 0.587, 0.114)); }
        vec3 fxaa(vec2 uv) {
          vec3 nw = texture2D(tDiffuse, uv + vec2(-1.0, -1.0) * rcp).rgb, ne = texture2D(tDiffuse, uv + vec2(1.0, -1.0) * rcp).rgb;
          vec3 sw = texture2D(tDiffuse, uv + vec2(-1.0, 1.0) * rcp).rgb, se = texture2D(tDiffuse, uv + vec2(1.0, 1.0) * rcp).rgb;
          vec3 m = texture2D(tDiffuse, uv).rgb;
          float lNW = lumaOf(nw), lNE = lumaOf(ne), lSW = lumaOf(sw), lSE = lumaOf(se), lM = lumaOf(m);
          float lMin = min(lM, min(min(lNW, lNE), min(lSW, lSE))), lMax = max(lM, max(max(lNW, lNE), max(lSW, lSE)));
          if (lMax - lMin < max(0.0312, lMax * 0.125)) return m;   // pas de contour : pixel inchangé
          vec2 dir = vec2(-((lNW + lNE) - (lSW + lSE)), (lNW + lSW) - (lNE + lSE));
          float red = max((lNW + lNE + lSW + lSE) * 0.03125, 1.0 / 128.0);
          dir = clamp(dir / (min(abs(dir.x), abs(dir.y)) + red), vec2(-8.0), vec2(8.0)) * rcp;
          vec3 a = 0.5 * (texture2D(tDiffuse, uv + dir * (1.0 / 3.0 - 0.5)).rgb + texture2D(tDiffuse, uv + dir * (2.0 / 3.0 - 0.5)).rgb);
          vec3 b = a * 0.5 + 0.25 * (texture2D(tDiffuse, uv - dir * 0.5).rgb + texture2D(tDiffuse, uv + dir * 0.5).rgb);
          float lB = lumaOf(b);
          return (lB < lMin || lB > lMax) ? a : b;
        }
        void main() {
          vec4 c = vec4(fxaaOn > 0.5 ? fxaa(vUv) : texture2D(tDiffuse, vUv).rgb, 1.0);
          // image calculée à résolution réduite : agrandie ici, avec un léger renforcement des détails (borné par le voisinage)
          if (sharpen > 0.0) {
            vec3 m0 = texture2D(tDiffuse, vUv).rgb;
            vec3 n = texture2D(tDiffuse, vUv + vec2(0.0, rcp.y)).rgb, s = texture2D(tDiffuse, vUv - vec2(0.0, rcp.y)).rgb;
            vec3 e = texture2D(tDiffuse, vUv + vec2(rcp.x, 0.0)).rgb, w = texture2D(tDiffuse, vUv - vec2(rcp.x, 0.0)).rgb;
            vec3 lo = min(m0, min(min(n, s), min(e, w))), hi = max(m0, max(max(n, s), max(e, w)));
            c.rgb = clamp(c.rgb + sharpen * (4.0 * m0 - n - s - e - w) * 0.25, lo, hi);
          }
          c.rgb *= mix(vec3(1.0), texture2D(tAO, vUv).rgb, aoIntensity);
          c.rgb += bloomOn * texture2D(tBloom, vUv).rgb;
          gl_FragColor = vec4(c.rgb, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
      depthTest: false, depthWrite: false
    });
    this.fsQuad = new FullScreenQuad(this.material);
  }
  render(renderer, writeBuffer, readBuffer) {
    const u = this.material.uniforms;
    u.tDiffuse.value = readBuffer.texture;
    u.fxaaOn.value = this.fxaa && readBuffer.samples === 0 ? 1 : 0;
    u.rcp.value.set(1 / readBuffer.width, 1 / readBuffer.height);
    u.sharpen.value = this.sharpen || 0;
    const aoOn = this.ao && this.ao.enabled, bOn = this.bloom && this.bloom.enabled;
    u.aoIntensity.value = aoOn ? this.ao.blendIntensity : 0;
    u.tAO.value = aoOn ? this.ao.aoTexture : readBuffer.texture;
    u.bloomOn.value = bOn ? 1 : 0;
    u.tBloom.value = bOn ? this.bloom.bloomTexture : readBuffer.texture;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.fsQuad.render(renderer);
  }
  dispose() { this.material.dispose(); this.fsQuad.dispose(); }
}
