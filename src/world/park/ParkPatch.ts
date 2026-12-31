import * as THREE from 'three';
import { fetchBinary } from '../../perf/fetchBinary';
import { carveGround, type ConvexArea } from '../../style/GroundCarving';

/**
 * Peça de terreny detallada que substitueix la del nivell dins del Parc Dalmau: alçades cada metre (LiDAR de
 * l'ICGC) i obstacles cada 25 cm. El nivell té una malla de 10 m, on no hi caben terrasses ni escales.
 *
 * Dades: public/data/parc_dalmau.json i .bin, generades per blender/build_parc_dalmau.py. A les dades, x va
 * cap a l'est i y cap al nord; aquí, z = -y.
 */

export type XY = [x: number, y: number];
export type XYZ = [x: number, y: number, z: number];

export interface ParkItem {
  k: string;
  x: number;
  y: number;
  z: number;
  /** Cap on mira, en graus: 0 = est, 90 = nord. */
  r: number;
  /** Variant d'una mateixa peça. */
  var?: number;
  c?: number;
  s?: number;
  l?: number;
  w?: number;
  top?: number;
  to?: XYZ;
  p?: number[][];
  i?: XY;
}

export interface ParkData {
  ring: XY[];
  grid: { x0: number; y0: number; cell: number; nx: number; ny: number; fine: number };
  counts: { points: number; triangles: number };
  /** Capes de color del terra: cada polígon és [contorn, ...forats], amb x i y seguits. */
  paint: [string, number[][][]][];
  stairs: { k: string; w: number; p: XYZ[]; m: number }[];
  /** `p`: x, y, base i capdamunt de cada punt. `b`: porta balustrada. `c`: coronament (1, de maó; 2, de pedra grisa). */
  walls: { k: string; t: number; p: [number, number, number, number][]; b: number; c: number }[];
  tiers: { w: number; z: number; p: XY[] }[];
  hedges: { w: number; h: number; p: XYZ[] }[];
  items: ParkItem[];
  /** Espècie, x, y, terra, base de la capçada, punta i radi. */
  trees: [string, number, number, number, number, number, number][];
  slab: { x: number; y: number; z: number };
  /** Porta del refugi: `r` és cap on mira, `half` i `len` són el passadís de davant i `boards` els plafons. */
  shelter: { x: number; y: number; z: number; r: number; half: number; len: number; boards: [number, number, number, number][] };
}

/** Capes planes del nivell: es retallen amb precisió. La resta es treu peça a peça. */
const GROUND = /^Calella_(Gespa|Herba_Seca|Terra_Urbana|Cami_Terra|Sauló|Paviment|Vorera|Vorada|Asfalt|Pati_Escola|Formigo|Pintura_\w+|Pista_\w+|Cautxu)$/;
const BUILDING = /^Calella_(Facana_|Terrat|Teula|LOD_Edificis)/;

export class ParkPatch {
  private readonly heights: Int16Array;
  private readonly solids: Uint8Array;
  /** Vèrtexs del terra (x, y, z) en metres. */
  readonly positions: Float32Array;
  readonly triangles: Uint16Array;
  /** Contorn en coordenades (x, z) del món. */
  readonly ring: [number, number][];
  private readonly areas: ConvexArea[];
  private readonly box = new THREE.Box2();
  private readonly fineNx: number;
  private readonly fineNy: number;

  static async load(baseUrl = import.meta.env.BASE_URL + 'data/'): Promise<ParkPatch> {
    const [res, buffer] = await Promise.all([fetch(baseUrl + 'parc_dalmau.json'), fetchBinary(baseUrl + 'parc_dalmau.bin')]);
    if (!res.ok) throw new Error(`parc_dalmau.json (${res.status})`);
    return new ParkPatch((await res.json()) as ParkData, buffer);
  }

  constructor(
    readonly data: ParkData,
    buffer: ArrayBuffer
  ) {
    const { nx, ny, cell, fine } = data.grid;
    const { points, triangles } = data.counts;
    let at = 0;
    const take = (bytes: number): ArrayBuffer => buffer.slice(at, (at += bytes));
    this.heights = new Int16Array(take(nx * ny * 2));
    const { x0, y0 } = data.grid;
    this.positions = Float32Array.from(new Int16Array(take(points * 6)), (v, i) => v / 100 + (i % 3 === 0 ? x0 : i % 3 === 2 ? -y0 : 0));
    this.triangles = new Uint16Array(take(triangles * 6));
    this.solids = new Uint8Array(buffer.slice(at));
    this.fineNx = Math.round((nx * cell) / fine);
    this.fineNy = Math.round((ny * cell) / fine);
    this.ring = data.ring.map(([x, y]) => [x, -y]);
    for (const [x, z] of this.ring) this.box.expandByPoint(new THREE.Vector2(x, z));
    const contour = this.ring.map(([x, z]) => new THREE.Vector2(x, z));
    this.areas = THREE.ShapeUtils.triangulateShape(contour, []).map((t) => t.map((i) => this.ring[i]));
  }

