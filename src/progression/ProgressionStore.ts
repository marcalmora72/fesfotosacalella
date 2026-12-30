/** Porta el recompte del Rang i dels desafiaments, el desa al navegador i diu què s'acaba de guanyar. */
import { popularityLevel } from './Popularity';
import {
  CHALLENGES,
  CHALLENGE_POINTS,
  PHOTOGRAPHER_RANKS,
  countPhoto,
  emptyStats,
  meritsOf,
  rankFor,
  ranksReached,
  type Challenge,
  type ChallengeId,
  type DeliveredPhoto,
  type PhotoVerdict,
  type ProgressionStats,
} from './ProgressionLogic';

const STORAGE_KEY = 'ffc_progressio_v1';
/** Un salt més llarg que això (m) entre dos fotogrames és un viatge ràpid, no un recorregut. */
const MAX_STEP_M = 6;

export type TravelDistances = Record<'a_peu' | 'patinet' | 'bici', number>;

export interface ProgressionMotion {
  x: number;
  z: number;
  mode: 'a_peu' | 'corrent' | 'patinet' | 'bici';
  collisions: number;
}

export interface ProgressionReward {
  /** Rangs de desafiament acabats de superar. */
  completed: { challenge: Challenge; rank: number; points: number }[];
  points: number;
  /** Rang de Fotògraf nou, si ha pujat. */
  newRank: number | null;
  /** Nivell de popularitat nou, si ha pujat. */
  newPopularity: number | null;
}

export class ProgressionStore {
  readonly stats: ProgressionStats = emptyStats();
  private ranks: Partial<Record<ChallengeId, number>> = {};
  /** Cert si aquesta partida encara no havia comptat mai. */
  readonly isNew: boolean = true;
  /** Cert si el desat és d'abans de comptar les fotos a persones. */
  readonly lacksPeople: boolean = true;
  /** Últim nivell de popularitat anunciat. */
  private popularity = 0;
  private last: { x: number; z: number; collisions: number } | null = null;
  private dirty = false;

  constructor(
    private readonly getMissionsDone: () => number,
    /** Rang desat al perfil: no baixa mai. */
    private readonly rank: { get: () => number; set: (r: number) => void }
  ) {
    try {
      const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as { stats?: unknown; ranks?: unknown; popularity?: unknown } | null;
      if (!raw || typeof raw !== 'object') return;
      this.isNew = false;
      this.readStats(raw.stats);
      this.lacksPeople = typeof (raw.stats as Record<string, unknown> | undefined)?.people !== 'number';
      if (typeof raw.popularity === 'number') this.popularity = raw.popularity;
      for (const c of CHALLENGES) {
        const n = (raw.ranks as Record<string, unknown> | undefined)?.[c.id];
        if (typeof n === 'number' && n >= 0) this.ranks[c.id] = Math.min(c.ranks.length, Math.floor(n));
      }
    } catch (err) {
      console.warn('[ProgressionStore] No s’ha pogut llegir la progressió.', err);
    }
  }

  private readStats(raw: unknown): void {
    if (!raw || typeof raw !== 'object') return;
    const r = raw as Record<string, unknown>;
    for (const key of ['unseen', 'dusk', 'night', 'rain', 'bw', 'thirds', 'tele', 'top', 'people', 'walkM', 'bikeM', 'scooterM', 'scooterBestM', 'scooterTotalM'] as const) {
      const v = r[key];
      if (typeof v === 'number' && Number.isFinite(v) && v >= 0) this.stats[key] = v;
    }
    // Els desats d'abans no en guardaven el total: com a mínim, el millor tram
    this.stats.scooterTotalM = Math.max(this.stats.scooterTotalM, this.stats.scooterBestM);
    for (const key of ['landmarks', 'stops'] as const) {
      const ids = r[key];
      if (Array.isArray(ids)) this.stats[key] = ids.filter((id): id is string => typeof id === 'string');
    }
    if (r.places && typeof r.places === 'object') {
      for (const [id, lights] of Object.entries(r.places)) {
        if (Array.isArray(lights)) this.stats.places[id] = lights.filter((t) => t === 'dia' || t === 'capvespre' || t === 'nit');
      }
    }
  }

