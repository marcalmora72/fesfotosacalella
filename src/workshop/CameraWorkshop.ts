import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { GearMountSound } from '../audio/ProceduralSounds';
import { disposeObject } from '../AvatarBuilder';
import { buildCameraParts, type CameraBuild, type CameraPartId, type CameraSocketId } from '../CameraModels';
import { CAMERA_ACCESSORIES, OPTICAL_FILTERS } from '../CustomizationManager';
import type { CameraTierId, GearCustomization, LensId } from '../types';

/**
 * Taller de la càmera: la mateixa càmera que porta el personatge, separada per peces. Tot surt
 * d'un sol valor, `explode` (0 = muntada, 1 = desmuntada a l'aire): cada peça té la posició
 * d'origen (el seu ancoratge) i un desplaçament, i un tros del recorregut per moure's.
 *
 * Dibuixa amb el renderitzador del Full del personatge: no obre cap altre context WebGL.
 * Rendiment: només dibuixa quan alguna cosa es mou, i `dispose()` allibera tot el que és seu.
 */

/** Càmeres que ja es poden obrir al taller. Pilot: només la rèflex Full Frame. */
export const WORKSHOP_TIERS: readonly CameraTierId[] = ['reflex_mirrorless'];

export const WORKSHOP_TUNING = {
  /** Segons per desmuntar-la o muntar-la sencera, i per encaixar una sola peça nova. */
  explodeSec: 1.7,
  popSec: 0.8,
  /** Gir de la baioneta (graus) i part del recorregut de l'objectiu que és només gir. */
  bayonetDeg: 60,
  bayonetShare: 0.35,
  /** A partir d'aquesta separació es llegeixen les etiquetes. */
  tagsFrom: 0.55,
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

const MOTION: Record<Slot, Motion> = {
  flash: { offset: new THREE.Vector3(0, 0.075, 0), from: 0, to: 0.4, turns: 0, rides: [], socket: 'shoe' },
  hood: { offset: new THREE.Vector3(0, 0, -0.07), from: 0, to: 0.4, turns: 0.25, rides: ['filter', 'lens'], socket: 'hood' },
  filter: { offset: new THREE.Vector3(0, 0, -0.07), from: 0.15, to: 0.6, turns: 1, rides: ['lens'], socket: 'filter' },
  lens: { offset: new THREE.Vector3(0, 0, -0.12), from: 0.3, to: 1, turns: 0, rides: [], socket: 'lens' },
};
const SLOTS = Object.keys(MOTION) as Slot[];

/** Ancoratges sense peça al joc: només s'assenyalen. */
const BARE_SOCKETS: { id: CameraSocketId; label: string; side: Side; offset: THREE.Vector3 }[] = [
  { id: 'base', label: 'Base', side: 'down', offset: new THREE.Vector3(0, -0.035, 0) },
  { id: 'strap', label: 'Corretja', side: 'up', offset: new THREE.Vector3(0.03, 0, 0) },
];

type Side = 'up' | 'down';
const TAGS: Record<CameraPartId, { label: string; side: Side }> = {
  body: { label: 'Cos', side: 'down' },
  lens: { label: 'Objectiu', side: 'up' },
  filter: { label: 'Filtre', side: 'down' },
  hood: { label: 'Para-sol', side: 'up' },
  flash: { label: 'Sabata', side: 'up' },
};

interface Tag {
  el: HTMLElement;
  object: THREE.Object3D;
  /** Punt de la peça on neix la línia, en coordenades de `object`. */
  point: THREE.Vector3;
  side: Side;
  /** Mida del rètol (px), mesurada una sola vegada. */
  w: number;
  h: number;
}

/** Llargada de la línia d'una etiqueta i espai mínim entre dues (px). */
const TAG_LINE = 26;
const TAG_LINE_SMALL = 14;
const TAG_GAP = 4;

export interface WorkshopEvents {
  onSound: (kind: GearMountSound) => void;
  /** Canvia la separació, i cap a on va. */
  onExplode: (value: number, target: number) => void;
}

export class CameraWorkshop {
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(28, 1, 0.02, 20);
  private readonly holder = new THREE.Group();
  private readonly floor: THREE.Mesh<THREE.CircleGeometry, THREE.ShadowMaterial>;
  private readonly key = new THREE.DirectionalLight(0xffe6c8, 1.9);
  private readonly controls: OrbitControls;
  private build: CameraBuild | null = null;
  private gear: { lens: LensId; filter: string; accessory: string } | null = null;
  /** Anelles que marquen on aniria la peça que falta. */
  private markers: { slot: Slot; object: THREE.Object3D }[] = [];
  private tags: Tag[] = [];

  private explode = 0;
  private target = 0;
  /** Peça acabada de posar: arriba de fora encara que la resta sigui muntada. */
  private readonly pop: Partial<Record<Slot, number>> = {};
  private readonly last: Partial<Record<Slot, number>> = {};

  /** Esfera que ha de cabre a la pantalla, muntada i desmuntada. */
  private readonly closed = new THREE.Sphere();
  private readonly open = new THREE.Sphere();
  private fitDist = 1;
  private size = { w: 1, h: 1 };
  /** Part de l'alçada que queda sobre els botons, i la que demanen les etiquetes. */
  private freeShare = 1;
  private tagShare = 0;
  /** Hi ha res de nou per dibuixar? Amb la càmera quieta, la GPU no fa res. */
  private dirty = true;
  private tagLine = TAG_LINE;
  private readonly v = new THREE.Vector3();

  constructor(
    private readonly renderer: THREE.WebGLRenderer,
    private readonly surface: HTMLElement,
    private readonly tagHost: HTMLElement,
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
    this.scene.add(key, rim, this.floor, this.holder);

    this.controls = new OrbitControls(this.camera, surface);
    this.controls.enablePan = false;
    this.controls.enableDamping = true;
    this.controls.minPolarAngle = 0.35;
    this.controls.maxPolarAngle = 1.75;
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
    // Tres quarts de cara: l'objectiu mira cap a -Z i surt en diagonal
    this.fitDist = this.fit().dist;
    this.controls.target.copy(this.fit().center);
    this.camera.position.copy(this.controls.target).add(this.v.set(0.95, 0.5, -0.8).setLength(this.fitDist));
    this.pose();
    this.dirty = true;
    this.events.onExplode(this.explode, this.target);
  }

  /** Allibera geometries, materials, textures i controls. El renderitzador és del Full. */
  dispose(): void {
    this.clear();
    this.controls.dispose();
    this.surface.style.touchAction = ''; // OrbitControls el deixa en «auto» i al mòbil lliscaria la pàgina
    this.scene.environment?.dispose();
    this.scene.environment = null;
    this.floor.geometry.dispose();
    this.floor.material.dispose();
    this.key.dispose();
    this.renderer.renderLists.dispose();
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
  setGear(gear: GearCustomization, tier: CameraTierId, lens: LensId): void {
    const next = { lens, filter: gear.opticalFilter, accessory: gear.accessory };
    const prev = this.gear;
    this.gear = next;
    this.clear();
    const build = (this.build = buildCameraParts(gear, tier, lens, true));
    this.holder.add(build.group);
    if (prev) {
      if (prev.lens !== next.lens) this.pop.lens = 1;
      if (prev.filter !== next.filter && build.parts.filter) this.pop.filter = 1;
      if (prev.accessory !== next.accessory) {
        if (build.parts.hood) this.pop.hood = 1;
        if (build.parts.flash) this.pop.flash = 1;
      }
    }
    this.addTag(build.parts.body!, TAGS.body.label, 'Rèflex Full Frame', TAGS.body.side);
    this.tags[0].point.x += 0.075; // a la cantonada, que al mig hi ha la rosca de la base
    const names: Record<Slot, string> = {
      lens: lens.replace('mm', ' mm'),
      filter: OPTICAL_FILTERS.find((o) => o.id === gear.opticalFilter)!.label.replace(/^Filtre | \(.*/g, ''),
      hood: 'De pètals',
      flash: CAMERA_ACCESSORIES.find((o) => o.id === 'flash_extern')!.label,
    };
    for (const slot of SLOTS) {
      const part = build.parts[slot];
      if (part) this.addTag(part, TAGS[slot].label, names[slot], TAGS[slot].side);
      else this.addMarker(slot);
    }
    for (const s of BARE_SOCKETS) {
      const at = build.sockets[s.id];
      if (!at) continue;
      const mark = this.ring(0.008, at.clone().add(s.offset), s.id === 'base' ? Math.PI / 2 : 0);
      this.addTag(mark, s.label, 'Buida', s.side, true);
    }
    this.measure();
    this.pose();
    this.dirty = true;
  }

  /** `footer` són els píxels de baix que tapen els botons. */
  resize(w: number, h: number, footer: number): void {
    this.size = { w, h };
    this.dirty = true;
    this.tagLine = h < 420 ? TAG_LINE_SMALL : TAG_LINE;
    // La càmera s'enquadra a l'espai lliure, amb lloc per a les etiquetes a dalt i a baix
    this.freeShare = Math.max(80, h - footer - 16) / h;
    this.tagShare = (this.tagLine + 30) / h;
    this.camera.aspect = w / h;
    this.camera.setViewOffset(w, h, 0, footer / 2, w, h);
    this.reframe();
  }

  /** Gira al voltant de la càmera amb el teclat. */
  turn(rad: number): void {
    if (!rad) return;
    this.v.subVectors(this.camera.position, this.controls.target).applyAxisAngle(THREE.Object3D.DEFAULT_UP, -rad);
    this.camera.position.copy(this.controls.target).add(this.v);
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
    this.pose();
    this.playSounds();
    this.reframe();
    if (this.controls.update()) this.dirty = true;
  }

  render(): void {
    if (!this.dirty) return;
    this.dirty = false;
    this.renderer.render(this.scene, this.camera);
    this.placeTags();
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
    for (const m of this.markers) place(m.object, m.slot);
    const alpha = this.tagAlpha();
    for (const t of this.tags) if (t.el.classList.contains('empty')) t.object.visible = alpha > 0;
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
    this.floor.position.y = box.min.y - 0.05;
    sphereAt(1, this.open);
    this.explode = keep;
    Object.assign(this.pop, pops);
  }

  private fit(): { center: THREE.Vector3; dist: number } {
    const k = THREE.MathUtils.smoothstep(this.explode, 0.1, 1);
    const radius = THREE.MathUtils.lerp(this.closed.radius * 1.15, this.open.radius, k);
    const tan = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
    const dist = Math.max((radius * 0.86) / (tan * (this.freeShare - this.tagShare * 1.2 * k)), (radius * 0.95) / (tan * this.camera.aspect));
    return { center: this.closed.center.clone().lerp(this.open.center, k), dist };
  }

  /** Segueix la separació sense perdre el gir ni el zoom que hagi triat el jugador. */
  private reframe(): void {
    if (!this.build || !this.controls.enabled) return;
    const { center, dist } = this.fit();
    this.v.subVectors(this.camera.position, this.controls.target).multiplyScalar(dist / this.fitDist);
    this.controls.target.copy(center);
    this.camera.position.copy(center).add(this.v);
    this.fitDist = dist;
    this.controls.minDistance = dist * 0.4;
    this.controls.maxDistance = dist * 1.5;
  }

  private ring(radius: number, at: THREE.Vector3, tilt = 0): THREE.Mesh {
    const mesh = new THREE.Mesh(
      new THREE.TorusGeometry(radius, 0.0012, 6, 40),
      new THREE.MeshBasicMaterial({ color: 0xe2e8f0, transparent: true, opacity: 0.5 })
    );
    mesh.position.copy(at);
    mesh.rotation.x = tilt;
    this.holder.add(mesh);
    return mesh;
  }

  private addMarker(slot: Slot): void {
    const at = this.build!.sockets[MOTION[slot].socket]!;
    const mark = slot === 'flash' ? this.ring(0.016, at, Math.PI / 2) : this.ring(slot === 'hood' ? 0.052 : 0.046, at);
    this.markers.push({ slot, object: mark });
    this.addTag(mark, TAGS[slot].label, slot === 'flash' ? 'Buida' : 'Buit', TAGS[slot].side, true);
  }

  private addTag(object: THREE.Object3D, label: string, value: string, side: Side, empty = false): void {
    const el = document.createElement('div');
    el.className = `cs-tag${empty ? ' empty' : ''}`;
    el.dataset.side = side;
    const box = document.createElement('span');
    const small = document.createElement('small');
    small.textContent = value;
    box.append(label, small);
    el.append(box);
    this.tagHost.append(el);
    object.updateWorldMatrix(true, true);
    const b = new THREE.Box3().setFromObject(object);
    const point = b.getCenter(new THREE.Vector3());
    point.y = side === 'up' ? b.max.y : b.min.y;
    this.tags.push({ el, object, side, w: box.offsetWidth, h: box.offsetHeight, point: point.sub(object.getWorldPosition(new THREE.Vector3())) });
  }

  private tagAlpha(): number {
    return THREE.MathUtils.smoothstep(this.explode, WORKSHOP_TUNING.tagsFrom, 0.95);
  }

  private placeTags(): void {
    const alpha = this.tagAlpha();
    this.tagHost.style.opacity = String(alpha);
    if (!alpha) return;
    const placed: { x: number; y: number; w: number; h: number }[] = [];
    for (const t of this.tags) {
      // Sense el gir de la peça: la línia surt sempre de dalt o de baix
      this.v.copy(t.object.position).add(t.point).project(this.camera);
      const x = ((this.v.x + 1) / 2) * this.size.w;
      const y = ((1 - this.v.y) / 2) * this.size.h;
      // Si trepitja una altra etiqueta, allarga la línia fins a trobar lloc
      const dir = t.side === 'up' ? -1 : 1;
      let line = this.tagLine;
      const rect = () => ({ x: x - t.w / 2, y: t.side === 'up' ? y - line - t.h : y + line, w: t.w, h: t.h });
      for (let tries = 0; tries < placed.length; tries++) {
        const r = rect();
        const hit = placed.find((o) => r.x < o.x + o.w + TAG_GAP && o.x < r.x + r.w + TAG_GAP && r.y < o.y + o.h + TAG_GAP && o.y < r.y + r.h + TAG_GAP);
        if (!hit) break;
        line += dir < 0 ? r.y + r.h + TAG_GAP - hit.y : hit.y + hit.h + TAG_GAP - r.y;
      }
      placed.push(rect());
      t.el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
      t.el.style.setProperty('--line', `${line.toFixed(1)}px`);
    }
  }

  private clear(): void {
    disposeObject(this.holder);
    this.holder.clear();
    this.tagHost.replaceChildren();
    this.tags = [];
    this.markers = [];
    this.build = null;
  }
}
