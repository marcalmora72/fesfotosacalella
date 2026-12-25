import * as THREE from 'three';

/**
 * Cotxes aparcats: models propis i genèrics, sense marques ni logotips, fets per codi.
 *
 * Eixos del cotxe: x endavant, y amunt, z a la dreta; l'origen és a terra, al centre.
 * De cada tipus en surten dues versions:
 *  - de prop: `gloss` (planxa i vidres, es tenyeix amb el color del cotxe) i `trim` (llums, llandes,
 *    pneumàtics i matrícules, que no es tenyeixen);
 *  - de mitja distància: una sola malla amb la mateixa silueta i molts menys triangles.
 * Els vidres van dins de `gloss` perquè són gairebé negres: el tint no s'hi nota i s'estalvia una malla.
 */

export type CarTypeId = 'urba' | 'compacte' | 'berlina' | 'familiar' | 'suv' | 'furgoneta';

type Point = readonly [x: number, y: number];
type Vec = readonly [x: number, y: number, z: number];

interface CarSpec {
  length: number;
  width: number;
  wheelbase: number;
  wheelR: number;
  /** Del morro a l'eix del davant (m). */
  frontOverhang: number;
  clearance: number;
  /** Línia de capó, cintura i maleter, del morro a la cua. */
  belt: Point[];
  /** Perfil de la cabina: base del parabrisa, sostre i base de la lluneta. */
  cabin: Point[];
  /** Quant s'estreny la cabina de la cintura al sostre, per banda (m). */
  tumble: number;
  /** Trams [darrere, davant] de les finestres laterals. */
  windows: Point[];
  /** Juntes de les portes. */
  doors: number[];
  /** Baixos i passos de roda de plàstic negre. */
  cladding?: boolean;
  roofRails?: boolean;
  spokes: number;
}

const SPECS: Record<CarTypeId, CarSpec> = {
  urba: {
    length: 3.6, width: 1.64, wheelbase: 2.36, wheelR: 0.29, frontOverhang: 0.66, clearance: 0.19,
    belt: [[1.8, 0.8], [1.5, 0.89], [1.0, 0.95], [-1.45, 0.98], [-1.8, 0.94]],
    cabin: [[1.08, 0.92], [0.38, 1.42], [-0.3, 1.49], [-1.25, 1.42], [-1.72, 0.94]],
    tumble: 0.15, windows: [[-0.42, 0.95], [-1.6, -0.5]], doors: [0.82, -0.46], spokes: 5,
  },
  compacte: {
    length: 4.12, width: 1.76, wheelbase: 2.58, wheelR: 0.32, frontOverhang: 0.82, clearance: 0.18,
    belt: [[2.06, 0.78], [1.75, 0.87], [1.0, 0.95], [-1.7, 1.0], [-2.06, 0.95]],
    cabin: [[1.06, 0.92], [0.24, 1.39], [-0.5, 1.46], [-1.45, 1.39], [-1.95, 0.96]],
    tumble: 0.17, windows: [[-0.18, 0.95], [-1.06, -0.26], [-1.7, -1.13]], doors: [0.82, -0.22, -1.1], spokes: 5,
  },
  berlina: {
    length: 4.5, width: 1.78, wheelbase: 2.7, wheelR: 0.32, frontOverhang: 0.86, clearance: 0.17,
    belt: [[2.25, 0.76], [1.95, 0.84], [1.05, 0.92], [-1.4, 0.98], [-2.1, 0.99], [-2.25, 0.94]],
    cabin: [[1.12, 0.89], [0.26, 1.35], [-0.45, 1.42], [-0.98, 1.37], [-1.72, 0.96]],
    tumble: 0.18, windows: [[-0.2, 1.0], [-1.45, -0.28]], doors: [0.86, -0.24, -1.12], spokes: 6,
  },
  familiar: {
    length: 4.5, width: 1.78, wheelbase: 2.68, wheelR: 0.32, frontOverhang: 0.85, clearance: 0.18,
    belt: [[2.25, 0.77], [1.95, 0.85], [1.05, 0.93], [-1.95, 1.0], [-2.25, 0.95]],
    cabin: [[1.12, 0.9], [0.28, 1.38], [-0.5, 1.45], [-1.75, 1.42], [-2.14, 0.96]],
    tumble: 0.17, windows: [[-0.18, 1.0], [-1.06, -0.26], [-1.95, -1.14]], doors: [0.86, -0.22, -1.1],
    roofRails: true, spokes: 6,
  },
  suv: {
    length: 4.35, width: 1.82, wheelbase: 2.62, wheelR: 0.36, frontOverhang: 0.84, clearance: 0.24,
    belt: [[2.175, 0.91], [1.95, 0.98], [1.0, 1.06], [-1.8, 1.12], [-2.175, 1.07]],
    cabin: [[1.02, 1.03], [0.32, 1.54], [-0.45, 1.62], [-1.6, 1.57], [-2.05, 1.08]],
    tumble: 0.16, windows: [[-0.16, 0.95], [-1.06, -0.24], [-1.85, -1.14]], doors: [0.8, -0.2, -1.1],
    cladding: true, roofRails: true, spokes: 5,
  },
  furgoneta: {
    length: 4.4, width: 1.82, wheelbase: 2.78, wheelR: 0.32, frontOverhang: 0.82, clearance: 0.2,
    belt: [[2.2, 0.86], [1.98, 0.96], [1.35, 1.05], [-2.1, 1.08], [-2.2, 1.05]],
    cabin: [[1.42, 1.02], [0.78, 1.68], [0.1, 1.83], [-2.0, 1.83], [-2.14, 1.06]],
    tumble: 0.09, windows: [[0.12, 1.3]], doors: [1.1, 0.06, -0.95],
    cladding: true, spokes: 4,
  },
};

