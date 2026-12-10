import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import type {
  CameraTierId,
  CharacterCustomization,
  GearCustomization,
  LensId,
} from './types';
import { buildCameraMesh, buildPhotographerAvatar, disposeObject } from './AvatarBuilder';

/**
 * Protagonista modelat a Blender (blender/build_photographer.py → public/models/photographer.glb).
 *
 * El GLB porta un esquelet amb animacions i totes les peces personalitzables com a
 * malles separades (Top_*, Hair_*, Hat_*, Glasses_*, Backpack, Tripod...). Aquí:
 *  - es clona el model per a cada instància (món i Full del personatge),
 *  - es recoloreixen els materials amb nom fix (M_Jacket, M_Pants...),
 *  - s'enganxa la càmera equipable (buildCameraMesh) a l'os «Camera» o a la mà,
 *  - es barregen les animacions (repòs, caminar, córrer, ajupir-se, foto...).
 *
 * Mentre el GLB no s'ha carregat (o si falla), es fa servir l'avatar procedural.
 * Convenció: l'avatar mira cap a -Z i té els peus a y = 0.
 */

export type AvatarMotion =
  | 'idle'
  | 'walk'
  | 'run'
  | 'crouch'
  | 'crouch_walk'
  | 'jump'
  | 'photo'
  | 'wave'
  | 'think';

const CLIP_BY_MOTION: Record<AvatarMotion, string> = {
  idle: 'Idle',
  walk: 'Walk',
  run: 'Run',
  crouch: 'Crouch',
  crouch_walk: 'CrouchWalk',
  jump: 'Jump',
  photo: 'Photo',
  wave: 'Wave',
  think: 'Think',
};

/** Velocitat (m/s) a la qual cada cicle es veu natural; s'escala amb la velocitat real. */
const NATURAL_SPEED: Partial<Record<AvatarMotion, number>> = {
  walk: 3.0,
  run: 6.5,
  crouch_walk: 1.8,
};

interface PhotographerTemplate {
  scene: THREE.Group;
  clips: THREE.AnimationClip[];
}

let templatePromise: Promise<PhotographerTemplate> | null = null;
let template: PhotographerTemplate | null = null;
const readyListeners = new Set<() => void>();

/** Comença a carregar el GLB (una sola vegada) i avisa les instàncies quan està llest. */
export function preloadPhotographerModel(
  url = import.meta.env.BASE_URL + 'models/photographer.glb'
): Promise<PhotographerTemplate> {
  if (templatePromise) return templatePromise;
  const draco = new DRACOLoader();
  draco.setDecoderPath(import.meta.env.BASE_URL + 'draco/');
  const loader = new GLTFLoader();
  loader.setDRACOLoader(draco);
  templatePromise = loader.loadAsync(url).then((gltf) => {
    template = { scene: gltf.scene, clips: gltf.animations };
    draco.dispose();
    readyListeners.forEach((cb) => cb());
    readyListeners.clear();
    return template;
  });
  templatePromise.catch((err) => {
    console.warn('[Avatar] No s\'ha pogut carregar photographer.glb; es manté l\'avatar procedural.', err);
  });
  return templatePromise;
}

const MESH_VARIANTS = [
  'Top_Jaqueta',
  'Top_Armilla',
  'Top_Dessuadora',
  'Hair_Curt',
  'Hair_Llarg',
  'Hair_Recollit',
  'Hair_Rapat',
  'Hat_Gorra',
  'Hat_BarretSol',
  'Hat_Boina',
  'Hat_Caputxa',
  'Glasses_Vista',
  'Glasses_Sol',
  'Face_Mouth',
  'Face_Smile',
  'Backpack',
  'Tripod',
  'Strap',
] as const;

const TOP_MESH: Record<CharacterCustomization['topStyle'], string> = {
  jaqueta: 'Top_Jaqueta',
  armilla: 'Top_Armilla',
  dessuadora: 'Top_Dessuadora',
};

const HAIR_MESH: Record<CharacterCustomization['hairStyle'], string> = {
  curt: 'Hair_Curt',
  llarg: 'Hair_Llarg',
  recollit: 'Hair_Recollit',
  rapat: 'Hair_Rapat',
};

const HAT_MESH: Partial<Record<CharacterCustomization['hat'], string>> = {
  gorra: 'Hat_Gorra',
  barret_sol: 'Hat_BarretSol',
  boina: 'Hat_Boina',
  caputxa: 'Hat_Caputxa',
};

const darker = (hex: string, k: number) => new THREE.Color(hex).multiplyScalar(k);

/**
 * Avatar del fotògraf/a. Omple `group` amb el model de Blender (o el procedural
 * mentre carrega) i en gestiona la personalització i les animacions.
 */
