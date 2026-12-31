import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { buildVehicle } from '../mobility/VehicleModels';

/** La bici de carretera del joc en una sola malla, amb els colors als vèrtexs. */
export function bicycleGeometry(): THREE.BufferGeometry {
  const rig = buildVehicle({ model: 'bici_carretera', wheels: 'estandard', color: 'vermell' });
  rig.group.updateMatrixWorld(true);
  const parts: THREE.BufferGeometry[] = [];
  rig.group.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || Array.isArray(mesh.material)) return;
    const source = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
    const part = new THREE.BufferGeometry();
    part.setAttribute('position', source.getAttribute('position'));
    part.setAttribute('normal', source.getAttribute('normal'));
    part.applyMatrix4(mesh.matrixWorld);
    const { r, g, b } = (mesh.material as THREE.MeshStandardMaterial).color;
    part.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: part.attributes.position.count }, () => [r, g, b]).flat(), 3));
    parts.push(part);
  });
  const merged = mergeGeometries(parts);
  rig.dispose();
  return merged;
}
