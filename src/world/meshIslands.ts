import * as THREE from 'three';

/** Un tros de malla separat de la resta: un edifici, un tronc, una capçada. */
export interface MeshIsland {
  vertices: number[];
  /** Planta (x, z) dels seus vèrtexs, en coordenades del món. */
  points: [number, number][];
  /** Centre de la caixa que l'envolta. */
  x: number;
  z: number;
  /** Diagonal de la planta, en metres. */
  sizeM: number;
}

/** Separa una malla en trossos: triangles units per la posició dels vèrtexs (5 cm). */
export function meshIslands(mesh: THREE.Mesh): MeshIsland[] {
  const pos = mesh.geometry.getAttribute('position');
  const index = mesh.geometry.getIndex();
  const parent = Array.from({ length: pos.count }, (_, i) => i);
  const find = (i: number): number => {
    while (parent[i] !== i) i = parent[i] = parent[parent[i]];
    return i;
  };
  const first = new Map<string, number>();
  for (let i = 0; i < pos.count; i++) {
    const key = `${Math.round(pos.getX(i) * 20)},${Math.round(pos.getY(i) * 20)},${Math.round(pos.getZ(i) * 20)}`;
    const twin = first.get(key);
    if (twin === undefined) first.set(key, i);
    else parent[i] = twin;
  }
  const corners = index ? index.count : pos.count;
  const corner = (c: number): number => (index ? index.getX(c) : c);
  for (let c = 0; c + 2 < corners; c += 3) {
    const a = find(corner(c));
    parent[find(corner(c + 1))] = a;
    parent[find(corner(c + 2))] = a;
  }
  const groups = new Map<number, number[]>();
  for (let i = 0; i < pos.count; i++) {
    const root = find(i);
    const list = groups.get(root);
    if (list) list.push(i);
    else groups.set(root, [i]);
  }
  const v = new THREE.Vector3();
  const box = new THREE.Box2();
  const p = new THREE.Vector2();
  return [...groups.values()].map((vertices) => {
    box.makeEmpty();
    const points = vertices.map((k): [number, number] => {
      v.fromBufferAttribute(pos, k).applyMatrix4(mesh.matrixWorld);
      box.expandByPoint(p.set(v.x, v.z));
      return [v.x, v.z];
    });
    return { vertices, points, x: (box.min.x + box.max.x) / 2, z: (box.min.y + box.max.y) / 2, sizeM: box.min.distanceTo(box.max) };
  });
}
