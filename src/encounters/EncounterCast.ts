/** Els personatges de les trobades: aspecte, postura i el que porten a les mans. */
import * as THREE from 'three';
import { DEFAULT_GEAR_CUSTOMIZATION, SKIN_TONES } from '../CustomizationManager';
import { SARDANA } from '../people/GroupPoses';
import { STREET_MODELS, dressed, pickOne as pick, randomColors, type PersonModel } from '../people/PeopleLooks';
import type { PeopleRenderer, Person } from '../people/PeopleRenderer';
import { PhotographerAvatar } from '../PhotographerModel';
import { SELFIE_POSES, type BodyPose } from '../selfie/SelfieMode';
import type { EncounterId } from './Encounters';

/** Més enllà, el mateix personatge es dibuixa com la resta de vianants, que costa molt menys (m). */
const DETAIL_M = 45;
/** Radi de la rotllana de la colla (m). */
export const RING_RADIUS_M = 1.05;

const FISHING: BodyPose = {
  id: 'canya',
  propped: false,
  mouth: 'somriure',
  gestureArm: 'fora',
  headTiltDeg: 2,
  arm: (t) => ({
    hand: [0.2, 1.12 + 0.015 * Math.sin(t * 1.6), 0.36],
    elbow: [0.45, 1.0, -0.1],
    fingers: [-0.1, 0.35, 1],
    palm: [-1, 0, 0],
  }),
  otherArm: () => ({ hand: [-0.12, 0.98, 0.28], elbow: [0.4, 0.95, -0.05], fingers: [-0.8, 0.1, 0.6], palm: [0, 0.6, -0.4] }),
};

const GUITAR: BodyPose = {
  id: 'guitarra',
  propped: false,
  mouth: 'rialla',
  gestureArm: 'fora',
  headTiltDeg: 6,
  arm: (t) => ({
    hand: [0.06, 1.05 + 0.05 * Math.sin(t * 9), 0.27],
    elbow: [0.5, 1.12, 0.05],
    fingers: [-0.8, -0.5, 0.1],
    palm: [0, 0, -1],
  }),
  otherArm: () => ({ hand: [0.4, 1.19, 0.24], elbow: [0.5, 0.95, 0], fingers: [0.1, 0.8, 0.5], palm: [-0.2, 0.3, -1] }),
};

const POSES: Record<EncounterId, BodyPose> = { pescador: FISHING, artista: GUITAR, colla: SARDANA, vei: SELFIE_POSES[1] };

const PESCADOR: PersonModel = {
  id: 'pescador',
  character: { ...STREET_MODELS[5].character, jacketColor: '#6b7a4b', shoes: 'botes' },
};
const ARTISTA: PersonModel = { id: 'artista', character: { ...STREET_MODELS[1].character, hat: 'boina' } };

/** Model i colors fixos de cada trobada; sense model, qualsevol vianant. */
const LOOKS: Record<EncounterId, { model?: PersonModel; top: string; pants: string; hair?: string }> = {
  pescador: { model: PESCADOR, hair: '#9a9a9a', top: '#6b7a4b', pants: '#5b6b7d' },
  artista: { model: ARTISTA, top: '#7c2d12', pants: '#334155' },
  colla: { top: '#b91c1c', pants: '#f1ede2' },
  vei: { top: '#2563eb', pants: '#7a6a55' },
};

function cylinder(from: THREE.Vector3, to: THREE.Vector3, r0: number, r1: number, material: THREE.Material): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, from.distanceTo(to), 8), material);
  mesh.position.lerpVectors(from, to, 0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.clone().sub(from).normalize());
  mesh.castShadow = true;
  return mesh;
}

/** El personatge mira cap a -Z i la seva dreta és +X. */
function buildProp(id: EncounterId): THREE.Group | null {
  const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  const group = new THREE.Group();
  if (id === 'pescador') {
    const tip = v(0.1, 2.75, -3);
    group.add(
      cylinder(v(0.21, 0.92, -0.12), v(0.2, 1.2, -0.52), 0.018, 0.016, new THREE.MeshStandardMaterial({ color: 0x2b1d14, roughness: 0.8 })),
      cylinder(v(0.2, 1.2, -0.52), tip, 0.012, 0.004, new THREE.MeshStandardMaterial({ color: 0x9a3412, roughness: 0.5 })),
      cylinder(tip, v(0.1, 0.05, -5.2), 0.003, 0.003, new THREE.MeshBasicMaterial({ color: 0xe5e7eb }))
    );
    // Galleda del peix
    const bucket = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.13, 0.3, 14, 1, true), new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.6, side: THREE.DoubleSide }));
    bucket.position.set(0.65, 0.15, -0.1);
    bucket.castShadow = true;
    group.add(bucket);
    return group;
  }
  if (id === 'artista') {
    const wood = new THREE.MeshStandardMaterial({ color: 0xb8742c, roughness: 0.45 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x2b1d14, roughness: 0.6 });
    const guitar = new THREE.Group();
    // Caixa: dos cercles i la cintura, vista de cara
    for (const [x, r] of [[0, 0.19], [-0.24, 0.145]] as const) {
      const part = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.09, 24), wood);
      part.rotation.x = Math.PI / 2;
      part.position.x = x;
      part.castShadow = true;
      guitar.add(part);
    }
    const hole = new THREE.Mesh(new THREE.CircleGeometry(0.05, 20), dark);
    hole.rotation.y = Math.PI;
    hole.position.set(-0.14, 0, -0.047);
    const neck = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.05, 0.03), dark);
    neck.position.set(-0.6, 0, -0.04);
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.08, 0.025), wood);
    head.position.set(-0.91, 0, -0.03);
    guitar.add(hole, neck, head);
    guitar.position.set(0.12, 1.04, -0.23);
    guitar.rotation.z = -0.35;
    group.add(guitar);
    // Barret a terra per a les monedes
    const hat = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.12, 0.09, 16, 1, true), new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.9, side: THREE.DoubleSide }));
    hat.position.set(0, 0.05, -1);
    group.add(hat);
    return group;
  }
  return null;
}

