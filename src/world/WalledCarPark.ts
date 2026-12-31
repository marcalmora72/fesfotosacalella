import * as THREE from 'three';
import type { CalellaLoader } from '../CalellaLoader';
import { CarPark, COLOR, placeRandom, rectangle, type CarParkPlan, type ContainerRow, type Key, type UV, type V3 } from './CarPark';
import { toWorld, type Point } from './MarketCarParkPlan';

/**
 * Aparcament tancat (El Roser, Bartrina i La Minerva), sovint entre les parets de les cases: trossos de paret vella de
 * materials diferents, cossos baixos dels patis, illot, paret de la carretera amb barana i verd que
 * treu el cap per sobre.
 *
 * Tot surt d'un fitxer de src/data (fonts i precisió, a la seva nota). Files, pintura, motos, fanals i
 * senyals: CarPark.ts. PROVISIONAL: alçades de les parets i quines places hi ha buides.
 */

const TUNING = {
  half: 0.13,
  sinkM: 0.6,
  coping: 0.06,
  island: 0.22,
  /** Fins on arriba una casa d'una planta del nivell, amb la teulada. */
  oneFloorM: 6.3,
  rail: { height: 0.95, stepM: 2, barM: 0.16 },
};

/** Material i to de cada mena de paret: el joc satura molt, i els tons de base han de ser clars. */
const STYLES: Record<string, { key: Key; color: number }> = {
  brick: { key: 'brick', color: 0xffffff },
  rubble: { key: 'brick', color: 0xcdb9a0 },
  peach: { key: 'worn', color: 0xf3cdb4 },
  ochre: { key: 'worn', color: 0xe6cfa6 },
  smoothCream: { key: 'plain', color: 0xefe6cf },
  // Mitgeres arrebossades de nou, llises
  smoothPink: { key: 'plain', color: 0xeec0ae },
  smoothTan: { key: 'plain', color: 0xf0ddc4 },
  mud: { key: 'worn', color: 0xbfae98 },
  white: { key: 'worn', color: 0xf6f2ea },
  sheet: { key: 'plain', color: 0xb9bdbb },
  concrete: { key: 'worn', color: 0xd6cfc2 },
};
const ROOFS: Record<string, number> = { tiles: COLOR.terracotta, terrace: 0xc48a68 };
const LEAVES = [0x6d8f3f, 0x5c7d36, 0x7c9a4a];
const ZERO: UV = [0, 0];

export interface WalledPlan extends CarParkPlan {
  /** Cotxes fora de les files, amb la direcció del morro. */
  parked: { at: number[]; dir: number[] }[];
  yields: { at: number[]; dir: number[] }[];
  islands: number[][][];
  /** `boards`: tanques d'anuncis [des de, fins a, baix, dalt] en metres, a la cara esquerra de `from` a `to`. */
  walls: { style: string; from: number[]; to: number[]; height: number; boards?: number[][] }[];
  /** Paret baixa amb barana de ferro a sobre. */
  roadside: { from: number[]; to: number[]; height: number }[];
  /** Cossos d'una planta dels patis: substitueixen les cases que hi posava el generador. */
  bodies: { corners: number[][]; removed: number[][]; height: number; wall: string; roof: string }[];
  bushes: number[][];
  containers: ContainerRow[];
  /** Requadres grocs de càrrega i de contenidors, amb una creu a dins si no s'hi pot parar. */
  yellowBoxes: { corners: number[][]; crossed: boolean }[];
  /** Franges pintades a terra, com el pas de vianants blau de La Minerva. */
  bands: { from: number[]; to: number[]; width: number; color: string }[];
}

export class WalledCarPark extends CarPark {
  constructor(name: string, scene: THREE.Scene, plan: WalledPlan, loader: CalellaLoader) {
    super(name, plan, loader);
    plan.parked.forEach(({ at, dir }) => this.addParked(toWorld(at), toWorld(dir)));
    plan.yields.forEach(({ at, dir }) => this.addYield(toWorld(at), toWorld(dir)));
    plan.islands.forEach((island) => this.addIsland(island.map(toWorld)));
    plan.bodies.forEach((body) => this.addBody(body));
    plan.walls.forEach((wall) => this.addWall(wall));
    plan.roadside.forEach((wall) => this.addRoadside(wall));
    plan.containers.forEach((row) => this.addContainers(row));
    plan.yellowBoxes.forEach((box) => this.addYellowBox(box.corners.map(toWorld), box.crossed));
    plan.bands.forEach((band) => this.line(toWorld(band.from), toWorld(band.to), band.width, new THREE.Color(band.color).getHex()));
    this.addBushes(plan.bushes);
    this.flush();
    scene.add(this.group);
  }

