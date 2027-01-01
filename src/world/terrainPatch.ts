import * as THREE from 'three';
import { meshIslands } from './meshIslands';

/**
 * Relleu corregit entre la rotonda del càmping El Far i el mirador Lluís Companys.
 *
 * El relleu del nivell (graella de 10 m) hi fa un pendent continu, i a la realitat la N-II hi passa plana, tallada a la roca, amb
 * l'esplanada del mirador al costat. Aquí es canvien uns quants nodes en carregar, sense regenerar la ciutat.
 *
 * Font: model d'elevacions del terreny de l'ICGC (LiDAR 2021-2023, 50 cm; CC BY 4.0), consultat a cada node.
 * El node (-930, 420) hi cau dins del talús: porta la cota de la calçada, que és a dos metres.
 *
 * El turó de Les Torretes i Puig de Popa són massa nodes per escriure'ls aquí: arriben a public/data/relleu_popa.json
 * (blender/build_puig_de_popa.py), amb la mateixa font.
 */

/** Tros de graella amb alçades noves (cm, files de nord a sud); null vol dir que el node no es toca. */
export interface ReliefFile {
  x0: number;
  z0: number;
  nx: number;
  nz: number;
  cm: (number | null)[];
  /** Eixos dels camins nous: x, z alternats, en decímetres, i mitja amplada en metres. */
  eixos: { mig: number; xz: number[] }[];
}

export interface TerrainGrid {
  x0: number;
  z0: number;
  cell: number;
  nx: number;
  nz: number;
}

/** z del node → alçada real (m) als nodes x = -940, -930 i -920. */
const REAL_HEIGHTS: Readonly<Record<number, readonly [number, number, number]>> = {
  410: [17.5, 17.2, 10.1],
  420: [17.3, 17.1, 9.1],
  430: [17.1, 17, 9],
  440: [16.9, 17, 11.3],
  450: [16.6, 17, 11.9],
  460: [17.1, 16.9, 14.7],
  470: [17.2, 16.8, 14.7],
  480: [17.4, 16.7, 16.5],
  490: [16.7, 16.6, 16.8],
  500: [16.1, 16.5, 16.5],
  510: [16.1, 16.5, 16.2],
  520: [16, 16.4, 15.9],
  530: [15.9, 14.2, 11.1],
};
const FIRST_X = -940;
/**
 * Davant de l'entrada del Museu del Turisme (cantonada de Sant Pere amb la N-II): x, z, alçada real (m). El nivell hi feia un pendent
 * d'un metre que tapava mitja porta. Mesurat amb Street View (±0,2 m); han de coincidir amb blender/heroes/llobet_guri.py.
 */
const MUSEU_HEIGHTS: readonly (readonly [number, number, number])[] = [
  [240, -390, 9.7],
  [250, -390, 8.6],
  [240, -380, 8.85],
  [250, -380, 8.45],
  [260, -380, 8.6],
];
/** Parts d'edifici: pugen o baixen senceres, sense inclinar-se amb el pendent. */
const BUILDING_PARTS = /^Calella_(Facana_|Terrat|Teula|LOD_Edificis)/;

/**
 * Interpola la graella sobre els mateixos triangles que la malla del terreny (diagonal sud-oest → nord-est).
 * `at` rep la columna i la fila comptada de sud a nord, com a Blender.
 */
export function sampleTerrain(t: TerrainGrid, x: number, z: number, at: (i: number, j: number) => number): number {
  const fx = (x - t.x0) / t.cell;
  const fy = t.nz - 1 - (z - t.z0) / t.cell;
  const i = Math.min(Math.max(Math.floor(fx), 0), t.nx - 2);
  const j = Math.min(Math.max(Math.floor(fy), 0), t.nz - 2);
  const u = THREE.MathUtils.clamp(fx - i, 0, 1);
  const v = THREE.MathUtils.clamp(fy - j, 0, 1);
  const h00 = at(i, j);
  const h10 = at(i + 1, j);
  const h01 = at(i, j + 1);
  const h11 = at(i + 1, j + 1);
  return u >= v ? h00 + u * (h10 - h00) + v * (h11 - h10) : h00 + v * (h01 - h00) + u * (h11 - h01);
}

export class TerrainPatch {
  /** Canvi d'alçada (m) de cada node tocat. */
  private readonly delta = new Map<number, number>();
  /** Una capsa per cada tros corregit, perquè la ciutat que hi ha entremig no s'hagi de repassar. */
  private readonly boxes: THREE.Box2[] = [];

  /** Corregeix `heights` (cm, files de nord a sud) i recorda quant s'ha mogut cada node. */
  constructor(
    private readonly grid: TerrainGrid,
    private readonly heights: Int16Array,
    relief: ReliefFile | null = null
  ) {
    const west = new THREE.Box2();
    const museum = new THREE.Box2();
    relief?.cm.forEach((cm, k) => {
      if (cm !== null) this.setNode(relief.x0 + (k % relief.nx) * grid.cell, relief.z0 + Math.floor(k / relief.nx) * grid.cell, cm, west);
    });
    for (const [key, row] of Object.entries(REAL_HEIGHTS)) {
      row.forEach((height, k) => this.setNode(FIRST_X + k * grid.cell, Number(key), Math.round(height * 100), west));
    }
    for (const [x, z, height] of MUSEU_HEIGHTS) this.setNode(x, z, Math.round(height * 100), museum);
    this.boxes.push(west.expandByScalar(grid.cell), museum.expandByScalar(grid.cell));
  }

