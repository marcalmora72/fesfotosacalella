import * as THREE from 'three';
import { mergeStaticShadows } from './perf/shadowOnly';
import { applyWorldUv, getCobbleTexture, getPanotTexture, PANOT_TILE_M } from './style/GroundTextures';
import { buildChurchStreetSections, carveStreet, CHURCH_STREET_MATERIAL, CHURCH_STREET_PAVING } from './style/ChurchStreetPaving';
import { buildGraniteSections, GRANITE_MATERIAL, GRANITE_PAVING } from './style/GranitePaving';
import { carveGround, growArea } from './style/GroundCarving';
import { squareAreas } from './world/MurielCasalsPlan';
import { closedTracks, openAreas } from './world/UnderpassPlan';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { applyLowPolyStyle, registerNightEmissive, registerWetSurface } from './style/LowPolyStyle';
import { lightHeroMesh } from './style/HeroNightLights';
import { CityZones } from './world/CityZones';
import { ParkPatch } from './world/park/ParkPatch';
import { CoastTerrain } from './world/CoastTerrain';
import { PathClearing } from './world/PathClearing';
import { sampleTerrain, TerrainPatch, type ReliefFile } from './world/terrainPatch';
import { applyTextureFallback } from './world/TextureFallback';
import { fetchBinary } from './perf/fetchBinary';
import type {
  CalellaLocation,
  GeoCoord,
  LocalPosition,
  LocationsCatalog,
  PlayableBounds,
} from './types';

const EARTH_RADIUS_M = 6_378_137;
/** Qui és a menys d'aquesta distància per sota del tauler d'una passarel·la, hi puja. */
const BRIDGE_STEP_M = 0.9;

/** Metadades del nivell generades per blender/build_calella_level.py (public/models/calella_level.json). */
export interface CalellaLevelData {
  version: number;
  seaLevel: number;
  terrain: { url: string; x0: number; z0: number; cell: number; nx: number; nz: number };
  collision: { url: string; x0: number; z0: number; cell: number; nx: number; nz: number };
  /** Eix de la via R1 (x, y, z en metres locals Three.js), de sud-oest a nord-est. */
  railPath: [number, number, number][];
  /** Línia de costa (x, z), de sud-oest a nord-est; el mar queda a +z. */
  coastline: [number, number][];
}

/** Consulta del món per al jugador: alçada del terra i obstacles (edificis, mar). */
export interface WorldQuery {
  /** `y` és l'alçada del terra on és el jugador: als passos soterrats decideix a quin pis es pregunta. */
  getGroundHeight(x: number, z: number, y?: number): number;
  isBlocked(x: number, z: number, y?: number): boolean;
  /** Alçada del sostre que el jugador té a sobre, si n'hi ha. */
  getCeiling?(x: number, z: number, y: number): number | null;
  /** Cert si la càmera no pot ser en aquest punt; null si aquí val la regla general. */
  isCameraBlocked?(x: number, y: number, z: number): boolean | null;
}
/** Tros de relleu rebaixat: quants metres s'enfonsa cada punt (0 a fora). */
export interface GroundCut {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  depthAt(x: number, z: number): number;
}

/** Capes de terra del nivell que s'obren on hi ha un pou d'un pas soterrat. */
const GROUND_LAYERS =
  /^Calella_(Asfalt|Paviment|Vorada|Terra_Urbana|Sauló|Sauló_Passeig|Cami_Terra|Balast|Rail|Sorra|Gespa|Herba_Seca|Pintura_Blava|Pintura_Blanca|Roca|Formigo)$/;
const STREET_FURNITURE = /^Calella_(Metall_Fosc|Vidre_Fosc|Llum_Calida)$/;
const STREET_FURNITURE_REACH_M = 1;
/** Fins on arriben (m) les boques de formigó que el nivell dibuixa al voltant de cada pas. */
const UNDERPASS_PORTAL_REACH_M = 4;
/** Mitja amplada (m) de la franja de la via que la màscara de col·lisions tanca. */
const RAILWAY_HALF_WIDTH_M = 3.6;
const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;

export function buildOpenStreetMapUrl(lat: number, lon: number, zoom = 18): string {
  const latStr = lat.toFixed(6);
  const lonStr = lon.toFixed(6);
  return `https://www.openstreetmap.org/?mlat=${latStr}&mlon=${lonStr}#map=${zoom}/${latStr}/${lonStr}`;
}

type PolyBox = { poly: [number, number][]; minX: number; maxX: number; minZ: number; maxZ: number };

function polyBox(poly: [number, number][]): PolyBox {
  const xs = poly.map((p) => p[0]);
  const zs = poly.map((p) => p[1]);
  return { poly, minX: Math.min(...xs), maxX: Math.max(...xs), minZ: Math.min(...zs), maxZ: Math.max(...zs) };
}

/** Punt dins polígon (x, z) amb prefiltre de capsa. */
function inPolyBox(b: PolyBox, x: number, z: number): boolean {
  if (x < b.minX || x > b.maxX || z < b.minZ || z > b.maxZ) return false;
  const p = b.poly;
  let hit = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    if (p[i][1] > z !== p[j][1] > z && x < ((p[j][0] - p[i][0]) * (z - p[i][1])) / (p[j][1] - p[i][1]) + p[i][0]) hit = !hit;
  }
  return hit;
}

/** Tint càlid per color de façana (blender/facade_atlas.py): Ocre, Rosa, Crema i Blanc. */
const FACADE_WARMTH: [RegExp, number][] = [
  [/^Calella_Facana_.*_Ocre(_PB)?$/, 0xffd49a],
  [/^Calella_Facana_.*_Rosa(_PB)?$/, 0xffbf9e],
  [/^Calella_Facana_.*_Crema(_PB)?$/, 0xffecc0],
  [/^Calella_Facana_(.*_)?Blanc(_PB)?$/, 0xfff6e6],
  [/^Calella_Facana_Crema$/, 0xffecc0],
  [/^Calella_LOD_Edificis$/, 0xffe2c0],
];

export class CalellaLoader implements WorldQuery {
  private readonly scene: THREE.Scene;
  private readonly gltfLoader: GLTFLoader;
  private readonly dracoLoader: DRACOLoader;

