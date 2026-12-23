import * as THREE from 'three';
import type { VehicleSetup, VehicleWheels } from '../types';
import { vehicleColorHex } from './VehicleCatalog';

/**
 * Bicis (de passeig i de carretera), patinet i monopatí low-poly, fets amb geometria de Three.js seguint la
 * paleta de docs/guia_estil_blender_claude.md (mar #0E7490, teula #B85A3A, crema
 * #EFE5D1, pedra ocre #C9A472, pissarra #1e293b). Ombrejat pla, sense textures.
 *
 * Convenció (igual que l'avatar): el vehicle mira cap a -Z, terra a y = 0 i
 * l'origen just a sota dels malucs del ciclista.
 */

export type VehicleKind = 'bici' | 'patinet';

/** Geometria compartida amb l'animació del ciclista (PhotographerModel.setRidePose). */
export const BIKE_GEOMETRY = {
  wheelRadius: 0.34,
  /** Centre del plat respecte als malucs: endavant i avall (m). */
  crankForward: 0.2,
  crankDown: 0.62,
  crankLength: 0.17,
  /** Puny dret del manillar (coordenades del vehicle; l'esquerre és el simètric). */
  grip: { x: 0.27, y: 1.03, z: -0.41 },
  /** Eix de la direcció (z) i gir màxim del manillar (rad). */
  steerPivotZ: -0.53,
  maxSteer: 0.38,
};

export const SCOOTER_GEOMETRY = {
  wheelRadius: 0.1,
  deckHeight: 0.12,
  /** Puny dret del manillar (coordenades del vehicle). */
  grip: { x: 0.21, y: 1.0, z: -0.33 },
  steerPivotZ: -0.4,
  maxSteer: 0.32,
};

export const SKATE_GEOMETRY = { wheelRadius: 0.045, deckHeight: 0.11 };

/** Gruix del pneumàtic i radis segons les rodes triades. */
const WHEEL_STYLE: Record<VehicleWheels, { tyre: number; spokes: number }> = {
  estandard: { tyre: 1, spokes: 8 },
  urbanes: { tyre: 1.55, spokes: 6 },
  lleugeres: { tyre: 0.55, spokes: 12 },
};

const PALETTE = {
  cream: '#EFE5D1',
  tyre: '#1e293b',
  rim: '#c9ccd1',
  leather: '#5b3a29',
  wicker: '#C9A472',
  metal: '#9ca3af',
  deck: '#2b3445',
};

const materialCache = new Map<string, THREE.MeshStandardMaterial>();
function mat(color: string, roughness = 0.7, metalness = 0): THREE.MeshStandardMaterial {
  const key = `${color}|${roughness}|${metalness}`;
  let m = materialCache.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color, roughness, metalness, flatShading: true });
    materialCache.set(key, m);
  }
  return m;
}

