import * as THREE from 'three';
import { hasLineOfSight } from './world/ArrivalZones';
import { DEFAULT_GOLDEN, clampGolden, type GoldenSetting } from './skills/GoldenHour';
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
  CompositionReading,
  PhotoQualityReading,
  PlayerProfile,
  SeasonType,
  SelfiePoseId,
  TimeOfDay,
  WeatherType,
} from './types';
import {
  SELFIE_LENS,
  SELFIE_TUNING,
  bodyCovers,
  nextSelfieSide,
  selfiePose,
  type BodyInFrame,
  type SelfieSide,
} from './selfie/SelfieMode';
import { DEFAULT_GEAR_CUSTOMIZATION } from './CustomizationManager';
import { MeshBVH } from 'three-mesh-bvh';
import { mainNatureSubject, sightingName } from './nature/NatureLogic';
import type { NatureView } from './nature/NatureSystem';
import { BASE_WALK_FOV } from './mobility/MobilityModes';

const LENS_FOV_DEG: Record<LensId, number> = {
  '12mm': 122.0,
  '18mm': 100.0,
  '22mm': 89.0,
  '24mm': 73.7,
  '45mm': 43.6,
  '50mm': 39.6,
  '55mm': 36.8,
  '85mm': 23.9,
  '200mm': 10.3,
};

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
/** A partir d'aquí l'objectiu ja és a l'infinit (∞). */
export const FOCUS_INFINITY_M = 100;

/** AF = l'objectiu enfoca sol el que hi ha al centre del visor; MF = anell manual. */
export type FocusMode = 'AF' | 'MF';

/** Alçada del sensor «full frame» (m): l'angle dels objectius (LENS_FOV_DEG) hi correspon. */
const SENSOR_HEIGHT_M = 0.024;
/** Alçada de sensor aproximada per format; s'utilitza per al FOV i el desenfocament. */
const SENSOR_HEIGHT_BY_CAMERA: Record<CameraTierId, number> = {
  mobil_basic: SENSOR_HEIGHT_M,
  compacta_bridge: SENSOR_HEIGHT_M,
  reflex_mirrorless: SENSOR_HEIGHT_M,
  reflex_4_3: 0.013,
  reflex_medium_format: 0.033,
};
/** Cercle de confusió admissible per a full frame (m). */
const CIRCLE_OF_CONFUSION_M = 0.00003;
/** Freqüència de l'autofocus (mesures per segon): el raig contra la ciutat no és gratuït. */
const AF_RATE_HZ = 8;
/** Objectes del món on pot enfocar l'autofocus (cel, pluja i marcadors no). */
const FOCUS_TARGET_NAMES = [
  'Calella_Base_City',
  'Calella_Hero_Assets',
  'Calella_Memory_Sites',
  'Calella_LowPoly_Placeholder',
  'Calella_People_Bodies',
  'Calella_Living_World_Events',
  'Calella_Street_Lamps_OSM',
  'Calella_Carrilet_Stops',
  'La_Fira_Passeig_Panels',
  'Festimatge_Llobet_Guri_Hall',
  'Rodalies_R1_Train',
  'Botiga_FotoFilm_LlobetGuri',
  'Porta_Botiga_FotoFilm',
];

/**
 * Profunditat de camp òptica (fórmula de la distància hiperfocal).
 * Torna els límits proper i llunyà de la zona nítida, en metres (∞ = Infinity).
 */
export function depthOfFieldLimits(focalMm: number, aperture: number, focusM: number): { near: number; far: number } {
  const f = focalMm / 1000;
  const s = Math.max(focusM, f * 1.01);
  const hyper = (f * f) / (aperture * CIRCLE_OF_CONFUSION_M) + f;
  const near = (s * (hyper - f)) / (hyper + s - 2 * f);
  const far = s >= hyper ? Infinity : (s * (hyper - f)) / (hyper - s);
  return { near, far };
}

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
  reflex_4_3: {
    mode: 'M',
    shutterMinSec: 1 / 2000,
    shutterMaxSec: 6,
    apertureManual: true,
    isoManual: true,
    isoMax: 3200,
    manualFocus: true,
    depthOfField: 0.75,
  },
  reflex_medium_format: {
    mode: 'M',
    shutterMinSec: 1 / 2000,
    shutterMaxSec: 6,
    apertureManual: true,
    isoManual: true,
    isoMax: 3200,
    manualFocus: true,
    depthOfField: 1.15,
  },
};

const ALL_LENSES: LensId[] = ['12mm', '18mm', '22mm', '24mm', '45mm', '50mm', '55mm', '85mm', '200mm'];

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

/** Passos de llum que treu un filtre (EV). */
export function filterStops(filter: GearCustomization['opticalFilter']): number {
  return filter === 'nd_densitat_neutra' ? -2 : filter === 'polaritzador_cpl' ? -0.35 : 0;
}