  private addParked(p: Point, dir: Point): void {
    const n = Math.hypot(...dir);
    const [dirX, dirZ] = [dir[0] / n, dir[1] / n];
    this.cars.push({ x: p[0], z: p[1], dirX, dirZ });
    this.loader.setCollision(rectangle(p, [dirX, dirZ], 2.05, 0.9), true);
  }

  /** Triangle pintat de «cediu el pas»: la punta mira a qui ve. */
  private addYield(p: Point, d: Point): void {
    const at = (s: number, n: number): Point => [p[0] + d[0] * s - d[1] * n, p[1] + d[1] * s + d[0] * n];
    const [tip, left, right] = [at(-1.7, 0), at(1.3, -0.65), at(1.3, 0.65)];
    this.line(tip, left, 0.16, COLOR.white);
    this.line(left, right, 0.3, COLOR.white);
    this.line(right, tip, 0.16, COLOR.white);
  }

  private addYellowBox(c: Point[], isCrossed: boolean): void {
    c.forEach((p, i) => this.line(p, c[(i + 1) % c.length], 0.12, COLOR.yellow));
    if (!isCrossed) return;
    this.line(c[0], c[2], 0.12, COLOR.yellow);
    this.line(c[1], c[3], 0.12, COLOR.yellow);
  }

  /** Superfície plana per triangles, amb la cara amunt. */
  private flat(key: Key, polygon: Point[], heightAt: (p: Point) => number, color: number): void {
    const tint = new THREE.Color(color);
    for (const t of THREE.ShapeUtils.triangulateShape(polygon.map(([x, z]) => new THREE.Vector2(x, z)), [])) {
      const v = t.map((i): V3 => [polygon[i][0], heightAt(polygon[i]), polygon[i][1]]);
      const up = (v[1][2] - v[0][2]) * (v[2][0] - v[0][0]) - (v[1][0] - v[0][0]) * (v[2][2] - v[0][2]) > 0;
      const [a, b, c] = up ? v : [v[0], v[2], v[1]];
      this.shape(key).quad([a, b, c, c], [ZERO, ZERO, ZERO, ZERO], tint);
    }
  }

  private addIsland(polygon: Point[]): void {
    const top = TUNING.island;
    polygon.forEach((a, i) => {
      const b = polygon[(i + 1) % polygon.length];
      this.wall('plain', a, b, 0.09, -0.1, top, COLOR.coping);
      this.line(a, b, 0.42, COLOR.yellow);
    });
    this.flat('plain', polygon, (p) => this.y(p, top - 0.01), 0xb7b1a6);
  }

  private addWall(wall: WalledPlan['walls'][number]): void {
    const T = TUNING;
    const [a, b] = [toWorld(wall.from), toWorld(wall.to)];
    const { key, color } = STYLES[wall.style];
    this.wall(key, a, b, T.half, -T.sinkM, wall.height, color);
    this.wall('plain', a, b, T.half + 0.03, wall.height, wall.height + T.coping, wall.style === 'brick' ? 0xb07a5c : 0xb9a78f);
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const dir: Point = [(b[0] - a[0]) / length, (b[1] - a[1]) / length];
    this.loader.addSolidFootprint(rectangle([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], dir, length / 2, 0.35));
    for (const [from, to, low, high] of wall.boards ?? []) {
      const at = (s: number, h: number, off: number): V3 => {
        const p: Point = [a[0] + dir[0] * s - dir[1] * off, a[1] + dir[1] * s + dir[0] * off];
        return [p[0], this.y([a[0] + dir[0] * from, a[1] + dir[1] * from], h), p[1]];
      };
      const off = T.half + 0.12;
      this.signQuad('mural', [at(from, low, off), at(to, low, off), at(to, high, off), at(from, high, off)]);
      const middle = (low + high) / 2;
      this.wall3('metal', at(from, middle, off - 0.05), at(to, middle, off - 0.05), 0.06, high - low, COLOR.steel);
      for (const s of [from + 0.4, (from + to) / 2, to - 0.4]) this.post(at(s, 0, off - 0.12), high, 0.04, COLOR.steel);
    }
  }

