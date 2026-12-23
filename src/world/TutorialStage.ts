import * as THREE from 'three';

/**
 * L'espai del tutorial: només els carrers que el protagonista necessita, com una peça de maqueta
 * damunt d'una taula buida. La resta de Calella no hi és, expressament, fins que s'acaba el tutorial,
 * se salta o es tria «Jugar» (decisió de l'usuari).
 *
 * - El retall de la ciutat el genera blender/build_tutorial_sector.mjs (public/models/tutorial/).
 * - El que el joc hi posa per tot Calella (fanals, bancs, vianants, tren, mar…) es retalla pel mateix
 *   contorn amb els plans de retall del renderitzador, i així no hi queda res surant.
 * - El jugador no en pot sortir: a la vora, rellisca.
 */

export type Outline = readonly (readonly [number, number])[];

export interface SectorInfo {
  /** Contorn convex (x, z) en metres locals. */
  outline: Outline;
  /** Zones de la ciutat que substitueixen el retall en obrir-la tota. */
  zones: string[];
  sector: { url: string; bytes: number };
  heroes: { first: { url: string }; rest: { url: string } };
}

const TUNING = {
  /** Distància (m) a la vora on s'atura el jugador. */
  edgeMarginM: 1.4,
  /** Gruix (m) de la peça de maqueta al punt més baix del contorn. */
  baseThicknessM: 7,
  /** Radi (m) de la taula; la boira en fon la vora. */
  tableRadiusM: 3000,
  /** Quadrícula del paper (m). */
  gridM: 20,
  /** Cada quants metres se segueix el relleu a la vora. */
  edgeStepM: 2.5,
  paper: '#d8cdbb',
  paperLine: '#bfb29c',
  card: '#b08d62',
};

/** Distància (m) de cada aresta cap a dins; `inward` n'és la direcció. */
function edges(outline: Outline): { x: number; z: number; nx: number; nz: number }[] {
  return outline.map(([ax, az], i) => {
    const [bx, bz] = outline[(i + 1) % outline.length];
    const len = Math.hypot(bx - ax, bz - az);
    return { x: ax, z: az, nx: (bz - az) / len, nz: -(bx - ax) / len };
  });
}

export function isInsideOutline(outline: Outline, x: number, z: number): boolean {
  return edges(outline).every((e) => (x - e.x) * e.nx + (z - e.z) * e.nz >= 0);
}

/** Material que no fa cas dels plans de retall: la taula i la vora són justament a fora. */
function unclipped(params: THREE.MeshStandardMaterialParameters): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, ...params });
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <clipping_planes_fragment>', '');
  };
  material.customProgramCacheKey = () => 'ffc-maqueta';
  return material;
}

function paperTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = TUNING.paper;
  ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = TUNING.paperLine;
  ctx.lineWidth = 3;
  ctx.strokeRect(0, 0, 256, 256);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.setScalar((TUNING.tableRadiusM * 2) / TUNING.gridM);
  texture.anisotropy = 8;
  return texture;
}

export class TutorialStage {
  private readonly group = new THREE.Group();
  private readonly edges: ReturnType<typeof edges>;

  /** Baixa la descripció de l'espai; null si no s'ha generat (el joc arrenca amb la ciutat de sempre). */
  static async fetchInfo(baseUrl: string): Promise<SectorInfo | null> {
    try {
      const res = await fetch(baseUrl + 'sector.json');
      if (!res.ok) return null;
      const info = (await res.json()) as SectorInfo;
      for (const part of [info.sector, info.heroes.first, info.heroes.rest]) part.url = baseUrl + part.url;
      return info;
    } catch {
      return null;
    }
  }

  constructor(
    readonly info: SectorInfo,
    private readonly scene: THREE.Scene,
    private readonly renderer: THREE.WebGLRenderer,
    groundAt: (x: number, z: number) => number
  ) {
    this.edges = edges(info.outline);
    this.group.name = 'Maqueta_Tutorial';
    this.build(groundAt);
    scene.add(this.group);
    renderer.clippingPlanes = this.edges.map((e) => new THREE.Plane(new THREE.Vector3(e.nx, 0, e.nz), -(e.nx * e.x + e.nz * e.z)));
  }

  contains(x: number, z: number): boolean {
    return isInsideOutline(this.info.outline, x, z);
  }

  /** Punt més proper on es pot ser, o null si (x, z) ja és prou lluny de la vora. */
  keepInside(x: number, z: number): { x: number; z: number } | null {
    let moved = false;
    for (const e of this.edges) {
      const lack = TUNING.edgeMarginM - ((x - e.x) * e.nx + (z - e.z) * e.nz);
      if (lack <= 0) continue;
      x += e.nx * lack;
      z += e.nz * lack;
      moved = true;
    }
    return moved ? { x, z } : null;
  }

  dispose(): void {
    this.scene.remove(this.group);
    this.renderer.clippingPlanes = [];
    this.group.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.geometry.dispose();
      const material = mesh.material as THREE.MeshStandardMaterial;
      material.map?.dispose();
      material.dispose();
    });
  }

  private build(groundAt: (x: number, z: number) => number): void {
    const rim: THREE.Vector3[] = [];
    const { outline } = this.info;
    outline.forEach(([ax, az], i) => {
      const [bx, bz] = outline[(i + 1) % outline.length];
      const steps = Math.ceil(Math.hypot(bx - ax, bz - az) / TUNING.edgeStepM);
      for (let k = 0; k < steps; k++) {
        const x = ax + ((bx - ax) * k) / steps;
        const z = az + ((bz - az) * k) / steps;
        rim.push(new THREE.Vector3(x, groundAt(x, z), z));
      }
    });
    const tableY = Math.min(...rim.map((p) => p.y)) - TUNING.baseThicknessM;

    const wall: number[] = [];
    rim.forEach((a, i) => {
      const b = rim[(i + 1) % rim.length];
      wall.push(a.x, a.y, a.z, b.x, b.y, b.z, b.x, tableY, b.z, a.x, a.y, a.z, b.x, tableY, b.z, a.x, tableY, a.z);
    });
    const wallGeometry = new THREE.BufferGeometry();
    wallGeometry.setAttribute('position', new THREE.Float32BufferAttribute(wall, 3));
    wallGeometry.computeVertexNormals();
    const wallMesh = new THREE.Mesh(wallGeometry, unclipped({ color: TUNING.card, side: THREE.DoubleSide }));

    const table = new THREE.Mesh(
      new THREE.CircleGeometry(TUNING.tableRadiusM, 48).rotateX(-Math.PI / 2),
      unclipped({ map: paperTexture() })
    );
    const [cx, cz] = [0, 1].map((k) => outline.reduce((sum, p) => sum + p[k], 0) / outline.length);
    table.position.set(cx, tableY, cz);
    table.receiveShadow = true;
    this.group.add(wallMesh, table);
  }
}
