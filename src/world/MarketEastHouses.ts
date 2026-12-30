import * as THREE from 'three';
import type { CalellaLoader } from '../CalellaLoader';
import { claddingTexture, corner, distance, Faces, lerp, outward, shift } from './FacadeFaces';
import { toWorld, type Point } from './MarketCarParkPlan';

/**
 * Cases de llevant de l'aparcament del mercat, vistes per darrere: el bloc de maó amb la mitgera de planxa
 * beix, la casa estreta de dos balcons, les dues cases blanques bessones, el bloc alt blanc i els dos del costat.
 *
 * Planta: Catastro INSPIRE, parts 5131-5155 i 5211-5215. Alçades de balcons i obertures, amidades sobre dues
 * vistes de carrer de 2023 (±0,5 m); el capdamunt s'ajusta als blocs del joc, que hi coincideixen a menys d'1 m.
 * Només se'n refà la cara de l'aparcament: la resta de cada casa continua sent la genèrica.
 * PROVISIONAL: el tros de muntanya del bloc de maó (repeteix els balcons) i tot el que tapen els murs.
 */

interface Balcony { from: number; to: number; floor: number; out: number; rail: 'bars' | 'solid' | 'slats'; tint: number; slab?: number }
/** `shut`: tros de persiana abaixada, de 0 a 1. */
interface Opening { from: number; width: number; low: number; height: number; shut?: number; blind?: number }
interface Awning { from: number; to: number; high: number; out: number; colors: [number, number] }
interface House {
  /** Aresta de la façana, de muntanya a mar, [est, nord]. */
  front: number[][];
  low: number;
  top: number;
  tint: number;
  /** Fins on se'n treu el genèric cap enfora (m): els blocs de balcons del Catastro. */
  clear?: number;
  bands?: { at: number; height: number; tint: number }[];
  balconies?: Balcony[];
  openings?: Opening[];
  awnings?: Awning[];
}

const WHITE = 0xebe7df;
const IRON = 0x3a3e42;
const GREEN: [number, number] = [0x4f7f56, 0xe9e4d2];
const BLIND = 0xddd6c6;

/** Dues portes per balcó, amb la persiana una mica diferent a cada planta. */
const doors = (floors: number[], places: [from: number, width: number][], shut: number[], blind = BLIND): Opening[] =>
  floors.flatMap((low, i) => places.map(([from, width], k) => ({ from, width, low, height: 2.15, shut: shut[(i * places.length + k) % shut.length], blind })));
const balconies = (floors: number[], from: number, to: number, out: number, tint = IRON, slab?: number): Balcony[] =>
  floors.map((floor) => ({ from, to, floor, out, rail: 'bars' as const, tint, slab }));

