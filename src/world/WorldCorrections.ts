import * as THREE from 'three';
import type { CalellaLoader } from '../CalellaLoader';

type GeoPoint = readonly [number, number];

/** Direcció de la N-II davant de la benzinera (rad). */
const GAS_STATION_YAW = 0.45;

const CAPASPRE_LANE: GeoPoint[] = [
  [41.613327, 2.653666],
  [41.612817, 2.654013],
  [41.612214, 2.654483],
  [41.612062, 2.654609],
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
const SERVICE_RED = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.68 });

const MEMORIAL_STONE = new THREE.MeshStandardMaterial({ color: 0x6b7280, roughness: 0.74 });
const MEMORIAL_METAL = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.46, metalness: 0.45 });

/**
 * Correccions lleugeres de la ciutat que no depenen de regenerar els GLB grans.
 * Les capes són intencionadament modulars: quan hi hagi una nova exportació de Blender,
 * es poden apagar o substituir sense tocar la lògica del joc.
 */
export class WorldCorrections {
  readonly group = new THREE.Group();

  constructor(
    private readonly scene: THREE.Scene,
    private readonly loader: CalellaLoader
  ) {
    this.group.name = 'Calella_World_Corrections';
    this.scene.add(this.group);
    this.addRoadPatches();
    this.addBungalows();
    this.addGasStation();
    this.addMemorial();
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
    // Puig de Popa i Riera de Valldenguli: ara els dibuixa Roundabouts.ts amb el traçat d'OSM, arran de terra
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
    // Marquesina real a la vorera de mar de la N-II (node d'OSM i ortofoto de l'ICGC), girada com la carretera
    const p = new THREE.Vector3();
    const station = new THREE.Group();
    station.position.copy(this.local([41.612634, 2.652145], 0.06));
    station.rotation.y = GAS_STATION_YAW;
    this.group.add(station);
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
      station.add(col);
    }
    station.add(forecourt, shop, canopy);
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
}
