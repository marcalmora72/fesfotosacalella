import * as THREE from 'three';
import type { CalellaLoader } from '../CalellaLoader';
import data from '../data/miquel_cuni_car_park.json';
import { CarPark, COLOR, placeRandom, rectangle, type V3 } from './CarPark';
import { toWorld, type Point } from './MarketCarParkPlan';

/**
 * «Aparcament Mercat 2», entre Sant Jaume, Miquel Cuní i Sant Josep: murets de blocs, murs granats i
 * d'arrebossat vell, contenidors i l'araucària del jardí del costat.
 *
 * La planta és a src/data/miquel_cuni_car_park.json (fonts i precisió, a la nota del fitxer).
 * Files, pintura, motos, fanals i senyals: CarPark.ts.
 * PROVISIONAL: alçades dels murs, places buides i el que hi ha dins del jardí i de les eixides.
 */

const RED = 0xc98588;
const CREAM = 0xf0dcc4;
const NEEDLES = [0x4a6b45, 0x557a4c, 0x3f5f3e];

export class MiquelCuniCarPark extends CarPark {
  constructor(scene: THREE.Scene, loader: CalellaLoader) {
    super('Calella_Aparcament_Miquel_Cuni', data, loader);
    // Cossos del Catastro que al joc sortien com a cases i són coberts i eixides darrere dels murs
    data.removed.forEach((polygon) => loader.removeFalseBuilding(polygon.map(toWorld)));
    data.walls.forEach((wall) => this.addWall(wall));
    this.addShed();
    data.containers.forEach((row) => this.addContainers(row));
    this.addAraucaria();
    this.addBushes();
    this.flush();
    scene.add(this.group);
  }

  private addWall(wall: (typeof data.walls)[number]): void {
    const [a, b] = [toWorld(wall.from), toWorld(wall.to)];
    const isLow = wall.style === 'blocks';
    const half = 0.13;
    this.wall(isLow ? 'blocks' : 'worn', a, b, half, -0.6, wall.height, isLow ? 0xffffff : wall.style === 'red' ? RED : CREAM);
    this.wall('plain', a, b, half + 0.03, wall.height, wall.height + 0.06, isLow ? 0xcbb18c : 0xb9a78f);
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const dir: Point = [(b[0] - a[0]) / length, (b[1] - a[1]) / length];
    const footprint = rectangle([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], dir, length / 2, 0.35);
    this.loader.addSolidFootprint(footprint);
    if (isLow) this.loader.addOpenView(footprint);
    if (!wall.board) return;
    // Tauler blanc a la banda del carrer
    const [from, to] = wall.board;
    const at = (s: number, h: number): V3 => {
      const p: Point = [a[0] + dir[0] * s - dir[1] * (half + 0.03), a[1] + dir[1] * s + dir[0] * (half + 0.03)];
      return [p[0], this.y([a[0] + dir[0] * from, a[1] + dir[1] * from], h), p[1]];
    };
    this.signQuad('mural', [at(from, 0.55), at(to, 0.55), at(to, wall.height - 0.15), at(from, wall.height - 0.15)]);
  }

  /** Cobert del jardí, amb la coberta de rajola que treu el cap per sobre del mur. */
  private addShed(): void {
    const c = data.shed.corners.map(toWorld);
    const top = Math.max(...c.map((p) => this.y(p))) + data.shed.height;
    const zero: [number, number] = [0, 0];
    const v = (p: Point, y: number): V3 => [p[0], y, p[1]];
    c.forEach((a, i) => {
      const b = c[(i + 1) % c.length];
      this.shape('plain').quad([v(a, top - 3.6), v(b, top - 3.6), v(b, top), v(a, top)], [zero, zero, zero, zero], new THREE.Color(CREAM));
    });
    this.shape('plain').quad([v(c[0], top), v(c[1], top), v(c[2], top), v(c[3], top)], [zero, zero, zero, zero], new THREE.Color(COLOR.terracotta));
  }

