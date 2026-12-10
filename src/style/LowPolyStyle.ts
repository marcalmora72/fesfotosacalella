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
  nightEmissives.push({
    material,
    day: intensities.day ?? 0,
    dusk: intensities.dusk ?? 1.2,
    night: intensities.night ?? 2.4,
  });
}

export function setNightEmissiveLevel(time: 'dia' | 'capvespre' | 'nit'): void {
  for (const e of nightEmissives) {
    e.material.emissiveIntensity = time === 'dia' ? e.day : time === 'capvespre' ? e.dusk : e.night;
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
