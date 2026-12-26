import * as THREE from 'three';
import type { CalellaLoader } from '../CalellaLoader';
import { BASIN, BASIN_AREA, RieraBasin } from './RieraBasin';
import { Soup, type V3 } from './Underpasses';
import type { Point, Site } from './UnderpassPlan';

/**
 * Sortida de la riera de Capaspre a la platja: el pont penjant del passeig (tauler de fusta, dues torres
 * de formigó i tirants blancs), les pilastres del pont de la via i la llera fins al mar.
 *
 * Planta mesurada a l'ortofoto de l'ICGC (CC BY 4.0) i a OSM (ponts 169815616 i 169815618). Provisional:
 * les alçades de torres i tirants, estimades a ull amb Street View (febrer de 2025).
 */

const TUNING = {
  /** Eix del pont, d'oest a est, i amplada (m). */
  deck: { a: [-274.5, 293.5] as Point, b: [-233, 281.2] as Point, widthM: 11.6, riseM: 0.55, fasciaM: 0.45 },
  plankM: 0.3,
  sampleM: 1.5,
  rail: { height: 1, postM: 1.6, wires: 4 },
  pylon: { at: [[-249.9, 282.8], [-247.9, 288.3]] as Point[], heightM: 8, alongM: 0.85, acrossM: 1.4 },
  /** Tirants: distància al llarg del pont (m) des de la torre i alçada on s'hi agafen (m). */
  stays: [[-19, 7.3], [-13, 5.4], [-7, 3.5], [11, 7.3], [7.5, 5.4], [4, 3.5]],
  stayM: 0.16,
  pier: { offsetsM: [-1.9, 1.9], widthM: 0.6, insetM: 0.9 },
  /** El terra de la platja es dibuixa una mica per damunt del relleu, com la sorra del nivell. */
  liftM: 0.12,
  cellM: 1.5,
  reeds: [[9.5, 15], [10.5, 18], [9, 21], [11, 24], [9.8, 27.5], [-10, 13], [-11, 16.5]] as Point[],
};

const UP: V3 = [0, 1, 0];

export class CapaspreMouth {
  readonly group = new THREE.Group();
  private readonly dir: Point;
  private readonly side: Point;
  private readonly length: number;
  private readonly ends: [number, number];

  constructor(
    private readonly loader: CalellaLoader,
    private readonly site: Site,
    private readonly basin: RieraBasin
  ) {
    this.group.name = 'Calella_Riera_Capaspre';
    const { a, b, widthM } = TUNING.deck;
    this.length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    this.dir = [(b[0] - a[0]) / this.length, (b[1] - a[1]) / this.length];
    this.side = [-this.dir[1], this.dir[0]];
    this.ends = [loader.getGroundHeight(...a) + 0.1, loader.getGroundHeight(...b) + 0.1];
    this.ground();
    this.piers();
    this.deck();

    const h = widthM / 2;
    const deck = [this.at(0, -h), this.at(this.length, -h), this.at(this.length, h), this.at(0, h)];
    basin.walls.push({ type: 'lintel', a: deck[0], b: deck[1] }, { type: 'lintel', a: deck[3], b: deck[2] });
    // A partir d'aquí, qui passeja (jugador i vianants) trepitja el tauler
    loader.addWalkSurface(deck, (x, z) => this.topY((x - a[0]) * this.dir[0] + (z - a[1]) * this.dir[1]));
    loader.addSolidFootprint(BASIN_AREA);
  }

  private at(s: number, n: number): Point {
    const { a } = TUNING.deck;
    return [a[0] + this.dir[0] * s + this.side[0] * n, a[1] + this.dir[1] * s + this.side[1] * n];
  }

  private topY(s: number): number {
    const t = THREE.MathUtils.clamp(s / this.length, 0, 1);
    return this.ends[0] + (this.ends[1] - this.ends[0]) * t + TUNING.deck.riseM * Math.sin(Math.PI * t);
  }

  private point(s: number, n: number, up = 0): V3 {
    const [x, z] = this.at(s, n);
    return [x, this.topY(s) + up, z];
  }

  private add(name: string, soup: Soup, color: number, roughness = 0.9, casts = true): void {
    // Els noms acabats en Formigo, Fusta i Sorra diuen com hi sonen les passes
    const mesh = soup.mesh(`Calella_Riera_${name}`, new THREE.MeshStandardMaterial({ name: `Calella_Riera_${name}`, color, roughness }), casts);
    if (mesh) this.group.add(mesh);
  }