function mesh(geo: THREE.BufferGeometry, material: THREE.Material): THREE.Mesh {
  const m = new THREE.Mesh(geo, material);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

const UP = new THREE.Vector3(0, 1, 0);

/** Tub prim entre dos punts (cilindre de 6 cares). */
function tube(a: THREE.Vector3, b: THREE.Vector3, radius: number, material: THREE.Material): THREE.Mesh {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  const m = mesh(new THREE.CylinderGeometry(radius, radius, len, 6), material);
  m.position.copy(a).addScaledVector(dir, 0.5);
  m.quaternion.setFromUnitVectors(UP, dir.normalize());
  return m;
}

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** Roda amb pneumàtic, llanda i uns quants radis. Gira al voltant de l'eix X. */
function buildWheel(radius: number, tyreThick: number, spokes: number): THREE.Group {
  const wheel = new THREE.Group();
  const tyre = mesh(new THREE.TorusGeometry(radius - tyreThick, tyreThick, 5, 18), mat(PALETTE.tyre, 0.9));
  tyre.rotation.y = Math.PI / 2;
  wheel.add(tyre);
  if (spokes > 0) {
    const rim = mesh(new THREE.TorusGeometry(radius - tyreThick * 2.2, tyreThick * 0.35, 4, 18), mat(PALETTE.rim, 0.35, 0.6));
    rim.rotation.y = Math.PI / 2;
    wheel.add(rim);
    for (let i = 0; i < spokes; i++) {
      const s = mesh(new THREE.BoxGeometry(0.008, (radius - tyreThick * 2) * 2, 0.008), mat(PALETTE.metal, 0.4, 0.5));
      s.rotation.x = (i / spokes) * Math.PI;
      wheel.add(s);
    }
  }
  const hub = mesh(new THREE.CylinderGeometry(radius * 0.18, radius * 0.18, 0.09, 8), mat(spokes > 0 ? PALETTE.metal : PALETTE.cream, 0.5, 0.3));
  hub.rotation.z = Math.PI / 2;
  wheel.add(hub);
  return wheel;
}

/** Parafang en arc per sobre de la roda (mig torus). */
function buildFender(radius: number, from: number, length: number): THREE.Mesh {
  const f = mesh(new THREE.TorusGeometry(radius, 0.022, 3, 10, length), mat(PALETTE.cream, 0.6));
  f.rotation.y = Math.PI / 2;
  f.rotation.x = from;
  return f;
}

export interface VehicleRig {
  readonly kind: VehicleKind;
  readonly group: THREE.Group;
  /** On va el far (coordenades del vehicle), o null si no en porta. */
  readonly headlight: { y: number; z: number } | null;
  /** Repinta el quadre o la taula a l'instant. */
  setColor(colorId: string): void;
  /**
   * Anima el vehicle: `speed` en m/s (signe = sentit), `steer` -1..1,
   * `crankAngle` (bici) en radians, `parked` per posar la pota de cabra.
   */
  update(deltaSec: number, speed: number, steer: number, crankAngle: number, parked: boolean): void;
  dispose(): void;
}

class BaseRig {
  readonly group = new THREE.Group();
  /** Pintura del quadre o de la taula: pròpia de cada vehicle, no compartida. */
  protected readonly paint: THREE.MeshStandardMaterial;
  constructor(setup: VehicleSetup) {
    this.paint = new THREE.MeshStandardMaterial({ color: vehicleColorHex(setup.color), roughness: 0.45, metalness: 0.15, flatShading: true });
  }
  setColor(colorId: string): void {
    this.paint.color.set(vehicleColorHex(colorId));
  }
  protected wheelSpin = 0;
  dispose(): void {
    this.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) m.geometry.dispose();
    });
    this.paint.dispose();
    this.group.removeFromParent();
  }
}

class BicycleRig extends BaseRig implements VehicleRig {
  readonly kind = 'bici' as const;
  private readonly frontWheel: THREE.Group;
  private readonly rearWheel: THREE.Group;
  private readonly steering = new THREE.Group();
  private readonly crank = new THREE.Group();
  private readonly pedals: THREE.Object3D[] = [];
  private readonly stand: THREE.Mesh;

  readonly headlight = { y: 0.86, z: -0.56 };

