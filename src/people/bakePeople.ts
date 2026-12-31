import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { PhotographerAvatar, preloadPhotographerModel, type RidePose } from '../PhotographerModel';
import type { BodyPose } from '../selfie/SelfieMode';
import { DEFAULT_CHARACTER_CUSTOMIZATION, DEFAULT_GEAR_CUSTOMIZATION } from '../CustomizationManager';
import { DANCING, HAULING, SARDANA, VOLLEY } from './GroupPoses';
import { NO_CAMERA, type PersonModel } from './PeopleLooks';

/**
 * Prepara la gent perquè la gràfica l'animi tota sola: els moviments del protagonista es desen en
 * una textura (una fila per instant, tres punts per os) i cada model queda en una sola malla.
 */

export type PersonMotion = 'idle' | 'walk' | 'run' | 'wave' | 'photo' | 'sardana' | 'haul' | 'volley' | 'dance' | 'ride';

export interface MotionRows {
  first: number;
  count: number;
  durationSec: number;
}

export interface BakedMotions {
  texture: THREE.DataTexture;
  rows: Record<PersonMotion, MotionRows>;
}

const TEXELS_PER_BONE = 3;
/** Files per segon d'animació: amb menys, caminar es veu a batzegades. */
const ROWS_PER_SEC = 30;

const CLIPS: Partial<Record<PersonMotion, string>> = { idle: 'Idle', walk: 'Walk', run: 'Run', wave: 'Wave', photo: 'Photo' };
/** Durada (s) d'una volta sencera de cada gest. */
const POSES: Partial<Record<PersonMotion, { pose: BodyPose; loopSec: number }>> = {
  sardana: { pose: SARDANA, loopSec: (Math.PI * 2) / 5 },
  haul: { pose: HAULING, loopSec: Math.PI },
  volley: { pose: VOLLEY, loopSec: Math.PI },
  dance: { pose: DANCING, loopSec: (Math.PI * 2) / 5 },
};
const RIDE_LOOP_SEC = 0.75;

/** Tots els esquelets surten del mateix fitxer: els ossos tenen sempre el mateix ordre. */
function skeletonOf(root: THREE.Object3D): THREE.Skeleton {
  let skeleton: THREE.Skeleton | null = null;
  root.traverse((o) => {
    if (!skeleton && (o as THREE.SkinnedMesh).isSkinnedMesh) skeleton = (o as THREE.SkinnedMesh).skeleton;
  });
  if (!skeleton) throw new Error('El model de la gent no té esquelet');
  return skeleton;
}

