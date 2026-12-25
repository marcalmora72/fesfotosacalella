import * as THREE from 'three';

/**
 * Arbres que queien al mig del carrer.
 *
 * OpenStreetMap els situa a tocar de l'eix del carrer, i el generador del nivell els planta allà
 * mateix encara que hi hagi calçada. Al nivell tots els arbres d'una zona formen una sola malla, o
 * sigui que no es poden amagar un per un: aquí se'n treuen els triangles en carregar cada zona. Com
 * que mana la posició d'OSM, continua funcionant si es refà el nivell.
 *
 * Al carrer de l'Església hi són tots, de façana a façana; als altres tres, els que tenen el tronc
 * dins de la calçada (o a menys de 30 cm). Les oliveres de la plaça de l'Església es queden.
 */

/** Posició (lat, lon) dels nodes `natural=tree`, © OpenStreetMap contributors (ODbL). */
const TREES_IN_STREETS: readonly (readonly [number, number])[] = [
  // Carrer de l'Església, a tocar de la cruïlla amb el carrer d'Amadeu (19)
  [41.615531, 2.664452], [41.615604, 2.664572], [41.615567, 2.664558], [41.615546, 2.664485],
  [41.615559, 2.664518], [41.615593, 2.664534], [41.615564, 2.664464], [41.615515, 2.664425],
  [41.615542, 2.664393], [41.615506, 2.664392], [41.615487, 2.664350], [41.615479, 2.664318],
  [41.615460, 2.664271], [41.615439, 2.664216], [41.615566, 2.664646], [41.615604, 2.664771],
  [41.615645, 2.664868], [41.615669, 2.664931], [41.615413, 2.664221],
  // Carrer d'Amadeu (22)
  [41.615075, 2.665057], [41.614748, 2.665181], [41.614838, 2.665186], [41.614976, 2.665071],
  [41.615052, 2.665074], [41.615111, 2.665032], [41.615210, 2.664923], [41.615567, 2.664696],
  [41.616137, 2.664363], [41.616174, 2.664383], [41.615901, 2.664486], [41.615684, 2.664681],
  [41.615606, 2.664731], [41.615505, 2.664795], [41.615446, 2.664763], [41.615352, 2.664839],
  [41.615275, 2.664872], [41.615401, 2.664798], [41.615307, 2.664852], [41.615430, 2.664845],
  [41.615382, 2.664875], [41.615260, 2.664941],
  // Carrer de Jovara (12)
  [41.614672, 2.664332], [41.614724, 2.664523], [41.614764, 2.664737], [41.614880, 2.664983],
  [41.614972, 2.665365], [41.614824, 2.664910], [41.614848, 2.664897], [41.614855, 2.664988],
  [41.614866, 2.664934], [41.614797, 2.664817], [41.614776, 2.664783], [41.614733, 2.664659],
  // Carrer de Bruguera (2)
  [41.616169, 2.664269], [41.616134, 2.664189],
];

/**
 * Un arbre sencer surt centrat a mig metre com a molt del node, però els que cauen a la ratlla entre
 * dues zones estan partits i cada tros té el centre fins a 1,4 m. Cap arbre dels que es queden és a
 * menys de 2,5 m d'un dels que es treuen.
 */
const MATCH_RADIUS_M = 1.5;

const TREE_MATERIAL = /^Calella_(Tronc|Fulla_)/;

/** Treu de les malles d'arbres de `city` els que són al mig d'un carrer. Retorna quantes peces ha tret. */
export function removeTreesInStreets(
  city: THREE.Object3D,
  toLocal: (lat: number, lon: number) => { x: number; z: number }
): number {
  const targets = TREES_IN_STREETS.map(([lat, lon]) => toLocal(lat, lon));
  let removed = 0;
  city.updateMatrixWorld(true);
  city.traverse((child) => {
    if (!(child instanceof THREE.Mesh)) return;
    if (!TREE_MATERIAL.test((child.material as THREE.Material).name)) return;
    const box = new THREE.Box3().setFromObject(child);
    const near = targets.filter((t) => t.x > box.min.x && t.x < box.max.x && t.z > box.min.z && t.z < box.max.z);
    if (near.length > 0) removed += removePieces(child, near);
  });
  return removed;
}

/** Separa la malla en peces soltes (un tronc, una capçada) i en treu les que tenen el centre en un dels punts. */
function removePieces(mesh: THREE.Mesh, targets: { x: number; z: number }[]): number {
  const geometry = mesh.geometry as THREE.BufferGeometry;
  const position = geometry.getAttribute('position');
  const index = geometry.getIndex();
  if (!index) return 0;

  // Els vèrtexs es repeteixen a cada cara: s'uneixen per posició
  const parent: number[] = [];
  const points: THREE.Vector3[] = [];
  const find = (i: number): number => {
    while (parent[i] !== i) i = parent[i] = parent[parent[i]];
    return i;
  };
  const byPosition = new Map<string, number>();
  const pointOf = new Int32Array(position.count);
  for (let i = 0; i < position.count; i++) {
    const p = new THREE.Vector3().fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
    const key = `${Math.round(p.x * 20)},${Math.round(p.y * 20)},${Math.round(p.z * 20)}`;
    let id = byPosition.get(key);
    if (id === undefined) {
      id = points.push(p) - 1;
      parent.push(id);
      byPosition.set(key, id);
    }
    pointOf[i] = id;
  }
  for (let t = 0; t < index.count; t += 3) {
    const root = find(pointOf[index.getX(t)]);
    parent[find(pointOf[index.getX(t + 1)])] = root;
    parent[find(pointOf[index.getX(t + 2)])] = root;
  }

  const boxes = new Map<number, THREE.Box3>();
  points.forEach((p, i) => {
    const root = find(i);
    const box = boxes.get(root) ?? new THREE.Box3();
    boxes.set(root, box.expandByPoint(p));
  });
  const drop = new Set<number>();
  const center = new THREE.Vector3();
  for (const [root, box] of boxes) {
    box.getCenter(center);
    if (targets.some((t) => Math.hypot(t.x - center.x, t.z - center.z) < MATCH_RADIUS_M)) drop.add(root);
  }
  if (drop.size === 0) return 0;

  const keep: number[] = [];
  for (let t = 0; t < index.count; t += 3) {
    if (drop.has(find(pointOf[index.getX(t)]))) continue;
    keep.push(index.getX(t), index.getX(t + 1), index.getX(t + 2));
  }
  geometry.setIndex(keep);
  return drop.size;
}