  constructor(setup: VehicleSetup) {
    super(setup);
    const road = setup.model === 'bici_carretera';
    const style = WHEEL_STYLE[setup.wheels];
    const tyre = (road ? 0.02 : 0.03) * style.tyre;
    this.group.name = 'Vehicle_Bicicleta';
    const G = BIKE_GEOMETRY;
    const r = G.wheelRadius;
    const frame = this.paint;

    const rearHub = v(0, r, 0.42);
    const frontHub = v(0, r, -0.62);
    const bb = v(0, 0.3, -G.crankForward);
    const seatTop = v(0, 0.8, 0.05);
    const headTop = v(0, 0.92, -0.5);
    const headBottom = v(0, 0.72, -0.55);

    // Quadre: de passeig, amb el tub baix per pujar-hi fàcilment; de carretera, amb el tub recte
    this.group.add(
      tube(bb, seatTop, 0.022, frame),
      tube(bb, headBottom, 0.026, frame),
      road ? tube(v(0, 0.78, 0.04), v(0, 0.88, -0.5), 0.02, frame) : tube(v(0, 0.5, -0.12), v(0, 0.86, -0.5), 0.02, frame),
      tube(headBottom, headTop, 0.03, frame),
    );
    for (const sx of [-0.055, 0.055]) {
      this.group.add(
        tube(v(sx * 0.4, bb.y, bb.z), v(sx, rearHub.y, rearHub.z), 0.013, frame),
        tube(v(sx * 0.4, seatTop.y - 0.04, seatTop.z), v(sx, rearHub.y, rearHub.z), 0.012, frame),
      );
    }
    // Seient i tija
    const seatMat = mat(road ? '#1f2937' : PALETTE.leather, 0.75);
    this.group.add(tube(seatTop, v(0, 0.86, 0.06), 0.013, mat(PALETTE.metal, 0.4, 0.5)));
    const saddle = mesh(new THREE.BoxGeometry(0.15, 0.05, 0.26), seatMat);
    saddle.position.set(0, 0.885, 0.07);
    this.group.add(saddle);
    const saddleNose = mesh(new THREE.BoxGeometry(0.07, 0.04, 0.12), seatMat);
    saddleNose.position.set(0, 0.88, -0.1);
    this.group.add(saddleNose);
    // Portaequipatges i parafang posterior
    if (!road) {
      const rack = mesh(new THREE.BoxGeometry(0.14, 0.015, 0.34), mat(PALETTE.metal, 0.4, 0.5));
      rack.position.set(0, 0.74, 0.4);
      this.group.add(rack);
      for (const sx of [-0.06, 0.06]) this.group.add(tube(v(sx, 0.74, 0.55), v(sx, r, rearHub.z), 0.008, mat(PALETTE.metal, 0.4, 0.5)));
      const rearFender = buildFender(r + 0.035, -0.2, Math.PI * 0.85);
      rearFender.position.copy(rearHub);
      this.group.add(rearFender);
    }

    // Rodes
    this.rearWheel = buildWheel(r, tyre, style.spokes);
    this.rearWheel.position.copy(rearHub);
    this.group.add(this.rearWheel);

    // Direcció: forquilla, roda davantera, manillar i cistell (gira al voltant del tub de direcció)
    const pivot = v(0, 0, G.steerPivotZ);
    this.steering.position.copy(pivot);
    this.group.add(this.steering);
    const local = (p: THREE.Vector3) => p.clone().sub(pivot);
    for (const sx of [-0.045, 0.045]) {
      this.steering.add(tube(local(v(sx, headBottom.y, headBottom.z)), local(v(sx, frontHub.y, frontHub.z)), 0.014, frame));
    }
    this.frontWheel = buildWheel(r, tyre, style.spokes);
    this.frontWheel.position.copy(local(frontHub));
    this.steering.add(this.frontWheel);
    if (!road) {
      const frontFender = buildFender(r + 0.035, Math.PI * 0.25, Math.PI * 0.7);
      frontFender.position.copy(local(frontHub));
      this.steering.add(frontFender);
    }
    const stemTop = v(0, 1.02, -0.47);
    this.steering.add(tube(local(headTop), local(stemTop), 0.016, mat(PALETTE.metal, 0.4, 0.5)));
    // Manillar lleugerament corbat cap enrere (de passeig)
    const barL = v(-0.29, 1.03, -0.4 + 0.0);
    const barR = v(0.29, 1.03, -0.4);
    this.steering.add(
      tube(local(v(-0.12, 1.02, -0.47)), local(v(0.12, 1.02, -0.47)), 0.012, mat(PALETTE.metal, 0.35, 0.6)),
      tube(local(v(-0.12, 1.02, -0.47)), local(barL), 0.012, mat(PALETTE.metal, 0.35, 0.6)),
      tube(local(v(0.12, 1.02, -0.47)), local(barR), 0.012, mat(PALETTE.metal, 0.35, 0.6)),
    );
    for (const p of [barL, barR]) {
      const grip = mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.1, 6), mat(PALETTE.leather, 0.8));
      grip.rotation.z = Math.PI / 2;
      grip.position.copy(local(p)).add(v(Math.sign(p.x) * 0.02, 0, 0));
      this.steering.add(grip);
    }
    if (road) {
      // Manillar de carretera: les dues corbes cap avall
      for (const sx of [-0.29, 0.29]) {
        this.steering.add(
          tube(local(v(sx, 1.03, -0.4)), local(v(sx, 0.98, -0.5)), 0.013, seatMat),
          tube(local(v(sx, 0.98, -0.5)), local(v(sx, 0.88, -0.48)), 0.013, seatMat),
          tube(local(v(sx, 0.88, -0.48)), local(v(sx, 0.86, -0.38)), 0.013, seatMat)
        );
      }
    } else {
      // Cistell de vímet i llum davantera
      const wicker = new THREE.MeshStandardMaterial({ color: PALETTE.wicker, roughness: 0.95, flatShading: true, side: THREE.DoubleSide });
      const basket = mesh(new THREE.CylinderGeometry(0.2, 0.16, 0.22, 7, 1, true), wicker);
      basket.position.copy(local(v(0, 0.98, -0.78)));
      basket.scale.set(1, 1, 0.8);
      this.steering.add(basket);
      const basketBottom = mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.02, 7), mat(PALETTE.wicker, 0.95));
      basketBottom.position.copy(local(v(0, 0.875, -0.78)));
      basketBottom.scale.set(1, 1, 0.8);
      this.steering.add(basketBottom);
    }
    const lamp = mesh(new THREE.CylinderGeometry(0.035, 0.03, 0.06, 6), mat(PALETTE.cream, 0.4));
    lamp.rotation.x = Math.PI / 2;
    lamp.position.copy(local(v(0, 0.84, -0.66)));
    this.steering.add(lamp);

    // Plat, bieles i pedals
    this.crank.position.copy(bb);
    this.group.add(this.crank);
    const ring = mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.012, 12), mat(PALETTE.metal, 0.35, 0.7));
    ring.rotation.z = Math.PI / 2;
    ring.position.x = 0.07;
    this.crank.add(ring);
    this.group.add(tube(v(0.075, bb.y + 0.1, bb.z), v(0.075, rearHub.y + 0.04, rearHub.z), 0.006, mat('#4b5563', 0.6, 0.4)));
    this.group.add(tube(v(0.075, bb.y - 0.1, bb.z), v(0.075, rearHub.y - 0.04, rearHub.z), 0.006, mat('#4b5563', 0.6, 0.4)));
    for (const [sx, sign] of [[0.1, 1], [-0.1, -1]] as const) {
      const arm = mesh(new THREE.BoxGeometry(0.02, G.crankLength, 0.03), mat(PALETTE.metal, 0.35, 0.6));
      arm.position.set(sx, (sign * G.crankLength) / 2, 0);
      this.crank.add(arm);
      const pedal = new THREE.Group();
      pedal.position.set(sx + Math.sign(sx) * 0.05, sign * G.crankLength, 0);
      const pm = mesh(new THREE.BoxGeometry(0.09, 0.02, 0.06), mat('#334155', 0.8));
      pedal.add(pm);
      this.crank.add(pedal);
      this.pedals.push(pedal);
    }

    // Pota de cabra (només quan és aparcada)
    this.stand = tube(v(-0.06, 0.3, 0.05), v(-0.2, 0.0, 0.2), 0.01, mat(PALETTE.metal, 0.4, 0.5));
    this.group.add(this.stand);
  }

  update(deltaSec: number, speed: number, steer: number, crankAngle: number, parked: boolean): void {
    this.wheelSpin -= (speed / BIKE_GEOMETRY.wheelRadius) * deltaSec;
    this.frontWheel.rotation.x = this.wheelSpin;
    this.rearWheel.rotation.x = this.wheelSpin;
    this.steering.rotation.y = THREE.MathUtils.lerp(this.steering.rotation.y, -steer * BIKE_GEOMETRY.maxSteer, Math.min(1, deltaSec * 8));
    // Angle 0 = biela dreta amunt; gira cap endavant
    this.crank.rotation.x = -crankAngle;
    for (const p of this.pedals) p.rotation.x = crankAngle; // els pedals queden plans
    this.stand.visible = parked;
  }
}