  private origin: GeoCoord = { lat: 41.61375, lon: 2.65833 };
  private bounds: PlayableBounds = {
    minX: -1800,
    maxX: 1400,
    minZ: -1600,
    maxZ: 900,
  };
  private locations: CalellaLocation[] = [];
  private poiMarkersGroup = new THREE.Group();
  private levelData: CalellaLevelData | null = null;
  private terrainHeights: Int16Array | null = null;
  private terrainPatch: TerrainPatch | null = null;
  /** Terreny detallat del Parc Dalmau: hi mana sobre la malla de 10 m i la màscara de col·lisions. */
  private parkPatch: ParkPatch | null = null;
  private coast: CoastTerrain | null = null;
  private pathClearing: PathClearing | null = null;
  private readonly groundCuts: GroundCut[] = [];
  private readonly walkSurfaces: { area: PolyBox; heightAt: (x: number, z: number) => number }[] = [];
  private readonly bridges: { outer: PolyBox; deck: PolyBox; heightAt: (x: number, z: number) => number }[] = [];
  private collisionBits: Uint8Array | null = null;
  /** Plantes dels edificis singulars: 'hide' (zona on la màscara del cadastre s'ignora) i 'solid' (el que bloqueja). */
  private heroCollision: { name: string; hide: PolyBox; solid: PolyBox; enclosureOf?: string }[] = [];
  /** Plantes afegides pel joc (no surten a la màscara del nivell). */
  private readonly addedSolids: PolyBox[] = [];
  private readonly openViews: PolyBox[] = [];
  private readonly walkables: { box: PolyBox; heightAt: (x: number, z: number) => number }[] = [];
  /** Plantes d'edificis falsos: la màscara del nivell hi diu que hi ha paret i no n'hi ha. */
  private readonly clearedAreas: PolyBox[] = [];
  private cityMesh: THREE.Group | null = null;
  private heroGroup: THREE.Group | null = null;
  /** Ciutat carregada per zones (null si el nivell és d'un sol fitxer). */
  private cityZones: CityZones | null = null;
  /** Plantes dels edificis singulars: les parts de ciutat que arriben després també s'hi retallen. */
  private heroHidePolygons: [number, number][][] = [];
  /** Sostre (m) dels volums falsos: el que passa de l'alçada és del veí i es queda. */
  private readonly falseTops = new Map<[number, number][], number>();
  private heroFootprints: { name: string; polygon: [number, number][] }[] = [];
  private readonly styledCityMaterials = new WeakSet<THREE.Material>();

  constructor(scene: THREE.Scene, dracoDecoderPath = import.meta.env.BASE_URL + 'draco/') {
    this.scene = scene;
    this.poiMarkersGroup.name = 'Calella_POI_Markers';
    this.scene.add(this.poiMarkersGroup);

    this.dracoLoader = new DRACOLoader();
    this.dracoLoader.setDecoderPath(dracoDecoderPath);

    this.gltfLoader = new GLTFLoader();
    this.gltfLoader.setDRACOLoader(this.dracoLoader);
  }

  /**
   * Carrega el catàleg de localitzacions georeferenciades i estableix l'origen local.
   */
  async loadLocations(jsonUrl = import.meta.env.BASE_URL + 'data/locations.json'): Promise<LocationsCatalog> {
    const response = await fetch(jsonUrl);
    if (!response.ok) {
      throw new Error(`No s'ha pogut carregar ${jsonUrl} (${response.status})`);
    }
    const catalog: LocationsCatalog = await response.json();
    this.origin = catalog.metadata.origin;
    this.bounds = catalog.metadata.playableBoundsMeters;
    this.locations = catalog.locations;
    this.spawnPoiMarkers();
    return catalog;
  }

  /**
   * Carrega la ciutat per zones (public/models/zones/, vegeu src/world/CityZones.ts): espera només
   * la zona on apareix el jugador i la resta arriba en segon pla. `onPart` rep cada part que arriba
   * (p. ex. per registrar materials i fanals). Retorna null si no hi ha zones.json. Amb `sector`,
   * en lloc de la zona sencera només carrega l'espai del tutorial.
   */
  async loadCityZones(
    spawn: { x: number; z: number },
    onPart: (obj: THREE.Object3D) => void,
    sector: { url: string; bytes: number } | null = null,
    zonesUrl = import.meta.env.BASE_URL + 'models/zones/'
  ): Promise<CityZones | null> {
    const index = await CityZones.fetchIndex(zonesUrl);
    if (!index) return null;
    const zones = new CityZones(this.gltfLoader, zonesUrl, index);
    this.parkPatch = await ParkPatch.load().catch((err) => {
      console.warn('parc_dalmau no disponible; el Parc Dalmau queda amb el terreny del nivell.', err);
      return null;
    });
    zones.onPartLoaded((obj) => {
      this.parkPatch?.cutFrom(obj);
      // Primer el relleu: en acabat, l'estil hi obre els pous i les lleres
      this.terrainPatch?.applyTo(obj);
      this.coast?.applyTo(obj, (x, z) => this.levelHeight(x, z));
      this.styleCityMaterials(obj);
      this.pathClearing?.clearTrees(obj);
      if (this.heroHidePolygons.length > 0) this.hideCityBuildingsInside(this.heroHidePolygons, obj);
      onPart(obj);
    });
    this.cityZones = zones;
    this.cityMesh = zones.root;
    this.scene.add(zones.root);
    if (sector) await zones.loadSector(sector.url, sector.bytes);
    else await zones.loadInitial(spawn.x, spawn.z);
    return zones;
  }

  getCityZones(): CityZones | null {
    return this.cityZones;
  }

  /**
   * Carrega la malla base de Calella d'un sol fitxer (.glb amb Draco). Format antic, abans de les zones.
   */
  async loadCityMesh(glbUrl = import.meta.env.BASE_URL + 'models/calella_base.glb'): Promise<THREE.Group> {
    return new Promise((resolve, reject) => {
      this.gltfLoader.load(
        glbUrl,
        (gltf) => {
          const city = gltf.scene;
          city.name = 'Calella_Base_City';
          applyTextureFallback(gltf, glbUrl);
          this.styleCityMaterials(city);
          this.scene.add(city);
          this.cityMesh = city;
          resolve(city);
        },
        undefined,
        (error) => reject(error)
      );
    });
  }

