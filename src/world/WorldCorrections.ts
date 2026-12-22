import * as THREE from 'three';
import type { CalellaLoader } from '../CalellaLoader';

type GeoPoint = readonly [number, number];

const PUIG_DE_POPA: GeoPoint[] = [
  [41.61272, 2.64625],
  [41.61259, 2.64596],
  [41.61205, 2.64360],
];

const VALLDENGULI: GeoPoint[] = [
  [41.61193, 2.64815],
  [41.61144, 2.64697],
  [41.61105, 2.64595],
];

const CAPASPRE_LANE: GeoPoint[] = [
  [41.613327, 2.653666],
  [41.612817, 2.654013],
  [41.612214, 2.654483],
  [41.612062, 2.654609],
];

const BRUGUERA: GeoPoint[] = [
  [41.618068, 2.669363],
  [41.617275, 2.667396],
  [41.616202, 2.664339],
  [41.615115, 2.661358],
  [41.613841, 2.657945],
];

const AMADEU: GeoPoint[] = [
  [41.61455, 2.66533],
  [41.616202, 2.664339],
  [41.617575, 2.663527],
  [41.618629, 2.662861],
];

const ROAD_MATERIAL = new THREE.MeshStandardMaterial({
  color: 0x4b5563,
  roughness: 0.94,
  metalness: 0.02,
});
const LANE_MARKING = new THREE.MeshBasicMaterial({ color: 0xf8fafc, transparent: true, opacity: 0.78 });
const WOOD = new THREE.MeshStandardMaterial({ color: 0x8b5e3c, roughness: 0.92 });
const ROOF = new THREE.MeshStandardMaterial({ color: 0x3f2a1d, roughness: 0.95 });
const WALL = new THREE.MeshStandardMaterial({ color: 0xe7c59f, roughness: 0.82 });
const POOL_BLUE = new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.18, metalness: 0.08 });
const POOL_FASCIA = new THREE.MeshStandardMaterial({ color: 0x0757a6, roughness: 0.62, metalness: 0.08 });
const POOL_FRAME = new THREE.MeshStandardMaterial({ color: 0x8c949d, roughness: 0.5, metalness: 0.35 });
const POOL_TILE_COLORS = [0x9a4f2f, 0xb66b3e, 0x7d3f27, 0xc07b4a, 0x8d5a39].map(
  (color) => new THREE.MeshStandardMaterial({ color, roughness: 0.78, metalness: 0.02 })
);
const POOL_GLASS = new THREE.MeshStandardMaterial({
  color: 0x9ed9e8,
  roughness: 0.14,
  metalness: 0.18,
  transparent: true,
  opacity: 0.48,
  depthWrite: false,
});
const POOL_CONCRETE = new THREE.MeshStandardMaterial({ color: 0xb9b7ae, roughness: 0.94 });
const SERVICE_RED = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.68 });

function poolSignMaterial(label: string, width = 640, height = 128): THREE.MeshBasicMaterial {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return new THREE.MeshBasicMaterial({ color: 0x0757a6 });
  ctx.fillStyle = '#0757a6';
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = '#f8fafc';
  ctx.font = '700 44px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, width / 2, height / 2);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return new THREE.MeshBasicMaterial({ map: texture, transparent: true });
}
const MEMORIAL_STONE = new THREE.MeshStandardMaterial({ color: 0x6b7280, roughness: 0.74 });
const MEMORIAL_METAL = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.46, metalness: 0.45 });

function distancePointToSegment(p: THREE.Vector3, a: THREE.Vector3, b: THREE.Vector3): number {
  const abx = b.x - a.x;
  const abz = b.z - a.z;
  const len2 = abx * abx + abz * abz || 1;
  const t = THREE.MathUtils.clamp(((p.x - a.x) * abx + (p.z - a.z) * abz) / len2, 0, 1);
  return Math.hypot(p.x - (a.x + abx * t), p.z - (a.z + abz * t));
}

/**
 * Correccions lleugeres de la ciutat que no depenen de regenerar els GLB grans.
 * Les capes són intencionadament modulars: quan hi hagi una nova exportació de Blender,
 * es poden apagar o substituir sense tocar la lògica del joc.
 */
export class WorldCorrections {
  readonly group = new THREE.Group();
  private treeSweep = 0;

