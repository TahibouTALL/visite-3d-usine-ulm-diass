// Effets atmosphériques : cônes des luminaires LED, rayons du soleil par la porte ouest et les lanterneaux,
// poussière en suspension. Tous les mouvements dépendent uniquement du temps t (rendu déterministe).
import * as THREE from 'three';
import { P, rand } from './util.js';

const volVert = `
  attribute float fade;
  varying float vFade; varying vec3 vN; varying vec3 vV;
  void main() {
    vec4 lp = vec4(position, 1.0);
    #ifdef USE_INSTANCING
      lp = instanceMatrix * lp;
    #endif
    vec4 wp = modelMatrix * lp;
    vFade = fade;
    vN = normalize(mat3(modelMatrix) * normal);
    vV = normalize(cameraPosition - wp.xyz);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }`;
const volFrag = `
  uniform vec3 color; uniform float strength;
  varying float vFade; varying vec3 vN; varying vec3 vV;
  void main() {
    float edge = pow(abs(dot(normalize(vN), normalize(vV))), 1.6);
    float a = strength * edge * (1.0 - vFade) * smoothstep(0.0, 0.08, vFade + 0.02);
    gl_FragColor = vec4(color * a, a);
  }`;
function volMaterial(color, strength) {
  return new THREE.ShaderMaterial({
    uniforms: { color: { value: new THREE.Color(color) }, strength: { value: strength } },
    vertexShader: volVert, fragmentShader: volFrag,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide
  });
}

// Prisme balayant un rectangle (4 coins) le long d'une direction
function sweepGeometry(corners, dir, len) {
  const far = corners.map(c => c.clone().addScaledVector(dir, len));
  const pos = [], fade = [], idx = [];
  const quad = (a, b, c, d, fa, fb, fc, fd) => {
    const o = pos.length / 3;
    for (const v of [a, b, c, d]) pos.push(v.x, v.y, v.z);
    fade.push(fa, fb, fc, fd); idx.push(o, o + 1, o + 2, o, o + 2, o + 3);
  };
  for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; quad(corners[i], corners[j], far[j], far[i], 0, 0, 1, 1); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('fade', new THREE.Float32BufferAttribute(fade, 1));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}

export function buildEffects(scene, sunDir, lamps, quality) {
  const hi = quality === 'haute';
  const root = new THREE.Group(); root.name = 'effets'; scene.add(root);
  const d = sunDir.clone().negate().normalize(); // sens de propagation de la lumière

  // 1. Cônes de lumière sous les cloches LED
  const h = 6.6;
  const cone = new THREE.ConeGeometry(2.4, h, 32, 1, true); cone.translate(0, -h / 2, 0);
  const fadeA = new Float32Array(cone.attributes.position.count);
  for (let i = 0; i < fadeA.length; i++) fadeA[i] = Math.min(1, Math.max(0, -cone.attributes.position.getY(i) / h));
  cone.setAttribute('fade', new THREE.BufferAttribute(fadeA, 1));
  const coneMesh = new THREE.InstancedMesh(cone, volMaterial(0xfff2dc, hi ? 0.05 : 0.035), lamps.length);
  const m = new THREE.Matrix4();
  lamps.forEach(([x, y], i) => { m.makeTranslation(x, 6.8, -y); coneMesh.setMatrixAt(i, m); });
  coneMesh.frustumCulled = false; coneMesh.renderOrder = 5; root.add(coneMesh);

  // 2. Rayons du soleil : porte ouest (12 × 6,5 m) et lanterneaux de toiture
  const sunMat = volMaterial(0xffd29a, hi ? 0.2 : 0.14);
  const door = [P(0.05, 9.2, 0.02), P(0.05, 20.8, 0.02), P(0.05, 20.8, 6.45), P(0.05, 9.2, 6.45)];
  const shaft = new THREE.Mesh(sweepGeometry(door, d, 16), sunMat); shaft.renderOrder = 6; shaft.frustumCulled = false; root.add(shaft);
  const shafts = [shaft];
  if (hi) {
    const skyMat = volMaterial(0xffe2b8, 0.07);
    for (let c = 2.5; c < 50; c += 5) {
      for (const side of [0, 1]) {
        const y0 = side === 0 ? 3.6 : 30 - 12, y1 = side === 0 ? 12 : 30 - 3.6;
        const hh = (y) => 8.2 + Math.min(y, 30 - y) * 0.08;
        const q = [P(c - 0.65, y0, hh(y0)), P(c + 0.65, y0, hh(y0)), P(c + 0.65, y1, hh(y1)), P(c - 0.65, y1, hh(y1))];
        const s = new THREE.Mesh(sweepGeometry(q, d, 13.5), skyMat); s.renderOrder = 6; s.frustumCulled = false; root.add(s); shafts.push(s);
      }
    }
  }

  // 3. Poussière en suspension dans les rayons (déterministe)
  const n = hi ? 1800 : 500; const r = rand(4242);
  const pos = new Float32Array(n * 3), ph = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let p;
    if (i < n * 0.6) { // faisceau de la porte ouest
      p = P(0.2, 9.2 + r() * 11.6, 0.3 + r() * 6.0).addScaledVector(d, r() * 11);
    } else { // sous les lanterneaux
      const c = 2.5 + 5 * Math.floor(r() * 10); const y = r() < 0.5 ? 3.6 + r() * 8.4 : 18 + r() * 8.4;
      p = P(c + (r() - 0.5) * 1.3, y, 8.0).addScaledVector(d, 1 + r() * 11);
    }
    if (p.y < 0.1) p.y = 0.1 + r() * 2;
    pos[i * 3] = p.x; pos[i * 3 + 1] = p.y; pos[i * 3 + 2] = p.z; ph[i] = r() * 100;
  }
  const pg = new THREE.BufferGeometry();
  pg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  pg.setAttribute('phase', new THREE.BufferAttribute(ph, 1));
  const dustMat = new THREE.ShaderMaterial({
    uniforms: { time: { value: 0 }, scale: { value: 600 }, color: { value: new THREE.Color(0xffe0b0) } },
    vertexShader: `
      attribute float phase; uniform float time; uniform float scale; varying float vA;
      void main() {
        vec3 p = position + vec3(sin(time * 0.21 + phase) * 0.25, sin(time * 0.13 + phase * 1.7) * 0.18, cos(time * 0.17 + phase * 0.9) * 0.25);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp(scale * 0.012 / -mv.z, 1.0, 6.0);
        vA = 0.35 + 0.35 * sin(time * 0.9 + phase * 3.0);
      }`,
    fragmentShader: `
      uniform vec3 color; varying float vA;
      void main() { vec2 c = gl_PointCoord - 0.5; float a = smoothstep(0.5, 0.0, length(c)) * vA; gl_FragColor = vec4(color * a, a); }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending
  });
  const dust = new THREE.Points(pg, dustMat); dust.frustumCulled = false; dust.renderOrder = 7; root.add(dust);

  root.traverse(o => { o.raycast = () => {}; });
  return {
    root,
    update(t, renderer) {
      dustMat.uniforms.time.value = t;
      if (renderer) dustMat.uniforms.scale.value = renderer.domElement.height;
    }
  };
}