const HOUSES: House[] = [
  // Bloc de maó de tocar a Sant Jaume
  {
    front: [[242.05, 334.7], [248.6, 321.7]], low: 0, top: 13.5, tint: 0xd8b592, clear: 1.4,
    bands: [{ at: 3.4, height: 0.3, tint: 0x8f8f7c }, { at: 6.2, height: 0.3, tint: 0x8f8f7c }, { at: 9.1, height: 0.3, tint: 0x8f8f7c }, { at: 12.6, height: 0.9, tint: 0x8f8f7c }],
    balconies: [1.4, 5.7, 10].flatMap((from) => [6.5, 9.4].map((floor) => ({ from, to: from + 2.9, floor, out: 1.05, rail: 'solid' as const, tint: 0x9d9a90 }))),
    openings: [1.4, 5.7, 10].flatMap((from) => doors([6.5, 9.4], [[from + 0.3, 2.2]], [0.45, 0.2, 0.7])),
    awnings: [1.4, 5.7, 10].flatMap((from) => [5.9, 8.9].map((high) => ({ from: from + 0.1, to: from + 2.7, high, out: 1, colors: GREEN }))),
  },
  // Casa estreta: planta baixa més tres, balcons de banda a banda
  {
    front: [[251.6, 318], [253.8, 313.3]], low: 0, top: 12.6, tint: 0xa79e8f,
    bands: [{ at: 11.9, height: 0.7, tint: 0xd8d2c5 }],
    balconies: [...balconies([5.5, 8.2], 0.15, 5.05, 0.9), { from: 0.15, to: 5.05, floor: 11.1, out: 0.7, rail: 'bars', tint: 0xa79e8f }],
    openings: [...doors([5.5], [[0.6, 1.7], [3, 1.5]], [0]), ...doors([8.2], [[0.6, 1.7], [3, 1.6]], [0.1, 1], 0x3f6b58)],
  },
  // Caseta blanca del fons del pati
  { front: [[256, 314.5], [258.2, 309.8]], low: 0, top: 3.7, tint: 0xe9e3d8, openings: [{ from: 1.2, width: 0.9, low: 1.9, height: 1.3, shut: 1 }] },
  {
    front: [[259.5, 316.3], [261.8, 311.6]], low: 0, top: 8.3, tint: 0xe6d6c2,
    openings: [{ from: 0.9, width: 1.1, low: 5.2, height: 1.5, shut: 1 }, { from: 3.1, width: 1.1, low: 5.2, height: 1.5, shut: 0.4 }],
  },
  // Dues cases blanques bessones
  {
    front: [[255.9, 308.6], [260.3, 299.45]], low: 0, top: 10.5, tint: WHITE,
    bands: [{ at: 8.75, height: 0.12, tint: 0xcfcabf }, { at: 10.38, height: 0.12, tint: 0xcfcabf }],
    balconies: [
      { from: 0.9, to: 5, floor: 6.35, out: 1, rail: 'bars', tint: 0xd6d3ca },
      { from: 5.15, to: 9.05, floor: 6.35, out: 1, rail: 'slats', tint: 0xc3b096 },
    ],
    openings: [
      { from: 1.1, width: 1.9, low: 6.35, height: 2.2, shut: 0.15 }, { from: 3.5, width: 1.3, low: 6.35, height: 2.2, shut: 1 },
      { from: 5.35, width: 1.5, low: 6.35, height: 2.1, shut: 0.55 }, { from: 7.4, width: 1.3, low: 6.35, height: 2.1, shut: 1 },
      { from: 1.2, width: 1.8, low: 3.5, height: 2.1 }, { from: 6, width: 2, low: 3.5, height: 2.1 },
    ],
    awnings: [
      { from: 0.3, to: 4.7, high: 5.95, out: 0.7, colors: [0x8d5a4c, 0xe6ddcf] },
      { from: 5.2, to: 9.2, high: 6.05, out: 2, colors: GREEN },
    ],
  },
  // El cos del darrere de les bessones, més alt
  { front: [[257.9, 309.6], [262.2, 300.4]], low: 9.5, top: 12.5, tint: 0xddd8cd },
  // Bloc alt
  {
    front: [[261, 299.8], [265.6, 290.6]], low: 3, top: 19, tint: WHITE,
    balconies: [...balconies([8.4, 11.3, 14.1], 0.7, 5.7, 1), { from: 0.7, to: 5.7, floor: 5.4, out: 1, rail: 'solid', tint: 0x34383c }, { from: 0.7, to: 5.7, floor: 17, out: 0.9, rail: 'bars', tint: WHITE }],
    openings: [...doors([5.4, 8.4, 11.3, 14.1], [[1, 1.7], [3.4, 1.7]], [0.2, 0, 0, 0.6, 0.1]), ...[5.9, 8.9, 11.8, 14.6].map((low, i) => ({ from: 7.8, width: 1.35, low, height: 1.4, shut: [0.5, 0.2, 1, 0.3][i] }))],
    awnings: [{ from: 0.8, to: 5.4, high: 4.9, out: 1, colors: GREEN }],
  },
  {
    front: [[265.6, 290.6], [267.8, 286.2]], low: 3, top: 19.5, tint: 0xe2ddd3,
    balconies: balconies([5.6, 8.5, 11.4, 14.3], 0.25, 4.7, 0.95),
    openings: doors([5.6, 8.5, 11.4, 14.3], [[0.6, 1.5], [2.7, 1.5]], [0.3, 1, 0, 0.5, 0.2]),
    awnings: [{ from: 0.4, to: 4.5, high: 13.7, out: 0.8, colors: [0x3d6a94, 0x3d6a94] }],
  },
  {
    front: [[267.8, 286.2], [269.8, 282.2]], low: 3, top: 12.8, tint: 0xe0d7c4,
    balconies: balconies([6.1, 9], 0.25, 4.3, 0.95),
    openings: doors([6.1, 9], [[0.6, 1.4], [2.5, 1.4]], [0.3, 0.6]),
    awnings: [6, 11.4].map((high) => ({ from: 0.4, to: 4.2, high: high + 0.2, out: 1.2, colors: [0xe3cf98, 0xf0e6cc] as [number, number] })),
  },
  // Terrasses d'una planta que toquen el mur de l'aparcament
  { front: [[256.5, 297.5], [265.2, 279.8]], low: 0, top: 3.6, tint: 0xddd8cd },
];

