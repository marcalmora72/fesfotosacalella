import * as THREE from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';

/**
 * Material de reserva per a textures que no arriben (xarxa tallada, fitxer malmès…).
 *
 * GLTFLoader no falla quan una textura no es pot carregar: deixa el material sense `map` i, com que
 * el color base dels materials texturats és blanc, l'edifici queda blanc. Aquí hi posem una textura
 * d'un sol píxel amb el color mitjà de la textura original, i avisem per consola perquè el fitxer
 * trencat es pugui arreglar.
 */
const FALLBACK_COLORS: [RegExp, number][] = [
  [/Hero_Fabrica_facana/, 0xb6aa93],
  [/Hero_Fabrica_/, 0xaca291],
  [/_Mao(_PB)?$/, 0x855c50],
  [/_Rosa(_PB)?$/, 0xc5b7ab],
  [/_Pedra(_PB)?$/, 0xbaa47f],
  [/_Ocre(_PB)?$/, 0xc4b392],
];
/** Arrebossat càlid neutre per a la resta de materials. */
const DEFAULT_COLOR = 0xc2b8a3;

interface MaterialDef {
  pbrMetallicRoughness?: { baseColorTexture?: unknown };
  emissiveTexture?: unknown;
}

function solidTexture(hex: number): THREE.DataTexture {
  const data = new Uint8Array([(hex >> 16) & 255, (hex >> 8) & 255, hex & 255, 255]);
  const texture = new THREE.DataTexture(data, 1, 1);
  texture.name = 'textura_de_reserva';
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

/** Posa el color de reserva als materials del glTF que declaren una textura que no s'ha carregat. */
export function applyTextureFallback(gltf: GLTF, source: string): void {
  const defs = (gltf.parser.json as { materials?: MaterialDef[] }).materials ?? [];
  const seen = new Set<THREE.Material>();
  const failed = new Set<string>();
  gltf.scene.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (!mesh.isMesh) return;
    for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      if (seen.has(material)) continue;
      seen.add(material);
      const index = gltf.parser.associations.get(material)?.materials;
      const def = index === undefined ? undefined : defs[index];
      if (!def) continue;
      const std = material as THREE.MeshStandardMaterial;
      if (def.pbrMetallicRoughness?.baseColorTexture && !std.map) {
        std.map = solidTexture(FALLBACK_COLORS.find(([re]) => re.test(std.name))?.[1] ?? DEFAULT_COLOR);
        std.needsUpdate = true;
        failed.add(std.name);
      }
      // Sense la màscara de finestres, tota la paret brillaria en blanc
      if (def.emissiveTexture && !std.emissiveMap) {
        std.emissive.setHex(0x000000);
        failed.add(std.name);
      }
    }
  });
  if (failed.size > 0) {
    console.warn(`Textures no carregades a ${source}; s'hi posa el color de reserva:`, [...failed].join(', '));
  }
}