export const CAR_TYPES = Object.keys(SPECS) as CarTypeId[];

export function carSize(id: CarTypeId): { length: number; width: number; height: number } {
  const s = SPECS[id];
  return { length: s.length, width: s.width, height: Math.max(...s.cabin.map((p) => p[1])) };
}

/** Colors de les peces. `paint` és blanc: el multiplica el color de cada cotxe. */
const C = {
  paint: 0xffffff,
  glass: 0x222b34,
  seam: 0x4a4a4e,
  plastic: 0x2b2c2f,
  under: 0x0e0e10,
  contact: 0x1d1e22,
  tyre: 0x17181a,
  rim: 0xb9bdc2,
  rimDark: 0x34363a,
  headlight: 0xc6d2d9,
  tail: 0xb3161b,
  plate: 0xf2f2ee,
  plateBlue: 0x1f4fa3,
  plateInk: 0x33353a,
};

const lerp = THREE.MathUtils.lerp;

function sample(points: readonly Point[], x: number): number {
  const sorted = [...points].sort((a, b) => a[0] - b[0]);
  if (x <= sorted[0][0]) return sorted[0][1];
  for (let i = 1; i < sorted.length; i += 1) {
    const [x1, y1] = sorted[i];
    const [x0, y0] = sorted[i - 1];
    if (x <= x1) return lerp(y0, y1, (x - x0) / (x1 - x0));
  }
  return sorted[sorted.length - 1][1];
}

/** Part d'un polígon convex on nx·x + ny·y ≤ c. */
function clip(poly: Point[], nx: number, ny: number, c: number): Point[] {
  const out: Point[] = [];
  poly.forEach((a, i) => {
    const b = poly[(i + 1) % poly.length];
    const da = nx * a[0] + ny * a[1] - c;
    const db = nx * b[0] + ny * b[1] - c;
    if (da <= 0) out.push(a);
    if (da < 0 !== db < 0 && da !== db) {
      const t = da / (da - db);
      out.push([lerp(a[0], b[0], t), lerp(a[1], b[1], t)]);
    }
  });
  return out;
}

