import * as THREE from 'three';

type TintableMaterial = THREE.Material & {
  color?: THREE.Color;
  map?: THREE.Texture | null;
  emissive?: THREE.Color;
  emissiveMap?: THREE.Texture | null;
};

interface MaterialSnapshot {
  material: TintableMaterial;
  color: THREE.Color | null;
  map: THREE.Texture | null | undefined;
  emissive: THREE.Color | null;
  emissiveMap: THREE.Texture | null | undefined;
}

interface TrackedMesh {
  mesh: THREE.Mesh;
  bounds: THREE.Box3;
  snapshots: MaterialSnapshot[];
  revealed: boolean;
}

interface RevealedArea {
  point: THREE.Vector3;
  radius: number;
}

/**
 * Estat visual de progrés: la ciutat comença desaturada i cada localització
 * recupera el color quan el jugador en fa una fotografia.
 *
 * Només treballa amb objectes 3D registrats. El HUD, la càmera i els menús
 * continuen sent DOM/UI i no es veuen afectats.
 */
export class WorldColorProgress {
  private readonly registeredRoots = new WeakSet<THREE.Object3D>();
  private readonly tracked = new Map<THREE.Mesh, TrackedMesh>();
  private readonly revealedAreas: RevealedArea[] = [];

  registerRoot(root: THREE.Object3D): void {
    if (this.registeredRoots.has(root)) return;
    this.registeredRoots.add(root);
    root.updateMatrixWorld(true);

    root.traverse((object) => {
      // `isMesh` és més robust que `instanceof` quan un asset arriba d'un
      // chunk carregat per un loader amb una instància de Three.js diferent.
      const mesh = object as THREE.Mesh;
      if (!mesh.isMesh || this.tracked.has(mesh)) return;

      const sourceMaterials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      const snapshots: MaterialSnapshot[] = [];
      const grayscaleMaterials = sourceMaterials.map((source) => {
        const material = source.clone() as TintableMaterial;
        const snapshot: MaterialSnapshot = {
          material,
          color: material.color?.clone() ?? null,
          map: material.map,
          emissive: material.emissive?.clone() ?? null,
          emissiveMap: material.emissiveMap,
        };
        snapshots.push(snapshot);
        this.desaturate(material);
        return material;
      });

      mesh.material = Array.isArray(mesh.material) ? grayscaleMaterials : grayscaleMaterials[0];
      mesh.updateMatrixWorld(true);

      const entry: TrackedMesh = {
        mesh,
        bounds: new THREE.Box3().setFromObject(mesh),
        snapshots,
        revealed: false,
      };
      this.tracked.set(object, entry);

      if (this.revealedAreas.some((area) => this.intersects(entry.bounds, area))) {
        this.restore(entry);
      }
    });
  }

  /**
   * Recupera el color de l'edifici fotografiat i d'un radi del seu entorn.
   * Si la zona encara no s'ha carregat, queda registrada i s'aplica quan arribi.
   */
  revealLocation(point: THREE.Vector3, radiusM = 42): number {
    const area = { point: point.clone(), radius: radiusM };
    this.revealedAreas.push(area);
    let restored = 0;

    for (const entry of this.tracked.values()) {
      if (entry.revealed || !this.intersects(entry.bounds, area)) continue;
      this.restore(entry);
      restored += 1;
    }
    return restored;
  }

  private desaturate(material: TintableMaterial): void {
    if (material.color) {
      const luminance =
        material.color.r * 0.299 + material.color.g * 0.587 + material.color.b * 0.114;
      material.color.setRGB(luminance, luminance, luminance);
    }
    if (material.map !== undefined) material.map = null;
    if (material.emissive) material.emissive.setRGB(0.08, 0.08, 0.08);
    if (material.emissiveMap !== undefined) material.emissiveMap = null;
    material.needsUpdate = true;
  }

  private restore(entry: TrackedMesh): void {
    for (const snapshot of entry.snapshots) {
      const material = snapshot.material;
      if (snapshot.color && material.color) material.color.copy(snapshot.color);
      if (material.map !== undefined) material.map = snapshot.map ?? null;
      if (snapshot.emissive && material.emissive) material.emissive.copy(snapshot.emissive);
      if (material.emissiveMap !== undefined) material.emissiveMap = snapshot.emissiveMap ?? null;
      material.needsUpdate = true;
    }
    entry.revealed = true;
  }

  private intersects(bounds: THREE.Box3, area: RevealedArea): boolean {
    const closest = bounds.clampPoint(area.point, new THREE.Vector3());
    return closest.distanceTo(area.point) <= area.radius;
  }
}
