import * as THREE from 'three';

/**
 * Relleu corregit entre la rotonda del càmping El Far i el mirador Lluís Companys.
 *
 * El relleu del nivell (graella de 10 m) hi fa un pendent continu, i a la realitat la N-II hi passa plana, tallada a la roca, amb
 * l'esplanada del mirador al costat. Aquí es canvien uns quants nodes en carregar, sense regenerar la ciutat.
 *
 * Font: model d'elevacions del terreny de l'ICGC (LiDAR 2021-2023, 50 cm; CC BY 4.0), consultat a cada node.
 * El node (-930, 420) hi cau dins del talús: porta la cota de la calçada, que és a dos metres.
 */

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
  private readonly box = new THREE.Box2();

  /** Corregeix `heights` (cm, files de nord a sud) i recorda quant s'ha mogut cada node. */
  constructor(private readonly grid: TerrainGrid, heights: Int16Array) {
    for (const [key, row] of Object.entries(REAL_HEIGHTS)) {
      const z = Number(key);
      row.forEach((height, k) => {
        const x = FIRST_X + k * grid.cell;
        const index = Math.round((z - grid.z0) / grid.cell) * grid.nx + Math.round((x - grid.x0) / grid.cell);
        this.delta.set(index, height - heights[index] / 100);
        heights[index] = Math.round(height * 100);
        this.box.expandByPoint(new THREE.Vector2(x, z));
      });
    }
    this.box.expandByScalar(grid.cell);
  }

  private deltaAt(x: number, z: number): number {
    const t = this.grid;
    return sampleTerrain(t, x, z, (i, j) => this.delta.get((t.nz - 1 - j) * t.nx + i) ?? 0);
  }

  /** Mou la malla d'una zona de la ciutat acabada de carregar perquè segueixi el relleu corregit. */
  applyTo(root: THREE.Object3D): void {
    root.updateMatrixWorld(true);
    const v = new THREE.Vector3();
    root.traverse((child) => {
      if (!(child instanceof THREE.Mesh)) return;
      const geometry = child.geometry as THREE.BufferGeometry;
      if (!geometry.boundingBox) geometry.computeBoundingBox();
      const bounds = geometry.boundingBox!.clone().applyMatrix4(child.matrixWorld);
      const { min, max } = this.box;
      if (bounds.min.x > max.x || bounds.max.x < min.x || bounds.min.z > max.y || bounds.max.z < min.y) return;
      const position = geometry.getAttribute('position');
      let moved = false;
      for (let k = 0; k < position.count; k += 1) {
        v.fromBufferAttribute(position, k).applyMatrix4(child.matrixWorld);
        if (v.x < min.x || v.x > max.x || v.z < min.y || v.z > max.y) continue;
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
  }
}
