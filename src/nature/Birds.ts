/**
 * Ocells vius: gavines que planen, corbs marins a les roques i mallerengues als pins.
 *
 * Cada espècie es dibuixa amb dues crides (cossos i ales, instanciats) i només si el jugador és a
 * prop. Els posats s'espanten si t'hi acostes massa de pressa i tornen al cap d'una estona.
 */
import * as THREE from 'three';
import type { TimeOfDay } from '../types';
import { cormorantModel, gullModel, titModel, type BirdModel } from './BirdModels';
import { FLUSH_M, flushDistance } from './NatureLogic';
import type { SpeciesId } from './species';

/** Més enllà d'aquesta distància no es dibuixen ni es mouen. */
const ACTIVE_RANGE_M = 260;
const FLEE_SEC = 3;
const AWAY_SEC = 14;
const RETURN_SEC = 2.5;
/** Canvi de branca de les mallerengues, si ningú no les espanta. */
const HOP_SEC = [14, 26] as const;

type Mode = 'glide' | 'perched' | 'fleeing' | 'away' | 'returning';

interface Bird {
  mode: Mode;
  pos: THREE.Vector3;
  yaw: number;
  roll: number;
  /** Obertura de les ales: 0 = plegades, 1 = obertes. */
  open: number;
  flap: number;
  t: number;
  phase: number;
  /** Punt on es posa, o centre del cercle si plana. */
  home: THREE.Vector3;
  from: THREE.Vector3;
  away: THREE.Vector3;
  radius: number;
  speed: number;
  nextHop: number;
}

export interface BirdView {
  species: SpeciesId;
  placeId: string;
  /** Centre del cos. */
  position: THREE.Vector3;
  sizeM: number;
}

const X = new THREE.Vector3(1, 0, 0);
const rand = (a: number, b: number) => a + Math.random() * (b - a);

export class Flock {
  readonly group = new THREE.Group();
  private readonly birds: Bird[] = [];
  private readonly model: BirdModel;
  private readonly bodies: THREE.InstancedMesh;
  private readonly wings: THREE.InstancedMesh;
  private readonly center = new THREE.Vector3();
  private readonly taken = new Set<THREE.Vector3>();
  private awake = false;

