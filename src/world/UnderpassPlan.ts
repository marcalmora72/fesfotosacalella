import type { WorldQuery } from '../CalellaLoader';
import data from '../data/underpasses.json';
import { canalAreas } from './RieraCanalPlan';
import { torrentAreas } from './TorrentPlan';
import { BASIN_AREA, RieraBasin } from './RieraBasin';

/**
 * Planta dels passos soterrats: peces, parets i consulta del món en dos nivells (el carrer i el
 * passadís de sota). És lògica pura: la geometria visible la fa Underpasses.ts.
 *
 * Cada pas és una llista de rectangles amb eix a→b. `from` i `to` diuen a quina fondària comença i
 * acaba (0 = carrer, 1 = terra del túnel). Els `tunnel` tenen sostre; la resta són pous oberts.
 */

export type Point = [x: number, z: number];

interface PieceData {
  kind: string;
  a: number[];
  b: number[];
  w: number;
  from: number;
  to: number;
  road?: boolean;
  /** Alçades (m) mesurades dels dos extrems; null = la que surt de `from` i `to`. */
  y?: (number | null)[];
  /** Passa per sota del pont del passeig: s'obre a la llera i el pont ja porta la barana. */
  deck?: boolean;
}

export interface Wall {
  /** `open`: paret de pou amb barana a dalt. `covered`: paret de túnel. `lintel`: boca del túnel. */
  type: 'open' | 'covered' | 'lintel';
  a: Point;
  b: Point;
  /** Cap enfora de la peça. */
  out: Point;
  piece: Piece;
  /** Cert si és un dels dos extrems curts de la peça. */
  isEnd: boolean;
}

export interface Piece {
  kind: 'stairs' | 'ramp' | 'flat' | 'tunnel';
  /** Calçada amb una vorera a cada costat. */
  road: boolean;
  covered: boolean;
  deck: boolean;
  a: Point;
  b: Point;
  dir: Point;
  length: number;
  half: number;
  from: number;
  to: number;
  /** Alçada (m) del terra als dos extrems. */
  ya: number;
  yb: number;
  site: Site;
}

export interface Site {
  id: string;
  name: string;
  floorY: number;
  ceilingY: number;
  clearM: number;
  rail: 'bars' | 'tubes';
  curbM: number;
  colors: { wall: number; rail: number };
  /** Calçada de formigó nua: sense sòcol, llums ni passamà. */
  plain: boolean;
  /** Alçada màxima (m) que diu el senyal de cada boca; null = sense senyal. */
  heightSign: string | null;
  /** Llera oberta on desemboca el pas. */
  basin: RieraBasin | null;
  pieces: Piece[];
  walls: Wall[];
  /** Tros de via per on abans es creuava a peu pla. */
  track: Point[] | null;
  /** Tros de calçada que uneix la rampa amb el carrer del nivell, si no hi arriba. */
  approaches: { line: Point[]; w: number }[];
  box: { minX: number; maxX: number; minZ: number; maxZ: number };
}

const TUNING = {
  /** Distància (m) mínima del jugador a una paret o barana. */
  bodyM: 0.3,
  /** Més avall d'això (m) sota el carrer, el jugador és al nivell del túnel. */
  underM: 1.2,
  /** Graó màxim (m) que es pot pujar o baixar d'un cop. */
  maxStepM: 0.75,
  /** Marge (m) al voltant d'un pas on la càmera fa servir la consulta de dos nivells. */
  cameraReachM: 9,
  cameraSkinM: 0.18,
};

/** Vorera de les rampes de vehicles: amplada i alçada (m). */
export const ROAD_WALK = { widthM: 1.1, heightM: 0.14 };

export function corners(p: Pick<Piece, 'a' | 'b' | 'dir' | 'half'>, grow = 0): Point[] {
  const [dx, dz] = p.dir;
  const h = p.half + grow;
  return [
    [p.a[0] - dz * h - dx * grow, p.a[1] + dx * h - dz * grow],
    [p.b[0] - dz * h + dx * grow, p.b[1] + dx * h + dz * grow],
    [p.b[0] + dz * h + dx * grow, p.b[1] - dx * h + dz * grow],
    [p.a[0] + dz * h - dx * grow, p.a[1] - dx * h - dz * grow],
  ];
}

/** Plantes dels pous oberts: on s'ha d'obrir el terra. */
export function openAreas(): Point[][] {
  return [BASIN_AREA, ...canalAreas(), ...torrentAreas(), ...data.sites.flatMap((s) => (s.pieces as PieceData[]).filter((p) => p.kind !== 'tunnel').map((p) => corners(shape(p))))];
}

