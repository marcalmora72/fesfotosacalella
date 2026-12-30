/**
 * El que cap altre magatzem no compta: temps i dies de joc, fotos fetes (encara que no es lliurin),
 * punts guanyats i gastats, i viatges en Carrilet. La resta de l'informe surt dels magatzems que ja hi són.
 */
const STORAGE_KEY = 'ffc_estadistiques_v1';
const SAVE_EVERY_MS = 5000;
/** Un salt més llarg entre dos fotogrames és una pausa (pestanya amagada, ordinador adormit). */
const MAX_TICK_MS = 1000;

const COUNTERS = ['playSec', 'days', 'shots', 'selfies', 'earned', 'spent', 'carriletTrips', 'carriletM'] as const;
export type PlayCounts = Record<(typeof COUNTERS)[number], number>;

const localDay = (d: Date): string => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;

export class PlayLog {
  readonly counts: PlayCounts = { playSec: 0, days: 0, shots: 0, selfies: 0, earned: 0, spent: 0, carriletTrips: 0, carriletM: 0 };
  /** Quan es va començar a comptar, si la partida ja venia d'abans. Null: es compta des del principi. */
  readonly since: number | null = null;
  private lastDay = '';
  private lastTick: number | null = null;
  private lastSave = 0;
  private dirty = false;

  /** `hasEarlierPlay`: la partida ja tenia progrés abans que existís aquest recompte. */
  constructor(hasEarlierPlay: boolean) {
    let saved: Record<string, unknown> | null = null;
    try {
      const raw: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null');
      if (raw && typeof raw === 'object') saved = raw as Record<string, unknown>;
    } catch (err) {
      console.warn('[PlayLog] No s’han pogut llegir les estadístiques.', err);
    }
    if (saved) {
      for (const key of COUNTERS) {
        const v = saved[key];
        if (typeof v === 'number' && Number.isFinite(v) && v >= 0) this.counts[key] = v;
      }
      if (typeof saved.since === 'number') this.since = saved.since;
      if (typeof saved.lastDay === 'string') this.lastDay = saved.lastDay;
    } else {
      if (hasEarlierPlay) this.since = Date.now();
      // Es desa ja: si no, en tornar a entrar no se sabria si la partida era nova
      this.dirty = true;
      this.save();
    }
    window.addEventListener('pagehide', () => this.save());
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') this.save();
    });
  }

  /** Cal cridar-ho a cada fotograma; `playing` és fals a la portada. */
  tick(nowMs: number, playing: boolean): void {
    const last = this.lastTick;
    this.lastTick = playing ? nowMs : null;
    if (!playing) return;
    if (last === null || nowMs - this.lastSave >= SAVE_EVERY_MS) this.countDay();
    if (last === null) return;
    const step = nowMs - last;
    if (step <= 0 || step > MAX_TICK_MS) return;
    this.counts.playSec += step / 1000;
    this.dirty = true;
    if (nowMs - this.lastSave < SAVE_EVERY_MS) return;
    this.lastSave = nowMs;
    this.save();
  }

  private countDay(): void {
    const today = localDay(new Date());
    if (today === this.lastDay) return;
    this.lastDay = today;
    this.counts.days++;
    this.dirty = true;
  }

  addShot(isSelfie: boolean): void {
    this.counts.shots++;
    if (isSelfie) this.counts.selfies++;
    this.dirty = true;
  }

  addPoints(delta: number): void {
    if (delta > 0) this.counts.earned += delta;
    else this.counts.spent -= delta;
    this.dirty = true;
  }

  addCarriletTrip(meters: number): void {
    this.counts.carriletTrips++;
    this.counts.carriletM += meters;
    this.dirty = true;
  }

  save(): void {
    if (!this.dirty) return;
    this.dirty = false;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...this.counts, since: this.since, lastDay: this.lastDay }));
    } catch (err) {
      console.warn('[PlayLog] No s’han pogut desar les estadístiques.', err);
    }
  }
}