class ScooterRig extends BaseRig implements VehicleRig {
  readonly kind = 'patinet' as const;
  private readonly frontWheel: THREE.Group;
  private readonly rearWheel: THREE.Group;
  private readonly steering = new THREE.Group();

  readonly headlight = { y: 0.72, z: -0.43 };

  constructor(setup: VehicleSetup) {
    super(setup);
    const tyre = 0.028 * Math.min(1.35, WHEEL_STYLE[setup.wheels].tyre);
    this.group.name = 'Vehicle_Patinet';
    const G = SCOOTER_GEOMETRY;
    const r = G.wheelRadius;
    const body = this.paint;

    // Plataforma amb cinta antilliscant
    const deck = mesh(new THREE.BoxGeometry(0.16, 0.035, 0.6), mat(PALETTE.deck, 0.6, 0.2));
    deck.position.set(0, G.deckHeight - 0.018, 0.02);
    this.group.add(deck);
    const grip = mesh(new THREE.BoxGeometry(0.13, 0.006, 0.52), mat('#111827', 0.95));
    grip.position.set(0, G.deckHeight + 0.002, 0.02);
    this.group.add(grip);
    // Coll de la plataforma fins a la direcció i guardabarros posterior (fre)
    this.group.add(tube(v(0, G.deckHeight - 0.02, -0.27), v(0, 0.2, -0.38), 0.025, body));
    const brake = mesh(new THREE.BoxGeometry(0.08, 0.015, 0.2), mat(PALETTE.cream, 0.6));
    brake.position.set(0, r * 2 + 0.01, 0.4);
    brake.rotation.x = 0.12;
    this.group.add(brake);
    for (const sx of [-0.03, 0.03]) this.group.add(tube(v(sx, G.deckHeight - 0.02, 0.3), v(sx, r, 0.4), 0.01, body));

    this.rearWheel = buildWheel(r, tyre, 0);
    this.rearWheel.position.set(0, r, 0.4);
    this.group.add(this.rearWheel);

    const pivot = v(0, 0, G.steerPivotZ);
    this.steering.position.copy(pivot);
    this.group.add(this.steering);
    const local = (p: THREE.Vector3) => p.clone().sub(pivot);
    this.frontWheel = buildWheel(r, tyre, 0);
    this.frontWheel.position.copy(local(v(0, r, -0.44)));
    this.steering.add(this.frontWheel);
    for (const sx of [-0.03, 0.03]) this.steering.add(tube(local(v(sx, r, -0.44)), local(v(sx, 0.24, -0.39)), 0.012, body));
    const stemTop = v(0, 1.0, -0.33);
    this.steering.add(tube(local(v(0, 0.22, -0.39)), local(stemTop), 0.022, body));
    const collar = mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.06, 6), mat(PALETTE.cream, 0.5));
    collar.position.copy(local(v(0, 0.62, -0.36)));
    this.steering.add(collar);
    this.steering.add(tube(local(v(-0.23, 1.0, -0.33)), local(v(0.23, 1.0, -0.33)), 0.014, mat(PALETTE.metal, 0.35, 0.6)));
    for (const sx of [-0.21, 0.21]) {
      const g = mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.1, 6), mat('#111827', 0.85));
      g.rotation.z = Math.PI / 2;
      g.position.copy(local(v(sx, 1.0, -0.33)));
      this.steering.add(g);
    }
  }

  update(deltaSec: number, speed: number, steer: number): void {
    this.wheelSpin -= (speed / SCOOTER_GEOMETRY.wheelRadius) * deltaSec;
    this.frontWheel.rotation.x = this.wheelSpin;
    this.rearWheel.rotation.x = this.wheelSpin;
    this.steering.rotation.y = THREE.MathUtils.lerp(this.steering.rotation.y, -steer * SCOOTER_GEOMETRY.maxSteer, Math.min(1, deltaSec * 8));
  }
}

