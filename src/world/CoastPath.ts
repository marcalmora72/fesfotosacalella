import * as THREE from 'three';
import type { CalellaLoader } from '../CalellaLoader';
import { registerWetSurface } from '../style/LowPolyStyle';
import { CoastBuilder, paint, type Point } from './CoastBuilder';
import type { CoastTerrain } from './CoastTerrain';

/**
 * El camí a peu de la costa: del Passeig de Garbí al far per la passera i les escales, la volta de l'aparcament, el pont de
 * fusta que creua la N-II cap a Les Torretes, el mirador de la Roca Grossa, la baixada a la cala i la mateixa roca.
 *
 * Traçat i contorn de la roca: OpenStreetMap. Cotes: LiDAR de l'ICGC. Amplades de l'asfalt: ortofoto de l'ICGC 2025.
 * El pont (bigues i barana de fusta, dos pilars blancs) i el mur del mirador s'han fet mirant imatges a peu de carrer.
 * PROVISIONAL: barana de la passera i de les escales, amplada dels senders, i alçada i relleu de la Roca Grossa.
 */

type Path = CoastTerrain['data']['camins'][number];
type P3 = readonly [x: number, z: number, y: number];

const LIFT_M = 0.05;
const RISER_M = 0.17;
const PLANK_M = 0.24;
/** La passera s'aixeca una mica del terreny, menys als extrems. */
const BOARDWALK_LIFT_M = 0.35;
const BRIDGE_BEAM_M = 0.95;
const RAIL_M = 1.05;
/** El mur baix del mirador; a la resta de la vora hi ha tanca de fusta. */
const WALL_X = [-1534, -1500] as const;

/** On el vial del mirador troba la vorera del viaducte. */
const VIADUCT_WALK_X = -1571;

/** Contorn de la Roca Grossa a flor d'aigua (OpenStreetMap, via 702274101 i 702274102). */
const BIG_ROCK: readonly Point[] = [
  [-1551, 986.3], [-1556.5, 988], [-1557.8, 988.8], [-1558.1, 993.4], [-1559.3, 1004.6], [-1550.7, 1002.9], [-1546.3, 1000.2],
  [-1543.5, 999.9], [-1540.8, 998.3], [-1536.9, 993.4], [-1535.8, 991.6], [-1535.9, 988.7], [-1538.9, 985.8], [-1542.4, 985.7],
];
/** Talús i mar entre el mirador i la roca: no s'hi camina, però no tapen la vista. */
const VIEW_TO_ROCK: readonly Point[] = [[-1650, 908], [-1575, 890], [-1552, 915], [-1535, 922], [-1470, 868], [-1440, 860], [-1440, 1015], [-1650, 1015]];
const BIG_ROCK_TOP: Point = [-1544.5, 992.3];
const BIG_ROCK_M = 9.5;
/** Esculls del voltant: x, z, radi i alçada. */
const REEFS: readonly (readonly [number, number, number, number])[] = [
  [-1562.5, 997, 2.4, 1.1], [-1533, 996, 1.9, 0.9], [-1539, 1003, 2.6, 0.7], [-1497.5, 962, 5.2, 1.8], [-1503, 963.5, 2.6, 1.1], [-1566, 1005, 1.6, 0.5],
];

export class CoastPath extends CoastBuilder {
  protected readonly materials: Record<string, THREE.Material> = {
    asfalt: paint(0x85847f, 0.85),
    llosa: paint(0xc4bcae),
    terra: paint(0xc9ad80, 1),
    pintura: paint(0xf1f1ec, 0.6),
    formigo: paint(0xb3aea3),
    mur: paint(0xcbb99c),
    fusta: paint(0x6d4430, 0.85),
    tauler: paint(0x94705a, 0.9),
    pilar: paint(0xe8e6e0, 0.8),
    roca: paint(0x9b6a50, 1),
    roca_clara: paint(0xcdbba5, 1),
    roca_fosca: paint(0x4b3f37, 0.8),
  };

  constructor(scene: THREE.Scene, loader: CalellaLoader, private readonly coast: CoastTerrain) {
    super(loader);
    this.group.name = 'Calella_Cami_Costa';
    this.addPavement();
    this.addCarParkLines();
    for (const path of coast.data.camins) {
      if (path.tipus === 'escales') this.addStairs(path);
      else if (path.tipus === 'passera') this.addBoardwalk(path);
      else if (path.tipus === 'pont') this.addFootbridge(path);
    }
    this.addViaductWalk();
    this.addLookout();
    this.addBigRock();
    for (const reef of REEFS) this.addReef(...reef);
    registerWetSurface(this.materials.asfalt as THREE.MeshStandardMaterial);
    this.mergeParts();
    scene.add(this.group);
  }