/** Focal (mm) que veuria el mateix en una full frame, segons el sensor de la càmera. */
export function equivalentFocalMm(tier: CameraTierId, lens: LensId): number {
  return Math.round((parseInt(lens, 10) * SENSOR_HEIGHT_M) / SENSOR_HEIGHT_BY_CAMERA[tier]);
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
  return { ok: false, reason: `Objectiu ${lens.replace('mm', ' mm')}: es compra amb punts a la botiga` };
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
  /** Ajust d'Hora Daurada i nivell de l'habilitat. */
  golden: GoldenSetting & { level: number };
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
  /** Mòbil girat: posa i costat del protagonista (null = foto normal). */
  selfie: { pose: SelfiePoseId; side: SelfieSide } | null;
  /** AF (enfoca sol al centre) o MF (anell manual). Mòbil i compacta sempre AF. */
  focusMode: FocusMode;
  /** Distància real fins al que hi ha al centre del visor (m); null = cel o massa lluny. */
  measuredFocusM: number | null;
  /** El que hi ha al centre del visor cau dins la zona nítida? */
  subjectInFocus: boolean;
}

/** Lectura d'enfocament en viu (no cal refer tot l'estat a cada mesura). */
export interface FocusReadout {
  focusMode: FocusMode;
  focusDistanceM: number;
  measuredFocusM: number | null;
  subjectInFocus: boolean;
}

export interface GroupCaptureContext {
  groupMemberCount: number;
  isGroupPhoto: boolean;
  groupCompanionAliases: string[];
}

