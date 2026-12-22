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
import { BIKE_GEOMETRY, SCOOTER_GEOMETRY } from './mobility/VehicleModels';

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

/**
 * Postura sobre un vehicle. S'aplica damunt de l'animació de repòs (respiració):
 * cames per cinemàtica inversa als pedals (bici) o a la plataforma (patinet) i mans al manillar.
 */
export interface RidePose {
  kind: 'bici' | 'patinet';
  /** Angle de les bieles (rad); 0 = pedal dret amunt. */
  crank: number;
  /** Fase de l'impuls amb el peu (patinet), 0..1. */
  kickPhase: number;
  /** Cert mentre el patinet s'impulsa. */
  kicking: boolean;
}

const RIDE_BONES = [
  'Spine', 'Chest', 'Neck', 'Head',
  'UpperArmR', 'UpperArmL', 'LowerArmR', 'LowerArmL', 'HandR', 'HandL',
  'UpperLegR', 'UpperLegL', 'LowerLegR', 'LowerLegL', 'FootR', 'FootL',
] as const;
type RideBone = (typeof RIDE_BONES)[number];

/** Llargades de l'esquelet (blender/build_photographer.py). */
const THIGH = 0.92 - 0.51;
const SHIN = 0.51 - 0.09;
const HIP_Y = 0.92;
const X_AXIS = new THREE.Vector3(1, 0, 0);

/**
 * Cinemàtica inversa de dos segments en el pla sagital. Retorna els angles (rad) del
 * segment superior (endavant positiu des de la vertical cap avall) i del doblec.
 */