  constructor(
    readonly species: SpeciesId,
    readonly placeId: string,
    count: number,
    /** Llocs on es poden posar. Per a les gavines, el centre del vol. */
    private readonly spots: readonly THREE.Vector3[]
  ) {
    this.model = species === 'gavina' ? gullModel() : species === 'corb_mari' ? cormorantModel() : titModel();
    const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, flatShading: true, side: THREE.DoubleSide });
    this.bodies = new THREE.InstancedMesh(this.model.body, material, count);
    this.wings = new THREE.InstancedMesh(this.model.wing, material, count * 2);
    for (const m of [this.bodies, this.wings]) {
      m.frustumCulled = false; // els ocells es mouen lluny de l'origen de la malla
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.group.add(m);
    }
    this.group.name = `Ocells_${species}_${placeId}`;
    for (const s of spots) this.center.add(s);
    this.center.divideScalar(Math.max(1, spots.length));

    for (let i = 0; i < count; i++) {
      const glide = species === 'gavina';
      const home = glide ? spots[0].clone().add(new THREE.Vector3(rand(-6, 6), rand(-3, 5), rand(-6, 6))) : this.takeSpot(null);
      this.birds.push({
        mode: glide ? 'glide' : 'perched',
        pos: home.clone(),
        yaw: rand(0, Math.PI * 2),
        roll: 0,
        open: 0,
        flap: 0,
        t: 0,
        phase: (i / count) * Math.PI * 2 + rand(0, 0.6),
        home,
        from: home.clone(),
        away: new THREE.Vector3(),
        radius: rand(12, 24),
        speed: rand(6.5, 9),
        nextHop: rand(...HOP_SEC),
      });
    }
    this.group.visible = false;
  }

  /** Un punt lliure per posar-se, diferent del que deixa. */
  private takeSpot(leaving: THREE.Vector3 | null): THREE.Vector3 {
    const free = this.spots.filter((s) => !this.taken.has(s) && s !== leaving);
    const spot = free.length > 0 ? free[Math.floor(Math.random() * free.length)] : this.spots[0];
    if (leaving) this.taken.delete(leaving);
    this.taken.add(spot);
    return spot;
  }

  /** Torna cert si aquest fotograma s'ha espantat algun ocell. */
  update(dt: number, player: { x: number; z: number; speedMs: number; crouched: boolean }, time: TimeOfDay, enabled: boolean): boolean {
    const near = Math.hypot(player.x - this.center.x, player.z - this.center.z) < ACTIVE_RANGE_M;
    this.awake = near && enabled && time !== 'nit';
    this.group.visible = this.awake;
    if (!this.awake) return false;
    let scared = false;
    this.birds.forEach((b) => {
      b.t += dt;
      b.phase += dt;
      if (b.mode === 'glide') this.glide(b);
      else if (b.mode === 'perched') scared = this.perch(b, player) || scared;
      else this.fly(b);
    });
    this.draw();
    return scared;
  }

  private glide(b: Bird): void {
    const a = (b.phase * b.speed) / b.radius;
    b.pos.set(b.home.x + Math.cos(a) * b.radius, b.home.y + Math.sin(b.phase * 0.5) * 1.2, b.home.z + Math.sin(a) * b.radius);
    b.yaw = Math.atan2(-Math.sin(a), Math.cos(a));
    b.roll = 0.28;
    b.open = 1;
    // Quatre batecs i després plana una bona estona
    const cycle = b.phase % 6;
    b.flap = cycle < 1.4 ? Math.sin(cycle * 14) * 0.5 : 0.12;
  }

  private perch(b: Bird, player: { x: number; z: number; speedMs: number; crouched: boolean }): boolean {
    b.pos.copy(b.home);
    b.roll = 0;
    if (this.species === 'corb_mari') {
      // Ales obertes una estona, plegades una altra
      const target = Math.sin(b.phase * 0.22) > -0.35 ? 1 : 0;
      b.open += (target - b.open) * 0.05;
      b.flap = -0.12 + Math.sin(b.phase * 1.6) * 0.05;
    } else {
      b.open = 0;
      b.yaw += Math.sin(b.phase * 2.1) > 0.97 ? 0.06 : 0;
    }
    const flush = FLUSH_M[this.species];
    const d = Math.hypot(player.x - b.pos.x, player.z - b.pos.z);
    if (flush && d < flushDistance(flush, player.speedMs, player.crouched)) {
      const away = Math.atan2(b.pos.x - player.x, b.pos.z - player.z) + rand(-0.6, 0.6);
      b.from.copy(b.pos);
      b.away.set(b.pos.x + Math.sin(away) * 45, b.pos.y + 14, b.pos.z + Math.cos(away) * 45);
      this.setMode(b, 'fleeing');
      return true;
    }
    if (this.species === 'mallerenga' && b.t > b.nextHop) {
      b.nextHop = rand(...HOP_SEC);
      b.from.copy(b.pos);
      b.home = this.takeSpot(b.home);
      this.setMode(b, 'returning');
    }
    return false;
  }

  private fly(b: Bird): void {
    b.open = 1;
    b.flap = Math.sin(b.phase * 18) * 0.7;
    if (b.mode === 'fleeing') {
      const k = b.t / FLEE_SEC;
      this.move(b, b.from, b.away, k * k * (2 - k));
      if (k >= 1) this.setMode(b, 'away');
    } else if (b.mode === 'away') {
      if (b.t < AWAY_SEC) return;
      b.from.copy(b.away);
      b.home = this.takeSpot(b.home);
      this.setMode(b, 'returning');
    } else {
      const k = Math.min(1, b.t / RETURN_SEC);
      this.move(b, b.from, b.home, 1 - (1 - k) * (1 - k));
      if (k >= 1) this.setMode(b, 'perched');
    }
  }

  private move(b: Bird, from: THREE.Vector3, to: THREE.Vector3, k: number): void {
    b.pos.lerpVectors(from, to, k);
    b.yaw = Math.atan2(to.x - from.x, to.z - from.z);
  }

  private setMode(b: Bird, mode: Mode): void {
    b.mode = mode;
    b.t = 0;
  }

  private readonly m = new THREE.Matrix4();
  private readonly base = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly euler = new THREE.Euler();
  private readonly v = new THREE.Vector3();
  private readonly s = new THREE.Vector3();

  private draw(): void {
    const [sx, sy, sz] = this.model.shoulder;
    this.birds.forEach((b, i) => {
      const hidden = b.mode === 'away' ? 0 : 1;
      this.q.setFromEuler(this.euler.set(0, b.yaw, b.roll, 'YXZ'));
      this.base.compose(b.pos, this.q, this.s.setScalar(hidden));
      this.bodies.setMatrixAt(i, this.base);
      for (const side of [1, -1]) {
        // Plegada: l'ala queda curta i enganxada al cos
        const fold = 0.25 + 0.75 * b.open;
        this.q.setFromEuler(this.euler.set(0, side * (1 - b.open) * 1.25, side * (b.open * b.flap - (1 - b.open) * 0.5), 'YXZ'));
        this.m.compose(this.v.set(side * sx, sy, sz), this.q, this.s.set(side * fold, 1, 0.55 + 0.45 * b.open));
        this.m.premultiply(this.base);
        this.wings.setMatrixAt(i * 2 + (side > 0 ? 0 : 1), this.m);
      }
    });
    this.bodies.instanceMatrix.needsUpdate = true;
    this.wings.instanceMatrix.needsUpdate = true;
  }

  /** Ocells que ara es poden fotografiar. */
  getViews(): BirdView[] {
    if (!this.awake) return [];
    const lift = this.species === 'corb_mari' ? 0.45 : this.species === 'mallerenga' ? 0.15 : 0;
    return this.birds
      .filter((b) => b.mode !== 'away')
      .map((b) => ({
        species: this.species,
        placeId: this.placeId,
        position: b.pos.clone().addScaledVector(THREE.Object3D.DEFAULT_UP, lift),
        sizeM: this.model.sizeM,
      }));
  }
}

/** Branquetes on es posen les mallerengues, en una sola malla. */
export function branchMesh(branches: readonly (readonly number[])[]): THREE.InstancedMesh {
  const geo = new THREE.CylinderGeometry(0.025, 0.05, 1, 5).rotateZ(Math.PI / 2);
  const mesh = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ color: 0x6b4a32, roughness: 0.95, flatShading: true }), branches.length);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  branches.forEach(([x, y, z, tx, tz], i) => {
    const inward = new THREE.Vector3(tx - x, 0, tz - z).normalize();
    const len = 1.5;
    q.setFromUnitVectors(X, inward);
    m.compose(new THREE.Vector3(x, y - 0.03, z).addScaledVector(inward, len / 2 - 0.3), q, new THREE.Vector3(len, 1, 1));
    mesh.setMatrixAt(i, m);
  });
  mesh.computeBoundingSphere();
  mesh.name = 'Branques_Mallerengues';
  return mesh;
}
