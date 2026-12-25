import * as THREE from 'three';

/**
 * Obre forats en malles de terra ja carregades (els pous dels passos soterrats), sense regenerar el
 * nivell. Conserva tots els atributs de la malla original: textura, normals i color per vèrtex.
 */

/** Polígon convex al pla (x, z) del món. */
export type ConvexArea = readonly (readonly [x: number, z: number])[];

/** Semiplà a·x + b·z + c ≥ 0. */
type Plane = [number, number, number];
interface Area {
  planes: Plane[];
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

function toArea(polygon: ConvexArea): Area {
  const cx = polygon.reduce((s, p) => s + p[0], 0) / polygon.length;
  const cz = polygon.reduce((s, p) => s + p[1], 0) / polygon.length;
  const planes = polygon.map(([ax, az], i): Plane => {
    const [bx, bz] = polygon[(i + 1) % polygon.length];
    const [a, b] = [az - bz, bx - ax];
    const c = -(a * ax + b * az);
    return a * cx + b * cz + c >= 0 ? [a, b, c] : [-a, -b, -c];
  });
  const xs = polygon.map((p) => p[0]);
  const zs = polygon.map((p) => p[1]);
  return { planes, minX: Math.min(...xs), maxX: Math.max(...xs), minZ: Math.min(...zs), maxZ: Math.max(...zs) };
}

/** Vèrtex: tots els atributs seguits i, al final, la posició al món (x, z). */
type Vert = number[];

function split(poly: Vert[], [a, b, c]: Plane, wx: number): { inside: Vert[]; outside: Vert[] } {
  const inside: Vert[] = [];
  const outside: Vert[] = [];
  const dist = poly.map((v) => a * v[wx] + b * v[wx + 1] + c);
  poly.forEach((v, i) => {
    const j = (i + 1) % poly.length;
    if (dist[i] >= 0) inside.push(v);
    if (dist[i] <= 0) outside.push(v);
    if (dist[i] * dist[j] < 0) {
      const t = dist[i] / (dist[i] - dist[j]);
      const cut = v.map((n, k) => n + (poly[j][k] - n) * t);
      inside.push(cut);
      outside.push(cut);
    }
  });
  return { inside: inside.length > 2 ? inside : [], outside: outside.length > 2 ? outside : [] };
}

/** Treu de la malla tot el que cau dins de les àrees. Retorna cert si n'ha tret alguna cosa. */
export function carveGround(mesh: THREE.Mesh, polygons: readonly ConvexArea[]): boolean {
  mesh.updateWorldMatrix(true, false);
  const box = new THREE.Box3().setFromObject(mesh);
  const near = polygons
    .map(toArea)
    .filter((s) => s.maxX > box.min.x && s.minX < box.max.x && s.maxZ > box.min.z && s.minZ < box.max.z);
  if (near.length === 0) return false;

  const source = mesh.geometry as THREE.BufferGeometry;
  const names = Object.keys(source.attributes);
  const attrs = names.map((n) => source.getAttribute(n));
  const pos = source.getAttribute('position');
  const idx = source.getIndex();
  const wx = attrs.reduce((s, a) => s + a.itemSize, 0);
  const w = new THREE.Vector3();
  const world = (i: number) => w.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);

  const count = idx ? idx.count : pos.count;
  const at = (k: number) => (idx ? idx.getX(k) : k);
  const kept: number[] = [];
  const cut: Vert[][] = [];
  let touched = false;
  const xs = [0, 0, 0];
  const zs = [0, 0, 0];
  for (let t = 0; t < count; t += 3) {
    for (let k = 0; k < 3; k++) {
      world(at(t + k));
      xs[k] = w.x;
      zs[k] = w.z;
    }
    const [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
    const areas = near.filter((s) => x0 <= s.maxX && x1 >= s.minX && z0 <= s.maxZ && z1 >= s.minZ);
    if (areas.length === 0) {
      kept.push(at(t), at(t + 1), at(t + 2));
      continue;
    }
    let pending: Vert[][] = [
      [0, 1, 2].map((k) => {
        const i = at(t + k);
        const v: Vert = [];
        for (const a of attrs) for (let c = 0; c < a.itemSize; c++) v.push(a.getComponent(i, c));
        v.push(xs[k], zs[k]);
        return v;
      }),
    ];
    let hit = false;
    for (const area of areas) {
      const left: Vert[][] = [];
      for (const poly of pending) {
        const outside: Vert[][] = [];
        let inside = poly;
        for (const plane of area.planes) {
          const parts = split(inside, plane, wx);
          if (parts.outside.length) outside.push(parts.outside);
          inside = parts.inside;
          if (!inside.length) break;
        }
        if (inside.length) {
          hit = true;
          left.push(...outside);
        } else left.push(poly);
      }
      pending = left;
    }
    if (!hit) kept.push(at(t), at(t + 1), at(t + 2));
    else {
      touched = true;
      cut.push(...pending);
    }
  }
  if (!touched) return false;

  const base = pos.count;
  const extra = cut.reduce((s, p) => s + p.length, 0);
  const geometry = new THREE.BufferGeometry();
  let offset = 0;
  attrs.forEach((a, n) => {
    const size = a.itemSize;
    const data = new Float32Array((base + extra) * size);
    for (let i = 0; i < base; i++) for (let c = 0; c < size; c++) data[i * size + c] = a.getComponent(i, c);
    let o = base * size;
    for (const poly of cut) for (const v of poly) for (let c = 0; c < size; c++) data[o++] = v[offset + c];
    geometry.setAttribute(names[n], new THREE.BufferAttribute(data, size));
    offset += size;
  });
  let first = base;
  for (const poly of cut) {
    for (let k = 1; k < poly.length - 1; k++) kept.push(first, first + k, first + k + 1);
    first += poly.length;
  }
  geometry.setIndex(kept);
  mesh.geometry = geometry;
  source.dispose();
  return true;
}

/** El mateix polígon amb els vèrtexs `m` metres més lluny del centre. */
export function growArea(polygon: ConvexArea, m: number): ConvexArea {
  const cx = polygon.reduce((s, p) => s + p[0], 0) / polygon.length;
  const cz = polygon.reduce((s, p) => s + p[1], 0) / polygon.length;
  return polygon.map(([x, z]) => {
    const d = Math.hypot(x - cx, z - cz) || 1;
    return [x + ((x - cx) / d) * m, z + ((z - cz) / d) * m];
  });
}