/** Acumula triangles amb color per vèrtex. */
class Shell {
  private readonly position: number[] = [];
  private readonly color: number[] = [];

  /** Polígon convex, en sentit antihorari vist de fora. `flip` el gira per a la banda esquerra. */
  face(hex: number, points: readonly Vec[], flip = false): void {
    const c = new THREE.Color(hex);
    for (let i = 1; i + 1 < points.length; i += 1) {
      const tri = flip ? [points[0], points[i + 1], points[i]] : [points[0], points[i], points[i + 1]];
      if (area(tri) < 1e-6) continue;
      for (const p of tri) {
        this.position.push(...p);
        this.color.push(c.r, c.g, c.b);
      }
    }
  }

  box(hex: number, x: number, y: number, z: number, w: number, h: number, d: number): void {
    const [x0, x1, y0, y1, z0, z1] = [x - w / 2, x + w / 2, y - h / 2, y + h / 2, z - d / 2, z + d / 2];
    this.face(hex, [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]]);
    this.face(hex, [[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]]);
    this.face(hex, [[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]]);
    this.face(hex, [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]]);
    this.face(hex, [[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]]);
  }

  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.position, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.color, 3));
    g.computeVertexNormals();
    return g;
  }
}

function area([a, b, c]: readonly Vec[]): number {
  const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  return Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) / 2;
}

/** Alçades fixes de la carrosseria: baix de porta, para-xocs i base dels llums. */
const SILL_Y = 0.32;
const BUMPER_Y = 0.44;
const LIGHT_Y = 0.55;
const ARCH_GAP = 0.06;
const SHOULDER_DROP = 0.07;

class CarBuilder {
  private readonly front: number;
  private readonly rear: number;
  private readonly axles: [number, number];
  private readonly lift: number;

  constructor(
    private readonly spec: CarSpec,
    private readonly gloss: Shell,
    private readonly trim: Shell,
    private readonly isDetailed: boolean
  ) {
    this.front = spec.length / 2;
    this.rear = -spec.length / 2;
    this.axles = [this.front - spec.frontOverhang, this.front - spec.frontOverhang - spec.wheelbase];
    // Un tot terreny és tot ell més alt: para-xocs i llums pugen amb la distància a terra
    this.lift = (spec.clearance - 0.18) * 1.6;
  }

  build(): void {
    this.body();
    this.cabin();
    for (const x of this.axles) for (const side of [1, -1]) this.wheel(x, side);
    if (this.isDetailed) this.details();
  }

  // ---------------------------------------------------------------- Carrosseria

  /** Planta: s'arrodoneix cap al morro i cap a la cua. */
  private halfWidth(x: number): number {
    const end = Math.min(this.front - x, x - this.rear);
    return (this.spec.width / 2) * sample([[0, 0.8], [0.06, 0.89], [0.25, 0.965], [0.6, 1]], end);
  }

  private bottom(x: number): number {
    const { clearance, wheelR } = this.spec;
    if (this.isDetailed) {
      const r = wheelR + ARCH_GAP;
      for (const axle of this.axles) {
        const dx = Math.abs(x - axle);
        if (dx <= r + 1e-6) return wheelR + Math.sqrt(Math.max(0, r * r - dx * dx));
      }
    }
    const end = Math.min(this.front - x, x - this.rear);
    return clearance + (end < 0.06 ? 0.05 : 0);
  }

  /** Secció a la posició x: punts (y, z) de baix a dalt per la banda dreta. */
  private section(x: number): Point[] {
    const half = this.halfWidth(x);
    const top = sample(this.spec.belt, x);
    const shoulder = top - SHOULDER_DROP;
    const low = this.bottom(x);
    const levels = this.isDetailed ? [low, SILL_Y, BUMPER_Y, LIGHT_Y] : [low, LIGHT_Y];
    const rows: Point[] = levels.map((level, i) => {
      const y = i === 0 ? level : Math.min(shoulder, Math.max(low, level + this.lift));
      return [y, half * sample([[0.18, 0.95], [0.5, 1], [0.9, 0.985]], y - this.lift)];
    });
    rows.push([shoulder, half * 0.975], [top, half * 0.89]);
    return rows;
  }

