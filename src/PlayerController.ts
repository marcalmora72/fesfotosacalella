import * as THREE from 'three';
import type { WorldQuery } from './CalellaLoader';
import type {
  CameraTierId,
  CameraViewMode,
  CharacterCustomization,
  GearCustomization,
  LensId,
  PlayableBounds,
} from './types';
import {
  DEFAULT_CHARACTER_CUSTOMIZATION,
  DEFAULT_GEAR_CUSTOMIZATION,
} from './CustomizationManager';
import { PhotographerAvatar, type AvatarMotion } from './PhotographerModel';
import {
  MOBILITY_MODES,
  nextMobilityMode,
  type MobilityConfig,
  type MobilityMode,
} from './mobility/MobilityModes';
import { buildVehicle, BIKE_GEOMETRY, type VehicleKind, type VehicleRig } from './mobility/VehicleModels';

/** Motiu d'un canvi de mode de desplaçament (per als avisos del HUD). */
export type MobilityChangeReason = 'player' | 'photo_dismount' | 'remount' | 'parked';
export type MobilityListener = (mode: MobilityMode, reason: MobilityChangeReason) => void;

/** Distància màxima (m) per tornar a pujar automàticament al vehicle aparcat. */
const REMOUNT_DISTANCE = 6;
/** Pas màxim (m) per comprovar col·lisions a velocitat de bici (la graella és de 2 m). */
const COLLISION_STEP = 0.45;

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
const JUMP_VELOCITY = 5.4; // m/s
const GRAVITY = 15.0; // m/s²
const THIRD_PERSON_HEIGHT_OFFSET = 0.55;

export class PlayerController {
  public readonly position = new THREE.Vector3();
  public readonly avatarGroup = new THREE.Group();
  private readonly avatar = new PhotographerAvatar(this.avatarGroup);
  private horizontalSpeed = 0;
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
  private viewModeBeforeMount: CameraViewMode = 'third_person';

