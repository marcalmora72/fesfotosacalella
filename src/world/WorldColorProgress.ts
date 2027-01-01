import * as THREE from 'three';
import { inheritAmbientResponse } from '../style/LowPolyStyle';

interface TrackedMesh {
  bounds: THREE.Box3;
  /** Edifici singular al qual pertany la malla: si es reconeix a la foto, es pinta sencer. */
  building: string | null;
  /** 0 = gris fora dels cercles revelats, 1 = color original. Compartit amb els materials de la malla. */
  saturation: { value: number };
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
/** Distància màxima (m) entre el lloc fotografiat i el seu edifici singular. */
const OWN_BUILDING_M = 5;
/** Durada (s) de la recuperació del color després d'una foto, i del canvi d'opció a Configuració. */
const REVEAL_SEC = 1.35;

export interface WorldBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

interface SharedUniforms {
  ffcMask: { value: THREE.DataTexture };
  /** Origen (x, z) i inversa de la mida del món que cobreix la màscara. */
  ffcMaskRect: { value: THREE.Vector4 };
  /** 1 = tota la ciutat a color, sigui quina sigui la màscara. */
  ffcWholeCity: { value: number };
}

/**
 * Dessatura el material dins del shader. Les textures es conserven: si es traguessin, els materials
 * texturats (color base blanc) deixarien l'edifici completament blanc.
 * El color depèn de la posició al món (màscara) i, als edificis reconeguts, de la malla sencera.
 */
function addSaturationControl(material: THREE.Material, saturation: { value: number }, shared: SharedUniforms): void {
  const mixGray = (variable: string): string =>
    `${variable} = mix(vec3(dot(${variable}, vec3(0.299, 0.587, 0.114))), ${variable}, ffcAmount);`;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, shared, { ffcSaturation: saturation });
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
    shader.fragmentShader = shader.fragmentShader
      .replace(
        'void main() {',
        `uniform sampler2D ffcMask;
        uniform float ffcSaturation;
        uniform float ffcWholeCity;
        varying vec2 vFfcMaskUv;
        void main() {
          float ffcAmount = max(texture2D(ffcMask, vFfcMaskUv).r, max(ffcSaturation, ffcWholeCity));`
      )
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
 * recupera el color quan el jugador en fa una fotografia. A Configuració es pot
 * triar de veure-la tota a color (setWholeCity) sense perdre aquest progrés.
 *
 * Només treballa amb objectes 3D registrats. El HUD, la càmera i els menús
 * continuen sent DOM/UI i no es veuen afectats.
 */
export class WorldColorProgress {
  private readonly registeredRoots = new WeakSet<THREE.Object3D>();
  private readonly tracked = new Map<THREE.Mesh, TrackedMesh>();
  private readonly revealedAreas: RevealedArea[] = [];
  private readonly maskData = new Uint8Array(MASK_SIZE * MASK_SIZE);
  private readonly shared: SharedUniforms;
  private wholeCity = false;

  constructor(private readonly bounds: WorldBounds) {
    const texture = new THREE.DataTexture(this.maskData, MASK_SIZE, MASK_SIZE, THREE.RedFormat);
    texture.minFilter = THREE.LinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.needsUpdate = true;
    this.shared = {
      ffcMask: { value: texture },
      ffcMaskRect: {
        value: new THREE.Vector4(bounds.minX, bounds.minZ, 1 / (bounds.maxX - bounds.minX), 1 / (bounds.maxZ - bounds.minZ)),
      },
      ffcWholeCity: { value: 0 },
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
      const saturation = { value: 0 };
      const cloneMaterial = (source: THREE.Material): THREE.Material => {
        const material = source.clone();
        addSaturationControl(material, saturation, this.shared);
        inheritAmbientResponse(source, material);
        return material;
      };
      mesh.material = Array.isArray(mesh.material)
        ? mesh.material.map(cloneMaterial)
        : cloneMaterial(mesh.material);

      this.tracked.set(mesh, { bounds, building: heroBuilding(mesh.name), saturation });
    });

    // Zones ja fotografiades abans que arribés aquesta part de la ciutat
    this.paintRecognisedBuildings();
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
  revealLocation(point: THREE.Vector3, radiusM = 42): void {
    this.addArea({ point: point.clone(), radius: radiusM, progress: 1 });
  }