class CastMember {
  readonly root = new THREE.Group();
  /** El mateix personatge vist de lluny; de prop, hi queda el cos on mesura l'autofocus. */
  private person: Person | null = null;
  private avatar: PhotographerAvatar | null = null;
  private prop: THREE.Group | null = null;
  private pose: BodyPose = FISHING;
  private needsLook = true;

  constructor(private readonly people: PeopleRenderer) {}

  leave(): void {
    this.root.removeFromParent();
    if (this.person) this.people.remove(this.person);
    this.person = null;
  }

  cast(id: EncounterId): void {
    const { model, ...fixed } = LOOKS[id];
    if (this.person) this.people.remove(this.person);
    this.person = this.people.add(model ?? pick(STREET_MODELS), { ...randomColors(), skin: pick(SKIN_TONES).id, ...fixed });
    this.person.motion = id === 'colla' ? 'sardana' : 'idle';
    this.pose = POSES[id];
    this.needsLook = true;
    if (this.prop) {
      this.prop.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        mesh.geometry.dispose();
        (mesh.material as THREE.Material).dispose();
      });
      this.prop.removeFromParent();
    }
    this.prop = buildProp(id);
    if (this.prop) this.root.add(this.prop);
  }

  update(deltaSec: number, camera: THREE.Vector3): void {
    const person = this.person;
    if (!person) return;
    person.position.copy(this.root.position);
    person.yaw = this.root.rotation.y + Math.PI;
    const isDetailed = camera.distanceTo(this.root.position) < DETAIL_M;
    if (isDetailed && !this.avatar) {
      this.avatar = new PhotographerAvatar();
      this.avatar.group.name = 'NPC_Encounter';
      this.root.add(this.avatar.group);
    }
    person.isReplaced = isDetailed;
    const avatar = this.avatar;
    if (!avatar) return;
    avatar.group.visible = isDetailed;
    if (!isDetailed) return;
    if (this.needsLook) {
      this.needsLook = false;
      avatar.setLook(dressed(person.model, person.colors), DEFAULT_GEAR_CUSTOMIZATION, 'mobil_basic', '24mm');
    }
    this.root.updateMatrixWorld(true);
    avatar.setMotion('idle');
    avatar.setPosed({ pose: this.pose, outerArm: 'R', camera: avatar.group.worldToLocal(camera.clone()), holdsPhone: false });
    avatar.update(deltaSec);
    if (this.prop) return;
    // Sense res a les mans: un saltiró de sardana, només a la colla
    avatar.group.position.y = this.pose === SARDANA ? Math.abs(Math.sin(performance.now() / 260)) * 0.05 : 0;
  }
}

/** Fins a quatre personatges que es reaprofiten d'una trobada a l'altra. */
export class EncounterCast {
  private readonly members: CastMember[] = [];
  private active: CastMember[] = [];
  private readonly figures = new THREE.Group();

  constructor(scene: THREE.Scene, private readonly people: PeopleRenderer) {
    this.figures.name = 'Calella_Encounter_Figures';
    scene.add(this.figures);
  }

  /** `yaw`: cap on miren (en una colla no es fa servir: miren al centre). */
  show(id: EncounterId, people: number, center: THREE.Vector3, yaw: number, groundAt: (x: number, z: number) => number): void {
    this.hide();
    for (let i = 0; i < people; i++) {
      const member = (this.members[i] ??= new CastMember(this.people));
      member.cast(id);
      const angle = (i / people) * Math.PI * 2 + 0.4;
      const r = people > 1 ? RING_RADIUS_M : 0;
      const x = center.x + Math.sin(angle) * r;
      const z = center.z + Math.cos(angle) * r;
      member.root.position.set(x, groundAt(x, z), z);
      member.root.rotation.y = people > 1 ? angle : yaw;
      this.figures.add(member.root);
      this.active.push(member);
    }
  }

  hide(): void {
    for (const m of this.active) m.leave();
    this.active = [];
  }

  getPositions(): THREE.Vector3[] {
    return this.active.map((m) => m.root.position);
  }

  /** Gira una persona sola cap a un punt, a poc a poc. */
  turnTo(target: THREE.Vector3, deltaSec: number): void {
    const root = this.active[0]?.root;
    if (!root) return;
    const turn = Math.atan2(root.position.x - target.x, root.position.z - target.z) - root.rotation.y;
    root.rotation.y += Math.atan2(Math.sin(turn), Math.cos(turn)) * Math.min(1, deltaSec * 5);
  }

  update(deltaSec: number, camera: THREE.Vector3): void {
    for (const m of this.active) m.update(deltaSec, camera);
  }
}
