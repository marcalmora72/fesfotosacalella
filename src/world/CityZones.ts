import * as THREE from 'three';
import type { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeStaticShadows } from '../perf/shadowOnly';
import { applyTextureFallback } from './TextureFallback';

/**
 * Càrrega per zones de la ciutat i nivell de detall (LOD) dels edificis.
 *
 * blender/split_level_zones.mjs parteix el nivell en zones de 1.250 m (public/models/zones/):
 *  - `zone_<i>_<j>.gltf`          terra, carrers, arbres, mar i caixes LOD dels edificis (lleuger)
 *  - `zone_<i>_<j>_edificis.gltf` façanes i cobertes detallades (el que pesa)
 *  - `zone_comu.gltf`             fanals del GLB (calen d'entrada per als llums de nit)
 *
 * En arrencar només s'espera la zona on apareix el jugador; la resta es baixa en segon pla, primer
 * les bases (de la més propera a la més llunyana) i els edificis detallats a mesura que el jugador
 * (o el teleobjectiu) s'hi acosta. Cada zona es divideix en cel·les de 312,5 m: a prop es veuen els
 * edificis detallats i de lluny una caixa simple de cada edifici (un sol material per cel·la).
 */

export interface ZoneRect {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

interface ZonePartInfo {
  url: string;
  bytes: number;
}

interface ZoneInfo {
  id: string;
  rect: ZoneRect | null;
  base: ZonePartInfo | null;
  detail: ZonePartInfo | null;
  cells: { id: string; rect: ZoneRect }[];
}

export interface ZonesIndex {
  version: number;
  zones: ZoneInfo[];
}

type PartState = 'none' | 'loading' | 'loaded' | 'error';

interface ZoneRuntime {
  info: ZoneInfo;
  base: PartState;
  detail: PartState;
}

interface CellRuntime {
  id: string;
  rect: ZoneRect;
  zone: ZoneRuntime;
  detail: THREE.Object3D[];
  far: THREE.Object3D[];
  /** Ara mateix es mostra el detall (si s'ha carregat). */
  showDetail: boolean;
  /** Les ombres de les façanes ja són en una sola peça (mergeStaticShadows). */
  hasMergedShadow: boolean;
}

/** Distància (m, ja corregida pel zoom) fins on es veuen els edificis detallats. */
const LOD_DETAIL_DIST = 300;
/** Marge per no alternar detall/caixa en el límit. */
const LOD_HYSTERESIS = 30;
/** A quina distància (corregida pel zoom) comencem a baixar els edificis detallats d'una zona. */
const DETAIL_PREFETCH_DIST = LOD_DETAIL_DIST + 350;
/** Camp de visió de referència per corregir el LOD amb el zoom (lent de 24 mm al visor ≈ 60°). */
const REFERENCE_FOV_DEG = 60;
/** Fins a aquesta alçada (m) la càmera es considera a peu de carrer per al LOD. */
const VIEW_HEIGHT_FREE = 40;
/** Cada quant es revisen les cel·les (s). */
const UPDATE_PERIOD = 0.25;
/** Quants fitxers es baixen alhora en segon pla. */
const MAX_PARALLEL = 2;

function distToRect(r: ZoneRect, x: number, z: number): number {
  const dx = Math.max(r.minX - x, 0, x - r.maxX);
  const dz = Math.max(r.minZ - z, 0, z - r.maxZ);
  return Math.hypot(dx, dz);
}

export class CityZones {
  readonly root = new THREE.Group();
  private readonly zones: ZoneRuntime[] = [];
  private readonly cells = new Map<string, CellRuntime>();
  private readonly materials = new Map<string, THREE.Material>();
  private readonly queue: { zone: ZoneRuntime; part: 'base' | 'detail' }[] = [];
  private active = 0;
  private timer = UPDATE_PERIOD;
  private viewX = 0;
  private viewZ = 0;
  /** Alçada de la càmera per sobre dels terrats (des d'un mirador alt, tot queda més lluny). */
  private viewHeight = 0;
  private zoom = 1;
  private onLoadedListeners: ((obj: THREE.Object3D) => void)[] = [];
  /** Feina que s'espera abans d'ensenyar una part nova (preparar-ne els materials a la gràfica). */
  beforeShow: ((obj: THREE.Object3D) => Promise<void>) | null = null;
  private loadedBytes = 0;
  private started = false;
  /** Espai del tutorial (vegeu TutorialStage.ts): mentre hi és, substitueix la ciutat. */
  private sector: THREE.Object3D | null = null;
  /** Parts ja baixades que esperen fora de l'escena que es tregui l'espai del tutorial. */
  private readonly held: THREE.Object3D[] = [];
  private preparing: Promise<boolean> | null = null;