export class PhotographerAvatar {
  readonly group: THREE.Group;

  private look: {
    c: CharacterCustomization;
    gear: GearCustomization;
    tier: CameraTierId;
    lens: LensId;
  } | null = null;

  private rig: THREE.Object3D | null = null;
  private mixer: THREE.AnimationMixer | null = null;
  private readonly actions = new Map<AvatarMotion, THREE.AnimationAction>();
  private readonly meshes = new Map<string, THREE.Object3D>();
  private readonly materials = new Map<string, THREE.MeshStandardMaterial[]>();
  private cameraSocket: THREE.Object3D | null = null;
  private handSocket: THREE.Object3D | null = null;
  private readonly gearHolder = new THREE.Group();
  private motion: AvatarMotion = 'idle';
  private currentAction: THREE.AnimationAction | null = null;

  constructor(group: THREE.Group = new THREE.Group()) {
    this.group = group;
    this.group.name = 'Player_Photographer_Avatar';
    this.gearHolder.name = 'Equipped_Camera_Holder';
    if (template) this.buildRig();
    else {
      readyListeners.add(this.onTemplateReady);
      void preloadPhotographerModel().catch(() => undefined);
    }
  }

  /** Cert quan es fa servir el model amb esquelet (no el procedural). */
  get isRigged(): boolean {
    return this.rig !== null;
  }

  setLook(
    c: CharacterCustomization,
    gear: GearCustomization,
    tier: CameraTierId,
    lens: LensId
  ): void {
    this.look = { c: { ...c }, gear: { ...gear }, tier, lens };
    if (this.rig) this.applyLook();
    else buildPhotographerAvatar(c, gear, tier, lens, this.group);
  }

  /**
   * Canvia l'animació amb una transició suau. `speed` (m/s) ajusta la cadència
   * dels cicles de caminar i córrer perquè els peus no rellisquin gaire.
   */
  setMotion(motion: AvatarMotion, speed = 0): void {
    if (motion !== this.motion || !this.currentAction) {
      const prev = this.motion;
      this.motion = motion;
      this.playCurrent(motion === 'photo' || prev === 'photo' ? 0.25 : 0.18);
    }
    const natural = NATURAL_SPEED[motion];
    if (natural && this.currentAction) {
      this.currentAction.timeScale = THREE.MathUtils.clamp(speed / natural, 0.6, 1.8);
    }
  }

  getMotion(): AvatarMotion {
    return this.motion;
  }

  update(deltaSec: number): void {
    this.mixer?.update(deltaSec);
  }

  dispose(): void {
    readyListeners.delete(this.onTemplateReady);
    this.mixer?.stopAllAction();
    disposeObject(this.group);
    this.group.clear();
  }

  // ---------------------------------------------------------------------------

  private readonly onTemplateReady = (): void => {
    this.buildRig();
    if (this.look) this.applyLook();
  };

  private buildRig(): void {
    if (!template || this.rig) return;
    disposeObject(this.group);
    this.group.clear();

    const rig = cloneSkinned(template.scene);
    rig.name = 'Photographer_Rig';
    this.rig = rig;

    rig.traverse((o) => {
      const mesh = o as THREE.SkinnedMesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false; // la caixa de l'esquelet canvia amb l'animació
      // Materials propis per instància (per recolorir sense afectar els altres avatars)
      const cloneMat = (m: THREE.Material) => {
        const mm = (m as THREE.MeshStandardMaterial).clone();
        mm.flatShading = true;
        if (mm.name === 'M_LensClear') {
          mm.transparent = true;
          mm.opacity = 0.55;
          mm.depthWrite = false;
        }
        if (mm.name.startsWith('M_Hair') || mm.name.startsWith('M_Jacket')) {
          mm.side = THREE.DoubleSide; // casquets oberts (cabell, caputxa)
        }
        const list = this.materials.get(mm.name) ?? [];
        list.push(mm);
        this.materials.set(mm.name, list);
        return mm;
      };
      mesh.material = Array.isArray(mesh.material)
        ? mesh.material.map(cloneMat)
        : cloneMat(mesh.material);
    });

    // Cada peça personalitzable és un node amb el nom de l'objecte de Blender
    for (const name of MESH_VARIANTS) {
      const node = rig.getObjectByName(name);
      if (node) this.meshes.set(name, node);
    }

    // Sòcols: la càmera penja de l'os «Camera»; el mòbil va a la mà dreta.
    // (GLTFLoader treu els punts dels noms: «Hand.R» de Blender és «HandR» aquí.)
    // Es calcula una correcció perquè els objectes mantinguin l'orientació de l'avatar.
    rig.updateMatrixWorld(true);
    const rootQuat = new THREE.Quaternion();
    rig.getWorldQuaternion(rootQuat);
    const makeSocket = (boneName: string, worldPos: THREE.Vector3 | null) => {
      const bone = rig.getObjectByName(boneName);
      if (!bone) return null;
      const socket = new THREE.Group();
      socket.name = `Socket_${boneName}`;
      const boneQuat = new THREE.Quaternion();
      bone.getWorldQuaternion(boneQuat);
      socket.quaternion.copy(boneQuat.invert().multiply(rootQuat));
      if (worldPos) socket.position.copy(bone.worldToLocal(worldPos.clone()));
      bone.add(socket);
      return socket;
    };
    this.cameraSocket = makeSocket('Camera', null);
    this.handSocket = makeSocket('HandR', new THREE.Vector3(0.235, 0.82, -0.075));

    this.mixer = new THREE.AnimationMixer(rig);
    for (const [motion, clipName] of Object.entries(CLIP_BY_MOTION) as [AvatarMotion, string][]) {
      const clip = THREE.AnimationClip.findByName(template.clips, clipName);
      if (!clip) continue;
      const action = this.mixer.clipAction(clip);
      if (motion === 'jump' || motion === 'photo') {
        action.setLoop(THREE.LoopOnce, 1);
        action.clampWhenFinished = true;
      }
      this.actions.set(motion, action);
    }

    this.group.add(rig);
    this.currentAction = null;
    this.playCurrent(0);
  }

