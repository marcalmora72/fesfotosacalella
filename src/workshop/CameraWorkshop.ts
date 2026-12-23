import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { GearMountSound } from '../audio/ProceduralSounds';
import { disposeObject } from '../AvatarBuilder';
import { buildCameraParts, type CameraBuild, type CameraPartId, type CameraSocketId } from '../CameraModels';
import { buildWorkshopRoom, disposeWorkshopRoom } from './WorkshopRoom';
import type { CameraSetup } from './workshopStats';

/**
 * Taller de la càmera: la mateixa càmera que porta el personatge, separada per peces. Tot surt
 * d'un sol valor, `explode` (0 = muntada, 1 = desmuntada a l'aire): cada peça té la posició
 * d'origen (el seu ancoratge) i un desplaçament, i un tros del recorregut per moure's.
 *
 * Rendiment: només dibuixa quan alguna cosa es mou, i `dispose()` allibera tot el que és seu.
 */

export const WORKSHOP_TUNING = {
  /** Segons per desmuntar-la o muntar-la sencera, i per encaixar una sola peça nova. */
  explodeSec: 1.7,
  popSec: 0.8,
  /** Gir de la baioneta (graus) i part del recorregut de l'objectiu que és només gir. */
  bayonetDeg: 60,
  bayonetShare: 0.35,
  /** Rapidesa amb què la càmera s'acosta a la ranura triada i acaba un gir (1/s). */
  focusRate: 6,
};

type Slot = Exclude<CameraPartId, 'body'>;

interface Motion {
  offset: THREE.Vector3;
  /** Tros d'`explode` en què es mou: primer surten les peces de fora i al final l'objectiu. */
  from: number;
  to: number;
  /** Voltes que fa en sortir. */
  turns: number;
  /** Peces que l'arrosseguen: el filtre va roscat a l'objectiu. */
  rides: Slot[];
  socket: CameraSocketId;
}

/** Ranures de la llista: cadascuna és un lloc de la càmera, o el seu aspecte. */
export type WorkshopSlot = 'body' | 'lens' | 'front' | 'support' | 'accessory' | 'finish';

/** Peces que s'enquadren amb cada ranura, i quant d'aire s'hi deixa. */
const FOCUS: Record<WorkshopSlot, { parts: CameraPartId[]; air: number }> = {
  body: { parts: ['body'], air: 1.05 },
  lens: { parts: ['lens'], air: 1.75 },
  front: { parts: ['filter', 'hood'], air: 1.9 },
  support: { parts: ['support'], air: 2.6 },
  accessory: { parts: ['flash'], air: 2.2 },
  finish: { parts: ['body', 'lens'], air: 1 },
};

const MOTION: Record<Slot, Motion> = {
  flash: { offset: new THREE.Vector3(0, 0.06, 0), from: 0, to: 0.4, turns: 0, rides: [], socket: 'shoe' },
  support: { offset: new THREE.Vector3(0, -0.045, 0), from: 0, to: 0.4, turns: 0, rides: [], socket: 'base' },
  hood: { offset: new THREE.Vector3(0, 0, -0.07), from: 0, to: 0.4, turns: 0.25, rides: ['filter', 'lens'], socket: 'hood' },
  filter: { offset: new THREE.Vector3(0, 0, -0.07), from: 0.15, to: 0.6, turns: 1, rides: ['lens'], socket: 'filter' },
  lens: { offset: new THREE.Vector3(0, 0, -0.12), from: 0.3, to: 1, turns: 0, rides: [], socket: 'lens' },
};
const GUIDE_DASHES = 40;
/** Alçada del banc sota la càmera (m): igual per a totes, encara que la peça de sota canviï. */
const BENCH_Y = -0.2;
const SLOTS = Object.keys(MOTION) as Slot[];

/** Línies guia: d'on surt i on arriba cada peça. */
const GUIDES: { from: CameraSocketId; to: Slot; color: number }[] = [
  { from: 'lens', to: 'lens', color: 0xfb923c },
  { from: 'filter', to: 'filter', color: 0x67e8f9 },
  { from: 'filter', to: 'hood', color: 0x67e8f9 },
  { from: 'shoe', to: 'flash', color: 0xfb923c },
  { from: 'base', to: 'support', color: 0xfb923c },
];

