import * as THREE from 'three';
import type { CalellaLoader } from '../CalellaLoader';
import data from '../data/market_car_park.json';
import { CarPark, COLOR, PAINT_M, placeRandom, rectangle, type Key, type UV, type V3 } from './CarPark';
import { isInside, toWorld, type Point } from './MarketCarParkPlan';

/**
 * Aparcament del costat del Mercat Municipal, com és de debò: files de zona blava, sortida a Sant Jaume,
 * jardinera de blocs, murs de llevant, motos i fanals alts de dos braços.
 *
 * La planta és a src/data/market_car_park.json (fonts i precisió, a la nota del fitxer). El que hi posava
 * el generador del nivell es treu a MarketCarParkPlan.ts; la rampa del pas soterrat és a underpasses.json.
 * PROVISIONAL: alçades dels murs, quines places hi ha buides i el darrere del cos baix rosa.
 *
 * Files, pintura, motos, fanals i senyals: CarPark.ts.
 */

const PLANTER = { wall: 0.55, thick: 0.28, hedge: 1.0 };
const SINK_M = 0.5;

export class MarketCarPark extends CarPark {
  constructor(scene: THREE.Scene, loader: CalellaLoader) {
    super('Calella_Aparcament_Mercat', data, loader);
    // La jardinera també és baixa: el mercat es veu per sobre
    loader.addOpenView(data.planter.map(toWorld));
    this.addMarketPaint();
    this.addPlanter();
    data.walls.forEach((wall) => this.addWall(wall));
    this.addPinkShed();
    this.flush();
    scene.add(this.group);
  }

  private addMarketPaint(): void {
    // Cantoneres grogues de les parades del mercat setmanal
    for (const m of data.market) {
      const [x, z] = toWorld(m);
      this.line([x - 0.45, z - 0.26], [x + 0.45, z + 0.26], 0.1, COLOR.yellow);
      this.line([x, z], [x - 0.16, z + 0.28], 0.1, COLOR.yellow);
    }
    const [a, b] = data.stop.line.map(toWorld);
    this.line(a, b, 0.4, COLOR.white);
    this.line(toWorld([192.6, 296.6]), toWorld([196.9, 287.2]), 0.1, COLOR.white);
    // «STOP» pintat, llegit des de dins
    const [p, d] = [toWorld(data.stop.text), toWorld(data.stop.dir)];
    const corner = (s: number, n: number): V3 => {
      const q: Point = [p[0] + d[0] * s - d[1] * n, p[1] + d[1] * s + d[0] * n];
      return [q[0], this.y(q, PAINT_M), q[1]];
    };
    this.signQuad('stop', [corner(-0.95, -1), corner(-0.95, 1), corner(0.95, 1), corner(0.95, -1)]);
  }

  private addPlanter(): void {
    const T = PLANTER;
    const polygon = data.planter.map(toWorld);
    polygon.forEach((p, i) => this.wall('blocks', p, polygon[(i + 1) % polygon.length], T.thick / 2, -SINK_M, T.wall));
    const flat = new THREE.Color(COLOR.soil);
    for (const t of THREE.ShapeUtils.triangulateShape(polygon.map(([x, z]) => new THREE.Vector2(x, z)), [])) {
      const v = t.map((i): V3 => [polygon[i][0], this.y(polygon[i], T.wall - 0.08), polygon[i][1]]);
      const up = (v[1][2] - v[0][2]) * (v[2][0] - v[0][0]) - (v[1][0] - v[0][0]) * (v[2][2] - v[0][2]) > 0;
      const [a, b, c] = up ? v : [v[0], v[2], v[1]];
      this.shape('plain').quad([a, b, c, c], [[0, 0], [0, 0], [0, 0], [0, 0]], flat);
    }
    this.loader.addSolidFootprint(polygon);

    // Arbustos: boles irregulars i, per sobre, flors roses i vermelles
    const greens = [0x5c7d36, 0x6d8f3f, 0x4c6b2f, 0x83984a, 0x5f8544];
    const flowers = [0xd9607e, 0xc94a4a, 0xe58ba0];
    const ball = new THREE.IcosahedronGeometry(1, 1);
    const bud = new THREE.OctahedronGeometry(1);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const box = new THREE.Box2().setFromPoints(polygon.map(([x, z]) => new THREE.Vector2(x, z)));
    for (let x = box.min.x; x < box.max.x; x += 1.15) {
      for (let z = box.min.y; z < box.max.y; z += 1.05) {
        const r = (salt: number) => placeRandom(x, z, salt);
        const p: Point = [x + (r(1) - 0.5) * 0.7, z + (r(2) - 0.5) * 0.7];
        const fits = [[0.3, 0], [-0.3, 0], [0, 0.3], [0, -0.3]].every(([dx, dz]) => isInside(polygon, p[0] + dx, p[1] + dz));
        if (!fits) continue;
        const height = T.hedge * (0.75 + r(3) * 0.5);
        const wide = 0.72 + r(4) * 0.25;
        const base = this.y(p, T.wall);
        q.setFromEuler(new THREE.Euler(r(5) * 0.4, r(6) * 6.28, r(7) * 0.4));
        m.compose(new THREE.Vector3(p[0], base + height * 0.42, p[1]), q, new THREE.Vector3(wide, height * 0.62, wide));
        this.shape('hedge').add(ball, m, new THREE.Color(greens[Math.floor(r(8) * greens.length)]));
        for (let k = 0; k < 5; k += 1) {
          const angle = r(20 + k) * 6.28;
          const up = 0.25 + r(30 + k) * 0.7;
          const out = Math.sqrt(1 - up * up) * wide;
          m.makeScale(0.07, 0.06, 0.07).setPosition(p[0] + Math.cos(angle) * out, base + height * (0.42 + 0.62 * up), p[1] + Math.sin(angle) * out);
          this.shape('hedge').add(bud, m, new THREE.Color(flowers[k % flowers.length]));
        }
      }
    }
  }