/** Cert si (x, z) és dins d'un pou o a menys de `margin` metres. */
export function isNearWell(x: number, z: number, margin: number): boolean {
  wells ??= data.sites.flatMap((s) => (s.pieces as PieceData[]).filter((p) => p.kind !== 'tunnel' || p.deck).map(shape));
  if (RieraBasin.covers(x, z, margin)) return true;
  return wells.some((p) => {
    const [dx, dz] = [x - p.a[0], z - p.a[1]];
    const s = dx * p.dir[0] + dz * p.dir[1];
    return s > -margin && s < p.length + margin && Math.abs(-dx * p.dir[1] + dz * p.dir[0]) < p.half + margin;
  });
}
let wells: ReturnType<typeof shape>[] | null = null;

/** Trossos de via que ja no es creuen a peu pla. */
export function closedTracks(): Point[][] {
  return data.sites.flatMap((s) => ('track' in s && s.track ? [s.track as Point[]] : []));
}

function shape(p: PieceData): Pick<Piece, 'a' | 'b' | 'dir' | 'half' | 'length'> {
  const [a, b] = [p.a as Point, p.b as Point];
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
  return { a, b, length, dir: [(b[0] - a[0]) / length, (b[1] - a[1]) / length], half: p.w / 2 };
}

/** Coordenades (al llarg, de costat) respecte de l'eix de la peça. */
export function along(p: Piece, x: number, z: number): [s: number, n: number] {
  const [dx, dz] = [x - p.a[0], z - p.a[1]];
  return [dx * p.dir[0] + dz * p.dir[1], -dx * p.dir[1] + dz * p.dir[0]];
}

function contains(p: Piece, x: number, z: number, slack = 0.02): boolean {
  const [s, n] = along(p, x, z);
  return s >= -slack && s <= p.length + slack && Math.abs(n) <= p.half + slack;
}

export function floorAt(p: Piece, x: number, z: number): number {
  const [s, n] = along(p, x, z);
  const t = Math.min(1, Math.max(0, s / p.length));
  const onWalk = p.road && Math.abs(n) > p.half - ROAD_WALK.widthM;
  // La vorera neix a zero a l'entrada de la rampa
  const walk = onWalk ? ROAD_WALK.heightM * Math.min(1, 4 * (p.from + (p.to - p.from) * t)) : 0;
  return p.ya + (p.yb - p.ya) * t + walk;
}

type Ground = (x: number, z: number) => number;

export function buildSites(ground: Ground): Site[] {
  return data.sites.map((s) => {
    const raw = s.pieces as PieceData[];
    const tunnels = raw.filter((p) => p.kind === 'tunnel' && !p.deck);
    const lowest = Math.min(...tunnels.flatMap((p) => [ground(p.a[0], p.a[1]), ground(p.b[0], p.b[1])]));
    // Si se'n coneix la cota mesurada (LiDAR), mana per damunt del càlcul
    const floorY = 'floorY' in s && typeof s.floorY === 'number' ? s.floorY : lowest - s.slabM - s.clearM;
    const site: Site = {
      id: s.id,
      name: s.name,
      floorY,
      ceilingY: floorY + s.clearM,
      clearM: s.clearM,
      rail: s.rail as Site['rail'],
      curbM: s.curbM,
      colors: { wall: Number(s.colors.wall), rail: Number(s.colors.rail) },
      plain: 'plain' in s,
      heightSign: 'heightSign' in s && typeof s.heightSign === 'string' ? s.heightSign : null,
      basin: null,
      pieces: [],
      walls: [],
      track: ('track' in s ? (s.track as Point[]) : null) ?? null,
      approaches: 'approaches' in s ? (s.approaches as { line: Point[]; w: number }[]) : [],
      box: { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity },
    };
    const height = ([x, z]: number[], depth: number) => {
      const top = ground(x, z);
      return top + (floorY - top) * depth;
    };
    site.pieces = raw.map((p) => ({
      ...shape(p),
      kind: p.kind as Piece['kind'],
      covered: p.kind === 'tunnel',
      deck: p.deck ?? false,
      road: p.road ?? false,
      from: p.from,
      to: p.to,
      ya: p.y?.[0] ?? height(p.a, p.from),
      yb: p.y?.[1] ?? height(p.b, p.to),
      site,
    }));
    for (const p of site.pieces) {
      site.walls.push(...wallsOf(p, site.pieces));
      for (const [x, z] of corners(p)) {
        site.box.minX = Math.min(site.box.minX, x);
        site.box.maxX = Math.max(site.box.maxX, x);
        site.box.minZ = Math.min(site.box.minZ, z);
        site.box.maxZ = Math.max(site.box.maxZ, z);
      }
    }
    if (raw.some((p) => p.deck)) {
      site.basin = new RieraBasin(ground, floorY);
      for (const [x, z] of BASIN_AREA) {
        site.box.minX = Math.min(site.box.minX, x);
        site.box.maxX = Math.max(site.box.maxX, x);
        site.box.minZ = Math.min(site.box.minZ, z);
        site.box.maxZ = Math.max(site.box.maxZ, z);
      }
    }
    return site;
  });
}

