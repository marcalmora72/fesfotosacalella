import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { CalellaLoader } from '../CalellaLoader';
import { carveGround } from '../style/GroundCarving';
import { registerWetSurface } from '../style/LowPolyStyle';
import type { CoastTerrain } from './CoastTerrain';
import { openAreas } from './UnderpassPlan';

/**
 * La costa del far: el terreny real (CoastTerrain.ts), la N-II del mirador Companys fins al límit oest del mapa i la via del
 * tren que hi passa per sota, amb les seves boques de túnel.
 *
 * Traçat: OpenStreetMap. Cotes: LiDAR de l'ICGC. Carrils, mitjana i voral: ortofoto de l'ICGC 2025.
 * PROVISIONAL: forma de les boques de túnel, baranes, pilars del viaducte i situació de cada pi. El joc s'acaba a x = -1800;
 * la carretera de debò continua cap a Sant Pol.
 */

type Point = readonly [x: number, z: number];
type Station = { x: number; z: number; y: number; half: number; nx: number; nz: number; s: number };

const GROUND_COLORS: readonly (readonly [name: string, color: number])[] = [
  ['Gespa', 0x6e8f4e], ['Herba_Seca', 0xa8a465], ['Sorra', 0xf2d9a6], ['Terra_Urbana', 0xc2bdb3], ['Roca', 0x9a7458], ['Terra', 0xb79f78],
];
/** La vorera de mar continua la del mirador i s'acaba on el camí deixa la carretera. */
const PATH_FROM_M = 0.55;
const PATH_TO_M = 2.3;
const PATH_END_X = -1446;
/** Aparcament del costat de mar: hi ha pas a la barrera. */
const CAR_PARK_X = [-1300, -1284] as const;
/** Final de la partida, a tocar del límit del mapa. */
const END_X = -1792;
const RAIL_GAUGE_HALF_M = 0.84;

const paint = (color: number, roughness = 0.9, metalness = 0): THREE.MeshStandardMaterial =>
  new THREE.MeshStandardMaterial({ color, roughness, metalness, flatShading: true });

