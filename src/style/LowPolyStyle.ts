import * as THREE from 'three';

/**
 * Estil low-poly compartit: ombrejat per facetes (flat shading) i registres de
 * materials que reaccionen a l'ambient (finestres i fanals que s'encenen de nit,
 * paviment que es mulla quan plou).
 */

type LitMaterial = THREE.MeshStandardMaterial | THREE.MeshLambertMaterial | THREE.MeshPhongMaterial;

const styledMaterials = new WeakSet<THREE.Material>();

function isLitMaterial(mat: THREE.Material): mat is LitMaterial {
  return (
    (mat as THREE.MeshStandardMaterial).isMeshStandardMaterial === true ||
    (mat as THREE.MeshLambertMaterial).isMeshLambertMaterial === true ||
    (mat as THREE.MeshPhongMaterial).isMeshPhongMaterial === true
  );
}

/**
 * Aplica flat shading a tots els materials il·luminats d'un objecte (i fills).
 * Cada material es processa només una vegada, de manera que es pot cridar sovint
 * per estilitzar els objectes que s'afegeixen més tard (NPC, esdeveniments...).
 */
export function applyLowPolyStyle(root: THREE.Object3D): void {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || obj.userData.keepSmooth) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const mat of mats) {
      if (!mat || styledMaterials.has(mat)) continue;
      styledMaterials.add(mat);
      if (!isLitMaterial(mat)) continue;
      if (!mat.flatShading) {
        mat.flatShading = true;
        mat.needsUpdate = true;
      }
    }
  });
}

// ---------- Materials que s'encenen de nit ----------

interface NightEmissiveEntry {
  material: THREE.MeshStandardMaterial;
  day: number;
  dusk: number;
  night: number;
}

const nightEmissives: NightEmissiveEntry[] = [];

/** Registra un material emissiu (finestres, fanals, llanterna del far) amb la intensitat per franja. */
export function registerNightEmissive(
  material: THREE.MeshStandardMaterial,
  intensities: { day?: number; dusk?: number; night?: number } = {}
): void {
  // Idempotent: amb la càrrega per zones el mateix material compartit pot arribar diverses vegades
  if (nightEmissives.some((e) => e.material === material)) return;
  nightEmissives.push({
    material,
    day: intensities.day ?? 0,
    dusk: intensities.dusk ?? 1.2,
    night: intensities.night ?? 2.4,
  });
}

export function setNightEmissiveLevel(time: 'dia' | 'capvespre' | 'nit'): void {
  setNightEmissiveBlend(time === 'dia' ? 1 : 0, time === 'capvespre' ? 1 : 0, time === 'nit' ? 1 : 0);
}

/** Barreja contínua de les tres franges (pesos que sumen 1) per a les transicions. */
export function setNightEmissiveBlend(wDay: number, wDusk: number, wNight: number): void {
  for (const e of nightEmissives) {
    e.material.emissiveIntensity = e.day * wDay + e.dusk * wDusk + e.night * wNight;
  }
}

// ---------- Superfícies que es mullen amb la pluja ----------

interface WetSurfaceEntry {
  material: THREE.MeshStandardMaterial;
  baseColor: THREE.Color;
  baseRoughness: number;
  baseMetalness: number;
}

const wetSurfaces: WetSurfaceEntry[] = [];

export function registerWetSurface(material: THREE.MeshStandardMaterial): void {
  // Idempotent: si es registrés amb el carrer ja mullat, es desaria el color fosc com a base
  if (wetSurfaces.some((s) => s.material === material)) return;
  wetSurfaces.push({
    material,
    baseColor: material.color.clone(),
    baseRoughness: material.roughness,
    baseMetalness: material.metalness,
  });
}

/** 0 = sec, 1 = completament mullat (paviment brillant que reflecteix fanals i cel). */
export function setWetness(wetness: number): void {
  const w = THREE.MathUtils.clamp(wetness, 0, 1);
  for (const s of wetSurfaces) {
    s.material.color.copy(s.baseColor).multiplyScalar(1 - 0.45 * w);
    s.material.roughness = THREE.MathUtils.lerp(s.baseRoughness, 0.12, w);
    s.material.metalness = THREE.MathUtils.lerp(s.baseMetalness, 0.35, w);
  }
}

// ---------- Materials de calella_base.glb ----------

const WET_CITY_MATERIALS = /Asfalt|Paviment|Terra_Urbana|Balast|Vorada/;
const LIGHT_CITY_MATERIALS = /Llum_Calida/;

/**
 * Connecta els materials del GLB de la ciutat amb l'ambient segons el nom
 * (convenció `Calella_<Material>` del build de Blender): el paviment es mulla
 * amb la pluja i les llums càlides s'encenen al capvespre i de nit.
 * Retorna la posició dels fanals petits (si cada malla és un fanal) per als llums puntuals.
 */
export function registerCityMaterials(root: THREE.Object3D): THREE.Vector3[] {
  const seen = new Set<THREE.Material>();
  const lightSources: THREE.Vector3[] = [];
  root.updateMatrixWorld(true);
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    if (mats.some((m) => LIGHT_CITY_MATERIALS.test(m.name))) {
      // Els fanals del GLB venen fusionats per cel·les: agrupem els vèrtexs
      // en cel·les de 2 m per recuperar el centre de cada fanal
      const pos = mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
      const v = new THREE.Vector3();
      const clusters = new Map<string, { sum: THREE.Vector3; n: number; minY: number; maxY: number }>();
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
        const key = `${Math.round(v.x / 2)}_${Math.round(v.z / 2)}`;
        const c = clusters.get(key) ?? { sum: new THREE.Vector3(), n: 0, minY: Infinity, maxY: -Infinity };
        c.sum.add(v);
        c.n++;
        c.minY = Math.min(c.minY, v.y);
        c.maxY = Math.max(c.maxY, v.y);
        clusters.set(key, c);
      }
      for (const c of clusters.values()) {
        if (c.maxY - c.minY < 1.5) lightSources.push(c.sum.divideScalar(c.n));
      }
    }
    for (const mat of mats) {
      if (seen.has(mat) || !(mat as THREE.MeshStandardMaterial).isMeshStandardMaterial) continue;
      seen.add(mat);
      const std = mat as THREE.MeshStandardMaterial;
      if (WET_CITY_MATERIALS.test(std.name)) registerWetSurface(std);
      else if (LIGHT_CITY_MATERIALS.test(std.name)) {
        std.emissive.set(0xfdba74);
        registerNightEmissive(std, { day: 0.3, dusk: 1.5, night: 2.5 });
      }
    }
  });
  return lightSources;
}
