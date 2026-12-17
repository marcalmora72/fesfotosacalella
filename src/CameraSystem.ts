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
/** Distàncies d'enfocament manual (m). */
export const FOCUS_STEPS_M = [1, 1.5, 2, 3, 5, 8, 12, 20, 35, 60, 100];

/**
 * Què permet controlar cada cos de càmera (CLAUDE.md §5.1). El HUD del visor
 * mostra «AUTO» als controls que la càmera no deixa tocar.
 */
export interface CameraCaps {
  /** Mode d'exposició que imita el menú real: automàtic, prioritat d'obturació o manual. */
  mode: 'AUTO' | 'S' | 'M';
  shutterMinSec: number;
  shutterMaxSec: number;
  apertureManual: boolean;
  isoManual: boolean;
  isoMax: number;
  manualFocus: boolean;
  /** Intensitat de la profunditat de camp (0 = tot enfocat). */
  depthOfField: number;
}

export const CAMERA_CAPS: Record<CameraTierId, CameraCaps> = {
  mobil_basic: {
    mode: 'AUTO',
    shutterMinSec: 1 / 1000,
    shutterMaxSec: 1 / 15,
    apertureManual: false,
    isoManual: false,
    isoMax: 100,
    manualFocus: false,
    depthOfField: 0,
  },
  compacta_bridge: {
    mode: 'S',
    shutterMinSec: 1 / 2000,
    shutterMaxSec: 1,
    apertureManual: false,
    isoManual: true,
    isoMax: 1600,
    manualFocus: false,
    depthOfField: 0,
  },
  reflex_mirrorless: {
    mode: 'M',
    shutterMinSec: 1 / 2000,
    shutterMaxSec: 6,
    apertureManual: true,
    isoManual: true,
    isoMax: 3200,
    manualFocus: true,
    depthOfField: 1,
  },
};

const ALL_LENSES: LensId[] = ['24mm', '50mm', '85mm', '200mm'];

/**
 * Objectius que pot fer servir cada càmera. El mòbil i la compacta porten el zoom
 * integrat (no cal comprar res, però no arriben a tot); la rèflex fa servir els
 * objectius que tens (comprats a la botiga o prestats pel grup).
 */
const BUILT_IN_LENSES: Partial<Record<CameraTierId, LensId[]>> = {
  mobil_basic: ['24mm', '50mm'],
  compacta_bridge: ['24mm', '50mm', '85mm'],
};

export interface LensAvailability {
  ok: boolean;
  /** Per què no es pot fer servir i què cal fer (buit si ok). */
  reason: string;
}

export function lensAvailability(
  tier: CameraTierId,
  lens: LensId,
  ownedLenses: LensId[],
  borrowedLens: LensId | null
): LensAvailability {
  const builtIn = BUILT_IN_LENSES[tier];
  if (builtIn) {
    if (builtIn.includes(lens)) return { ok: true, reason: '' };
    return tier === 'mobil_basic'
      ? { ok: false, reason: 'El mòbil no fa més zoom: cal una compacta o una rèflex' }
      : { ok: false, reason: 'La compacta no arriba a 200 mm: cal la rèflex amb el teleobjectiu' };
  }
  if (ownedLenses.includes(lens) || lens === borrowedLens) return { ok: true, reason: '' };
  return { ok: false, reason: `Objectiu ${lens.replace('mm', ' mm')}: es compra amb tiquets a la botiga` };
}

/** Valors disponibles d'un dial per a una càmera concreta. */
export function dialSteps(tier: CameraTierId, dial: 'shutter' | 'aperture' | 'iso' | 'focus'): number[] {
  const caps = CAMERA_CAPS[tier];
  if (dial === 'shutter') {
    return SHUTTER_SPEEDS_SEC.filter((s) => s >= caps.shutterMinSec - 1e-9 && s <= caps.shutterMaxSec + 1e-9);
  }
  if (dial === 'aperture') return caps.apertureManual ? APERTURE_STOPS : [];
  if (dial === 'iso') return caps.isoManual ? ISO_VALUES.filter((v) => v <= caps.isoMax) : [];
  return caps.manualFocus ? FOCUS_STEPS_M : [];
}

/** Pas següent (o anterior) d'una llista ordenada a partir del valor actual. */
export function stepValue(steps: number[], current: number, dir: 1 | -1): number {
  if (steps.length === 0) return current;
  let idx = 0;
  let best = Infinity;
  steps.forEach((v, i) => {
    const d = Math.abs(Math.log(v) - Math.log(Math.max(current, 1e-6)));
    if (d < best) {
      best = d;
      idx = i;
    }
  });
  return steps[Math.max(0, Math.min(steps.length - 1, idx + dir))];
}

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
  /** Fotòmetre: diferència en passos respecte de l'exposició correcta (0 = correcta). */
  meterEv: number;
}