/** Parets d'una peça: les vores que no donen a cap altra peça ni al carrer. */
function wallsOf(p: Piece, all: Piece[]): Wall[] {
  const c = corners(p);
  const [dx, dz] = p.dir;
  const edges: { a: Point; b: Point; out: Point; depth: number; isEnd: boolean }[] = [
    { a: c[0], b: c[1], out: [-dz, dx], depth: 1, isEnd: false },
    { a: c[1], b: c[2], out: [dx, dz], depth: p.to, isEnd: true },
    { a: c[2], b: c[3], out: [dz, -dx], depth: 1, isEnd: false },
    { a: c[3], b: c[0], out: [-dx, -dz], depth: p.from, isEnd: true },
  ];
  const walls: Wall[] = [];
  for (const e of edges) {
    if (e.isEnd && e.depth === 0) continue; // l'entrada, a nivell de carrer
    if (p.deck && e === edges[1]) {
      walls.push({ type: 'lintel', a: e.a, b: e.b, out: e.out, piece: p, isEnd: true });
      continue; // la boca de la llera
    }
    const lerp = (t: number): Point => [e.a[0] + (e.b[0] - e.a[0]) * t, e.a[1] + (e.b[1] - e.a[1]) * t];
    let free: [number, number][] = [[0, 1]];
    for (const q of all) {
      if (q === p) continue;
      const shift = 0.05;
      const gap = clip(q, [e.a[0] + e.out[0] * shift, e.a[1] + e.out[1] * shift], [e.b[0] + e.out[0] * shift, e.b[1] + e.out[1] * shift]);
      if (!gap) continue;
      free = free.flatMap(([u, v]): [number, number][] => [[u, Math.min(v, gap[0])], [Math.max(u, gap[1]), v]]);
      if (p.covered && !q.covered) walls.push({ type: 'lintel', a: lerp(gap[0]), b: lerp(gap[1]), out: e.out, piece: p, isEnd: e.isEnd });
    }
    const length = Math.hypot(e.b[0] - e.a[0], e.b[1] - e.a[1]);
    for (const [u, v] of free) {
      if ((v - u) * length < 0.08) continue;
      walls.push({ type: p.covered ? 'covered' : 'open', a: lerp(u), b: lerp(v), out: e.out, piece: p, isEnd: e.isEnd });
    }
  }
  return walls;
}

/** Tros (0..1) del segment que és dins de la peça, o null. */
function clip(p: Piece, a: Point, b: Point): [number, number] | null {
  const [sa, na] = along(p, a[0], a[1]);
  const [sb, nb] = along(p, b[0], b[1]);
  let [t0, t1] = [0, 1];
  for (const [from, to, min, max] of [[sa, sb, 0, p.length], [na, nb, -p.half, p.half]]) {
    const d = to - from;
    if (Math.abs(d) < 1e-9) {
      if (from < min || from > max) return null;
      continue;
    }
    const u = (min - from) / d;
    const v = (max - from) / d;
    t0 = Math.max(t0, Math.min(u, v));
    t1 = Math.min(t1, Math.max(u, v));
  }
  return t1 - t0 > 0.002 ? [t0, t1] : null;
}