function endSign(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 192;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#f4f4f0';
    ctx.fillRect(0, 0, 512, 192);
    ctx.strokeStyle = '#1b1b1b';
    ctx.lineWidth = 10;
    ctx.strokeRect(12, 12, 488, 168);
    ctx.fillStyle = '#1b1b1b';
    ctx.textAlign = 'center';
    ctx.font = 'bold 58px Arial, sans-serif';
    ctx.fillText('Sant Pol de Mar', 256, 90);
    ctx.font = 'bold 44px Arial, sans-serif';
    ctx.fillText('N-II', 256, 148);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export class CoastRoad {
  readonly group = new THREE.Group();
  private readonly parts = new Map<string, THREE.BufferGeometry[]>();
  private readonly materials: Record<string, THREE.Material> = {
    asfalt: paint(0x6a6c70, 0.7),
    vorera: paint(0xbdb8ae),
    pintura: paint(0xf1f1ec, 0.6),
    formigo: paint(0xb3aea3),
    mur: paint(0xe9e6dd),
    ferro: paint(0xc3c8ca, 0.45, 0.5),
    vermell: paint(0xb5392f, 0.7),
    fosc: new THREE.MeshBasicMaterial({ color: 0x0b0c0e }),
    balast: paint(0x6e6359, 1),
    travessa: paint(0x8c8579, 1),
    rail: paint(0x5c5a58, 0.45, 0.6),
    tronc: paint(0x6b4f3a, 1),
    pi: paint(0x2d5a36),
    aigua: paint(0x0e7490, 0.15, 0.18),
    rètol: new THREE.MeshStandardMaterial({ map: endSign(), roughness: 0.6 }),
  };
  private readonly axis: Station[];

  constructor(scene: THREE.Scene, private readonly loader: CalellaLoader, private readonly coast: CoastTerrain) {
    this.group.name = 'Calella_Costa_Far';
    this.axis = this.stations();
    this.addGround();
    this.addSea();
    this.addRoad();
    this.addEdges();
    this.addViaduct();
    this.addEnd();
    this.addRailway();
    this.addPines();
    registerWetSurface(this.materials.asfalt as THREE.MeshStandardMaterial);
    this.mergeParts();
    scene.add(this.group);
  }

  // --- Eines -------------------------------------------------------------------------------------------------------------

  private push(material: string, geometry: THREE.BufferGeometry): void {
    const flat = geometry.index ? geometry.toNonIndexed() : geometry;
    if (material !== 'rètol') flat.deleteAttribute('uv');
    const list = this.parts.get(material);
    if (list) list.push(flat);
    else this.parts.set(material, [flat]);
  }

  private soup(material: string, position: number[]): void {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    geometry.computeVertexNormals();
    this.push(material, geometry);
  }

  /** Bloc allargat entre dos punts de la planta, amb la base i el cap a cotes pròpies a cada extrem. */
  private beam(material: string, a: Point, b: Point, width: number, bottom: readonly [number, number], top: readonly [number, number], baseWidth = width): void {
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (length < 0.01) return;
    const nx = -(b[1] - a[1]) / length / 2;
    const nz = (b[0] - a[0]) / length / 2;
    const corner = (p: Point, side: number, w: number, y: number): number[] => [p[0] + nx * w * side, y, p[1] + nz * w * side];
    const [a0, a1, b0, b1] = [corner(a, -1, baseWidth, bottom[0]), corner(a, 1, baseWidth, bottom[0]), corner(b, -1, baseWidth, bottom[1]), corner(b, 1, baseWidth, bottom[1])];
    const [c0, c1, d0, d1] = [corner(a, -1, width, top[0]), corner(a, 1, width, top[0]), corner(b, -1, width, top[1]), corner(b, 1, width, top[1])];
    this.soup(material, [
      c0, c1, d1, c0, d1, d0, a1, b1, d1, a1, d1, c1, b0, a0, c0, b0, c0, d0, a0, a1, c1, a0, c1, c0, b1, b0, d0, b1, d0, d1,
      a0, b0, b1, a0, b1, a1,
    ].flat());
  }

  private stations(): Station[] {
    const road = this.coast.data.carretera;
    let s = 0;
    return road.map(([x, z, y, half], k) => {
      const [p, q] = [road[Math.max(0, k - 1)], road[Math.min(road.length - 1, k + 1)]];
      const length = Math.hypot(q[0] - p[0], q[1] - p[1]);
      if (k > 0) s += Math.hypot(x - road[k - 1][0], z - road[k - 1][1]);
      // Normal cap a mar
      return { x, z, y, half, nx: (q[1] - p[1]) / length, nz: -(q[0] - p[0]) / length, s };
    });
  }

  private at(k: number, side: number): Point {
    const p = this.axis[k];
    return [p.x + p.nx * side, p.z + p.nz * side];
  }

  /** Franja horitzontal al llarg de la carretera, entre dues distàncies a l'eix. */
  private strip(material: string, s0: (p: Station) => number, s1: (p: Station) => number, lift: number, keep: (k: number) => boolean = () => true): void {
    const out: number[] = [];
    for (let k = 0; k + 1 < this.axis.length; k += 1) {
      if (!keep(k)) continue;
      const [p, q] = [this.axis[k], this.axis[k + 1]];
      const [a, b, c, d] = [this.at(k, s0(p)), this.at(k, s1(p)), this.at(k + 1, s1(q)), this.at(k + 1, s0(q))];
      const [y0, y1] = [p.y + lift, q.y + lift];
      out.push(a[0], y0, a[1], c[0], y1, c[1], b[0], y0, b[1], a[0], y0, a[1], d[0], y1, d[1], c[0], y1, c[1]);
    }
    this.soup(material, out);
  }

  // --- Terreny -----------------------------------------------------------------------------------------------------------

  private addGround(): void {
    const cuts = openAreas();
    for (const [cls, position] of this.coast.buildGround()) {
      const [name, color] = GROUND_COLORS[cls];
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
      geometry.computeVertexNormals();
      const mesh = new THREE.Mesh(geometry, paint(color, 1));
      mesh.name = `Calella_Costa_${name}`;
      mesh.receiveShadow = true;
      mesh.castShadow = name !== 'Sorra';
      // Torrents i passos soterrats que hi obren el terra
      carveGround(mesh, cuts);
      this.group.add(mesh);
    }
  }

  private addSea(): void {
    const out: number[] = [];
    // Un dit per sota del mar del nivell, que n'ocupa una part
    const y = -0.14;
    for (const [x, z, size] of this.coast.seaCells()) {
      out.push(x, y, z + size, x + size, y, z + size, x + size, y, z, x, y, z + size, x + size, y, z, x, y, z);
    }
    this.soup('aigua', out);
  }

  // --- Carretera ---------------------------------------------------------------------------------------------------------

  private hasPath(k: number): boolean {
    return this.axis[k].x > PATH_END_X;
  }

  private addRoad(): void {
    const last = this.axis.length - 1;
    this.strip('asfalt', (p) => -p.half, (p) => p.half + PATH_FROM_M, 0);
    this.strip('vorera', (p) => p.half + PATH_FROM_M - 0.1, (p) => p.half + PATH_TO_M, 0.05, (k) => this.hasPath(k));

    // Línies: vora de la calçada, i mitjana ratllada on els dos sentits se separen
    const edge = (p: Station): number => p.half - THREE.MathUtils.lerp(0.7, 1.35, Math.min(1, p.s / 30));
    const inner = (p: Station): number => Math.max(0.12, edge(p) - 3.4);
    for (const side of [1, -1]) {
      this.strip('pintura', (p) => side * edge(p) - 0.075, (p) => side * edge(p) + 0.075, 0.015);
      this.strip('pintura', (p) => side * inner(p) - 0.06, (p) => side * inner(p) + 0.06, 0.015);
    }
    const hatch: number[] = [];
    for (let k = 1; k + 1 < last; k += 1) {
      const p = this.axis[k];
      const w = inner(p);
      if (w < 0.45) continue;
      const [a, b] = [this.at(k, -w), this.at(k + 1, w)];
      const [dx, dz] = [(this.axis[k + 1].x - p.x) * 0.09, (this.axis[k + 1].z - p.z) * 0.09];
      const [y0, y1] = [p.y + 0.015, this.axis[k + 1].y + 0.015];
      hatch.push(a[0] - dx, y0, a[1] - dz, b[0] + dx, y1, b[1] + dz, b[0] - dx, y1, b[1] - dz, a[0] - dx, y0, a[1] - dz, a[0] + dx, y0, a[1] + dz, b[0] + dx, y1, b[1] + dz);
    }
    this.soup('pintura', hatch);

    // Es trepitja a la cota de l'asfalt, per trams curts de planta
    const chunk = 6;
    for (let k = 0; k < last; k += chunk) {
      const n = Math.min(k + chunk, last);
      const out = (i: number): number => this.axis[i].half + (this.hasPath(k) ? PATH_TO_M : PATH_FROM_M);
      const sea: Point[] = [];
      const land: Point[] = [];
      for (let i = k; i <= n; i += 1) {
        sea.push(this.at(i, out(i)));
        land.unshift(this.at(i, -this.axis[i].half));
      }
      this.loader.addWalkSurface([...sea, ...land].map(([x, z]) => [x, z]), (x, z) => this.heightOn(k, n, x, z));
    }
  }

  private heightOn(from: number, to: number, x: number, z: number): number {
    let best = Infinity;
    let y = this.axis[from].y;
    for (let k = from; k < to; k += 1) {
      const [p, q] = [this.axis[k], this.axis[k + 1]];
      const [dx, dz] = [q.x - p.x, q.z - p.z];
      const t = THREE.MathUtils.clamp(((x - p.x) * dx + (z - p.z) * dz) / (dx * dx + dz * dz), 0, 1);
      const d = (p.x + dx * t - x) ** 2 + (p.z + dz * t - z) ** 2;
      if (d < best) {
        best = d;
        y = p.y + (q.y - p.y) * t;
      }
    }
    return y;
  }

  /** Barrera de formigó, barana de la vorera i biona dels trams sense vorera. */
  private addEdges(): void {
    const last = this.axis.length - 1;
    const solid: { a: Point; b: Point }[] = [];
    const run = (side: (k: number) => number, keep: (k: number) => boolean, draw: (k: number, a: Point, b: Point) => void): void => {
      let start = -1;
      for (let k = 0; k <= last; k += 1) {
        const on = k < last && keep(k);
        if (on) {
          draw(k, this.at(k, side(k)), this.at(k + 1, side(k + 1)));
          if (start < 0) start = k;
        }
        if (start >= 0 && (!on || k + 1 - start >= 3)) {
          const end = on ? k + 1 : k;
          if (end > start) solid.push({ a: this.at(start, side(start)), b: this.at(end, side(end)) });
          start = -1;
        }
      }
    };
    const y = (k: number, h: number): [number, number] => [this.axis[k].y + h, this.axis[k + 1].y + h];
    const atCarPark = (k: number): boolean => this.axis[k].x > CAR_PARK_X[0] && this.axis[k].x < CAR_PARK_X[1];
    const drop = (k: number, side: number): number => this.axis[k].y - this.loader.terrainHeight(...this.at(k, side));

    // Davant del mar: barrera entre calçada i vorera
    run((k) => this.axis[k].half + PATH_FROM_M - 0.3, (k) => this.hasPath(k) && !atCarPark(k),
      (k, a, b) => this.beam('formigo', a, b, 0.18, y(k, 0), y(k, 0.8), 0.5));
    // Barana de la vorera on el terreny cau
    run((k) => this.axis[k].half + PATH_TO_M, (k) => this.hasPath(k) && drop(k, this.axis[k].half + PATH_TO_M + 3) > 0.7,
      (k, a, b) => this.railing(k, a, b));
    // Biona: costat de mar sense vorera, i costat de terra quan hi ha talús avall
    const guard = (k: number, a: Point, b: Point): void => {
      this.beam('ferro', a, b, 0.06, y(k, 0.42), y(k, 0.74));
      this.beam('ferro', a, [a[0] + 0.09, a[1] + 0.09], 0.12, [this.axis[k].y - 0.3, this.axis[k].y - 0.3], [this.axis[k].y + 0.7, this.axis[k].y + 0.7]);
    };
    run((k) => this.axis[k].half + 0.35, (k) => !this.hasPath(k) && !this.onViaduct(k), guard);
    run((k) => -this.axis[k].half - 0.35, (k) => !this.onViaduct(k) && drop(k, -this.axis[k].half - 5) > 0.7, guard);
    // Peu del mur de roca, com al tram del mirador
    run((k) => -this.axis[k].half - 0.2, (k) => this.axis[k].z < 606 && drop(k, -this.axis[k].half - 5) <= 0.7,
      (k, a, b) => this.beam('formigo', a, b, 0.35, y(k, -1), y(k, 0.9)));

    for (const { a, b } of solid) this.solidEdge(a, b);
  }

  private solidEdge(a: Point, b: Point, half = 0.3): void {
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const nx = (-(b[1] - a[1]) / length) * half;
    const nz = ((b[0] - a[0]) / length) * half;
    this.loader.addSolidFootprint([[a[0] + nx, a[1] + nz], [b[0] + nx, b[1] + nz], [b[0] - nx, b[1] - nz], [a[0] - nx, a[1] - nz]]);
  }

  private railing(k: number, a: Point, b: Point): void {
    const [y0, y1] = [this.axis[k].y + 0.05, this.axis[k + 1].y + 0.05];
    for (const h of [0.5, 1]) this.beam('ferro', a, b, h === 1 ? 0.06 : 0.03, [y0 + h - 0.04, y1 + h - 0.04], [y0 + h, y1 + h]);
    for (const t of [0, 0.5]) {
      const p: Point = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      this.beam('ferro', p, [p[0] + 0.05, p[1]], 0.05, [y0 - 0.4, y0 - 0.4], [y0 + (y1 - y0) * t + 1, y0 + (y1 - y0) * t + 1]);
    }
  }

  // --- Viaducte del torrent de la Cabra ------------------------------------------------------------------------------------

  private onViaduct(k: number): boolean {
    const [from, to] = this.coast.data.viaducte;
    return this.axis[k].s >= from - 4 && this.axis[k].s <= to;
  }

  private addViaduct(): void {
    const deck = this.axis.map((_, k) => k).filter((k) => this.onViaduct(k) && k + 1 < this.axis.length);
    for (const k of deck) {
      const [p, q] = [this.axis[k], this.axis[k + 1]];
      this.beam('formigo', [p.x, p.z], [q.x, q.z], p.half * 2 + 1.3, [p.y - 1.5, q.y - 1.5], [p.y - 0.03, q.y - 0.03]);
      for (const side of [-1, 1]) {
        const [a, b] = [this.at(k, side * (p.half + 0.4)), this.at(k + 1, side * (q.half + 0.4))];
        this.beam('formigo', a, b, 0.3, [p.y - 0.1, q.y - 0.1], [p.y + 0.6, q.y + 0.6]);
        this.beam('ferro', a, b, 0.08, [p.y + 0.95, q.y + 0.95], [p.y + 1.03, q.y + 1.03]);
        this.beam('ferro', a, [a[0] + 0.07, a[1]], 0.07, [p.y + 0.5, p.y + 0.5], [p.y + 1, p.y + 1]);
        this.solidEdge(a, b);
      }
    }
    for (let i = 5; i < deck.length - 2; i += 5) {
      const p = this.axis[deck[i]];
      for (const side of [-0.55, 0.55]) {
        const [x, z] = this.at(deck[i], p.half * side);
        const foot = (this.coast.heightAt(x, z) ?? 0) - 1;
        this.push('formigo', new THREE.CylinderGeometry(0.65, 0.65, p.y - 1.4 - foot, 10).translate(x, (p.y - 1.4 + foot) / 2, z));
      }
    }
  }

  // --- Final del mapa ------------------------------------------------------------------------------------------------------

  /** Barreres d'obres i rètol: la carretera es veu continuar, però la partida s'acaba aquí. */
  private addEnd(): void {
    const k = this.axis.findIndex((p) => p.x < END_X);
    if (k < 0) return;
    const p = this.axis[k];
    const count = 6;
    for (let i = 0; i < count; i += 1) {
      const from = this.at(k, -p.half + (i * 2 * p.half) / count + 0.1);
      const to = this.at(k, -p.half + ((i + 1) * 2 * p.half) / count - 0.1);
      this.beam(i % 2 ? 'mur' : 'vermell', from, to, 0.18, [p.y, p.y], [p.y + 0.85, p.y + 0.85], 0.5);
    }
    this.solidEdge(this.at(k, -p.half - 0.6), this.at(k, p.half + 0.6), 0.4);
    const [x, z] = this.at(k, p.half - 1.2);
    // De cara a qui ve de Calella
    const yaw = Math.atan2(this.axis[k - 1].x - p.x, this.axis[k - 1].z - p.z);
    this.push('rètol', new THREE.PlaneGeometry(2.4, 0.9).translate(0, 0, 0.05).rotateY(yaw).translate(x, p.y + 2.6, z));
    this.push('ferro', new THREE.BoxGeometry(2.4, 0.9, 0.05).rotateY(yaw).translate(x, p.y + 2.6, z));
    for (const side of [-0.9, 0.9]) {
      this.push('ferro', new THREE.BoxGeometry(0.08, 2.6, 0.08).translate(side, 0, -0.03).rotateY(yaw).translate(x, p.y + 1.3, z));
    }
  }

  // --- Via del tren ----------------------------------------------------------------------------------------------------------

  private addRailway(): void {
    const mouths = this.coast.data.tunels;
    const via = this.coast.data.via;
    const open = (x: number): boolean => x > mouths[0][0] || (x < mouths[1][0] && x > mouths[2][0]) || x < mouths[3][0];
    for (let k = 0; k + 1 < via.length; k += 1) {
      const [p, q] = [via[k], via[k + 1]];
      if (!open((p[0] + q[0]) / 2)) continue;
      const [a, b]: [Point, Point] = [[p[0], p[2]], [q[0], q[2]]];
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const n: Point = [-(b[1] - a[1]) / length, (b[0] - a[0]) / length];
      this.beam('balast', a, b, 3, [p[1] - 0.9, q[1] - 0.9], [p[1] - 0.12, q[1] - 0.12], 4.4);
      for (const side of [-RAIL_GAUGE_HALF_M, RAIL_GAUGE_HALF_M]) {
        const off = (c: Point): Point => [c[0] + n[0] * side, c[1] + n[1] * side];
        this.beam('rail', off(a), off(b), 0.08, [p[1] - 0.12, q[1] - 0.12], [p[1] + 0.05, q[1] + 0.05]);
      }
      const sleepers = Math.round(length / 0.75);
      for (let i = 0; i < sleepers; i += 1) {
        const t = (i + 0.5) / sleepers;
        const c: Point = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
        const y = p[1] + (q[1] - p[1]) * t;
        this.beam('travessa', [c[0] - n[0] * 1.3, c[1] - n[1] * 1.3], [c[0] + n[0] * 1.3, c[1] + n[1] * 1.3], 0.24, [y - 0.16, y - 0.16], [y - 0.07, y - 0.07]);
      }
    }
    mouths.forEach(([x, z], k) => this.addMouth(x, z, k % 2 === 0));
  }

  /** Boca de túnel: mur de formigó amb arc, encaixat al talús. `east` diu cap on s'obre. */
  private addMouth(x: number, z: number, east: boolean): void {
    const via = this.coast.data.via;
    let k = 1;
    while (k < via.length - 2 && via[k][0] < x) k += 1;
    const [p, q] = [via[k - 1], via[k]];
    const sign = east ? 1 : -1;
    const [dx, dz] = [(q[0] - p[0]) * sign, (q[2] - p[2]) * sign];
    const yaw = Math.atan2(dx, dz);
    const length = Math.hypot(dx, dz);
    const y = p[1] - 0.3;
    const ground = (d: number, side: number): number =>
      this.coast.heightAt(x + (dx * d + dz * side) / length, z + (dz * d - dx * side) / length) ?? y;
    const top = THREE.MathUtils.clamp(Math.max(ground(-4, 0), ground(-4, 4), ground(-4, -4)) - y + 0.5, 7.4, 9.2);
    const face = new THREE.Shape([[-6.5, -1], [6.5, -1], [6.5, top - 1.2], [5, top], [-5, top], [-6.5, top - 1.2]].map(([a, b]) => new THREE.Vector2(a, b)));
    const hole = new THREE.Path();
    hole.moveTo(-2.7, -0.5).lineTo(-2.7, 3.6).absarc(0, 3.6, 2.7, Math.PI, 0, true).lineTo(2.7, -0.5).closePath();
    face.holes.push(hole);
    const place = (g: THREE.BufferGeometry): THREE.BufferGeometry => g.rotateY(yaw).translate(x, y, z);
    this.push('formigo', place(new THREE.ExtrudeGeometry(face, { depth: 1.6, bevelEnabled: false, curveSegments: 10 }).translate(0, 0, -1.2)));
    this.push('mur', place(new THREE.BoxGeometry(10.6, 0.35, 2).translate(0, top + 0.1, -0.35)));
    // El fons negre amaga el terreny; el tren hi desapareix
    this.push('fosc', place(new THREE.PlaneGeometry(5.6, 7).translate(0, 3, -1.15)));
  }

  // --- Pins ------------------------------------------------------------------------------------------------------------------

  private addPines(): void {
    let seed = 41;
    const random = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (const [x, z, size] of this.coast.data.pins) {
      const y = this.coast.heightAt(x, z);
      if (y === null) continue;
      const height = 5.4 * size;
      this.push('tronc', new THREE.CylinderGeometry(0.13 * size, 0.24 * size, height, 5).translate(x, y + height / 2 - 0.3, z));
      for (let k = 0; k < 3; k += 1) {
        const r = (k === 0 ? 2.6 : 1.7) * size;
        const angle = random() * Math.PI * 2;
        const off = k === 0 ? 0 : 1.7 * size;
        this.push('pi', new THREE.IcosahedronGeometry(r, 1).scale(1, 0.48, 1).rotateY(angle).translate(x + Math.cos(angle) * off, y + height + (k === 0 ? 0.3 : -0.4 - random()) * size, z + Math.sin(angle) * off));
      }
    }
  }

  private mergeParts(): void {
    for (const [name, list] of this.parts) {
      const geometry = mergeGeometries(list, false);
      if (!geometry) throw new Error(`No s'han pogut fusionar les peces de «${name}»`);
      geometry.computeBoundingSphere();
      const mesh = new THREE.Mesh(geometry, this.materials[name]);
      mesh.name = `Calella_Costa_${name}`;
      mesh.castShadow = !['aigua', 'asfalt', 'vorera', 'pintura', 'balast', 'fosc'].includes(name);
      mesh.receiveShadow = !['aigua', 'fosc'].includes(name);
      this.group.add(mesh);
      for (const part of list) part.dispose();
    }
    this.parts.clear();
  }
}
