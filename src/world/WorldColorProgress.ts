import * as THREE from 'three';
import { inheritAmbientResponse } from '../style/LowPolyStyle';

interface TrackedMesh {
  bounds: THREE.Box3;
  /** Edifici singular al qual pertany la malla: es pinta sencer, no peça a peça. */
  building: string | null;
  /** 0 = gris, 1 = color original. Compartit amb els shaders dels materials de la malla. */
  saturation: { value: number };
  revealed: boolean;
  transition: { elapsed: number; duration: number } | null;
}

interface RevealedArea {
  point: THREE.Vector3;
  radius: number;
  progress: number;
}

/** `Hero_Fabrica_parets` → `Fabrica`; l'entrada de la seu és part de la mateixa fàbrica. */
function heroBuilding(meshName: string): string | null {
  const match = /^Hero_(Ajuntament_Vell|Heroi_[^_]+|[^_]+)/.exec(meshName);
  if (!match) return null;
  return match[1] === 'Heroi_FabricaEntrada' ? 'Fabrica' : match[1];
}

/**
 * Dessatura el material dins del shader. Les textures es conserven: si es traguessin, els materials
 * texturats (color base blanc) deixarien l'edifici completament blanc.
 */
function addSaturationControl(material: THREE.Material, saturation: { value: number }): void {
  const mixGray = (variable: string): string =>
    `${variable} = mix(vec3(dot(${variable}, vec3(0.299, 0.587, 0.114))), ${variable}, ffcSaturation);`;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.ffcSaturation = saturation;
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', 'uniform float ffcSaturation;\nvoid main() {')
      .replace('#include <color_fragment>', `#include <color_fragment>\n${mixGray('diffuseColor.rgb')}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${mixGray('totalEmissiveRadiance')}`);
  };
  material.customProgramCacheKey = () => 'ffc-saturation';
  material.needsUpdate = true;
}

export interface RevealZone {
  x: number;
  z: number;
  radius: number;
  progress: number;
}

/**
 * Estat visual de progrés: la ciutat comença desaturada i cada localització
 * recupera el color quan el jugador en fa una fotografia.
 *
 * Només treballa amb objectes 3D registrats. El HUD, la càmera i els menús
 * continuen sent DOM/UI i no es veuen afectats.
 */
export class WorldColorProgress {
  private readonly registeredRoots = new WeakSet<THREE.Object3D>();
  private readonly tracked = new Map<THREE.Mesh, TrackedMesh>();
  private readonly revealedAreas: RevealedArea[] = [];

  registerRoot(root: THREE.Object3D): void {
    if (this.registeredRoots.has(root)) return;
    this.registeredRoots.add(root);
    root.updateMatrixWorld(true);

    root.traverse((object) => {
      // `isMesh` és més robust que `instanceof` quan un asset arriba d'un
      // chunk carregat per un loader amb una instància de Three.js diferent.
      const mesh = object as THREE.Mesh;
      if (!mesh.isMesh || this.tracked.has(mesh)) return;

      const saturation = { value: 0 };
      const cloneMaterial = (source: THREE.Material): THREE.Material => {
        const material = source.clone();
        addSaturationControl(material, saturation);
        inheritAmbientResponse(source, material);
        return material;
      };
      mesh.material = Array.isArray(mesh.material)
        ? mesh.material.map(cloneMaterial)
        : cloneMaterial(mesh.material);
      mesh.updateMatrixWorld(true);

      this.tracked.set(mesh, {
        bounds: new THREE.Box3().setFromObject(mesh),
        building: heroBuilding(mesh.name),
        saturation,
        revealed: false,
        transition: null,
      });
    });

    // Zones ja fotografiades abans que arribés aquesta part de la ciutat
    for (const area of this.revealedAreas) {
      for (const entry of this.entriesInArea(area)) this.restore(entry);
    }
  }

  /**
   * Recupera el color de l'edifici fotografiat i d'un radi del seu entorn.
   * Si la zona encara no s'ha carregat, queda registrada i s'aplica quan arribi.
   */
  revealLocation(point: THREE.Vector3, radiusM = 42): number {
    const area = { point: point.clone(), radius: radiusM, progress: 1 };
    this.revealedAreas.push(area);
    let restored = 0;

    for (const entry of this.entriesInArea(area)) {
      this.restore(entry);
      restored += 1;
    }
    return restored;
  }

  /** Inicia una recuperació gradual. Només s'ha d'invocar quan el visor ja s'ha tancat. */
  beginReveal(point: THREE.Vector3, radiusM = 42, durationSec = 1.35): void {
    const area = { point: point.clone(), radius: radiusM, progress: 0 };
    this.revealedAreas.push(area);
    for (const entry of this.entriesInArea(area)) {
      entry.transition = { elapsed: 0, duration: durationSec };
    }
  }

  update(deltaSec: number): void {
    for (const area of this.revealedAreas) {
      if (area.progress >= 1) continue;
      area.progress = Math.min(1, area.progress + deltaSec / 1.35);
    }
    for (const entry of this.tracked.values()) {
      if (!entry.transition || entry.revealed) continue;
      entry.transition.elapsed = Math.min(entry.transition.duration, entry.transition.elapsed + deltaSec);
      entry.saturation.value = entry.transition.elapsed / entry.transition.duration;
      if (entry.saturation.value >= 1) this.restore(entry);
    }
  }

  getRevealZones(): RevealZone[] {
    return this.revealedAreas.map((area) => ({
      x: area.point.x,
      z: area.point.z,
      radius: area.radius,
      progress: area.progress,
    }));
  }

  private restore(entry: TrackedMesh): void {
    entry.saturation.value = 1;
    entry.transition = null;
    entry.revealed = true;
  }

  /**
   * Malles encara grises dins de l'àrea. Si l'àrea toca un edifici singular, hi entren totes les
   * seves peces: la Llobet-Guri fa més de 100 m i el radi sol no n'abasta la façana ni la teulada.
   */
  private entriesInArea(area: RevealedArea): TrackedMesh[] {
    const entries = [...this.tracked.values()];
    const touched = new Set(entries.filter((entry) => this.intersects(entry.bounds, area)));
    const buildings = new Set([...touched].map((entry) => entry.building).filter((name) => name !== null));
    return entries.filter(
      (entry) => !entry.revealed && (touched.has(entry) || (entry.building !== null && buildings.has(entry.building)))
    );
  }

  private intersects(bounds: THREE.Box3, area: RevealedArea): boolean {
    const closest = bounds.clampPoint(area.point, new THREE.Vector3());
    return closest.distanceTo(area.point) <= area.radius;
  }
}