  private yaw = 0;
  private pitch = 0;
  private groundY = 0;
  private groundSampler: ((x: number, z: number) => number) | null = null;
  private worldQuery: WorldQuery | null = null;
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
  private crankAngle = 0;
  private kickPhase = 0;
  private kicking = false;
  private thirdPersonDistance = MOBILITY_MODES.a_peu.thirdPersonDistance;
  private readonly vehicleHolder = new THREE.Group();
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
    this.updateAvatarVisibility();
    this.bindDesktopInputs();
  }

  /** Permet caminar sobre el relleu (p. ex. el turó del Capaspre). */
  setGroundSampler(sampler: (x: number, z: number) => number): void {
    this.groundSampler = sampler;
    this.groundY = sampler(this.position.x, this.position.z);
    this.position.y = this.groundY + this.currentEyeHeight;
    this.syncCameraAndAvatar();
  }

  /** Connecta el terreny i les col·lisions del nivell (CalellaLoader amb calella_base.glb). */
  setWorldQuery(query: WorldQuery | null): void {
    this.worldQuery = query;
    if (query) {
      this.setGroundSampler((x, z) => query.getGroundHeight(x, z));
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
    this.viewMode = mode;
    if (!this.isCameraMounted) {
      this.viewModeBeforeMount = mode;
    }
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
    if (mounted) {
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
    this.yaw -= deltaYaw;
    this.pitch = THREE.MathUtils.clamp(this.pitch - deltaPitch, -Math.PI / 2.2, Math.PI / 2.2);
  }

  triggerJump(): void {
    if (this.isGrounded) {
      this.queuedJump = true;
    }
  }

  teleportTo(target: THREE.Vector3, yawRad = 0): void {
    this.position.copy(target);
    this.velocity.set(0, 0, 0);
    this.vehicleSpeed = 0;
    // El Carrilet porta el jugador (i la bici o el patinet, si hi va muntat);
    // un vehicle aparcat lluny no es pot recuperar
    this.clearParked();
    this.yaw = yawRad;
    this.headingBearing = -yawRad;
    this.pitch = 0;
    this.isGrounded = true;
  }

  // ---------------------------------------------------------------------------
  // Desplaçament
  // ---------------------------------------------------------------------------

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
    this.mobility = mode;
    this.vehicleSpeed = wasVehicle && cfg.isVehicle ? this.vehicleSpeed : 0;
    if (cfg.isVehicle) {
      this.isCrouching = false;
      this.mountRig(mode as VehicleKind);
    } else if (!this.parked) {
      this.mountRig(null);
    }
    this.avatar.setRidePose(null);
    this.mobilityListeners.forEach((cb) => cb(mode, reason));
    return true;
  }

  cycleMobilityMode(): MobilityMode {
    // Dins el Modo Foto només s'alterna entre caminar i córrer
    const next = this.isCameraMounted
      ? this.mobility === 'a_peu' ? 'corrent' : 'a_peu'
      : nextMobilityMode(this.mobility);
    this.setMobilityMode(next);
    return this.mobility;
  }

  private mobilityConfig(): MobilityConfig {
    return MOBILITY_MODES[this.mobility];
  }

  private rigFor(kind: VehicleKind): VehicleRig {
    let rig = this.vehicleRigs.get(kind);
    if (!rig) {
      rig = buildVehicle(kind);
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
    if (this.worldQuery?.isBlocked(px, pz)) {
      px = this.position.x;
      pz = this.position.z;
    }
    this.parked = { mode, x: px, y: feetY, z: pz, yaw: this.yaw };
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
    for (let i = 0; i < steps; i++) {
      const prevX = this.position.x;
      const prevZ = this.position.z;
      this.position.x = THREE.MathUtils.clamp(prevX + dx / steps, this.bounds.minX, this.bounds.maxX);
      this.position.z = THREE.MathUtils.clamp(prevZ + dz / steps, this.bounds.minZ, this.bounds.maxZ);
      const q = this.worldQuery;
      // Només bloqueja si veníem d'una zona lliure (si l'aparició cau dins un edifici, deixa sortir)
      if (q && !q.isBlocked(prevX, prevZ) && q.isBlocked(this.position.x, this.position.z)) {
        hit = true;
        if (!q.isBlocked(this.position.x, prevZ)) {
          this.position.z = prevZ;
        } else if (!q.isBlocked(prevX, this.position.z)) {
          this.position.x = prevX;
        } else {
          this.position.x = prevX;
          this.position.z = prevZ;
          break;
        }
      }
    }
    return hit;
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

    const input = this.readInput();
    const cfg = this.mobilityConfig();
    const riding = cfg.isVehicle;
    this.isCrouching = input.crouch && !riding;

    const targetEye = this.isCrouching ? CROUCH_EYE_HEIGHT : cfg.eyeHeight;
    this.currentEyeHeight = THREE.MathUtils.lerp(
      this.currentEyeHeight,
      targetEye,
      Math.min(1, deltaSec * 12)
    );
    this.thirdPersonDistance = THREE.MathUtils.lerp(
      this.thirdPersonDistance,
      cfg.thirdPersonDistance,
      Math.min(1, deltaSec * 3)
    );

    const forwardVec = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    const rightVec = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    const prevX = this.position.x;
    const prevZ = this.position.z;

    if (riding) {
      // Vehicle: W accelera, S frena / enrere, A/D giren el manillar
      const max = input.run ? cfg.sprintSpeed : cfg.speed;
      const target =
        input.forward > 0.05 ? max * input.forward : input.forward < -0.05 ? -cfg.reverseSpeed : 0;
      const braking = target < this.vehicleSpeed - 0.01 && this.vehicleSpeed > 0.2;
      const rate = braking ? (input.forward < -0.05 ? cfg.brake : cfg.brake * 0.35) : cfg.accel;
      this.vehicleSpeed += THREE.MathUtils.clamp(target - this.vehicleSpeed, -rate * deltaSec, rate * deltaSec);
      if (Math.abs(this.vehicleSpeed) < 0.02 && target === 0) this.vehicleSpeed = 0;

      this.vehicleSteer = THREE.MathUtils.lerp(this.vehicleSteer, input.strafe, Math.min(1, deltaSec * 6));
      const turnGrip = THREE.MathUtils.clamp(Math.abs(this.vehicleSpeed) / 2.5, 0.25, 1);
      this.yaw -= this.vehicleSteer * cfg.turnRate * turnGrip * deltaSec * Math.sign(this.vehicleSpeed || 1);

      const hit = this.moveWithCollisions(
        forwardVec.x * this.vehicleSpeed * deltaSec,
        forwardVec.z * this.vehicleSpeed * deltaSec
      );
      if (hit) this.vehicleSpeed *= 0.35; // xoc suau: perd la velocitat
      this.horizontalSpeed = Math.hypot(this.position.x - prevX, this.position.z - prevZ) / Math.max(deltaSec, 1e-4);

      // Inclinació a les corbes i animació (bieles i impuls del patinet)
      const leanTarget = -this.vehicleSteer * THREE.MathUtils.clamp(Math.abs(this.vehicleSpeed) / cfg.speed, 0, 1) * 0.2;
      this.vehicleLean = THREE.MathUtils.lerp(this.vehicleLean, leanTarget, Math.min(1, deltaSec * 5));
      if (this.mobility === 'bici') {
        const pedalling = input.forward > 0.05 || this.vehicleSpeed > cfg.speed * 0.98;
        const gear = 2 * Math.PI * BIKE_GEOMETRY.wheelRadius * 2.6; // metres per volta de biela
        const cadence = pedalling ? Math.max(this.vehicleSpeed, 2) / gear : 0;
        this.crankAngle = (this.crankAngle + cadence * 2 * Math.PI * deltaSec) % (2 * Math.PI);
      } else {
        const wantsKick = input.forward > 0.05 && this.vehicleSpeed < max * 0.97;
        if (wantsKick || (this.kicking && this.kickPhase > 0.02)) {
          this.kicking = true;
          this.kickPhase += deltaSec * 1.15;
          if (this.kickPhase >= 1) {
            this.kickPhase = 0;
            this.kicking = wantsKick;
          }
        } else {
          this.kicking = false;
          this.kickPhase = 0;
        }
      }
      this.queuedJump = false; // no se salta amb la bici
    } else {
      this.vehicleSpeed = 0;
      this.vehicleLean = 0;
      const speed = this.isCrouching
        ? CROUCH_SPEED
        : input.run || this.mobility === 'corrent'
          ? this.mobility === 'corrent' && input.run
            ? cfg.sprintSpeed
            : MOBILITY_MODES.a_peu.sprintSpeed
          : WALK_SPEED;

      const moveDir = new THREE.Vector3()
        .addScaledVector(forwardVec, input.forward)
        .addScaledVector(rightVec, input.strafe);
      if (moveDir.lengthSq() > 1) {
        moveDir.normalize();
      }
      this.moveWithCollisions(moveDir.x * speed * deltaSec, moveDir.z * speed * deltaSec);
      this.horizontalSpeed = moveDir.length() * speed;
    }

    this.updateHeadingBearing(this.position.x - prevX, this.position.z - prevZ, deltaSec);

    if (this.groundSampler) {
      this.groundY = this.groundSampler(this.position.x, this.position.z);
    }

    if ((input.jump || this.queuedJump) && this.isGrounded && !riding) {
      this.velocity.y = JUMP_VELOCITY;
      this.isGrounded = false;
      this.queuedJump = false;
    }

    if (!this.isGrounded) {
      this.velocity.y -= GRAVITY * deltaSec;
      this.position.y += this.velocity.y * deltaSec;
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
        kind: this.mobility === 'bici' ? 'bici' : 'patinet',
        crank: this.crankAngle,
        kickPhase: this.kickPhase,
        kicking: this.kicking,
      });
      this.avatar.update(deltaSec);
      this.activeRig?.update(deltaSec, this.vehicleSpeed, this.vehicleSteer, this.crankAngle, false);
      return;
    }
    let motion: AvatarMotion;
    if (this.isCameraMounted || (this.photoHoldSec > 0 && !moving)) motion = 'photo';
    else if (!this.isGrounded) motion = 'jump';
    else if (this.isCrouching) motion = moving ? 'crouch_walk' : 'crouch';
    else if (moving) motion = this.horizontalSpeed > WALK_SPEED + 0.5 ? 'run' : 'walk';
    else motion = PhotographerAvatar.restingMotion(this.characterCustom.pose);
    this.avatar.setMotion(motion, this.horizontalSpeed);
    this.avatar.update(deltaSec);
  }

  private syncCameraAndAvatar(): void {
    const euler = new THREE.Euler(this.pitch, this.yaw, 0, 'YXZ');
    this.camera.quaternion.setFromEuler(euler);

    const feetY = this.position.y - this.currentEyeHeight;
    const cfg = this.mobilityConfig();
    this.avatarGroup.position.set(this.position.x, feetY + cfg.feetOffset, this.position.z);
    this.avatarGroup.rotation.set(0, this.yaw, this.vehicleLean);

    // Vehicle: sota el jugador o aparcat on l'hem deixat (lleugerament recolzat)
    if (this.activeRig) {
      if (this.parked) {
        this.vehicleHolder.position.set(this.parked.x, this.parked.y, this.parked.z);
        this.vehicleHolder.rotation.set(0, this.parked.yaw, this.parked.mode === 'bici' ? 0.13 : 0.08);
        this.activeRig.update(0, 0, 0, this.crankAngle, true);
      } else {
        this.vehicleHolder.position.set(this.position.x, feetY, this.position.z);
        this.vehicleHolder.rotation.set(0, this.yaw, this.vehicleLean);
      }
    }
    // El model de Blender té animació d'ajupir-se; el procedural (mentre carrega) s'aixafa
    this.avatarGroup.scale.y = this.isCrouching && !this.avatar.isRigged ? 0.65 : 1.0;

    if (this.viewMode === 'first_person') {
      this.camera.position.copy(this.position);
    } else {
      const backDir = new THREE.Vector3(0, 0, 1).applyEuler(euler);
      const camPos = this.position
        .clone()
        .addScaledVector(backDir, this.thirdPersonDistance);
      camPos.y += THIRD_PERSON_HEIGHT_OFFSET;
      this.camera.position.copy(camPos);
    }
  }

  private updateAvatarVisibility(): void {
    this.avatarGroup.visible = this.viewMode === 'third_person';
  }

  private rebuildAvatarMesh(): void {
    this.avatar.setLook(
      this.characterCustom,
      this.gearCustom,
      this.equippedCameraTier,
      this.equippedLens
    );
  }

  private readInput(): MovementInput {
    const forward =
      (this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0) -
      (this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0) +
      this.virtualJoystick.y;

    const strafe =
      (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0) -
      (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0) +
      this.virtualJoystick.x;

    return {
      forward: THREE.MathUtils.clamp(forward, -1, 1),
      strafe: THREE.MathUtils.clamp(strafe, -1, 1),
      run: this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.isTouchRun,
      crouch: this.keys.has('KeyC') || this.keys.has('ControlLeft') || this.isTouchCrouch,
      jump: this.keys.has('Space'),
    };
  }

  private bindDesktopInputs(): void {
    window.addEventListener('keydown', (e) => {
      this.keys.add(e.code);
      if (e.code === 'KeyV' && !e.repeat) {
        this.toggleViewMode();
      }
      // X: a peu → corrent → patinet → bici
      const target = e.target as HTMLElement | null;
      const typing = !!target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName);
      if (e.code === 'KeyX' && !e.repeat && !typing) {
        this.cycleMobilityMode();
      }
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));

    window.addEventListener('mousemove', (e) => {
      if (document.pointerLockElement === null) return;
      const sensitivity = 0.0022;
      this.yaw -= e.movementX * sensitivity;
      this.pitch = THREE.MathUtils.clamp(
        this.pitch - e.movementY * sensitivity,
        -Math.PI / 2.2,
        Math.PI / 2.2
      );
    });
  }
}
