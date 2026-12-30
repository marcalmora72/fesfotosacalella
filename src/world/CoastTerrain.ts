import * as THREE from 'three';
import { fetchBinary } from '../perf/fetchBinary';
import type { TerrainGrid } from './terrainPatch';

/**
 * Relleu real de la costa, del final del Passeig de Garbí a l'altra banda de la Roca Grossa.
 *
 * El relleu del nivell (graella de 10 m) hi té una muntanya inventada, fins a 40 m més alta que la real. Aquí se substitueix
 * en carregar, sense regenerar la ciutat: cel·les de 10 m, partides en 2,5 m on es passa i a la vora del mar. Les vores
 * tenen exactament les alçades del nivell, i per això no hi ha cap esglaó.
 *
 * Dades: public/data/coast.{json,bin}, fetes per blender/build_coast.py (LiDAR de l'ICGC, OpenStreetMap).
 */

export interface CoastData {
  atribucio: string[];
  graella: { x0: number; z0: number; nx: number; nz: number; pas: number; parts: number; triangles: number };
  /** Eix de la N-II, de l'est a l'oest: x, z, cota i mitja amplada. */
  carretera: [number, number, number, number][];
  /** Tram de la carretera que va en viaducte (metres des de l'inici de l'eix). */
  viaducte: [number, number];
  /** Eix de la via (x, y, z), de l'oest a l'est. */
  via: [number, number, number][];
  /** Boques de túnel (x, z). */
  tunels: [number, number][];
  costa: [number, number][];
  /** Eixos dels camins a peu (x, z, cota), amb la mitja amplada. */
  camins: { tipus: 'asfalt' | 'llosa' | 'terra' | 'escales' | 'passera' | 'pont' | 'pont_viaducte'; mig: number; punts: [number, number, number][] }[];
  /** Paviment dels camins: triangles (x, z) en dm, retallats sobre els del terreny. */
  paviment: Record<'asfalt' | 'llosa' | 'terra', number[]>;
  /** Pins: x, z i mida. */
  pins: [number, number, number][];
}

const BLOCK_ROAD_M = 4;
/** Capes del nivell que van enganxades a terra: segueixen el relleu punt a punt. */
const DRAPED = /^Calella_(Paviment|Asfalt|Vorada|Vorera|Cami_Terra|Formigo|Pintura_\w+|Sauló_Passeig)$/;
const GROUND = /^Calella_(Gespa|Herba_Seca|Sorra|Terra_Urbana|Sauló|Roca)$/;
const SEA = /^Calella_Mar$/;
/** Escuma de la costa inventada i via mal posada: CoastRoad.ts en fa de noves. */
const REPLACED = /^Calella_(Escuma|Balast|Rail)$/;

const TRUNK = /^Calella_Tronc$/;
const LEAVES = /^Calella_Fulla_/;
/** Una capçada pot quedar fins a aquesta distància del seu tronc. */
const CROWN_M = 6;

type Cell = 0 | 1 | 2;
/** Què s'ha fet amb un tronc del nivell: moure'l (m) o treure'l (null). */
type Trunk = { x: number; z: number; lift: number | null };

function nearestTrunk(trunks: readonly Trunk[], x: number, z: number): Trunk | null {
  let best: Trunk | null = null;
  let distance = CROWN_M;
  for (const trunk of trunks) {
    const d = Math.hypot(trunk.x - x, trunk.z - z);
    if (d < distance) [best, distance] = [trunk, d];
  }
  return best;
}

export class CoastTerrain {
  private readonly heights: Int16Array;
  /** 0 = no tocada, 1 = triangles de 10 m, 2 = de 2,5 m; +4 si és del nucli (alçada real del tot). */
  private readonly cells: Uint8Array;
  readonly classes: Uint8Array;
  private readonly flags: Uint8Array;
  private readonly step: number;
  private readonly cols: number;