  private ground(x: number, z: number): number {
    return this.coast.heightAt(x, z) ?? this.loader.terrainHeight(x, z);
  }

  // --- Arran de terra ----------------------------------------------------------------------------------------------------

  private addPavement(): void {
    for (const [name, flat] of Object.entries(this.coast.data.paviment)) {
      const out: number[] = [];
      for (let k = 0; k < flat.length; k += 2) {
        const [x, z] = [flat[k] / 10, flat[k + 1] / 10];
        out.push(x, this.ground(x, z) + LIFT_M, z);
      }
      this.soup(name, out);
    }
  }

  /** Places en bateria, a banda i banda del carril de l'aparcament. */
  private addCarParkLines(): void {
    const rows: readonly (readonly [Point, Point, number])[] = [[[-1306, 786.5], [-1262, 780.8], 4.6], [[-1296, 796.6], [-1268, 792.4], -4.4]];
    for (const [from, to, depth] of rows) {
      const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
      const [ux, uz] = [(to[0] - from[0]) / length, (to[1] - from[1]) / length];
      for (let d = 0; d <= length; d += 2.5) {
        const a: Point = [from[0] + ux * d, from[1] + uz * d];
        const b: Point = [a[0] - uz * depth, a[1] + ux * depth];
        const [ya, yb] = [this.ground(...a) + LIFT_M + 0.015, this.ground(...b) + LIFT_M + 0.015];
        this.beam('pintura', a, b, 0.1, [ya - 0.03, yb - 0.03], [ya, yb]);
      }
    }
  }

  private addStairs({ punts, mig }: Path): void {
    for (let k = 0; k + 1 < punts.length; k += 1) {
      const [a, b] = [punts[k], punts[k + 1]];
      const steps = Math.max(1, Math.round(Math.abs(b[2] - a[2]) / RISER_M));
      for (let i = 0; i < steps; i += 1) {
        const [p, q] = [lerp3(a, b, i / steps), lerp3(a, b, (i + 1) / steps)];
        const y = (p[2] + q[2]) / 2 + 0.04;
        this.beam('formigo', [p[0], p[1]], [q[0], q[1]], mig * 2, [y - 0.6, y - 0.6], [y, y]);
      }
    }
    this.woodRail(punts.map(([x, z, y]): P3 => [x, z, y]), this.seaSign(punts) * (mig + 0.1), 2);
  }

  /** Costat on el terreny baixa més: 1 a la dreta de qui segueix el camí, -1 a l'esquerra. */
  private seaSign(line: readonly P3[]): 1 | -1 {
    let sum = 0;
    for (let k = 0; k + 1 < line.length; k += 1) {
      const [right, left] = [offset(line, k, 3), offset(line, k, -3)];
      sum += this.ground(...left) - this.ground(...right);
    }
    return sum >= 0 ? 1 : -1;
  }

  // --- Fusta -----------------------------------------------------------------------------------------------------------------

  /** Barana de fusta: muntants i tres travessers, a `side` metres de l'eix. `skip` hi deixa passos. */
  private woodRail(line: readonly P3[], side: number, bars = 3, skip: (p: Point) => boolean = () => false): void {
    for (let k = 0; k + 1 < line.length; k += 1) {
      const [a, b] = [offset(line, k, side), offset(line, k + 1, side)];
      if (skip(a) || skip(b)) continue;
      const [ya, yb] = [line[k][2], line[k + 1][2]];
      this.post('fusta', a, 0.11, ya - 0.5, ya + RAIL_M);
      for (let i = 1; i <= bars; i += 1) {
        const h = (RAIL_M * i) / bars;
        const thick = i === bars ? 0.09 : 0.12;
        this.beam('fusta', a, b, i === bars ? 0.13 : 0.05, [ya + h - thick, yb + h - thick], [ya + h, yb + h]);
      }
    }
  }

  private post(material: string, [x, z]: Point, size: number, bottom: number, top: number): void {
    this.push(material, new THREE.BoxGeometry(size, top - bottom, size).translate(x, (top + bottom) / 2, z));
  }