/** Distància màxima (m) perquè un lloc compti com a motiu sense apuntar-lo exactament. */
const SUBJECT_MAX_DIST_M = 120;
/** Diferència de distància (m) per sota de la qual dos llocs visibles es trien per com de centrats són. */
const FACING_PLACES_M = 5;
/** Gruix màxim (m) d'un obstacle baix a la màscara de col·lisions: un cotxe de costat, una tanca, una balustrada. */
const LOW_OBSTACLE_M = 2.5;
/** Metres entre el marcador d'un lloc (terreny + 14 m) i el mig d'una façana corrent (uns 6 m). */
const MARKER_ABOVE_FACADE_M = 8;
/** Per sota d'aquesta alçada (m), un objecte es considera terra a la mesura de composició. */
const GROUND_CLUTTER_M = 0.35;
/** Raigs de composició per tanda: es reparteixen perquè disparar no aturi el joc. */
const COMPOSITION_RAYS_PER_SLICE = 5;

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
  private readonly compositionJobs = new WeakMap<PhotoMetadata, Promise<void>>();
  private viewfinderRect: ViewfinderRect = { ...FULL_VIEWFINDER_RECT };

  private exposure: ExposureSettings = {
    shutterSpeedSec: 1 / 250,
    aperture: 5.6,
    iso: 100,
    focusDistanceM: 12,
  };

  private selfie: { pose: SelfiePoseId; side: SelfieSide } | null = null;
  /** Equip que portaves abans de girar el mòbil: torna en acabar el selfie. */
  private gearBeforeSelfie: {
    camera: CameraTierId;
    lens: LensId;
    exposure: ExposureSettings;
    focusMode: FocusMode;
  } | null = null;
  private golden: GoldenSetting = { ...DEFAULT_GOLDEN };
  private goldenLevel = 0;
  private focusMode: FocusMode = 'AF';
  private measuredFocusM: number | null = null;
  private afAccum = 0;
  private focusMeshes: THREE.Mesh[] = [];
  private readonly tmpSphere = new THREE.Sphere();
  private readonly tmpVec = new THREE.Vector3();
  private focusTargetsAge = Infinity;
  private withShotLook: (shoot: () => string) => string = (shoot) => shoot();
  private focusProbe: (() => number | null) | null = null;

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

  /** Nivell d'Hora Daurada: el que ja no es permet, es treu. */
  setGoldenLevel(level: number): void {
    if (level === this.goldenLevel) return;
    this.goldenLevel = level;
    this.setGolden(this.golden);
  }

  setGolden(setting: GoldenSetting): void {
    this.golden = clampGolden(setting, this.goldenLevel);
    this.applyExposureToRenderer();
    this.emitState();
  }

  getGolden(): GoldenSetting {
    return this.golden;
  }

  getActiveLens(): LensId {
    return this.activeLens;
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
    this.endSelfie();
    this.isMounted = false;
    this.isScenePaused = false;
    this.player.setCameraMounted(false);
    this.engine.camera.fov = BASE_WALK_FOV;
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

  isSelfieActive(): boolean {
    return this.selfie !== null;
  }

  /** Gira el mòbil cap al protagonista o el torna a girar. Amb una altra càmera, treu el mòbil. */
  toggleSelfie(): boolean {
    if (!this.isMounted) return false;
    if (this.selfie) {
      this.endSelfie();
    } else {
      this.gearBeforeSelfie = {
        camera: this.activeCamera,
        lens: this.activeLens,
        exposure: { ...this.exposure },
        focusMode: this.focusMode,
      };
      this.activeCamera = 'mobil_basic';
      this.activeLens = SELFIE_LENS;
      this.clampExposureToCaps();
      this.selfie = { pose: 'somriure', side: 'esquerra' };
      this.applyGearChange();
    }
    this.emitState();
    return this.selfie !== null;
  }

  setSelfiePose(pose: SelfiePoseId): void {
    if (!this.selfie) return;
    this.selfie.pose = pose;
    this.syncSelfieView();
    this.emitState();
  }

  /** Passa el protagonista a l'altre costat del quadre, o al centre. */
  cycleSelfieSide(): void {
    if (!this.selfie) return;
    this.selfie.side = nextSelfieSide(this.selfie.side);
    this.syncSelfieView();
    this.emitState();
  }

  private endSelfie(): void {
    if (!this.selfie) return;
    this.selfie = null;
    this.player.setSelfie(null);
    const before = this.gearBeforeSelfie;
    this.gearBeforeSelfie = null;
    if (!before) return;
    this.activeCamera = before.camera;
    this.activeLens = before.lens;
    this.exposure = before.exposure;
    this.focusMode = before.focusMode;
    this.applyGearChange();
  }

  private applyGearChange(): void {
    this.player.setEquippedGear(this.activeCamera, this.activeLens, this.gearCustom);
    this.applyLensFov();
    this.applyExposureToRenderer();
  }

  /** Diu al jugador on ha de quedar la cara a la pantalla, segons el quadre del visor. */
  private syncSelfieView(): void {
    if (!this.selfie) return;
    const T = SELFIE_TUNING;
    const { propped, sideScale = 1 } = selfiePose(this.selfie.pose);
    const r = this.viewfinderRect;
    const frameX = T.sideX[this.selfie.side] * sideScale;
    const frameY = propped ? T.proppedHeadY : T.handHeadY;
    this.player.setSelfie({
      pose: this.selfie.pose,
      ndcX: (r.x + ((frameX + 1) / 2) * r.w) * 2 - 1,
      ndcY: 1 - (r.y + ((1 - frameY) / 2) * r.h) * 2,
      distanceM: propped ? T.proppedDistanceM : T.handDistanceM,
    });
  }

  /** Lloc que ocupa el protagonista dins del quadre, o null si no és un selfie. */
  private bodyInFrame(): BodyInFrame | null {
    const distanceM = this.player.getSelfieDistance();
    if (!this.selfie || distanceM === null) return null;
    const cam = this.engine.camera;
    cam.updateMatrixWorld();
    const head = this.toFrame(this.player.getFacePosition().project(cam));
    const halfV = Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2);
    return {
      headX: head.x,
      headY: head.y,
      distanceM,
      halfWidthPerM: halfV * cam.aspect * this.viewfinderRect.w,
      halfHeightPerM: halfV * this.viewfinderRect.h,
    };
  }

  /** Al selfie, un monument només compta si el cos en deixa veure prou façana. */
  private isHiddenByBody(poiPos: THREE.Vector3, body: BodyInFrame | null): boolean {
    if (!body) return false;
    const cam = this.engine.camera;
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(cam.quaternion);
    const free = SELFIE_TUNING.subjectSamplesM.filter((m) => {
      const p = poiPos.clone().addScaledVector(right, m);
      p.y -= MARKER_ABOVE_FACADE_M;
      const at = this.toFrame(p.project(cam));
      return Math.abs(at.x) <= 1 && !bodyCovers(body, at.x, at.y);
    });
    return free.length < SELFIE_TUNING.minFreeSamples;
  }

  toggleScenePause(): boolean {
    if (!this.isMounted) return false;
    this.isScenePaused = !this.isScenePaused;
    this.emitState();
    return this.isScenePaused;
  }

  selectCameraTier(tier: CameraTierId, profile: PlayerProfile): boolean {
    if (!profile.unlockedCameras.includes(tier)) return false;
    this.endSelfie(); // l'equip nou mana per sobre del que s'havia de recuperar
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
    this.endSelfie();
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
    if (this.selfie && lens !== SELFIE_LENS) {
      return { ok: false, reason: 'La càmera de davant del mòbil només té gran angular' };
    }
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
    if (partial.focusDistanceM !== undefined && caps.manualFocus) {
      // Com a les rèflex amb «full-time manual»: tocar l'anell passa a MF.
      this.exposure.focusDistanceM = partial.focusDistanceM;
      this.focusMode = 'MF';
    }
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
    // Sense enfocament manual, la càmera sempre fa AF (la distància la posa updateAutofocus).
    if (!caps.manualFocus) this.focusMode = 'AF';
    e.focusDistanceM = THREE.MathUtils.clamp(e.focusDistanceM, 0.5, FOCUS_INFINITY_M);
  }

  /** Canvia entre AF i MF (només càmeres amb enfocament manual). Torna el mode final. */
  toggleFocusMode(): FocusMode {
    if (!CAMERA_CAPS[this.activeCamera].manualFocus) return 'AF';
    this.focusMode = this.focusMode === 'AF' ? 'MF' : 'AF';
    if (this.focusMode === 'MF') {
      // L'anell es queda on era l'AF, arrodonit al pas més proper.
      const cur = this.exposure.focusDistanceM;
      this.exposure.focusDistanceM = FOCUS_STEPS_M.reduce((best, v) =>
        Math.abs(Math.log(v / cur)) < Math.abs(Math.log(best / cur)) ? v : best
      );
    } else {
      this.afAccum = 1; // mesura de seguida
    }
    this.applyDepthOfField();
    this.emitState();
    return this.focusMode;
  }

  /**
   * Autofocus i telèmetre: llança un raig des del centre del visor contra el món
   * (8 cops per segon) i, en AF, porta l'enfocament a aquella distància amb una
   * transició curta, com un motor d'enfocament. Torna la lectura per al HUD.
   */
  updateAutofocus(deltaSec: number): FocusReadout | null {
    if (!this.isMounted) return null;
    this.afAccum += deltaSec;
    if (this.afAccum >= 1 / AF_RATE_HZ) {
      this.afAccum = 0;
      this.measuredFocusM = this.measureCenterDistance();
    }
    if (this.focusMode === 'AF') {
      const target = THREE.MathUtils.clamp(this.measuredFocusM ?? FOCUS_INFINITY_M, 0.5, FOCUS_INFINITY_M);
      const cur = this.exposure.focusDistanceM;
      // Interpolació en escala logarítmica: de 2 m a 3 m costa el mateix que de 20 m a 30 m.
      const k = 1 - Math.exp(-deltaSec * 14);
      const next = Math.exp(Math.log(cur) + (Math.log(target) - Math.log(cur)) * k);
      if (Math.abs(Math.log(next / cur)) > 0.002) {
        this.exposure.focusDistanceM = next;
        this.applyDepthOfField();
      }
    }
    return this.getFocusReadout();
  }

  getFocusReadout(): FocusReadout {
    return {
      focusMode: this.focusMode,
      focusDistanceM: this.exposure.focusDistanceM,
      measuredFocusM: this.measuredFocusM,
      subjectInFocus: this.isSubjectInFocus(),
    };
  }

  private isSubjectInFocus(): boolean {
    const d = this.measuredFocusM ?? FOCUS_INFINITY_M * 10;
    const lensMm = Number.parseInt(this.activeLens, 10) || 50;
    // Mòbil i compacta: sensor petit, tot nítid un cop l'AF ha arribat.
    const aperture = CAMERA_CAPS[this.activeCamera].depthOfField > 0 ? this.exposure.aperture : 16;
    const { near, far } = depthOfFieldLimits(lensMm, aperture, this.exposure.focusDistanceM);
    return d >= near * 0.97 && d <= far * 1.03;
  }

  /**
   * Distància (m) fins al primer objecte visible al centre del visor, o null.
   *
   * Rendiment (mòbil): un raig contra tota la ciutat costa ~11 ms, perquè les capes de
   * terra de cada zona (asfalt, voreres, gespa…) són malles enormes que el raig travessa
   * sempre. Per això: (1) el terra es mesura marxant sobre el relleu del nivell
   * (getGroundHeight, gairebé gratuït); (2) la resta de malles es filtra per l'esfera
   * englobant i s'ordena per distància, i es para tan aviat com cap altra pot ser més a prop.
   */
  private measureCenterDistance(): number | null {
    const body = this.bodyInFrame();
    if (body && bodyCovers(body, 0, 0)) return body.distanceM;
    const world = this.measureDistanceAt(0, 0)?.distanceM ?? null;
    const thin = this.focusProbe?.() ?? null;
    return thin !== null && (world === null || thin < world + 0.5) ? thin : world;
  }

  /** Com `measureCenterDistance`, per a qualsevol punt de la pantalla (NDC). Diu si és terra. */
  private measureDistanceAt(
    ndcX: number,
    ndcY: number,
    camera: THREE.Camera = this.engine.camera
  ): { distanceM: number; isGround: boolean } | null {
    // La llista de malles es refà de tant en tant (zones i esdeveniments van i vénen).
    this.focusTargetsAge += 1;
    if (this.focusTargetsAge > AF_RATE_HZ * 3) {
      this.focusTargetsAge = 0;
      this.refreshFocusMeshes();
    }
    const far = 600;
    this.raycaster.setFromCamera(new THREE.Vector2(ndcX, ndcY), camera);
    const ray = this.raycaster.ray;
    const groundM = this.marchGround(ray, far) ?? Infinity;
    let best = groundM;

    const candidates: Array<{ mesh: THREE.Mesh; entry: number }> = [];
    for (const mesh of this.focusMeshes) {
      if (!isVisibleInWorld(mesh)) continue;
      const inst = mesh as THREE.InstancedMesh;
      let local: THREE.Sphere | null;
      if (inst.isInstancedMesh) {
        if (!inst.boundingSphere) inst.computeBoundingSphere();
        local = inst.boundingSphere;
      } else {
        if (!mesh.geometry.boundingSphere) mesh.geometry.computeBoundingSphere();
        local = mesh.geometry.boundingSphere;
      }
      if (!local) continue;
      const sphere = this.tmpSphere.copy(local).applyMatrix4(mesh.matrixWorld);
      const toCenter = this.tmpVec.subVectors(sphere.center, ray.origin);
      const along = toCenter.dot(ray.direction);
      const d2 = toCenter.lengthSq() - along * along;
      const r2 = sphere.radius * sphere.radius;
      if (d2 > r2) continue;
      const entry = Math.max(0, along - Math.sqrt(r2 - d2));
      if (entry > Math.min(best, far) || along + sphere.radius < 0.3) continue;
      candidates.push({ mesh, entry });
    }
    candidates.sort((x, y) => x.entry - y.entry);

    const prevNear = this.raycaster.near;
    const prevFar = this.raycaster.far;
    this.raycaster.near = 0.3;
    this.raycaster.far = Math.min(best, far);
    const hits: THREE.Intersection[] = [];
    for (const c of candidates) {
      if (c.entry >= best) break;
      const bvh = bvhFor(c.mesh);
      if (bvh) {
        const d = raycastBvh(bvh, c.mesh, ray);
        if (d !== null && d >= 0.3 && d < best) best = d;
      } else {
        hits.length = 0;
        c.mesh.raycast(this.raycaster, hits);
        for (const h of hits) if (h.distance < best && h.distance >= 0.3) best = h.distance;
      }
      this.raycaster.far = Math.min(best, far);
    }
    this.raycaster.near = prevNear;
    this.raycaster.far = prevFar;
    if (!Number.isFinite(best) || best > far) return null;
    return { distanceM: best, isGround: best === groundM || this.isNearGround(ray, best) };
  }

  /** Les voreres i els passos pintats són malles, però compten com a terra. */
  private isNearGround(ray: THREE.Ray, distanceM: number): boolean {
    const loader = this.loader;
    if (!loader?.getLevelData()?.terrain) return false;
    const y = ray.origin.y + ray.direction.y * distanceM;
    const groundY = loader.getGroundHeight(
      ray.origin.x + ray.direction.x * distanceM,
      ray.origin.z + ray.direction.z * distanceM
    );
    return y - groundY < GROUND_CLUTTER_M;
  }

  /** Malles on pot enfocar l'AF, sense les capes de terra (les cobreix el relleu). */
  private refreshFocusMeshes(): void {
    const hasTerrain = !!this.loader?.getLevelData()?.terrain;
    const meshes: THREE.Mesh[] = [];
    for (const name of FOCUS_TARGET_NAMES) {
      const root = this.engine.scene.getObjectByName(name);
      root?.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        if (hasTerrain && isGroundLayer(m)) return;
        meshes.push(m);
      });
    }
    this.focusMeshes = meshes;
  }

  /** Primer punt on el raig toca el relleu del nivell (m), o null. */
  private marchGround(ray: THREE.Ray, far: number): number | null {
    const loader = this.loader;
    if (!loader?.getLevelData()?.terrain) return null;
    const o = ray.origin;
    const d = ray.direction;
    const below = (t: number) => o.y + d.y * t <= loader.getGroundHeight(o.x + d.x * t, o.z + d.z * t);
    let prev = 0.3;
    if (below(prev)) return prev;
    while (prev < far) {
      const t = Math.min(far, prev + THREE.MathUtils.clamp(prev * 0.03, 0.2, 4));
      if (below(t)) {
        let lo = prev;
        let hi = t;
        for (let i = 0; i < 8; i++) {
          const mid = (lo + hi) / 2;
          if (below(mid)) hi = mid;
          else lo = mid;
        }
        return hi;
      }
      prev = t;
    }
    return null;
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

  /** Com s'ha de veure el món mentre es dibuixa la foto (la ciutat pot ser grisa al visor). */
  setShotLook(withLook: (shoot: () => string) => string): void {
    this.withShotLook = withLook;
  }

  capturePhoto(
    personCategory: PersonCategory = 'cap',
    hideOverlayFn?: () => void,
    restoreOverlayFn?: () => void,
    livingSubjects: LivingSubjectType[] = [],
    groupContext?: GroupCaptureContext,
    natureView: NatureView = { sightings: [], scenery: [] }
  ): PhotoMetadata | null {
    if (!this.isMounted) return null;

    hideOverlayFn?.();
    const dataUrl = this.withShotLook(() => this.engine.captureCanvasRegionDataUrl(this.viewfinderRect, 'image/png', 0.95));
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

    const quality = this.readPhotoQuality(targetLoc);
    const natural = mainNatureSubject(natureView.sightings, targetLoc ? { x: quality.subjectX, y: quality.subjectY } : null);
    if (natural) Object.assign(quality, { subjectX: natural.x, subjectY: natural.y });

    const photo: PhotoMetadata = {
      id: `photo_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      dataUrl,
      timestamp: Date.now(),
      locationId: targetLoc?.id ?? null,
      locationName: targetLoc?.name ?? (natural ? sightingName(natural) : 'Carrers de Calella'),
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
      ...(this.selfie && {
        selfie: { pose: this.selfie.pose, faceX: Number((this.bodyInFrame()?.headX ?? 0).toFixed(3)) },
      }),
      livingSubjects: [...livingSubjects],
      nature: natureView.sightings,
      scenery: natureView.scenery,
      ...(natural ? { natureSubject: natural.species } : {}),
      groupMemberCount: groupContext?.groupMemberCount ?? 0,
      isGroupPhoto: groupContext?.isGroupPhoto ?? false,
      groupCompanionAliases: groupContext?.groupCompanionAliases ?? [],
      opticalFilter: this.gearCustom.opticalFilter,
      cameraFinish: this.gearCustom.cameraFinish,
      quality,
      ticketValue: 0,
    };

    this.compositionJobs.set(
      photo,
      this.readComposition().then((c) => {
        photo.composition = c;
      })
    );
    this.onPhotoCaptured?.(photo);
    return photo;
  }

  /** Espera que la foto tingui mesurada la composició (uns fotogrames després de disparar). */
  async whenMeasured(photo: PhotoMetadata): Promise<void> {
    await this.compositionJobs.get(photo);
  }

  /** Exposició, enfocament i posició del motiu dins del quadre en el moment de disparar. */
  private readPhotoQuality(target: CalellaLocation | null): PhotoQualityReading {
    const pos = target ? this.getPlaceInFrame(target.id) : null;
    return {
      meterEv: Number(this.computeMeterEv().toFixed(2)),
      subjectX: pos ? Number(pos.x.toFixed(3)) : null,
      subjectY: pos ? Number(pos.y.toFixed(3)) : null,
      inFocus: this.isSubjectInFocus(),
    };
  }

  /** De la pantalla sencera (-1..1) al quadre del visor (-1..1). */
  private toFrame(ndc: THREE.Vector3): { x: number; y: number } {
    const r = this.viewfinderRect;
    return {
      x: ((ndc.x + 1) / 2 - (r.x + r.w / 2)) / (r.w / 2),
      y: (r.y + r.h / 2 - (1 - ndc.y) / 2) / (r.h / 2),
    };
  }

  /** Posició d'un lloc del catàleg dins del quadre (±1 = vora), o null si queda al darrere. */
  getPlaceInFrame(locationId: string): { x: number; y: number } | null {
    const poi = this.findPoiInView(locationId);
    if (!poi) return null;
    // El marcador flota a 14 m: es baixa a l'alçada de la façana.
    const facade = poi.position.clone();
    facade.y -= MARKER_ABOVE_FACADE_M;
    const ndc = facade.project(this.engine.camera);
    return ndc.z > 1 ? null : this.toFrame(ndc);
  }

  getPlaceName(locationId: string): string {
    return this.locations.find((l) => l.id === locationId)?.name ?? '';
  }

  /** Un punt del món al quadre del visor, o null si queda al darrere. */
  projectToFrame(point: THREE.Vector3): { x: number; y: number; distanceM: number; sizeOf: (metres: number) => number } | null {
    const cam = this.engine.camera;
    const depth = this.tmpVec.copy(point).applyMatrix4(cam.matrixWorldInverse).z * -1;
    if (depth < 0.2) return null;
    const { x, y } = this.toFrame(point.clone().project(cam));
    const frameHeightM = 2 * depth * Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2) * this.viewfinderRect.h;
    return { x, y, distanceM: cam.position.distanceTo(point), sizeOf: (metres) => metres / frameHeightM };
  }

  getEyePosition(): THREE.Vector3 {
    return this.engine.camera.position;
  }

  /** Cert si entre la càmera i el punt no hi ha res, tret dels últims `toleranceM` metres (el mateix arbre). */
  isPointVisible(point: THREE.Vector3, toleranceM: number): boolean {
    const cam = this.engine.camera;
    const ndc = point.clone().project(cam);
    if (ndc.z > 1) return false;
    this.focusTargetsAge -= 1; // aquestes lectures no han de fer refer la llista de malles més sovint
    const hit = this.measureDistanceAt(ndc.x, ndc.y);
    return !hit || hit.distanceM >= cam.position.distanceTo(point) - toleranceM;
  }

  /** Objectes prims que l'autofocus ha de poder agafar (ocells): distància al que hi ha al centre. */
  setFocusProbe(probe: () => number | null): void {
    this.focusProbe = probe;
  }

  /** Llocs del catàleg que es veuen des d'aquí a menys de `maxDistM`. */
  findVisiblePlaces(maxDistM: number): CalellaLocation[] {
    const p = this.player.position;
    return this.locations.filter((loc) => {
      const poi = this.findPoiInView(loc.id);
      return (
        !!poi &&
        Math.hypot(poi.position.x - p.x, poi.position.z - p.z) <= maxDistM &&
        this.isPoiVisible(poi.position, loc)
      );
    });
  }

  private findPoi(locationId: string): THREE.Object3D | undefined {
    return this.engine.scene
      .getObjectByName('Calella_POI_Markers')
      ?.children.find((c) => c.userData?.locationId === locationId);
  }

  /** En un lloc amb més d'un punt (`photoPoints`), el més proper dels que es veuen; si no se'n veu cap, el principal. */
  private findPoiInView(locationId: string): THREE.Object3D | undefined {
    const main = this.findPoi(locationId);
    const loc = this.locations.find((l) => l.id === locationId);
    if (!main || !loc?.photoPoints) return main;
    const eye = this.engine.camera.position;
    const seen = main.parent!.children.filter((c) => c.userData?.locationId === locationId && this.isPoiVisible(c.position, loc));
    return seen.sort((a, b) => a.position.distanceToSquared(eye) - b.position.distanceToSquared(eye))[0] ?? main;
  }

  /**
   * Inclinació, alçada, horitzó i distàncies del quadre en el moment de disparar. Els raigs es fan
   * després, amb una còpia de la càmera: moure's just després de la foto no canvia la mesura.
   */
  private async readComposition(): Promise<CompositionReading> {
    const cam = this.engine.camera.clone();
    const dir = cam.getWorldDirection(new THREE.Vector3());
    const flat = new THREE.Vector3(dir.x, 0, dir.z);
    let horizonY: number | null = null;
    if (flat.lengthSq() > 1e-6) {
      const ndc = flat.normalize().multiplyScalar(1000).add(cam.position).project(cam);
      const y = this.toFrame(ndc).y;
      if (ndc.z <= 1 && Math.abs(y) <= 1) horizonY = Number(y.toFixed(3));
    }
    const eyeHeightM = cam.position.y - this.player.getGroundY();
    const r = { ...this.viewfinderRect };
    const body = this.bodyInFrame();
    const cells: number[] = [];
    for (const fy of [0.8, 0.4, 0, -0.4, -0.8]) {
      for (const fx of [-0.8, -0.4, 0, 0.4, 0.8]) {
        const ndcX = (r.x + ((fx + 1) / 2) * r.w) * 2 - 1;
        const ndcY = 1 - (r.y + ((1 - fy) / 2) * r.h) * 2;
        if (body && bodyCovers(body, fx, fy)) {
          cells.push(Number(body.distanceM.toFixed(1)));
          continue;
        }
        if (cells.length % COMPOSITION_RAYS_PER_SLICE === 0) await new Promise((done) => setTimeout(done, 0));
        const hit = this.measureDistanceAt(ndcX, ndcY, cam);
        cells.push(hit ? Number((hit.isGround ? -hit.distanceM : hit.distanceM).toFixed(1)) : 0);
      }
    }
    return {
      pitchDeg: Number(THREE.MathUtils.radToDeg(Math.asin(THREE.MathUtils.clamp(dir.y, -1, 1))).toFixed(1)),
      eyeHeightM: Number(eyeHeightM.toFixed(2)),
      horizonY,
      cells,
    };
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
      selfie: this.selfie ? { ...this.selfie } : null,
      golden: { ...this.golden, level: this.goldenLevel },
      focusMode: this.focusMode,
      measuredFocusM: this.measuredFocusM,
      subjectInFocus: this.isSubjectInFocus(),
    };
  }

  /** Passos (EV) que sobren o falten respecte de la llum de l'escena. */
  private computeMeterEv(): number {
    const shutterFactor = Math.log2(this.exposure.shutterSpeedSec * 250);
    const apertureFactor = Math.log2((5.6 / this.exposure.aperture) ** 2);
    const isoFactor = Math.log2(this.exposure.iso / 100);
    // Mateixa relació que applyExposureToRenderer: 0,2·biaix de llum ≡ 0,25·passos.
    return shutterFactor + apertureFactor + isoFactor + this.filterStopShift() + this.golden.ev + this.lightBias() * 0.8;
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
    return filterStops(this.gearCustom.opticalFilter);
  }

  /**
   * Profunditat de camp real al visor (només la rèflex, sensor gran): el cercle de
   * confusió d'un punt a distància d és  f² / (N·(s − f)) · |d − s| / d  (òptica de lent prima).
   * Aquí es passa el primer factor relatiu a l'alçada del sensor i del quadre del visor:
   * 85 mm a f/2.8 desenfoca molt el fons; 24 mm a f/11 ho deixa tot nítid.
   */
  private applyDepthOfField(): void {
    const caps = CAMERA_CAPS[this.activeCamera];
    const on = this.isMounted && caps.depthOfField > 0;
    const f = (Number.parseInt(this.activeLens, 10) || 50) / 1000;
    const s = Math.max(this.exposure.focusDistanceM, f * 2);
    const cocAtInfinity = (f * f) / (this.exposure.aperture * (s - f));
    const sensorHeight = SENSOR_HEIGHT_BY_CAMERA[this.activeCamera] ?? SENSOR_HEIGHT_M;
    const cocFrameFraction = caps.depthOfField * (cocAtInfinity / sensorHeight) * this.frameShortSide();
    this.engine.postFx.setDepthOfField(on, s, cocFrameFraction);
  }

  /** Costat curt del quadre, en fraccions de l'alçada de la pantalla. */
  private frameShortSide(): number {
    const aspect = window.innerWidth / (window.innerHeight || 1);
    return Math.min(this.viewfinderRect.h, this.viewfinderRect.w * aspect);
  }

  private applyLensFov(): void {
    // L'angle de l'objectiu correspon al costat curt del quadre (l'alçada en horitzontal,
    // l'amplada amb la càmera girada en vertical); la pantalla sencera en mostra una mica
    // més al voltant (la zona emmascarada del visor).
    const sensorHeight = SENSOR_HEIGHT_BY_CAMERA[this.activeCamera] ?? SENSOR_HEIGHT_M;
    const baseLensAngle = Math.tan(THREE.MathUtils.degToRad(LENS_FOV_DEG[this.activeLens]) / 2);
    // Les distàncies focals són de referència full frame: el sensor 4/3 tanca l'angle
    // i el mig format l'obre, mantenint la diferència jugable entre càmeres.
    const lensFovRad = 2 * Math.atan(baseLensAngle * (SENSOR_HEIGHT_M / sensorHeight));
    const fullFovRad = 2 * Math.atan(Math.tan(lensFovRad / 2) / this.frameShortSide());
    this.engine.camera.fov = Math.min(THREE.MathUtils.radToDeg(fullFovRad), 120);
    this.engine.camera.updateProjectionMatrix();
    this.applyDepthOfField();
    this.syncSelfieView(); // el lloc de la cara depèn de l'angle i del quadre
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
      (shutterFactor + apertureFactor + isoFactor + this.filterStopShift() + this.golden.ev) * 0.25 + this.lightBias() * 0.2;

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
    const loc = this.locations.find((l) => l.id === hitId);
    if (!hit || !loc || !this.isPoiVisible(hit.position, loc)) return null;
    if (this.isHiddenByBody(hit.position, this.bodyInFrame())) return null;
    return loc;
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
      for (const poi of poiGroup?.children ?? []) {
        if (poi.userData?.locationId !== loc.id) continue;
        const dx = poi.position.x - p.x;
        const dz = poi.position.z - p.z;
        const distSq = dx * dx + dz * dz;
        if (distSq < SUBJECT_MAX_DIST_M * SUBJECT_MAX_DIST_M) candidates.push({ loc, poi, distSq });
      }
    }
    candidates.sort((a, b) => a.distSq - b.distSq);
    const body = this.bodyInFrame();
    // Dos llocs cara a cara en un carrer estret (Can Bartrina i Can Llort) són gairebé igual de lluny:
    // entre els que es veuen a pocs metres del primer, guanya el més centrat al quadre.
    let best: { loc: CalellaLocation; off: number } | null = null;
    let limit = Infinity;
    for (const c of candidates) {
      const dist = Math.sqrt(c.distSq);
      if (dist > limit) break;
      if (!this.isPoiVisible(c.poi.position, c.loc) || this.isHiddenByBody(c.poi.position, body)) continue;
      if (!best) limit = dist + FACING_PLACES_M;
      const cam = this.engine.camera;
      const off = Math.abs(new THREE.Vector3(c.poi.position.x, cam.position.y, c.poi.position.z).project(cam).x);
      if (!best || off < best.off) best = { loc: c.loc, off };
    }
    return best?.loc ?? null;
  }

  /**
   * Cert si el punt del lloc és dins del camp de visió horitzontal de la càmera i la línia
   * de visió (en planta, sobre la màscara de col·lisions) no topa amb cap altre edifici abans
   * d'arribar al del mateix lloc (vegeu també `ownFootprints`). La via del tren, els cotxes
   * aparcats, les tanques i les plantes d'`addOpenView` no tapen la vista; els murs alts, sí. Sense nivell carregat, només comprova el quadre.
   */
  private isPoiVisible(poiPos: THREE.Vector3, loc: CalellaLocation): boolean {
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
    let behindWall = false;
    const seen = hasLineOfSight(cam.position.x, cam.position.z, poiPos.x, poiPos.z, (x, z) => {
      if (loader.isTallWall(x, z, loc.id)) behindWall = true;
      return loader.isBlocked(x, z, undefined, loc.ownFootprints) && !loader.isOnRailway(x, z) && !loader.isOpenView(x, z);
    }, 0.5, LOW_OBSTACLE_M);
    return seen && !behindWall;
  }

  private emitState(): void {
    this.onStateChange?.(this.getState());
  }
}

/**
 * BVH (three-mesh-bvh) per a les malles grans de la ciutat: les capes fusionades per zona
 * (troncs, metall, LOD d'edificis…) fan milers de triangles i el raig les travessa senceres.
 * Es construeix sense presses quan el navegador està lliure; mentrestant, raig normal.
 * No es toca Mesh.prototype.raycast: la resta del joc continua igual.
 */
const BVH_MIN_TRIANGLES = 800;
const bvhCache = new WeakMap<THREE.BufferGeometry, MeshBVH | 'pending'>();
const bvhInverse = new THREE.Matrix4();
const bvhRay = new THREE.Ray();
const bvhPoint = new THREE.Vector3();

export function bvhFor(mesh: THREE.Mesh): MeshBVH | null {
  if ((mesh as THREE.InstancedMesh).isInstancedMesh || (mesh as THREE.SkinnedMesh).isSkinnedMesh) return null;
  const g = mesh.geometry;
  const cached = bvhCache.get(g);
  if (cached) return cached === 'pending' ? null : cached;
  const tris = (g.index ? g.index.count : g.attributes.position?.count ?? 0) / 3;
  if (tris < BVH_MIN_TRIANGLES) return null;
  bvhCache.set(g, 'pending');
  const build = () => {
    try {
      bvhCache.set(g, new MeshBVH(g));
    } catch {
      bvhCache.delete(g);
    }
  };
  const ric = (window as unknown as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => void }).requestIdleCallback;
  if (ric) ric(build, { timeout: 2000 });
  else window.setTimeout(build, 50);
  return null;
}

/** Primer impacte del raig (món) contra la malla amb BVH; distància en metres del món. */
export function raycastBvh(bvh: MeshBVH, mesh: THREE.Mesh, ray: THREE.Ray): number | null {
  bvhInverse.copy(mesh.matrixWorld).invert();
  bvhRay.copy(ray).applyMatrix4(bvhInverse);
  const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
  const hit = bvh.raycastFirst(bvhRay, mat?.side ?? THREE.FrontSide);
  if (!hit) return null;
  bvhPoint.copy(hit.point).applyMatrix4(mesh.matrixWorld);
  return bvhPoint.distanceTo(ray.origin);
}

/** Capes de terra de les zones (les substitueix el relleu del nivell, molt més barat). */
const GROUND_LAYER_RE = /Asfalt|Terra|Herba|Gespa|Vorada|Vorera|Cami|Pista|Sorra|Platja|Llamborda|Paviment|Sauló_Passeig|Ground|Beach/i;
function isGroundLayer(m: THREE.Mesh): boolean {
  const mat = Array.isArray(m.material) ? m.material[0] : m.material;
  return GROUND_LAYER_RE.test(mat?.name ?? '') || GROUND_LAYER_RE.test(m.name);
}

function isVisibleInWorld(obj: THREE.Object3D | null): boolean {
  for (let o = obj; o; o = o.parent) if (!o.visible) return false;
  return true;
}