  static async fetch(base = import.meta.env.BASE_URL + 'data/'): Promise<CoastTerrain> {
    const res = await fetch(base + 'coast.json');
    if (!res.ok) throw new Error(`coast.json (${res.status})`);
    const [data, bin] = await Promise.all([res.json() as Promise<CoastData>, fetchBinary(base + 'coast.bin')]);
    return new CoastTerrain(data, bin);
  }

  constructor(readonly data: CoastData, bin: ArrayBuffer) {
    const { nx, nz, pas, parts, triangles } = data.graella;
    this.step = pas / parts;
    this.cols = nx * parts + 1;
    const nodes = this.cols * (nz * parts + 1);
    const flagBytes = Math.ceil((nx * nz * pas * pas) / 4);
    if (bin.byteLength !== nodes * 2 + nx * nz + triangles + flagBytes) throw new Error('coast.bin no quadra amb coast.json');
    this.heights = new Int16Array(bin, 0, nodes);
    this.cells = new Uint8Array(bin, nodes * 2, nx * nz);
    this.classes = new Uint8Array(bin, nodes * 2 + nx * nz, triangles);
    this.flags = new Uint8Array(bin, nodes * 2 + nx * nz + triangles, flagBytes);
  }

  private cellAt(x: number, z: number): Cell {
    const g = this.data.graella;
    const c = Math.floor((x - g.x0) / g.pas);
    const r = Math.floor((z - g.z0) / g.pas);
    return c < 0 || r < 0 || c >= g.nx || r >= g.nz ? 0 : ((this.cells[r * g.nx + c] & 3) as Cell);
  }

  /** Alçada (m) del relleu nou, o null fora de la costa. Mateixa diagonal que el nivell: sud-oest → nord-est. */
  heightAt(x: number, z: number): number | null {
    if (this.cellAt(x, z) === 0) return null;
    const g = this.data.graella;
    const fx = (x - g.x0) / this.step;
    const fz = (z - g.z0) / this.step;
    const i = Math.min(Math.floor(fx), this.cols - 2);
    const j = Math.min(Math.floor(fz), g.nz * g.parts - 1);
    const u = fx - i;
    const v = j + 1 - fz;
    const h00 = this.node(i, j + 1);
    const h10 = this.node(i + 1, j + 1);
    const h01 = this.node(i, j);
    const h11 = this.node(i + 1, j);
    return u >= v ? h00 + u * (h10 - h00) + v * (h11 - h10) : h00 + v * (h01 - h00) + u * (h11 - h01);
  }

  private node(i: number, j: number): number {
    return this.heights[j * this.cols + i] / 100;
  }

  /** Triangles del terreny per classe de terra. */
  buildGround(): Map<number, number[]> {
    const { x0, z0, nx, nz, parts } = this.data.graella;
    const byClass = new Map<number, number[]>();
    let t = 0;
    const put = (...corners: [number, number][]): void => {
      const cls = this.classes[t++];
      const list = byClass.get(cls) ?? [];
      if (!byClass.has(cls)) byClass.set(cls, list);
      const ys = corners.map(([i, j]) => this.node(i, j));
      if (Math.max(...ys) < -1) return; // sota el mar, que és opac
      corners.forEach(([i, j], k) => list.push(x0 + i * this.step, ys[k], z0 + j * this.step));
    };
    for (let r = 0; r < nz; r += 1) {
      for (let c = 0; c < nx; c += 1) {
        const kind = this.cells[r * nx + c] & 3;
        if (kind === 0) continue;
        const s = kind === 2 ? 1 : parts;
        for (let a = 0; a < parts; a += s) {
          for (let b = 0; b < parts; b += s) {
            const i = c * parts + b;
            const j = r * parts + a;
            put([i, j + s], [i + s, j + s], [i + s, j]);
            put([i, j + s], [i + s, j], [i, j]);
          }
        }
      }
    }
    return byClass;
  }