  private addContainers(row: (typeof data.containers)[number]): void {
    const [from, to, face] = [toWorld(row.from), toWorld(row.to), toWorld(row.face)];
    const yaw = Math.atan2(face[0], face[1]);
    const dark = new THREE.Color(COLOR.dark);
    row.colors.forEach((value, i) => {
      const t = i / (row.colors.length - 1);
      const p: Point = [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t];
      const place = new THREE.Matrix4().makeRotationY(yaw).setPosition(p[0], this.y(p, 0.1), p[1]);
      const part = (g: THREE.BufferGeometry, x: number, y: number, z: number, color: THREE.Color, tilt = 0) =>
        this.shape('plain').add(g, place.clone().multiply(new THREE.Matrix4().makeRotationX(tilt).setPosition(x, y, z)), color);
      const color = new THREE.Color(value);
      if (row.kind === 'bin') {
        // Contenidor de càrrega lateral: cos fosc, més estret de baix, i tapa corba
        const body = new THREE.CylinderGeometry(1.24, 1.06, 1.05, 4, 1).rotateY(Math.PI / 4).scale(1.08, 1, 0.68);
        part(body, 0, 0.7, 0, new THREE.Color(0x4c5557));
        part(new THREE.CylinderGeometry(0.62, 0.62, 1.9, 10, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).rotateX(-Math.PI / 2).scale(1, 0.55, 0.98), 0, 1.22, 0, color);
        for (const x of [-0.7, 0.7]) part(new THREE.BoxGeometry(0.12, 0.2, 1), x, 0.1, 0, dark);
      } else {
        // Iglú de recollida selectiva: vuit cares, la tapa més estreta i les boques
        part(new THREE.CylinderGeometry(0.86, 0.94, 1.15, 8), 0, 0.62, 0, color);
        part(new THREE.CylinderGeometry(0.42, 0.86, 0.5, 8), 0, 1.44, 0, color.clone().multiplyScalar(1.1));
        part(new THREE.BoxGeometry(0.42, 0.2, 0.08), 0, 1.4, 0.64, dark, -0.7);
      }
    });
    const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
    const footprint = rectangle([(from[0] + to[0]) / 2, (from[1] + to[1]) / 2], [(to[0] - from[0]) / length, (to[1] - from[1]) / length], length / 2 + 0.95, 0.8);
    this.loader.setCollision(footprint, true);
  }

  /** Araucària de Norfolk: pisos de branques gairebé horitzontals, amb les puntes una mica amunt. */
  private addAraucaria(): void {
    const { at, height } = data.araucaria;
    const p = toWorld(at);
    const base = this.y(p);
    const trunk = new THREE.CylinderGeometry(0.05, 0.26, height, 7);
    this.shape('plain').add(trunk, new THREE.Matrix4().makeTranslation(p[0], base + height / 2, p[1]), new THREE.Color(0x6f5f52));
    const spray = new THREE.OctahedronGeometry(1, 0).translate(1, 0, 0);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const tiers = 15;
    for (let tier = 0; tier < tiers; tier += 1) {
      const t = tier / (tiers - 1);
      const y = base + 2.6 + (height - 3) * t ** 0.94;
      const reach = 0.35 + 3.9 * (1 - t) ** 0.85 * (0.86 + placeRandom(tier, 1, 41) * 0.24);
      const arms = t > 0.8 ? 5 : 6;
      for (let arm = 0; arm < arms; arm += 1) {
        const angle = ((arm + (tier % 2) / 2 + placeRandom(tier, arm, 42) * 0.25) / arms) * Math.PI * 2;
        const color = new THREE.Color(NEEDLES[(tier + arm) % NEEDLES.length]);
        const rise = 0.1 + 0.12 * placeRandom(tier, arm, 43);
        // Branca principal i dos brots de costat: vista des de sota fa l'estrella plana de l'arbre
        for (const [start, size, side] of [[0, 1, 0], [0.4, 0.5, 0.5], [0.4, 0.5, -0.5]]) {
          const [c, s] = [Math.cos(angle) * reach * start, Math.sin(angle) * reach * start];
          q.setFromEuler(new THREE.Euler(0, -angle - side, rise, 'YXZ'));
          m.compose(new THREE.Vector3(p[0] + c, y + reach * start * rise, p[1] + s), q, new THREE.Vector3((reach * size) / 2, 0.13, 0.12 + reach * 0.075));
          this.shape('hedge').add(spray, m, color);
        }
      }
    }
  }

  private addBushes(): void {
    const ball = new THREE.IcosahedronGeometry(1, 1);
    data.bushes.forEach(([east, north, size], i) => {
      const p = toWorld([east, north]);
      const m = new THREE.Matrix4().makeRotationY(i * 1.7).scale(new THREE.Vector3(size * 0.62, size * 0.8, size * 0.62));
      this.shape('hedge').add(ball, m.setPosition(p[0], this.y(p, size * 0.75), p[1]), new THREE.Color([0x6d8f3f, 0x5c7d36, 0x7c9a4a][i % 3]));
    });
  }
}