export async function bakeMotions(): Promise<BakedMotions> {
  const template = await preloadPhotographerModel();
  const data: number[] = [];
  const rows = {} as Record<PersonMotion, MotionRows>;
  const m = new THREE.Matrix4();
  const inverseRoot = new THREE.Matrix4();
  let count = 0;

  const writeRow = (root: THREE.Object3D, skeleton: THREE.Skeleton): void => {
    root.updateMatrixWorld(true);
    inverseRoot.copy(root.matrixWorld).invert();
    skeleton.bones.forEach((bone, i) => {
      const e = m.multiplyMatrices(inverseRoot, bone.matrixWorld).multiply(skeleton.boneInverses[i]).elements;
      data.push(e[0], e[4], e[8], e[12], e[1], e[5], e[9], e[13], e[2], e[6], e[10], e[14]);
    });
    count++;
  };

  const rig = new THREE.Group();
  rig.add(cloneSkinned(template.scene));
  const skeleton = skeletonOf(rig);
  const mixer = new THREE.AnimationMixer(rig.children[0]);
  for (const [motion, name] of Object.entries(CLIPS) as [PersonMotion, string][]) {
    const clip = THREE.AnimationClip.findByName(template.clips, name);
    if (!clip) throw new Error(`Falta l'animació ${name}`);
    mixer.stopAllAction();
    const action = mixer.clipAction(clip).reset().play();
    // «Photo» és un gest d'una sola vegada: només en cal la postura final
    const isHeld = motion === 'photo';
    const frames = isHeld ? 1 : Math.max(2, Math.round(clip.duration * ROWS_PER_SEC));
    rows[motion] = { first: count, count: frames, durationSec: clip.duration };
    for (let i = 0; i < frames; i++) {
      action.time = isHeld ? clip.duration - 0.001 : (i / frames) * clip.duration;
      mixer.update(0);
      writeRow(rig, skeleton);
    }
  }

  const avatar = new PhotographerAvatar();
  avatar.setLook({ ...DEFAULT_CHARACTER_CUSTOMIZATION, gender: 'neutre', pose: 'neutre' }, DEFAULT_GEAR_CUSTOMIZATION, NO_CAMERA.tier, NO_CAMERA.lens);
  const posedSkeleton = skeletonOf(avatar.group);
  for (const [motion, { pose, loopSec }] of Object.entries(POSES) as [PersonMotion, { pose: BodyPose; loopSec: number }][]) {
    const frames = Math.round(loopSec * ROWS_PER_SEC);
    // Cada fila és una postura independent: el suavitzat del gest no ha de deixar rastre
    rows[motion] = { first: count, count: frames, durationSec: loopSec };
    for (let i = 0; i < frames; i++) {
      const t = (i / frames) * loopSec;
      const still: BodyPose = { ...pose, arm: () => pose.arm(t), otherArm: pose.otherArm && (() => pose.otherArm!(t)) };
      avatar.setPosed(null);
      avatar.setPosed({ pose: still, outerArm: 'R', camera: new THREE.Vector3(0, avatar.faceHeight, -4), holdsPhone: false });
      avatar.update(0);
      writeRow(avatar.group, posedSkeleton);
    }
  }
  avatar.setPosed(null);
  const ride: RidePose = { model: 'bici_carretera', crank: 0, kickPhase: 0, kicking: false, steer: 0, lean: 0 };
  avatar.setRidePose(ride);
  avatar.update(1); // de cop damunt la bici
  const frames = Math.round(RIDE_LOOP_SEC * ROWS_PER_SEC);
  rows.ride = { first: count, count: frames, durationSec: RIDE_LOOP_SEC };
  for (let i = 0; i < frames; i++) {
    avatar.setRidePose({ ...ride, crank: (i / frames) * Math.PI * 2 });
    avatar.update(0);
    writeRow(avatar.group, posedSkeleton);
  }

  const texture = new THREE.DataTexture(new Float32Array(data), skeleton.bones.length * TEXELS_PER_BONE, count, THREE.RGBAFormat, THREE.FloatType);
  texture.needsUpdate = true;
  return { texture, rows };
}


// ---------------------------------------------------------------- Malles

/** Quin color de la persona pinta cada material; `tone` l'aclareix o l'enfosqueix. */
const SLOTS: Record<string, [slot: number, tone: number]> = {
  M_Skin: [1, 1],
  M_SkinDark: [1, 0.72],
  M_Hair: [2, 1],
  M_Jacket: [3, 1],
  M_JacketDark: [3, 0.78],
  M_JacketLight: [3, 1.35],
  M_Pants: [4, 1],
  M_PantsDark: [4, 0.8],
};

/** Mida (m) dels daus on s'ajunten els vèrtexs del model de lluny. */
const FAR_CELL_M = 0.05;

class GeometryWriter {
  readonly position: number[] = [];
  readonly normal: number[] = [];
  readonly color: number[] = [];
  readonly slot: number[] = [];
  readonly bones: number[] = [];
  readonly weights: number[] = [];
  readonly index: number[] = [];

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.position, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(Int8Array.from(this.normal, (n) => Math.round(n * 127)), 3, true));
    g.setAttribute('aColor', new THREE.Float32BufferAttribute(this.color, 3));
    g.setAttribute('aSlot', new THREE.BufferAttribute(Uint8Array.from(this.slot), 1));
    g.setAttribute('aBones', new THREE.BufferAttribute(Uint8Array.from(this.bones), 4));
    g.setAttribute('aWeights', new THREE.BufferAttribute(Uint8Array.from(this.weights, (w) => Math.round(w * 255)), 4, true));
    g.setIndex(this.index);
    return g;
  }
}

const isShown = (o: THREE.Object3D, root: THREE.Object3D): boolean => {
  for (let at: THREE.Object3D | null = o; at && at !== root; at = at.parent) if (!at.visible) return false;
  return true;
};