  /** Cel·les de 10 m on el mar arriba i el nivell hi tenia terra: cal posar-hi aigua. */
  seaCells(): [x: number, z: number, size: number][] {
    const { x0, z0, nx, nz, pas, parts } = this.data.graella;
    const out: [number, number, number][] = [];
    for (let r = 0; r < nz; r += 1) {
      for (let c = 0; c < nx; c += 1) {
        if (this.cells[r * nx + c] === 0) continue;
        let low = Infinity;
        for (let a = 0; a <= parts; a += 1) for (let b = 0; b <= parts; b += 1) low = Math.min(low, this.node(c * parts + b, r * parts + a));
        if (low < 0) out.push([x0 + c * pas, z0 + r * pas, pas]);
      }
    }
    return out;
  }

  /** Obre i tanca cel·les d'1 m de la màscara de col·lisions del nivell. */
  applyCollision(grid: TerrainGrid, bits: Uint8Array): void {
    const g = this.data.graella;
    const width = g.nx * g.pas;
    for (let k = 0; k < width * g.nz * g.pas; k += 1) {
      const flag = (this.flags[k >> 2] >> ((k & 3) * 2)) & 3;
      if (flag === 0) continue;
      const col = g.x0 + (k % width) - grid.x0;
      const row = g.z0 + Math.floor(k / width) - grid.z0;
      if (col < 0 || row < 0 || col >= grid.nx || row >= grid.nz) continue;
      const idx = row * grid.nx + col;
      if (flag === 2) bits[idx >> 3] |= 1 << (idx & 7);
      else bits[idx >> 3] &= ~(1 << (idx & 7));
    }
  }

  /** Posa la costa i la via reals a les dades del nivell: onades, so del mar, plànol i tren. */
  applyLines(level: { coastline: [number, number][]; railPath: [number, number, number][] }): void {
    level.coastline = this.data.costa;
    const via = this.data.via;
    const lastX = via[via.length - 1][0];
    level.railPath = [...via, ...level.railPath.filter(([x]) => x > lastX + 3)];
  }

  /** Cert a menys de `margin` metres de la vora d'un camí; el pont de fusta només compta amb `overBridge`. */
  isPath(x: number, z: number, margin: number, overBridge = false): boolean {
    return this.data.camins.some(({ tipus, mig, punts }) => (tipus !== 'pont' || overBridge) && punts.some(([px, pz], k) => {
      if (k === 0) return false;
      const [ax, az] = punts[k - 1];
      const t = THREE.MathUtils.clamp(((x - ax) * (px - ax) + (z - az) * (pz - az)) / ((px - ax) ** 2 + (pz - az) ** 2 || 1), 0, 1);
      return Math.hypot(ax + (px - ax) * t - x, az + (pz - az) * t - z) < mig + margin;
    }));
  }