export interface WorkshopEvents {
  onSound: (kind: GearMountSound) => void;
  /** Canvia la separació, i cap a on va. */
  onExplode: (value: number, target: number) => void;
}

export class CameraWorkshop {
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(34, 1, 0.02, 12);
  private readonly holder = new THREE.Group();
  private readonly room = buildWorkshopRoom();
  private readonly guides: { line: THREE.LineSegments; from: CameraSocketId; to: Slot }[] = [];
  private readonly floor: THREE.Mesh<THREE.CircleGeometry, THREE.ShadowMaterial>;
  private readonly key = new THREE.DirectionalLight(0xffe6c8, 1.9);
  private readonly controls: OrbitControls;
  private build: CameraBuild | null = null;
  private setup: CameraSetup | null = null;
  /** Anelles que marquen on aniria la peça que falta. */
  private markers: { slot: Slot; object: THREE.Object3D }[] = [];

  private explode = 0;
  private target = 0;
  /** Peça acabada de posar: arriba de fora encara que la resta sigui muntada. */
  private readonly pop: Partial<Record<Slot, number>> = {};
  private readonly last: Partial<Record<Slot, number>> = {};

  /** Esfera que ha de cabre a la pantalla, muntada i desmuntada. */
  private readonly closed = new THREE.Sphere();
  private readonly open = new THREE.Sphere();
  private fitDist = 1;
  /** Part de la pantalla que no tapen els panells. */
  private free = { w: 1, h: 1 };
  private focus: WorkshopSlot | null = null;
  /** Enquadrament actual, que persegueix el que toca. */
  private readonly center = new THREE.Vector3();
  /** Gir que encara falta fer (radiants). */
  private pendingTurn = 0;
  /** L'enquadrament encara no ha arribat on toca. */
  private settling = false;
  /** Hi ha res de nou per dibuixar? Amb la càmera quieta, la GPU no fa res. */
  private dirty = true;
  private readonly v = new THREE.Vector3();