/** Mitgeres de costat, d'esquerra a dreta vistes des de fora. `ribbed`: folrades de planxa ondulada. */
const SIDES: { line: number[][]; low: number; top: number; tint: number; ribbed?: boolean; stripes?: number[] }[] = [
  { line: [[248.6, 321.7], [252.7, 324]], low: 0, top: 13.5, tint: 0xffefd0, ribbed: true },
  { line: [[252.7, 324], [261.6, 329]], low: 0, top: 15.6, tint: 0xffefd0, ribbed: true },
  { line: [[258.1, 321.4], [251.6, 318]], low: 0, top: 12.6, tint: 0xcfc0a4 },
  { line: [[253.8, 313.3], [259.5, 316.3]], low: 0, top: 12.6, tint: 0xd9b98c },
  { line: [[272.4, 317], [257.9, 309.6]], low: 0, top: 12.5, tint: 0xd8d4c9, ribbed: true },
  { line: [[257.9, 309.6], [255.9, 308.6]], low: 0, top: 10.5, tint: 0xd8d4c9, ribbed: true },
  { line: [[272.3, 305.6], [261, 299.8]], low: 9, top: 19, tint: 0xe4ddd1, stripes: [5.6, 11.6] },
];
/** Cos d'una planta que el Catastro dibuixa on a la realitat hi ha un pati amb pèrgola. */
const YARD = [[247.1, 315.9], [251.5, 318.2], [254, 313.2], [249.6, 310.9]];

export class MarketEastHouses {
  readonly group = new THREE.Group();

