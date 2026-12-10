import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import type {
  CalellaLocation,
  GeoCoord,
  LocalPosition,
  LocationsCatalog,
  PlayableBounds,
} from './types';

const EARTH_RADIUS_M = 6_378_137;
const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;

export function buildOpenStreetMapUrl(lat: number, lon: number, zoom = 18): string {
  const latStr = lat.toFixed(6);
  const lonStr = lon.toFixed(6);
  return `https://www.openstreetmap.org/?mlat=${latStr}&mlon=${lonStr}#map=${zoom}/${latStr}/${lonStr}`;
}

export class CalellaLoader {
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
   * Carrega la malla base de Calella (.glb comprimit amb Draco) generada per build_city_glb.py.
   */
  async loadCityMesh(glbUrl = import.meta.env.BASE_URL + 'models/calella_base.glb'): Promise<THREE.Group> {
    return new Promise((resolve, reject) => {
      this.gltfLoader.load(
        glbUrl,
        (gltf) => {
          const city = gltf.scene;
          city.name = 'Calella_Base_City';
          city.traverse((child) => {
            if (child instanceof THREE.Mesh) {
              child.castShadow = true;
              child.receiveShadow = true;
            }
          });
          this.scene.add(city);
          resolve(city);
        },
        undefined,
        (error) => reject(error)
      );
    });
  }

  /**
   * Projecta coordenades geogràfiques (WGS84 lat/lon) a metres locals (X, Y, Z)
   * centrats a l'origen de Calella (Plaça de l'Església).
   * +X = Est, -Z = Nord (convenció Three.js).
   */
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
    const local = this.latLonToLocal(hq.lat, hq.lon, hq.elevationM);
    // A 18 m de la façana: fora del volum provisional de 16 m de la seu, perquè
    // la càmera en 3a persona no quedi atrapada dins l'edifici en començar.
    return new THREE.Vector3(local.x, local.y + 1.7, local.z + 18);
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

      const mesh = new THREE.Mesh(markerGeo, markerMat);
      const pos = this.latLonToLocal(loc.lat, loc.lon, loc.elevationM + 14);
      mesh.position.set(pos.x, pos.y, pos.z);
      mesh.userData = { locationId: loc.id, locationName: loc.name };
      this.poiMarkersGroup.add(mesh);
    }
  }

  dispose(): void {
    this.dracoLoader.dispose();
  }
}