  private playCurrent(fade: number): void {
    const next = this.actions.get(this.motion) ?? this.actions.get('idle');
    if (!next || next === this.currentAction) return;
    next.reset();
    next.enabled = true;
    next.setEffectiveWeight(1);
    if (!NATURAL_SPEED[this.motion]) next.timeScale = 1;
    next.play();
    if (this.currentAction && fade > 0) {
      next.crossFadeFrom(this.currentAction, fade, false);
    } else if (this.currentAction) {
      this.currentAction.stop();
    }
    this.currentAction = next;
  }

  private applyLook(): void {
    if (!this.look || !this.rig) return;
    const { c, gear, tier, lens } = this.look;

    const visible = new Set<string>();
    visible.add(TOP_MESH[c.topStyle]);
    if (c.hat !== 'caputxa') visible.add(HAIR_MESH[c.hairStyle]);
    const hat = HAT_MESH[c.hat];
    if (hat) visible.add(hat);
    if (c.glasses === 'ulleres_vista') visible.add('Glasses_Vista');
    if (c.glasses === 'ulleres_sol') visible.add('Glasses_Sol');
    visible.add(c.pose === 'somriure' ? 'Face_Smile' : 'Face_Mouth');
    if (c.hasBackpack) {
      visible.add('Backpack');
      if (gear.accessory === 'tripode_plegat') visible.add('Tripod');
    }
    if (tier !== 'mobil_basic') visible.add('Strap');
    for (const [name, node] of this.meshes) node.visible = visible.has(name);

    const tint = (name: string, color: THREE.ColorRepresentation) => {
      for (const m of this.materials.get(name) ?? []) m.color.set(color);
    };
    tint('M_Jacket', c.jacketColor);
    tint('M_JacketDark', darker(c.jacketColor, 0.78));
    tint('M_Shirt', c.shirtColor);
    tint('M_Pants', c.pantsColor);
    tint('M_Skin', c.skinTone);
    tint('M_Hair', c.hairColor);
    tint('M_Strap', c.strapColor);
    tint('M_Backpack', c.backpackColor);
    tint('M_BackpackDark', darker(c.backpackColor, 0.75));

    // Càmera equipable (cos, objectiu, filtre i accessoris des de buildCameraMesh)
    disposeObject(this.gearHolder);
    this.gearHolder.clear();
    this.gearHolder.removeFromParent();
    const camMesh = buildCameraMesh(gear, tier, lens);
    this.gearHolder.add(camMesh);
    const socket = tier === 'mobil_basic' ? this.handSocket : this.cameraSocket;
    if (tier === 'mobil_basic') {
      // El mòbil a la mà, amb la pantalla cap al fotògraf
      camMesh.rotation.set(-0.25, 0, 0);
    }
    (socket ?? this.rig).add(this.gearHolder);

    // Posat de repòs segons el Full del personatge
    if (this.motion === 'idle' || this.motion === 'wave' || this.motion === 'think') {
      this.setMotion(PhotographerAvatar.restingMotion(c.pose));
    }
  }

  /** Animació de repòs que correspon al posat triat al Full del personatge. */
  static restingMotion(pose: CharacterCustomization['pose']): AvatarMotion {
    if (pose === 'salutacio') return 'wave';
    if (pose === 'pensatiu') return 'think';
    return 'idle';
  }
}