  constructor(
    private readonly gltfLoader: GLTFLoader,
    private readonly baseUrl: string,
    index: ZonesIndex
  ) {
    this.root.name = 'Calella_Base_City';
    for (const info of index.zones) {
      const zone: ZoneRuntime = { info, base: info.base ? 'none' : 'loaded', detail: info.detail ? 'none' : 'loaded' };
      this.zones.push(zone);
      for (const c of info.cells) {
        this.cells.set(c.id, { id: c.id, rect: c.rect, zone, detail: [], far: [], showDetail: false, hasMergedShadow: false });
      }
    }
  }

  /** Baixa l'índex de zones. Retorna null si el nivell encara és d'un sol fitxer. */
  static async fetchIndex(baseUrl: string): Promise<ZonesIndex | null> {
    try {
      const res = await fetch(baseUrl + 'zones.json');
      if (!res.ok) return null;
      return (await res.json()) as ZonesIndex;
    } catch {
      return null;
    }
  }

  /** Cada part que arriba (abans de sortir a l'escena) passa per aquests oients: estil, fanals… */
  onPartLoaded(cb: (obj: THREE.Object3D) => void): void {
    this.onLoadedListeners.push(cb);
  }

  /**
   * Carrega i espera el mínim per començar a jugar: els fanals comuns i la zona sencera (base i
   * edificis) on apareix el jugador. La resta queda a la cua en segon pla.
   */
  async loadInitial(x: number, z: number): Promise<void> {
    this.viewX = x;
    this.viewZ = z;
    const first = this.zones.filter((zn) => zn.info.rect === null || distToRect(zn.info.rect, x, z) === 0);
    await Promise.all(
      first.flatMap((zn) => [this.loadPart(zn, 'base'), this.loadPart(zn, 'detail')])
    );
    this.refreshCells(true);
  }

  /**
   * Alternativa a `loadInitial` per al tutorial: només els fanals comuns i un retall de la ciutat
   * (blender/build_tutorial_sector.mjs). Llança un error si el retall no es pot carregar.
   */
  async loadSector(url: string, bytes: number): Promise<void> {
    const common = this.zones.filter((zn) => zn.info.rect === null);
    const [gltf] = await Promise.all([this.gltfLoader.loadAsync(url), ...common.map((zn) => this.loadPart(zn, 'base'))]);
    applyTextureFallback(gltf, url);
    this.sector = gltf.scene;
    this.sector.name = 'Calella_Espai_Tutorial';
    this.shareMaterials(this.sector);
    for (const cb of this.onLoadedListeners) cb(this.sector);
    this.root.add(this.sector);
    this.loadedBytes += bytes;
  }

  /** Baixa, sense ensenyar-les, les zones que han de substituir el retall. Fals si alguna ha fallat. */
  prepareZones(ids: readonly string[]): Promise<boolean> {
    this.preparing ??= (async () => {
      const wanted = this.zones.filter((zn) => ids.includes(zn.info.id));
      for (const zn of wanted) {
        if (zn.base === 'error') zn.base = 'none';
        if (zn.detail === 'error') zn.detail = 'none';
      }
      await Promise.all(wanted.flatMap((zn) => [this.loadPart(zn, 'base'), this.loadPart(zn, 'detail')]));
      this.preparing = null;
      return wanted.every((zn) => zn.base === 'loaded' && zn.detail === 'loaded');
    })();
    return this.preparing;
  }

