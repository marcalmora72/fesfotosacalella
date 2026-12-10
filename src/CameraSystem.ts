import * as THREE from 'three';
import type { Engine } from './Engine';
import type { PlayerController } from './PlayerController';
import type { CalellaLoader } from './CalellaLoader';
import type {
  CalellaLocation,
  CameraTierId,
  CompositionGuide,
  ExposureSettings,
  GeoCoord,
  GearCustomization,
  LensId,
  LivingSubjectType,
  OpticalFilterType,
  PersonCategory,
  PhotoMetadata,
  PlayerProfile,
  SeasonType,
  TimeOfDay,
  WeatherType,
} from './types';
import { DEFAULT_GEAR_CUSTOMIZATION } from './CustomizationManager';

const LENS_FOV_DEG: Record<LensId, number> = {
  '24mm': 73.7,
  '50mm': 39.6,
  '85mm': 23.9,
  '200mm': 10.3,
};

const DEFAULT_WALK_FOV = 50;

export const SHUTTER_SPEEDS_SEC = [
  1 / 2000,
  1 / 1000,
  1 / 500,
  1 / 250,
  1 / 125,
  1 / 60,
  1 / 15,
  1,
  2,
  6,
];

export const APERTURE_STOPS = [2.8, 4.0, 5.6, 8.0, 11, 16];
export const ISO_VALUES = [100, 200, 400, 800, 1600, 3200];

/** Rectangle del quadre del visor, en fraccions de la pantalla (0–1). */
export interface ViewfinderRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const FULL_VIEWFINDER_RECT: ViewfinderRect = { x: 0, y: 0, w: 1, h: 1 };

export interface CameraStateSnapshot {
  isMounted: boolean;
  isScenePaused: boolean;
  activeCamera: CameraTierId;
  activeLens: LensId;
  borrowedLens: LensId | null;
  activeGuide: CompositionGuide;
  activeFilter: OpticalFilterType;
  reticleColor: string;
  exposure: ExposureSettings;
  targetedLocation: CalellaLocation | null;
  taggedLocationIds: string[];
}

export interface GroupCaptureContext {
  groupMemberCount: number;
  isGroupPhoto: boolean;
  groupCompanionAliases: string[];
}

export class CameraSystem {
  private readonly engine: Engine;
  private readonly player: PlayerController;
  private readonly loader?: CalellaLoader;
  private readonly raycaster = new THREE.Raycaster();

  private isMounted = false;
  private isScenePaused = false;
  private activeCamera: CameraTierId = 'mobil_basic';
  private activeLens: LensId = '50mm';
  private borrowedLens: LensId | null = null;
  private activeGuide: CompositionGuide = 'none';
  private gearCustom: GearCustomization = { ...DEFAULT_GEAR_CUSTOMIZATION };
  /** Zona de la pantalla que ocupa el quadre del visor: és el que es desa a la foto. */
  private viewfinderRect: ViewfinderRect = { ...FULL_VIEWFINDER_RECT };

  private exposure: ExposureSettings = {
    shutterSpeedSec: 1 / 250,
    aperture: 5.6,
    iso: 100,
    focusDistanceM: 12,
  };

  private locations: CalellaLocation[] = [];
  private taggedLocationIds = new Set<string>();
  private currentSeason: SeasonType = 'estiu';
  private currentTimeOfDay: TimeOfDay = 'dia';
  private currentWeather: WeatherType = 'assolellat';

  private onStateChange?: (state: CameraStateSnapshot) => void;
  private onPhotoCaptured?: (photo: PhotoMetadata) => void;

  constructor(
    engine: Engine,
    player: PlayerController,
    initialGear?: GearCustomization,
    loader?: CalellaLoader
  ) {
    this.engine = engine;
    this.player = player;
    this.loader = loader;
    if (initialGear) {
      this.gearCustom = { ...initialGear };
    }
    this.player.setEquippedGear(this.activeCamera, this.activeLens, this.gearCustom);
  }

  setLocations(locations: CalellaLocation[]): void {
    this.locations = locations;
  }

  setEnvironmentState(
    timeOfDay: TimeOfDay,
    weather: WeatherType,
    season: SeasonType = this.currentSeason
  ): void {
    this.currentTimeOfDay = timeOfDay;
    this.currentWeather = weather;
    this.currentSeason = season;
    this.applyExposureToRenderer();
  }

  setGearCustomization(gear: GearCustomization): void {
    this.gearCustom = { ...gear };
    this.player.setEquippedGear(this.activeCamera, this.activeLens, this.gearCustom);
    this.applyExposureToRenderer();
    this.emitState();
  }

  setOnStateChange(cb: (state: CameraStateSnapshot) => void): void {
    this.onStateChange = cb;
  }

