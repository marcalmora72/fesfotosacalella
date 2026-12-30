import * as THREE from 'three';
import { meshIslands } from './meshIslands';
import type { ReliefFile } from './terrainPatch';

const CELL_M = 25;
/** Espai lliure a cada banda del camí (m). */
const MARGIN_M = 0.7;
/** Distància màxima entre un tronc i el centre de la seva capçada (m). */
const CROWN_REACH_M = 1.5;
const TRUNK = /^Calella_Tronc/;
const CROWN = /^Calella_Fulla_/;

interface Segment {
  ax: number;
  az: number;
  bx: number;
  bz: number;
  half: number;
}

/** Treu els arbres que el nivell havia plantat allà on ara passa un camí. */
export class PathClearing {
  private readonly cells = new Map<string, Segment[]>();

  constructor(axes: ReliefFile['eixos']) {
    for (const { mig, xz } of axes) {
      const half = mig + MARGIN_M;
      for (let i = 0; i + 3 < xz.length; i += 2) {
        const s = { ax: xz[i] / 10, az: xz[i + 1] / 10, bx: xz[i + 2] / 10, bz: xz[i + 3] / 10, half };
        const [x0, x1] = [Math.min(s.ax, s.bx) - half, Math.max(s.ax, s.bx) + half].map((n) => Math.floor(n / CELL_M));
        const [z0, z1] = [Math.min(s.az, s.bz) - half, Math.max(s.az, s.bz) + half].map((n) => Math.floor(n / CELL_M));
        for (let x = x0; x <= x1; x++) {
          for (let z = z0; z <= z1; z++) {
            const key = `${x},${z}`;
            const list = this.cells.get(key);
            if (list) list.push(s);
            else this.cells.set(key, [s]);
          }
        }
      }
    }
  }

  isOnPath(x: number, z: number): boolean {
    const near = this.cells.get(`${Math.floor(x / CELL_M)},${Math.floor(z / CELL_M)}`);
    return near?.some((s) => distance(s, x, z) < s.half) ?? false;
  }

  clearTrees(root: THREE.Object3D): void {
    root.updateMatrixWorld(true);
    const trunks: THREE.Mesh[] = [];
    const crowns: THREE.Mesh[] = [];
    root.traverse((child) => {
      if (!(child instanceof THREE.Mesh)) return;
      const name = (child.material as THREE.Material).name;
      if (TRUNK.test(name)) trunks.push(child);
      else if (CROWN.test(name)) crowns.push(child);
    });
    const felled: { x: number; z: number }[] = [];
    for (const mesh of trunks) removeIslands(mesh, (x, z) => this.isOnPath(x, z) && felled.push({ x, z }) > 0);
    if (felled.length === 0) return;
    for (const mesh of crowns) removeIslands(mesh, (x, z) => felled.some((t) => Math.hypot(t.x - x, t.z - z) < CROWN_REACH_M));
  }
}

function distance(s: Segment, x: number, z: number): number {
  const [dx, dz] = [s.bx - s.ax, s.bz - s.az];
  const t = THREE.MathUtils.clamp(((x - s.ax) * dx + (z - s.az) * dz) / (dx * dx + dz * dz || 1), 0, 1);
  return Math.hypot(x - s.ax - t * dx, z - s.az - t * dz);
}

function removeIslands(mesh: THREE.Mesh, isGone: (x: number, z: number) => boolean): void {
  const gone = new Set(meshIslands(mesh).filter((island) => isGone(island.x, island.z)).flatMap((island) => island.vertices));
  if (gone.size === 0) return;
  const geometry = mesh.geometry as THREE.BufferGeometry;
  const index = geometry.getIndex();
  const count = index ? index.count : geometry.getAttribute('position').count;
  const keep: number[] = [];
  for (let c = 0; c + 2 < count; c += 3) {
    const corners = [c, c + 1, c + 2].map((k) => (index ? index.getX(k) : k));
    if (!gone.has(corners[0])) keep.push(...corners);
  }
  geometry.setIndex(keep);
}
