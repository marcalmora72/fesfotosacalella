import data from '../data/torrents.json';
import { quads } from './RieraCanalPlan';

type Point = [number, number];

export interface Reach {
  widthM: number;
  depthM: number;
  /** Part de les vores amb canyar (0 a 1). */
  canyes: number;
  /** `mur`: el torrent hi entra o en surt per sota d'un carrer; `obert`: s'hi va esvaint. */
  comenca: 'mur' | 'obert';
  acaba: 'mur' | 'obert';
  eix: Point[];
}

export interface Torrent {
  id: string;
  nom: string;
  trams: Reach[];
  arbres: [x: number, z: number, kind: 'pi' | 'alzina'][];
}

export const torrents = data.torrents as unknown as Torrent[];

/** Fons pla del llit, en tant per u de l'amplada. */
export const BED_SHARE = 0.3;
const FADE_M = 25;
const SAMPLE_M = 2;
/** Fins on (m) es pot enfonsar de més perquè la llera no pugi riu avall. */
const EXTRA_DEPTH_M = 0.9;

/** On s'ha d'obrir el terra del nivell. */
export function torrentAreas(): Point[][] {
  return torrents.flatMap((t) => t.trams.flatMap((r) => quads(r.eix, r.widthM / 2)));
}

/** Llit excavat d'un tram: quant s'enfonsa el relleu a cada punt. */
export class ReachCut {
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
  readonly length: number;
  private readonly starts: number[] = [];
  private readonly depths: number[] = [];

  constructor(
    readonly reach: Reach,
    ground: (x: number, z: number) => number
  ) {
    const { eix, widthM, depthM } = reach;
    const [xs, zs] = [eix.map((p) => p[0]), eix.map((p) => p[1])];
    [this.minX, this.maxX] = [Math.min(...xs) - widthM, Math.max(...xs) + widthM];
    [this.minZ, this.maxZ] = [Math.min(...zs) - widthM, Math.max(...zs) + widthM];
    let total = 0;
    eix.forEach((p, i) => {
      if (i > 0) total += Math.hypot(p[0] - eix[i - 1][0], p[1] - eix[i - 1][1]);
      this.starts.push(total);
    });
    this.length = total;
    let floor = Infinity;
    for (let s = 0; s <= total + SAMPLE_M; s += SAMPLE_M) {
      const y = ground(...this.at(Math.min(s, total)));
      floor = Math.min(floor, y - depthM);
      this.depths.push(Math.min(y - floor, depthM + EXTRA_DEPTH_M));
    }
  }

  at(s: number): Point {
    const { eix } = this.reach;
    let i = 0;
    while (i < eix.length - 2 && s > this.starts[i + 1]) i++;
    const t = (s - this.starts[i]) / (this.starts[i + 1] - this.starts[i]);
    return [eix[i][0] + (eix[i + 1][0] - eix[i][0]) * t, eix[i][1] + (eix[i + 1][1] - eix[i][1]) * t];
  }

  /** Fondària (m) al mig del llit, a `s` metres de l'inici. */
  depthAlong(s: number): number {
    const f = Math.min(Math.max(s / SAMPLE_M, 0), this.depths.length - 1.001);
    const i = Math.floor(f);
    const depth = this.depths[i] + (this.depths[i + 1] - this.depths[i]) * (f - i);
    const start = this.reach.comenca === 'obert' ? Math.min(1, s / FADE_M) : 1;
    const end = this.reach.acaba === 'obert' ? Math.min(1, (this.length - s) / FADE_M) : 1;
    return depth * Math.max(0, Math.min(start, end));
  }

  depthAt(x: number, z: number): number {
    const { eix, widthM } = this.reach;
    let best = widthM / 2;
    let s = -1;
    for (let i = 0; i + 1 < eix.length; i++) {
      const [a, b] = [eix[i], eix[i + 1]];
      const [dx, dz] = [b[0] - a[0], b[1] - a[1]];
      const len = this.starts[i + 1] - this.starts[i];
      const along = ((x - a[0]) * dx + (z - a[1]) * dz) / len;
      // Als caps el llit s'acaba en sec, contra el mur
      if ((i === 0 && along < 0) || (i === eix.length - 2 && along > len)) continue;
      const t = Math.min(Math.max(along, 0), len);
      const d = Math.hypot(x - a[0] - (dx * t) / len, z - a[1] - (dz * t) / len);
      if (d < best) [best, s] = [d, this.starts[i] + t];
    }
    if (s < 0) return 0;
    const bed = (widthM / 2) * BED_SHARE;
    return this.depthAlong(s) * Math.min(1, (widthM / 2 - best) / (widthM / 2 - bed));
  }
}