/** Ajunta en una sola malla totes les peces que porta un model (i la càmera, si en té). */
export function buildPersonGeometry(m: PersonModel): THREE.BufferGeometry {
  const avatar = new PhotographerAvatar();
  const camera = m.camera ?? NO_CAMERA;
  avatar.setLook(m.character, camera.gear, camera.tier, camera.lens);
  const root = avatar.group;
  root.updateMatrixWorld(true);
  const skeleton = skeletonOf(root);
  const boneIndex = new Map<THREE.Object3D, number>(skeleton.bones.map((b, i) => [b, i]));
  const out = new GeometryWriter();
  const v = new THREE.Vector3();
  const n = new THREE.Vector3();
  const toBind = new THREE.Matrix4();
  const normalMatrix = new THREE.Matrix3();

  root.traverse((o) => {
    const mesh = o as THREE.SkinnedMesh;
    if (!mesh.isMesh || Array.isArray(mesh.material) || !isShown(mesh, root)) return;
    const material = mesh.material as THREE.MeshStandardMaterial;
    if (material.transparent) return;
    let rigid = 0;
    if (mesh.isSkinnedMesh) toBind.copy(mesh.bindMatrix);
    else {
      let bone: THREE.Object3D | null = mesh.parent;
      while (bone && !boneIndex.has(bone)) bone = bone.parent;
      // El mòbil que porta tothom a la mà no cal: només es dibuixen les càmeres dels fotògrafs
      if (!bone || !m.camera) return;
      rigid = boneIndex.get(bone)!;
      toBind.copy(skeleton.boneInverses[rigid]).invert().multiply(new THREE.Matrix4().copy(bone.matrixWorld).invert()).multiply(mesh.matrixWorld);
    }
    normalMatrix.getNormalMatrix(toBind);
    const [slot, tone] = SLOTS[material.name] ?? [0, 1];
    const c = slot ? { r: tone, g: tone, b: tone } : material.color ?? { r: 0.5, g: 0.5, b: 0.5 };
    const { position, normal, skinIndex, skinWeight } = mesh.geometry.attributes;
    const base = out.position.length / 3;
    for (let i = 0; i < position.count; i++) {
      v.fromBufferAttribute(position, i).applyMatrix4(toBind);
      if (normal) n.fromBufferAttribute(normal, i).applyMatrix3(normalMatrix).normalize();
      out.position.push(v.x, v.y, v.z);
      out.normal.push(n.x, n.y, n.z);
      out.color.push(c.r, c.g, c.b);
      out.slot.push(slot);
      for (let k = 0; k < 4; k++) {
        out.bones.push(mesh.isSkinnedMesh ? skinIndex.getComponent(i, k) : k ? 0 : rigid);
        out.weights.push(mesh.isSkinnedMesh ? skinWeight.getComponent(i, k) : k ? 0 : 1);
      }
    }
    const index = mesh.geometry.index;
    const total = index ? index.count : position.count;
    for (let i = 0; i < total; i++) out.index.push(base + (index ? index.getX(i) : i));
  });
  return out.build();
}

/** El mateix model amb molts menys triangles: ajunta els vèrtexs que cauen al mateix dau. */
export function simplifyPerson(source: THREE.BufferGeometry, cellM = FAR_CELL_M): THREE.BufferGeometry {
  const { position, normal, aColor, aSlot, aBones, aWeights } = source.attributes;
  const out = new GeometryWriter();
  const cells = new Map<string, number>();
  const sums: number[] = [];
  const remap = new Uint32Array(position.count);
  const cell = (x: number): number => Math.round(x / cellM);
  for (let i = 0; i < position.count; i++) {
    const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)];
    const key = `${cell(x)},${cell(y)},${cell(z)},${aSlot.getX(i)},${aBones.getX(i)},${aColor.getX(i).toFixed(2)}`;
    let at = cells.get(key);
    if (at === undefined) {
      at = sums.length;
      cells.set(key, at);
      sums.push(0);
      out.position.push(0, 0, 0);
      out.normal.push(normal.getX(i), normal.getY(i), normal.getZ(i));
      out.color.push(aColor.getX(i), aColor.getY(i), aColor.getZ(i));
      out.slot.push(aSlot.getX(i));
      for (let k = 0; k < 4; k++) {
        out.bones.push(aBones.getComponent(i, k));
        out.weights.push(aWeights.getComponent(i, k));
      }
    }
    sums[at]++;
    out.position[at * 3] += x;
    out.position[at * 3 + 1] += y;
    out.position[at * 3 + 2] += z;
    remap[i] = at;
  }
  sums.forEach((total, i) => {
    for (let k = 0; k < 3; k++) out.position[i * 3 + k] /= total;
  });
  const index = source.index!;
  for (let i = 0; i < index.count; i += 3) {
    const [a, b, c] = [remap[index.getX(i)], remap[index.getX(i + 1)], remap[index.getX(i + 2)]];
    if (a !== b && b !== c && a !== c) out.index.push(a, b, c);
  }
  return out.build();
}
