import * as THREE from 'three';
import type { WorldQuery } from './CalellaLoader';
import type {
  CameraTierId,
  CameraViewMode,
  CharacterCustomization,
  GearCustomization,
  LensId,
  PlayableBounds,
  PlayerProfile,
  SelfiePoseId,
  VehicleSetup,
} from './types';
import {
  DEFAULT_CHARACTER_CUSTOMIZATION,
  DEFAULT_GEAR_CUSTOMIZATION,
} from './CustomizationManager';
import { SELFIE_TUNING, selfiePose } from './selfie/SelfieMode';
import { PhotographerAvatar, type AvatarMotion } from './PhotographerModel';
import type { RevealAnchor } from './rewards/RevealGlow';
import {
  BASE_WALK_FOV,
  MOBILITY_MODES,
  VEHICLE_IMPULSE,
  nextMobilityMode,
  type MobilityConfig,
  type MobilityMode,
} from './mobility/MobilityModes';
import { CYCLIST_ACCEL, CYCLIST_GRIP, CYCLIST_SPEED, SKILL_MAX_LEVEL } from './skills/SkillLogic';
import { DEFAULT_VEHICLES, tuneVehicle } from './mobility/VehicleCatalog';
import { buildVehicle, BIKE_GEOMETRY, type VehicleKind, type VehicleRig } from './mobility/VehicleModels';

/** Motiu d'un canvi de mode de desplaçament (per als avisos del HUD). */
export type MobilityChangeReason = 'player' | 'photo_dismount' | 'remount' | 'parked';
export type MobilityListener = (mode: MobilityMode, reason: MobilityChangeReason) => void;

/** Com es mou el jugador ara mateix (sons, pastilla de mode i, més endavant, reptes). */
export interface MotionState {
  mode: MobilityMode;
  /** Velocitat real sobre el terra (m/s). */
  speed: number;
  /** Velocitat respecte a la de creuer del mode (1 = creuer). */
  speedRatio: number;
  running: boolean;
  crouching: boolean;
  grounded: boolean;
  /** Prem W damunt d'un vehicle. */
  throttle: boolean;
  /** Acceleració del vehicle (m/s²), suavitzada. */
  accel: number;
  /** Passes fetes (creix 1 a cada peu que toca a terra); segueix l'animació. */
  steps: number;
  /** Xocs amb el vehicle des de l'inici. */
  collisions: number;
  /** Empentes amb el peu (patinet i monopatí) des de l'inici. */
  kicks: number;
  /** Impulsos amb Shift damunt d'un vehicle des de l'inici. */
  impulses: number;
}

/** Distància màxima (m) per tornar a pujar automàticament al vehicle aparcat. */
const REMOUNT_DISTANCE = 6;
/** Pas màxim (m) per comprovar col·lisions a velocitat de bici (la graella és de 2 m). */
const COLLISION_STEP = 0.45;

/** Selfie: posa i lloc de la cara a la pantalla (-1..1), a una distància de la càmera. */
export interface SelfieView {
  pose: SelfiePoseId;
  ndcX: number;
  ndcY: number;
  distanceM: number;
}

export interface MovementInput {
  forward: number; // -1..1
  strafe: number; // -1..1
  run: boolean;
  crouch: boolean;
  jump: boolean;
}

const STAND_EYE_HEIGHT = MOBILITY_MODES.a_peu.eyeHeight;
const CROUCH_EYE_HEIGHT = 0.92;
const WALK_SPEED = MOBILITY_MODES.a_peu.speed; // m/s
const CROUCH_SPEED = 2.4; // m/s
/**
 * A peu no hi ha inèrcia: en deixar la tecla, el pas s'atura al mateix fotograma. En canvi,
 * la sortida és progressiva (dècimes de segon), perquè un toc curt sigui un pas curt i es
 * pugui ajustar la posició davant d'una façana.
 */
const STEP_START_SPEED = 1.6; // m/s
const WALK_ACCEL = 16; // m/s² (de quiet a pas ferm en 0,18 s)
const RUN_ACCEL = 20; // m/s²
/** Inclinació endavant del cos en córrer a tota velocitat (rad, uns 7°). */
const RUN_LEAN = 0.12;
/** Càmera corrent: s'allunya una mica i obre el camp de visió. */
const RUN_CAMERA_DISTANCE = 3.8;
const RUN_FOV_BOOST = 4;
const JUMP_VELOCITY = 5.4; // m/s
const GRAVITY = 15.0; // m/s²
const THIRD_PERSON_HEIGHT_OFFSET = 0.55;
/** Càmera en 3a persona: distància mínima al cap, marge a les parets i al terra (m). */
/** Espai (m) entre els ulls i el sostre en saltar dins d'un pas soterrat. */
const HEAD_ROOM_M = 0.25;
const CAMERA_UNDER_DROPS = [0, 0.3, 0.6, 0.9, 1.2];
const CAMERA_MIN_DISTANCE = 0;
const CAMERA_WALL_MARGIN = 0.35;
const CAMERA_GROUND_MARGIN = 0.3;
const CAMERA_PROBE_STEP = 0.2;
/** Bici i patinet a poc a poc (m/s): fre més fort, peu a terra i manillar més àgil. */
const LOW_SPEED_MS = 3.5;
const LOW_SPEED_BRAKE_BOOST = 1.6;
const LOW_SPEED_COAST_DECEL = 1.8;
/** Gravetat real (m/s²) per al pendent dels vehicles (la del salt és més forta per jugabilitat). */
const EARTH_G = 9.81;
/** Resistència de l'aire dels vehicles (m/s² per (m/s)²). */
const AIR_DRAG = 0.0026;
/** De baixada es pedala més lleuger: la velocitat de creuer creix un 15 % per cada 5 % de pendent. */
const DESCENT_BOOST = 3;
/** Velocitat màxima de baixada respecte a la d'esprint (límit de seguretat). */
const MAX_DOWNHILL_OVERSPEED = 1.45;
/** Pendent de baixada a partir del qual el vehicle ja no afluixa sol en deixar anar W. */
const EASE_OFF_SLOPE = 0.03;
/** Durada (s) de pujar al vehicle: petit salt, i el vehicle apareix a sota. */
const MOUNT_SEC = 0.45;
const MOUNT_HOP_M = 0.16;
/** Distància (m) davant i darrere del vehicle on es mesura el pendent. */
const SLOPE_PROBE = 1.5;
/** Pendent màxim considerat (35 %): evita salts a les vores d'edificis o del terreny. */
const MAX_RIDE_SLOPE = 0.35;
/** Gir màxim de la càmera respecte al vehicle quan es mira al voltant amb el ratolí (rad). */
const MAX_RIDE_LOOK = 2.6;
/**
 * Els carrers i voreres del nivell són malles 0,10–0,14 m per sobre del terreny (MDT).
 * El vehicle (i el ciclista) es dibuixen damunt d'aquesta capa perquè les rodes
 * petites del patinet no quedin enterrades dins l'asfalt.
 */
const SURFACE_LIFT = 0.12;
/** Intensitat (cd) del feix del far a plena nit. */
const HEADLIGHT_INTENSITY = 26;

/** Quantes pantalles per segon es mou l'enquadrament amb Shift i les fletxes. */
const AIM_FRAMES_PER_SEC = 0.6;

