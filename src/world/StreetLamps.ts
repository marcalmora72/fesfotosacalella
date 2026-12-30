import * as THREE from 'three';
import { isInMarketCarParks } from './MarketCarParkPlan';
import { lodInstances } from '../perf/shadowOnly';
import { isNearWell } from './UnderpassPlan';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { CalellaLoader } from '../CalellaLoader';

/**
 * Fanals de Calella, amb el model del «Fanal del nucli antic» del full de mobiliari urbà
 * (docs/referencies/full_mobiliari_i_accessoris_urba.png): peu de fosa, fust negre i
 * llanterna de quatre vidres amb teulada piramidal.
 *
 * Posicions (public/data/street_lamps.json, generat per blender/build_street_lamps.py):
 *   1. Fanals reals d'OpenStreetMap (`highway=street_lamp`) a la seva coordenada exacta.
 *   2. Als carrers sense fanals cartografiats, se'n reparteixen al llarg del traçat OSM.
 *      Als carrers estrets el fanal va penjat de la façana amb un braç (com al nucli antic);
 *      als amples, de peu a la vorera. Mai dins d'un edifici: es comprova amb la graella de
 *      col·lisions del nivell (CalellaLoader.isBlocked).
 *
 * Rendiment: tot es dibuixa amb InstancedMesh i Points agrupats per sectors de 250 m (el
 * frustum culling descarta els sectors fora de camp). La llum a terra és una taca additiva;
 * només els fanals més propers al jugador reben un PointLight real (pool de l'EnvironmentController).
 */

interface StreetLampsFile {
  lamps: { id: number; lat: number; lon: number; support: string; mount: string }[];
  streets: { highway: string; name: string; line: [number, number][] }[];
  /**
   * Fanals ja col·locats pel generador del nivell (blender/street_furniture.py), en metres locals:
   * k = 'p' (peu, a la vorera) o 'w' (braç de façana); b = bombeta. Si hi són, manen.
   */
  spots?: { k: 'p' | 'w'; x: number; y: number; z: number; yaw: number; b: [number, number, number]; osm: boolean }[];
}

/** 'glow': fanal que ja dibuixa un altre mòdul (balustrada del Passeig); aquí només en fa la llum. */
type LampKind = 'pole' | 'wall' | 'glow';
type DrawnKind = Exclude<LampKind, 'glow'>;

interface LampSpot {
  kind: LampKind;
  /** Peu del fanal (pal) o punt de la façana a terra (braç). */
  base: THREE.Vector3;
  /** Gir al voltant de Y; per als de façana, el braç apunta cap a +Z local. */
  yaw: number;
  /** Centre de la bombeta (on va el PointLight i el halo). */
  bulb: THREE.Vector3;
  osm: boolean;
}

// ---------- Paràmetres ajustables ----------
/** Distància entre fanals generats segons el tipus de via (m). */
const SPACING_M: Record<string, number> = {
  primary: 28,
  primary_link: 28,
  secondary: 28,
  tertiary: 28,
  unclassified: 30,
  residential: 26,
  living_street: 22,
  pedestrian: 20,
  service: 34,
  footway: 30,
  cycleway: 34,
  steps: 18,
};
/** Si la façana és a menys d'aquesta distància de l'eix, el fanal va a la paret. */
const WALL_MOUNT_MAX_M = 5.5;
/** Distància de la vorera a la façana per als fanals de peu. */
const POLE_FROM_WALL_M = 1.1;
/** Distància màxima de l'eix del carrer per a un fanal de peu sense façana a prop. */
const POLE_MAX_OFFSET_M = 6.5;
/** Separació mínima entre fanals (cruïlles, fanals OSM i fanals del GLB). */
const MIN_GAP_M = 11;
/** Mida dels sectors per al frustum culling. */
const SECTOR_M = 250;
/** Distància (m) al centre del sector a què el ferro passa al model senzill: el fanal més proper en queda a uns 60 m. */
const IRON_LOD_M = SECTOR_M * Math.SQRT1_2 + 60;

const POLE_BULB_Y = 4.17;
const WALL_ARM_REACH = 0.72;
const WALL_BULB_Y = 4.72;

/** Colors de la guia d'estil: ferro fosc i llum càlida #FDBA74. */
const IRON_COLOR = 0x1d1b19;
const GLASS_COLOR = 0xffe7c2;
const GLASS_EMISSIVE = 0xffb066;
const POOL_COLOR = 0xffa452;