  private setNode(x: number, z: number, cm: number, box: THREE.Box2): void {
    const { x0, z0, cell, nx } = this.grid;
    const index = Math.round((z - z0) / cell) * nx + Math.round((x - x0) / cell);
    this.delta.set(index, (this.delta.get(index) ?? 0) + (cm - this.heights[index]) / 100);
    this.heights[index] = cm;
    box.expandByPoint(new THREE.Vector2(x, z));
  }

  /** Metres que ha pujat (o baixat) el terra en aquest punt respecte del nivell original. */
  deltaAt(x: number, z: number): number {
    if (!this.boxes.some(({ min, max }) => x >= min.x && x <= max.x && z >= min.y && z <= max.y)) return 0;
    const t = this.grid;
    return sampleTerrain(t, x, z, (i, j) => this.delta.get((t.nz - 1 - j) * t.nx + i) ?? 0);
  }

  private groundAt(x: number, z: number): number {
    const t = this.grid;
    return sampleTerrain(t, x, z, (i, j) => this.heights[(t.nz - 1 - j) * t.nx + i] / 100);
  }

  /** Mou la malla d'una zona de la ciutat acabada de carregar perquè segueixi el relleu corregit. */
  applyTo(root: THREE.Object3D): void {
    root.updateMatrixWorld(true);
    const v = new THREE.Vector3();
    const buildings: THREE.Mesh[] = [];
    root.traverse((child) => {
      if (!(child instanceof THREE.Mesh)) return;
      const geometry = child.geometry as THREE.BufferGeometry;
      if (!geometry.boundingBox) geometry.computeBoundingBox();
      const bounds = geometry.boundingBox!.clone().applyMatrix4(child.matrixWorld);
      const touches = ({ min, max }: THREE.Box2) => bounds.min.x <= max.x && bounds.max.x >= min.x && bounds.min.z <= max.y && bounds.max.z >= min.y;
      if (!this.boxes.some(touches)) return;
      if (BUILDING_PARTS.test((child.material as THREE.Material).name)) return void buildings.push(child);
      const position = geometry.getAttribute('position');
      let moved = false;
      for (let k = 0; k < position.count; k += 1) {
        v.fromBufferAttribute(position, k).applyMatrix4(child.matrixWorld);
        const d = this.deltaAt(v.x, v.z);
        if (d === 0) continue;
        position.setY(k, position.getY(k) + d);
        moved = true;
      }
      if (!moved) return;
      position.needsUpdate = true;
      if (geometry.getAttribute('normal')) geometry.computeVertexNormals();
      geometry.computeBoundingBox();
      geometry.computeBoundingSphere();
    });
    this.settleBuildings(buildings);
  }

  /**
   * Assenta els edificis sobre el relleu nou. Cada volum es mou sencer el que ha canviat el punt més baix del seu terra;
   * els cossos petits (badalots, xemeneies) segueixen l'edifici que tenen a sota.
   */
  private settleBuildings(meshes: THREE.Mesh[]): void {
    const volumes = meshes.flatMap((mesh) => meshIslands(mesh).map((island) => ({ mesh, island, hull: convexHull(island.points) })));
    volumes.sort((a, b) => b.island.sizeM - a.island.sizeM);
    const bases: { hull: [number, number][]; shift: number }[] = [];
    for (const { mesh, island, hull } of volumes) {
      let shift = bases.find((base) => insideHull(base.hull, island.x, island.z))?.shift;
      if (shift === undefined) {
        let [before, after] = [Infinity, Infinity];
        for (const [x, z] of island.points) {
          const ground = this.groundAt(x, z);
          after = Math.min(after, ground);
          before = Math.min(before, ground - this.deltaAt(x, z));
        }
        shift = after - before;
        bases.push({ hull, shift });
      }
      if (Math.abs(shift) < 0.01) continue;
      const position = mesh.geometry.getAttribute('position');
      for (const k of island.vertices) position.setY(k, position.getY(k) + shift);
      position.needsUpdate = true;
    }
    for (const mesh of meshes) {
      mesh.geometry.computeBoundingBox();
      mesh.geometry.computeBoundingSphere();
    }
  }
}

/** Envolupant convexa (x, z) en sentit antihorari. */
function convexHull(points: readonly [number, number][]): [number, number][] {
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const side = (list: readonly [number, number][]): [number, number][] => {
    const out: [number, number][] = [];
    for (const p of list) {
      while (out.length > 1 && cross(out[out.length - 2], out[out.length - 1], p) <= 0) out.pop();
      out.push(p);
    }
    return out.slice(0, -1);
  };
  return [...side(sorted), ...side(sorted.reverse())];
}

function cross(a: readonly [number, number], b: readonly [number, number], p: readonly [number, number]): number {
  return (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
}

function insideHull(hull: readonly [number, number][], x: number, z: number): boolean {
  return hull.length > 2 && hull.every((a, i) => cross(a, hull[(i + 1) % hull.length], [x, z]) >= -0.01);
}