  private stations(): number[] {
    const { front, rear } = this;
    const xs = [front, front - 0.25, rear + 0.25, rear, ...this.spec.belt.map((p) => p[0])];
    if (this.isDetailed) {
      xs.push(front - 0.06, front - 0.6, rear + 0.06, rear + 0.6);
      const r = this.spec.wheelR + ARCH_GAP;
      for (const axle of this.axles) {
        for (let k = 0; k <= 8; k += 1) xs.push(axle + r * Math.cos((Math.PI * k) / 8));
        xs.push(axle + r + 0.012, axle - r - 0.012);
      }
    }
    xs.sort((a, b) => a - b);
    return xs.filter((x, i) => i === 0 || x - xs[i - 1] > 0.004);
  }

  private body(): void {
    const { cladding, width, clearance } = this.spec;
    const xs = this.stations();
    const sections = xs.map((x) => this.section(x));
    const lightRow = this.isDetailed ? 3 : 1;
    const innerZ = width / 2 - 0.26;
    for (let i = 0; i + 1 < xs.length; i += 1) {
      const [a, b] = [sections[i], sections[i + 1]];
      const [xa, xb] = [xs[i], xs[i + 1]];
      const middle = (xa + xb) / 2;
      const isFront = middle > this.front - 0.25;
      const isRear = middle < this.rear + 0.25;
      for (const side of [1, -1]) {
        for (let r = 0; r + 1 < a.length; r += 1) {
          let shell = this.gloss;
          let hex = C.paint;
          if (r === lightRow && (isFront || isRear)) {
            shell = this.trim;
            hex = isFront ? C.headlight : C.tail;
          } else if (r === 0 && this.isDetailed && (cladding || isFront || isRear)) hex = C.plastic;
          else if (r === 1 && cladding && this.isDetailed && !isFront && !isRear && this.nearAxle(middle)) hex = C.plastic;
          shell.face(
            hex,
            [
              [xa, a[r][0], side * a[r][1]],
              [xb, b[r][0], side * b[r][1]],
              [xb, b[r + 1][0], side * b[r + 1][1]],
              [xa, a[r + 1][0], side * a[r + 1][1]],
            ],
            side < 0
          );
        }
        const last = a.length - 1;
        const crown = 0.03;
        this.gloss.face(
          C.paint,
          [
            [xa, a[last][0], side * a[last][1]],
            [xb, b[last][0], side * b[last][1]],
            [xb, b[last][0] + crown, 0],
            [xa, a[last][0] + crown, 0],
          ],
          side < 0
        );
        // Volta interior del pas de roda i cantell de sota
        if (this.isDetailed) {
          this.gloss.face(
            C.under,
            [
              [xa, a[0][0], side * innerZ],
              [xb, b[0][0], side * innerZ],
              [xb, b[0][0], side * b[0][1]],
              [xa, a[0][0], side * a[0][1]],
            ],
            side < 0
          );
        }
      }
    }
    this.gloss.box(C.under, 0, clearance + 0.25, 0, this.spec.length - 0.3, 0.5, innerZ * 2);
    // Ombra de contacte: l'ombra del sol sola deixa el cotxe com si surés
    const [sx, sz] = [this.spec.length / 2 - 0.16, width / 2 - 0.12];
    this.trim.face(C.contact, [[-sx, 0.035, sz], [sx, 0.035, sz], [sx, 0.035, -sz], [-sx, 0.035, -sz]]);
    this.endCap(sections[sections.length - 1], this.front, 1);
    this.endCap(sections[0], this.rear, -1);
  }

  private nearAxle(x: number): boolean {
    return this.axles.some((axle) => Math.abs(axle - x) < this.spec.wheelR + ARCH_GAP);
  }