/** Monopatí: taula amb les puntes aixecades, dos eixos i quatre rodes petites. */
class SkateboardRig extends BaseRig implements VehicleRig {
  readonly kind = 'patinet' as const;
  readonly headlight = null;
  private readonly wheels: THREE.Mesh[] = [];
  private readonly trucks: THREE.Group[] = [];

  constructor(setup: VehicleSetup) {
    super(setup);
    this.group.name = 'Vehicle_Monopati';
    const { wheelRadius: r, deckHeight: h } = SKATE_GEOMETRY;
    const wide = { estandard: 0.045, urbanes: 0.065, lleugeres: 0.03 }[setup.wheels];
    const gripTape = mat('#111827', 0.95);
    const deck = mesh(new THREE.BoxGeometry(0.21, 0.022, 0.62), this.paint);
    deck.position.set(0, h - 0.014, 0);
    const tape = mesh(new THREE.BoxGeometry(0.18, 0.004, 0.6), gripTape);
    tape.position.set(0, h, 0);
    this.group.add(deck, tape);
    for (const end of [-1, 1]) {
      const tip = mesh(new THREE.CylinderGeometry(0.105, 0.105, 0.022, 10, 1, false, end < 0 ? Math.PI / 2 : -Math.PI / 2, Math.PI), this.paint);
      tip.scale.z = 1.5;
      tip.position.set(0, h - 0.012, end * 0.305);
      tip.rotation.x = -end * 0.32;
      this.group.add(tip);
      const truck = new THREE.Group();
      truck.position.set(0, r, end * 0.22);
      const axle = mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.2, 6), mat(PALETTE.metal, 0.35, 0.6));
      axle.rotation.z = Math.PI / 2;
      const base = mesh(new THREE.BoxGeometry(0.06, h - r - 0.02, 0.07), mat(PALETTE.metal, 0.4, 0.5));
      base.position.y = (h - r - 0.02) / 2;
      truck.add(axle, base);
      for (const sx of [-0.095, 0.095]) {
        const w = mesh(new THREE.CylinderGeometry(r, r, wide, 10), mat(PALETTE.cream, 0.6));
        w.rotation.z = Math.PI / 2;
        w.position.x = sx;
        truck.add(w);
        this.wheels.push(w);
      }
      this.group.add(truck);
      this.trucks.push(truck);
    }
  }

  update(deltaSec: number, speed: number, steer: number): void {
    this.wheelSpin -= (speed / SKATE_GEOMETRY.wheelRadius) * deltaSec;
    for (const w of this.wheels) w.rotation.set(this.wheelSpin, 0, Math.PI / 2);
    // Els eixos giren cap a dins del revolt, un al revés de l'altre
    this.trucks.forEach((t, i) => (t.rotation.y = (i === 0 ? -1 : 1) * steer * 0.2));
  }
}

export function buildVehicle(setup: VehicleSetup): VehicleRig {
  if (setup.model === 'monopati') return new SkateboardRig(setup);
  return setup.model === 'patinet_urba' ? new ScooterRig(setup) : new BicycleRig(setup);
}
