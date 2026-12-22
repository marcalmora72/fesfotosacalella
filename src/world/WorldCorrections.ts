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
    // Fitxa tècnica de referència de la Piscina Municipal Dory Strobl:
    // pavelló de 48 m de llarg, 24 m d'ample i 9,5 m d'alçada.
    // Coordenades de l'entrada oficial: Rierany Valldenguli, s/n.
    // La geometria continua sent lleugera i procedural perquè el joc web
    // mantingui un bon rendiment fins que hi hagi un GLB final de Blender.
    const p = this.local([41.609731, 2.647823], 0.05);
    const center = new THREE.Vector3(p.x - 4, p.y, p.z - 10);
    const BUILDING_WIDTH = 24;
    const BUILDING_LENGTH = 48;
    const BUILDING_HEIGHT = 9.5;
    const baseHeight = 2.65;
    const glassHeight = 5.55;
    const eaveY = center.y + BUILDING_HEIGHT - 1.0;
    const frontZ = center.z - BUILDING_LENGTH / 2;

    const poolRoof = new THREE.MeshStandardMaterial({
      color: 0xd9b48d,
      roughness: 0.82,
      metalness: 0.02,
    });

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

    addBox(
      'WorldCorrection_PiscinaMunicipal_Deck',
      [34, 0.24, 56],
      [center.x, center.y + 0.02, center.z],
      POOL_CONCRETE
    );
    addBox(
      'WorldCorrection_PiscinaMunicipal_Water',
      [13, 0.12, 31],
      [center.x + 13.5, center.y + 0.22, center.z + 4],
      POOL_BLUE
    );

    addBox(
      'WorldCorrection_PiscinaMunicipal_TileBase',
      [BUILDING_WIDTH, baseHeight, BUILDING_LENGTH],
      [center.x, center.y + baseHeight / 2, center.z],
      POOL_TILE_COLORS[0]
    );

    const sideX = BUILDING_WIDTH / 2;
    addBox(
      'WorldCorrection_PiscinaMunicipal_BlueFascia_Left',
      [0.65, 0.82, BUILDING_LENGTH + 0.35],
      [center.x - sideX, eaveY + 0.18, center.z],
      POOL_FASCIA
    );
    addBox(
      'WorldCorrection_PiscinaMunicipal_BlueFascia_Right',
      [0.65, 0.82, BUILDING_LENGTH + 0.35],
      [center.x + sideX, eaveY + 0.18, center.z],
      POOL_FASCIA
    );
    addBox(
      'WorldCorrection_PiscinaMunicipal_BlueFascia_Front',
      [BUILDING_WIDTH + 0.7, 0.82, 0.65],
      [center.x, eaveY + 0.18, frontZ],
      POOL_FASCIA
    );

    const roofRise = 1.35;
    const roofRun = BUILDING_WIDTH / 2;
    const roofAngle = Math.atan2(roofRise, roofRun);
    const roofLength = Math.hypot(roofRun, roofRise);
    const roofLeft = addBox(
      'WorldCorrection_PiscinaMunicipal_Roof_Left',
      [roofLength + 0.8, 0.30, BUILDING_LENGTH + 0.8],
      [center.x - roofRun / 2, eaveY + roofRise / 2 + 0.62, center.z],
      poolRoof
    );
    roofLeft.rotation.z = roofAngle;
    const roofRight = addBox(
      'WorldCorrection_PiscinaMunicipal_Roof_Right',
      [roofLength + 0.8, 0.30, BUILDING_LENGTH + 0.8],
      [center.x + roofRun / 2, eaveY + roofRise / 2 + 0.62, center.z],
      poolRoof
    );
    roofRight.rotation.z = -roofAngle;
    addBox(
      'WorldCorrection_PiscinaMunicipal_Roof_Ridge',
      [0.58, 0.42, BUILDING_LENGTH + 0.85],
      [center.x, eaveY + roofRise + 0.72, center.z],
      POOL_FASCIA
    );

    // Vidrieres de la façana lateral llarga, dividides en mòduls regulars.
    const sideWindowCount = 16;
    const sidePanelLength = (BUILDING_LENGTH - 1.6) / sideWindowCount;
    for (const side of [-1, 1]) {
      const x = center.x + side * (sideX + 0.04);
      for (let i = 0; i < sideWindowCount; i += 1) {
        const z = center.z - BUILDING_LENGTH / 2 + 0.8 + sidePanelLength / 2 + i * sidePanelLength;
        addBox(
          'WorldCorrection_PiscinaMunicipal_SideGlass_' + side + '_' + (i + 1),
          [0.08, glassHeight, sidePanelLength - 0.12],
          [x, center.y + baseHeight + glassHeight / 2 + 0.10, z],
          POOL_GLASS
        );
        addBox(
          'WorldCorrection_PiscinaMunicipal_SideMullion_' + side + '_' + (i + 1),
          [0.14, glassHeight + 0.22, 0.10],
          [x + side * 0.08, center.y + baseHeight + glassHeight / 2 + 0.10, z + sidePanelLength / 2],
          POOL_FRAME
        );
        addBox(
          'WorldCorrection_PiscinaMunicipal_SideMosaic_' + side + '_' + (i + 1),
          [0.07, baseHeight - 0.22, sidePanelLength - 0.18],
          [x + side * 0.08, center.y + 1.42, z],
          POOL_TILE_COLORS[i % POOL_TILE_COLORS.length]
        );
      }
      addBox(
        'WorldCorrection_PiscinaMunicipal_SideTopFrame_' + side,
        [0.16, 0.12, BUILDING_LENGTH],
        [x + side * 0.10, center.y + baseHeight + glassHeight + 0.05, center.z],
        POOL_FRAME
      );
      addBox(
        'WorldCorrection_PiscinaMunicipal_SideBottomFrame_' + side,
        [0.16, 0.14, BUILDING_LENGTH],
        [x + side * 0.10, center.y + baseHeight + 0.05, center.z],
        POOL_FRAME
      );
    }

    // Façana curta frontal: panells de vidre, fusteria vertical i mosaic.
    const frontPanelCount = 8;
    const frontPanelWidth = (BUILDING_WIDTH - 1.6) / frontPanelCount;
    for (let i = 0; i < frontPanelCount; i += 1) {
      const x = center.x - BUILDING_WIDTH / 2 + 0.8 + frontPanelWidth / 2 + i * frontPanelWidth;
      addBox(
        'WorldCorrection_PiscinaMunicipal_FrontGlass_' + (i + 1),
        [frontPanelWidth - 0.12, glassHeight, 0.08],
        [x, center.y + baseHeight + glassHeight / 2 + 0.10, frontZ - 0.04],
        POOL_GLASS
      );
      addBox(
        'WorldCorrection_PiscinaMunicipal_FrontMullion_' + (i + 1),
        [0.10, glassHeight + 0.22, 0.16],
        [x + frontPanelWidth / 2 - 0.05, center.y + baseHeight + glassHeight / 2 + 0.10, frontZ - 0.12],
        POOL_FRAME
      );
      addBox(
        'WorldCorrection_PiscinaMunicipal_FrontMosaic_' + (i + 1),
        [frontPanelWidth - 0.18, baseHeight - 0.22, 0.07],
        [x, center.y + 1.42, frontZ - 0.08],
        POOL_TILE_COLORS[(i + 2) % POOL_TILE_COLORS.length]
      );
    }
    addBox(
      'WorldCorrection_PiscinaMunicipal_FrontTopFrame',
      [BUILDING_WIDTH, 0.14, 0.16],
      [center.x, center.y + baseHeight + glassHeight + 0.05, frontZ - 0.12],
      POOL_FRAME
    );
    addBox(
      'WorldCorrection_PiscinaMunicipal_FrontBottomFrame',
      [BUILDING_WIDTH, 0.16, 0.16],
      [center.x, center.y + baseHeight + 0.05, frontZ - 0.12],
      POOL_FRAME
    );

    // Entrada principal i senyalització a la façana lateral.
    const entrySide = 1;
    const entryX = center.x + sideX + 0.10;
    const entryZ = center.z + BUILDING_LENGTH / 2 - 7.0;
    addBox(
      'WorldCorrection_PiscinaMunicipal_EntryGlass',
      [0.10, 2.45, 4.4],
      [entryX, center.y + 1.48, entryZ],
      POOL_GLASS
    );
    addBox(
      'WorldCorrection_PiscinaMunicipal_EntryFrameL',
      [0.18, 2.7, 0.12],
      [entryX + 0.10, center.y + 1.48, entryZ - 2.15],
      POOL_FRAME
    );
    addBox(
      'WorldCorrection_PiscinaMunicipal_EntryFrameR',
      [0.18, 2.7, 0.12],
      [entryX + 0.10, center.y + 1.48, entryZ + 2.15],
      POOL_FRAME
    );
    addBox(
      'WorldCorrection_PiscinaMunicipal_EntryFrameTop',
      [0.18, 0.12, 4.5],
      [entryX + 0.10, center.y + 2.78, entryZ],
      POOL_FRAME
    );
    const clubSign = addBox(
      'WorldCorrection_PiscinaMunicipal_Sign_ClubNatacio',
      [0.05, 0.70, 7.2],
      [entryX + 0.16, center.y + 3.18, center.z - 1.0],
      poolSignMaterial('CLUB NATACIÓ CALELLA')
    );
    clubSign.rotation.y = Math.PI / 2;
    const municipalSign = addBox(
      'WorldCorrection_PiscinaMunicipal_Sign_Piscina',
      [0.05, 0.62, 6.4],
      [entryX + 0.17, center.y + 3.05, entryZ + 0.15],
      poolSignMaterial('PISCINA MUNICIPAL')
    );
    municipalSign.rotation.y = Math.PI / 2;

    // Escalinata frontal ampla, tal com es veu a les fotos i al full de projecte.
    for (let i = 0; i < 5; i += 1) {
      addBox(
        'WorldCorrection_PiscinaMunicipal_Step_' + (i + 1),
        [19 - i * 1.3, 0.28, 0.95],
        [center.x, center.y + 0.14 + i * 0.27, frontZ - 0.75 - i * 0.88],
        POOL_CONCRETE
      );
    }

    // Pilars de fusta/granit al front per trencar la façana de vidre.
    for (const x of [center.x - 10.5, center.x + 10.5]) {
      addBox(
        'WorldCorrection_PiscinaMunicipal_FrontPillar_' + x.toFixed(1),
        [0.34, glassHeight + 0.38, 0.38],
        [x, center.y + baseHeight + glassHeight / 2 + 0.08, frontZ - 0.18],
        WOOD
      );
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