  /** Cara del morro (dir = 1) o de la cua (dir = -1): llums als costats, graella i entrada d'aire al mig. */
  private endCap(section: readonly Point[], x: number, dir: 1 | -1): void {
    const lightRow = this.isDetailed ? 3 : 1;
    const last = section.length - 1;
    for (let r = 0; r < last; r += 1) {
      const [y0, z0] = section[r];
      const [y1, z1] = section[r + 1];
      const split = 0.64;
      for (const [from, to, isSide] of [[-1, -split, true], [-split, split, false], [split, 1, true]] as const) {
        let shell = this.gloss;
        let hex = C.paint;
        if (r === lightRow && isSide) {
          shell = this.trim;
          hex = dir > 0 ? C.headlight : C.tail;
        } else if (r === lightRow && dir > 0) hex = C.plastic;
        else if (this.isDetailed && (r === 0 || (r === 1 && dir > 0 && !isSide))) hex = C.plastic;
        shell.face(hex, [[x, y0, to * z0], [x, y0, from * z0], [x, y1, from * z1], [x, y1, to * z1]], dir < 0);
      }
    }
    const [y, z] = section[last];
    this.gloss.face(C.paint, [[x, y, z], [x, y, -z], [x, y + 0.03, 0]], dir < 0);
  }

  // ---------------------------------------------------------------- Cabina

  private cabinHalf(y: number): number {
    const { cabin, width, tumble } = this.spec;
    const base = Math.min(cabin[0][1], cabin[cabin.length - 1][1]);
    const top = Math.max(...cabin.map((p) => p[1]));
    return (width / 2) * 0.89 - 0.015 - tumble * Math.max(0, (y - base) / (top - base));
  }

  private cabin(): void {
    const { cabin, windows } = this.spec;
    const last = cabin.length - 1;
    const edge = cabin.map(([x, y], i): Point => [x, i === 0 || i === last ? y : y - 0.05]);
    const inner = cabin.map(([x, y], i): Vec => [x, y, this.cabinHalf(y) - (i === 0 || i === last ? 0.06 : 0.11)]);
    const at = ([x, y]: Point, side: number, out = 0): Vec => [x, y, side * (this.cabinHalf(y) + out)];
    const sideHex = this.isDetailed || windows.length < 2 ? C.paint : C.glass;

    for (const side of [1, -1]) {
      this.gloss.face(sideHex, edge.map((p) => at(p, side)), side < 0);
      for (let i = 0; i < last; i += 1) {
        const [p, q] = [inner[i], inner[i + 1]];
        this.gloss.face(
          C.paint,
          [at(edge[i + 1], side), at(edge[i], side), [p[0], p[1], side * p[2]], [q[0], q[1], side * q[2]]],
          side < 0
        );
      }
      if (this.isDetailed || windows.length < 2) for (const w of windows) this.sideWindow(edge, w, side, at);
    }
    for (let i = 0; i < last; i += 1) {
      const [p, q] = [inner[i], inner[i + 1]];
      const isGlass = i === 0 || i === last - 1;
      const corners: Vec[] = [[p[0], p[1], p[2]], [p[0], p[1], -p[2]], [q[0], q[1], -q[2]], [q[0], q[1], q[2]]];
      this.gloss.face(isGlass && !this.isDetailed ? C.glass : C.paint, corners);
      if (isGlass && this.isDetailed) this.screen(p, q, i === 0);
    }
  }

  private sideWindow(edge: Point[], [x0, x1]: Point, side: number, at: (p: Point, s: number, out?: number) => Vec): void {
    // El perfil va del davant al darrere passant pel sostre: antihorari vist des de la dreta
    let poly: Point[] = [...edge];
    edge.forEach((a, i) => {
      const b = edge[(i + 1) % edge.length];
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const n: Point = [(b[1] - a[1]) / length, -(b[0] - a[0]) / length];
      const inset = i === 0 ? 0.05 : i === edge.length - 2 ? 0.1 : i === edge.length - 1 ? 0.045 : 0.035;
      poly = clip(poly, n[0], n[1], n[0] * a[0] + n[1] * a[1] - inset);
    });
    poly = clip(clip(poly, 1, 0, x1), -1, 0, -x0);
    if (poly.length < 3) return;
    this.gloss.face(C.glass, poly.map((p) => at(p, side, 0.007)), side < 0);
  }

