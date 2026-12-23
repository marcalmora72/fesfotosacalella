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
import { buildPhotographerAvatar, disposeObject } from './AvatarBuilder';
import { buildCameraMesh } from './CameraModels';
import type { VehicleSetup } from './types';
import { BIKE_GEOMETRY, SCOOTER_GEOMETRY, SKATE_GEOMETRY } from './mobility/VehicleModels';
import { REVEAL_TUNING, RevealGlow, type RevealAnchor } from './rewards/RevealGlow';
import { RELAXED_ARM, SELFIE_TUNING, type ArmTarget, type BodyPose } from './selfie/SelfieMode';

/**
 * Protagonista modelat a Blender (blender/build_photographer.py → public/models/photographer.glb).
 *
 * El GLB porta un esquelet amb animacions i totes les peces personalitzables com a
 * malles separades (Top_*, Hair_*, Hat_*, Glasses_*, Backpack, Tripod...). Aquí:
 *  - es clona el model per a cada instància (món i Full del personatge),
 *  - es tria el cos segons la identitat: les peces amb sufix _m, _f i _n són el mateix patró
 *    ajustat a noi, noia i neutre,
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
  | 'hold'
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
  hold: 'Hold',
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
  model: VehicleSetup['model'];
  /** Angle de les bieles (rad); 0 = pedal dret amunt. */
  crank: number;
  /** Fase de l'impuls amb el peu (patinet), 0..1. */
  kickPhase: number;
  /** Cert mentre el patinet s'impulsa. */
  kicking: boolean;
  /** Manillar, -1 (esquerra) a 1 (dreta). */
  steer: number;
  /** Inclinació del vehicle (rad): el tronc acompanya el revolt. */
  lean: number;
}

/** Postura davant d'una càmera (selfie o vianant que posa). S'aplica damunt de l'animació de repòs, com la dels vehicles. */
export interface PosedBody {
  pose: BodyPose;
  /** Braç de la banda de la vora del quadre (la dreta del protagonista és l'esquerra de la foto). */
  outerArm: 'R' | 'L';
  /** On és la càmera, a l'espai del personatge (mira cap a -Z). */
  camera: THREE.Vector3;
  /** El braç que no fa el gest aguanta el mòbil (selfie) o cau al costat. */
  holdsPhone: boolean;
}

/** Segons que triga a passar de l'animació de peu a la postura de conducció, i a l'inrevés. */
const RIDE_BLEND_SEC = 0.3;
/** Patinet: malucs i peus girats de costat (rad) damunt la plataforma; les espatlles miren endavant. */
const SCOOTER_STANCE = 0.5;
/** Monopatí: gairebé de costat (rad), i obertura de cada cama (graus) cap a les puntes de la taula. */
const SKATE_STANCE = 1.2;
const SKATE_LEG_OPEN = 12;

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
const SHOULDER_X = 0.225;
const SHOULDER_Y = 1.41;
const UPPER_ARM = 1.41 - 1.13;
const FOREARM = 1.13 - 0.88;
/** Alçada dels ulls del model a escala 1 (m). */
const FACE_HEIGHT = 1.64;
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