  contains(x: number, z: number): boolean {
    const { min, max } = this.box;
    if (x < min.x || x > max.x || z < min.y || z > max.y) return false;
    const p = this.ring;
    let hit = false;
    for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
      if (p[i][1] > z !== p[j][1] > z && x < ((p[j][0] - p[i][0]) * (z - p[i][1])) / (p[j][1] - p[i][1]) + p[i][0]) hit = !hit;
    }
    return hit;
  }

  heightAt(x: number, z: number): number {
    const { x0, y0, cell, nx, ny } = this.data.grid;
    const fx = THREE.MathUtils.clamp((x - x0) / cell, 0, nx - 1.001);
    const fy = THREE.MathUtils.clamp((-z - y0) / cell, 0, ny - 1.001);
    const i = Math.floor(fx);
    const j = Math.floor(fy);
    const u = fx - i;
    const v = fy - j;
    const h = this.heights;
    const k = j * nx + i;
    return (h[k] * (1 - u) * (1 - v) + h[k + 1] * u * (1 - v) + h[k + nx] * (1 - u) * v + h[k + nx + 1] * u * v) / 100;
  }

  isSolid(x: number, z: number): boolean {
    const { x0, y0, fine } = this.data.grid;
    const i = Math.floor((x - x0) / fine);
    const j = Math.floor((-z - y0) / fine);
    if (i < 0 || j < 0 || i >= this.fineNx || j >= this.fineNy) return false;
    const k = j * this.fineNx + i;
    return ((this.solids[k >> 3] >> (k & 7)) & 1) === 1;
  }

  /** Buida la màscara de col·lisions del nivell dins del parc: els arbres, tanques i jocs d'abans ja no hi són. */
  clearMask(bits: Uint8Array, mask: { x0: number; z0: number; cell: number; nx: number; nz: number }): void {
    const { min, max } = this.box;
    for (let row = Math.floor((min.y - mask.z0) / mask.cell); row <= (max.y - mask.z0) / mask.cell; row++) {
      for (let col = Math.floor((min.x - mask.x0) / mask.cell); col <= (max.x - mask.x0) / mask.cell; col++) {
        const x = mask.x0 + (col + 0.5) * mask.cell;
        const z = mask.z0 + (row + 0.5) * mask.cell;
        if (!this.contains(x, z)) continue;
        const k = row * mask.nx + col;
        bits[k >> 3] &= ~(1 << (k & 7));
      }
    }
  }

  /** Obre el forat del parc en una part de la ciutat acabada de carregar. */
  cutFrom(root: THREE.Object3D): void {
    root.updateMatrixWorld(true);
    const { min, max } = this.box;
    const meshes: THREE.Mesh[] = [];
    root.traverse((o) => {
      if (o instanceof THREE.Mesh) meshes.push(o);
    });
    for (const mesh of meshes) {
      const bounds = new THREE.Box3().setFromObject(mesh);
      if (bounds.min.x > max.x || bounds.max.x < min.x || bounds.min.z > max.y || bounds.max.z < min.y) continue;
      const name = (mesh.material as THREE.Material).name;
      if (GROUND.test(name)) carveGround(mesh, this.areas);
      else this.removePieces(mesh, BUILDING.test(name));
    }
  }

  /** Treu les peces soltes (arbres, bancs, jocs) amb el centre dins del parc. D'un edifici, només el que hi cap sencer. */
  private removePieces(mesh: THREE.Mesh, whole: boolean): void {
    const geometry = mesh.geometry as THREE.BufferGeometry;
    const pos = geometry.getAttribute('position');
    const index = geometry.getIndex();
    const count = index ? index.count : pos.count;
    const at = (k: number): number => (index ? index.getX(k) : k);
    const { min, max } = this.box;
    const ids = new Map<string, number>();
    const parent: number[] = [];
    const find = (i: number): number => {
      while (parent[i] !== i) i = parent[i] = parent[parent[i]];
      return i;
    };
    const v = new THREE.Vector3();
    const corner = new Int32Array(count).fill(-1);
    const points: THREE.Vector3[] = [];
    const MARGIN = 12;
    for (let k = 0; k < count; k++) {
      v.fromBufferAttribute(pos, at(k)).applyMatrix4(mesh.matrixWorld);
      if (v.x < min.x - MARGIN || v.x > max.x + MARGIN || v.z < min.y - MARGIN || v.z > max.y + MARGIN) continue;
      const key = `${Math.round(v.x * 20)},${Math.round(v.y * 20)},${Math.round(v.z * 20)}`;
      let id = ids.get(key);
      if (id === undefined) {
        id = parent.length;
        ids.set(key, id);
        parent.push(id);
        points.push(v.clone());
      }
      corner[k] = id;
    }
    if (parent.length === 0) return;
    for (let k = 0; k < count; k += 3) {
      const [a, b, c] = [corner[k], corner[k + 1], corner[k + 2]];
      const known = [a, b, c].filter((i) => i >= 0);
      for (let n = 1; n < known.length; n++) parent[find(known[n])] = find(known[0]);
    }
    const boxes = new Map<number, { box: THREE.Box2; outside: boolean }>();
    points.forEach((p, i) => {
      const r = find(i);
      const part = boxes.get(r) ?? { box: new THREE.Box2(), outside: false };
      part.box.expandByPoint(new THREE.Vector2(p.x, p.z));
      if (whole && !part.outside && !this.contains(p.x, p.z)) part.outside = true;
      boxes.set(r, part);
    });
    const gone = new Set<number>();
    const centre = new THREE.Vector2();
    for (const [r, part] of boxes) {
      part.box.getCenter(centre);
      if (whole ? !part.outside : this.contains(centre.x, centre.y)) gone.add(r);
    }
    if (gone.size === 0) return;
    const keep: number[] = [];
    for (let k = 0; k < count; k += 3) {
      if (corner[k] >= 0 && gone.has(find(corner[k]))) continue;
      keep.push(at(k), at(k + 1), at(k + 2));
    }
    geometry.setIndex(keep);
  }
}
