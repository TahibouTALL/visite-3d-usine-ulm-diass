// Bibliothèque de matériaux PBR partagés.
import * as THREE from 'three';
import * as TX from './textures.js';

const cache = {};
export const M = cache;

export function initMaterials() {
  const steelRough = TX.paintedSteelRoughness();
  const std = (o) => new THREE.MeshStandardMaterial(o);

  // Structure acier
  M.steelFrame = std({ color: 0x3d4f5c, roughness: 0.55, metalness: 0.35, roughnessMap: steelRough });
  M.steelGrey = std({ color: 0x8b9197, roughness: 0.5, metalness: 0.5, roughnessMap: steelRough });
  M.galva = std({ color: 0xb8bcbf, roughness: 0.38, metalness: 0.85 });
  M.rackBlue = std({ color: 0x1f4e8c, roughness: 0.5, metalness: 0.3, roughnessMap: steelRough });
  M.rackOrange = std({ color: 0xe0701e, roughness: 0.45, metalness: 0.3, roughnessMap: steelRough });
  M.jigRed = std({ color: 0xa51f1f, roughness: 0.45, metalness: 0.3, roughnessMap: steelRough });
  M.jigBlue = std({ color: 0x2f6aa0, roughness: 0.45, metalness: 0.3, roughnessMap: steelRough });
  M.safetyYellow = std({ color: 0xf0b81c, roughness: 0.45, metalness: 0.2, roughnessMap: steelRough });
  M.black = std({ color: 0x1b1c1e, roughness: 0.6, metalness: 0.2 });
  M.rubber = std({ color: 0x18191a, roughness: 0.9, metalness: 0.0 });
  M.darkGrey = std({ color: 0x3a3d40, roughness: 0.6, metalness: 0.3 });
  M.midGrey = std({ color: 0x6d7177, roughness: 0.55, metalness: 0.3 });
  M.lightGrey = std({ color: 0xc9cbcc, roughness: 0.6, metalness: 0.1 });
  M.white = std({ color: 0xeeeeea, roughness: 0.6, metalness: 0.0 });
  M.red = std({ color: 0xc0181d, roughness: 0.35, metalness: 0.2 });
  M.green = std({ color: 0x0f8a46, roughness: 0.5, metalness: 0.0 });

  // Aluminium d'avion (tôle 6061-T6 nue)
  M.alu = new THREE.MeshPhysicalMaterial({ color: 0xd9dde0, roughness: 0.3, metalness: 0.92, clearcoat: 0.25, clearcoatRoughness: 0.2, envMapIntensity: 1.6, side: THREE.DoubleSide, roughnessMap: steelRough });
  M.aluDark = std({ color: 0xa9afb4, roughness: 0.35, metalness: 0.9 });
  M.primer = std({ color: 0x8fa36a, roughness: 0.6, metalness: 0.1, side: THREE.DoubleSide }); // apprêt zinc chromate
  // Peinture avion (blanc brillant)
  M.paintWhite = new THREE.MeshPhysicalMaterial({ color: 0xf4f4f1, roughness: 0.25, metalness: 0.05, clearcoat: 1, clearcoatRoughness: 0.08 });
  M.paintBlue = new THREE.MeshPhysicalMaterial({ color: 0x1c2f52, roughness: 0.3, metalness: 0.1, clearcoat: 1, clearcoatRoughness: 0.1 });

  // Verre
  M.glass = new THREE.MeshPhysicalMaterial({ color: 0xbcd3dc, roughness: 0.02, metalness: 0.1, clearcoat: 1, clearcoatRoughness: 0.02, transparent: true, opacity: 0.26, depthWrite: false, side: THREE.DoubleSide, envMapIntensity: 2.5 });
  M.glassTint = new THREE.MeshPhysicalMaterial({ color: 0x4a5f6b, roughness: 0.02, metalness: 0.25, clearcoat: 1, clearcoatRoughness: 0.02, transparent: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide, envMapIntensity: 2.5 });

  // Bois
  M.wood = std({ map: TX.crateWood(), roughness: 0.85, metalness: 0 });
  M.plywood = std({ color: 0xc19a6b, roughness: 0.8 });
  M.worktop = std({ color: 0x6b5a45, roughness: 0.7 });
  M.mdfGrey = std({ color: 0x9da3a6, roughness: 0.6, metalness: 0.2 });

  // Lumières émissives
  M.ledPanel = std({ color: 0xffffff, emissive: 0xfff6e8, emissiveIntensity: 7.0, roughness: 0.4 });
  M.ledCool = std({ color: 0xffffff, emissive: 0xf1f6ff, emissiveIntensity: 4.0, roughness: 0.4 });
  M.exitGlow = std({ color: 0x0f8a46, emissive: 0x0f8a46, emissiveIntensity: 0.6 });

  // Murs, toiture
  const wall = TX.corrugated({ base: '#dcdcd6', period: 32, size: 256 });
  M.wallInner = std({ map: wall.map, normalMap: wall.normalMap, normalScale: new THREE.Vector2(0.8, 0.8), roughness: 0.6, metalness: 0.12 });   // bardage intérieur laqué : peu métallique, sinon il paraît gris sombre sous l'éclairage zénithal
  const clad = TX.corrugated({ base: '#e7e6e0', period: 32, size: 256, seed: 5 });
  M.cladding = std({ map: clad.map, normalMap: clad.normalMap, roughness: 0.45, metalness: 0.45 });
  const roof = TX.corrugated({ base: '#c9cbc8', period: 32, size: 256, seed: 9 });
  M.roof = std({ map: roof.map, normalMap: roof.normalMap, roughness: 0.6, metalness: 0.4, side: THREE.DoubleSide });
  M.skylight = std({ color: 0xf6f4ea, emissive: 0xfff6e6, emissiveIntensity: 1.7, roughness: 0.9, side: THREE.DoubleSide });
  M.concreteWall = std({ color: 0xa8a59c, roughness: 0.9 });
  M.partition = std({ color: 0xe6e4de, roughness: 0.8 });
  M.partitionBlue = std({ color: 0x2d5f8f, roughness: 0.6, metalness: 0.2 });
  M.fireWall = std({ color: 0xd9d5cb, roughness: 0.9 });

  // Caisses / bacs
  M.binBlue = std({ color: 0x1f5fae, roughness: 0.55 });
  M.binRed = std({ color: 0xc23b22, roughness: 0.55 });
  M.binYellow = std({ color: 0xe3b11a, roughness: 0.55 });
  M.cardboard = std({ color: 0xb88f5c, roughness: 0.9 });

  // Ouvriers
  M.skin = [0x5a3a26, 0x6b4430, 0x4a2e1e, 0x7a5038, 0x3e271a].map(c => std({ color: c, roughness: 0.6 }));
  return M;
}

export function textMaterial(tex, emissive = false) {
  return new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6, metalness: 0, emissive: emissive ? 0xffffff : 0x000000, emissiveMap: emissive ? tex : null, emissiveIntensity: emissive ? 0.5 : 0 });
}