  private post(foot: V3, height: number, radius: number, color: number): void {
    const pole = new THREE.CylinderGeometry(radius, radius, height, 5);
    this.shape('metal').add(pole, new THREE.Matrix4().makeTranslation(foot[0], foot[1] + height / 2, foot[2]), new THREE.Color(color));
  }

  private addRoadside(wall: WalledPlan['roadside'][number]): void {
    const { rail, half, sinkM } = TUNING;
    const [a, b] = [toWorld(wall.from), toWorld(wall.to)];
    this.wall(STYLES.concrete.key, a, b, half, -sinkM, wall.height, STYLES.concrete.color);
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const dir: Point = [(b[0] - a[0]) / length, (b[1] - a[1]) / length];
    const at = (s: number, h: number): V3 => {
      const p: Point = [a[0] + dir[0] * s, a[1] + dir[1] * s];
      return [p[0], this.y(p, wall.height + h), p[1]];
    };
    const spans = Math.round(length / rail.stepM);
    for (let i = 0; i < spans; i += 1) {
      const [s, e] = [(length * i) / spans, (length * (i + 1)) / spans];
      this.post(at(s, 0), rail.height, 0.035, COLOR.dark);
      for (const h of [0.1, rail.height]) this.wall3('metal', at(s, h), at(e, h), 0.045, 0.045, COLOR.dark);
      const bars = Math.round((e - s) / rail.barM);
      for (let k = 1; k < bars; k += 1) {
        const q = s + ((e - s) * k) / bars;
        this.wall3('metal', at(q, 0.1), at(q + 0.001, rail.height), 0.016, 0.016, COLOR.dark);
      }
    }
    const footprint = rectangle([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], dir, length / 2, 0.35);
    this.loader.addSolidFootprint(footprint);
    this.loader.addOpenView(footprint);
  }

  private addBody(body: WalledPlan['bodies'][number]): void {
    const corners = body.corners.map(toWorld);
    const base = Math.min(...corners.map((p) => this.y(p)));
    this.loader.removeFalseBuilding(body.removed.map(toWorld), base + TUNING.oneFloorM);
    const top = base + body.height;
    const { key, color } = STYLES[body.wall];
    const tint = new THREE.Color(color);
    const area = corners.reduce((sum, [x, z], i) => {
      const [nx, nz] = corners[(i + 1) % corners.length];
      return sum + x * nz - nx * z;
    }, 0);
    const ring = area > 0 ? [...corners].reverse() : corners;
    ring.forEach((a, i) => {
      const b = ring[(i + 1) % ring.length];
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const v = (p: Point, y: number): V3 => [p[0], y, p[1]];
      this.shape(key).quad([v(a, base - 1), v(b, base - 1), v(b, top), v(a, top)], [[0, -1], [length, -1], [length, body.height], [0, body.height]], tint);
    });
    this.flat('plain', corners, () => top, ROOFS[body.roof]);
    this.loader.addSolidFootprint(corners);
  }

  private addBushes(bushes: number[][]): void {
    const ball = new THREE.IcosahedronGeometry(1, 1);
    const q = new THREE.Quaternion();
    bushes.forEach(([east, north, size], i) => {
      const [x, z] = toWorld([east, north]);
      // Tres boles desiguals per arbust
      for (let k = 0; k < 3; k += 1) {
        const r = (salt: number) => placeRandom(x + k, z, salt);
        const s = size * (0.42 + r(1) * 0.2);
        q.setFromEuler(new THREE.Euler(r(2), r(3) * 6, r(4)));
        const at = new THREE.Vector3(x + (r(5) - 0.5) * size, this.y([x, z], size * (0.75 + r(6) * 0.7)), z + (r(7) - 0.5) * size);
        this.shape('hedge').add(ball, new THREE.Matrix4().compose(at, q, new THREE.Vector3(s, s * 1.15, s)), new THREE.Color(LEAVES[(i + k) % 3]));
      }
    });
  }
}