function distanceToWall(w: Pick<Wall, 'a' | 'b'>, x: number, z: number): number {
  const [dx, dz] = [w.b[0] - w.a[0], w.b[1] - w.a[1]];
  const t = Math.min(1, Math.max(0, ((x - w.a[0]) * dx + (z - w.a[1]) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(w.a[0] + dx * t - x, w.a[1] + dz * t - z);
}

/**
 * El món tal com el trepitja el jugador: el del nivell i, on hi ha un pas soterrat, també el pis de
 * sota. `y` és l'alçada del terra on és ara (no pas la dels ulls): és el que decideix a quin pis és.
 */
export class UnderpassWorld implements WorldQuery {
  constructor(
    private readonly surface: WorldQuery & { isOnRailway(x: number, z: number): boolean },
    private readonly sites: readonly Site[]
  ) {}

  private siteAt(x: number, z: number, margin: number): Site | null {
    for (const s of this.sites) {
      const b = s.box;
      if (x > b.minX - margin && x < b.maxX + margin && z > b.minZ - margin && z < b.maxZ + margin) return s;
    }
    return null;
  }

  private isUnder(x: number, z: number, y: number | undefined): boolean {
    return y !== undefined && y < this.surface.getGroundHeight(x, z) - TUNING.underM;
  }

  /** Peça que es trepitja; on se'n toquen dues, la que queda més a prop de l'alçada actual. */
  private pieceAt(site: Site, x: number, z: number, y: number | undefined): Piece | null {
    let best: Piece | null = null;
    let bestGap = Infinity;
    for (const p of site.pieces) {
      if (!contains(p, x, z)) continue;
      const gap = y === undefined ? (p.covered ? 1 : 0) : Math.abs(floorAt(p, x, z) - y);
      if (gap < bestGap) [best, bestGap] = [p, gap];
    }
    return best;
  }

  getGroundHeight(x: number, z: number, y?: number): number {
    const site = this.siteAt(x, z, 0.1);
    if (!site) return this.surface.getGroundHeight(x, z, y);
    const p = this.pieceAt(site, x, z, y);
    if (!p && site.basin?.contains(x, z)) return site.basin.heightAt(x, z);
    if (!p || (p.covered && !this.isUnder(x, z, y))) return this.surface.getGroundHeight(x, z);
    return floorAt(p, x, z);
  }

  isBlocked(x: number, z: number, y?: number): boolean {
    const site = this.siteAt(x, z, 1);
    if (!site) return this.surface.isBlocked(x, z, y);
    const under = this.isUnder(x, z, y);
    const p = this.pieceAt(site, x, z, y);
    for (const w of site.walls) {
      // Des de sota, la llinda queda per damunt del cap; des del carrer, la paret del túnel no es veu
      if (w.type === (under ? 'lintel' : 'covered')) continue;
      if (distanceToWall(w, x, z) < TUNING.bodyM) return true;
    }
    for (const w of site.basin?.walls ?? []) {
      if (w.type === (under ? 'lintel' : 'covered')) continue;
      if (distanceToWall(w, x, z) < TUNING.bodyM) return true;
    }
    if (!p && site.basin?.contains(x, z)) return y !== undefined && Math.abs(site.basin.heightAt(x, z) - y) > TUNING.maxStepM;
    if (!p) return under || this.surface.isBlocked(x, z);
    if (p.covered && !under) return this.surface.isBlocked(x, z);
    return y !== undefined && Math.abs(floorAt(p, x, z) - y) > TUNING.maxStepM;
  }

  getCeiling(x: number, z: number, y: number): number | null {
    const site = this.siteAt(x, z, 0);
    const p = site && this.pieceAt(site, x, z, y);
    return p?.covered && this.isUnder(x, z, y) ? p.site.ceilingY : null;
  }

  /** Cert si la càmera no hi pot ser (terra, paret o sostre); null lluny dels passos soterrats. */
  isCameraBlocked(x: number, y: number, z: number): boolean | null {
    const site = this.siteAt(x, z, TUNING.cameraReachM);
    if (!site) return null;
    const skin = TUNING.cameraSkinM;
    if (site.basin?.contains(x, z)) return y < site.basin.heightAt(x, z) + skin;
    const top = this.surface.getGroundHeight(x, z);
    if (y > top + skin) return !this.surface.isOnRailway(x, z) && !this.pieceAt(site, x, z, y) && this.surface.isBlocked(x, z);
    const p = site.pieces.find((q) => contains(q, x, z, -skin) && (!q.covered || y < q.site.ceilingY - skin));
    // Entre dues peces que es toquen no hi ha paret, encara que el punt sigui arran de totes dues
    const seam = p ?? site.pieces.find((q) => contains(q, x, z) && (!q.covered || y < q.site.ceilingY - skin));
    if (!seam) return true;
    if (!p && site.walls.some((w) => w.type !== 'lintel' && distanceToWall(w, x, z) < skin)) return true;
    return y < floorAt(seam, x, z) + skin;
  }
}