  /**
   * Carrega els edificis singulars (hero assets: mercat, església, ajuntaments, fàbrica Llobet-Guri,
   * far i Les Torretes) generats per blender/heroes/export_heroes.py. Ja vénen col·locats en
   * coordenades locals i assentats sobre el terreny. Si el fitxer no hi és, el joc continua igual.
   */
  async loadHeroAssets(
    glbUrl = import.meta.env.BASE_URL + 'models/calella_heroes.glb',
    footprintsUrl = glbUrl.replace(/\.glb$/, '.json')
  ): Promise<THREE.Group | null> {
    try {
      const gltf = await this.gltfLoader.loadAsync(glbUrl);
      const heroes = this.styleHeroAssets(gltf, glbUrl);
      heroes.name = 'Calella_Hero_Assets';
      this.liftHeroes(heroes);
      this.scene.add(heroes);
      this.heroGroup = heroes;
      this.scene.add(mergeStaticShadows(heroes));
      // Amaga els volums genèrics de la malla base que queden dins de cada edifici singular
      try {
        const res = await fetch(footprintsUrl);
        if (res.ok) {
          const data: { footprints: { name: string; polygon: [number, number][]; solid?: [number, number][]; enclosureOf?: string }[] } = await res.json();
          this.heroHidePolygons = data.footprints.map((f) => f.polygon);
          this.heroFootprints = data.footprints.map((f) => ({ name: f.name, polygon: f.polygon }));
          if (this.cityMesh) this.hideCityBuildingsInside(this.heroHidePolygons, this.cityMesh);
          // Col·lisions: dins la zona amagada mana la planta real de l'edifici singular, no el bloc del cadastre
          this.heroCollision = data.footprints
            .filter((f) => f.solid && f.solid.length >= 3)
            .map((f) => ({ name: f.name, hide: polyBox(f.polygon), solid: polyBox(f.solid!), enclosureOf: f.enclosureOf }));
        }
      } catch (err) {
        console.warn('calella_heroes.json no disponible; els edificis genèrics es mantenen.', err);
      }
      return heroes;
    } catch (err) {
      console.warn('calella_heroes.glb no disponible; es mostren només els edificis genèrics.', err);
      return null;
    }
  }

  /** Afegeix més edificis singulars als que ja hi ha (la resta de la ciutat, en acabar el tutorial). */
  async loadMoreHeroAssets(glbUrl: string): Promise<THREE.Group | null> {
    try {
      const more = this.styleHeroAssets(await this.gltfLoader.loadAsync(glbUrl), glbUrl);
      this.liftHeroes(more);
      (this.heroGroup ?? this.scene).add(more);
      this.scene.add(mergeStaticShadows(more));
      return more;
    } catch (err) {
      console.warn(`No s'han pogut carregar els edificis singulars de ${glbUrl}:`, err);
      return null;
    }
  }

  /** Els models vénen assentats al relleu del nivell: Les Torretes pugen amb el cim corregit. */
  private liftHeroes(heroes: THREE.Object3D): void {
    heroes.updateMatrixWorld(true);
    const lifts = new Map<string, number>();
    heroes.traverse((child) => {
      const tower = child instanceof THREE.Mesh ? /^Hero_Torreta\d/.exec(child.name)?.[0] : undefined;
      if (!tower) return;
      // Totes les peces d'una torre han de pujar igual: mana la primera, que en porta la base
      if (!lifts.has(tower)) {
        const c = new THREE.Box3().setFromObject(child).getCenter(new THREE.Vector3());
        lifts.set(tower, this.reliefShift(c.x, c.z));
      }
      child.position.y += lifts.get(tower)!;
    });
  }

  private styleHeroAssets(gltf: GLTF, url: string): THREE.Group {
    applyTextureFallback(gltf, url);
    gltf.scene.traverse((child) => {
      if (!(child instanceof THREE.Mesh)) return;
      child.castShadow = true;
      child.receiveShadow = true;
      // El vidre dels fanals de façana s'encén al capvespre i de nit, com els del carrer
      const mat = child.material;
      if (mat instanceof THREE.MeshStandardMaterial && /(CanLiro|Orfeo|Macaya)_fanal$/.test(mat.name)) {
        mat.emissive.set(0xfdba74);
        registerNightEmissive(mat, { day: 0, dusk: 1.5, night: 2.2 });
      }
      if (mat instanceof THREE.MeshStandardMaterial) lightHeroMesh(child, mat);
      // Els projectors de l'Orfeó banyen la façana: llum pròpia molt suau, sense afegir cap focus a l'escena
      if (mat instanceof THREE.MeshStandardMaterial && /Orfeo_(salmo|crema|gris|motllura|pedra|socol|retol|finestral|tram)/.test(mat.name)) {
        mat.emissive.copy(mat.color).multiply(new THREE.Color(0xffd6a0));
        mat.emissiveMap = mat.map;
        registerNightEmissive(mat, { day: 0, dusk: 0.12, night: 0.3 });
      }
    });
    applyLowPolyStyle(gltf.scene);
    return gltf.scene;
  }

