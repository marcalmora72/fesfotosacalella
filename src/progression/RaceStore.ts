/** Millor temps i medalla de cada cursa, desats al navegador. */
import { BIKE_RACES, medalFor, pointsFor, type BikeRace } from './BikeRace';
import type { Medal } from './Medal';

const STORAGE_KEY = 'ffc_curses_v1';

export class RaceStore {
  private best: Record<string, number> = {};

  constructor() {
    try {
      const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') as Record<string, unknown> | null;
      for (const { id } of BIKE_RACES) {
        const t = raw?.[id];
        if (typeof t === 'number' && t > 0) this.best[id] = t;
      }
    } catch (err) {
      console.warn('[RaceStore] No s’han pogut llegir les curses.', err);
    }
  }

  getBest(race: BikeRace): number | null {
    return this.best[race.id] ?? null;
  }

  getMedal(race: BikeRace): Medal | null {
    const t = this.getBest(race);
    return t === null ? null : medalFor(race, t);
  }

  /** Desa el temps si és el millor i torna els punts que s'han de pagar. */
  record(race: BikeRace, timeSec: number): { medal: Medal | null; points: number; isBest: boolean } {
    const previous = this.getBest(race);
    const medal = medalFor(race, timeSec);
    const points = pointsFor(medal, this.getMedal(race));
    const isBest = previous === null || timeSec < previous;
    if (isBest) {
      this.best[race.id] = timeSec;
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(this.best));
      } catch (err) {
        console.warn('[RaceStore] No s’ha pogut desar la cursa.', err);
      }
    }
    return { medal, points, isBest };
  }
}