function twoBoneIk(
  forward: number,
  down: number,
  l1: number,
  l2: number
): { upper: number; bend: number } {
  const d = THREE.MathUtils.clamp(Math.hypot(forward, down), Math.abs(l1 - l2) + 0.01, l1 + l2 - 0.002);
  const aim = Math.atan2(forward, down);
  const a = Math.acos(THREE.MathUtils.clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1));
  const inner = Math.acos(THREE.MathUtils.clamp((l1 * l1 + l2 * l2 - d * d) / (2 * l1 * l2), -1, 1));
  return { upper: aim + a, bend: Math.PI - inner };
}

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
  /** Detalls de la variant femenina, enganxats a l'os Chest perquè segueixin l'animació. */
  private readonly genderDetails = new THREE.Group();
  private readonly genderHipDetails = new THREE.Group();
  private walkPhase = 0;
  private motion: AvatarMotion = 'idle';
  private currentAction: THREE.AnimationAction | null = null;
  private ridePose: RidePose | null = null;
  private readonly rideBones = new Map<RideBone, { bone: THREE.Object3D; rest: THREE.Quaternion }>();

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
      const genderCadence = this.look?.c.gender === 'femeni' && (motion === 'walk' || motion === 'run') ? 1.12 : 1;
      this.currentAction.timeScale = THREE.MathUtils.clamp((speed / natural) * genderCadence, 0.6, 1.8);
    }
  }

  getMotion(): AvatarMotion {
    return this.motion;
  }

  update(deltaSec: number): void {
    this.mixer?.update(deltaSec);
    this.updateGenderWalkPose(deltaSec);
    if (this.ridePose && this.rideBones.size > 0) this.applyRidePose(this.ridePose);
  }

  /** Posa el personatge damunt la bici o el patinet (null per baixar). */
  setRidePose(pose: RidePose | null): void {
    this.ridePose = pose ? { ...pose } : null;
    if (!pose && this.rig) this.rig.position.y = 0;
  }

  private applyRidePose(p: RidePose): void {
    const deg = THREE.MathUtils.radToDeg;
    const e = new THREE.Euler();
    const q = new THREE.Quaternion();
    const set = (name: RideBone, rx: number, ry = 0, rz = 0) => {
      const b = this.rideBones.get(name);
      if (!b) return;
      e.set(THREE.MathUtils.degToRad(rx), THREE.MathUtils.degToRad(ry), THREE.MathUtils.degToRad(rz), 'XYZ');
      b.bone.quaternion.copy(b.rest).multiply(q.setFromEuler(e));
    };
    const leg = (side: 'R' | 'L', forward: number, down: number, toe = 0) => {
      const ik = twoBoneIk(forward, down, THIGH, SHIN);
      set(`UpperLeg${side}`, deg(ik.upper));
      set(`LowerLeg${side}`, -deg(ik.bend));
      set(`Foot${side}`, -deg(ik.upper - ik.bend) + toe);
    };

    let lean: number; // inclinació del tronc endavant (graus)
    let grip: { x: number; y: number; z: number };
    if (p.kind === 'bici') {
      const G = BIKE_GEOMETRY;
      lean = 24;
      grip = G.grip;
      if (this.rig) this.rig.position.y = 0;
      for (const [side, off] of [['R', 0], ['L', Math.PI]] as const) {
        const a = p.crank + off;
        const fwd = G.crankForward + Math.sin(a) * G.crankLength;
        const down = G.crankDown - Math.cos(a) * G.crankLength - 0.08; // turmell sobre el pedal
        leg(side, fwd, down, 8 * Math.sin(a));
      }
    } else {
      const G = SCOOTER_GEOMETRY;
      lean = 8;
      // Els peus són a sobre de la plataforma: el manillar queda més baix respecte a l'avatar
      grip = { x: G.grip.x, y: G.grip.y - G.deckHeight, z: G.grip.z };
      const stand = HIP_Y - 0.09;
      // En empènyer, el genoll de suport es doblega i el cos baixa perquè el peu arribi a terra
      const t = p.kicking ? p.kickPhase : 0;
      const dip = p.kicking && t < 0.45 ? 0.11 * Math.sin((Math.PI * t) / 0.45) : 0;
      if (this.rig) this.rig.position.y = -dip;
      leg('L', 0.04, stand - 0.03 - dip);
      if (p.kicking) {
        // Impuls: el peu dret baixa a terra, empeny enrere i torna enlaire
        let fwd: number;
        let down: number;
        if (t < 0.45) {
          const k = t / 0.45;
          fwd = THREE.MathUtils.lerp(0.12, -0.42, k);
          down = stand + G.deckHeight - dip;
        } else {
          const k = (t - 0.45) / 0.55;
          fwd = THREE.MathUtils.lerp(-0.42, 0.12, k);
          down = stand + G.deckHeight - 0.2 * Math.sin(Math.PI * k);
        }
        leg('R', fwd, down, t < 0.45 ? 15 : 0);
      } else {
        leg('R', -0.06, stand - 0.03);
      }
    }

    set('Spine', -lean * 0.6);
    set('Chest', -lean * 0.4);
    set('Neck', lean * 0.55);
    set('Head', lean * 0.3);

    // Braços: postura inicial (colze doblegat) i CCD fins que el canell arriba al puny
    for (const [side, sx, sz] of [['R', 1, -1], ['L', -1, 1]] as const) {
      set(`UpperArm${side}`, 35, 0, sz * 4);
      set(`LowerArm${side}`, 55);
      set(`Hand${side}`, -12);
      // El canell queda una mica per darrere i per sobre del centre del puny
      this.reachTarget.set(sx * grip.x, grip.y + 0.02, grip.z + 0.05);
      this.solveArmCcd(side, this.reachTarget);
    }
  }

  private readonly reachTarget = new THREE.Vector3();
  private readonly ccd = {
    joint: new THREE.Vector3(),
    end: new THREE.Vector3(),
    goal: new THREE.Vector3(),
    axis: new THREE.Vector3(),
    a: new THREE.Vector3(),
    b: new THREE.Vector3(),
    q: new THREE.Quaternion(),
    m: new THREE.Matrix4(),
  };

  /**
   * CCD de dues articulacions (espatlla i colze) que només giren al voltant del seu
   * eix X local, com les animacions de Blender. `targetLocal` és a l'espai de l'avatar.
   */
  private solveArmCcd(side: 'R' | 'L', targetLocal: THREE.Vector3): void {
    const upper = this.rideBones.get(`UpperArm${side}`)?.bone;
    const lower = this.rideBones.get(`LowerArm${side}`)?.bone;
    const hand = this.rideBones.get(`Hand${side}`)?.bone;
    if (!upper || !lower || !hand) return;
    const c = this.ccd;
    this.group.updateMatrixWorld(true);
    c.goal.copy(targetLocal);
    this.group.localToWorld(c.goal);
    for (let iter = 0; iter < 6; iter++) {
      for (const joint of [lower, upper]) {
        joint.getWorldPosition(c.joint);
        hand.getWorldPosition(c.end);
        c.axis.setFromMatrixColumn(joint.matrixWorld, 0).normalize();
        c.a.subVectors(c.end, c.joint).projectOnPlane(c.axis);
        c.b.subVectors(c.goal, c.joint).projectOnPlane(c.axis);
        if (c.a.lengthSq() < 1e-6 || c.b.lengthSq() < 1e-6) continue;
        let angle = c.a.angleTo(c.b);
        if (c.a.clone().cross(c.b).dot(c.axis) < 0) angle = -angle;
        joint.quaternion.multiply(c.q.setFromAxisAngle(X_AXIS, angle));
        joint.updateMatrixWorld(true);
      }
      hand.getWorldPosition(c.end);
      if (c.end.distanceToSquared(c.goal) < 1e-4) break;
    }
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

    for (const name of RIDE_BONES) {
      const bone = rig.getObjectByName(name);
      if (bone) this.rideBones.set(name, { bone, rest: bone.quaternion.clone() });
    }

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

  /**
   * El GLB comparteix cos i animacions, però la variant femenina afegeix un
   * volum de tors enganxat a Chest i una cadència de passa pròpia.
   */
  private rebuildGenderDetails(c: CharacterCustomization): void {
    disposeObject(this.genderDetails);
    this.genderDetails.clear();
    this.genderDetails.removeFromParent();
    disposeObject(this.genderHipDetails);
    this.genderHipDetails.clear();
    this.genderHipDetails.removeFromParent();
    if (c.gender !== 'femeni' || !this.rig) return;

    const chestBone = this.rig.getObjectByName('Chest') ?? this.rig;
    const hipsBone = this.rig.getObjectByName('Hips') ?? this.rig;
    this.rig.updateMatrixWorld(true);
    const chestMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(c.jacketColor).lerp(new THREE.Color('#ffffff'), 0.08),
      roughness: 0.72,
      flatShading: true,
    });
    this.genderDetails.name = 'Gender_Femeni_Pit';
    for (const x of [-0.105, 0.105]) {
      const chest = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6), chestMat);
      chest.name = `Gender_Femeni_Pit_${x < 0 ? 'L' : 'R'}`;
      chest.scale.set(0.95, 0.78, 0.70);
      chest.position.copy(chestBone.worldToLocal(new THREE.Vector3(x, 1.18, -0.29)));
      chest.castShadow = true;
      chest.receiveShadow = true;
      this.genderDetails.add(chest);
    }
    chestBone.add(this.genderDetails);

    const hipMat = new THREE.MeshStandardMaterial({ color: c.pantsColor, roughness: 0.88, flatShading: true });
    const hips = new THREE.Mesh(new THREE.CapsuleGeometry(0.255, 0.18, 2, 8), hipMat);
    hips.name = 'Gender_Femeni_Malucs';
    hips.scale.set(1.08, 0.56, 0.78);
    hips.position.copy(hipsBone.worldToLocal(new THREE.Vector3(0, 0.86, 0.025)));
    hips.castShadow = true;
    hips.receiveShadow = true;
    this.genderHipDetails.add(hips);
    hipsBone.add(this.genderHipDetails);
  }


  private updateGenderWalkPose(deltaSec: number): void {
    if (!this.rig || (this.motion !== 'walk' && this.motion !== 'run')) return;
    this.walkPhase += deltaSec * (this.motion === 'run' ? 12 : 8);
    const gender = this.look?.c.gender ?? 'neutre';
    const sway = gender === 'femeni' ? 0.055 : gender === 'masculi' ? 0.018 : 0.03;
    const spine = this.rideBones.get('Spine')?.bone;
    const chest = this.rideBones.get('Chest')?.bone;
    if (spine) spine.rotateZ(Math.sin(this.walkPhase) * sway);
    if (chest) chest.rotateY(gender === 'femeni' ? Math.sin(this.walkPhase * 0.5) * 0.018 : 0);
  }

  private applyLook(): void {
    if (!this.look || !this.rig) return;
    const { c, gear, tier, lens } = this.look;

    // El GLB comparteix rig i animacions, però mostra una variant corporal clara
    // segons el perfil seleccionat al full del personatge.
    const variantScale: Record<CharacterCustomization['gender'], THREE.Vector3> = {
      masculi: new THREE.Vector3(1.06, 1.02, 1.04),
      femeni: new THREE.Vector3(0.94, 1.0, 0.96),
      neutre: new THREE.Vector3(1, 1, 1),
    };
    this.rig.scale.copy(variantScale[c.gender] ?? variantScale.neutre);
    this.rig.userData.modelVariant = `photographer_${c.gender}`;
    this.rebuildGenderDetails(c);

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