  /** Canvia el retall per les zones ja preparades. Retorna el retall, ja fora de l'escena. */
  replaceSector(): THREE.Object3D | null {
    const old = this.sector;
    this.sector = null;
    old?.removeFromParent();
    if (this.held.length > 0) this.root.add(...this.held.splice(0));
    this.refreshCells(true);
    return old;
  }

  /**
   * Comença a baixar la resta de zones en segon pla. main.ts la crida quan el joc ja s'ha engegat,
   * perquè aquestes baixades no competeixin amb les que calen per començar a jugar.
   */
  startBackground(): void {
    if (this.started) return;
    this.started = true;
    this.scheduleBackground();
  }

  /** Cridat cada fotograma amb la càmera activa (també la del visor, amb el seu zoom). */
  update(deltaSec: number, camera: THREE.PerspectiveCamera): void {
    this.timer += deltaSec;
    if (this.timer < UPDATE_PERIOD) return;
    this.timer = 0;
    this.viewX = camera.position.x;
    this.viewZ = camera.position.z;
    this.viewHeight = Math.max(0, camera.position.y - VIEW_HEIGHT_FREE);
    const half = (Math.min(Math.max(camera.fov, 1), 179) * Math.PI) / 360;
    this.zoom = Math.max(1, Math.tan((REFERENCE_FOV_DEG * Math.PI) / 360) / Math.tan(half));
    this.refreshCells(false);
    this.mergeNextShadow();
    if (this.started) this.requestNearbyDetails();
  }

  /** Bytes baixats fins ara (per a depuració). */
  getLoadedBytes(): number {
    return this.loadedBytes;
  }

  /** Força el detall de tota la ciutat (p. ex. captures de prova) i espera que arribi. */
  async loadEverything(): Promise<void> {
    await Promise.all(this.zones.flatMap((zn) => [this.loadPart(zn, 'base'), this.loadPart(zn, 'detail')]));
  }

  // ---------------------------------------------------------------------------

  private scheduleBackground(): void {
    // Bases de totes les zones, de la més propera a la més llunyana (són lleugeres: terra i caixes)
    const byDist = [...this.zones]
      .filter((zn) => zn.info.rect)
      .sort((a, b) => distToRect(a.info.rect!, this.viewX, this.viewZ) - distToRect(b.info.rect!, this.viewX, this.viewZ));
    for (const zn of byDist) if (zn.base === 'none') this.enqueue(zn, 'base');
    this.requestNearbyDetails();
  }

  private requestNearbyDetails(): void {
    for (const zn of this.zones) {
      if (zn.detail !== 'none' || !zn.info.rect) continue;
      const near = zn.info.cells.some((c) => distToRect(c.rect, this.viewX, this.viewZ) / this.zoom < DETAIL_PREFETCH_DIST);
      if (near) this.enqueue(zn, 'detail', true);
    }
  }

  private enqueue(zone: ZoneRuntime, part: 'base' | 'detail', urgent = false): void {
    if (this.queue.some((q) => q.zone === zone && q.part === part)) return;
    const item = { zone, part };
    if (urgent) this.queue.unshift(item);
    else this.queue.push(item);
    this.pump();
  }

  private pump(): void {
    while (this.active < MAX_PARALLEL && this.queue.length > 0) {
      const { zone, part } = this.queue.shift()!;
      if ((part === 'base' ? zone.base : zone.detail) !== 'none') continue;
      this.active++;
      this.loadPart(zone, part).finally(() => {
        this.active--;
        this.pump();
      });
    }
  }