  /** Vidre del parabrisa o de la lluneta, una mica per damunt de la planxa. */
  private screen(p: Vec, q: Vec, isWindscreen: boolean): void {
    const length = Math.hypot(q[0] - p[0], q[1] - p[1]);
    const [ux, uy] = [(q[0] - p[0]) / length, (q[1] - p[1]) / length];
    const lift = 0.009;
    const low = isWindscreen ? 0.05 : length * 0.62;
    const high = isWindscreen ? length - 0.05 : 0.06;
    const point = (t: number, side: number): Vec => {
      const z = lerp(p[2], q[2], t / length) - 0.045;
      return [p[0] + ux * t + uy * lift, p[1] + uy * t - ux * lift, side * z];
    };
    const [a, b] = isWindscreen ? [low, high] : [high, low];
    this.gloss.face(C.glass, [point(a, 1), point(a, -1), point(b, -1), point(b, 1)]);
  }

  // ---------------------------------------------------------------- Rodes i detalls

  private wheel(x: number, side: number): void {
    const { wheelR: r, width, spokes } = this.spec;
    const n = this.isDetailed ? 16 : 8;
    const face = side * (width / 2 - (this.isDetailed ? 0.025 : -0.012));
    const ring = (radius: number, k: number, count: number, z: number): Vec => {
      const a = (2 * Math.PI * k) / count;
      return [x + radius * Math.cos(a), r + radius * Math.sin(a), z];
    };
    const flip = side < 0;
    if (!this.isDetailed) {
      this.trim.face(C.tyre, Array.from({ length: n }, (_, k) => ring(r, k, n, face)), flip);
      return;
    }
    const back = face - side * 0.2;
    const rimR = r * 0.68;
    const deep = face - side * 0.035;
    for (let k = 0; k < n; k += 1) {
      this.trim.face(C.tyre, [ring(r, k, n, back), ring(r, k + 1, n, back), ring(r, k + 1, n, face), ring(r, k, n, face)], !flip);
      this.trim.face(C.tyre, [ring(r, k, n, face), ring(r, k + 1, n, face), ring(rimR, k + 1, n, face), ring(rimR, k, n, face)], flip);
      this.trim.face(C.rimDark, [ring(rimR, k, n, face), ring(rimR, k + 1, n, face), [x, r, deep]], flip);
    }
    for (let k = 0; k < spokes; k += 1) {
      const a = (2 * Math.PI * (k + 0.25)) / spokes;
      const [c, s] = [Math.cos(a), Math.sin(a)];
      const [w0, w1] = [0.035, 0.03];
      const p = (d: number, w: number, z: number): Vec => [x + c * d - s * w, r + s * d + c * w, z];
      const z1 = face - side * 0.006;
      const z0 = face - side * 0.018;
      this.trim.face(C.rim, [p(0.02, -w0, z0), p(rimR, -w1, z1), p(rimR, w1, z1), p(0.02, w0, z0)], flip);
    }
    const hub = Array.from({ length: 6 }, (_, k) => ring(0.055, k, 6, face - side * 0.012));
    this.trim.face(C.rim, hub, flip);
  }

