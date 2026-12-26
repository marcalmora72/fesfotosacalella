/**
 * Llera de la riera de Capaspre a la platja, davant del pont del passeig: les dues rampes de formigó
 * que hi baixen, l'esplanada de la boca i el canal de sorra fins al mar. És lògica pura; la geometria
 * la fa CapaspreMouth.ts.
 *
 * Planta mesurada a l'ortofoto de l'ICGC (CC BY 4.0) i traçat de la llera d'OpenStreetMap (ODbL). El
 * relleu del joc hi baixa cap al mar en lloc de fer una esplanada: les alçades s'hi adapten.
 */

type Point = [x: number, z: number];

/** Centre de la vora de mar del pont, damunt de la boca, i direccions al llarg del pont i cap a mar. */
const MOUTH: Point = [-256.85, 294];
const ALONG: Point = [0.961, -0.2766];
const SEAWARD: Point = [0.2766, 0.961];

export const BASIN = {
  /** Extensió (m) de la zona excavada al llarg del pont i cap a mar. */
  minT: -38,
  maxT: 40.5,
  depth: 46,
  /** Amplada (m) de la calçada de formigó que va arran del pont. */
  roadM: 7,
  /** On les rampes arriben al nivell del passeig i on toquen la boca (m al llarg del pont). */
  west: { top: -33, foot: -8 },
  east: { top: 36, foot: 8 },
  mouthHalfM: 5.35,
  channel: { halfM: 4.5, endY: 0.5 },
  /** Pendent dels talussos de sorra. */
  bankSlope: 0.5,
};

const at = (t: number, n: number): Point => [MOUTH[0] + ALONG[0] * t + SEAWARD[0] * n, MOUTH[1] + ALONG[1] * t + SEAWARD[1] * n];

export const BASIN_AREA: Point[] = [at(BASIN.minT, 0), at(BASIN.maxT, 0), at(BASIN.maxT, BASIN.depth), at(BASIN.minT, BASIN.depth)];

/** Tram de paret de la vora del pont. `open` atura des de tot arreu; `lintel`, només des de dalt; `covered`, només des de sota. */
export interface BasinWall {
  type: 'open' | 'lintel' | 'covered';
  a: Point;
  b: Point;
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * Math.min(1, Math.max(0, t));

export class RieraBasin {
  readonly walls: BasinWall[] = [];

  constructor(
    private readonly ground: (x: number, z: number) => number,
    private readonly floorY: number
  ) {
    const half = BASIN.mouthHalfM;
    this.walls.push({ type: 'open', a: at(BASIN.west.top + 4, 0), b: at(-half, 0) }, { type: 'open', a: at(half, 0), b: at(BASIN.east.top - 4, 0) });
  }

  static toLocal(x: number, z: number): [t: number, n: number] {
    const [dx, dz] = [x - MOUTH[0], z - MOUTH[1]];
    return [dx * ALONG[0] + dz * ALONG[1], dx * SEAWARD[0] + dz * SEAWARD[1]];
  }

  static toWorld(t: number, n: number): Point {
    return at(t, n);
  }

  static covers(x: number, z: number, margin = 0): boolean {
    const [t, n] = RieraBasin.toLocal(x, z);
    return t > BASIN.minT - margin && t < BASIN.maxT + margin && n > -margin && n < BASIN.depth + margin;
  }

  contains(x: number, z: number): boolean {
    return RieraBasin.covers(x, z);
  }

  /** Alçada de la calçada de formigó a `t` metres de la boca. */
  private roadY(t: number): number {
    const side = t < 0 ? BASIN.west : BASIN.east;
    const [tx, tz] = at(side.top, BASIN.roadM / 2);
    return lerp(this.floorY, this.ground(tx, tz), (t - side.foot) / (side.top - side.foot));
  }

  /** Cert si és calçada de formigó, i no sorra. */
  isRoad(t: number, n: number): boolean {
    return n < BASIN.roadM && t > BASIN.west.top && t < BASIN.east.top;
  }

  heightAt(x: number, z: number): number {
    const [t, n] = RieraBasin.toLocal(x, z);
    const B = BASIN;
    // Cada llit puja amb talús de sorra fins a trobar la platja
    const road = this.roadY(t) + Math.max(0, n - B.roadM) * B.bankSlope;
    const bed = lerp(this.floorY, B.channel.endY, (n - B.roadM) / (B.depth - B.roadM));
    const channel = n < B.roadM && Math.abs(t) > B.channel.halfM ? Infinity : bed + Math.max(0, Math.abs(t) - B.channel.halfM) * B.bankSlope;
    return Math.min(this.ground(x, z), road, channel);
  }
}
