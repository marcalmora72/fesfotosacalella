import * as THREE from 'three';
import { bvhFor, raycastBvh } from '../CameraSystem';

/** Terra que es trepitja, agrupat per com sona. */
export type SurfaceKind = 'llambordes' | 'asfalt' | 'sorra' | 'terra' | 'gespa';

/** Capes de terra del nivell (nom del material a Blender) i com sonen. L'ordre importa. */
const SURFACE_RULES: readonly [RegExp, SurfaceKind][] = [
  [/_Paviment/, 'llambordes'],
  [/_Sorra/, 'sorra'],
  [/_(Asfalt|Vorada|Vorera|Formigo|Pista|Pati|Terra_Urbana)/, 'asfalt'],
  [/_(Cami_Terra|Saul|Cautxu|Balast|Roca)/, 'terra'],
  [/_(Gespa|Herba)/, 'gespa'],
];
const RESCAN_SEC = 4;
/** El raig surt d'aquesta alçada (m) sobre els peus i baixa fins a dos metres i mig. */
const PROBE_UP = 0.8;
const PROBE_LENGTH = 2.5;

interface GroundLayer {
  mesh: THREE.Mesh;
  kind: SurfaceKind;
  box: THREE.Box3;
}

/**
 * Diu quin terra hi ha sota els peus amb un raig curt cap avall contra les capes de terra que
 * ja es veuen al carrer: el so coincideix sempre amb la imatge, sense cap dada nova.
 */
export class SurfaceProbe {
  private layers: GroundLayer[] = [];
  private scannedAt = -Infinity;
  private readonly raycaster = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0, -1, 0), 0, PROBE_LENGTH);

  constructor(private readonly scene: THREE.Scene) {}

  at(x: number, z: number, feetY: number): SurfaceKind {
    const now = performance.now() / 1000;
    if (now - this.scannedAt > RESCAN_SEC) {
      this.scannedAt = now;
      this.scan();
    }
    const ray = this.raycaster.ray;
    ray.origin.set(x, feetY + PROBE_UP, z);
    let best = PROBE_LENGTH;
    let kind: SurfaceKind = 'asfalt';
    for (const layer of this.layers) {
      const { min, max } = layer.box;
      if (x < min.x || x > max.x || z < min.z || z > max.z) continue;
      const bvh = bvhFor(layer.mesh);
      const d = bvh
        ? raycastBvh(bvh, layer.mesh, ray)
        : this.raycaster.intersectObject(layer.mesh, false)[0]?.distance ?? null;
      if (d !== null && d < best) {
        best = d;
        kind = layer.kind;
      }
    }
    return kind;
  }

  /** Les zones de la ciutat arriben a trossos: es torna a mirar de tant en tant. */
  private scan(): void {
    const known = new Map(this.layers.map((l) => [l.mesh, l]));
    this.layers = [];
    this.scene.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const old = known.get(mesh);
      if (old) {
        this.layers.push(old);
        return;
      }
      const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
      const rule = SURFACE_RULES.find(([re]) => re.test(mat?.name ?? ''));
      if (!rule) return;
      mesh.updateWorldMatrix(true, false);
      this.layers.push({ mesh, kind: rule[1], box: new THREE.Box3().setFromObject(mesh) });
    });
  }
}