  setOnPhotoCaptured(cb: (photo: PhotoMetadata) => void): void {
    this.onPhotoCaptured = cb;
  }

  isViewfinderActive(): boolean {
    return this.isMounted;
  }

  isPausedForPhoto(): boolean {
    return this.isScenePaused;
  }

  mountCamera(): void {
    if (this.isMounted) return;
    this.isMounted = true;
    this.player.setCameraMounted(true);
    this.applyLensFov();
    this.applyExposureToRenderer();
    this.emitState();
  }

  unmountCamera(): void {
    if (!this.isMounted) return;
    this.isMounted = false;
    this.isScenePaused = false;
    this.player.setCameraMounted(false);
    this.engine.camera.fov = DEFAULT_WALK_FOV;
    this.engine.camera.updateProjectionMatrix();
    this.engine.renderer.toneMappingExposure = 1.0;
    this.emitState();
  }

  toggleCamera(): boolean {
    if (this.isMounted) {
      this.unmountCamera();
    } else {
      this.mountCamera();
    }
    return this.isMounted;
  }

  toggleScenePause(): boolean {
    if (!this.isMounted) return false;
    this.isScenePaused = !this.isScenePaused;
    this.emitState();
    return this.isScenePaused;
  }

  selectCameraTier(tier: CameraTierId, profile: PlayerProfile): boolean {
    if (!profile.unlockedCameras.includes(tier)) return false;
    this.activeCamera = tier;
    if (tier === 'mobil_basic') {
      this.exposure.aperture = 5.6;
      this.exposure.iso = 100;
    }
    this.player.setEquippedGear(this.activeCamera, this.activeLens, this.gearCustom);
    this.applyExposureToRenderer();
    this.emitState();
    return true;
  }

  setBorrowedLens(lens: LensId | null, profile: PlayerProfile): void {
    this.borrowedLens = lens;
    if (lens) {
      this.activeLens = lens;
    } else if (!profile.unlockedLenses.includes(this.activeLens)) {
      this.activeLens = profile.unlockedLenses[0] ?? '50mm';
    }
    this.player.setEquippedGear(this.activeCamera, this.activeLens, this.gearCustom);
    if (this.isMounted) {
      this.applyLensFov();
    }
    this.emitState();
  }

  selectLens(lens: LensId, profile: PlayerProfile): boolean {
    if (!profile.unlockedLenses.includes(lens) && lens !== this.borrowedLens) return false;
    this.activeLens = lens;
    this.player.setEquippedGear(this.activeCamera, this.activeLens, this.gearCustom);
    if (this.isMounted) {
      this.applyLensFov();
    }
    this.emitState();
    return true;
  }

  /**
   * Defineix el quadre del visor (més petit que la pantalla). L'angle de l'objectiu
   * s'aplica a l'alçada del quadre, de manera que el que hi ha dins el marc és
   * exactament el que veu l'objectiu, i la captura es retalla a aquest quadre.
   */
  setViewfinderRect(rect: ViewfinderRect): void {
    const clamp01 = (v: number) => THREE.MathUtils.clamp(v, 0, 1);
    const w = THREE.MathUtils.clamp(rect.w, 0.05, 1);
    const h = THREE.MathUtils.clamp(rect.h, 0.05, 1);
    this.viewfinderRect = { x: clamp01(rect.x), y: clamp01(rect.y), w, h };
    if (this.isMounted) this.applyLensFov();
  }

  getViewfinderRect(): ViewfinderRect {
    return { ...this.viewfinderRect };
  }

  selectGuide(guide: CompositionGuide, profile: PlayerProfile): boolean {
    if (guide !== 'none' && !profile.unlockedGuides.includes(guide)) return false;
    this.activeGuide = guide;
    this.emitState();
    return true;
  }

  updateExposure(partial: Partial<ExposureSettings>): void {
    if (this.activeCamera === 'mobil_basic') {
      if (partial.shutterSpeedSec !== undefined) {
        this.exposure.shutterSpeedSec = THREE.MathUtils.clamp(partial.shutterSpeedSec, 1 / 1000, 1 / 15);
      }
    } else if (this.activeCamera === 'compacta_bridge') {
      if (partial.shutterSpeedSec !== undefined) {
        this.exposure.shutterSpeedSec = THREE.MathUtils.clamp(partial.shutterSpeedSec, 1 / 2000, 1);
      }
      if (partial.iso !== undefined) {
        this.exposure.iso = THREE.MathUtils.clamp(partial.iso, 100, 1600);
      }
    } else {
      this.exposure = { ...this.exposure, ...partial };
    }
    this.applyExposureToRenderer();
    this.emitState();
  }

