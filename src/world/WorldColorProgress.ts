import * as THREE from 'three';
import { inheritAmbientResponse } from '../style/LowPolyStyle';

interface TrackedMesh {
  bounds: THREE.Box3;
  /** Edifici singular al qual pertany la malla: es pinta sencer, no peça a peça. */
  building: string | null;
  /** Malla que abasta molts carrers: es pinta per posició, només dins dels cercles revelats. */
  usesMask: boolean;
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

/** Màscara vista des de dalt amb els cercles que ja han recuperat el color. */
const MASK_SIZE = 512;
/** Amplada (m) de la vora difuminada de cada cercle. */
const MASK_EDGE_M = 9;
/** A partir d'aquesta mida (m), una malla ja no és un objecte sol i es pinta per posició. */
const LARGE_MESH_M = 60;

export interface WorldBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

interface MaskUniforms {
  ffcMask: { value: THREE.DataTexture };
  /** Origen (x, z) i inversa de la mida del món que cobreix la màscara. */
  ffcMaskRect: { value: THREE.Vector4 };
}

/**
 * Dessatura el material dins del shader. Les textures es conserven: si es traguessin, els materials
 * texturats (color base blanc) deixarien l'edifici completament blanc.
 * Amb `mask`, el color depèn de la posició al món i no de la malla sencera.
 */
function addSaturationControl(material: THREE.Material, saturation: { value: number }, mask: MaskUniforms | null): void {
  const mixGray = (variable: string): string =>
    `${variable} = mix(vec3(dot(${variable}, vec3(0.299, 0.587, 0.114))), ${variable}, ffcAmount);`;
  const amount = mask ? 'texture2D(ffcMask, vFfcMaskUv).r' : 'ffcSaturation';
  const declare = mask ? 'uniform sampler2D ffcMask;\nvarying vec2 vFfcMaskUv;' : 'uniform float ffcSaturation;';
  material.onBeforeCompile = (shader) => {
    if (mask) {
      Object.assign(shader.uniforms, mask);
      shader.vertexShader = shader.vertexShader
        .replace('void main() {', 'uniform vec4 ffcMaskRect;\nvarying vec2 vFfcMaskUv;\nvoid main() {')
        .replace(
          '#include <project_vertex>',
          `#include <project_vertex>
          vec4 ffcWorld = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
            ffcWorld = instanceMatrix * ffcWorld;
          #endif
          vFfcMaskUv = ((modelMatrix * ffcWorld).xz - ffcMaskRect.xy) * ffcMaskRect.zw;`
        );
    } else {
      shader.uniforms.ffcSaturation = saturation;
    }
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', `${declare}\nvoid main() {\n  float ffcAmount = ${amount};`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${mixGray('diffuseColor.rgb')}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${mixGray('totalEmissiveRadiance')}`);
  };
  material.customProgramCacheKey = () => (mask ? 'ffc-saturation-mask' : 'ffc-saturation');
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
  private readonly maskData = new Uint8Array(MASK_SIZE * MASK_SIZE);
  private readonly mask: MaskUniforms;

  constructor(private readonly bounds: WorldBounds) {
    const texture = new THREE.DataTexture(this.maskData, MASK_SIZE, MASK_SIZE, THREE.RedFormat);
    texture.minFilter = THREE.LinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.needsUpdate = true;
    this.mask = {
      ffcMask: { value: texture },
      ffcMaskRect: {
        value: new THREE.Vector4(bounds.minX, bounds.minZ, 1 / (bounds.maxX - bounds.minX), 1 / (bounds.maxZ - bounds.minZ)),
      },
    };
  }

  registerRoot(root: THREE.Object3D): void {
    if (this.registeredRoots.has(root)) return;
    this.registeredRoots.add(root);
    root.updateMatrixWorld(true);

    root.traverse((object) => {
      // `isMesh` és més robust que `instanceof` quan un asset arriba d'un
      // chunk carregat per un loader amb una instància de Three.js diferent.
      const mesh = object as THREE.Mesh;
      if (!mesh.isMesh || this.tracked.has(mesh)) return;

      mesh.updateMatrixWorld(true);
      const bounds = new THREE.Box3().setFromObject(mesh);
      const size = bounds.getSize(new THREE.Vector3());
      const building = heroBuilding(mesh.name);
      // Terra, arbres i façanes van fusionats per zones de fins a 1,2 km
      const usesMask = building === null && (mesh.name.startsWith('Calella_') || Math.max(size.x, size.z) > LARGE_MESH_M);

      const saturation = { value: 0 };
      const cloneMaterial = (source: THREE.Material): THREE.Material => {
        const material = source.clone();
        addSaturationControl(material, saturation, usesMask ? this.mask : null);
        inheritAmbientResponse(source, material);
        return material;
      };
      mesh.material = Array.isArray(mesh.material)
        ? mesh.material.map(cloneMaterial)
        : cloneMaterial(mesh.material);

      this.tracked.set(mesh, {
        bounds,
        building,
        usesMask,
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

  /** Oblida una part de la ciutat que s'ha tret de l'escena i n'allibera la memòria. */
  unregisterRoot(root: THREE.Object3D): void {
    root.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (!this.tracked.delete(mesh)) return;
      mesh.geometry.dispose();
      // Els materials són còpies d'aquesta malla; les textures són compartides i es queden
      for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) material.dispose();
    });
  }

  /**
   * Recupera el color de l'edifici fotografiat i d'un radi del seu entorn.
   * Si la zona encara no s'ha carregat, queda registrada i s'aplica quan arribi.
   */
  revealLocation(point: THREE.Vector3, radiusM = 42): number {
    const area = { point: point.clone(), radius: radiusM, progress: 1 };
    this.addArea(area);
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
    if (!this.addArea(area)) return;
    for (const entry of this.entriesInArea(area)) {
      entry.transition = { elapsed: 0, duration: durationSec };
    }
  }

  update(deltaSec: number): void {
    let growing = false;
    for (const area of this.revealedAreas) {
      if (area.progress >= 1) continue;
      area.progress = Math.min(1, area.progress + deltaSec / 1.35);
      growing = true;
    }
    if (growing) this.drawMask();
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

  /** Afegeix l'àrea si aquell lloc encara no hi era (cada foto repetida n'enviava una de nova). */
  private addArea(area: RevealedArea): boolean {
    const known = this.revealedAreas.some((a) => a.radius >= area.radius && a.point.distanceTo(area.point) < 1);
    if (known) return false;
    this.revealedAreas.push(area);
    this.drawMask();
    return true;
  }

  private drawMask(): void {
    const { minX, maxX, minZ, maxZ } = this.bounds;
    const cellX = (maxX - minX) / MASK_SIZE;
    const cellZ = (maxZ - minZ) / MASK_SIZE;
    this.maskData.fill(0);
    for (const area of this.revealedAreas) {
      const radius = area.radius * area.progress;
      const i0 = Math.max(0, Math.floor((area.point.x - radius - minX) / cellX));
      const i1 = Math.min(MASK_SIZE - 1, Math.ceil((area.point.x + radius - minX) / cellX));
      const j0 = Math.max(0, Math.floor((area.point.z - radius - minZ) / cellZ));
      const j1 = Math.min(MASK_SIZE - 1, Math.ceil((area.point.z + radius - minZ) / cellZ));
      for (let j = j0; j <= j1; j += 1) {
        for (let i = i0; i <= i1; i += 1) {
          const distance = Math.hypot(minX + (i + 0.5) * cellX - area.point.x, minZ + (j + 0.5) * cellZ - area.point.z);
          const value = Math.round(255 * Math.min(1, Math.max(0, (radius - distance) / MASK_EDGE_M)));
          const index = j * MASK_SIZE + i;
          if (value > this.maskData[index]) this.maskData[index] = value;
        }
      }
    }
    this.mask.ffcMask.value.needsUpdate = true;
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
    const entries = [...this.tracked.values()].filter((entry) => !entry.usesMask);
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