  /** Inicia una recuperació gradual. Només s'ha d'invocar quan el visor ja s'ha tancat. */
  beginReveal(point: THREE.Vector3, radiusM = 42): void {
    this.addArea({ point: point.clone(), radius: radiusM, progress: 0 });
  }

  /**
   * Tota la ciutat a color, o només els llocs fotografiats. No toca les zones ja recuperades:
   * en tornar enrere, la ciutat queda com estava, amb les fotos que s'hagin fet mentrestant.
   */
  setWholeCity(on: boolean, animate = true): void {
    this.wholeCity = on;
    if (!animate) this.shared.ffcWholeCity.value = on ? 1 : 0;
  }

  /** Dibuixa un instant amb tota la ciutat a color, sense tocar el progrés: les fotos sempre són en color. */
  inFullColor<T>(draw: () => T): T {
    const whole = this.shared.ffcWholeCity;
    const before = whole.value;
    whole.value = 1;
    try {
      return draw();
    } finally {
      whole.value = before;
    }
  }

  update(deltaSec: number): void {
    const step = deltaSec / REVEAL_SEC;
    const whole = this.shared.ffcWholeCity;
    whole.value = this.wholeCity ? Math.min(1, whole.value + step) : Math.max(0, whole.value - step);

    const growing = this.revealedAreas.filter((area) => area.progress < 1);
    if (growing.length === 0) return;
    for (const area of growing) area.progress = Math.min(1, area.progress + step);
    this.paint();
  }

  /** Zones a color per al plànol; `undefined` si tota la ciutat és a color. */
  getRevealZones(): RevealZone[] | undefined {
    if (this.wholeCity) return undefined;
    return this.revealedAreas.map((area) => ({
      x: area.point.x,
      z: area.point.z,
      radius: area.radius,
      progress: area.progress,
    }));
  }

  /** Afegeix l'àrea si aquell lloc encara no hi era (cada foto repetida n'enviava una de nova). */
  private addArea(area: RevealedArea): void {
    const known = this.revealedAreas.some((a) => a.radius >= area.radius && a.point.distanceTo(area.point) < 1);
    if (known) return;
    this.revealedAreas.push(area);
    this.paint();
  }

  private paint(): void {
    this.drawMask();
    this.paintRecognisedBuildings();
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
    this.shared.ffcMask.value.needsUpdate = true;
  }

  /**
   * L'edifici de cada foto es pinta sencer, encara que surti del cercle (la Llobet-Guri fa més de
   * 100 m). Els edificis singulars veïns no: només agafen el color que els toca dins del cercle.
   */
  private paintRecognisedBuildings(): void {
    const buildings = new Map<string, TrackedMesh[]>();
    for (const entry of this.tracked.values()) {
      if (entry.building === null) continue;
      const pieces = buildings.get(entry.building);
      if (pieces) pieces.push(entry);
      else buildings.set(entry.building, [entry]);
    }
    const amounts = new Map<string, number>();
    for (const area of this.revealedAreas) {
      const own = this.ownBuilding(area.point, buildings);
      if (own) amounts.set(own, Math.max(amounts.get(own) ?? 0, area.progress));
    }
    for (const [name, pieces] of buildings) {
      for (const piece of pieces) piece.saturation.value = amounts.get(name) ?? 0;
    }
  }

  /** Edifici singular més proper al punt. Si les caixes de diversos el contenen, el més petit. */
  private ownBuilding(point: THREE.Vector3, buildings: Map<string, TrackedMesh[]>): string | null {
    let best: { name: string; distance: number; area: number } | null = null;
    for (const [name, pieces] of buildings) {
      const distance = Math.min(...pieces.map(({ bounds }) => distanceOnPlan(bounds, point)));
      if (distance > OWN_BUILDING_M) continue;
      const size = pieces.reduce((box, { bounds }) => box.union(bounds), new THREE.Box3()).getSize(new THREE.Vector3());
      const area = size.x * size.z;
      if (!best || distance < best.distance || (distance === best.distance && area < best.area)) best = { name, distance, area };
    }
    return best?.name ?? null;
  }
}

/** Distància (m) vista des de dalt; 0 si el punt és dins de la caixa. */
function distanceOnPlan(bounds: THREE.Box3, point: THREE.Vector3): number {
  const dx = Math.max(bounds.min.x - point.x, 0, point.x - bounds.max.x);
  const dz = Math.max(bounds.min.z - point.z, 0, point.z - bounds.max.z);
  return Math.hypot(dx, dz);
}