  /** Rampes, boca i canal. */
  private ground(): void {
    const [road, sand, bed, wall, reeds] = [new Soup(), new Soup(), new Soup(), new Soup(), new Soup()];
    const v = (t: number, n: number): V3 => {
      const [x, z] = RieraBasin.toWorld(t, n);
      return [x, this.basin.heightAt(x, z) + (this.basin.isRoad(t, n - 0.01) ? 0.03 : TUNING.liftM), z];
    };
    const steps = (from: number, to: number) => {
      const n = Math.max(1, Math.round((to - from) / TUNING.cellM));
      return Array.from({ length: n }, (_, i) => from + ((to - from) * i) / n);
    };
    const { halfM } = BASIN.channel;
    const ts = [...steps(BASIN.minT, BASIN.west.top), ...steps(BASIN.west.top, BASIN.west.foot), ...steps(BASIN.west.foot, -halfM),
      ...steps(-halfM, halfM), ...steps(halfM, BASIN.east.foot), ...steps(BASIN.east.foot, BASIN.east.top), ...steps(BASIN.east.top, BASIN.maxT), BASIN.maxT];
    const ns = [...steps(0, BASIN.roadM), ...steps(BASIN.roadM, BASIN.depth), BASIN.depth];
    for (let i = 0; i + 1 < ts.length; i++) {
      for (let j = 0; j + 1 < ns.length; j++) {
        const [t, n] = [(ts[i] + ts[i + 1]) / 2, (ns[j] + ns[j + 1]) / 2];
        const soup = this.basin.isRoad(t, n) ? road : Math.abs(t) < halfM ? bed : sand;
        soup.quad(v(ts[i], ns[j]), v(ts[i + 1], ns[j]), v(ts[i + 1], ns[j + 1]), v(ts[i], ns[j + 1]), UP);
      }
      // Mur sota la vora del pont, tret de la boca
      if (Math.abs(ts[i] + ts[i + 1]) / 2 < BASIN.mouthHalfM) continue;
      const top = (t: number): V3 => {
        const [x, z] = RieraBasin.toWorld(t, 0);
        return [x, this.loader.getGroundHeight(x, z) + 0.25, z];
      };
      const [p, q] = [v(ts[i], 0), v(ts[i + 1], 0)];
      wall.quad([p[0], p[1] - 0.05, p[2]], [q[0], q[1] - 0.05, q[2]], top(ts[i + 1]), top(ts[i]), [this.side[0], 0, this.side[1]]);
    }
    for (const [t, n] of TUNING.reeds) {
      for (let k = 0; k < 7; k++) {
        const a = k * 2.4;
        const [x, z] = RieraBasin.toWorld(t + Math.cos(a) * 0.12 * k, n + Math.sin(a) * 0.12 * k);
        const y = this.basin.heightAt(x, z);
        reeds.bar([x, y, z], [x + Math.cos(a) * 0.3, y + 1.1 + (k % 3) * 0.35, z + Math.sin(a) * 0.3], 0.09, 0.09);
      }
    }
    this.add('Rampa_Formigo', road, 0xc4bba9, 0.9, false);
    this.add('Sorra', sand, 0xf2d9a6, 1, false);
    this.add('Llera_Sorra', bed, 0xcdb382, 0.95, false);
    this.add('Mur_Formigo', wall, 0xe6dcc6);
    this.add('Canyes', reeds, 0x7f9350);
  }

  /** Pilastres del mig, sota el pont de la via. */
  private piers(): void {
    const soup = new Soup();
    const p = this.site.pieces.find((q) => q.covered && !q.deck);
    if (!p) return;
    const { offsetsM, widthM, insetM } = TUNING.pier;
    const at = (s: number, n: number): Point => [p.a[0] + p.dir[0] * s - p.dir[1] * n, p.a[1] + p.dir[1] * s + p.dir[0] * n];
    const y = (this.site.floorY + this.site.ceilingY) / 2;
    for (const n of offsetsM) {
      const [a, b] = [at(insetM, n), at(p.length - insetM, n)];
      soup.bar([a[0], y, a[1]], [b[0], y, b[1]], widthM, this.site.clearM);
      for (const e of [-widthM / 2, widthM / 2]) this.basin.walls.push({ type: 'covered', a: at(insetM, n + e), b: at(p.length - insetM, n + e) });
    }
    this.add('Pilastres_Formigo', soup, 0xb9ad98);
  }