  constructor(
    private readonly renderer: THREE.WebGLRenderer,
    private readonly surface: HTMLElement,
    private readonly events: WorkshopEvents
  ) {
    const pmrem = new THREE.PMREMGenerator(renderer);
    const room = new RoomEnvironment();
    this.scene.environment = pmrem.fromScene(room, 0.04).texture;
    this.scene.environmentIntensity = 0.5;
    room.dispose();
    pmrem.dispose();

    const { key } = this;
    key.position.set(0.5, 1.1, -0.7);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    Object.assign(key.shadow.camera, { left: -0.45, right: 0.45, top: 0.45, bottom: -0.45, near: 0.2, far: 3 });
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.002;
    const rim = new THREE.DirectionalLight(0xffb070, 1.3);
    rim.position.set(-0.9, 0.5, 0.8);

    this.floor = new THREE.Mesh(new THREE.CircleGeometry(0.6, 40), new THREE.ShadowMaterial({ opacity: 0.32 }));
    this.floor.rotation.x = -Math.PI / 2;
    this.floor.receiveShadow = true;
    this.scene.add(key, rim, this.room, this.floor, this.holder);
    for (const g of GUIDES) {
      const line = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: g.color, toneMapped: false }));
      line.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(GUIDE_DASHES * 6), 3));
      line.frustumCulled = false;
      this.guides.push({ line, from: g.from, to: g.to });
      this.scene.add(line);
    }

    this.controls = new OrbitControls(this.camera, surface);
    this.controls.enablePan = false;
    this.controls.enableDamping = true;
    this.controls.minPolarAngle = 0.35;
    this.controls.maxPolarAngle = 1.5; // mai per sota del banc
    this.controls.enabled = false;
  }

  enter(): void {
    this.controls.enabled = true;
    this.explode = 0;
    this.target = 1;
    for (const slot of SLOTS) {
      delete this.pop[slot];
      this.last[slot] = 0;
    }
    // De costat: el cos a l'esquerra i les peces cap a la dreta, com a la maqueta (l'objectiu mira a -Z)
    const { center, dist } = this.fit();
    this.fitDist = dist;
    this.center.copy(center);
    this.controls.target.copy(center);
    this.camera.position.copy(center).add(this.v.set(0.88, 0.2, -0.5).setLength(dist));
    this.pose();
    this.dirty = true;
    this.events.onExplode(this.explode, this.target);
  }

  /** Allibera geometries, materials, textures i controls. */
  dispose(): void {
    this.clear();
    this.controls.dispose();
    this.surface.style.touchAction = ''; // OrbitControls el deixa en «auto» i al mòbil lliscaria la pàgina
    disposeWorkshopRoom(this.room);
    for (const g of this.guides) {
      g.line.geometry.dispose();
      (g.line.material as THREE.Material).dispose();
    }
    this.scene.environment?.dispose();
    this.scene.environment = null;
    this.floor.geometry.dispose();
    this.floor.material.dispose();
    this.key.dispose();
  }

  toggle(): void {
    this.target = this.target > 0 ? 0 : 1;
    this.events.onExplode(this.explode, this.target);
  }

  setExplode(value: number): void {
    this.explode = this.target = THREE.MathUtils.clamp(value, 0, 1);
    this.dirty = true;
    this.events.onExplode(this.explode, this.target);
  }

  /** Refà la càmera. Si hi ha una peça nova, entra des de fora i s'encaixa. */
  setSetup(next: CameraSetup): void {
    const prev = this.setup;
    this.setup = { ...next, gear: { ...next.gear } };
    this.clear();
    const build = (this.build = buildCameraParts(next.gear, next.tier, next.lens, true));
    this.holder.add(build.group);
    if (prev && prev.tier === next.tier) {
      if (prev.lens !== next.lens) this.pop.lens = 1;
      if (prev.gear.opticalFilter !== next.gear.opticalFilter && build.parts.filter) this.pop.filter = 1;
      if (prev.gear.hood !== next.gear.hood && build.parts.hood) this.pop.hood = 1;
      if (prev.gear.accessory !== next.gear.accessory && build.parts.flash) this.pop.flash = 1;
      if (prev.gear.support !== next.gear.support && build.parts.support) this.pop.support = 1;
    }
    for (const slot of SLOTS) if (!build.parts[slot]) this.addMarker(slot);
    this.measure();
    this.pose();
    this.dirty = true;
  }

  /** S'acosta a una ranura, o torna a la càmera sencera amb `null`. */
  setFocus(slot: WorkshopSlot | null): void {
    this.focus = slot;
    this.dirty = true;
  }

  /** `left` i `bottom` són els píxels que tapen la llista i els botons. */
  resize(w: number, h: number, left: number, bottom: number): void {
    this.dirty = true;
    this.free = { w: Math.max(80, w - left) / w, h: Math.max(80, h - bottom) / h };
    this.camera.aspect = w / h;
    this.camera.setViewOffset(w, h, -left / 2, bottom / 2, w, h);
  }

  /** Gira al voltant de la càmera, a poc a poc si és un gir gran. */
  turn(rad: number): void {
    this.pendingTurn += rad;
  }

  update(dt: number): void {
    if (this.explode !== this.target) {
      this.dirty = true;
      const step = dt / WORKSHOP_TUNING.explodeSec;
      this.explode += THREE.MathUtils.clamp(this.target - this.explode, -step, step);
      this.events.onExplode(this.explode, this.target);
    }
    for (const slot of SLOTS) {
      const left = this.pop[slot];
      if (left === undefined) continue;
      this.dirty = true;
      if (left <= 0) delete this.pop[slot];
      else this.pop[slot] = Math.max(0, left - dt / WORKSHOP_TUNING.popSec);
    }
    if (this.pendingTurn) {
      const step = Math.abs(this.pendingTurn) < 0.002 ? this.pendingTurn : this.pendingTurn * (1 - Math.exp(-dt * WORKSHOP_TUNING.focusRate));
      this.pendingTurn -= step;
      this.v.subVectors(this.camera.position, this.controls.target).applyAxisAngle(THREE.Object3D.DEFAULT_UP, -step);
      this.camera.position.copy(this.controls.target).add(this.v);
      this.dirty = true;
    }
    if (this.dirty) {
      this.pose();
      this.playSounds();
      this.reframe(dt);
    }
    if (this.controls.update()) this.dirty = true;
  }

  render(): void {
    if (!this.dirty) return;
    this.dirty = this.settling;
    this.renderer.render(this.scene, this.camera);
  }

  // ---------------------------------------------------------------------------

  /** Quant s'ha separat una peça (0 encaixada, 1 fora). */
  private progress(slot: Slot): number {
    const m = MOTION[slot];
    const own = THREE.MathUtils.smoothstep(this.explode, m.from, m.to);
    const pop = this.pop[slot];
    return pop === undefined ? own : Math.max(own, THREE.MathUtils.smoothstep(pop, 0, 1));
  }

  /** L'objectiu primer gira (baioneta) i després surt; les altres peces ho fan alhora. */
  private travel(slot: Slot): number {
    const p = this.progress(slot);
    if (slot !== 'lens') return p;
    const { bayonetShare: b } = WORKSHOP_TUNING;
    return p < b ? (p / b) * 0.03 : 0.03 + ((p - b) / (1 - b)) * 0.97;
  }

  private pose(): void {
    const { build } = this;
    if (!build) return;
    const place = (object: THREE.Object3D, slot: Slot) => {
      const m = MOTION[slot];
      object.position.copy(build.sockets[m.socket]!).addScaledVector(m.offset, this.travel(slot));
      for (const r of m.rides) object.position.addScaledVector(MOTION[r].offset, this.travel(r));
    };
    for (const slot of SLOTS) {
      const part = build.parts[slot];
      if (!part) continue;
      place(part, slot);
      const p = this.progress(slot);
      part.rotation.z =
        slot === 'lens'
          ? THREE.MathUtils.degToRad(WORKSHOP_TUNING.bayonetDeg) * Math.min(1, p / WORKSHOP_TUNING.bayonetShare)
          : MOTION[slot].turns * Math.PI * 2 * p;
    }
    for (const m of this.markers) {
      place(m.object, m.slot);
      // L'anella d'un lloc buit només s'ensenya quan és la ranura triada
      m.object.visible = !!this.focus && FOCUS[this.focus].parts.includes(m.slot);
    }
    this.drawGuides();
  }

  /** Traços curts entre cada peça i el seu ancoratge. */
  private drawGuides(): void {
    const { build } = this;
    if (!build) return;
    const start = this.v;
    const end = new THREE.Vector3();
    for (const g of this.guides) {
      const part = build.parts[g.to];
      const socket = build.sockets[g.from];
      g.line.visible = false;
      if (!part || !socket) continue;
      // El filtre i el para-sol surten de la boca de l'objectiu, que també s'ha mogut
      start.copy(socket);
      if (g.from === 'filter' && build.parts.lens) start.add(build.parts.lens.position).sub(build.sockets.lens!);
      if (g.to === 'hood' && build.parts.filter) start.copy(build.parts.filter.position);
      end.copy(part.position);
      const length = start.distanceTo(end);
      if (length < 0.004) continue;
      g.line.visible = true;
      const at = g.line.geometry.attributes.position as THREE.BufferAttribute;
      const dashes = Math.min(GUIDE_DASHES, Math.max(1, Math.round(length / 0.008)));
      for (let i = 0; i < dashes; i++) {
        for (const [k, t] of [[0, i / dashes], [1, (i + 0.6) / dashes]]) {
          at.setXYZ(i * 2 + k, start.x + (end.x - start.x) * t, start.y + (end.y - start.y) * t, start.z + (end.z - start.z) * t);
        }
      }
      at.needsUpdate = true;
      g.line.geometry.setDrawRange(0, dashes * 2);
    }
  }

  private playSounds(): void {
    for (const slot of SLOTS) {
      if (!this.build?.parts[slot]) continue;
      const now = this.progress(slot);
      const before = this.last[slot] ?? 0;
      this.last[slot] = now;
      if (slot === 'lens') {
        const b = WORKSHOP_TUNING.bayonetShare;
        if (before > 0 && now === 0) this.events.onSound('lock');
        else if (before === 0 && now > 0 && this.pop.lens === undefined) this.events.onSound('release');
        else if (before > b && now <= b && now > 0) this.events.onSound('twist');
      } else if (before > 0 && now === 0) this.events.onSound('click');
    }
  }

  /** Mida de la càmera muntada i desmuntada, per enquadrar-la sempre sencera. */
  private measure(): void {
    const keep = this.explode;
    const pops = { ...this.pop };
    for (const slot of SLOTS) delete this.pop[slot];
    const box = new THREE.Box3();
    const sphereAt = (explode: number, out: THREE.Sphere) => {
      this.explode = explode;
      this.pose();
      this.holder.updateMatrixWorld(true);
      box.setFromObject(this.holder).getBoundingSphere(out);
    };
    sphereAt(0, this.closed);
    sphereAt(1, this.open);
    this.floor.position.y = Math.min(BENCH_Y, box.min.y - 0.012);
    this.room.position.y = this.floor.position.y - 0.0025;
    this.explode = keep;
    Object.assign(this.pop, pops);
  }

  /** Centre i distància perquè la càmera, o la ranura triada, ompli l'espai lliure. */
  private fit(): { center: THREE.Vector3; dist: number } {
    const k = THREE.MathUtils.smoothstep(this.explode, 0.1, 1);
    let radius = THREE.MathUtils.lerp(this.closed.radius * 1.05, this.open.radius * 0.8, k);
    const center = this.closed.center.clone().lerp(this.open.center, k);
    if (this.focus && this.build) {
      const { parts, air } = FOCUS[this.focus];
      const box = new THREE.Box3();
      const add = (o: THREE.Object3D) => box.expandByObject(o);
      this.holder.updateMatrixWorld(true);
      for (const id of parts) if (this.build.parts[id]) add(this.build.parts[id]);
      for (const m of this.markers) if (parts.includes(m.slot)) add(m.object);
      const near = box.getBoundingSphere(new THREE.Sphere());
      // No més a prop del que cal per veure on va la peça
      radius = Math.min(radius, Math.max(near.radius * air, this.closed.radius * 0.62));
      center.copy(near.center);
    }
    const tan = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
    return { center, dist: Math.max(radius / (tan * this.free.h), radius / (tan * this.camera.aspect * this.free.w)) };
  }

  /** Segueix la separació i la ranura sense perdre el gir ni el zoom que hagi triat el jugador. */
  private reframe(dt: number): void {
    if (!this.build || !this.controls.enabled) return;
    const goal = this.fit();
    const k = 1 - Math.exp(-dt * WORKSHOP_TUNING.focusRate);
    this.settling = this.center.distanceTo(goal.center) > 0.0004 || Math.abs(goal.dist - this.fitDist) > 0.0008;
    const dist = this.settling ? THREE.MathUtils.lerp(this.fitDist, goal.dist, k) : goal.dist;
    if (this.settling) this.center.lerp(goal.center, k);
    else this.center.copy(goal.center);
    this.v.subVectors(this.camera.position, this.controls.target).multiplyScalar(dist / this.fitDist);
    this.controls.target.copy(this.center);
    this.camera.position.copy(this.center).add(this.v);
    this.fitDist = dist;
    this.controls.minDistance = dist * 0.45;
    this.controls.maxDistance = dist * 1.5;
  }

  private ring(radius: number, at: THREE.Vector3, tilt = 0): THREE.Mesh {
    const mesh = new THREE.Mesh(
      new THREE.TorusGeometry(radius, 0.0014, 6, 40),
      new THREE.MeshBasicMaterial({ color: 0xfb923c, transparent: true, opacity: 0.85, toneMapped: false })
    );
    mesh.position.copy(at);
    mesh.rotation.x = tilt;
    this.holder.add(mesh);
    return mesh;
  }

  private addMarker(slot: Slot): void {
    const at = this.build!.sockets[MOTION[slot].socket];
    if (!at) return;
    const flat = slot === 'flash' || slot === 'support';
    this.markers.push({ slot, object: this.ring(flat ? 0.018 : slot === 'hood' ? 0.052 : 0.046, at, flat ? Math.PI / 2 : 0) });
  }

  private clear(): void {
    disposeObject(this.holder);
    this.holder.clear();
    this.markers = [];
    this.build = null;
  }
}
