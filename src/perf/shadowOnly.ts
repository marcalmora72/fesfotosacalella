import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Ombres més barates: peces que només es dibuixen al mapa d'ombres del sol.
 *
 * Un punt del mapa d'ombres fa uns 30 cm de carrer. Dibuixar-hi cada edifici singular amb les seves
 * desenes de materials, o cada balustre tornejat, costa molt i no es nota: el que projecta l'ombra és
 * una còpia fusionada o simplificada, i l'original deixa de projectar-ne.
 */

/** Costat (m) de les cel·les de les ombres fusionades: el que queda fora del sol no es dibuixa. */
const SHADOW_CELL_M = 120;

const materials = new Map<THREE.Side, THREE.Material>();
function shadowMaterial(side: THREE.Side): THREE.Material {
  let material = materials.get(side);
  if (!material) {
    material = new THREE.MeshBasicMaterial({ name: 'Nomes_Ombra', side, colorWrite: false, depthWrite: false, fog: false });
    materials.set(side, material);
  }
  return material;
}

/** Fa que una malla només compti per a les ombres. La geometria no pot ser compartida amb cap de visible. */
export function makeShadowOnly(mesh: THREE.Mesh): void {
  mesh.castShadow = true;
  mesh.receiveShadow = false;
  mesh.raycast = () => {}; // ni l'enfocament ni els clics hi han de topar
  mesh.onBeforeShadow = () => mesh.geometry.setDrawRange(0, Infinity);
  mesh.onBeforeRender = () => mesh.geometry.setDrawRange(0, 0);
}

/** Còpia instanciada que només fa ombra, amb una geometria senzilla. */
export function shadowInstances(geometry: THREE.BufferGeometry, matrices: readonly THREE.Matrix4[], side: THREE.Side = THREE.FrontSide): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(geometry.clone(), shadowMaterial(side), matrices.length);
  matrices.forEach((m, i) => mesh.setMatrixAt(i, m));
  mesh.computeBoundingSphere();
  mesh.name = 'Ombra_Instancies';
  makeShadowOnly(mesh);
  return mesh;
}

/** Posicions en metres del món, sense índex compartit ni cap altre atribut. */
function worldPositions(mesh: THREE.Mesh): THREE.BufferGeometry {
  const source = mesh.geometry.getAttribute('position');
  const position = new Float32Array(source.count * 3);
  const v = new THREE.Vector3();
  for (let i = 0; i < source.count; i++) v.fromBufferAttribute(source, i).applyMatrix4(mesh.matrixWorld).toArray(position, i * 3);
  const index = mesh.geometry.index ? Uint32Array.from(mesh.geometry.index.array) : Uint32Array.from({ length: source.count }, (_, i) => i);
  // Una malla emmirallada té les cares del revés
  if (mesh.matrixWorld.determinant() < 0) for (let i = 0; i + 2 < index.length; i += 3) [index[i], index[i + 1]] = [index[i + 1], index[i]];
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
  geometry.setIndex(new THREE.BufferAttribute(index, 1));
  return geometry;
}

/**
 * Fusiona les ombres de les malles fixes de `roots` en poques peces, i en treu l'ombra a les originals.
 * Les que tenen forats a la textura (alphaTest) o uns quants materials es queden com estaven.
 */
export function mergeStaticShadows(...roots: THREE.Object3D[]): THREE.Group {
  const cells = new Map<string, { side: THREE.Side; parts: THREE.BufferGeometry[] }>();
  const centre = new THREE.Vector3();
  const collect = (child: THREE.Object3D): void => {
    const mesh = child as THREE.Mesh;
    if (!mesh.isMesh || !mesh.castShadow || Array.isArray(mesh.material) || mesh.material.alphaTest > 0) return;
    if ((mesh as THREE.InstancedMesh).isInstancedMesh || (mesh as THREE.SkinnedMesh).isSkinnedMesh) return;
    const geometry = worldPositions(mesh);
    geometry.computeBoundingBox();
    geometry.boundingBox!.getCenter(centre);
    const side = mesh.material.side;
    const key = `${Math.floor(centre.x / SHADOW_CELL_M)}_${Math.floor(centre.z / SHADOW_CELL_M)}_${side}`;
    const cell = cells.get(key) ?? { side, parts: [] };
    cell.parts.push(geometry);
    cells.set(key, cell);
    mesh.castShadow = false;
  };
  for (const root of roots) {
    root.updateWorldMatrix(true, true);
    root.traverse(collect);
  }
  const group = new THREE.Group();
  group.name = 'Calella_Ombres';
  for (const { side, parts } of cells.values()) {
    const mesh = new THREE.Mesh(mergeGeometries(parts), shadowMaterial(side));
    mesh.name = 'Ombra_Fusionada';
    makeShadowOnly(mesh);
    group.add(mesh);
  }
  return group;
}

interface LodInstances {
  name: string;
  /** Model de prop i de lluny; el de lluny és també el que fa l'ombra. */
  near: THREE.BufferGeometry;
  far: THREE.BufferGeometry;
  /** Distància (m), des del centre del conjunt, a què es passa al senzill. */
  lodM: number;
  material: THREE.Material;
  matrices: readonly THREE.Matrix4[];
}

/** Peces repetides amb un model de prop, un de lluny i una ombra senzilla. */
export function lodInstances({ name, near, far, lodM, material, matrices }: LodInstances): THREE.LOD {
  const centre = new THREE.Vector3();
  for (const m of matrices) centre.add(new THREE.Vector3().setFromMatrixPosition(m));
  centre.divideScalar(matrices.length);
  const toLocal = new THREE.Matrix4().makeTranslation(-centre.x, -centre.y, -centre.z);
  const local = matrices.map((m) => new THREE.Matrix4().multiplyMatrices(toLocal, m));
  const lod = new THREE.LOD();
  lod.position.copy(centre);
  const level = (geometry: THREE.BufferGeometry): THREE.InstancedMesh => {
    const mesh = new THREE.InstancedMesh(geometry, material, local.length);
    local.forEach((m, i) => mesh.setMatrixAt(i, m));
    mesh.computeBoundingSphere();
    mesh.name = name;
    mesh.receiveShadow = true;
    return mesh;
  };
  lod.addLevel(level(near), 0);
  if (far !== near) lod.addLevel(level(far), lodM);
  lod.add(shadowInstances(far, local));
  return lod;
}
