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
const SERVICE_RED = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.68 });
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
    const p = this.local([41.6120, 2.6436], 0.05);
    const deck = new THREE.Mesh(new THREE.BoxGeometry(18, 0.3, 28), WALL);
    deck.name = 'WorldCorrection_PiscinaMunicipal_Deck';
    deck.position.copy(p);
    deck.receiveShadow = true;
    const water = new THREE.Mesh(new THREE.BoxGeometry(12, 0.12, 20), POOL_BLUE);
    water.name = 'WorldCorrection_PiscinaMunicipal_Water';
    water.position.set(p.x, p.y + 0.22, p.z + 1);
    const building = new THREE.Mesh(new THREE.BoxGeometry(10, 4.5, 7), WALL);
    building.name = 'WorldCorrection_PiscinaMunicipal_Building';
    building.position.set(p.x - 4, p.y + 2.35, p.z - 10);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(7.5, 2.2, 4), ROOF);
    roof.name = 'WorldCorrection_PiscinaMunicipal_Roof';
    roof.position.set(p.x - 4, p.y + 5.7, p.z - 10);
    roof.rotation.y = Math.PI / 4;
    this.group.add(deck, water, building, roof);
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