export class StreetLamps {
  readonly group = new THREE.Group();
  /** Peu de cada fanal (per compatibilitat i per al mapa). */
  readonly positions: THREE.Vector3[] = [];
  /** Centre de la bombeta de cada fanal (per als PointLights). */
  readonly bulbPositions: THREE.Vector3[] = [];
  /** Quants fanals provenen directament d'OSM. */
  osmCount = 0;

  private readonly sectors: {
    glass: THREE.MeshStandardMaterial;
    pool: THREE.MeshBasicMaterial;
    halo: THREE.PointsMaterial;
    /** Llindar d'encesa del sector (0..0,3): els barris s'encenen en onades. */
    threshold: number;
  }[] = [];
  private level = 0;

  constructor(private readonly loader: CalellaLoader) {
    this.group.name = 'Calella_Street_Lamps_OSM';
  }

  /** Carrega les dades i crea els fanals. `glows` són fanals dibuixats a part que també han de fer llum; `existing` són fanals que ja hi ha (p. ex. els del GLB del Passeig). */
  async load(
    existing: THREE.Vector3[] = [],
    glows: readonly { bulb: THREE.Vector3; groundY: number }[] = [],
    url = import.meta.env.BASE_URL + 'data/street_lamps.json'
  ): Promise<void> {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as StreetLampsFile;
    // Preferim els fanals precalculats (coneixen l'amplada real de cada calçada i mai queden enmig
    // de la carretera); la col·locació en temps d'execució queda com a alternativa.
    const planned = data.spots && data.spots.length > 0 ? this.fromPlanned(data.spots, existing) : this.placeLamps(data, existing);
    // Cap fanal al mig d'una escala o una rampa dels passos soterrats, ni a l'aparcament del mercat ni al Parc Dalmau, que tenen els seus
    const spots = planned.filter((s) => !isNearWell(s.base.x, s.base.z, 1.2) && !isInMarketCarParks(s.base.x, s.base.z) && !this.loader.getParkPatch()?.contains(s.base.x, s.base.z));
    for (const { bulb, groundY } of glows) {
      spots.push({ kind: 'glow', base: new THREE.Vector3(bulb.x, groundY, bulb.z), yaw: 0, bulb, osm: false });
    }
    for (const s of spots) {
      this.positions.push(s.base);
      this.bulbPositions.push(s.bulb);
    }
    this.osmCount = spots.filter((s) => s.osm).length;
    this.build(spots);
  }

  // ---------------------------------------------------------------------------
  // Col·locació
  // ---------------------------------------------------------------------------

  private fromPlanned(planned: NonNullable<StreetLampsFile['spots']>, existing: THREE.Vector3[]): LampSpot[] {
    const near = (x: number, z: number) => existing.some((q) => (q.x - x) ** 2 + (q.z - z) ** 2 < 9);
    return planned
      .filter((p) => !near(p.x, p.z))
      .map((p) => ({
        kind: p.k === 'w' ? ('wall' as const) : ('pole' as const),
        base: new THREE.Vector3(p.x, p.y, p.z),
        yaw: p.yaw,
        bulb: new THREE.Vector3(p.b[0], p.b[1], p.b[2]),
        osm: p.osm,
      }));
  }