  /** Cert si una peça d'aquest radi tocaria calçada, camí o via i no s'hi pot quedar plantat cap arbre ni cap roca del nivell. */
  private mustBeClear(x: number, z: number, radius: number): boolean {
    const near = (ax: number, az: number, bx: number, bz: number, r: number): boolean => {
      const dx = bx - ax;
      const dz = bz - az;
      const t = THREE.MathUtils.clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1), 0, 1);
      return Math.hypot(ax + dx * t - x, az + dz * t - z) < r;
    };
    const road = this.data.carretera;
    for (let k = 1; k < road.length; k += 1) {
      if (near(road[k - 1][0], road[k - 1][1], road[k][0], road[k][1], road[k][3] + BLOCK_ROAD_M)) return true;
    }
    if (this.isPath(x, z, 1 + radius, true)) return true;
    const via = this.data.via;
    for (let k = 1; k < via.length; k += 1) if (near(via[k - 1][0], via[k - 1][2], via[k][0], via[k][2], 4)) return true;
    return false;
  }

  /**
   * Adapta una part de la ciutat acabada de carregar: en treu el terra vell, hi enganxa els paviments i puja o baixa els
   * arbres i els edificis sencers amb el terreny. `oldHeight` és l'alçada del nivell sense aquest pegat.
   */
  applyTo(root: THREE.Object3D, oldHeight: (x: number, z: number) => number): void {
    const g = this.data.graella;
    const area = new THREE.Box3(new THREE.Vector3(g.x0, -Infinity, g.z0), new THREE.Vector3(g.x0 + g.nx * g.pas, Infinity, g.z0 + g.nz * g.pas));
    root.updateMatrixWorld(true);
    const meshes: { mesh: THREE.Mesh; name: string }[] = [];
    root.traverse((child) => {
      if (!(child instanceof THREE.Mesh) || Array.isArray(child.material)) return;
      if (!new THREE.Box3().setFromObject(child).intersectsBox(area)) return;
      const name = (child.material as THREE.Material).name;
      if (SEA.test(name)) return;
      meshes.push({ mesh: child, name });
    });
    // Primer els troncs: les capçades, que són en altres malles, segueixen el seu
    const trunks: Trunk[] = [];
    meshes.sort((a, b) => Number(TRUNK.test(b.name)) - Number(TRUNK.test(a.name)));
    for (const { mesh, name } of meshes) this.adapt(mesh, name, oldHeight, trunks);
  }

  private adapt(mesh: THREE.Mesh, name: string, oldHeight: (x: number, z: number) => number, trunks: Trunk[]): void {
    const geometry = mesh.geometry as THREE.BufferGeometry;
    const position = geometry.getAttribute('position');
    const index = geometry.getIndex();
    const count = index ? index.count : position.count;
    const at = (k: number): number => (index ? index.getX(k) : k);
    const world = new Float32Array(position.count * 3);
    const v = new THREE.Vector3();
    for (let k = 0; k < position.count; k += 1) v.fromBufferAttribute(position, k).applyMatrix4(mesh.matrixWorld).toArray(world, k * 3);
    const delta = (x: number, z: number): number => (this.heightAt(x, z) ?? oldHeight(x, z)) - oldHeight(x, z);
    const onGrid = (n: number): boolean => Math.abs(n / g.pas - Math.round(n / g.pas)) < 0.03;
    const g = this.data.graella;

    // 1. Terra vell del pegat, escuma i via
    const drop = new Uint8Array(count / 3);
    const ground = new Uint8Array(count / 3);
    let changed = false;
    if (GROUND.test(name) || REPLACED.test(name)) {
      for (let t = 0; t < count; t += 3) {
        const p = [0, 1, 2].map((k) => at(t + k) * 3);
        const cx = (world[p[0]] + world[p[1]] + world[p[2]]) / 3;
        const cz = (world[p[0] + 2] + world[p[1] + 2] + world[p[2] + 2]) / 3;
        if (GROUND.test(name) && p.every((o) => onGrid(world[o]) && onGrid(world[o + 2]))) ground[t / 3] = 1;
        if (this.cellAt(cx, cz) === 0) continue;
        if (REPLACED.test(name) || ground[t / 3]) {
          drop[t / 3] = 1;
          changed = true;
        }
      }
    }

    // 2. El que queda: les capes de terra, punt a punt; la resta, peça a peça
    const lift = new Float32Array(position.count);
    const draped = DRAPED.test(name) || (GROUND.test(name) && name !== 'Calella_Roca');
    const inside = (k: number): boolean => this.cellAt(world[k * 3], world[k * 3 + 2]) !== 0;
    if (draped) {
      for (let k = 0; k < position.count; k += 1) if (inside(k)) lift[k] = delta(world[k * 3], world[k * 3 + 2]);
    } else {
      for (const piece of this.pieces(world, count, at, ground)) {
        let [x, z] = [0, 0];
        const [lo, hi] = [new THREE.Vector2(Infinity, Infinity), new THREE.Vector2(-Infinity, -Infinity)];
        for (const k of piece.vertices) {
          lo.set(Math.min(lo.x, world[k * 3]), Math.min(lo.y, world[k * 3 + 2]));
          hi.set(Math.max(hi.x, world[k * 3]), Math.max(hi.y, world[k * 3 + 2]));
        }
        [x, z] = [(lo.x + hi.x) / 2, (lo.y + hi.y) / 2];
        const trunk = LEAVES.test(name) ? nearestTrunk(trunks, x, z) : null;
        const next = this.heightAt(x, z);
        if (next === null && !trunk) {
          if (TRUNK.test(name)) trunks.push({ x, z, lift: 0 });
          continue;
        }
        const y = next ?? 0;
        const d = trunk ? trunk.lift : y < 0.2 || this.mustBeClear(x, z, Math.min(5, hi.distanceTo(lo) / 2.8)) || this.isOldPortal(name, x, z) ? null : y - oldHeight(x, z);
        if (TRUNK.test(name)) trunks.push({ x, z, lift: d });
        if (d === null) {
          for (const t of piece.triangles) drop[t] = 1;
          changed = true;
          continue;
        }
        for (const k of piece.vertices) lift[k] = d;
      }
    }

    const inverse = mesh.matrixWorld.clone().invert();
    let moved = false;
    for (let k = 0; k < position.count; k += 1) {
      if (Math.abs(lift[k]) < 0.005) continue;
      v.set(world[k * 3], world[k * 3 + 1] + lift[k], world[k * 3 + 2]).applyMatrix4(inverse);
      position.setXYZ(k, v.x, v.y, v.z);
      moved = true;
    }
    if (moved) {
      position.needsUpdate = true;
      if (draped && geometry.getAttribute('normal')) geometry.computeVertexNormals();
    }
    if (changed) {
      const keep: number[] = [];
      for (let t = 0; t < count; t += 3) if (!drop[t / 3]) keep.push(at(t), at(t + 1), at(t + 2));
      geometry.setIndex(keep);
    }
    if (moved || changed) {
      geometry.computeBoundingBox();
      geometry.computeBoundingSphere();
    }
  }

  /** Peces separades de la malla (un arbre, un edifici, una roca), sense els triangles de `skip`. */
  private pieces(world: Float32Array, count: number, at: (k: number) => number, skip: Uint8Array): { vertices: number[]; triangles: number[] }[] {
    const ids = new Map<string, number>();
    const node = new Int32Array(world.length / 3);
    for (let k = 0; k < node.length; k += 1) {
      const key = `${Math.round(world[k * 3] * 20)},${Math.round(world[k * 3 + 1] * 20)},${Math.round(world[k * 3 + 2] * 20)}`;
      const id = ids.get(key) ?? ids.size;
      if (id === ids.size) ids.set(key, id);
      node[k] = id;
    }
    const parent = Int32Array.from({ length: ids.size }, (_, k) => k);
    const find = (k: number): number => {
      while (parent[k] !== k) k = parent[k] = parent[parent[k]];
      return k;
    };
    for (let t = 0; t < count; t += 3) {
      if (skip[t / 3]) continue;
      const a = find(node[at(t)]);
      parent[find(node[at(t + 1)])] = a;
      parent[find(node[at(t + 2)])] = a;
    }
    const groups = new Map<number, { vertices: number[]; triangles: number[] }>();
    const groupOf = (k: number): { vertices: number[]; triangles: number[] } => {
      const id = find(node[k]);
      let group = groups.get(id);
      if (!group) groups.set(id, (group = { vertices: [], triangles: [] }));
      return group;
    };
    const used = new Uint8Array(node.length);
    for (let t = 0; t < count; t += 3) {
      if (skip[t / 3]) continue;
      groupOf(at(t)).triangles.push(t / 3);
      for (let k = 0; k < 3; k += 1) used[at(t + k)] = 1;
    }
    for (let k = 0; k < node.length; k += 1) if (used[k]) groupOf(k).vertices.push(k);
    return [...groups.values()].filter((p) => p.vertices.length > 0);
  }

  /** Els blocs grisos que el nivell planta a la boca del túnel: ara hi ha una boca de veritat (CoastRoad.ts). */
  private isOldPortal(name: string, x: number, z: number): boolean {
    const [px, pz] = this.data.tunels[0];
    return /^Calella_(Roca|Metall_Fosc)$/.test(name) && Math.hypot(x - px, z - pz) < 9;
  }
}