  private async loadPart(zone: ZoneRuntime, part: 'base' | 'detail'): Promise<void> {
    const info = part === 'base' ? zone.info.base : zone.info.detail;
    const state = part === 'base' ? zone.base : zone.detail;
    if (!info || state === 'loaded' || state === 'loading') return;
    const set = (s: PartState): void => {
      if (part === 'base') zone.base = s;
      else zone.detail = s;
    };
    set('loading');
    try {
      const gltf = await this.gltfLoader.loadAsync(this.baseUrl + info.url);
      const obj = gltf.scene;
      obj.name = `Calella_Zona_${zone.info.id}_${part}`;
      applyTextureFallback(gltf, info.url);
      this.shareMaterials(obj);
      for (const cb of this.onLoadedListeners) cb(obj);
      this.indexCells(obj);
      // Amb l'espai del tutorial encara posat, ja es prepararà tot junt en obrir la ciutat
      if (!this.sector) await this.beforeShow?.(obj);
      if (this.sector && zone.info.rect) this.held.push(obj);
      else this.root.add(obj);
      this.loadedBytes += info.bytes;
      set('loaded');
      this.refreshCells(true);
    } catch (err) {
      console.warn(`No s'ha pogut carregar la zona ${zone.info.id} (${part}):`, err);
      set('error');
    }
  }

  /**
   * Cada fitxer porta les seves còpies dels materials: ens quedem amb una sola instància per nom
   * (menys programes i textures a la GPU, i la pluja i la nit s'apliquen a tota la ciutat alhora).
   */
  private shareMaterials(obj: THREE.Object3D): void {
    const dropped = new Set<THREE.Material>();
    obj.traverse((child) => {
      const mesh = child as THREE.Mesh;
      if (!mesh.isMesh || Array.isArray(mesh.material)) return;
      const mat = mesh.material;
      const shared = this.materials.get(mat.name);
      if (!shared) {
        this.materials.set(mat.name, mat);
      } else if (shared !== mat) {
        mesh.material = shared;
        dropped.add(mat);
      }
    });
    for (const mat of dropped) {
      const std = mat as THREE.MeshStandardMaterial;
      std.map?.dispose();
      std.emissiveMap?.dispose();
      mat.dispose();
    }
  }

  private indexCells(obj: THREE.Object3D): void {
    obj.traverse((child) => {
      const cellId = child.userData.ffc_cell as string | undefined;
      const lod = child.userData.ffc_lod as string | undefined;
      if (!cellId || !lod) return;
      const cell = this.cells.get(cellId);
      if (!cell) return;
      if (lod === 'far') cell.far.push(child);
      else cell.detail.push(child);
    });
  }

  /**
   * Les façanes d'una cel·la són desenes de malles, una per material, i a l'ombra totes són iguals:
   * es fusionen d'una cel·la en una. Es fa ja en joc, quan els edificis singulars han tret els genèrics.
   */
  private mergeNextShadow(): void {
    if (this.sector || !this.root.parent) return;
    for (const cell of this.cells.values()) {
      if (!cell.showDetail || cell.hasMergedShadow) continue;
      cell.hasMergedShadow = true;
      const shadow = mergeStaticShadows(...cell.detail);
      this.root.parent.add(shadow);
      cell.detail.push(shadow);
      return;
    }
  }

  private refreshCells(force: boolean): void {
    for (const cell of this.cells.values()) {
      const d = Math.hypot(distToRect(cell.rect, this.viewX, this.viewZ), this.viewHeight) / this.zoom;
      const want = cell.showDetail ? d < LOD_DETAIL_DIST + LOD_HYSTERESIS : d < LOD_DETAIL_DIST - LOD_HYSTERESIS;
      const detailReady = cell.zone.detail === 'loaded' && cell.detail.length > 0;
      const show = want && detailReady;
      if (!force && show === cell.showDetail) continue;
      cell.showDetail = show;
      for (const o of cell.detail) o.visible = show;
      // Sense caixes LOD (cel·la sense edificis genèrics) no hi ha res a amagar
      for (const o of cell.far) o.visible = !show;
    }
  }
}