  private deck(): void {
    const T = TUNING;
    const h = T.deck.widthM / 2;
    const [light, dark, fascia, rail, tower, stay] = [new Soup(), new Soup(), new Soup(), new Soup(), new Soup(), new Soup()];
    const planks = Math.round(this.length / T.plankM);
    for (let i = 0; i < planks; i++) {
      const [s0, s1] = [(i / planks) * this.length, ((i + 1) / planks) * this.length];
      (i % 2 ? dark : light).quad(this.point(s0, -h), this.point(s1, -h), this.point(s1, h), this.point(s0, h), UP);
    }
    const n = Math.round(this.length / T.sampleM);
    const under: V3 = [0, -1, 0];
    for (let i = 0; i < n; i++) {
      const [s0, s1] = [(i / n) * this.length, ((i + 1) / n) * this.length];
      const f = T.deck.fasciaM;
      fascia.quad(this.point(s0, -h, -f), this.point(s1, -h, -f), this.point(s1, h, -f), this.point(s0, h, -f), under);
      for (const k of [-1, 1]) {
        fascia.quad(this.point(s0, h * k, -f), this.point(s1, h * k, -f), this.point(s1, h * k), this.point(s0, h * k), [this.side[0] * k, 0, this.side[1] * k]);
      }
    }
    const spans = Math.round(this.length / T.rail.postM);
    for (const e of [-h + 0.08, h - 0.08]) {
      for (let i = 0; i <= spans; i++) rail.bar(this.point((i / spans) * this.length, e), this.point((i / spans) * this.length, e, T.rail.height), 0.05, 0.05);
      for (let i = 0; i < spans; i++) {
        const [s0, s1] = [(i / spans) * this.length, ((i + 1) / spans) * this.length];
        rail.bar(this.point(s0, e, T.rail.height), this.point(s1, e, T.rail.height), 0.07, 0.05);
        for (let k = 1; k <= T.rail.wires; k++) {
          const y = (T.rail.height * k) / (T.rail.wires + 1);
          rail.bar(this.point(s0, e, y), this.point(s1, e, y), 0.015, 0.015);
        }
      }
    }
    for (const [x, z] of T.pylon.at) {
      const [dx, dz] = [x - T.deck.a[0], z - T.deck.a[1]];
      const s = dx * this.dir[0] + dz * this.dir[1];
      const e = dx * this.side[0] + dz * this.side[1];
      const { heightM, alongM, acrossM } = T.pylon;
      // Dues ales i una ànima més estreta i més baixa entremig
      const wing = (n0: number, n1: number, top: number, w: number) =>
        tower.bar([...this.point(s, n0, top / 2 - 0.2)] as V3, [...this.point(s, n1, top / 2 - 0.2)] as V3, w, top + 0.4);
      wing(e - acrossM / 2, e - acrossM / 6, heightM, alongM);
      wing(e + acrossM / 6, e + acrossM / 2, heightM, alongM);
      wing(e - acrossM / 6, e + acrossM / 6, heightM - 0.35, alongM * 0.6);
      for (const [d, y] of T.stays) stay.bar(this.point(s + Math.sign(d) * alongM * 0.4, e, y), this.point(s + d, e, 0.1), T.stayM, T.stayM);
      // Biga blanca arran de tauler on s'agafen els tirants
      const [s0, s1] = [s + T.stays[0][0] - 1, s + T.stays[3][0] + 1];
      for (let i = 0; i < 16; i++) stay.bar(this.point(s0 + ((s1 - s0) * i) / 16, e, 0.1), this.point(s0 + ((s1 - s0) * (i + 1)) / 16, e, 0.1), 0.35, 0.2);
      for (const k of [-0.3, 0.3]) this.basin.walls.push({ type: 'lintel', a: this.at(s - alongM / 2, e + k), b: this.at(s + alongM / 2, e + k) });
    }
    this.add('Pont_Fusta', light, 0xb59b78, 0.95, false);
    this.add('Pont_Junta_Fusta', dark, 0xa58b69, 0.95, false);
    this.add('Pont_Cantell', fascia, 0xeeeae0);
    this.add('Pont_Barana', rail, 0xb9bec0, 0.45);
    this.add('Pont_Torres', tower, 0xcfc8b8);
    this.add('Pont_Tirants', stay, 0xf6f5f0, 0.5);
  }
}