  scanWithTelephoto(): CalellaLocation | null {
    if (!this.isMounted) return null;
    if (this.activeLens !== '85mm' && this.activeLens !== '200mm') return null;

    const poiGroup = this.engine.scene.getObjectByName('Calella_POI_Markers');
    if (!poiGroup) return null;

    this.raycaster.setFromCamera(new THREE.Vector2(0, 0), this.engine.camera);
    const hits = this.raycaster.intersectObjects(poiGroup.children, false);
    const firstHit = hits[0];
    if (!firstHit) return null;

    const locId = firstHit.object.userData?.locationId as string | undefined;
    if (!locId) return null;

    this.taggedLocationIds.add(locId);
    const loc = this.locations.find((l) => l.id === locId) ?? null;
    this.emitState();
    return loc;
  }

  capturePhoto(
    personCategory: PersonCategory = 'cap',
    hideOverlayFn?: () => void,
    restoreOverlayFn?: () => void,
    livingSubjects: LivingSubjectType[] = [],
    groupContext?: GroupCaptureContext
  ): PhotoMetadata | null {
    if (!this.isMounted) return null;

    hideOverlayFn?.();
    const dataUrl = this.engine.captureCanvasRegionDataUrl(this.viewfinderRect, 'image/png', 0.95);
    restoreOverlayFn?.();

    const targetLoc = this.findTargetedOrNearestLocation();
    const euler = new THREE.Euler().setFromQuaternion(this.engine.camera.quaternion, 'YXZ');

    const geoCoord = this.loader
      ? this.loader.localToLatLon(this.player.position.x, this.player.position.z)
      : targetLoc
        ? { lat: targetLoc.lat, lon: targetLoc.lon }
        : { lat: 41.61375, lon: 2.65833 };

    const osmUrl = this.loader
      ? this.loader.buildOpenStreetMapUrl(geoCoord.lat, geoCoord.lon)
      : `https://www.openstreetmap.org/?mlat=${geoCoord.lat}&mlon=${geoCoord.lon}#map=18/${geoCoord.lat}/${geoCoord.lon}`;

    // El motiu: el monument apuntat (coordenades del catàleg) o, si no n'hi ha cap
    // al centre del visor, el punt del món 3D on mira la càmera.
    const subjectGeoCoord = this.findSubjectGeoCoord(targetLoc);
    const subjectOsmUrl = subjectGeoCoord
      ? this.loader
        ? this.loader.buildOpenStreetMapUrl(subjectGeoCoord.lat, subjectGeoCoord.lon)
        : `https://www.openstreetmap.org/?mlat=${subjectGeoCoord.lat}&mlon=${subjectGeoCoord.lon}#map=18/${subjectGeoCoord.lat}/${subjectGeoCoord.lon}`
      : undefined;

    const photo: PhotoMetadata = {
      id: `photo_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      dataUrl,
      timestamp: Date.now(),
      locationId: targetLoc?.id ?? null,
      locationName: targetLoc?.name ?? 'Carrers de Calella',
      geoCoord,
      osmUrl,
      subjectGeoCoord: subjectGeoCoord ?? undefined,
      subjectOsmUrl,
      cameraPosition: {
        x: Number(this.player.position.x.toFixed(2)),
        y: Number(this.player.position.y.toFixed(2)),
        z: Number(this.player.position.z.toFixed(2)),
      },
      cameraRotationY: Number(euler.y.toFixed(3)),
      cameraTier: this.activeCamera,
      lens: this.activeLens,
      exposure: { ...this.exposure },
      season: this.currentSeason,
      timeOfDay: this.currentTimeOfDay,
      weather: this.currentWeather,
      isEdited: false,
      personCategory,
      livingSubjects: [...livingSubjects],
      groupMemberCount: groupContext?.groupMemberCount ?? 0,
      isGroupPhoto: groupContext?.isGroupPhoto ?? false,
      groupCompanionAliases: groupContext?.groupCompanionAliases ?? [],
      opticalFilter: this.gearCustom.opticalFilter,
      cameraFinish: this.gearCustom.cameraFinish,
      ticketValue: 0,
    };

    this.onPhotoCaptured?.(photo);
    return photo;
  }

  getState(): CameraStateSnapshot {
    return {
      isMounted: this.isMounted,
      isScenePaused: this.isScenePaused,
      activeCamera: this.activeCamera,
      activeLens: this.activeLens,
      borrowedLens: this.borrowedLens,
      activeGuide: this.activeGuide,
      activeFilter: this.gearCustom.opticalFilter,
      reticleColor: this.gearCustom.reticleColor,
      exposure: { ...this.exposure },
      targetedLocation: this.findTargetedOrNearestLocation(),
      taggedLocationIds: Array.from(this.taggedLocationIds),
    };
  }

  private applyLensFov(): void {
    // L'angle de l'objectiu correspon a l'alçada del quadre; la pantalla sencera en
    // mostra una mica més al voltant (la zona emmascarada del visor).
    const lensFovRad = THREE.MathUtils.degToRad(LENS_FOV_DEG[this.activeLens]);
    const frameH = this.viewfinderRect.h;
    const fullFovRad = 2 * Math.atan(Math.tan(lensFovRad / 2) / frameH);
    this.engine.camera.fov = Math.min(THREE.MathUtils.radToDeg(fullFovRad), 120);
    this.engine.camera.updateProjectionMatrix();
  }

  private applyExposureToRenderer(): void {
    if (!this.isMounted) {
      this.engine.renderer.toneMappingExposure = 1.0;
      return;
    }

    const shutterFactor = Math.log2(this.exposure.shutterSpeedSec * 250);
    const apertureFactor = Math.log2((5.6 / this.exposure.aperture) ** 2);
    const isoFactor = Math.log2(this.exposure.iso / 100);

    const lightBias =
      this.currentTimeOfDay === 'nit'
        ? -1.2
        : this.currentTimeOfDay === 'capvespre'
          ? -0.45
          : this.currentWeather === 'temporal_llevant'
            ? -0.4
            : this.currentWeather === 'nuvol' || this.currentWeather === 'plujos'
              ? -0.25
              : 0;

    const filterStopShift =
      this.gearCustom.opticalFilter === 'nd_densitat_neutra'
        ? -2.0
        : this.gearCustom.opticalFilter === 'polaritzador_cpl'
          ? -0.35
          : 0;

    const evShift =
      (shutterFactor + apertureFactor + isoFactor + filterStopShift) * 0.25 + lightBias * 0.2;

    this.engine.renderer.toneMappingExposure = THREE.MathUtils.clamp(
      Math.pow(2, evShift),
      0.35,
      2.6
    );
  }

  /**
   * Coordenades WGS84 del motiu de la foto. Si el visor apunta a un punt d'interès
   * (o n'hi ha un a prop), fa servir les coordenades reals de locations.json.
   * Si no, llança un raig des del centre del visor contra la ciutat 3D (fins a 800 m).
   */
  private findSubjectGeoCoord(targetLoc: CalellaLocation | null): GeoCoord | null {
    const aimed = this.findAimedLocation();
    if (aimed) return { lat: aimed.lat, lon: aimed.lon };
    const city = this.loader ? this.engine.scene.getObjectByName('Calella_Base_City') : undefined;
    if (this.loader && city) {
      this.raycaster.setFromCamera(new THREE.Vector2(0, 0), this.engine.camera);
      const prevFar = this.raycaster.far;
      this.raycaster.far = 800;
      const hit = this.raycaster.intersectObject(city, true)[0];
      this.raycaster.far = prevFar;
      if (hit) return this.loader.localToLatLon(hit.point.x, hit.point.z);
    }
    // Cel obert o mar: com a últim recurs, el monument proper que dona nom a la foto.
    return targetLoc ? { lat: targetLoc.lat, lon: targetLoc.lon } : null;
  }

  /** Punt d'interès que hi ha just al centre del visor (marcador del catàleg), si n'hi ha. */
  private findAimedLocation(): CalellaLocation | null {
    const poiGroup = this.engine.scene.getObjectByName('Calella_POI_Markers');
    if (!poiGroup) return null;
    this.raycaster.setFromCamera(new THREE.Vector2(0, 0), this.engine.camera);
    const hits = this.raycaster.intersectObjects(poiGroup.children, false);
    const hitId = hits[0]?.object.userData?.locationId as string | undefined;
    return hitId ? this.locations.find((l) => l.id === hitId) ?? null : null;
  }

  private findTargetedOrNearestLocation(): CalellaLocation | null {
    const aimed = this.findAimedLocation();
    if (aimed) return aimed;
    const poiGroup = this.engine.scene.getObjectByName('Calella_POI_Markers');

    let closest: CalellaLocation | null = null;
    let bestDistSq = 120 * 120;
    const p = this.player.position;

    for (const loc of this.locations) {
      const poi = poiGroup?.children.find((c) => c.userData?.locationId === loc.id);
      if (!poi) continue;
      const dx = poi.position.x - p.x;
      const dz = poi.position.z - p.z;
      const distSq = dx * dx + dz * dz;
      if (distSq < bestDistSq) {
        bestDistSq = distSq;
        closest = loc;
      }
    }
    return closest;
  }

  private emitState(): void {
    this.onStateChange?.(this.getState());
  }
}