  private placeLamps(data: StreetLampsFile, existing: THREE.Vector3[]): LampSpot[] {
    const spots: LampSpot[] = [];
    const grid = new Map<string, THREE.Vector3[]>();
    const keyOf = (x: number, z: number) => `${Math.floor(x / MIN_GAP_M)}_${Math.floor(z / MIN_GAP_M)}`;
    const tooClose = (x: number, z: number, gap = MIN_GAP_M) => {
      const cx = Math.floor(x / MIN_GAP_M);
      const cz = Math.floor(z / MIN_GAP_M);
      for (let dx = -1; dx <= 1; dx++)
        for (let dz = -1; dz <= 1; dz++)
          for (const q of grid.get(`${cx + dx}_${cz + dz}`) ?? [])
            if ((q.x - x) ** 2 + (q.z - z) ** 2 < gap * gap) return true;
      return false;
    };
    const remember = (p: THREE.Vector3) => {
      const k = keyOf(p.x, p.z);
      const list = grid.get(k) ?? [];
      list.push(p);
      grid.set(k, list);
    };
    existing.forEach(remember);

    const loader = this.loader;
    const blocked = (x: number, z: number) => loader.isBlocked(x, z);

    // 1. Fanals reals d'OSM: posició exacta; si la graella de col·lisions (cel·les de ~1 m)
    //    els deixa just dins d'un mur, es busca el punt lliure més proper a menys de 2 m.
    for (const l of data.lamps) {
      const p = loader.latLonToLocal(l.lat, l.lon, 0);
      let x = p.x;
      let z = p.z;
      if (blocked(x, z)) {
        const free = this.nearestFree(x, z, 2);
        if (!free) continue;
        [x, z] = free;
      }
      if (tooClose(x, z, 3)) continue; // fanal del GLB al mateix lloc
      const y = loader.getGroundHeight(x, z);
      const base = new THREE.Vector3(x, y, z);
      const yaw = (Math.floor(Math.abs(l.id) % 4) * Math.PI) / 2;
      spots.push({ kind: 'pole', base, yaw, bulb: new THREE.Vector3(x, y + POLE_BULB_Y, z), osm: true });
      remember(base);
    }

    // 2. Fanals generats al llarg dels carrers
    for (const street of data.streets) {
      const spacing = SPACING_M[street.highway] ?? 30;
      const pts = street.line.map(([lat, lon]) => {
        const p = loader.latLonToLocal(lat, lon, 0);
        return new THREE.Vector2(p.x, p.z);
      });
      let carry = spacing * 0.5;
      let side = 1;
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i];
        const seg = pts[i + 1].clone().sub(a);
        const len = seg.length();
        if (len < 0.01) continue;
        const dir = seg.divideScalar(len);
        const normal = new THREE.Vector2(-dir.y, dir.x);
        let t = carry;
        while (t <= len) {
          const cx = a.x + dir.x * t;
          const cz = a.y + dir.y * t;
          const spot =
            this.spotBeside(cx, cz, normal.x * side, normal.y * side) ??
            this.spotBeside(cx, cz, -normal.x * side, -normal.y * side);
          if (spot && !tooClose(spot.base.x, spot.base.z)) {
            spots.push(spot);
            remember(spot.base);
          }
          side = -side;
          t += spacing;
        }
        carry = t - len;
      }
    }
    return spots;
  }

  /**
   * Busca on posar un fanal a un costat de l'eix del carrer (cx, cz) en la direcció (nx, nz):
   * a la façana si és a prop (fanal de braç) o a la vorera (fanal de peu).
   */
  private spotBeside(cx: number, cz: number, nx: number, nz: number): LampSpot | null {
    const loader = this.loader;
    if (loader.isBlocked(cx, cz)) return null; // l'eix d'OSM passa per dins d'un edifici
    // Distància lliure fins a la façana en aquesta direcció
    let wall = Infinity;
    for (let d = 0.5; d <= POLE_MAX_OFFSET_M + POLE_FROM_WALL_M; d += 0.25) {
      if (loader.isBlocked(cx + nx * d, cz + nz * d)) {
        wall = d;
        break;
      }
    }
    if (wall < 1.2) return null; // carreró massa estret per a aquest costat

    if (wall <= WALL_MOUNT_MAX_M) {
      // Fanal de braç ancorat a la façana i apuntant cap a l'eix del carrer
      const wx = cx + nx * (wall - 0.3);
      const wz = cz + nz * (wall - 0.3);
      const y = loader.getGroundHeight(cx + nx * (wall - 1), cz + nz * (wall - 1));
      const yaw = Math.atan2(-nx, -nz);
      const reach = WALL_ARM_REACH;
      return {
        kind: 'wall',
        base: new THREE.Vector3(wx, y, wz),
        yaw,
        bulb: new THREE.Vector3(wx - nx * reach, y + WALL_BULB_Y, wz - nz * reach),
        osm: false,
      };
    }

    // Fanal de peu a la vorera, a prop de la façana (o a l'offset màxim si no n'hi ha)
    const off = Number.isFinite(wall) ? wall - POLE_FROM_WALL_M : POLE_MAX_OFFSET_M * 0.7;
    const px = cx + nx * off;
    const pz = cz + nz * off;
    if (loader.isBlocked(px, pz) || loader.getClearance(px, pz, 0.8) < 0.5) return null;
    const y = loader.getGroundHeight(px, pz);
    return {
      kind: 'pole',
      base: new THREE.Vector3(px, y, pz),
      yaw: Math.atan2(nx, nz),
      bulb: new THREE.Vector3(px, y + POLE_BULB_Y, pz),
      osm: false,
    };
  }

  private nearestFree(x: number, z: number, maxR: number): [number, number] | null {
    for (let r = 0.5; r <= maxR; r += 0.5)
      for (let k = 0; k < 12; k++) {
        const a = (k / 12) * Math.PI * 2;
        const px = x + Math.cos(a) * r;
        const pz = z + Math.sin(a) * r;
        if (!this.loader.isBlocked(px, pz)) return [px, pz];
      }
    return null;
  }

  // ---------------------------------------------------------------------------
  // Geometria i materials
  // ---------------------------------------------------------------------------

  private build(spots: LampSpot[]): void {
    if (spots.length === 0) return;
    const geos = StreetLamps.lampGeometries();
    const ironMat = new THREE.MeshStandardMaterial({ color: IRON_COLOR, roughness: 0.55, metalness: 0.45 });
    const poolTex = StreetLamps.radialTexture();

    // Agrupa per sectors
    const bySector = new Map<string, LampSpot[]>();
    for (const s of spots) {
      const k = `${Math.floor(s.base.x / SECTOR_M)}_${Math.floor(s.base.z / SECTOR_M)}`;
      const list = bySector.get(k) ?? [];
      list.push(s);
      bySector.set(k, list);
    }

    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const one = new THREE.Vector3(1, 1, 1);
    const up = new THREE.Vector3(0, 1, 0);
    let sectorIndex = 0;

    for (const list of bySector.values()) {
      // Cada sector té els seus materials (mateix shader) per encendre's amb un petit desfasament
      const glass = new THREE.MeshStandardMaterial({
        color: GLASS_COLOR,
        emissive: GLASS_EMISSIVE,
        emissiveIntensity: 0,
        roughness: 0.25,
        metalness: 0,
      });
      const pool = new THREE.MeshBasicMaterial({
        map: poolTex,
        color: POOL_COLOR,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: true,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      });
      const halo = new THREE.PointsMaterial({
        map: poolTex,
        color: 0xffc27a,
        size: 2.4,
        sizeAttenuation: true,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      // Llindar pseudoaleatori estable per sector
      const threshold = ((Math.sin(sectorIndex * 12.9898) * 43758.5453) % 1 + 1) % 1 * 0.3;
      this.sectors.push({ glass, pool, halo, threshold });
      sectorIndex++;

      const sector = new THREE.Group();
      for (const kind of ['pole', 'wall'] as DrawnKind[]) {
        const items = list.filter((s) => s.kind === kind);
        if (items.length === 0) continue;
        const glassMesh = new THREE.InstancedMesh(geos[kind].glass, glass, items.length);
        const matrices = items.map((s) => new THREE.Matrix4().compose(s.base, q.setFromAxisAngle(up, s.yaw), one));
        matrices.forEach((matrix, i) => glassMesh.setMatrixAt(i, matrix));
        glassMesh.name = `Fanal_${kind}_Vidre`;
        glassMesh.computeBoundingSphere();
        const { iron: near, ironFar: far } = geos[kind];
        const iron = lodInstances({ name: `Fanal_${kind}_Ferro`, near, far, lodM: IRON_LOD_M, material: ironMat, matrices });
        sector.add(iron, glassMesh);
      }

      // Taca de llum càlida a terra sota cada bombeta (llum falsejada, sense cost d'il·luminació)
      const poolGeo = new THREE.PlaneGeometry(10, 10);
      poolGeo.rotateX(-Math.PI / 2);
      const pools = new THREE.InstancedMesh(poolGeo, pool, list.length);
      pools.renderOrder = 2;
      const haloPos = new Float32Array(list.length * 3);
      list.forEach((s, i) => {
        m.makeTranslation(s.bulb.x, s.base.y + 0.1, s.bulb.z);
        pools.setMatrixAt(i, m);
        haloPos.set([s.bulb.x, s.bulb.y, s.bulb.z], i * 3);
      });
      pools.computeBoundingSphere();
      const haloGeo = new THREE.BufferGeometry();
      haloGeo.setAttribute('position', new THREE.BufferAttribute(haloPos, 3));
      haloGeo.computeBoundingSphere();
      const halos = new THREE.Points(haloGeo, halo);
      halos.renderOrder = 3;
      sector.add(pools, halos);
      this.group.add(sector);
    }
    this.setLevel(this.level);
  }

  /** 0 = apagats (dia), 1 = plena nit. Es crida contínuament durant la transició. */
  setLevel(level: number): void {
    this.level = level;
    for (const s of this.sectors) {
      // Cada sector s'encén una mica abans o després: les llums apareixen en onades pel poble
      const l = THREE.MathUtils.smoothstep(level, s.threshold, s.threshold + 0.55);
      s.glass.emissiveIntensity = l * 2.6;
      s.glass.color.setHex(GLASS_COLOR).multiplyScalar(1 - 0.35 * l); // vidre més fosc de dia, la llum ve de l'emissiu
      s.pool.opacity = l * 0.32;
      s.pool.visible = l > 0.01;
      s.halo.opacity = l * 0.4;
      s.halo.visible = l > 0.01;
    }
  }

  /** Geometries de ferro i vidre dels dos models (origen a terra, +Z = cap al carrer). */
  private static lampGeometries(): Record<DrawnKind, { iron: THREE.BufferGeometry; ironFar: THREE.BufferGeometry; glass: THREE.BufferGeometry }> {
    const at = (g: THREE.BufferGeometry, x: number, y: number, z: number) => {
      g.translate(x, y, z);
      return g;
    };
    const cyl = (rt: number, rb: number, h: number, y0: number, sides = 8, x = 0, z = 0) =>
      at(new THREE.CylinderGeometry(rt, rb, h, sides), x, y0 + h / 2, z);
    const square = (g: THREE.BufferGeometry) => {
      g.rotateY(Math.PI / 4);
      return g;
    };
    const strip = (g: THREE.BufferGeometry) => {
      // mergeGeometries necessita els mateixos atributs: només posició i normal
      g.deleteAttribute('uv');
      return g.index ? g.toNonIndexed() : g;
    };

    /** Llanterna de quatre vidres (base, vidres i teulada) amb el fons a l'alçada y0. */
    const lantern = (y0: number, x = 0, z = 0) => ({
      iron: [
        square(at(new THREE.CylinderGeometry(0.2, 0.12, 0.16, 4), 0, 0, 0)).translate(x, y0 + 0.08, z),
        square(at(new THREE.CylinderGeometry(0.33, 0.29, 0.05, 4), 0, 0, 0)).translate(x, y0 + 0.73, z),
        square(at(new THREE.ConeGeometry(0.34, 0.3, 4), 0, 0, 0)).translate(x, y0 + 0.9, z),
        cyl(0.05, 0.07, 0.1, y0 + 1.03, 6, x, z),
        at(new THREE.IcosahedronGeometry(0.06, 0), x, y0 + 1.18, z),
      ],
      glass: square(at(new THREE.CylinderGeometry(0.28, 0.19, 0.55, 4), 0, 0, 0)).translate(x, y0 + 0.435, z),
    });

    // --- Fanal de peu (full de mobiliari: «Fanal del nucli antic») ---
    const poleLantern = lantern(3.74);
    const poleIron = [
      cyl(0.2, 0.25, 0.22, 0),
      cyl(0.15, 0.2, 0.3, 0.22),
      cyl(0.12, 0.15, 0.22, 0.52, 8),
      cyl(0.065, 0.085, 3.0, 0.74, 6),
      cyl(0.11, 0.11, 0.08, 1.55, 8),
      cyl(0.1, 0.07, 0.14, 3.6, 8),
      ...poleLantern.iron,
    ];

    // --- Fanal de façana amb braç (carrers estrets del nucli antic) ---
    const r = WALL_ARM_REACH;
    const wallLantern = lantern(WALL_BULB_Y - 0.435, 0, r);
    const arm = new THREE.BoxGeometry(0.05, 0.05, r + 0.1);
    arm.translate(0, WALL_BULB_Y - 0.48, (r + 0.1) / 2 - 0.05);
    const brace = new THREE.BoxGeometry(0.035, 0.035, Math.hypot(r * 0.75, 0.45));
    brace.rotateX(-Math.atan2(0.45, r * 0.75));
    brace.translate(0, WALL_BULB_Y - 0.48 - 0.225, (r * 0.75) / 2);
    const wallIron = [
      at(new THREE.BoxGeometry(0.2, 0.55, 0.05), 0, WALL_BULB_Y - 0.62, 0.0),
      arm,
      brace,
      cyl(0.03, 0.03, 0.12, WALL_BULB_Y - 0.56, 6, 0, r),
      ...wallLantern.iron,
    ];

    const merge = (list: THREE.BufferGeometry[]) => {
      const g = mergeGeometries(list.map(strip), false);
      if (!g) throw new Error('No s\'han pogut fusionar les geometries del fanal');
      return g;
    };
    return {
      pole: { iron: merge(poleIron), ironFar: merge([cyl(0.08, 0.2, 3.74, 0, 4), ...poleLantern.iron.slice(0, 3)]), glass: merge([poleLantern.glass]) },
      wall: { iron: merge(wallIron), ironFar: merge([wallIron[0], arm, ...wallLantern.iron.slice(0, 3)]), glass: merge([wallLantern.glass]) },
    };
  }

  private static radialTex: THREE.CanvasTexture | null = null;

  private static radialTexture(): THREE.CanvasTexture {
    if (this.radialTex) return this.radialTex;
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const ctx = c.getContext('2d')!;
    const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.35, 'rgba(255,255,255,0.45)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    this.radialTex = tex;
    return tex;
  }
}