  /**
   * Treu de la malla base els triangles d'edificis (façanes, teulades, terrats) que tenen el centre o algun
   * vèrtex dins d'algun dels polígons (x, z) donats. Serveix per deixar lloc als edificis singulars.
   */
  private hideCityBuildingsInside(polygons: [number, number][][], root: THREE.Object3D): void {
    if (polygons.length === 0) return;
    // També les caixes LOD (es veuen de lluny) dels edificis genèrics
    const BUILDING_MAT = /^Calella_(Facana_|Terrat|Teula|Pedra_Esglesia|Far_Blanc|Maó|LOD_Edificis)/;
    const boxes = polygons.map((poly) => {
      const xs = poly.map((p) => p[0]);
      const zs = poly.map((p) => p[1]);
      return { poly, top: this.falseTops.get(poly) ?? Infinity, minX: Math.min(...xs), maxX: Math.max(...xs), minZ: Math.min(...zs), maxZ: Math.max(...zs) };
    });
    const inside = (x: number, z: number, y: number): boolean => {
      for (const b of boxes) {
        if (y > b.top || x < b.minX || x > b.maxX || z < b.minZ || z > b.maxZ) continue;
        let hit = false;
        const p = b.poly;
        for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
          if (p[i][1] > z !== p[j][1] > z && x < ((p[j][0] - p[i][0]) * (z - p[i][1])) / (p[j][1] - p[i][1]) + p[i][0]) hit = !hit;
        }
        if (hit) return true;
      }
      return false;
    };
    root.updateMatrixWorld(true);
    const c = new THREE.Vector3();
    root.traverse((child) => {
      if (!(child instanceof THREE.Mesh)) return;
      const mat = child.material as THREE.Material;
      if (!BUILDING_MAT.test(mat.name)) return;
      const geom = child.geometry as THREE.BufferGeometry;
      const pos = geom.getAttribute('position');
      const index = geom.getIndex();
      const triCount = index ? index.count / 3 : pos.count / 3;
      const keep: number[] = [];
      let removed = 0;
      for (let t = 0; t < triCount; t++) {
        c.set(0, 0, 0);
        const ids = [0, 1, 2].map((k) => (index ? index.getX(t * 3 + k) : t * 3 + k));
        const corners = ids.map((id) => new THREE.Vector3().fromBufferAttribute(pos, id).applyMatrix4(child.matrixWorld));
        const top = Math.max(...corners.map((corner) => corner.y));
        const allInside = corners.every((corner) => inside(corner.x, corner.z, top));
        corners.forEach((corner) => c.add(corner));
        c.multiplyScalar(1 / 3);
        // Només el que queda sencer dins la planta del hero. Els veïns ja surten retallats del
        // generador (build_calella_level.py): si se'n treien triangles, quedaven cases sense parets.
        if (allInside && inside(c.x, c.z, top)) removed++;
        else keep.push(...ids);
      }
      if (removed > 0) geom.setIndex(keep);
    });
  }

  /**
   * Connecta els materials del GLB (noms `Calella_<Nom>`, vegeu docs/guia_estil_blender_claude.md)
   * amb el sistema d'estil: finestres i fanals que s'encenen de nit, paviment que es mulla i
   * ombres només als volums (les superfícies planes no projecten ombra).
   */
  private styleCityMaterials(city: THREE.Object3D): void {
    const FLAT_NO_SHADOW = /Calella_(Mar|Escuma|Sorra|Asfalt|Paviment|Paviment_Esglesia|Paviment_Granit|Sauló_Passeig|Cami_Terra|Balast|Terra_Urbana|Pintura_Blava|Pintura_Verda|Vorada|Vorera)$/;
    const seen = this.styledCityMaterials;
    this.openUnderpasses(city);
    this.paveStreets(city);
    city.traverse((child) => {
      if (!(child instanceof THREE.Mesh)) return;
      const mat = child.material as THREE.MeshStandardMaterial;
      child.castShadow = !FLAT_NO_SHADOW.test(mat.name);
      child.receiveShadow = !/Calella_(Mar|Escuma)$/.test(mat.name);
      // Llambordes (fase 3): coordenades de textura del món a cada malla de paviment
      if (mat.name === 'Calella_Paviment') applyWorldUv(child);
      if (mat.name === 'Calella_Vorera') applyWorldUv(child, PANOT_TILE_M);
      if (seen.has(mat) || !mat.isMeshStandardMaterial) return;
      seen.add(mat);
      // Façanes més càlides i saturades (fase 3, referència d'estil): el color del material
      // multiplica la textura de l'atles, i les finestres i persianes fosques gairebé no canvien.
      const warm = FACADE_WARMTH.find(([re]) => re.test(mat.name));
      if (warm) mat.color.setHex(warm[1]);
      if (mat.name.startsWith('Calella_Facana_') && mat.emissiveMap) {
        registerNightEmissive(mat, { day: 0, dusk: 1.5, night: 2.2 });
        // Façanes per tipologia (blender/facade_atlas.py): textura nítida als carrers estrets vistos
        // de biaix. Three.js ja la limita al màxim que admeti la GPU.
        if (mat.map) mat.map.anisotropy = 8;
        mat.emissiveMap.anisotropy = 8;
      } else if (mat.name === 'Calella_Llum_Calida') {
        registerNightEmissive(mat, { day: 0.3, dusk: 2.0, night: 2.5 });
      } else if (mat.name === CHURCH_STREET_MATERIAL || mat.name === GRANITE_MATERIAL) {
        registerWetSurface(mat);
      } else if (/Calella_(Asfalt|Paviment|Vorera)$/.test(mat.name)) {
        if (mat.name === 'Calella_Paviment') {
          mat.map = getCobbleTexture();
          // Pedra una mica més càlida que el gris del paviment llis d'abans
          mat.color.setHex(0xe0c8a4);
          mat.needsUpdate = true;
        } else if (mat.name === 'Calella_Vorera') {
          mat.map = getPanotTexture();
          mat.needsUpdate = true;
        }
        registerWetSurface(mat);
      }
    });
    applyLowPolyStyle(city);
  }

  /**
   * Obre el terra on hi ha les escales i rampes dels passos soterrats (src/world/Underpasses.ts) i treu el
   * que el nivell hi dibuixa per creuar la via a peu pla: la franja pavimentada i les boques de formigó.
   */
  private openUnderpasses(city: THREE.Object3D): void {
    const wells = openAreas();
    const tracks = closedTracks();
    const portals = tracks.map((t) => growArea(t, UNDERPASS_PORTAL_REACH_M));
    const aroundWells = wells.map((w) => growArea(w, STREET_FURNITURE_REACH_M));
    const layers: THREE.Mesh[] = [];
    const furniture: THREE.Mesh[] = [];
    city.traverse((child) => {
      if (!(child instanceof THREE.Mesh)) return;
      const name = (child.material as THREE.Material).name;
      if (GROUND_LAYERS.test(name)) layers.push(child);
      else if (STREET_FURNITURE.test(name)) furniture.push(child);
    });
    // Els fanals del nivell que quedarien plantats al mig d'una escala
    for (const mesh of furniture) carveGround(mesh, aroundWells);
    for (const mesh of layers) {
      const name = (mesh.material as THREE.Material).name;
      carveGround(mesh, name === 'Calella_Formigo' ? [...wells, ...portals] : name === 'Calella_Paviment' ? [...wells, ...tracks, ...squareAreas()] : wells);
    }
  }

  /** Terra propi de l'Església, Sant Joan i Sant Antoni. L'Església va primer: a les cruïlles mana el seu. */
  private paveStreets(city: THREE.Object3D): void {
    const paved: THREE.Mesh[] = [];
    city.traverse((child) => {
      // També el terra pla de la vora: aquests carrers no tenen voreres
      if (child instanceof THREE.Mesh && /^Calella_(Paviment|Terra_Urbana)$/.test((child.material as THREE.Material).name)) paved.push(child);
    });
    if (paved.length === 0) return;
    const toLocal = (lat: number, lon: number) => this.latLonToLocal(lat, lon);
    const church = buildChurchStreetSections(toLocal);
    const granite = buildGraniteSections(toLocal);
    for (const mesh of paved) {
      for (const street of [carveStreet(mesh, church, CHURCH_STREET_PAVING), carveStreet(mesh, granite, GRANITE_PAVING)]) {
        if (street) mesh.parent?.add(street);
      }
    }
  }

  /**
   * Carrega les dades de joc del nivell (alçades del terreny, col·lisions, via R1 i costa).
   * Si no hi són, el món continua pla (alçada 0) i sense obstacles.
   */
  async loadLevelData(baseUrl = import.meta.env.BASE_URL + 'models/'): Promise<CalellaLevelData> {
    const metaRes = await fetch(baseUrl + 'calella_level.json');
    if (!metaRes.ok) throw new Error(`No s'ha pogut carregar calella_level.json (${metaRes.status})`);
    const meta: CalellaLevelData = await metaRes.json();
    const [terrainBuf, collisionBuf, coast, relief] = await Promise.all([
      fetchBinary(baseUrl + meta.terrain.url),
      fetchBinary(baseUrl + meta.collision.url),
      CoastTerrain.fetch().catch((err) => {
        console.warn('Relleu de la costa no disponible; queda el del nivell.', err);
        return null;
      }),
      this.loadRelief(),
    ]);
    this.terrainHeights = new Int16Array(terrainBuf);
    this.terrainPatch = new TerrainPatch(meta.terrain, this.terrainHeights, relief);
    this.pathClearing = relief && new PathClearing(relief.eixos);
    // Les zones que arriben després es corregeixen en carregar-se (loadCityZones)
    if (this.cityMesh) {
      this.terrainPatch.applyTo(this.cityMesh);
      this.pathClearing?.clearTrees(this.cityMesh);
    }
    this.collisionBits = new Uint8Array(collisionBuf);
    this.parkPatch?.clearMask(this.collisionBits, meta.collision);
    this.levelData = meta;
    if (coast) {
      this.coast = coast;
      if (this.cityMesh) coast.applyTo(this.cityMesh, (x, z) => this.levelHeight(x, z));
      coast.applyCollision(meta.collision, this.collisionBits);
      coast.applyLines(meta);
    }
    this.placePoiMarkersOnTerrain();
    return meta;
  }

  /** Relleu real de Puig de Popa i Les Torretes. Si el fitxer no hi és, el turó queda com al nivell. */
  private async loadRelief(url = import.meta.env.BASE_URL + 'data/relleu_popa.json'): Promise<ReliefFile | null> {
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`${url} (${res.status})`);
      return await res.json();
    } catch (err) {
      console.warn("No s'ha pogut carregar el relleu de Puig de Popa.", err);
      return null;
    }
  }

  /** Metres que el relleu corregit ha pujat el terra del nivell original en aquest punt. */
  reliefShift(x: number, z: number): number {
    const level = this.levelHeight(x, z);
    return (this.coast?.heightAt(x, z) ?? level) - level + (this.terrainPatch?.deltaAt(x, z) ?? 0);
  }

  /** Cert si el joc hi ha tret l'arbre del nivell perquè hi passa un camí. */
  isTreeCleared(x: number, z: number): boolean {
    return this.pathClearing?.isOnPath(x, z) ?? false;
  }

  hasCityMesh(): boolean {
    return this.cityMesh !== null;
  }

  /**
   * Com latLonToLocal, però amb l'alçada del terreny real del nivell (si està carregat).
   * Les alçades de locations.json són aproximades i ja no coincideixen amb el relleu MDT02.
   */
  latLonToGround(lat: number, lon: number, fallbackElevationM = 0): LocalPosition {
    const local = this.latLonToLocal(lat, lon, fallbackElevationM);
    if (this.levelData) local.y = this.getGroundHeight(local.x, local.z);
    return local;
  }

  getParkPatch(): ParkPatch | null {
    return this.parkPatch;
  }

  getLevelData(): CalellaLevelData | null {
    return this.levelData;
  }

  /**
   * Alçada del terreny (m) a la posició local (x, z). Interpola exactament sobre els mateixos
   * triangles que la malla exportada des de Blender (diagonal sud-oest → nord-est de cada cel·la).
   */
  getGroundHeight(x: number, z: number, y?: number): number {
    const bridge = this.bridgeAt(x, z, y);
    if (bridge && inPolyBox(bridge.deck, x, z)) return bridge.heightAt(x, z);
    const ground = this.terrainHeight(x, z);
    let top = ground;
    for (const w of this.walkables) if (inPolyBox(w.box, x, z)) top = Math.max(top, w.heightAt(x, z));
    return top;
  }

  /** Alçada del relleu, sense comptar-hi andanes ni rampes. */
  terrainHeight(x: number, z: number): number {
    if (!this.levelData || !this.terrainHeights) return 0;
    const park = this.parkPatch;
    let ground = park?.contains(x, z) ? park.heightAt(x, z) : this.coast?.heightAt(x, z) ?? this.levelHeight(x, z);
    for (const cut of this.groundCuts) if (x > cut.minX && x < cut.maxX && z > cut.minZ && z < cut.maxZ) ground -= cut.depthAt(x, z);
    for (const surface of this.walkSurfaces) if (inPolyBox(surface.area, x, z)) ground = Math.max(ground, surface.heightAt(x, z));
    return Math.max(ground, this.levelData?.seaLevel ?? 0);
  }

  /** Relleu del nivell, sense la correcció de la costa. */
  private levelHeight(x: number, z: number): number {
    const t = this.levelData?.terrain;
    const h = this.terrainHeights;
    return t && h ? sampleTerrain(t, x, z, (i, j) => h[(t.nz - 1 - j) * t.nx + i] / 100) : 0;
  }

  /** Relleu real de la costa del far, o null si no s'ha pogut carregar. */
  getCoast(): CoastTerrain | null {
    return this.coast;
  }

  /**
   * Treu de la vista i de les col·lisions un volum del nivell que a la realitat no hi és. Amb `top` (m, alçada
   * del món) es respecten les parets d'un veí més alt que hi comparteixi mitgera.
   */
  removeFalseBuilding(polygon: [number, number][], top = Infinity): void {
    this.falseTops.set(polygon, top);
    this.heroHidePolygons.push(polygon);
    this.clearedAreas.push(polyBox(polygon));
    if (this.cityMesh) this.hideCityBuildingsInside([polygon], this.cityMesh);
  }

  /** Terra construït a sobre del relleu (escales, esplanades): es trepitja a `heightAt` dins de la planta (x, z). */
  addWalkSurface(polygon: [number, number][], heightAt: (x: number, z: number) => number): void {
    this.walkSurfaces.push({ area: polyBox(polygon), heightAt });
  }

  /**
   * Passarel·la per on es camina a sobre i també a sota: només compta per a qui ja és a la seva alçada. `outer` és la
   * planta amb les baranes, que aturen, i `deck` el tauler, que ha de sortir una mica de `outer` pels extrems.
   */
  addBridge(outer: [number, number][], deck: [number, number][], heightAt: (x: number, z: number) => number): void {
    this.bridges.push({ outer: polyBox(outer), deck: polyBox(deck), heightAt });
  }

  private bridgeAt(x: number, z: number, y: number | undefined): (typeof this.bridges)[number] | undefined {
    if (y === undefined) return undefined;
    return this.bridges.find((b) => (inPolyBox(b.deck, x, z) || inPolyBox(b.outer, x, z)) && y > b.heightAt(x, z) - BRIDGE_STEP_M);
  }

  /** Rebaixa el relleu (lleres dels torrents): s'hi pot baixar caminant. */
  addGroundCut(cut: GroundCut): void {
    this.groundCuts.push(cut);
  }

  /** Fa sòlida una planta (x, z) que el joc ha construït a sobre del nivell. */
  addSolidFootprint(polygon: [number, number][]): void {
    this.addedSolids.push(polyBox(polygon));
  }

  /** Planta on el que atura el jugador (cotxes, motos, una rampa enfonsada) no tapa la vista. */
  addOpenView(polygon: [number, number][]): void {
    this.openViews.push(polyBox(polygon));
  }

  isOpenView(x: number, z: number): boolean {
    return this.openViews.some((box) => inPolyBox(box, x, z));
  }

  /**
   * Cert dins del mur alt d'un recinte (`enclosureOf` a calella_heroes.json). És prim com una tanca,
   * però tapa la vista de tots els llocs menys del que tanca, que treu el cap per sobre.
   */
  isTallWall(x: number, z: number, locationId: string): boolean {
    return this.heroCollision.some((h) => h.enclosureOf !== undefined && h.enclosureOf !== locationId && inPolyBox(h.solid, x, z));
  }

  /** Obre o tanca al pas les cel·les d'1 m de la màscara amb el centre dins de la planta (x, z). */
  setCollision(polygon: [number, number][], isSolid: boolean): void {
    const c = this.levelData?.collision;
    const bits = this.collisionBits;
    if (!c || !bits) return;
    const box = polyBox(polygon);
    const cells = (from: number, to: number, origin: number, count: number): [number, number] => [
      Math.max(0, Math.floor((from - origin) / c.cell)),
      Math.min(count - 1, Math.floor((to - origin) / c.cell)),
    ];
    const [col0, col1] = cells(box.minX, box.maxX, c.x0, c.nx);
    const [row0, row1] = cells(box.minZ, box.maxZ, c.z0, c.nz);
    for (let row = row0; row <= row1; row++) {
      for (let col = col0; col <= col1; col++) {
        if (!inPolyBox(box, c.x0 + (col + 0.5) * c.cell, c.z0 + (row + 0.5) * c.cell)) continue;
        const idx = row * c.nx + col;
        if (isSolid) bits[idx >> 3] |= 1 << (idx & 7);
        else bits[idx >> 3] &= ~(1 << (idx & 7));
      }
    }
  }

  /**
   * Superfície per on es camina a sobre del nivell (una andana, una rampa): n'aixeca el terra i l'obre
   * encara que la màscara de col·lisions la tanqui. El que s'hi fa sòlid a sobre continua aturant.
   */
  addWalkable(polygon: [number, number][], heightAt: (x: number, z: number) => number): void {
    this.walkables.push({ box: polyBox(polygon), heightAt });
  }

  /**
   * Cert si (x, z) és dins d'un edifici, del mar o de la via (màscara d'1 m, vegeu calella_level.json).
   * Els edificis singulars de `ignoreHeroes` no compten.
   */
  isBlocked(x: number, z: number, y?: number, ignoreHeroes?: readonly string[]): boolean {
    const c = this.levelData?.collision;
    const bits = this.collisionBits;
    if (!c || !bits) return false;
    const col = Math.floor((x - c.x0) / c.cell);
    const row = Math.floor((z - c.z0) / c.cell);
    if (col < 0 || row < 0 || col >= c.nx || row >= c.nz) return true;
    const bridge = this.bridgeAt(x, z, y);
    if (bridge) return !inPolyBox(bridge.deck, x, z);
    for (const solid of this.addedSolids) if (inPolyBox(solid, x, z)) return true;
    for (const w of this.walkables) if (inPolyBox(w.box, x, z)) return false;
    for (const h of this.heroCollision) {
      if (inPolyBox(h.hide, x, z)) return !ignoreHeroes?.includes(h.name) && inPolyBox(h.solid, x, z);
    }
    if (this.parkPatch?.isSolid(x, z)) return true;
    for (const area of this.clearedAreas) if (inPolyBox(area, x, z)) return false;
    const idx = row * c.nx + col;
    return ((bits[idx >> 3] >> (idx & 7)) & 1) === 1;
  }

  /**
   * Cert si (x, z) és a la via del tren. La màscara de col·lisions la tanca perquè no s'hi camini,
   * però no tapa res: des del passeig es veuen les cases de l'altra banda.
   */
  isOnRailway(x: number, z: number): boolean {
    const path = this.levelData?.railPath ?? [];
    for (let i = 1; i < path.length; i++) {
      const [ax, , az] = path[i - 1];
      const dx = path[i][0] - ax;
      const dz = path[i][2] - az;
      const t = THREE.MathUtils.clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1), 0, 1);
      if (Math.hypot(ax + dx * t - x, az + dz * t - z) < RAILWAY_HALF_WIDTH_M) return true;
    }
    return false;
  }

  /**
   * Distància lliure (m) des de (x, z) fins a la paret, el mar o la via més propers,
   * mesurada en 16 direccions i limitada a `maxDist`.
   */
  getClearance(x: number, z: number, maxDist = 8): number {
    let best = maxDist;
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2;
      const dx = Math.cos(a);
      const dz = Math.sin(a);
      for (let d = 0; d < best; d += 0.5) {
        if (this.isBlocked(x + dx * d, z + dz * d)) {
          best = d;
          break;
        }
      }
    }
    return best;
  }

  /**
   * Punt d'aparició al mig d'un carrer prop de `pos`: lliure, connectat amb la xarxa de carrers
   * (no un pati tancat) i amb com a mínim `minClearance` metres fins a qualsevol façana.
   * Entre els candidats amb prou espai, tria el més proper a `pos`. Retorna `pos` modificat.
   */
  findStreetSpawn(pos: THREE.Vector3, eyeHeight = 1.7, radius = 120, minClearance = 3.5): THREE.Vector3 {
    if (!this.levelData) return pos;
    type Candidate = { x: number; z: number; score: number };
    const candidates: Candidate[] = [];
    for (let dz = -radius; dz <= radius; dz += 2) {
      for (let dx = -radius; dx <= radius; dx += 2) {
        const dist = Math.hypot(dx, dz);
        if (dist > radius) continue;
        const x = pos.x + dx;
        const z = pos.z + dz;
        if (this.isBlocked(x, z)) continue;
        const clearance = this.getClearance(x, z, 6);
        if (clearance < minClearance) continue;
        // Prou espai per a la càmera en 3a persona; a igualtat, el més a prop de la seu
        candidates.push({ x, z, score: Math.min(clearance, 4.5) * 10 - dist * 0.5 });
      }
    }
    candidates.sort((a, b) => b.score - a.score);
    for (const c of candidates.slice(0, 40)) {
      if (this.isOpenArea(c.x, c.z)) {
        pos.set(c.x, this.getGroundHeight(c.x, c.z) + eyeHeight, c.z);
        return pos;
      }
    }
    return this.snapToFreeGround(pos, eyeHeight);
  }

  /**
   * Col·loca un punt (p. ex. l'aparició del jugador) al lloc lliure més proper i a l'alçada
   * del terreny. Retorna el mateix vector modificat. `eyeHeight` s'afegeix a la y.
   */
  snapToFreeGround(pos: THREE.Vector3, eyeHeight = 1.7, maxRadius = 80): THREE.Vector3 {
    if (!this.levelData) return pos;
    if (!this.isOpenArea(pos.x, pos.z)) {
      search: for (let r = 2; r <= maxRadius; r += 2) {
        const steps = Math.max(8, Math.round((2 * Math.PI * r) / 2));
        for (let k = 0; k < steps; k++) {
          const a = (k / steps) * Math.PI * 2;
          const x = pos.x + Math.cos(a) * r;
          const z = pos.z + Math.sin(a) * r;
          if (this.isOpenArea(x, z)) {
            pos.x = x;
            pos.z = z;
            break search;
          }
        }
      }
    }
    pos.y = this.getGroundHeight(pos.x, pos.z) + eyeHeight;
    return pos;
  }

  /**
   * Orientació (yaw, convenció de PlayerController: endavant = (-sin, -cos)) cap a la direcció
   * més oberta des de (x, z), per no començar mirant una paret.
   */
  getOpenHeading(x: number, z: number, maxDist = 120): number {
    let bestYaw = 0;
    let bestDist = -1;
    for (let k = 0; k < 24; k++) {
      const yaw = (k / 24) * Math.PI * 2;
      const dx = -Math.sin(yaw);
      const dz = -Math.cos(yaw);
      let d = 0;
      while (d < maxDist && !this.isBlocked(x + dx * d, z + dz * d)) d += 2;
      // Espai darrere el jugador perquè la càmera en 3a persona no quedi dins una paret
      let back = 0;
      while (back < 10 && !this.isBlocked(x - dx * back, z - dz * back)) back += 1;
      const score = d + Math.min(back, 6) * 8;
      if (score > bestDist) {
        bestDist = score;
        bestYaw = yaw;
      }
    }
    return bestYaw;
  }

  /**
   * Cert si (x, z) és lliure i connecta amb una zona prou gran (carrers), no amb un pati tancat.
   * Fa un recorregut en amplada limitat sobre la màscara de col·lisions.
   */
  isOpenArea(x: number, z: number, minArea = 16000): boolean {
    const c = this.levelData?.collision;
    if (!c || this.isBlocked(x, z)) return false;
    // En cel·les, perquè no depengui de la resolució de la màscara (ara 1 m)
    const minCells = Math.ceil(minArea / (c.cell * c.cell));
    const startCol = Math.floor((x - c.x0) / c.cell);
    const startRow = Math.floor((z - c.z0) / c.cell);
    const seen = new Set<number>([startRow * c.nx + startCol]);
    const queue = [startRow * c.nx + startCol];
    for (let qi = 0; qi < queue.length && seen.size < minCells; qi++) {
      const idx = queue[qi];
      const row = Math.floor(idx / c.nx);
      const col = idx % c.nx;
      for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const r2 = row + dr;
        const c2 = col + dc;
        if (r2 < 0 || c2 < 0 || r2 >= c.nz || c2 >= c.nx) continue;
        const n = r2 * c.nx + c2;
        if (seen.has(n)) continue;
        if (((this.collisionBits![n >> 3] >> (n & 7)) & 1) === 1) continue;
        seen.add(n);
        queue.push(n);
      }
    }
    return seen.size >= minCells;
  }

  private placePoiMarkersOnTerrain(): void {
    for (const marker of this.poiMarkersGroup.children) {
      marker.position.y = this.getGroundHeight(marker.position.x, marker.position.z) + 14;
    }
  }

  /**
   * Projecta coordenades geogràfiques (WGS84 lat/lon) a metres locals (X, Y, Z)
   * centrats a l'origen de Calella (Plaça de l'Església).
   * +X = Est, -Z = Nord (convenció Three.js).
   */
  /** Plantes (x, z) dels edificis singulars carregats, amb el nom del hero asset. */
  /**
   * Reserva una planta per a un edifici singular nou i retalla els volums
   * genèrics que ja s'hagin carregat. Les zones futures també la rebran.
   */
  addBuildingExclusion(polygon: [number, number][]): void {
    if (polygon.length < 3) return;
    this.heroHidePolygons.push(polygon);
    if (this.cityMesh) this.hideCityBuildingsInside([polygon], this.cityMesh);
  }

  getHeroFootprints(): readonly { name: string; polygon: [number, number][] }[] {
    return this.heroFootprints;
  }

  latLonToLocal(lat: number, lon: number, elevationM = 0): LocalPosition {
    const dLat = (lat - this.origin.lat) * DEG_TO_RAD;
    const dLon = (lon - this.origin.lon) * DEG_TO_RAD;
    const cosOrigin = Math.cos(this.origin.lat * DEG_TO_RAD);

    const x = dLon * EARTH_RADIUS_M * cosOrigin;
    const z = -dLat * EARTH_RADIUS_M;
    return { x, y: elevationM, z };
  }

  /**
   * Conversió inversa: transforma la posició local (X, Z) del món 3D
   * a coordenades geogràfiques reals (WGS84 lat/lon) per a OpenStreetMap.
   */
  localToLatLon(x: number, z: number): GeoCoord {
    const cosOrigin = Math.cos(this.origin.lat * DEG_TO_RAD);
    const dLat = (-z / EARTH_RADIUS_M) * RAD_TO_DEG;
    const dLon = (x / (EARTH_RADIUS_M * cosOrigin)) * RAD_TO_DEG;

    return {
      lat: Number((this.origin.lat + dLat).toFixed(6)),
      lon: Number((this.origin.lon + dLon).toFixed(6)),
    };
  }

  buildOpenStreetMapUrl(lat: number, lon: number, zoom = 18): string {
    return buildOpenStreetMapUrl(lat, lon, zoom);
  }

  getOpenStreetMapUrlForLocal(x: number, z: number, zoom = 18): string {
    const { lat, lon } = this.localToLatLon(x, z);
    return buildOpenStreetMapUrl(lat, lon, zoom);
  }

  getOrigin(): GeoCoord {
    return this.origin;
  }

  getLocations(): CalellaLocation[] {
    return this.locations;
  }

  getPlayableBounds(): PlayableBounds {
    return this.bounds;
  }

  /**
   * Retorna la ubicació del jugador en iniciar la partida (davant la seu de Fotofilm Calella).
   */
  getSpawnPosition(): THREE.Vector3 {
    const hq = this.locations.find((loc) => loc.isHQ) ?? this.locations[0];
    if (!hq) {
      return new THREE.Vector3(0, 1.7, 0);
    }
    // Punt d'inici explícit: plaça de Muriel Casals, davant la Policia Local i l'entrada de la seu
    if (hq.spawn) {
      const s = this.latLonToLocal(hq.spawn.lat, hq.spawn.lon, hq.elevationM);
      return new THREE.Vector3(s.x, s.y + 1.7, s.z);
    }
    const local = this.latLonToLocal(hq.lat, hq.lon, hq.elevationM);
    // lat/lon de la seu marquen l'entrada principal, a fora (escales de l'entrada del porxo blau, davant la Policia Local);
    // findStreetSpawn ajusta després al punt lliure més proper.
    if (hq.interiorLat !== undefined && hq.interiorLon !== undefined) {
      // uns metres enfora de l'entrada (lluny de la porta de la botiga), en la direcció interior → entrada
      const inner = this.latLonToLocal(hq.interiorLat, hq.interiorLon, hq.elevationM);
      const dx = local.x - inner.x;
      const dz = local.z - inner.z;
      const len = Math.hypot(dx, dz) || 1;
      return new THREE.Vector3(local.x + (dx / len) * 12, local.y + 1.7, local.z + (dz / len) * 12);
    }
    return new THREE.Vector3(local.x, local.y + 1.7, local.z);
  }

  /**
   * Orientació inicial (yaw, mateixa convenció que getOpenHeading) si la seu defineix cap a on
   * ha de mirar el jugador en començar (Policia Local a l'esquerra, porxo de la seu a la dreta);
   * si no, null.
   */
  getSpawnFacing(from: THREE.Vector3): number | null {
    const hq = this.locations.find((loc) => loc.isHQ);
    const s = hq?.spawn;
    if (!hq || !s || s.faceLat === undefined || s.faceLon === undefined) return null;
    // Mira entre la Policia Local (faceLat/faceLon) i l'entrada de la seu (lat/lon de la seu),
    // perquè en la primera vista es vegin tots dos edificis de la plaça.
    const unit = (lat: number, lon: number): [number, number] => {
      const t = this.latLonToLocal(lat, lon);
      const dx = t.x - from.x;
      const dz = t.z - from.z;
      const len = Math.hypot(dx, dz);
      return len < 0.5 ? [0, 0] : [dx / len, dz / len];
    };
    const [px, pz] = unit(s.faceLat, s.faceLon);
    const [ex, ez] = unit(hq.lat, hq.lon);
    const dx = px + ex;
    const dz = pz + ez;
    if (Math.hypot(dx, dz) < 0.1) return null;
    // getOpenHeading: direcció = (-sin(yaw), -cos(yaw)). `faceYawOffsetDeg` gira la vista
    // inicial (p. ex. perquè la façana de la seu no ocupi mitja pantalla)
    return Math.atan2(-dx, -dz) + ((s.faceYawOffsetDeg ?? 0) * Math.PI) / 180;
  }

  /**
   * Col·loca el punt d'inici: si és lliure i té prou espai per a la càmera, el manté on és
   * (p. ex. al mig d'una plaça petita); si no, busca el punt de carrer lliure més proper
   * amb un radi curt perquè no s'allunyi de la plaça.
   */
  placeSpawn(pos: THREE.Vector3, eyeHeight = 1.7): THREE.Vector3 {
    if (!this.levelData) return pos;
    const hq = this.locations.find((loc) => loc.isHQ);
    if (!hq?.spawn) return this.findStreetSpawn(pos, eyeHeight);
    if (!this.isBlocked(pos.x, pos.z) && this.getClearance(pos.x, pos.z, 6) >= 2.5) {
      pos.y = this.getGroundHeight(pos.x, pos.z) + eyeHeight;
      return pos;
    }
    return this.findStreetSpawn(pos, eyeHeight, 25, 2.5);
  }

  /**
   * Crea marcadors visuals discrets sobre cada localització per al reconeixement amb teleobjectiu.
   */
  private spawnPoiMarkers(): void {
    this.poiMarkersGroup.clear();

    const markerGeo = new THREE.OctahedronGeometry(1.1, 0);
    for (const loc of this.locations) {
      const color = loc.isHQ
        ? 0xf59e0b
        : loc.exhibitionType
          ? 0x10b981
          : loc.isHeroAsset
            ? 0x38bdf8
            : 0xe2e8f0;

      const markerMat = new THREE.MeshStandardMaterial({
        color,
        emissive: color,
        emissiveIntensity: 0.45,
        roughness: 0.3,
      });
      // Invisibles: es veien com a quadrats blancs sobre els edificis. Continuen al
      // graf de l'escena perquè el teleobjectiu i el visor els detecten amb el raig.
      markerMat.visible = false;

      // El primer és el del lloc; els altres (`photoPoints`) només serveixen per reconèixer-lo a les fotos
      for (const point of [loc, ...(loc.photoPoints ?? [])]) {
        const mesh = new THREE.Mesh(markerGeo, markerMat);
        const pos = this.latLonToLocal(point.lat, point.lon, loc.elevationM + 14);
        mesh.position.set(pos.x, pos.y, pos.z);
        mesh.userData = { locationId: loc.id, locationName: loc.name };
        this.poiMarkersGroup.add(mesh);
      }
    }
  }

  dispose(): void {
    this.dracoLoader.dispose();
  }
}