  private planks(line: readonly P3[], half: number): void {
    for (let k = 0; k + 1 < line.length; k += 1) {
      const [a, b] = [line[k], line[k + 1]];
      const n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / PLANK_M));
      for (let i = 0; i < n; i += 1) {
        const [p, q] = [lerp3(a, b, (i + 0.04) / n), lerp3(a, b, (i + 0.94) / n)];
        this.beam('tauler', [p[0], p[1]], [q[0], q[1]], half * 2, [p[2] - 0.06, q[2] - 0.06], [p[2], q[2]]);
      }
    }
  }

  /** Passera de la platja del Garbí, al peu del turó del far. */
  private addBoardwalk({ punts, mig }: Path): void {
    const last = punts.length - 1;
    const line = punts.map(([x, z], k): P3 => {
      const top = Math.max(...[-mig, 0, mig].map((side) => this.ground(...offset(punts, k, side))));
      return [x, z, top + THREE.MathUtils.lerp(0.08, BOARDWALK_LIFT_M, Math.min(1, k / 3, (last - k) / 3))];
    });
    this.planks(line, mig);
    for (const side of [-mig + 0.15, mig - 0.15]) {
      for (let k = 0; k < last; k += 1) {
        const [ya, yb] = [line[k][2] - 0.06, line[k + 1][2] - 0.06];
        this.beam('fusta', offset(line, k, side), offset(line, k + 1, side), 0.14, [ya - 0.2, yb - 0.2], [ya, yb]);
        if (k % 2 === 0) this.post('fusta', offset(line, k, side), 0.16, ya - 1.2, ya);
      }
    }
    const sea = this.seaSign(line) * (mig - 0.06);
    this.woodRail(line, sea);
    for (let k = 0; k < last; k += 1) {
      this.solidEdge(offset(line, k, sea), offset(line, k + 1, sea), 0.12);
      this.loader.addWalkSurface(band(line, k, -mig, mig), (x, z) => heightOn(line, x, z));
    }
  }

  /** Pont de fusta sobre la N-II: dues bigues altes, tauler, barana i dos pilars blancs. */
  private addFootbridge({ punts, mig }: Path): void {
    const [from, to] = [punts[0], punts[punts.length - 1]];
    const ends = [this.ground(from[0], from[1]) + 0.06, this.ground(to[0], to[1]) + 0.06];
    const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
    const count = Math.round(length / 1.6);
    const line = Array.from({ length: count + 1 }, (_, k): P3 => lerp3([from[0], from[1], ends[0]], [to[0], to[1], ends[1]], k / count));
    this.planks(line, mig);
    for (const side of [-mig - 0.1, mig + 0.1]) {
      const [a, b] = [offset(line, 0, side), offset(line, count, side)];
      this.beam('fusta', a, b, 0.2, [ends[0] - BRIDGE_BEAM_M, ends[1] - BRIDGE_BEAM_M], [ends[0] + 0.04, ends[1] + 0.04]);
      this.woodRail(line, side);
    }
    // Un pilar a cada banda de la calçada; el de mar, passada la vorera
    const road = this.coast.data.carretera;
    const gap = line.map(([x, z]) => {
      const near = road.reduce((best, p) => (Math.hypot(p[0] - x, p[1] - z) < Math.hypot(best[0] - x, best[1] - z) ? p : best));
      return Math.hypot(near[0] - x, near[1] - z) - near[3];
    });
    const middle = gap.indexOf(Math.min(...gap));
    const land = middle - 1 - gap.slice(0, middle).reverse().findIndex((d) => d > 1.1);
    const sea = gap.findIndex((d, k) => k > middle && d > 3);
    for (const k of [land, sea]) {
      if (k < 0) continue;
      const [x, z, y] = line[k];
      const foot = this.ground(x, z) - 0.6;
      const top = y - BRIDGE_BEAM_M - 0.4;
      this.push('pilar', new THREE.CylinderGeometry(0.42, 0.42, top - foot, 14).translate(x, (top + foot) / 2, z));
      this.beam('pilar', offset(line, k, -mig - 0.35), offset(line, k, mig + 0.35), 0.6, [top, top], [top + 0.4, top + 0.4]);
      this.loader.addSolidFootprint([[x - 0.45, z - 0.45], [x + 0.45, z - 0.45], [x + 0.45, z + 0.45], [x - 0.45, z + 0.45]]);
    }
    this.registerBridge(line, mig);
  }

  /** Vorera de vianants enganxada al viaducte, del costat de mar. */
  private addViaductWalk(): void {
    const { carretera: road, viaducte } = this.coast.data;
    let s = 0;
    const line: P3[] = [];
    for (let k = 1; k + 1 < road.length; k += 1) {
      s += Math.hypot(road[k][0] - road[k - 1][0], road[k][1] - road[k - 1][1]);
      if (road[k][0] > VIADUCT_WALK_X || s > viaducte[1] + 9) continue;
      const [p, q] = [road[k - 1], road[k + 1]];
      const length = Math.hypot(q[0] - p[0], q[1] - p[1]);
      // Passat el viaducte, la vorera torna al voral
      const side = road[k][3] + THREE.MathUtils.lerp(1.65, -0.6, THREE.MathUtils.clamp((s - viaducte[1]) / 8, 0, 1));
      line.push([road[k][0] + ((q[1] - p[1]) / length) * side, road[k][1] - ((q[0] - p[0]) / length) * side, road[k][2] + 0.05]);
    }
    // Comença a la cota del vial i puja fins a la de la calçada
    const step = this.ground(line[0][0], line[0][1]) + LIFT_M - line[0][2];
    for (const [k, part] of [[0, 1], [1, 0.5]] as const) line[k] = [line[k][0], line[k][1], line[k][2] + step * part];
    const sea = this.seaSign(line);
    for (let k = 0; k + 1 < line.length; k += 1) {
      const [a, b] = [line[k], line[k + 1]];
      this.beam('formigo', [a[0], a[1]], [b[0], b[1]], 2, [a[2] - 0.35, b[2] - 0.35], [a[2], b[2]]);
    }
    this.woodRail(line, sea * 0.95);
    this.registerBridge(line, 0.95);
  }

  /** El tauler surt 0,8 m pels extrems, perquè s'hi pugi des del camí. */
  private registerBridge(line: readonly P3[], half: number): void {
    const out = (a: P3, b: P3): P3 => {
      const t = 0.8 / Math.hypot(a[0] - b[0], a[1] - b[1]);
      return [a[0] + (a[0] - b[0]) * t, a[1] + (a[1] - b[1]) * t, a[2]];
    };
    const n = line.length - 1;
    const long = [out(line[0], line[1]), ...line.slice(1, n), out(line[n], line[n - 1])];
    this.loader.addBridge(outline(line, half + 0.4), outline(long, half - 0.1), (x, z) => heightOn(line, x, z));
  }

  // --- Mirador -----------------------------------------------------------------------------------------------------------------

  /** Mur baix i tanca de fusta a la vora de mar del vial del mirador. */
  private addLookout(): void {
    const paths = this.coast.data.camins;
    const way = paths.find((p) => p.tipus === 'asfalt');
    if (!way) return;
    const joins = paths.filter((p) => p !== way).flatMap(({ punts }) => [punts[0], punts[punts.length - 1]]);
    const side = way.mig + 0.15;
    const isOpen = ([x, z]: Point): boolean => joins.some((p) => Math.hypot(p[0] - x, p[1] - z) < 3.6);
    const drops = (k: number): boolean => way.punts[k][2] - this.ground(...offset(way.punts, k, side + 3.5)) > 0.5;
    let run: P3[] = [];
    const flush = (): void => {
      if (run.length > 1) this.woodRail(run, 0, 2);
      run = [];
    };
    for (let k = 1; k + 1 < way.punts.length; k += 1) {
      const [a, b] = [offset(way.punts, k, side), offset(way.punts, k + 1, side)];
      const [ya, yb] = [way.punts[k][2], way.punts[k + 1][2]];
      if (isOpen(a) || isOpen(b)) {
        flush();
        continue;
      }
      const isWall = a[0] > WALL_X[0] && a[0] < WALL_X[1];
      if (isWall) {
        flush();
        this.beam('mur', a, b, 0.4, [ya - 0.8, yb - 0.8], [ya + 0.72, yb + 0.72]);
        this.beam('fusta', a, b, 0.52, [ya + 0.72, yb + 0.72], [ya + 0.82, yb + 0.82]);
      } else if (drops(k)) {
        if (run.length === 0) run.push([a[0], a[1], ya]);
        run.push([b[0], b[1], yb]);
      } else {
        flush();
        continue;
      }
      this.solidEdge(a, b, 0.2);
    }
    flush();
  }

  // --- Roca Grossa ---------------------------------------------------------------------------------------------------------------

  /** Massa de granit dins del mar: parets dretes i esquerdades, cim clar cap a llevant i un replà baix a ponent. */
  private addBigRock(): void {
    let seed = 1859;
    const random = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const around = 44;
    const contour = new THREE.CatmullRomCurve3(BIG_ROCK.map(([x, z]) => new THREE.Vector3(x, 0, z)), true).getSpacedPoints(around).slice(0, around);
    // Cada anell: part del camí cap al cim i part de l'alçada
    const rings = [[-0.12, -0.3], [0, 0.03], [0.07, 0.34], [0.17, 0.62], [0.33, 0.8], [0.55, 0.92], [0.78, 0.98], [1, 1]] as const;
    const crack = Array.from({ length: around }, (_, k) => (k % 5 === 2 ? 0.1 + random() * 0.06 : 0));
    const points = rings.map(([inward, height], r) => contour.map((p, k) => {
      const t = inward + (r > 1 && r < 6 ? crack[k] + (random() - 0.5) * 0.045 : 0);
      const x = THREE.MathUtils.lerp(p.x, BIG_ROCK_TOP[0], t);
      const z = THREE.MathUtils.lerp(p.z, BIG_ROCK_TOP[1], t);
      const shelf = THREE.MathUtils.smoothstep(x, -1554.5, -1549);
      const noise = r > 1 && r < 7 ? (random() - 0.5) * 0.9 - crack[k] * 5 : 0;
      return new THREE.Vector3(x, height * BIG_ROCK_M * (r > 1 ? 0.26 + 0.74 * shelf : 1) + noise * (0.3 + 0.7 * shelf), z);
    }));
    const byMaterial = new Map<string, number[]>();
    const face = (...corners: THREE.Vector3[]): void => {
      const normal = new THREE.Triangle(corners[0], corners[1], corners[2]).getNormal(new THREE.Vector3());
      const y = (corners[0].y + corners[1].y + corners[2].y) / 3;
      const name = y < 0.9 ? 'roca_fosca' : normal.y > 0.72 && y > 5 ? 'roca_clara' : 'roca';
      const list = byMaterial.get(name) ?? [];
      byMaterial.set(name, list);
      for (const p of corners) list.push(p.x, p.y, p.z);
    };
    const clockwise = THREE.ShapeUtils.area(contour.map((p) => new THREE.Vector2(p.x, p.z))) > 0;
    for (let r = 0; r + 1 < rings.length; r += 1) {
      for (let k = 0; k < around; k += 1) {
        const n = (k + 1) % around;
        const [a, b, c, d] = [points[r][k], points[r][n], points[r + 1][n], points[r + 1][k]];
        if (clockwise) {
          face(a, c, b);
          if (r + 2 < rings.length) face(a, d, c);
        } else {
          face(a, b, c);
          if (r + 2 < rings.length) face(a, c, d);
        }
      }
    }
    for (const [name, position] of byMaterial) this.soup(name, position);
    this.loader.addOpenView(VIEW_TO_ROCK.map(([x, z]) => [x, z]));
    this.loader.addSolidFootprint(BIG_ROCK.map(([x, z]) => [x, z]));
  }

  private addReef(x: number, z: number, radius: number, height: number): void {
    const geometry = new THREE.IcosahedronGeometry(1, 2);
    const position = geometry.getAttribute('position');
    for (let k = 0; k < position.count; k += 1) {
      const [px, py, pz] = [position.getX(k), position.getY(k), position.getZ(k)];
      const bump = 1 + 0.16 * Math.sin(px * 5 + x) * Math.cos(pz * 4 + z) + 0.08 * Math.sin(py * 9 + x);
      position.setXYZ(k, px * bump * radius, py * bump * height, pz * bump * radius * 0.75);
    }
    geometry.computeVertexNormals();
    this.push('roca_fosca', geometry.translate(x, 0, z));
  }
}