export interface GroupCaptureContext {
  groupMemberCount: number;
  isGroupPhoto: boolean;
  groupCompanionAliases: string[];
}

/** Distància màxima (m) perquè un lloc compti com a motiu sense apuntar-lo exactament. */
const SUBJECT_MAX_DIST_M = 120;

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
  // Per defecte, guia dels terços (desbloquejada d'inici).
  private activeGuide: CompositionGuide = 'thirds';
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
    this.applyExposureToRenderer();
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
    this.clampExposureToCaps();
    // Si l'objectiu actual no va amb aquesta càmera, passa al més proper que sí.
    if (!this.lensAvailability(this.activeLens, profile).ok) {
      const usable = ALL_LENSES.filter((l) => this.lensAvailability(l, profile).ok);
      this.activeLens = usable.includes('50mm') ? '50mm' : usable[0] ?? '24mm';
      if (this.isMounted) this.applyLensFov();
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

  /** Es pot fer servir aquest objectiu amb la càmera actual i el material que tens? */
  lensAvailability(lens: LensId, profile: PlayerProfile): LensAvailability {
    return lensAvailability(this.activeCamera, lens, profile.unlockedLenses, this.borrowedLens);
  }

  selectLens(lens: LensId, profile: PlayerProfile): boolean {
    if (!this.lensAvailability(lens, profile).ok) return false;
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
    const caps = CAMERA_CAPS[this.activeCamera];
    if (partial.shutterSpeedSec !== undefined) this.exposure.shutterSpeedSec = partial.shutterSpeedSec;
    if (partial.aperture !== undefined && caps.apertureManual) this.exposure.aperture = partial.aperture;
    if (partial.iso !== undefined && caps.isoManual) this.exposure.iso = partial.iso;
    if (partial.focusDistanceM !== undefined && caps.manualFocus) this.exposure.focusDistanceM = partial.focusDistanceM;
    this.clampExposureToCaps();
    this.applyExposureToRenderer();
    this.emitState();
  }

  /** Porta l'exposició dins el que permet el cos de càmera actiu. */
  private clampExposureToCaps(): void {
    const caps = CAMERA_CAPS[this.activeCamera];
    const e = this.exposure;
    e.shutterSpeedSec = THREE.MathUtils.clamp(e.shutterSpeedSec, caps.shutterMinSec, caps.shutterMaxSec);
    if (!caps.apertureManual) e.aperture = 5.6;
    e.iso = caps.isoManual ? THREE.MathUtils.clamp(e.iso, 100, caps.isoMax) : 100;
    if (!caps.manualFocus) e.focusDistanceM = 12;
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
      meterEv: this.computeMeterEv(),
    };
  }

  /** Passos (EV) que sobren o falten respecte de la llum de l'escena. */
  private computeMeterEv(): number {
    const shutterFactor = Math.log2(this.exposure.shutterSpeedSec * 250);
    const apertureFactor = Math.log2((5.6 / this.exposure.aperture) ** 2);
    const isoFactor = Math.log2(this.exposure.iso / 100);
    // Mateixa relació que applyExposureToRenderer: 0,2·biaix de llum ≡ 0,25·passos.
    return shutterFactor + apertureFactor + isoFactor + this.filterStopShift() + this.lightBias() * 0.8;
  }

  private lightBias(): number {
    return this.currentTimeOfDay === 'nit'
      ? -1.2
      : this.currentTimeOfDay === 'capvespre'
        ? -0.45
        : this.currentWeather === 'temporal_llevant'
          ? -0.4
          : this.currentWeather === 'nuvol' || this.currentWeather === 'plujos'
            ? -0.25
            : 0;
  }

  private filterStopShift(): number {
    return this.gearCustom.opticalFilter === 'nd_densitat_neutra'
      ? -2.0
      : this.gearCustom.opticalFilter === 'polaritzador_cpl'
        ? -0.35
        : 0;
  }

  /**
   * Profunditat de camp real al visor (només càmeres amb enfocament manual):
   * com més llarg l'objectiu i més oberta l'obertura, més desenfocat el que no és al pla de focus.
   */
  private applyDepthOfField(): void {
    const caps = CAMERA_CAPS[this.activeCamera];
    const on = this.isMounted && caps.depthOfField > 0;
    const lensMm = Number.parseInt(this.activeLens, 10) || 50;
    const strength = caps.depthOfField * (lensMm / 50) ** 2 * (2.8 / this.exposure.aperture);
    this.engine.postFx.setDepthOfField(on, this.exposure.focusDistanceM, strength);
  }

  private applyLensFov(): void {
    // L'angle de l'objectiu correspon a l'alçada del quadre; la pantalla sencera en
    // mostra una mica més al voltant (la zona emmascarada del visor).
    const lensFovRad = THREE.MathUtils.degToRad(LENS_FOV_DEG[this.activeLens]);
    const frameH = this.viewfinderRect.h;
    const fullFovRad = 2 * Math.atan(Math.tan(lensFovRad / 2) / frameH);
    this.engine.camera.fov = Math.min(THREE.MathUtils.radToDeg(fullFovRad), 120);
    this.engine.camera.updateProjectionMatrix();
    this.applyDepthOfField();
  }

  private applyExposureToRenderer(): void {
    this.applyDepthOfField();
    if (!this.isMounted) {
      this.engine.renderer.toneMappingExposure = 1.0;
      return;
    }

    const shutterFactor = Math.log2(this.exposure.shutterSpeedSec * 250);
    const apertureFactor = Math.log2((5.6 / this.exposure.aperture) ** 2);
    const isoFactor = Math.log2(this.exposure.iso / 100);
    const evShift =
      (shutterFactor + apertureFactor + isoFactor + this.filterStopShift()) * 0.25 + this.lightBias() * 0.2;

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
    const hit = hits[0]?.object;
    const hitId = hit?.userData?.locationId as string | undefined;
    if (!hit || !hitId || !this.isPoiVisible(hit.position)) return null;
    return this.locations.find((l) => l.id === hitId) ?? null;
  }

  /**
   * El lloc més proper (≤120 m) que de debò surt a la foto: dins del quadre horitzontal
   * i sense cap altre edifici al mig. Si no n'hi ha cap, la foto és dels «Carrers de Calella».
   */
  private findTargetedOrNearestLocation(): CalellaLocation | null {
    const aimed = this.findAimedLocation();
    if (aimed) return aimed;
    const poiGroup = this.engine.scene.getObjectByName('Calella_POI_Markers');

    const p = this.player.position;
    const candidates: { loc: CalellaLocation; poi: THREE.Object3D; distSq: number }[] = [];
    for (const loc of this.locations) {
      const poi = poiGroup?.children.find((c) => c.userData?.locationId === loc.id);
      if (!poi) continue;
      const dx = poi.position.x - p.x;
      const dz = poi.position.z - p.z;
      const distSq = dx * dx + dz * dz;
      if (distSq < SUBJECT_MAX_DIST_M * SUBJECT_MAX_DIST_M) candidates.push({ loc, poi, distSq });
    }
    candidates.sort((a, b) => a.distSq - b.distSq);
    for (const c of candidates) {
      if (this.isPoiVisible(c.poi.position)) return c.loc;
    }
    return null;
  }

  /**
   * Cert si el punt del lloc és dins del camp de visió horitzontal de la càmera i la línia
   * de visió (en planta, sobre la màscara de col·lisions) no topa amb cap altre edifici abans
   * d'arribar al del mateix lloc. Sense nivell carregat, només comprova el quadre.
   */
  private isPoiVisible(poiPos: THREE.Vector3): boolean {
    const cam = this.engine.camera;
    // Dins del quadre en horitzontal i davant de la càmera (l'alçada no compta: el marcador
    // flota uns metres sobre el terreny)
    const ndc = new THREE.Vector3(poiPos.x, cam.position.y, poiPos.z).project(cam);
    if (ndc.z > 1 || Math.abs(ndc.x) > 1.05) return false;
    const toPoi = new THREE.Vector3(poiPos.x - cam.position.x, 0, poiPos.z - cam.position.z);
    const forward = new THREE.Vector3();
    cam.getWorldDirection(forward);
    forward.y = 0;
    if (forward.lengthSq() > 1e-6 && toPoi.dot(forward) <= 0) return false;

    const loader = this.loader;
    if (!loader?.getLevelData()) return true;
    const dist = toPoi.length();
    if (dist < 1) return true;
    // Recorre la línia de visió: un cop entra en zona bloquejada, ha de continuar bloquejada
    // fins al punt del lloc (és el mateix edifici). Si torna a sortir a zona lliure, l'edifici
    // que hem tocat primer era un altre i tapa el motiu.
    const stepX = toPoi.x / dist;
    const stepZ = toPoi.z / dist;
    let enteredBlock = false;
    for (let d = 0.5; d < dist; d += 0.5) {
      const blocked = loader.isBlocked(cam.position.x + stepX * d, cam.position.z + stepZ * d);
      if (blocked) enteredBlock = true;
      else if (enteredBlock) return false;
    }
    return true;
  }

  private emitState(): void {
    this.onStateChange?.(this.getState());
  }
}