  private addWall(wall: (typeof data.walls)[number]): void {
    const [a, b] = [toWorld(wall.from), toWorld(wall.to)];
    const half = 0.12;
    const key: Key = wall.style === 'brick' ? 'brick' : 'plain';
    const color = wall.style === 'grey' ? COLOR.grey : key === 'plain' ? COLOR.render : 0xffffff;
    this.wall(key, a, b, half, -SINK_M, wall.height, color);
    this.wall('plain', a, b, half + 0.05, wall.height, wall.height + 0.07, wall.style === 'brick' ? COLOR.terracotta : COLOR.coping);
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const dir: Point = [(b[0] - a[0]) / length, (b[1] - a[1]) / length];
    this.loader.addSolidFootprint(rectangle([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], dir, length / 2, 0.4));
    // La cara que mira a l'aparcament (els murs de llevant van de nord a sud)
    const inward: Point = [-dir[1], dir[0]];
    const face = (s: number, w: number, y0: number, y1: number): [V3, V3, V3, V3] => {
      const v = (q: number, h: number): V3 => {
        const p: Point = [a[0] + dir[0] * q + inward[0] * (half + 0.02), a[1] + dir[1] * q + inward[1] * (half + 0.02)];
        return [p[0], this.y([a[0] + dir[0] * s, a[1] + dir[1] * s], h), p[1]];
      };
      return [v(s - w / 2, y0), v(s + w / 2, y0), v(s + w / 2, y1), v(s - w / 2, y1)];
    };
    if (wall.style === 'render') this.signQuad('mercat', face(5.2, 2.2, 1.15, 2.1));
    if (wall.style === 'lattice') {
      for (let s = 1.2; s < length - 0.6; s += 1.9) this.signQuad('lattice', face(s, 1.2, 1.5, 2.45));
      // Torretes amb plantes dalt del mur
      const pot = new THREE.CylinderGeometry(0.16, 0.11, 0.25, 8);
      const leaf = new THREE.IcosahedronGeometry(0.24, 0);
      for (let s = 0.8; s < length; s += 1.45) {
        const p: Point = [a[0] + dir[0] * s, a[1] + dir[1] * s];
        const top = this.y(p, wall.height + 0.07);
        this.shape('plain').add(pot, new THREE.Matrix4().makeTranslation(p[0], top + 0.125, p[1]), new THREE.Color(COLOR.terracotta));
        this.shape('hedge').add(leaf, new THREE.Matrix4().makeTranslation(p[0], top + 0.4, p[1]), new THREE.Color(COLOR.vine));
      }
    }
  }

  /** Cos baix de maó pintat de rosa, amb finestres i heures pintades: la paret on aparquen els de ponent. */
  private addPinkShed(): void {
    const { height } = data.pinkShed;
    this.loader.removeFalseBuilding(data.pinkShed.replaced.map(toWorld));
    const c = data.pinkShed.corners.map(toWorld);
    const base = Math.min(...c.map((p) => this.y(p)));
    const top = base + height;
    const v = (p: Point, y: number): V3 => [p[0], y, p[1]];
    const white = new THREE.Color(1, 1, 1);
    c.forEach((a, i) => {
      const b = c[(i + 1) % c.length];
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const low = base - 1;
      this.shape('pink').quad([v(b, low), v(a, low), v(a, top), v(b, top)], [[length, -1], [0, -1], [0, height], [length, height]], white);
      this.wall3('plain', v(a, top), v(b, top), 0.3, 0.12, COLOR.terracotta);
      // Façanes de l'aparcament: finestres de quadrícula blava i heura, tot pintat
      const windows = data.pinkShed.windows.find((w) => w.wall === i);
      if (!windows) return;
      const out: Point = [(a[1] - b[1]) / length, (b[0] - a[0]) / length];
      const at = (s: number, h: number, off: number): V3 => [
        a[0] + ((b[0] - a[0]) * s) / length - out[0] * off, base + h, a[1] + ((b[1] - a[1]) * s) / length - out[1] * off,
      ];
      const panel = (s: number, w: number, h: number, tall: number, color: number, off: number) =>
        this.shape('plain').quad(
          [at(s + w, h, off), at(s, h, off), at(s, h + tall, off), at(s + w, h + tall, off)],
          [[0, 0], [0, 0], [0, 0], [0, 0]],
          new THREE.Color(color)
        );
      const { w, h, sill } = windows;
      for (const s of windows.at) {
        panel(s, w, sill, h, COLOR.mural, 0.02);
        for (let k = 1; k < 6; k += 1) panel(s + (w * k) / 6, 0.03, sill, h, 0x9cc6e4, 0.03);
        for (let k = 1; k < 4; k += 1) panel(s, w, sill + (h * k) / 4, 0.03, 0x9cc6e4, 0.03);
        for (let k = 0; k < 24; k += 1) {
          const wave = s - 1 + Math.sin(k * 0.5) * 0.4 + placeRandom(k, s, 1) * 0.3;
          panel(Math.min(Math.max(wave, 0.2), length - 0.4), 0.24, 0.2 + k * 0.17, 0.15, k % 3 ? COLOR.vine : 0x78ad5e, 0.025);
        }
      }
    });
    this.shape('plain').quad([v(c[0], top), v(c[3], top), v(c[2], top), v(c[1], top)], [[0, 0], [0, 0], [0, 0], [0, 0]], new THREE.Color(COLOR.roof));
    this.loader.addSolidFootprint(c);
  }
}