export class PlayerController {
  public readonly position = new THREE.Vector3();
  public readonly avatarGroup = new THREE.Group();
  private readonly avatar = new PhotographerAvatar(this.avatarGroup);
  private horizontalSpeed = 0;
  /** Velocitat del pas a peu (m/s), sense comptar les parets. */
  private footSpeed = 0;
  private runLean = 0;
  /** Graus que s'obre el camp de visió amb la velocitat (0 quiet, caminant i al visor). */
  private fovBoost = 0;
  /** Qui té activat «reduir el moviment» al sistema no veu canvis de camp de visió. */
  private readonly reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)') ?? null;
  /** Rumb (rad, 0 = nord, sentit horari) cap on es mou el protagonista; quiet, cap on mira. */
  private headingBearing = 0;
  /** Temps (s) que el personatge manté la càmera alçada després de sortir del Modo Foto. */
  private photoHoldSec = 0;

  private readonly velocity = new THREE.Vector3();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly scene: THREE.Scene;
  private bounds: PlayableBounds;

  private viewMode: CameraViewMode = 'third_person';
  private isCameraMounted = false;
  private selfie: SelfieView | null = null;
  /** Valors suavitzats del selfie: canviar de costat o de posa no fa cap salt. */
  private readonly selfieNow = { ndcX: 0, ndcY: 0, distanceM: 1 };
  private viewModeBeforeMount: CameraViewMode = 'third_person';
  private isAimBlocked: (() => boolean) | null = null;

  private yaw = 0;
  private pitch = 0;
  private groundY = 0;
  private groundSampler: ((x: number, z: number, y?: number) => number) | null = null;
  private worldQuery: WorldQuery | null = null;
  /** Torna a dins un punt que surt de l'espai jugable, o null si ja hi és. */
  private moveLimit: ((x: number, z: number) => { x: number; z: number } | null) | null = null;
  /** Distància real de la càmera en 3a persona després d'apartar-la de parets i terra. */
  private cameraBoomDistance = -1;
  private cameraDrop = 0;
  /** Temps (s) que el jugador porta dins d'una zona bloquejada (edifici, mar, via). */
  private stuckInsideSec = 0;
  /** Durada de l'últim fotograma (s), per suavitzar la càmera igual a qualsevol fps. */
  private lastDeltaSec = 1 / 60;
  private isGrounded = true;
  private isCrouching = false;
  private currentEyeHeight = STAND_EYE_HEIGHT;

  private characterCustom: CharacterCustomization = { ...DEFAULT_CHARACTER_CUSTOMIZATION };
  private gearCustom: GearCustomization = { ...DEFAULT_GEAR_CUSTOMIZATION };
  private equippedCameraTier: CameraTierId = 'mobil_basic';
  private equippedLens: LensId = '50mm';

  private readonly keys = new Set<string>();
  private virtualJoystick = { x: 0, y: 0 };
  private isTouchRun = false;
  private isTouchCrouch = false;
  private queuedJump = false;
  private onViewModeChange?: (mode: CameraViewMode) => void;

  // --- Desplaçament: a peu, corrent, patinet i bici ---
  private mobility: MobilityMode = 'a_peu';
  /** Velocitat del vehicle al llarg del rumb (m/s, negativa = enrere). */
  private vehicleSpeed = 0;
  private vehicleSteer = 0;
  private vehicleLean = 0;
  /** Pendent suavitzat al llarg del rumb (positiu = pujada). */
  private rideSlope = 0;
  /**
   * Gir de la càmera respecte al vehicle (rad). Muntat, el ratolí i el dit miren al
   * voltant però no giren la bici: només el manillar (A/D) canvia el rumb.
   */
  private rideLookYaw = 0;
  private crankAngle = 0;
  private kickPhase = 0;
  private kicking = false;
  /** Avanç (0..1) de la transició de pujar al vehicle. */
  private mountProgress = 1;
  /** Cert mentre el jugador accelera (W) damunt del vehicle. */
  private throttleOn = false;
  private vehicleAccel = 0;
  private vehicleCollisions = 0;
  private kicks = 0;
  private impulses = 0;
  /** Segons des de l'últim impuls amb Shift. */
  private impulseAge = Infinity;
  private touchingWall = false;
  /** Nivell de Ciclista Urbà (0-5). */
  private ridingLevel = 0;
  /** Model, rodes i color de cada vehicle, i la conducció que en resulta. */
  private vehicles: PlayerProfile['vehicles'] = structuredClone(DEFAULT_VEHICLES);
  private readonly tunedModes = new Map<MobilityMode, MobilityConfig>();
  private thirdPersonDistance = MOBILITY_MODES.a_peu.thirdPersonDistance;
  private readonly vehicleHolder = new THREE.Group();
  /**
   * Far del vehicle: el feix és sempre a l'escena (intensitat 0 de dia o a peu) perquè
   * encendre'l no recompili els shaders; la carcassa amb la lent va dins el vehicle.
   */
  private readonly headlight = new THREE.SpotLight(0xfff1c9, 0, 34, Math.PI / 8, 0.5, 1.3);
  private readonly headlightLamp = new THREE.Group();
  private readonly headlightLensMat = new THREE.MeshStandardMaterial({
    color: '#fff7e0',
    emissive: '#ffe7a8',
    emissiveIntensity: 0,
    roughness: 0.3,
    flatShading: true,
  });
  private headlightLevel = 0;
  private readonly vehicleRigs = new Map<VehicleKind, VehicleRig>();
  private activeRig: VehicleRig | null = null;
  /** Vehicle deixat aparcat en entrar al Modo Foto. */
  private parked: { mode: MobilityMode; x: number; y: number; z: number; yaw: number } | null = null;
  private readonly mobilityListeners = new Set<MobilityListener>();

  constructor(
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    initialPosition: THREE.Vector3,
    bounds: PlayableBounds,
    initialViewMode: CameraViewMode = 'third_person',
    initialCharacter?: CharacterCustomization,
    initialGear?: GearCustomization
  ) {
    this.scene = scene;
    this.camera = camera;
    this.position.copy(initialPosition);
    this.groundY = Math.max(0, initialPosition.y - STAND_EYE_HEIGHT);
    this.bounds = bounds;
    this.viewMode = initialViewMode;
    this.viewModeBeforeMount = initialViewMode;

    if (initialCharacter) this.characterCustom = { ...initialCharacter };
    if (initialGear) this.gearCustom = { ...initialGear };

    this.rebuildAvatarMesh();
    this.scene.add(this.avatarGroup);
    this.vehicleHolder.name = 'Player_Vehicle';
    this.scene.add(this.vehicleHolder);
    this.retuneVehicles();
    this.buildHeadlight();
    this.updateAvatarVisibility();
    this.bindDesktopInputs();
  }

  /** Permet caminar sobre el relleu (p. ex. el turó del Capaspre). */
  setGroundSampler(sampler: (x: number, z: number, y?: number) => number): void {
    this.groundSampler = sampler;
    this.groundY = sampler(this.position.x, this.position.z, this.groundY);
    this.position.y = this.groundY + this.currentEyeHeight;
    this.syncCameraAndAvatar();
  }

  /** Connecta el terreny i les col·lisions del nivell (CalellaLoader amb calella_base.glb). */
  /** Límit suau de l'espai jugable (el del tutorial): el jugador hi rellisca, sense encallar-s'hi. */
  setMoveLimit(limit: ((x: number, z: number) => { x: number; z: number } | null) | null): void {
    this.moveLimit = limit;
  }

  setWorldQuery(query: WorldQuery | null): void {
    this.worldQuery = query;
    if (query) {
      this.setGroundSampler((x, z, y) => query.getGroundHeight(x, z, y));
    }
  }

  setPlayableBounds(bounds: PlayableBounds): void {
    this.bounds = bounds;
  }

  setOnViewModeChange(cb: (mode: CameraViewMode) => void): void {
    this.onViewModeChange = cb;
  }

  getViewMode(): CameraViewMode {
    return this.viewMode;
  }

  setCharacterCustomization(custom: CharacterCustomization): void {
    this.characterCustom = { ...custom };
    this.rebuildAvatarMesh();
  }

  setEquippedGear(
    cameraTier: CameraTierId,
    lens: LensId,
    gear: GearCustomization
  ): void {
    this.equippedCameraTier = cameraTier;
    this.equippedLens = lens;
    this.gearCustom = { ...gear };
    this.rebuildAvatarMesh();
  }

  setViewMode(mode: CameraViewMode): void {
    // Amb la càmera a la cara sempre és primera persona: si no, el protagonista sortiria
    // d'esquena a la foto. El canvi queda per quan la desmunti.
    this.viewModeBeforeMount = mode;
    if (this.isCameraMounted) return;
    this.viewMode = mode;
    this.updateAvatarVisibility();
    this.onViewModeChange?.(mode);
  }

  toggleViewMode(): CameraViewMode {
    const next: CameraViewMode =
      this.viewMode === 'third_person' ? 'first_person' : 'third_person';
    this.setViewMode(next);
    return next;
  }

  setCameraMounted(mounted: boolean): void {
    if (mounted === this.isCameraMounted) return;
    this.isCameraMounted = mounted;
    // El camp de visió del visor és el de l'objectiu (CameraSystem): aquí es parteix de zero
    this.fovBoost = 0;
    if (mounted) {
      this.avatar.cancelReveal();
      // No es pot fotografiar muntat: el vehicle queda aparcat al costat
      if (this.mobilityConfig().isVehicle) this.parkVehicle();
      this.viewModeBeforeMount = this.viewMode;
      this.viewMode = 'first_person';
    } else {
      this.viewMode = this.viewModeBeforeMount;
      // En tornar a tercera persona es veu com abaixa la càmera
      this.photoHoldSec = 0.6;
      this.tryRemountParked();
    }
    this.updateAvatarVisibility();
    this.onViewModeChange?.(this.viewMode);
  }

  /** Estrena d'equip al personatge (només es veu en tercera persona). No atura el moviment. */
  playGearReveal(anchor: RevealAnchor): void {
    this.avatar.playReveal(anchor);
  }

  /** Gira el mòbil: el protagonista es posa davant de la càmera, d'esquena al que miraves. */
  setSelfie(view: SelfieView | null): void {
    if (view && !this.selfie) {
      this.selfieNow.ndcX = view.ndcX;
      this.selfieNow.ndcY = view.ndcY;
      this.selfieNow.distanceM = view.distanceM;
    }
    this.selfie = view ? { ...view } : null;
    if (!view) this.avatar.setPosed(null);
    this.updateAvatarVisibility();
    this.syncCameraAndAvatar();
  }

  /** Distància real de la càmera a la cara (m), o null si no hi ha cap selfie. */
  getSelfieDistance(): number | null {
    return this.selfie ? this.selfieNow.distanceM : null;
  }

  /** Posició de la cara al món (només durant el selfie). */
  getFacePosition(): THREE.Vector3 {
    return this.avatarGroup.position.clone().setY(this.avatarGroup.position.y + this.avatar.faceHeight);
  }

  setVirtualJoystick(x: number, y: number): void {
    this.virtualJoystick.x = THREE.MathUtils.clamp(x, -1, 1);
    this.virtualJoystick.y = THREE.MathUtils.clamp(y, -1, 1);
  }

  setTouchModifiers(run: boolean, crouch: boolean): void {
    this.isTouchRun = run;
    this.isTouchCrouch = crouch;
  }

  /** Gir de càmera des de controls tàctils (radians). */
  addLookDelta(deltaYaw: number, deltaPitch: number): void {
    this.applyYawLook(deltaYaw);
    this.pitch = THREE.MathUtils.clamp(this.pitch - deltaPitch, -Math.PI / 2.2, Math.PI / 2.2);
  }

  triggerJump(): void {
    if (this.isGrounded) {
      this.queuedJump = true;
    }
  }

  teleportTo(target: THREE.Vector3, yawRad = 0): void {
    this.position.copy(target);
    // Un punt desat dins d'un pas soterrat torna al pis de sota
    this.groundY = target.y - this.currentEyeHeight;
    this.velocity.set(0, 0, 0);
    this.vehicleSpeed = 0;
    this.footSpeed = 0;
    // El Carrilet porta el jugador (i la bici o el patinet, si hi va muntat);
    // un vehicle aparcat lluny no es pot recuperar
    this.clearParked();
    this.yaw = yawRad;
    this.rideLookYaw = 0;
    this.headingBearing = -yawRad;
    this.pitch = 0;
    this.isGrounded = true;
    this.cameraBoomDistance = -1;
    this.stuckInsideSec = 0;
  }

  // ---------------------------------------------------------------------------
  // Desplaçament
  // ---------------------------------------------------------------------------

  /** Alçada (m) del terra que trepitja, també dins d'un pas soterrat. */
  getGroundY(): number {
    return this.groundY;
  }

  /** Ara mateix és a l'aire, saltant? */
  isJumping(): boolean {
    return !this.isGrounded;
  }

  isCrouched(): boolean {
    return this.isCrouching;
  }

  getMobilityMode(): MobilityMode {
    return this.mobility;
  }

  /** Vehicle aparcat (si n'hi ha) mentre es fan fotos. */
  getParkedMobility(): MobilityMode | null {
    return this.parked?.mode ?? null;
  }

  addMobilityListener(cb: MobilityListener): () => void {
    this.mobilityListeners.add(cb);
    return () => this.mobilityListeners.delete(cb);
  }

  /**
   * Canvia el mode de desplaçament. Dins el Modo Foto no es pot pujar a cap vehicle
   * (retorna false). Triar el vehicle aparcat hi torna a pujar.
   */
  setMobilityMode(mode: MobilityMode, reason: MobilityChangeReason = 'player'): boolean {
    const cfg = MOBILITY_MODES[mode];
    if (cfg.isVehicle && this.isCameraMounted) return false;
    if (mode === this.mobility && reason === 'player') return true;
    if (cfg.isVehicle) {
      // Si hi havia un vehicle aparcat, el jugador el recull i hi puja allà on és
      this.clearParked();
    }
    const wasVehicle = this.mobilityConfig().isVehicle;
    if (wasVehicle && !cfg.isVehicle) this.foldRideLook();
    this.mobility = mode;
    this.vehicleSpeed = wasVehicle && cfg.isVehicle ? this.vehicleSpeed : 0;
    if (cfg.isVehicle) {
      this.isCrouching = false;
      this.mountProgress = 0;
      this.mountRig(mode as VehicleKind);
    } else if (!this.parked) {
      this.mountRig(null);
    }
    this.avatar.setRidePose(null);
    this.mobilityListeners.forEach((cb) => cb(mode, reason));
    return true;
  }

  cycleMobilityMode(): MobilityMode {
    if (!this.isCameraMounted) this.setMobilityMode(nextMobilityMode(this.mobility));
    return this.mobility;
  }

  private mobilityConfig(): MobilityConfig {
    return this.getMobilityConfig();
  }

  /** Aplica el nivell de Ciclista Urbà a la bici i al patinet. A peu no canvia res. */
  setRidingSkill(level: number): void {
    const lv = THREE.MathUtils.clamp(Math.floor(level), 0, SKILL_MAX_LEVEL);
    if (lv === this.ridingLevel) return;
    this.ridingLevel = lv;
    this.retuneVehicles();
  }

  private retuneVehicles(): void {
    for (const kind of ['patinet', 'bici'] as const) this.tunedModes.set(kind, this.previewVehicle(this.vehicles[kind]));
  }

  /** Com aniria un vehicle amb aquest model i rodes i el nivell actual de Ciclista Urbà. */
  previewVehicle(setup: VehicleSetup): MobilityConfig {
    const lv = this.ridingLevel;
    return tuneVehicle(setup, { accel: CYCLIST_ACCEL[lv], speed: CYCLIST_SPEED[lv], grip: CYCLIST_GRIP[lv] });
  }

  /** Posa el model, les rodes i el color del perfil. Es pot cridar cada fotograma. */
  setVehicles(next: PlayerProfile['vehicles']): void {
    for (const kind of ['patinet', 'bici'] as const) {
      const cur = this.vehicles[kind];
      const want = next[kind];
      if (cur.model === want.model && cur.wheels === want.wheels && cur.color === want.color) continue;
      const modelChanged = cur.model !== want.model;
      const rebuild = modelChanged || cur.wheels !== want.wheels;
      this.vehicles[kind] = { ...want };
      this.retuneVehicles();
      const rig = this.vehicleRigs.get(kind);
      if (!rebuild) rig?.setColor(want.color);
      else if (rig) {
        const inUse = this.activeRig === rig;
        this.vehicleRigs.delete(kind);
        if (inUse) this.mountRig(kind);
        rig.dispose();
      }
      if (modelChanged && this.mobility === kind) this.mobilityListeners.forEach((cb) => cb(kind, 'player'));
    }
  }

  /** Dades del mode amb el vehicle que es porta (nom, icona i conducció). */
  getMobilityConfig(mode: MobilityMode = this.mobility): MobilityConfig {
    return this.tunedModes.get(mode) ?? MOBILITY_MODES[mode];
  }

  getRidingSkill(): number {
    return this.ridingLevel;
  }

  getMotionState(): MotionState {
    const cfg = this.mobilityConfig();
    return {
      mode: this.mobility,
      speed: this.horizontalSpeed,
      speedRatio: this.horizontalSpeed / cfg.speed,
      running: !cfg.isVehicle && this.horizontalSpeed > WALK_SPEED + 0.5,
      crouching: this.isCrouching,
      grounded: this.isGrounded,
      throttle: cfg.isVehicle && this.throttleOn,
      accel: cfg.isVehicle ? this.vehicleAccel : 0,
      steps: this.avatar.getSteps(),
      collisions: this.vehicleCollisions,
      kicks: this.kicks,
      impulses: this.impulses,
    };
  }

  private rigFor(kind: VehicleKind): VehicleRig {
    let rig = this.vehicleRigs.get(kind);
    if (!rig) {
      rig = buildVehicle(this.vehicles[kind]);
      this.vehicleRigs.set(kind, rig);
    }
    return rig;
  }

  private mountRig(kind: VehicleKind | null): void {
    this.vehicleHolder.clear();
    this.activeRig = kind ? this.rigFor(kind) : null;
    if (this.activeRig) this.vehicleHolder.add(this.activeRig.group);
    this.vehicleHolder.visible = this.activeRig !== null;
  }

  private parkVehicle(): void {
    const mode = this.mobility;
    const feetY = this.position.y - this.currentEyeHeight;
    // Aparcat a la dreta del jugador, perquè no tapi el visor
    const side = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    let px = this.position.x + side.x * 0.9;
    let pz = this.position.z + side.z * 0.9;
    if (this.worldQuery?.isBlocked(px, pz, this.groundY)) {
      px = this.position.x;
      pz = this.position.z;
    }
    this.parked = { mode, x: px, y: feetY, z: pz, yaw: this.yaw };
    this.foldRideLook();
    this.vehicleSpeed = 0;
    this.mobility = 'a_peu';
    this.avatar.setRidePose(null);
    this.mobilityListeners.forEach((cb) => cb('a_peu', 'photo_dismount'));
  }

  private tryRemountParked(): void {
    if (!this.parked) return;
    const d = Math.hypot(this.parked.x - this.position.x, this.parked.z - this.position.z);
    if (d <= REMOUNT_DISTANCE) {
      this.setMobilityMode(this.parked.mode, 'remount');
    } else {
      this.mobilityListeners.forEach((cb) => cb(this.mobility, 'parked'));
    }
  }

  private clearParked(): void {
    if (!this.parked) return;
    this.parked = null;
    if (!this.mobilityConfig().isVehicle) this.mountRig(null);
  }

  /** Mou el jugador amb subpassos curts perquè la bici no travessi parets. Retorna si ha xocat. */
  private moveWithCollisions(dx: number, dz: number): boolean {
    const dist = Math.hypot(dx, dz);
    const steps = Math.max(1, Math.ceil(dist / COLLISION_STEP));
    let hit = false;
    // Terra sota els peus a cada subpas: a les escales d'un pas soterrat canvia dins del mateix fotograma
    let y = this.groundY;
    for (let i = 0; i < steps; i++) {
      const prevX = this.position.x;
      const prevZ = this.position.z;
      this.position.x = THREE.MathUtils.clamp(prevX + dx / steps, this.bounds.minX, this.bounds.maxX);
      this.position.z = THREE.MathUtils.clamp(prevZ + dz / steps, this.bounds.minZ, this.bounds.maxZ);
      const inside = this.moveLimit?.(this.position.x, this.position.z);
      if (inside) {
        this.position.x = inside.x;
        this.position.z = inside.z;
      }
      const q = this.worldQuery;
      // Només bloqueja si veníem d'una zona lliure (si l'aparició cau dins un edifici, deixa sortir)
      if (q && !q.isBlocked(prevX, prevZ, y) && q.isBlocked(this.position.x, this.position.z, y)) {
        hit = true;
        if (!q.isBlocked(this.position.x, prevZ, y)) {
          this.position.z = prevZ;
        } else if (!q.isBlocked(prevX, this.position.z, y)) {
          this.position.x = prevX;
        } else {
          this.position.x = prevX;
          this.position.z = prevZ;
          break;
        }
      }
      if (this.groundSampler) y = this.groundSampler(this.position.x, this.position.z, y);
    }
    this.groundY = y;
    return hit;
  }

  /**
   * Si el jugador ha quedat dins d'un edifici (aparició, teletransport o viatge ràpid),
   * al cap d'un moment el treu al punt lliure més proper. Fa servir la consulta del món
   * activa (carrer o interior de la botiga), així que no afecta els interiors.
   */
  private escapeIfInsideBlocked(deltaSec: number): void {
    const q = this.worldQuery;
    if (!q || !q.isBlocked(this.position.x, this.position.z, this.groundY)) {
      this.stuckInsideSec = 0;
      return;
    }
    this.stuckInsideSec += deltaSec;
    if (this.stuckInsideSec < 0.4) return;
    for (let r = 0.5; r <= 12; r += 0.5) {
      const samples = Math.max(8, Math.ceil((2 * Math.PI * r) / 0.5));
      for (let k = 0; k < samples; k++) {
        const a = (k / samples) * Math.PI * 2;
        const x = this.position.x + Math.cos(a) * r;
        const z = this.position.z + Math.sin(a) * r;
        if (q.isBlocked(x, z, this.groundY)) continue;
        this.position.x = x;
        this.position.z = z;
        this.stuckInsideSec = 0;
        this.cameraBoomDistance = -1;
        return;
      }
    }
    this.stuckInsideSec = 0; // massa endins: deixa que surti caminant, com abans
  }

  /** Gest de fer una foto en tercera persona (alça la càmera uns instants). */
  playPhotoGesture(holdSec = 1.2): void {
    this.photoHoldSec = Math.max(this.photoHoldSec, holdSec);
  }

  update(deltaSec: number, isScenePaused = false): void {
    if (isScenePaused) {
      this.syncCameraAndAvatar();
      return;
    }

    this.lastDeltaSec = Math.min(0.1, Math.max(0, deltaSec));
    this.aimWithArrows(this.lastDeltaSec);
    const input = this.readInput();
    const cfg = this.mobilityConfig();
    const riding = cfg.isVehicle;
    this.isCrouching = input.crouch && !riding && !this.selfie;

    const targetEye = this.isCrouching ? CROUCH_EYE_HEIGHT : cfg.eyeHeight;
    this.currentEyeHeight = THREE.MathUtils.lerp(
      this.currentEyeHeight,
      targetEye,
      Math.min(1, deltaSec * 12)
    );

    const forwardVec = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    const rightVec = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    const prevX = this.position.x;
    const prevZ = this.position.z;

    if (riding) {
      // Vehicle: W accelera, S frena / enrere, A/D giren el manillar
      const pushing = this.updateImpulse(input.run && input.forward > 0.05, deltaSec);
      const max = pushing ? cfg.sprintSpeed * VEHICLE_IMPULSE.topSpeed : input.run ? cfg.sprintSpeed : cfg.speed;
      const v0 = this.vehicleSpeed;

      // Pendent real del terreny (MDT) al llarg del rumb, suavitzat perquè la graella no faci saltar
      const rawSlope = this.sampleSlopeAlong(forwardVec);
      this.rideSlope = THREE.MathUtils.lerp(this.rideSlope, rawSlope, Math.min(1, deltaSec * 4));
      const slope = this.rideSlope;
      // Component de la gravetat al llarg del rumb: negativa de pujada, positiva de baixada
      const gravityAlong = (-EARTH_G * slope) / Math.sqrt(1 + slope * slope);
      // Fregament (rodolar + aire): sempre en contra del moviment
      const resist = cfg.rollingResistance + AIR_DRAG * v0 * v0;

      let accel = 0;
      if (input.forward > 0.05 && v0 >= -0.05) {
        // Pedalar / impulsar-se. De pujada la velocitat de creuer baixa; de baixada
        // per sobre de la de creuer el ciclista deixa de pedalar i la gravetat fa la resta.
        const cruise =
          ((max * input.forward) / (1 + cfg.climbPenalty * Math.max(0, slope))) *
          (1 + DESCENT_BOOST * Math.max(0, -slope));
        const room = 1 - Math.max(0, v0) / cruise;
        // L'impuls empeny igual de fort fins a prop del màxim: si no, a velocitat de creuer no es notaria
        const push = pushing ? VEHICLE_IMPULSE.accel * Math.min(1, room * 8) : 0;
        const drive = v0 < cruise ? cfg.accel * room + push + resist : 0;
        accel = drive + gravityAlong - resist;
      } else if (input.forward > 0.05) {
        accel = cfg.brake; // anava enrere: primer s'atura
      } else if (input.forward < -0.05 && v0 > 0.2) {
        // Frenar (amb la gravetat a favor o en contra). A poc a poc, el fre mossega més
        // perquè puguis aturar-te just davant d'una façana sense passar-te'n
        const lowSpeedGrip = v0 < LOW_SPEED_MS ? LOW_SPEED_BRAKE_BOOST : 1;
        accel = -cfg.brake * lowSpeedGrip + gravityAlong - resist;
      } else if (input.forward < -0.05) {
        // Aturat: tirar enrere a poc a poc, amb els peus a terra
        accel = THREE.MathUtils.clamp((-cfg.reverseSpeed - v0) * 4, -cfg.accel, cfg.accel);
      } else if (Math.abs(v0) < 0.25) {
        accel = 0; // aturat i sense prémer res: peu a terra, no rodola sol
        this.vehicleSpeed = 0;
      } else {
        // Deixar anar W: afluixa fins a aturar-se; de baixada guanya velocitat, de pujada la perd.
        // Ja gairebé aturat, posa el peu a terra (no s'arrossega metres i metres)
        const footDown = Math.abs(v0) < LOW_SPEED_MS ? LOW_SPEED_COAST_DECEL : 0;
        const easeOff = cfg.easeOff * (1 - THREE.MathUtils.clamp(-slope / EASE_OFF_SLOPE, 0, 1));
        accel = gravityAlong - (resist + cfg.coastDecel + easeOff + footDown) * Math.sign(v0);
      }
      if (input.forward >= -0.05 || v0 > 0.2) {
        // El fregament no pot fer canviar el sentit de la marxa
        const next = this.vehicleSpeed + accel * deltaSec;
        this.vehicleSpeed = v0 > 0 && next < 0 && gravityAlong >= 0 ? 0 : next;
      } else {
        this.vehicleSpeed += accel * deltaSec;
      }
      this.vehicleSpeed = THREE.MathUtils.clamp(
        this.vehicleSpeed,
        -cfg.reverseSpeed * 1.5,
        cfg.sprintSpeed * MAX_DOWNHILL_OVERSPEED
      );

      // Direcció amb radi de gir: el vehicle no gira sobre el seu eix. La curvatura
      // (1/radi) depèn del manillar i el radi creix amb la velocitat (r ≥ v² / a_lat).
      const speedAbs = Math.abs(this.vehicleSpeed);
      // El manillar respon més de pressa a poc a poc (maniobrar en carrers estrets)
      const steerRate = speedAbs < LOW_SPEED_MS ? 11 : 6;
      this.vehicleSteer = THREE.MathUtils.lerp(this.vehicleSteer, input.strafe, Math.min(1, deltaSec * steerRate));
      // Revolt sostingut: afluixa fins a la velocitat a què pot traçar el radi de revolt del
      // vehicle. Un cop de manillar curt gairebé no frena (creix amb el quadrat del gir).
      const cornerSpeed = Math.sqrt(cfg.maxLateralAccel * cfg.corneringRadius);
      if (speedAbs > cornerSpeed) {
        const ease = cfg.corneringBrake * this.vehicleSteer * this.vehicleSteer * deltaSec;
        this.vehicleSpeed = Math.sign(this.vehicleSpeed) * Math.max(cornerSpeed, speedAbs - ease);
      }
      const turnRadius = Math.max(cfg.minTurnRadius, (speedAbs * speedAbs) / cfg.maxLateralAccel);
      const curvature = this.vehicleSteer / turnRadius;
      // Gir = velocitat × curvatura: aturat no gira; endavant o enrere traça un arc
      this.yaw -= curvature * this.vehicleSpeed * deltaSec;

      const hit = this.moveWithCollisions(
        forwardVec.x * this.vehicleSpeed * deltaSec,
        forwardVec.z * this.vehicleSpeed * deltaSec
      );
      if (hit) {
        // Un xoc és el contacte nou amb la paret, no cada fotograma que s'hi frega
        if (!this.touchingWall && speedAbs > 2) this.vehicleCollisions++;
        this.vehicleSpeed *= 0.35; // xoc suau: perd la velocitat
      }
      this.touchingWall = hit;
      const measured = (this.vehicleSpeed - v0) / Math.max(deltaSec, 1e-4);
      this.vehicleAccel = THREE.MathUtils.lerp(this.vehicleAccel, measured, Math.min(1, deltaSec * 8));
      this.horizontalSpeed = Math.hypot(this.position.x - prevX, this.position.z - prevZ) / Math.max(deltaSec, 1e-4);

      // Inclinació a les corbes segons l'acceleració lateral real (v² / r)
      const lateral = this.vehicleSpeed * this.vehicleSpeed * curvature;
      const maxLean = this.mobility === 'bici' ? 0.48 : 0.32;
      const leanTarget = -THREE.MathUtils.clamp(Math.atan(lateral / EARTH_G), -maxLean, maxLean);
      this.vehicleLean = THREE.MathUtils.lerp(this.vehicleLean, leanTarget, Math.min(1, deltaSec * 5));

      // La càmera, si l'hem girat amb el ratolí, torna a poc a poc darrere el vehicle.
      // En girar el manillar torna més de pressa, perquè la vista segueixi la corba
      if (speedAbs > 0.5) {
        const steering = Math.abs(input.strafe) > 0.05 ? 1.6 : 1;
        this.rideLookYaw *= Math.max(0, 1 - deltaSec * steering * Math.min(2.5, speedAbs * 0.35));
      }
      if (this.mobility === 'bici') {
        const pedalling = input.forward > 0.05 || this.vehicleSpeed > cfg.speed * 0.98;
        const gear = 2 * Math.PI * BIKE_GEOMETRY.wheelRadius * 2.6; // metres per volta de biela
        const cadence = pedalling ? Math.max(this.vehicleSpeed, 2) / gear : 0;
        this.crankAngle = (this.crankAngle + cadence * 2 * Math.PI * deltaSec) % (2 * Math.PI);
      } else {
        const wantsKick = input.forward > 0.05 && this.vehicleSpeed < max * 0.97;
        if (wantsKick || (this.kicking && this.kickPhase > 0.02)) {
          if (!this.kicking || this.kickPhase === 0) this.kicks++;
          this.kicking = true;
          this.kickPhase += deltaSec * (pushing ? 1.9 : 1.15);
          if (this.kickPhase >= 1) {
            this.kickPhase = 0;
            this.kicking = wantsKick;
          }
        } else {
          this.kicking = false;
          this.kickPhase = 0;
        }
      }
      this.throttleOn = input.forward > 0.05;
      this.mountProgress = Math.min(1, this.mountProgress + deltaSec / MOUNT_SEC);
      this.footSpeed = 0;
      if (!cfg.canJump) this.queuedJump = false; // només se salta amb el monopatí
    } else {
      this.vehicleSpeed = 0;
      this.vehicleLean = 0;
      const topSpeed = this.isCrouching
        ? CROUCH_SPEED
        : input.run
          ? cfg.sprintSpeed
          : WALK_SPEED;

      const moveDir = new THREE.Vector3()
        .addScaledVector(forwardVec, input.forward)
        .addScaledVector(rightVec, input.strafe);
      if (moveDir.lengthSq() > 1) {
        moveDir.normalize();
      }
      const tilt = moveDir.length();
      const target = tilt > 0.05 ? topSpeed * tilt : 0;
      if (target <= this.footSpeed) this.footSpeed = target;
      else {
        const accel = target > WALK_SPEED + 0.1 ? RUN_ACCEL : WALK_ACCEL;
        this.footSpeed = Math.min(target, Math.max(this.footSpeed, STEP_START_SPEED) + accel * deltaSec);
      }
      if (target > 0) {
        const step = (this.footSpeed * deltaSec) / tilt;
        this.moveWithCollisions(moveDir.x * step, moveDir.z * step);
      }
      // Velocitat real: contra una paret el personatge no camina sense moure's
      this.horizontalSpeed = Math.hypot(this.position.x - prevX, this.position.z - prevZ) / Math.max(deltaSec, 1e-4);
      const lean = this.isGrounded ? RUN_LEAN * this.runFactor() * Math.max(0, input.forward) : 0;
      this.runLean = THREE.MathUtils.lerp(this.runLean, lean, Math.min(1, deltaSec * (lean > this.runLean ? 7 : 14)));
    }
    if (riding) this.runLean = 0;
    this.updateSpeedCamera(deltaSec);

    this.escapeIfInsideBlocked(deltaSec);
    this.updateHeadingBearing(this.position.x - prevX, this.position.z - prevZ, deltaSec);

    if (this.groundSampler) {
      this.groundY = this.groundSampler(this.position.x, this.position.z, this.groundY);
    }

    if (this.selfie) this.queuedJump = false; // l'espai canvia de costat
    else if ((input.jump || this.queuedJump) && this.isGrounded && (!riding || cfg.canJump)) {
      this.velocity.y = JUMP_VELOCITY;
      this.isGrounded = false;
      this.queuedJump = false;
    }

    if (!this.isGrounded) {
      this.velocity.y -= GRAVITY * deltaSec;
      this.position.y += this.velocity.y * deltaSec;
      const ceiling = this.worldQuery?.getCeiling?.(this.position.x, this.position.z, this.groundY) ?? null;
      if (ceiling !== null && this.position.y > ceiling - HEAD_ROOM_M) {
        this.position.y = ceiling - HEAD_ROOM_M;
        this.velocity.y = Math.min(0, this.velocity.y);
      }
      const minY = this.groundY + this.currentEyeHeight;
      if (this.position.y <= minY) {
        this.position.y = minY;
        this.velocity.y = 0;
        this.isGrounded = true;
      }
    } else {
      this.position.y = this.groundY + this.currentEyeHeight;
    }

    // Tornar caminant al vehicle aparcat hi fa pujar
    if (this.parked && !this.isCameraMounted) {
      const d = Math.hypot(this.parked.x - this.position.x, this.parked.z - this.position.z);
      if (d < 1.8) this.setMobilityMode(this.parked.mode, 'remount');
    }

    this.updateAvatarAnimation(deltaSec);
    this.syncCameraAndAvatar();
  }

  /** Impuls amb Shift: cert mentre dura l'empenta. Si no es deixa anar, es repeteix quan es recarrega. */
  private updateImpulse(wanted: boolean, deltaSec: number): boolean {
    this.impulseAge += deltaSec;
    if (wanted && this.impulseAge >= VEHICLE_IMPULSE.sec + VEHICLE_IMPULSE.rechargeSec) {
      this.impulseAge = 0;
      this.impulses++;
    }
    return wanted && this.impulseAge < VEHICLE_IMPULSE.sec;
  }

  /** 0 caminant o quiet, 1 corrent a tota velocitat. */
  private runFactor(): number {
    if (this.mobilityConfig().isVehicle) return 0;
    return THREE.MathUtils.smoothstep(this.horizontalSpeed, WALK_SPEED + 0.5, MOBILITY_MODES.a_peu.sprintSpeed);
  }

  /**
   * Distància i camp de visió segons la velocitat. Entren a poc a poc i, en frenar, tornen
   * de seguida, perquè la imatge ja sigui quieta quan s'obre el visor.
   */
  private updateSpeedCamera(deltaSec: number): void {
    const cfg = this.mobilityConfig();
    const run = this.runFactor();
    const distance = THREE.MathUtils.lerp(cfg.thirdPersonDistance, RUN_CAMERA_DISTANCE, cfg.isVehicle ? 0 : run);
    this.thirdPersonDistance = THREE.MathUtils.lerp(this.thirdPersonDistance, distance, Math.min(1, deltaSec * 3));
    const rideBoost = cfg.fovBoost * THREE.MathUtils.smoothstep(this.horizontalSpeed, cfg.speed * 0.45, cfg.sprintSpeed);
    const impulse = this.impulseAge < VEHICLE_IMPULSE.sec ? VEHICLE_IMPULSE.fov : 0;
    const wanted = cfg.isVehicle ? rideBoost + impulse : RUN_FOV_BOOST * run;
    const boost = this.isCameraMounted || this.reducedMotion?.matches ? 0 : wanted;
    const rate = boost > this.fovBoost ? 3 : 12;
    this.fovBoost = THREE.MathUtils.lerp(this.fovBoost, boost, Math.min(1, deltaSec * rate));
    if (this.fovBoost < 0.02) this.fovBoost = 0;
  }

  /** Aplica el camp de visió del passeig. Amb el visor obert mana l'objectiu i no es toca. */
  private applyWalkFov(): void {
    if (this.isCameraMounted) return;
    const fov = BASE_WALK_FOV + this.fovBoost;
    if (Math.abs(this.camera.fov - fov) < 0.01) return;
    this.camera.fov = fov;
    this.camera.updateProjectionMatrix();
  }

  /**
   * Rumb del protagonista per a la fletxa del mapa: la direcció real del moviment
   * (també de lateral o enrere); si està quiet, cap on mira. Suavitzat perquè no tremoli.
   */
  getHeadingBearing(): number {
    return this.headingBearing;
  }

  private updateHeadingBearing(dx: number, dz: number, deltaSec: number): void {
    const speed = Math.hypot(dx, dz) / Math.max(deltaSec, 1e-4);
    // Endavant = (-sin yaw, -cos yaw) → rumb = atan2(x, -z) = -yaw
    const target = speed > 0.3 ? Math.atan2(dx, -dz) : -this.yaw;
    let diff = target - this.headingBearing;
    diff = Math.atan2(Math.sin(diff), Math.cos(diff));
    this.headingBearing += diff * Math.min(1, deltaSec * 10);
    this.headingBearing = Math.atan2(Math.sin(this.headingBearing), Math.cos(this.headingBearing));
  }

  private updateAvatarAnimation(deltaSec: number): void {
    this.photoHoldSec = Math.max(0, this.photoHoldSec - deltaSec);
    const moving = this.horizontalSpeed > 0.3;
    const cfg = this.mobilityConfig();
    if (cfg.isVehicle) {
      // Damunt del vehicle: repòs (respiració) + postura de ciclista o patinador
      this.avatar.setMotion('idle');
      this.avatar.setRidePose({
        model: this.vehicles[this.mobility === 'bici' ? 'bici' : 'patinet'].model,
        crank: this.crankAngle,
        kickPhase: this.kickPhase,
        kicking: this.kicking,
        steer: this.vehicleSteer,
        lean: this.vehicleLean,
      });
      this.avatar.update(deltaSec);
      this.activeRig?.update(deltaSec, this.vehicleSpeed, this.vehicleSteer, this.crankAngle, false);
      return;
    }
    let motion: AvatarMotion;
    if (this.selfie) motion = 'idle';
    else if (this.isCameraMounted || (this.photoHoldSec > 0 && !moving)) motion = 'photo';
    else if (!this.isGrounded) motion = 'jump';
    else if (this.isCrouching) motion = moving ? 'crouch_walk' : 'crouch';
    else if (moving) motion = this.horizontalSpeed > WALK_SPEED + 0.5 ? 'run' : 'walk';
    else motion = this.avatar.isShowingCamera() ? 'hold' : PhotographerAvatar.restingMotion(this.characterCustom.pose);
    if (this.selfie) this.easeSelfie(deltaSec);
    this.avatar.setMotion(motion, this.horizontalSpeed);
    this.avatar.update(deltaSec);
  }

  private easeSelfie(deltaSec: number): void {
    const view = this.selfie;
    if (!view) return;
    const k = 1 - Math.exp(-deltaSec * SELFIE_TUNING.blendRate);
    const now = this.selfieNow;
    now.ndcX += (view.ndcX - now.ndcX) * k;
    now.ndcY += (view.ndcY - now.ndcY) * k;
    now.distanceM += (view.distanceM - now.distanceM) * k;
  }

  /**
   * Selfie: la càmera és on era el jugador i el protagonista es planta davant, amb la cara sempre al
   * mateix punt del quadre. La càmera puja o baixa segons la inclinació, com el braç que aguanta el mòbil.
   */
  private syncSelfie(view: SelfieView): void {
    const now = this.selfieNow;
    const rot = this.camera.quaternion;
    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(rot);
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(rot);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(rot);
    const tanV = Math.tan(THREE.MathUtils.degToRad(this.camera.fov) / 2);
    const ray = forward
      .addScaledVector(right, now.ndcX * tanV * this.camera.aspect)
      .addScaledVector(up, now.ndcY * tanV);
    // Amb una paret al davant, el protagonista s'acosta a la càmera en lloc de travessar-la.
    const q = this.worldQuery;
    if (q && !q.isBlocked(this.position.x, this.position.z, this.groundY)) {
      const isWallAt = (d: number) => q.isBlocked(this.position.x + ray.x * d, this.position.z + ray.z * d, this.groundY);
      while (now.distanceM > SELFIE_TUNING.minDistanceM && isWallAt(now.distanceM + SELFIE_TUNING.bodyDepthM)) {
        now.distanceM = Math.max(SELFIE_TUNING.minDistanceM, now.distanceM - 0.1);
      }
    }
    const offset = ray.multiplyScalar(now.distanceM);
    const x = this.position.x + offset.x;
    const z = this.position.z + offset.z;
    const groundY = this.groundSampler ? this.groundSampler(x, z, this.groundY) : this.position.y - this.currentEyeHeight;
    this.avatarGroup.position.set(x, groundY, z);
    this.avatarGroup.scale.y = 1;
    // Mira la càmera: la cara del model és a -Z.
    this.avatarGroup.rotation.set(0, Math.atan2(offset.x, offset.z), 0);
    this.camera.position.set(this.position.x, groundY + this.avatar.faceHeight - offset.y, this.position.z);
    this.avatarGroup.updateMatrixWorld(true);
    this.avatar.setPosed({
      pose: selfiePose(view.pose),
      holdsPhone: true,
      // La dreta del protagonista queda a l'esquerra de la foto.
      outerArm: view.ndcX <= 0 ? 'R' : 'L',
      camera: this.avatarGroup.worldToLocal(this.camera.position.clone()),
    });
  }

  private syncCameraAndAvatar(): void {
    if (this.selfie) {
      this.pitch = THREE.MathUtils.clamp(this.pitch, -SELFIE_TUNING.maxPitchRad, SELFIE_TUNING.maxPitchRad);
    }
    const euler = new THREE.Euler(this.pitch, this.yaw + this.rideLookYaw, 0, 'YXZ');
    this.camera.quaternion.setFromEuler(euler);
    this.applyWalkFov();

    const feetY = this.position.y - this.currentEyeHeight;
    const cfg = this.mobilityConfig();
    const lift = cfg.isVehicle ? SURFACE_LIFT : 0;
    const mount = cfg.isVehicle ? this.mountProgress : 1;
    const hop = MOUNT_HOP_M * Math.sin(Math.PI * mount);
    this.avatarGroup.position.set(this.position.x, feetY + (lift + cfg.feetOffset) * mount + hop, this.position.z);
    this.avatarGroup.rotation.set(-this.runLean, this.yaw, this.vehicleLean, 'YXZ');

    // Vehicle: sota el jugador o aparcat on l'hem deixat (lleugerament recolzat)
    if (this.activeRig) {
      if (this.parked) {
        this.vehicleHolder.position.set(this.parked.x, this.parked.y + SURFACE_LIFT, this.parked.z);
        this.vehicleHolder.scale.setScalar(1);
        this.vehicleHolder.rotation.set(0, this.parked.yaw, this.parked.mode === 'bici' ? 0.13 : 0.08);
        this.activeRig.update(0, 0, 0, this.crankAngle, true);
      } else {
        this.vehicleHolder.position.set(this.position.x, feetY + SURFACE_LIFT, this.position.z);
        this.vehicleHolder.rotation.set(0, this.yaw, this.vehicleLean);
        // En pujar-hi, el vehicle creix sota els peus durant el salt
        this.vehicleHolder.scale.setScalar(THREE.MathUtils.lerp(0.25, 1, THREE.MathUtils.smoothstep(mount, 0, 0.6)));
      }
    }
    // El model de Blender té animació d'ajupir-se; el procedural (mentre carrega) s'aixafa
    this.syncHeadlight();
    this.avatarGroup.scale.y = this.isCrouching && !this.avatar.isRigged ? 0.65 : 1.0;

    if (this.selfie) {
      this.syncSelfie(this.selfie);
    } else if (this.viewMode === 'first_person') {
      this.camera.position.copy(this.position);
    } else {
      const backDir = new THREE.Vector3(0, 0, 1).applyEuler(euler);
      const pivot = this.position.clone();
      pivot.y += THIRD_PERSON_HEIGHT_OFFSET;
      pivot.y -= this.cameraDropUnder(pivot, backDir);
      const free = this.freeCameraDistance(pivot, backDir, this.thirdPersonDistance);
      // S'acosta de cop (mai es veu a través d'una paret) i s'allunya a poc a poc (sense salts)
      if (this.cameraBoomDistance < 0 || free < this.cameraBoomDistance) this.cameraBoomDistance = free;
      else this.cameraBoomDistance += (free - this.cameraBoomDistance) * Math.min(1, this.lastDeltaSec * 7);
      const camPos = pivot.addScaledVector(backDir, this.cameraBoomDistance);
      const nearUnderpass = (this.worldQuery?.isCameraBlocked?.(camPos.x, camPos.y, camPos.z) ?? null) !== null;
      if (this.groundSampler && !nearUnderpass) {
        camPos.y = Math.max(camPos.y, this.groundSampler(camPos.x, camPos.z) + CAMERA_GROUND_MARGIN);
      }
      this.camera.position.copy(camPos);
    }
  }

  /**
   * Quant ha de baixar la càmera (m) per passar per sota de la llinda d'un pas soterrat en pujar-ne
   * l'escala. Sense això, s'enganxaria de cop al clatell. Fora d'aquests passos és zero.
   */
  private cameraDropUnder(pivot: THREE.Vector3, backDir: THREE.Vector3): number {
    let wanted = 0;
    if ((this.worldQuery?.isCameraBlocked?.(pivot.x, pivot.y, pivot.z) ?? null) !== null) {
      let best = -1;
      const probe = pivot.clone();
      for (const drop of CAMERA_UNDER_DROPS) {
        probe.y = pivot.y - drop;
        const free = this.freeCameraDistance(probe, backDir, this.thirdPersonDistance);
        if (free > best + 0.3) [best, wanted] = [free, drop];
        if (best >= this.thirdPersonDistance * 0.8) break;
      }
    }
    // Baixa de pressa (el sostre no s'espera) i torna a pujar a poc a poc
    this.cameraDrop += (wanted - this.cameraDrop) * Math.min(1, this.lastDeltaSec * (wanted > this.cameraDrop ? 24 : 5));
    return this.cameraDrop;
  }

  /**
   * Distància lliure (m) des del cap (`pivot`) cap enrere fins a la primera paret, edifici
   * o terra, menys un marge. Si el cap ja és dins d'una zona bloquejada, no limita les parets.
   */
  private freeCameraDistance(pivot: THREE.Vector3, backDir: THREE.Vector3, wanted: number): number {
    const q = this.worldQuery;
    const ground = this.groundSampler;
    if (!q && !ground) return wanted;
    const checkWalls = !!q && !q.isBlocked(pivot.x, pivot.z, this.groundY);
    for (let d = CAMERA_PROBE_STEP; d <= wanted + CAMERA_WALL_MARGIN; d += CAMERA_PROBE_STEP) {
      const x = pivot.x + backDir.x * d;
      const y = pivot.y + backDir.y * d;
      const z = pivot.z + backDir.z * d;
      const nearUnderpass = q?.isCameraBlocked?.(x, y, z) ?? null;
      const hitWall = nearUnderpass ?? (checkWalls && q!.isBlocked(x, z));
      const hitGround = nearUnderpass === null && !!ground && y < ground(x, z) + CAMERA_GROUND_MARGIN;
      if (hitWall || hitGround) {
        return Math.max(CAMERA_MIN_DISTANCE, Math.min(wanted, d - CAMERA_WALL_MARGIN));
      }
    }
    return wanted;
  }

  private updateAvatarVisibility(): void {
    this.avatarGroup.visible = this.viewMode === 'third_person' || this.selfie !== null;
  }

  private rebuildAvatarMesh(): void {
    this.avatar.setLook(
      this.characterCustom,
      this.gearCustom,
      this.equippedCameraTier,
      this.equippedLens
    );
  }

  /** Nivell d'encesa del far (0 de dia, 1 de nit), normalment el dels fanals. */
  setHeadlightLevel(level: number): void {
    this.headlightLevel = THREE.MathUtils.clamp(level, 0, 1);
  }

  private buildHeadlight(): void {
    const body = new THREE.Mesh(
      new THREE.CylinderGeometry(0.045, 0.035, 0.07, 8),
      new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.5, metalness: 0.4, flatShading: true })
    );
    body.rotation.x = Math.PI / 2;
    const lens = new THREE.Mesh(new THREE.CircleGeometry(0.04, 8), this.headlightLensMat);
    lens.position.z = -0.036;
    lens.rotation.y = Math.PI; // la cara visible mira endavant (-Z)
    this.headlightLamp.add(body, lens);
    this.headlightLamp.name = 'Vehicle_Far';
    this.vehicleHolder.add(this.headlightLamp);
    this.headlight.castShadow = false;
    this.headlight.name = 'Vehicle_Far_Feix';
    this.scene.add(this.headlight, this.headlight.target);
  }

  /** Col·loca el far al vehicle i n'apunta el feix al terra, uns metres endavant. */
  private syncHeadlight(): void {
    const mount = this.activeRig?.headlight ?? null;
    const on = !!mount && !this.parked && this.mobilityConfig().isVehicle;
    const level = on ? this.headlightLevel : 0;
    this.headlight.intensity = HEADLIGHT_INTENSITY * level;
    this.headlightLensMat.emissiveIntensity = 2.2 * level;
    if (!mount) return;
    if (this.headlightLamp.parent !== this.vehicleHolder) this.vehicleHolder.add(this.headlightLamp);
    this.headlightLamp.position.set(0, mount.y, mount.z);
    if (!on) return;
    this.headlightLamp.updateWorldMatrix(true, false);
    this.headlightLamp.getWorldPosition(this.headlight.position);
    const fwd = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    this.headlight.target.position
      .copy(this.headlight.position)
      .addScaledVector(fwd, 14)
      .setY(this.headlight.position.y - mount.y - 0.2);
    this.headlight.target.updateMatrixWorld();
  }

  /** Gir horitzontal de la mirada: a peu gira el personatge; muntat, només la càmera. */
  private applyYawLook(deltaYaw: number): void {
    if (this.mobilityConfig().isVehicle) {
      this.rideLookYaw = THREE.MathUtils.clamp(this.rideLookYaw - deltaYaw, -MAX_RIDE_LOOK, MAX_RIDE_LOOK);
    } else {
      this.yaw -= deltaYaw;
    }
  }

  /** En baixar del vehicle, el personatge queda mirant on mirava la càmera. */
  private foldRideLook(): void {
    this.yaw += this.rideLookYaw;
    this.rideLookYaw = 0;
    this.rideSlope = 0;
  }

  /** Pendent del terreny (alçada/distància) al llarg d'una direcció horitzontal unitària. */
  private sampleSlopeAlong(dir: THREE.Vector3): number {
    if (!this.groundSampler) return 0;
    const { x, z } = this.position;
    const ahead = this.groundSampler(x + dir.x * SLOPE_PROBE, z + dir.z * SLOPE_PROBE, this.groundY);
    const behind = this.groundSampler(x - dir.x * SLOPE_PROBE, z - dir.z * SLOPE_PROBE, this.groundY);
    const slope = (ahead - behind) / (2 * SLOPE_PROBE);
    return Number.isFinite(slope) ? THREE.MathUtils.clamp(slope, -MAX_RIDE_SLOPE, MAX_RIDE_SLOPE) : 0;
  }

  private isShiftDown(): boolean {
    return this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
  }

  /** Shift dins el visor: el ratolí (encara que es vegi el cursor) i les fletxes mouen l'enquadrament. */
  private isAiming(): boolean {
    return this.isCameraMounted && this.isShiftDown() && !this.isAimBlocked?.();
  }

  /** Cert quan hi ha un menú a sobre del visor i el ratolí és seu. */
  setAimBlocked(check: () => boolean): void {
    this.isAimBlocked = check;
  }

  /** Fletxes amb Shift: un objectiu llarg (camp de visió estret) es mou més a poc a poc. */
  private aimWithArrows(deltaSec: number): void {
    if (!this.isAiming()) return;
    const x = (this.keys.has('ArrowRight') ? 1 : 0) - (this.keys.has('ArrowLeft') ? 1 : 0);
    const y = (this.keys.has('ArrowDown') ? 1 : 0) - (this.keys.has('ArrowUp') ? 1 : 0);
    const step = AIM_FRAMES_PER_SEC * THREE.MathUtils.degToRad(this.camera.fov) * deltaSec;
    if (x || y) this.addLookDelta(x * step, y * step);
  }

  private readInput(): MovementInput {
    const aiming = this.isAiming();
    const arrow = (code: string) => !aiming && this.keys.has(code);
    const forward =
      (this.keys.has('KeyW') || arrow('ArrowUp') ? 1 : 0) -
      (this.keys.has('KeyS') || arrow('ArrowDown') ? 1 : 0) +
      this.virtualJoystick.y;

    const strafe =
      (this.keys.has('KeyD') || arrow('ArrowRight') ? 1 : 0) -
      (this.keys.has('KeyA') || arrow('ArrowLeft') ? 1 : 0) +
      this.virtualJoystick.x;

    return {
      forward: THREE.MathUtils.clamp(forward, -1, 1),
      strafe: THREE.MathUtils.clamp(strafe, -1, 1),
      run: (this.isShiftDown() && !aiming) || this.isTouchRun,
      crouch: this.keys.has('ControlLeft') || this.keys.has('ControlRight') || this.isTouchCrouch,
      jump: this.keys.has('Space'),
    };
  }

  private bindDesktopInputs(): void {
    window.addEventListener('keydown', (e) => {
      this.keys.add(e.code);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    // En canviar de finestra (Alt+Tab) el navegador no avisa que s'ha deixat la tecla i el
    // personatge continuaria caminant sol
    window.addEventListener('blur', () => this.keys.clear());

    window.addEventListener('mousemove', (e) => {
      if (document.pointerLockElement === null && !this.isAiming()) return;
      const sensitivity = 0.0022;
      this.applyYawLook(e.movementX * sensitivity);
      this.pitch = THREE.MathUtils.clamp(
        this.pitch - e.movementY * sensitivity,
        -Math.PI / 2.2,
        Math.PI / 2.2
      );
    });
  }
}
