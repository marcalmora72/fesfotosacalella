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

export interface MovementInput {
  forward: number; // -1..1
  strafe: number; // -1..1
  run: boolean;
  crouch: boolean;
  jump: boolean;
}

const STAND_EYE_HEIGHT = 1.68;
const CROUCH_EYE_HEIGHT = 0.92;
const WALK_SPEED = 4.5; // m/s
const RUN_SPEED = 8.5; // m/s
const CROUCH_SPEED = 2.4; // m/s
const JUMP_VELOCITY = 5.4; // m/s
const GRAVITY = 15.0; // m/s²
const THIRD_PERSON_DISTANCE = 3.6;
const THIRD_PERSON_HEIGHT_OFFSET = 0.55;

export class PlayerController {
  public readonly position = new THREE.Vector3();
  public readonly avatarGroup = new THREE.Group();
  private readonly avatar = new PhotographerAvatar(this.avatarGroup);
  private horizontalSpeed = 0;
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
      this.viewModeBeforeMount = this.viewMode;
      this.viewMode = 'first_person';
    } else {
      this.viewMode = this.viewModeBeforeMount;
      // En tornar a tercera persona es veu com abaixa la càmera
      this.photoHoldSec = 0.6;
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
    this.yaw = yawRad;
    this.pitch = 0;
    this.isGrounded = true;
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
    this.isCrouching = input.crouch;

    const targetEye = this.isCrouching ? CROUCH_EYE_HEIGHT : STAND_EYE_HEIGHT;
    this.currentEyeHeight = THREE.MathUtils.lerp(
      this.currentEyeHeight,
      targetEye,
      Math.min(1, deltaSec * 12)
    );

    const speed = this.isCrouching
      ? CROUCH_SPEED
      : input.run
        ? RUN_SPEED
        : WALK_SPEED;

    const forwardVec = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    const rightVec = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));

    const moveDir = new THREE.Vector3()
      .addScaledVector(forwardVec, input.forward)
      .addScaledVector(rightVec, input.strafe);

    if (moveDir.lengthSq() > 1) {
      moveDir.normalize();
    }

    const prevX = this.position.x;
    const prevZ = this.position.z;
    this.position.x += moveDir.x * speed * deltaSec;
    this.position.z += moveDir.z * speed * deltaSec;
    this.horizontalSpeed = moveDir.length() * speed;

    this.position.x = THREE.MathUtils.clamp(this.position.x, this.bounds.minX, this.bounds.maxX);
    this.position.z = THREE.MathUtils.clamp(this.position.z, this.bounds.minZ, this.bounds.maxZ);

    if (this.worldQuery) {
      const q = this.worldQuery;
      // Només bloqueja si veníem d'una zona lliure (si l'aparició cau dins un edifici, deixa sortir)
      if (!q.isBlocked(prevX, prevZ) && q.isBlocked(this.position.x, this.position.z)) {
        if (!q.isBlocked(this.position.x, prevZ)) {
          this.position.z = prevZ;
        } else if (!q.isBlocked(prevX, this.position.z)) {
          this.position.x = prevX;
        } else {
          this.position.x = prevX;
          this.position.z = prevZ;
        }
      }
    }

    if (this.groundSampler) {
      this.groundY = this.groundSampler(this.position.x, this.position.z);
    }

    if ((input.jump || this.queuedJump) && this.isGrounded) {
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

    this.updateAvatarAnimation(deltaSec);
    this.syncCameraAndAvatar();
  }

  private updateAvatarAnimation(deltaSec: number): void {
    this.photoHoldSec = Math.max(0, this.photoHoldSec - deltaSec);
    const moving = this.horizontalSpeed > 0.3;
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
    this.avatarGroup.position.set(this.position.x, feetY, this.position.z);
    this.avatarGroup.rotation.y = this.yaw;
    // El model de Blender té animació d'ajupir-se; el procedural (mentre carrega) s'aixafa
    this.avatarGroup.scale.y = this.isCrouching && !this.avatar.isRigged ? 0.65 : 1.0;

    if (this.viewMode === 'first_person') {
      this.camera.position.copy(this.position);
    } else {
      const backDir = new THREE.Vector3(0, 0, 1).applyEuler(euler);
      const camPos = this.position
        .clone()
        .addScaledVector(backDir, THIRD_PERSON_DISTANCE);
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
