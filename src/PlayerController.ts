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

const FINISH_COLORS: Record<GearCustomization['cameraFinish'], number> = {
  negre_classic: 0x0f172a,
  plata_retro: 0xcbd5e1,
  titani_pro: 0x475569,
  edicio_festimatge: 0xd97706,
};

const RING_COLORS: Record<GearCustomization['lensRing'], number> = {
  negre_mate: 0x1e293b,
  daurat: 0xf59e0b,
  vermell: 0xdc2626,
  blau_mar: 0x0284c7,
};

const LENS_LENGTH_M: Record<LensId, number> = {
  '24mm': 0.06,
  '50mm': 0.09,
  '85mm': 0.14,
  '200mm': 0.24,
};

export class PlayerController {
  public readonly position = new THREE.Vector3();
  public readonly avatarGroup = new THREE.Group();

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

  /** Connecta el terreny i les col·lisions del nivell (CalellaLoader). */
  setWorldQuery(query: WorldQuery | null): void {
    this.worldQuery = query;
    if (query) this.groundY = query.getGroundHeight(this.position.x, this.position.z);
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
      this.groundY = q.getGroundHeight(this.position.x, this.position.z);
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

    this.syncCameraAndAvatar();
  }

  private syncCameraAndAvatar(): void {
    const euler = new THREE.Euler(this.pitch, this.yaw, 0, 'YXZ');
    this.camera.quaternion.setFromEuler(euler);

    const feetY = this.position.y - this.currentEyeHeight;
    this.avatarGroup.position.set(this.position.x, feetY, this.position.z);
    this.avatarGroup.rotation.y = this.yaw;
    this.avatarGroup.scale.y = this.isCrouching ? 0.65 : 1.0;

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
    this.avatarGroup.clear();
    this.avatarGroup.name = 'Player_Photographer_Avatar';

    const c = this.characterCustom;
    const g = this.gearCustom;

    const jacketMat = new THREE.MeshStandardMaterial({ color: c.jacketColor, roughness: 0.72 });
    const pantsMat = new THREE.MeshStandardMaterial({ color: c.pantsColor, roughness: 0.85 });
    const skinMat = new THREE.MeshStandardMaterial({ color: c.skinTone, roughness: 0.6 });
    const hairMat = new THREE.MeshStandardMaterial({ color: c.hairColor, roughness: 0.8 });
    const strapMat = new THREE.MeshStandardMaterial({ color: c.strapColor, roughness: 0.75 });

    // Cames
    const legGeo = new THREE.CapsuleGeometry(0.1, 0.55, 4, 8);
    const leftLeg = new THREE.Mesh(legGeo, pantsMat);
    leftLeg.position.set(-0.12, 0.38, 0);
    leftLeg.castShadow = true;

    const rightLeg = new THREE.Mesh(legGeo, pantsMat);
    rightLeg.position.set(0.12, 0.38, 0);
    rightLeg.castShadow = true;

    // Tors (jaqueta)
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.23, 0.52, 4, 8), jacketMat);
    torso.position.y = 1.05;
    torso.castShadow = true;

    // Braços (posat salutació aixeca un braç)
    const armGeo = new THREE.CapsuleGeometry(0.075, 0.42, 4, 8);
    const leftArm = new THREE.Mesh(armGeo, jacketMat);
    leftArm.position.set(-0.3, 1.08, 0);
    leftArm.castShadow = true;

    const rightArm = new THREE.Mesh(armGeo, jacketMat);
    if (c.pose === 'salutacio') {
      rightArm.position.set(0.34, 1.4, -0.08);
      rightArm.rotation.z = -2.4;
    } else if (c.pose === 'pensatiu') {
      rightArm.position.set(0.24, 1.25, -0.2);
      rightArm.rotation.x = -0.9;
    } else {
      rightArm.position.set(0.3, 1.08, 0);
    }
    rightArm.castShadow = true;

    // Cap
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.175, 14, 14), skinMat);
    head.position.y = 1.62;
    head.castShadow = true;

    // Pentinat
    if (c.hairStyle !== 'rapat') {
      const capHair = new THREE.Mesh(
        new THREE.SphereGeometry(0.185, 12, 12, 0, Math.PI * 2, 0, Math.PI * 0.58),
        hairMat
      );
      capHair.position.y = 1.64;
      this.avatarGroup.add(capHair);

      if (c.hairStyle === 'llarg') {
        const backHair = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.28, 0.12), hairMat);
        backHair.position.set(0, 1.5, 0.13);
        this.avatarGroup.add(backHair);
      } else if (c.hairStyle === 'recollit') {
        const bun = new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 10), hairMat);
        bun.position.set(0, 1.68, 0.18);
        this.avatarGroup.add(bun);
      }
    }

    // Barret
    if (c.hat === 'gorra') {
      const crown = new THREE.Mesh(
        new THREE.SphereGeometry(0.19, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.5),
        jacketMat
      );
      crown.position.y = 1.67;
      const visor = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.02, 0.16), jacketMat);
      visor.position.set(0, 1.68, -0.18);
      this.avatarGroup.add(crown, visor);
    } else if (c.hat === 'barret_sol') {
      const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.02, 18), strapMat);
      brim.position.y = 1.72;
      const top = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 0.12, 14), strapMat);
      top.position.y = 1.78;
      this.avatarGroup.add(brim, top);
    } else if (c.hat === 'boina') {
      const beret = new THREE.Mesh(
        new THREE.CylinderGeometry(0.21, 0.19, 0.07, 16),
        new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.85 })
      );
      beret.position.set(0.02, 1.77, 0);
      beret.rotation.z = -0.12;
      this.avatarGroup.add(beret);
    }

    // Ulleres
    if (c.glasses !== 'cap') {
      const glassMat = new THREE.MeshStandardMaterial({
        color: c.glasses === 'ulleres_sol' ? 0x0f172a : 0x93c5fd,
        roughness: 0.15,
        metalness: 0.4,
      });
      const leftLens = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.045, 0.02), glassMat);
      leftLens.position.set(-0.06, 1.63, -0.17);
      const rightLens = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.045, 0.02), glassMat);
      rightLens.position.set(0.06, 1.63, -0.17);
      this.avatarGroup.add(leftLens, rightLens);
    }

    // Motxilla fotogràfica
    if (c.hasBackpack) {
      const pack = new THREE.Mesh(
        new THREE.BoxGeometry(0.32, 0.42, 0.18),
        new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.85 })
      );
      pack.position.set(0, 1.12, 0.24);
      pack.castShadow = true;
      this.avatarGroup.add(pack);

      if (g.accessory === 'tripode_plegat') {
        const tripod = new THREE.Mesh(
          new THREE.CylinderGeometry(0.025, 0.025, 0.48, 8),
          new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.6, roughness: 0.3 })
        );
        tripod.position.set(0.18, 1.12, 0.28);
        this.avatarGroup.add(tripod);
      }
    }

    // Corretja i Càmera equipada amb acabat i objectiu personalitzat
    const strap = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.014, 6, 20), strapMat);
    strap.position.set(0, 1.24, -0.02);
    strap.rotation.x = Math.PI / 2.6;

    const cameraGroup = this.buildEquippedCameraMesh();
    cameraGroup.position.set(0, 1.18, -0.27);

    this.avatarGroup.add(leftLeg, rightLeg, torso, leftArm, rightArm, head, strap, cameraGroup);
  }

  private buildEquippedCameraMesh(): THREE.Group {
    const group = new THREE.Group();
    const finishHex = FINISH_COLORS[this.gearCustom.cameraFinish];
    const bodyMat = new THREE.MeshStandardMaterial({
      color: finishHex,
      roughness: 0.35,
      metalness: this.gearCustom.cameraFinish === 'negre_classic' ? 0.2 : 0.65,
    });
    const gripMat = new THREE.MeshStandardMaterial({ color: this.gearCustom.gripColor, roughness: 0.85 });
    const ringMat = new THREE.MeshStandardMaterial({ color: RING_COLORS[this.gearCustom.lensRing], roughness: 0.3 });

    if (this.equippedCameraTier === 'mobil_basic') {
      const phone = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.14, 0.015), bodyMat);
      group.add(phone);
      return group;
    }

    const isReflex = this.equippedCameraTier === 'reflex_mirrorless';
    const bodyWidth = isReflex ? 0.18 : 0.14;
    const bodyHeight = isReflex ? 0.12 : 0.09;
    const body = new THREE.Mesh(new THREE.BoxGeometry(bodyWidth, bodyHeight, 0.08), bodyMat);
    group.add(body);

    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.04, bodyHeight, 0.09), gripMat);
    grip.position.x = -bodyWidth / 2 + 0.02;
    group.add(grip);

    // Objectiu amb longitud real segons focal
    const lensLen = LENS_LENGTH_M[this.equippedLens];
    const barrel = new THREE.Mesh(
      new THREE.CylinderGeometry(0.042, 0.042, lensLen, 14),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.4, metalness: 0.4 })
    );
    barrel.rotation.x = Math.PI / 2;
    barrel.position.z = -0.04 - lensLen / 2;
    group.add(barrel);

    const accentRing = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.044, 0.014, 14), ringMat);
    accentRing.rotation.x = Math.PI / 2;
    accentRing.position.z = -0.04 - lensLen * 0.72;
    group.add(accentRing);

    if (this.gearCustom.accessory === 'para_sol') {
      const hood = new THREE.Mesh(
        new THREE.CylinderGeometry(0.056, 0.044, 0.045, 14, 1, true),
        new THREE.MeshStandardMaterial({ color: 0x09090b, side: THREE.DoubleSide })
      );
      hood.rotation.x = Math.PI / 2;
      hood.position.z = -0.04 - lensLen - 0.02;
      group.add(hood);
    } else if (this.gearCustom.accessory === 'flash_extern') {
      const flash = new THREE.Mesh(
        new THREE.BoxGeometry(0.065, 0.055, 0.05),
        new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.4 })
      );
      flash.position.set(0, bodyHeight / 2 + 0.03, 0);
      group.add(flash);
    }

    return group;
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