  private details(): void {
    const { doors, cabin, roofRails, width, cladding } = this.spec;
    const cowl = cabin[0];
    for (const side of [1, -1]) {
      for (const x of doors) this.seam(x, side);
      // Manetes: una per porta, a la banda del darrere
      for (const x of doors.slice(1)) {
        const y = sample(this.spec.belt, x) - SHOULDER_DROP - 0.03;
        this.gloss.box(C.seam, x + 0.17, y, side * (this.halfWidth(x) * 0.98), 0.17, 0.028, 0.035);
      }
      const mirrorX = cowl[0] - 0.3;
      const mirrorY = sample(this.spec.belt, mirrorX) + 0.09;
      this.gloss.box(cladding ? C.plastic : C.paint, mirrorX, mirrorY, side * (width / 2 + 0.03), 0.11, 0.13, 0.2);
      this.gloss.box(C.plastic, mirrorX, mirrorY - 0.07, side * (width / 2 - 0.08), 0.06, 0.04, 0.12);
      if (roofRails) {
        const from = cabin[1][0] - 0.12;
        const to = cabin[cabin.length - 2][0] + 0.05;
        const y = Math.max(...cabin.map((p) => p[1])) + 0.015;
        this.gloss.box(C.plastic, (from + to) / 2, y, side * (this.cabinHalf(y) - 0.09), from - to, 0.035, 0.03);
      }
    }
    this.plate(this.front, 1);
    this.plate(this.rear, -1);
    // Tercera llum de fre
    const rearTop = cabin[cabin.length - 2];
    this.trim.box(C.tail, rearTop[0] - 0.045, rearTop[1] - 0.03, 0, 0.03, 0.025, 0.3);
  }

  /** Junta de porta: una ratlla fina que segueix la planxa. */
  private seam(x: number, side: number): void {
    const rows = this.section(x).filter(([y], i, all) => i === 0 || y - all[i - 1][0] > 0.01);
    for (let r = 0; r + 1 < rows.length - 1; r += 1) {
      const [y0, z0] = rows[r];
      const [y1, z1] = rows[r + 1];
      const quad: Vec[] = [
        [x - 0.007, y0, side * (z0 + 0.005)],
        [x + 0.007, y0, side * (z0 + 0.005)],
        [x + 0.007, y1, side * (z1 + 0.005)],
        [x - 0.007, y1, side * (z1 + 0.005)],
      ];
      this.gloss.face(C.seam, quad, side < 0);
    }
  }

  /** Matrícula genèrica: franja blava i uns traços en lloc de cap número llegible. */
  private plate(x: number, dir: 1 | -1): void {
    const y = (dir > 0 ? 0.4 : 0.53) + this.lift;
    this.trim.box(C.plate, x + dir * 0.008, y, 0, 0.018, 0.11, 0.5);
    this.trim.box(C.plateBlue, x + dir * 0.0095, y, -dir * -0.232, 0.018, 0.106, 0.036);
    for (const [z, w] of [[-0.09, 0.2], [0.12, 0.14]]) {
      for (let k = 0; k < Math.round(w / 0.05); k += 1) {
        this.trim.box(C.plateInk, x + dir * 0.0095, y, -dir * (z - w / 2 + k * 0.05 + 0.02), 0.018, 0.06, 0.028);
      }
    }
  }
}

export interface CarGeometry {
  gloss: THREE.BufferGeometry;
  trim: THREE.BufferGeometry;
  /** Versió de mitja distància, tota en una malla. */
  simple: THREE.BufferGeometry;
}

export function buildCarGeometry(id: CarTypeId): CarGeometry {
  const gloss = new Shell();
  const trim = new Shell();
  new CarBuilder(SPECS[id], gloss, trim, true).build();
  const simple = new Shell();
  new CarBuilder(SPECS[id], simple, simple, false).build();
  return { gloss: gloss.geometry(), trim: trim.geometry(), simple: simple.geometry() };
}

/** Cotxe de molt lluny: dues caixes de mida unitat (1 × 1 × 1) que cada tipus estira a la seva mida. */
export function buildFarCarGeometry(): THREE.BufferGeometry {
  const shell = new Shell();
  shell.box(C.paint, 0, 0.36, 0, 1, 0.5, 1);
  shell.box(C.glass, -0.05, 0.77, 0, 0.6, 0.34, 0.84);
  shell.box(C.paint, -0.05, 0.96, 0, 0.52, 0.06, 0.8);
  return shell.geometry();
}
