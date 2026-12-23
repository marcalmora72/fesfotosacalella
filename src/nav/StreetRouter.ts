/**
 * Camí pels carrers entre dos punts: lògica pura sobre les línies d'OpenStreetMap del plànol.
 * Orienta, no obliga: qui va a peu pot travessar places i passatges que aquí no tenen nom.
 */
export interface NavPoint {
  x: number;
  z: number;
}

interface Snap extends NavPoint {
  /** Tram on cau el punt (nodes dels dos extrems). */
  a: number;
  b: number;
  distM: number;
}

/** Dos vèrtexs més junts que això (m) són la mateixa cruïlla. */
const MERGE_M = 0.6;

/** Un extrem més lluny d'un carrer que això (m) és camp a través: el Parc Dalmau, la sorra, el Capaspre… */
const OFF_STREET_M = 20;
/** Camp a través, la volta pels carrers ha de valer la pena: com a molt, tantes vegades la línia recta. */
const MAX_DETOUR = 2.5;

/** Punt més proper a (x, z) del segment a-b. */
export function closestOnSegment(x: number, z: number, a: NavPoint, b: NavPoint): NavPoint & { distM: number } {
  const vx = b.x - a.x;
  const vz = b.z - a.z;
  const t = Math.max(0, Math.min(1, ((x - a.x) * vx + (z - a.z) * vz) / (vx * vx + vz * vz || 1)));
  const px = a.x + vx * t;
  const pz = a.z + vz * t;
  return { x: px, z: pz, distM: Math.hypot(px - x, pz - z) };
}

export class StreetRouter {
  private nodes: NavPoint[] = [];
  private links: { to: number; cost: number }[][] = [];
  private edges: [number, number][] = [];

  /** `lines`: polilínies [x0, z0, x1, z1…]. Només es queda la xarxa connectada més gran. */
  constructor(lines: readonly ArrayLike<number>[]) {
    const ids = new Map<string, number>();
    const nodeAt = (x: number, z: number): number => {
      const key = `${Math.round(x / MERGE_M)},${Math.round(z / MERGE_M)}`;
      let id = ids.get(key);
      if (id === undefined) {
        id = this.nodes.push({ x, z }) - 1;
        ids.set(key, id);
        this.links.push([]);
      }
      return id;
    };
    for (const line of lines) {
      for (let i = 0; i + 3 < line.length; i += 2) {
        const a = nodeAt(line[i], line[i + 1]);
        const b = nodeAt(line[i + 2], line[i + 3]);
        if (a === b) continue;
        const cost = Math.hypot(this.nodes[a].x - this.nodes[b].x, this.nodes[a].z - this.nodes[b].z);
        this.links[a].push({ to: b, cost });
        this.links[b].push({ to: a, cost });
        this.edges.push([a, b]);
      }
    }
    const main = this.largestNetwork();
    this.edges = this.edges.filter(([a]) => main.has(a));
  }

  private largestNetwork(): Set<number> {
    let best = new Set<number>();
    const seen = new Set<number>();
    for (let start = 0; start < this.nodes.length; start++) {
      if (seen.has(start)) continue;
      const group = new Set([start]);
      for (const n of group) for (const l of this.links[n]) group.add(l.to);
      for (const n of group) seen.add(n);
      if (group.size > best.size) best = group;
    }
    return best;
  }

  /** Punt de la xarxa més proper, o null si no hi ha carrers. */
  snap(x: number, z: number): Snap | null {
    let best: Snap | null = null;
    for (const [a, b] of this.edges) {
      const p = closestOnSegment(x, z, this.nodes[a], this.nodes[b]);
      if (!best || p.distM < best.distM) best = { ...p, a, b };
    }
    return best;
  }

  /** Punts del camí més curt, amb l'origen i el destí inclosos, o null si no n'hi ha. */
  route(from: NavPoint, to: NavPoint): NavPoint[] | null {
    const s = this.snap(from.x, from.z);
    const t = this.snap(to.x, to.z);
    if (!s || !t) return null;
    const pt = ({ x, z }: NavPoint): NavPoint => ({ x, z });
    if ((s.a === t.a && s.b === t.b) || (s.a === t.b && s.b === t.a)) return [pt(from), pt(s), pt(t), pt(to)];

    const span = (p: NavPoint, n: number) => Math.hypot(this.nodes[n].x - p.x, this.nodes[n].z - p.z);
    const cost = new Map<number, number>([[s.a, span(s, s.a)], [s.b, span(s, s.b)]]);
    const prev = new Map<number, number>();
    const open = new Set<number>([s.a, s.b]);
    const closed = new Set<number>();
    while (open.size) {
      let cur = -1;
      let low = Infinity;
      for (const n of open) {
        const f = cost.get(n)! + span(t, n);
        if (f < low) {
          low = f;
          cur = n;
        }
      }
      // El camí s'acaba en un dels dos extrems del tram del destí: amb els dos tancats, ja se sap quin
      open.delete(cur);
      closed.add(cur);
      if (closed.has(t.a) && closed.has(t.b)) break;
      for (const { to: next, cost: step } of this.links[cur]) {
        if (closed.has(next)) continue;
        const c = cost.get(cur)! + step;
        if (c >= (cost.get(next) ?? Infinity)) continue;
        cost.set(next, c);
        prev.set(next, cur);
        open.add(next);
      }
    }
    const total = (n: number) => (cost.get(n) ?? Infinity) + span(t, n);
    const end = total(t.a) <= total(t.b) ? t.a : t.b;
    if (!Number.isFinite(total(end))) return null;
    const path: NavPoint[] = [];
    for (let n: number | undefined = end; n !== undefined; n = prev.get(n)) path.unshift(pt(this.nodes[n]));
    const straight = Math.hypot(to.x - from.x, to.z - from.z);
    const walk = s.distM + total(end) + t.distM;
    if (Math.max(s.distM, t.distM) > OFF_STREET_M && walk > straight * MAX_DETOUR) return [pt(from), pt(to)];
    return [pt(from), pt(s), ...path, pt(t), pt(to)];
  }
}