  constructor(
    private readonly scene: THREE.Scene,
    private readonly loader: CalellaLoader
  ) {
    this.group.name = 'Calella_World_Corrections';
    this.scene.add(this.group);
    this.hideTreesInRoads();
    this.addRoadPatches();
    this.addPoolComplex();
    this.addBungalows();
    this.addGasStation();
    this.addNursery();
    this.addMemorial();
  }

  update(deltaSec: number): void {
    this.treeSweep += deltaSec;
    if (this.treeSweep < 2) return;
    this.treeSweep = 0;
    this.hideTreesInRoads();
  }

  private local(point: GeoPoint, yOffset = 0): THREE.Vector3 {
    const p = this.loader.latLonToGround(point[0], point[1], 0);
    return new THREE.Vector3(p.x, p.y + yOffset, p.z);
  }

  private polyline(points: GeoPoint[]): THREE.Vector3[] {
    return points.map((p) => this.local(p, 0.05));
  }

  private addRoad(name: string, points: GeoPoint[], width: number, material = ROAD_MATERIAL): void {
    const line = this.polyline(points);
    for (let i = 0; i + 1 < line.length; i += 1) {
      const a = line[i];
      const b = line[i + 1];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const length = Math.hypot(dx, dz);
      if (length < 1) continue;
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(length, 0.08, width), material);
      mesh.name = `WorldCorrection_Road_${name}`;
      mesh.position.set((a.x + b.x) / 2, Math.max(a.y, b.y) + 0.04, (a.z + b.z) / 2);
      mesh.rotation.y = -Math.atan2(dz, dx);
      mesh.receiveShadow = true;
      this.group.add(mesh);
    }
  }

  private addRoadPatches(): void {
    this.addRoad('PuigDePopa', PUIG_DE_POPA, 6.5);
    this.addRoad('RieraDeValldenguli', VALLDENGULI, 6.2);
    // Carril addicional de la riera de Capaspre: és una correcció estreta perquè no tapi
    // el traçat existent mentre la nova malla viària no s'hagi reexportat.
    this.addRoad('RieraDeCapaspre_Carril2', CAPASPRE_LANE, 3.05);
    const line = this.polyline(CAPASPRE_LANE);
    for (let i = 0; i + 1 < line.length; i += 1) {
      const a = line[i];
      const b = line[i + 1];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const length = Math.hypot(dx, dz);
      if (length < 4) continue;
      const dash = new THREE.Mesh(new THREE.BoxGeometry(Math.min(3.2, length * 0.55), 0.02, 0.09), LANE_MARKING);
      dash.name = 'WorldCorrection_CapaspreLaneMarking';
      dash.position.set((a.x + b.x) / 2, Math.max(a.y, b.y) + 0.11, (a.z + b.z) / 2);
      dash.rotation.y = -Math.atan2(dz, dx);
      this.group.add(dash);
    }
  }

  private addPoolComplex(): void {
    // Referència visual: pavelló llarg de vidre, franja blava, mosaic marró,
    // escales amples i entrada frontal de la Piscina Municipal Dory Strobl.
    const p = this.local([41.6120, 2.6436], 0.05);
    const center = new THREE.Vector3(p.x - 4, p.y, p.z - 10);
    const addBox = (
      name: string,
      size: [number, number, number],
      position: [number, number, number],
      material: THREE.Material
    ): THREE.Mesh => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), material);
      mesh.name = name;
      mesh.position.set(...position);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.group.add(mesh);
      return mesh;
    };

    addBox('WorldCorrection_PiscinaMunicipal_Deck', [38, 0.24, 25], [p.x, p.y + 0.02, p.z], POOL_CONCRETE);
    addBox('WorldCorrection_PiscinaMunicipal_Water', [22, 0.12, 12], [p.x + 2, p.y + 0.22, p.z + 4], POOL_BLUE);

    const width = 30;
    const depth = 11;
    const frontZ = center.z - depth / 2;

    addBox('WorldCorrection_PiscinaMunicipal_TileBase', [width, 2.8, depth], [center.x, center.y + 1.45, center.z], POOL_TILE_COLORS[0]);
    addBox('WorldCorrection_PiscinaMunicipal_BlueFascia', [width + 0.25, 0.7, depth + 0.25], [center.x, center.y + 5.15, center.z], POOL_FASCIA);
    addBox('WorldCorrection_PiscinaMunicipal_Roof', [width + 0.5, 0.32, depth + 0.5], [center.x, center.y + 5.62, center.z], POOL_FASCIA);

    const glassW = 2.55;
    const glassH = 2.45;
    for (let i = 0; i < 10; i += 1) {
      const x = center.x - width / 2 + 1.6 + i * glassW;
      addBox('WorldCorrection_PiscinaMunicipal_FrontGlass_' + (i + 1), [glassW - 0.10, glassH, 0.08], [x, center.y + 3.55, frontZ - 0.04], POOL_GLASS);
      addBox('WorldCorrection_PiscinaMunicipal_FrontMullion_' + (i + 1), [0.09, glassH + 0.18, 0.16], [x + glassW / 2 - 0.05, center.y + 3.55, frontZ - 0.12], POOL_FRAME);
    }
    addBox('WorldCorrection_PiscinaMunicipal_FrontTopFrame', [width, 0.12, 0.16], [center.x, center.y + 4.82, frontZ - 0.12], POOL_FRAME);
    addBox('WorldCorrection_PiscinaMunicipal_FrontBottomFrame', [width, 0.14, 0.16], [center.x, center.y + 2.28, frontZ - 0.12], POOL_FRAME);

    for (const side of [-1, 1]) {
      const x = center.x + side * (width / 2 + 0.04);
      for (let i = 0; i < 4; i += 1) {
        const z = frontZ + 1.6 + i * 2.35;
        addBox('WorldCorrection_PiscinaMunicipal_SideGlass_' + side + '_' + (i + 1), [0.08, glassH, 2.22], [x, center.y + 3.55, z], POOL_GLASS);
        addBox('WorldCorrection_PiscinaMunicipal_SideMullion_' + side + '_' + (i + 1), [0.16, glassH + 0.18, 0.09], [x + side * 0.08, center.y + 3.55, z + 1.16], POOL_FRAME);
      }
    }

    for (let i = 0; i < 12; i += 1) {
      const x = center.x - width / 2 + 1.25 + i * 2.45;
      addBox(
        'WorldCorrection_PiscinaMunicipal_Mosaic_' + (i + 1),
        [2.2, 2.45, 0.07],
        [x, center.y + 1.48, frontZ - 0.08],
        POOL_TILE_COLORS[i % POOL_TILE_COLORS.length]
      );
    }

    const doorX = center.x + 5.4;
    addBox('WorldCorrection_PiscinaMunicipal_EntryGlass', [3.8, 2.25, 0.10], [doorX, center.y + 1.48, frontZ - 0.12], POOL_GLASS);
    addBox('WorldCorrection_PiscinaMunicipal_EntryFrameL', [0.12, 2.5, 0.18], [doorX - 1.9, center.y + 1.48, frontZ - 0.18], POOL_FRAME);
    addBox('WorldCorrection_PiscinaMunicipal_EntryFrameR', [0.12, 2.5, 0.18], [doorX + 1.9, center.y + 1.48, frontZ - 0.18], POOL_FRAME);
    addBox('WorldCorrection_PiscinaMunicipal_EntryFrameTop', [3.95, 0.12, 0.18], [doorX, center.y + 2.68, frontZ - 0.18], POOL_FRAME);

    for (let i = 0; i < 5; i += 1) {
      addBox(
        'WorldCorrection_PiscinaMunicipal_Step_' + (i + 1),
        [19 - i * 1.3, 0.28, 0.95],
        [center.x - 2, center.y + 0.14 + i * 0.27, frontZ - 0.75 - i * 0.88],
        POOL_CONCRETE
      );
    }

    const natacio = addBox(
      'WorldCorrection_PiscinaMunicipal_Sign_ClubNatacio',
      [6.8, 0.68, 0.05],
      [center.x - 8.2, center.y + 2.08, frontZ - 0.14],
      poolSignMaterial('CLUB NATACIO CALELLA')
    );
    natacio.rotation.y = Math.PI;
    const municipal = addBox(
      'WorldCorrection_PiscinaMunicipal_Sign_Piscina',
      [5.8, 0.58, 0.05],
      [center.x + 6.0, center.y + 2.98, frontZ - 0.17],
      poolSignMaterial('PISCINA MUNICIPAL')
    );
    municipal.rotation.y = Math.PI;
  }

  private addBungalows(): void {
    const base = this.local([41.61172, 2.64435], 0.08);
    for (let i = 0; i < 5; i += 1) {
      const x = base.x + (i % 2) * 7 - 3;
      const z = base.z + Math.floor(i / 2) * 7 - 7;
      const cabin = new THREE.Mesh(new THREE.BoxGeometry(5.5, 2.6, 4.6), WOOD);
      cabin.name = `WorldCorrection_CampingBungalow_${i + 1}`;
      cabin.position.set(x, base.y + 1.35, z);
      const roof = new THREE.Mesh(new THREE.ConeGeometry(3.9, 1.7, 4), ROOF);
      roof.name = `WorldCorrection_CampingBungalowRoof_${i + 1}`;
      roof.position.set(x, base.y + 3.5, z);
      roof.rotation.y = Math.PI / 4;
      this.group.add(cabin, roof);
    }
  }

  private addGasStation(): void {
    const p = this.local([41.61272, 2.651694], 0.06);
    const forecourt = new THREE.Mesh(new THREE.BoxGeometry(21, 0.12, 16), ROAD_MATERIAL);
    forecourt.name = 'WorldCorrection_Benzinera_Repsol_Forecourt';
    forecourt.position.copy(p);
    const shop = new THREE.Mesh(new THREE.BoxGeometry(7, 4, 5), WALL);
    shop.name = 'WorldCorrection_Benzinera_Repsol_Building';
    shop.position.set(p.x + 7, p.y + 2, p.z + 2);
    const canopy = new THREE.Mesh(new THREE.BoxGeometry(12, 0.35, 7), SERVICE_RED);
    canopy.name = 'WorldCorrection_Benzinera_Repsol_Canopy';
    canopy.position.set(p.x - 2, p.y + 4.3, p.z);
    const columnMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.7 });
    for (const x of [-6.5, 2.5]) {
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.35, 4.1, 0.35), columnMat);
      col.position.set(p.x + x, p.y + 2.1, p.z - 2.8);
      col.name = 'WorldCorrection_Benzinera_Repsol_Column';
      this.group.add(col);
    }
    this.group.add(forecourt, shop, canopy);
  }

  private addNursery(): void {
    const p = this.local([41.62070, 2.66670], 0.05);
    const building = new THREE.Mesh(new THREE.BoxGeometry(15, 5.2, 10), WALL);
    building.name = 'WorldCorrection_EscolaBressol_ElCarrilet';
    building.position.copy(p);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(8.8, 2.4, 4), ROOF);
    roof.name = 'WorldCorrection_EscolaBressol_ElCarrilet_Roof';
    roof.position.set(p.x, p.y + 3.8, p.z);
    roof.rotation.y = Math.PI / 4;
    const playground = new THREE.Mesh(
      new THREE.BoxGeometry(12, 0.15, 7),
      new THREE.MeshStandardMaterial({ color: 0x84cc16, roughness: 0.9 })
    );
    playground.name = 'WorldCorrection_EscolaBressol_ElCarrilet_Playground';
    playground.position.set(p.x, p.y + 0.14, p.z + 8);
    this.group.add(building, roof, playground);
  }

  private addMemorial(): void {
    const p = this.local([41.617656, 2.660747], 0.05);
    const base = new THREE.Mesh(new THREE.BoxGeometry(5.4, 0.28, 3.4), MEMORIAL_STONE);
    base.name = 'WorldCorrection_Memorial_LlobetGuri_Base';
    base.position.copy(p);
    const slab = new THREE.Mesh(new THREE.BoxGeometry(0.32, 3.2, 2.1), MEMORIAL_STONE);
    slab.name = 'WorldCorrection_Memorial_LlobetGuri_Slab';
    slab.position.set(p.x, p.y + 1.65, p.z);
    const plaque = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.9, 1.5), MEMORIAL_METAL);
    plaque.name = 'WorldCorrection_Memorial_LlobetGuri_Plaque';
    plaque.position.set(p.x - 0.2, p.y + 1.55, p.z - 1.08);
    this.group.add(base, slab, plaque);
  }

  private hideTreesInRoads(): void {
    const paths = [this.polyline(BRUGUERA), this.polyline(AMADEU)];
    this.scene.traverse((object) => {
      if (!(object instanceof THREE.Mesh) || object.parent === this.group) return;
      if (!/tree|arbre|platan|palm/i.test(object.name)) return;
      const pos = new THREE.Vector3();
      object.getWorldPosition(pos);
      if (paths.some((path) => path.some((_, i) => i + 1 < path.length && distancePointToSegment(pos, path[i], path[i + 1]) < 3.2))) {
        object.visible = false;
      }
    });
  }
}