function lerp3(a: P3, b: P3, t: number): P3 {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

/** Punt a `side` metres de l'eix, a la dreta de qui el segueix. */
function offset(line: readonly P3[], k: number, side: number): Point {
  const [p, q] = [line[Math.max(0, k - 1)], line[Math.min(line.length - 1, k + 1)]];
  const length = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
  return [line[k][0] - ((q[1] - p[1]) / length) * side, line[k][1] + ((q[0] - p[0]) / length) * side];
}

function band(line: readonly P3[], k: number, from: number, to: number): [number, number][] {
  return [offset(line, k, from), offset(line, k + 1, from), offset(line, k + 1, to), offset(line, k, to)].map(([x, z]) => [x, z]);
}

function outline(line: readonly P3[], half: number): [number, number][] {
  const right = line.map((_, k) => offset(line, k, half));
  const left = line.map((_, k) => offset(line, k, -half)).reverse();
  return [...right, ...left].map(([x, z]) => [x, z]);
}

/** Cota de l'eix al punt més proper. */
function heightOn(line: readonly P3[], x: number, z: number): number {
  let best = Infinity;
  let y = line[0][2];
  for (let k = 0; k + 1 < line.length; k += 1) {
    const [a, b] = [line[k], line[k + 1]];
    const [dx, dz] = [b[0] - a[0], b[1] - a[1]];
    const t = THREE.MathUtils.clamp(((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1), 0, 1);
    const d = (a[0] + dx * t - x) ** 2 + (a[1] + dz * t - z) ** 2;
    if (d < best) [best, y] = [d, a[2] + (b[2] - a[2]) * t];
  }
  return y;
}