  /** Metres fets desplaçant-se, sense comptar el Carrilet. */
  getDistances(): TravelDistances {
    const { walkM, scooterTotalM, bikeM } = this.stats;
    return { a_peu: walkM, patinet: scooterTotalM, bici: bikeM };
  }

  getDone(id: ChallengeId): number {
    return this.ranks[id] ?? 0;
  }

  getValue(c: Challenge, rank: number): number {
    return c.ranks[rank].value(this.stats);
  }

  getMerits(): number {
    return meritsOf(this.stats, this.getMissionsDone(), CHALLENGES.reduce((n, c) => n + this.getDone(c.id), 0));
  }

  getRank(): number {
    return this.rank.get();
  }

  /** Compta fotos lliurades i diu quins desafiaments en curs han avançat. */
  addPhotos(photos: readonly { photo: DeliveredPhoto; verdict: PhotoVerdict }[]): Challenge[] {
    const before = CHALLENGES.map((c) => this.currentValue(c));
    for (const { photo, verdict } of photos) countPhoto(this.stats, photo, verdict);
    this.dirty = true;
    return CHALLENGES.filter((c, i) => this.currentValue(c) > before[i]);
  }

  /** Fotos a persones d'abans que es comptessin. */
  addOldPeople(n: number): void {
    this.stats.people += n;
    this.dirty = true;
  }

  private currentValue(c: Challenge): number {
    const done = this.getDone(c.id);
    return done < c.ranks.length ? this.getValue(c, done) : 0;
  }

  /** Apunta un lloc o una parada on s'acaba d'arribar. */
  addVisit(kind: 'landmarks' | 'stops', id: string): void {
    if (this.stats[kind].includes(id)) return;
    this.stats[kind].push(id);
    this.dirty = true;
  }

  /** Suma el recorregut fet des de l'última crida. Cal cridar-ho a cada fotograma. */
  addMotion(m: ProgressionMotion): void {
    const last = this.last;
    this.last = { x: m.x, z: m.z, collisions: m.collisions };
    if (!last) return;
    if (m.collisions !== last.collisions) this.stats.scooterM = 0;
    const step = Math.hypot(m.x - last.x, m.z - last.z);
    if (step < 1e-4 || step > MAX_STEP_M) return;
    this.dirty = true;
    if (m.mode === 'bici') this.stats.bikeM += step;
    else if (m.mode === 'patinet') {
      this.stats.scooterM += step;
      this.stats.scooterTotalM += step;
      this.stats.scooterBestM = Math.max(this.stats.scooterBestM, this.stats.scooterM);
    } else this.stats.walkM += step;
  }

  /** Dona per superats els rangs complerts. Els punts, els ha de pagar qui ho crida, un sol cop. */
  settle(): ProgressionReward {
    const completed: ProgressionReward['completed'] = [];
    for (const c of CHALLENGES) {
      const done = this.getDone(c.id);
      const reached = ranksReached(c, done, this.stats);
      for (let r = done; r < reached; r++) completed.push({ challenge: c, rank: r, points: CHALLENGE_POINTS[r] });
      if (reached > done) this.ranks[c.id] = reached;
    }
    const rank = rankFor(this.getMerits());
    const newRank = rank > this.rank.get() ? rank : null;
    if (newRank !== null) this.rank.set(Math.min(newRank, PHOTOGRAPHER_RANKS.length - 1));
    const popularity = popularityLevel(this.stats.people);
    const newPopularity = popularity > this.popularity ? popularity : null;
    if (newPopularity !== null) this.popularity = newPopularity;
    if (completed.length || newPopularity !== null) this.dirty = true;
    if (completed.length || newRank !== null || newPopularity !== null) this.save();
    return { completed, points: completed.reduce((sum, c) => sum + c.points, 0), newRank, newPopularity };
  }

  save(): void {
    if (!this.dirty) return;
    this.dirty = false;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ stats: this.stats, ranks: this.ranks, popularity: this.popularity }));
    } catch (err) {
      console.warn('[ProgressionStore] No s’ha pogut desar la progressió.', err);
    }
  }
}