  constructor(scene: THREE.Scene, loader: CalellaLoader) {
    this.group.name = 'Calella_Cases_Llevant_Mercat';
    const solid = new Faces();
    const thin = new Faces();
    const ribbed = new Faces();
    loader.removeFalseBuilding(YARD.map(toWorld));
    for (const house of HOUSES) this.addHouse(loader, house, solid, thin);
    for (const { line, low, top, tint, ribbed: isRibbed, stripes } of SIDES) {
      const [a, b] = line.map(toWorld);
      const n = outward(a, b);
      const ground = loader.getGroundHeight(...a);
      const [p, q] = [shift(a, n, 0.08), shift(b, n, 0.08)];
      const length = distance(p, q);
      const height = (top - low) / 3;
      (isRibbed ? ribbed : solid).quad(
        [corner(p, ground + low), corner(q, ground + low), corner(q, ground + top), corner(p, ground + top)], [[0, 0], [length, 0], [length, height], [0, height]], tint
      );
      for (const m of stripes ?? []) {
        solid.wall(shift(lerp(p, q, (m - 0.2) / length), n, 0.02), shift(lerp(p, q, (m + 0.2) / length), n, 0.02), ground + low, ground + top, 0xc98a72);
      }
    }
    const name = this.group.name;
    this.group.add(solid.mesh(`${name}_Obra`, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.93 })));
    this.group.add(ribbed.mesh(`${name}_Planxa`, new THREE.MeshStandardMaterial({ map: claddingTexture(), vertexColors: true, roughness: 0.75 })));
    const railing = thin.mesh(`${name}_Baranes`, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, side: THREE.DoubleSide }));
    railing.castShadow = false;
    this.group.add(railing);
    scene.add(this.group);
  }

  private addHouse(loader: CalellaLoader, house: House, solid: Faces, thin: Faces): void {
    const [left, right] = house.front.map(toWorld);
    const n = outward(left, right);
    const length = distance(left, right);
    const at = (m: number, off = 0): Point => shift(lerp(left, right, m / length), n, off);
    // El genèric només es treu on els triangles hi queden sencers: la franja passa una mica dels extrems
    const strip = (outer: number): Point[] => [at(-0.35, outer), at(length + 0.35, outer), at(length + 0.35, -0.5), at(-0.35, -0.5)];
    loader.removeFalseBuilding(strip(house.clear ?? 0.6));
    // Els pisos de sobre d'un altre cos no aturen ningú; els altres, un gruix d'un metre i mig
    if (house.low < 9) loader.addSolidFootprint([left, right, at(length, -1.5), at(0, -1.5)]);
    const ground = loader.getGroundHeight(...lerp(left, right, 0.5));
    const panel = (from: number, to: number, low: number, high: number, off: number, tint: number) =>
      solid.wall(at(from, off), at(to, off), ground + low, ground + high, tint);

    panel(0, length, house.low || -1.5, house.top, 0, house.tint);
    solid.box(at(0, 0.04), at(length, 0.04), 0.24, ground + house.top - 0.05, ground + house.top + 0.07, 0xcbc5b8);
    for (const { at: low, height, tint } of house.bands ?? []) panel(0, length, low, low + height, 0.02, tint);

    for (const { from, width, low, height, shut = 0, blind = BLIND } of house.openings ?? []) {
      panel(from - 0.06, from + width + 0.06, low - 0.05, low + height + 0.06, 0.03, 0xf1eee7);
      for (const k of [0, 1]) {
        const start = from + 0.02 + (k * width) / 2;
        panel(start, start + width / 2 - 0.05, low, low + height, 0.04, 0x46545f);
      }
      if (shut) panel(from, from + width, low + height * (1 - shut), low + height, 0.05, blind);
    }

    for (const { from, to, floor, out, rail, tint, slab } of house.balconies ?? []) {
      const y = ground + floor;
      solid.box(at(from, out), at(to, out), out, y - 0.22, y, slab ?? house.tint);
      const line = [at(from + 0.04, 0), at(from + 0.04, out - 0.04), at(to - 0.04, out - 0.04), at(to - 0.04, 0)];
      // Coberta de dalt de tot: llosa sense barana
      if (tint === house.tint) continue;
      for (let i = 0; i + 1 < line.length; i += 1) {
        const [p, q] = [line[i], line[i + 1]];
        if (rail === 'solid') {
          thin.wall(p, q, y, y + 1, tint);
          continue;
        }
        for (const h of [0.08, 0.98]) thin.wall(p, q, y + h, y + h + 0.05, tint);
        const count = Math.max(1, Math.round(distance(p, q) / (rail === 'slats' ? 0.13 : 0.15)));
        const fill = rail === 'slats' ? 0.75 : 0.16;
        for (let k = 0; k < count; k += 1) thin.wall(lerp(p, q, k / count), lerp(p, q, (k + fill) / count), y + 0.08, y + 1, tint);
      }
    }

    for (const { from, to, high, out, colors } of house.awnings ?? []) {
      const count = Math.max(2, Math.round((to - from) / 0.22));
      const [y, drop] = [ground + high, out * 0.45];
      for (let k = 0; k < count; k += 1) {
        const [a, b] = [from + ((to - from) * k) / count, from + ((to - from) * (k + 1)) / count];
        const edge = [at(a, out), at(b, out)];
        thin.quad([corner(edge[0], y - drop), corner(edge[1], y - drop), corner(at(b, 0.06), y), corner(at(a, 0.06), y)], undefined, colors[k % 2]);
        thin.wall(edge[0], edge[1], y - drop - 0.22, y - drop, colors[k % 2]);
      }
    }
  }
}