/** Objectiu d'un braç a l'espai del protagonista (x = dreta, y = amunt, -z = endavant). */
interface ArmVectors {
  hand: THREE.Vector3;
  elbow: THREE.Vector3;
  fingers: THREE.Vector3;
  palm: THREE.Vector3;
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

/** Peces del model: les que no tenen sufix de cos (cabells, barrets, sabates...) són comunes. */
const PART_NAME = /^(Head|Hands|Face|Top|Pants|Shoes|Hair|Hat|Glasses|Bag|Tripod|Strap)(_|$)/;

type Gender = CharacterCustomization['gender'];
const BODY_SUFFIX: Record<Gender, string> = { masculi: '_m', femeni: '_f', neutre: '_n' };
const BODY_SCALE: Record<Gender, number> = { masculi: 1.02, femeni: 0.97, neutre: 1 };

const TOP_MESH: Record<CharacterCustomization['topStyle'], string> = {
  explorador: 'Top_Explorador',
  armilla: 'Top_Armilla',
  parca: 'Top_Parca',
  jaqueta: 'Top_Jaqueta',
  dessuadora: 'Top_Dessuadora',
};

const PANTS_MESH: Record<CharacterCustomization['pantsStyle'], string> = {
  cargo: 'Pants_Cargo',
  curts: 'Pants_Curts',
  llargs: 'Pants_Llargs',
};

const SHOES_MESH: Record<CharacterCustomization['shoes'], string> = {
  botes: 'Shoes_Botes',
  vambes: 'Shoes_Vambes',
};

const BAG_MESH: Partial<Record<CharacterCustomization['bag'], string>> = {
  trekking: 'Bag_Trekking',
  bandolera: 'Bag_Bandolera',
  sac: 'Bag_Sac',
};

const HAIR_MESH: Record<CharacterCustomization['hairStyle'], string> = {
  curt: 'Hair_Curt',
  llarg: 'Hair_Llarg',
  recollit: 'Hair_Recollit',
  rapat: 'Hair_Rapat',
  cua: 'Hair_Cua',
  trena: 'Hair_Trena',
};

const HAT_MESH: Partial<Record<CharacterCustomization['hat'], string>> = {
  gorra: 'Hat_Gorra',
  gorra_girada: 'Hat_GorraGirada',
  gorra_bicolor: 'Hat_GorraBicolor',
  gorra_plana: 'Hat_GorraPlana',
  beanie: 'Hat_Beanie',
  barret_sol: 'Hat_BarretSol',
  boina: 'Hat_Boina',
  caputxa: 'Hat_Caputxa',
};

/** Peces petites i brillants que es veuen millor sense cares planes. */
const SMOOTH_MATERIALS = /^M_(Eye|EyeWhite|EyeLight|Iris|Mouth|MouthIn|LensClear|LensSun)$/;
/** Diferència de to entre cares veïnes (±), com el facetat pintat de les làmines. */
const FACET_CONTRAST = 0.07;
/** A la pell, molt més suau: la cara ha de llegir-se neta. */
const SKIN_FACET_CONTRAST = 0.018;

/**
 * Acabat facetat: ombrejat pla i un matís una mica diferent a cada triangle. El to surt del
 * número del vèrtex, de manera que no pesa gens al fitxer i no tremola amb l'animació.
 */
function applyFacetedFinish(mat: THREE.MeshStandardMaterial): void {
  const contrast = mat.name === 'M_Skin' ? SKIN_FACET_CONTRAST : FACET_CONTRAST;
  mat.flatShading = true;
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nflat out float vFacet;')
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvFacet = fract(sin(float(gl_VertexID % 4096) * 12.9898) * 43758.5453);'
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nflat in float vFacet;')
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>\ndiffuseColor.rgb *= 1.0 + (vFacet - 0.5) * ${(contrast * 2).toFixed(3)};`
      );
  };
  mat.customProgramCacheKey = () => `ffc_faceted_avatar_${contrast}`;
}

/** Animacions de repòs: es reinicien si canvia el posat al Full del personatge. */
const RESTING: ReadonlySet<AvatarMotion> = new Set(['idle', 'hold', 'wave', 'think']);

const prefersReducedMotion = (): boolean => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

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
  private walkPhase = 0;
  private motion: AvatarMotion = 'idle';
  private currentAction: THREE.AnimationAction | null = null;
  private ridePose: RidePose | null = null;
  private posed: PosedBody | null = null;
  private posedTime = 0;
  private readonly posedArms: Record<'R' | 'L', ArmVectors | null> = { R: null, L: null };
  /** Orientació dels ossos dels braços en repòs, a l'espai del protagonista. */
  private readonly armRest = new Map<RideBone, THREE.Quaternion>();
  /** Pes de la postura de conducció (0 a peu, 1 muntat del tot). */
  private rideWeight = 0;
  private steps = 0;
  private lastStepHalf = -1;
  private riding = false;
  private readonly rideFrom = new Map<RideBone, THREE.Quaternion>();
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
  setMotion(requested: AvatarMotion, speed = 0): void {
    // Amb el mòbil no hi ha càmera per aguantar amb les dues mans
    const motion = requested === 'hold' && this.look?.tier === 'mobil_basic' ? 'idle' : requested;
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

  private glow: RevealGlow | null = null;
  private reveal: { anchor: RevealAnchor; t: number } | null = null;
  private revealTurn = 0;

  /**
   * Estrena d'una peça: llum daurada, la càmera creix fins a la mida real i, si el personatge està
   * quiet, es gira un moment per ensenyar-la. Si camina o va en bici, no s'atura ni es gira.
   */
  playReveal(anchor: RevealAnchor): void {
    this.glow ??= new RevealGlow();
    this.group.add(this.glow.group);
    this.reveal = { anchor, t: 0 };
  }

  cancelReveal(): void {
    this.reveal = null;
    this.glow?.hide();
    this.gearHolder.scale.setScalar(1);
    this.revealTurn = 0;
    if (this.rig) this.rig.rotation.y = 0;
  }

  /** Cert mentre ensenya una càmera nova: el posat és amb la càmera a les mans. */
  isShowingCamera(): boolean {
    return this.reveal?.anchor === 'camera' && this.reveal.t < REVEAL_TUNING.turnBackSec;
  }

  private updateReveal(deltaSec: number): void {
    const r = this.reveal;
    if (r) r.t += deltaSec;
    const still = RESTING.has(this.motion) && !this.ridePose;
    const show = !!r && r.anchor !== 'back' && still && r.t < REVEAL_TUNING.turnBackSec && !prefersReducedMotion();
    if (this.rig && (show || this.revealTurn !== 0)) {
      this.revealTurn += ((show ? REVEAL_TUNING.turnRad : 0) - this.revealTurn) * (1 - Math.exp(-deltaSec * 9));
      if (!show && Math.abs(this.revealTurn) < 0.01) this.revealTurn = 0;
      this.rig.rotation.y = this.revealTurn;
    }
    if (!r || !this.glow) return;
    if (r.t >= REVEAL_TUNING.durationSec) {
      this.reveal = null;
      this.glow.hide();
      this.gearHolder.scale.setScalar(1);
      return;
    }
    const at = this.glow.group.position;
    if (r.anchor === 'camera') {
      const p = Math.min(1, r.t / REVEAL_TUNING.popSec);
      // Creix, passa una mica de la mida i s'hi queda
      this.gearHolder.scale.setScalar(Math.max(0.01, 1 + 2.2 * (p - 1) ** 3 + 1.2 * (p - 1) ** 2));
      this.gearHolder.getWorldPosition(at);
      this.group.worldToLocal(at);
    } else if (r.anchor === 'head') at.set(0, 1.66, 0);
    else at.set(0, 1.2, 0.2);
    this.glow.set(r.t / REVEAL_TUNING.durationSec, r.anchor === 'camera' ? 0.95 : 1.1);
  }

  /** Passes comptades des de l'inici: una cada cop que un peu toca a terra (dues per cicle). */
  getSteps(): number {
    return this.steps;
  }

  private countSteps(): void {
    const cyclic = this.motion === 'walk' || this.motion === 'run' || this.motion === 'crouch_walk';
    if (this.riding || !cyclic || !this.currentAction) {
      this.lastStepHalf = -1;
      return;
    }
    const half = Math.floor((this.currentAction.time / this.currentAction.getClip().duration) * 2) % 2;
    if (half !== this.lastStepHalf) this.steps++;
    this.lastStepHalf = half;
  }

  update(deltaSec: number): void {
    this.mixer?.update(deltaSec);
    this.updateReveal(deltaSec);
    this.countSteps();
    this.updateGenderWalkPose(deltaSec);
    this.updateRidePose(deltaSec);
    if (this.posed && this.rideBones.size > 0) this.applyBodyPose(this.posed, deltaSec);
  }

  /** Alçada de la cara (m) sobre els peus. */
  get faceHeight(): number {
    return FACE_HEIGHT * (this.rig?.scale.y ?? 1);
  }

  /** Posa el personatge davant d'una càmera (null per tornar a la postura normal). */
  setPosed(body: PosedBody | null): void {
    const changed = body?.pose !== this.posed?.pose;
    if (!body && this.posed) {
      for (const { bone, rest } of this.rideBones.values()) bone.quaternion.copy(rest);
      this.posedArms.R = null;
      this.posedArms.L = null;
    }
    this.posed = body;
    if (changed) {
      this.posedTime = 0;
      this.syncFace();
      // El mòbil és la càmera que fa la foto: no es pot veure a la mà.
      this.gearHolder.visible = !body;
    }
  }

  private syncFace(): void {
    if (!this.look) return;
    const pose = this.posed?.pose;
    const mouth = pose ? pose.mouth : this.look.c.pose === 'somriure' ? 'somriure' : 'neutra';
    const eyesClosed = pose?.eyesClosed ?? false;
    const suffix = BODY_SUFFIX[this.look.c.gender];
    const parts = [
      ['Face_Mouth', mouth === 'neutra'],
      ['Face_Smile', mouth === 'somriure'],
      ['Face_Laugh', mouth === 'rialla'],
      ['Face_Eyes', !eyesClosed],
      ['Face_EyesClosed', eyesClosed],
    ] as const;
    for (const [name, on] of parts) {
      for (const part of [name, name + suffix]) {
        const node = this.meshes.get(part);
        if (node) node.visible = on;
      }
    }
  }

  private applyBodyPose(s: PosedBody, deltaSec: number): void {
    const { pose } = s;
    this.posedTime += deltaSec;
    const rad = THREE.MathUtils.degToRad;
    const e = new THREE.Euler();
    const q = new THREE.Quaternion();
    const set = (name: RideBone, rx: number, ry = 0, rz = 0) => {
      const b = this.rideBones.get(name);
      if (b) b.bone.quaternion.copy(b.rest).multiply(q.setFromEuler(e.set(rx, ry, rz, 'XYZ')));
    };
    // La cara mira la càmera: amunt si és més alta, avall si és més baixa.
    const lift = Math.atan2(s.camera.y - this.faceHeight, Math.hypot(s.camera.x, s.camera.z));
    const outerSign = s.outerArm === 'R' ? 1 : -1;
    const breath = Math.sin(this.posedTime * 1.8);
    set('Spine', rad(0.6) * breath);
    set('Chest', lift * 0.15);
    set('Neck', lift * 0.35);
    set('Head', lift * 0.5, 0, rad(pose.headTiltDeg) * outerSign);

    const gesture = pose.gestureArm === 'fora' ? s.outerArm : s.outerArm === 'R' ? 'L' : 'R';
    for (const side of ['R', 'L'] as const) {
      const target =
        pose.propped || side === gesture
          ? this.toArmVectors(pose.arm(this.posedTime), side)
          : s.holdsPhone
            ? this.phoneArm(s.camera, side)
            : this.toArmVectors(pose.otherArm?.(this.posedTime) ?? RELAXED_ARM, side);
      const current = this.posedArms[side];
      if (!current) {
        this.posedArms[side] = target;
      } else {
        // El gest es mou tot sol; el suavitzat només es nota en canviar de posa.
        const k = 1 - Math.exp(-deltaSec * SELFIE_TUNING.blendRate * 2);
        for (const key of ['hand', 'elbow', 'fingers', 'palm'] as const) current[key].lerp(target[key], k);
      }
      this.poseArm(side, this.posedArms[side]!);
    }
  }

  private toArmVectors(t: ArmTarget, side: 'R' | 'L'): ArmVectors {
    const sx = side === 'R' ? 1 : -1;
    const v = (a: readonly [number, number, number]) => new THREE.Vector3(sx * a[0], a[1], -a[2]);
    return { hand: v(t.hand), elbow: v(t.elbow), fingers: v(t.fingers), palm: v(t.palm) };
  }

  /** Braç estirat cap al mòbil: la mà surt del quadre per sota, perquè no es vegi buida. */
  private phoneArm(camera: THREE.Vector3, side: 'R' | 'L'): ArmVectors {
    const sx = side === 'R' ? 1 : -1;
    const hand = new THREE.Vector3(camera.x + sx * 0.12, camera.y - 0.62, camera.z);
    const shoulder = new THREE.Vector3(sx * SHOULDER_X, SHOULDER_Y, 0);
    return {
      hand,
      elbow: new THREE.Vector3(sx * 0.45, 0.95, -0.1),
      fingers: hand.clone().sub(shoulder).normalize(),
      palm: new THREE.Vector3(-sx, 0, 0),
    };
  }

  /** Col·loca espatlla, colze i mà d'un braç perquè la mà arribi a l'objectiu (IK de dos ossos). */
  private poseArm(side: 'R' | 'L', t: ArmVectors): void {
    const upper = this.rideBones.get(`UpperArm${side}`)?.bone;
    const lower = this.rideBones.get(`LowerArm${side}`)?.bone;
    const hand = this.rideBones.get(`Hand${side}`)?.bone;
    if (!upper || !lower || !hand) return;
    const scale = this.rig?.scale.x ?? 1;
    this.group.updateMatrixWorld(true);
    const shoulder = this.group.worldToLocal(upper.getWorldPosition(new THREE.Vector3()));
    const l1 = UPPER_ARM * scale;
    const l2 = FOREARM * scale;

    const toHand = t.hand.clone().multiplyScalar(scale).sub(shoulder);
    const dist = THREE.MathUtils.clamp(toHand.length(), Math.abs(l1 - l2) + 0.05, l1 + l2 - 0.004);
    toHand.normalize();
    const along = (l1 * l1 - l2 * l2 + dist * dist) / (2 * dist);
    const bend = Math.sqrt(Math.max(0, l1 * l1 - along * along));
    const pole = t.elbow.clone().multiplyScalar(scale).sub(shoulder);
    pole.addScaledVector(toHand, -pole.dot(toHand)).normalize();
    const elbow = shoulder.clone().addScaledVector(toHand, along).addScaledVector(pole, bend);
    const wrist = shoulder.clone().addScaledVector(toHand, dist);

    const foreDir = wrist.clone().sub(elbow).normalize();
    this.orientBone(`UpperArm${side}`, upper, elbow.clone().sub(shoulder).normalize(), pole, side, true);
    this.orientBone(`LowerArm${side}`, lower, foreDir, t.palm, side);
    this.orientBone(`Hand${side}`, hand, t.fingers.clone().normalize(), t.palm, side);
  }

  /**
   * Orienta un os del braç: `dir` és cap on apunta (en repòs, avall) i `face` cap on mira el
   * palmell (en repòs, cap al cos). Per a l'espatlla, `face` és cap on surt el colze.
   */
  private orientBone(
    name: RideBone,
    bone: THREE.Object3D,
    dir: THREE.Vector3,
    face: THREE.Vector3,
    side: 'R' | 'L',
    faceIsElbow = false
  ): void {
    const rest = this.armRest.get(name);
    if (!rest || !bone.parent) return;
    const basis = (d: THREE.Vector3, f: THREE.Vector3) => {
      const flat = f.clone().addScaledVector(d, -f.dot(d));
      if (flat.lengthSq() < 1e-4) flat.set(0, 0, -1).addScaledVector(d, d.z);
      flat.normalize();
      return new THREE.Matrix4().makeBasis(d, flat, d.clone().cross(flat));
    };
    // En repòs el colze surt cap enrere i el palmell mira cap a la cuixa.
    const restFace = faceIsElbow ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(side === 'R' ? -1 : 1, 0, 0);
    const turn = basis(dir, face).multiply(basis(new THREE.Vector3(0, -1, 0), restFace).invert());
    const world = this.group
      .getWorldQuaternion(new THREE.Quaternion())
      .multiply(new THREE.Quaternion().setFromRotationMatrix(turn))
      .multiply(rest);
    bone.quaternion.copy(bone.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(world));
    bone.updateMatrixWorld(true);
  }

  /** Barreja l'animació de peu amb la postura del vehicle: pujar i baixar no és un tall sec. */
  private updateRidePose(deltaSec: number): void {
    const step = deltaSec / RIDE_BLEND_SEC;
    this.rideWeight = THREE.MathUtils.clamp(this.rideWeight + (this.riding ? step : -step), 0, 1);
    if (!this.ridePose || this.rideBones.size === 0) return;
    if (this.rideWeight === 0) {
      if (!this.riding) this.ridePose = null;
      this.resetRigOffset();
      return;
    }
    if (this.rideWeight === 1) {
      this.applyRidePose(this.ridePose);
      return;
    }
    for (const [name, { bone }] of this.rideBones) {
      const from = this.rideFrom.get(name) ?? new THREE.Quaternion();
      this.rideFrom.set(name, from.copy(bone.quaternion));
    }
    this.applyRidePose(this.ridePose);
    const w = THREE.MathUtils.smoothstep(this.rideWeight, 0, 1);
    for (const [name, { bone }] of this.rideBones) {
      const from = this.rideFrom.get(name);
      if (from) bone.quaternion.slerpQuaternions(from, bone.quaternion.clone(), w);
    }
    if (this.rig) {
      this.rig.position.y *= w;
      this.rig.rotation.y *= w;
    }
  }

  private resetRigOffset(): void {
    if (!this.rig) return;
    this.rig.position.y = 0;
    this.rig.rotation.y = 0;
  }

  /** Posa el personatge damunt la bici o el patinet (null per baixar). */
  setRidePose(pose: RidePose | null): void {
    this.riding = pose !== null;
    if (!pose) return; // la postura s'esvaeix a updateRidePose
    if (this.ridePose && this.ridePose.model !== pose.model) this.rideWeight = 0;
    this.ridePose = { ...pose };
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
    const leg = (side: 'R' | 'L', forward: number, down: number, toe = 0, open = 0) => {
      const ik = twoBoneIk(forward, down, THIGH, SHIN);
      set(`UpperLeg${side}`, deg(ik.upper), 0, -open);
      set(`LowerLeg${side}`, -deg(ik.bend));
      set(`Foot${side}`, -deg(ik.upper - ik.bend) + toe, 0, open);
    };

    if (p.model === 'monopati') {
      this.applySkatePose(p, set, leg);
      return;
    }

    const s = this.rig?.scale.x ?? 1; // la noia i el noi tenen una alçada una mica diferent
    let lean: number; // inclinació del tronc endavant (graus)
    let grip: { x: number; y: number; z: number };
    /** Eix del manillar (z) i gir, com a VehicleModels, perquè les mans segueixin els punys. */
    let steerPivot: number;
    let steerAngle: number;
    let stance = 0;
    if (p.model === 'bici_passeig' || p.model === 'bici_carretera') {
      const G = BIKE_GEOMETRY;
      lean = p.model === 'bici_carretera' ? 34 : 24;
      grip = G.grip;
      steerPivot = G.steerPivotZ;
      steerAngle = -p.steer * G.maxSteer;
      if (this.rig) this.rig.position.y = HIP_Y * (1 - s); // els malucs, sempre al selló
      for (const [side, off] of [['R', 0], ['L', Math.PI]] as const) {
        const a = p.crank + off;
        const fwd = G.crankForward + Math.sin(a) * G.crankLength;
        const down = G.crankDown - Math.cos(a) * G.crankLength - 0.08; // turmell sobre el pedal
        leg(side, fwd / s, down / s, 8 * Math.sin(a));
      }
    } else {
      const G = SCOOTER_GEOMETRY;
      lean = 8;
      // Els peus són a sobre de la plataforma: el manillar queda més baix respecte a l'avatar
      grip = { x: G.grip.x, y: G.grip.y - G.deckHeight, z: G.grip.z };
      steerPivot = G.steerPivotZ;
      steerAngle = -p.steer * G.maxSteer;
      stance = SCOOTER_STANCE;
      // Genolls una mica flexionats: el cos baixa igual perquè les soles toquin la plataforma
      const bend = 0.03;
      const stand = HIP_Y - 0.09 - bend;
      // En empènyer, el genoll de suport es doblega i el cos baixa perquè el peu arribi a terra
      const t = p.kicking ? p.kickPhase : 0;
      const dip = p.kicking && t < 0.45 ? 0.11 * Math.sin((Math.PI * t) / 0.45) : 0;
      if (this.rig) this.rig.position.y = -bend - dip;
      leg('L', 0.04, stand - dip);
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
        leg('R', -0.06, stand);
      }
    }

    // Postura lateral del patinet: gira tot el cos i les espatlles tornen a mirar endavant.
    // Als revolts el tronc s'inclina una mica més que el vehicle i el cap es manté dret.
    if (this.rig) this.rig.rotation.y = -stance;
    const square = deg(stance);
    const sway = deg(p.lean) * 0.25;
    set('Spine', -lean * 0.6, square * 0.55, sway);
    set('Chest', -lean * 0.4, square * 0.45, sway * 0.5);
    set('Neck', lean * 0.55, 0, -sway * 1.2);
    set('Head', lean * 0.3, 0, -sway * 1.2);

    // Braços: postura inicial (colze doblegat) i CCD fins que el canell arriba al puny
    for (const [side, sx, sz] of [['R', 1, -1], ['L', -1, 1]] as const) {
      // Les espatlles són més estretes que el manillar: el braç s'obre fins al puny
      const open = deg(Math.asin(THREE.MathUtils.clamp((grip.x / s - SHOULDER_X) / 0.48, -0.3, 0.3)));
      set(`UpperArm${side}`, 35, 0, sz * open);
      set(`LowerArm${side}`, 55);
      set(`Hand${side}`, -12);
      // El canell queda una mica per darrere i per sobre del centre del puny
      const gx = sx * grip.x;
      const gz = grip.z - steerPivot;
      const cos = Math.cos(steerAngle);
      const sin = Math.sin(steerAngle);
      this.reachTarget.set(gx * cos + gz * sin, grip.y + 0.02, steerPivot + gz * cos - gx * sin + 0.05);
      this.solveArmCcd(side, this.reachTarget);
    }
  }

  /** Monopatí: cos de costat, un peu a cada punta, genolls flexionats i braços oberts per equilibrar. */
  private applySkatePose(
    p: RidePose,
    set: (name: RideBone, rx: number, ry?: number, rz?: number) => void,
    leg: (side: 'R' | 'L', forward: number, down: number, toe?: number, open?: number) => void
  ): void {
    const stand = HIP_Y - 0.09;
    const t = p.kicking ? p.kickPhase : 0;
    const pushing = p.kicking && t < 0.45;
    const dip = 0.09 + (pushing ? 0.05 * Math.sin((Math.PI * t) / 0.45) : 0);
    if (this.rig) {
      this.rig.position.y = -dip;
      this.rig.rotation.y = -SKATE_STANCE;
    }
    leg('L', 0.02, stand - dip - 0.02, 0, -SKATE_LEG_OPEN);
    if (p.kicking) {
      // El peu de darrere baixa a terra al costat de la taula, empeny enrere i hi torna
      const k = pushing ? t / 0.45 : (t - 0.45) / 0.55;
      const back = pushing ? THREE.MathUtils.lerp(4, 30, k) : THREE.MathUtils.lerp(30, SKATE_LEG_OPEN, k);
      const down = pushing ? stand + SKATE_GEOMETRY.deckHeight - dip : stand - dip - 0.12 * Math.sin(Math.PI * k);
      leg('R', pushing ? 0.2 : 0.2 * (1 - k), down, 0, back);
    } else leg('R', 0.02, stand - dip - 0.02, 0, SKATE_LEG_OPEN);

    const deg = THREE.MathUtils.radToDeg;
    const look = deg(SKATE_STANCE);
    const sway = deg(p.lean) * 0.4;
    set('Spine', -8, look * 0.18, sway);
    set('Chest', -6, look * 0.17, sway * 0.5);
    set('Neck', 6, look * 0.3, -sway);
    set('Head', 4, look * 0.35, -sway * 0.5);
    for (const [side, sz] of [['R', -1], ['L', 1]] as const) {
      set(`UpperArm${side}`, 14, 0, sz * (38 + Math.abs(p.steer) * 14));
      set(`LowerArm${side}`, 26);
      set(`Hand${side}`, 0);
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

    const cloned = new Map<THREE.Material, THREE.MeshStandardMaterial>();
    rig.traverse((o) => {
      if (PART_NAME.test(o.name) && !PART_NAME.test(o.parent?.name ?? '')) this.meshes.set(o.name, o);
      const mesh = o as THREE.SkinnedMesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false; // la caixa de l'esquelet canvia amb l'animació
      // Materials propis per instància (per recolorir sense afectar els altres avatars)
      const cloneMat = (m: THREE.Material) => {
        const known = cloned.get(m);
        if (known) return known;
        const mm = (m as THREE.MeshStandardMaterial).clone();
        cloned.set(m, mm);
        if (!SMOOTH_MATERIALS.test(mm.name)) applyFacetedFinish(mm);
        if (mm.name === 'M_LensClear') {
          mm.transparent = true;
          mm.opacity = 0.3;
          mm.depthWrite = false;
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
    this.handSocket = makeSocket('HandR', new THREE.Vector3(0.195, 0.80, -0.082));

    for (const name of RIDE_BONES) {
      const bone = rig.getObjectByName(name);
      if (!bone) continue;
      this.rideBones.set(name, { bone, rest: bone.quaternion.clone() });
      if (/Arm|Hand/.test(name)) this.armRest.set(name, bone.getWorldQuaternion(new THREE.Quaternion()));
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

    this.rig.scale.setScalar(BODY_SCALE[c.gender]);
    this.rig.userData.modelVariant = `photographer_${c.gender}`;

    const visible = new Set<string>();
    const show = (name: string | undefined) => {
      if (!name) return;
      visible.add(name);
      visible.add(name + BODY_SUFFIX[c.gender]);
    };
    for (const name of ['Head', 'Hands', 'Face_Eyes', 'Face_Brows']) show(name);
    show(c.pose === 'somriure' ? 'Face_Smile' : 'Face_Mouth');
    show(TOP_MESH[c.topStyle]);
    show(PANTS_MESH[c.pantsStyle]);
    show(SHOES_MESH[c.shoes]);
    show(BAG_MESH[c.bag]);
    const hat = HAT_MESH[c.hat];
    show(hat);
    if (c.hat === 'caputxa') show('Hair_Rapat');
    else {
      show(HAIR_MESH[c.hairStyle]);
      if (!hat) show(`${HAIR_MESH[c.hairStyle]}_Top`); // el volum de sobre no cap sota un barret
    }
    if (c.glasses === 'ulleres_vista') show('Glasses_Vista');
    if (c.glasses === 'ulleres_sol') show('Glasses_Sol');
    if (gear.support === 'tripode_plegat' && (c.bag === 'trekking' || c.bag === 'sac')) show('Tripod');
    if (tier !== 'mobil_basic') show('Strap');
    for (const [name, node] of this.meshes) node.visible = visible.has(name);
    this.syncFace();

    const tint = (name: string, color: THREE.ColorRepresentation) => {
      for (const m of this.materials.get(name) ?? []) m.color.set(color);
    };
    tint('M_Jacket', c.jacketColor);
    tint('M_JacketDark', darker(c.jacketColor, 0.78));
    tint('M_JacketLight', new THREE.Color(c.jacketColor).lerp(new THREE.Color('#f3e6c8'), 0.42));
    tint('M_Shirt', c.shirtColor);
    tint('M_Pants', c.pantsColor);
    tint('M_PantsDark', darker(c.pantsColor, 0.8));
    tint('M_Shoe', c.shoeColor);
    tint('M_Hat', c.hatColor);
    tint('M_HatDark', darker(c.hatColor, 0.8));
    tint('M_Skin', c.skinTone);
    tint('M_SkinDark', darker(c.skinTone, 0.72));
    tint('M_Hair', c.hairColor);
    tint('M_Strap', c.strapColor);
    tint('M_StrapDark', darker(c.strapColor, 0.5));
    tint('M_Roll', new THREE.Color(c.backpackColor).lerp(new THREE.Color('#efe0bd'), 0.32));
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
    if (RESTING.has(this.motion)) {
      this.setMotion(PhotographerAvatar.restingMotion(c.pose));
    }
  }

  /** Animació de repòs que correspon al posat triat al Full del personatge. */
  static restingMotion(pose: CharacterCustomization['pose']): AvatarMotion {
    if (pose === 'salutacio') return 'wave';
    if (pose === 'pensatiu') return 'think';
    if (pose === 'camera_a_punt') return 'hold';
    return 'idle';
  }
}
