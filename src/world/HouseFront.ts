import type { CalellaLoader } from '../CalellaLoader';
import { corner, distance, lerp, outward, shift, type Faces } from './FacadeFaces';
import { toWorld, type Point } from './MarketCarParkPlan';

/** Façana descrita amb dades: balcons, obertures, franges i tendals, en metres des de l'extrem esquerre i des del terra. */
export interface Balcony { from: number; to: number; floor: number; out: number; rail: 'bars' | 'solid' | 'slats'; tint: number; slab?: number }
/** `shut`: tros de persiana abaixada, de 0 a 1. */
export interface Opening { from: number; width: number; low: number; height: number; shut?: number; blind?: number; frame?: number; glass?: number }
export interface Awning { from: number; to: number; high: number; out: number; colors: [number, number] }
export interface HouseFront {
  /** Aresta de la façana, de muntanya a mar, [est, nord]. */
  front: number[][];
  low: number;
  top: number;
  tint: number;
  /** Cota del terra; si no, la del mig de la façana. */
  ground?: number;
  /** Fins on se'n treu el genèric cap enfora (m): els blocs de balcons del Catastro. */
  clear?: number;
  bands?: { at: number; height: number; tint: number }[];
  balconies?: Balcony[];
  openings?: Opening[];
  awnings?: Awning[];
}

const BLIND = 0xddd6c6;

/** Dues portes per balcó, amb la persiana una mica diferent a cada planta. */
export const doors = (floors: number[], places: [from: number, width: number][], shut: number[], blind = BLIND): Opening[] =>
  floors.flatMap((low, i) => places.map(([from, width], k) => ({ from, width, low, height: 2.15, shut: shut[(i * places.length + k) % shut.length], blind })));

/**
 * Façana sencera d'una casa davant del seu bloc genèric, que es treu. Les obres opaques van a `solid` i les baranes
 * i tendals a `thin`; amb `wall`, la paret surt d'aquell material amb la textura en metres.
 */
export function addHouseFront(loader: CalellaLoader, house: HouseFront, solid: Faces, thin: Faces, wall?: Faces): void {
  const [left, right] = house.front.map(toWorld);
  const n = outward(left, right);
  const length = distance(left, right);
  const at = (m: number, off = 0): Point => shift(lerp(left, right, m / length), n, off);
  // El genèric només es treu on els triangles hi queden sencers: la franja passa una mica dels extrems
  const strip = (outer: number): Point[] => [at(-0.35, outer), at(length + 0.35, outer), at(length + 0.35, -0.5), at(-0.35, -0.5)];
  loader.removeFalseBuilding(strip(house.clear ?? 0.6));
  // Els pisos de sobre d'un altre cos no aturen ningú; els altres, un gruix d'un metre i mig
  if (house.low < 9) loader.addSolidFootprint([left, right, at(length, -1.5), at(0, -1.5)]);
  const ground = house.ground ?? loader.getGroundHeight(...lerp(left, right, 0.5));
  const panel = (from: number, to: number, low: number, high: number, off: number, tint: number) =>
    solid.wall(at(from, off), at(to, off), ground + low, ground + high, tint);

  const base = house.low || -1.5;
  if (wall) wall.quad([corner(left, ground + base), corner(right, ground + base), corner(right, ground + house.top), corner(left, ground + house.top)], [[0, base], [length, base], [length, house.top], [0, house.top]], house.tint);
  else panel(0, length, base, house.top, 0, house.tint);
  solid.box(at(0, 0.04), at(length, 0.04), 0.24, ground + house.top - 0.05, ground + house.top + 0.07, 0xcbc5b8);
  for (const { at: low, height, tint } of house.bands ?? []) panel(0, length, low, low + height, 0.02, tint);

  for (const { from, width, low, height, shut = 0, blind = BLIND, frame = 0xf1eee7, glass = 0x46545f } of house.openings ?? []) {
    panel(from - 0.06, from + width + 0.06, low - 0.05, low + height + 0.06, 0.03, frame);
    for (const k of [0, 1]) {
      const start = from + 0.02 + (k * width) / 2;
      panel(start, start + width / 2 - 0.05, low, low + height, 0.04, glass);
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

/**
 * Cos de darrere d'una façana: costats, fons i teulada de dos vessants (`rise` > 0) o terrat pla. La planta va de la
 * façana, d'esquerra a dreta vista des de fora, cap endins.
 */
export function addHouseShell(loader: CalellaLoader, solid: Faces, [a, b, c, d]: Point[], ground: number, top: number, rise: number, tint: number, roof: number): void {
  const n = outward(a, b);
  const y = ground + top;
  for (const [p, q] of [[b, c], [c, d], [d, a]]) solid.wall(p, q, ground - 1.5, y, tint);
  loader.addSolidFootprint([a, b, c, d]);
  if (!rise) {
    solid.quad([corner(a, y), corner(b, y), corner(c, y), corner(d, y)], undefined, roof);
    return;
  }
  const [ma, mb] = [lerp(a, d, 0.5), lerp(b, c, 0.5)];
  const over = (p: Point, side: number) => shift(p, n, 0.45 * side);
  const drop = (0.9 * rise) / distance(a, d);
  solid.quad([corner(b, y), corner(c, y), corner(mb, y + rise), corner(mb, y + rise)], undefined, tint);
  solid.quad([corner(d, y), corner(a, y), corner(ma, y + rise), corner(ma, y + rise)], undefined, tint);
  solid.quad([corner(over(a, 1), y - drop + 0.1), corner(over(b, 1), y - drop + 0.1), corner(mb, y + rise + 0.1), corner(ma, y + rise + 0.1)], undefined, roof);
  solid.quad([corner(over(c, -1), y - drop + 0.1), corner(over(d, -1), y - drop + 0.1), corner(ma, y + rise + 0.1), corner(mb, y + rise + 0.1)], undefined, roof);
  solid.wall(over(a, 1), over(b, 1), y - drop - 0.08, y - drop + 0.1, roof);
  solid.quad([corner(a, y - 0.1), corner(b, y - 0.1), corner(over(b, 1), y - drop - 0.08), corner(over(a, 1), y - drop - 0.08)], undefined, 0xc9a184);
}
