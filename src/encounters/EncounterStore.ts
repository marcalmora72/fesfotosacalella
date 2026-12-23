/** Quantes vegades s'ha fotografiat cada trobada, desat al navegador. */
import { ENCOUNTERS, pointsForEncounter, type EncounterCounts, type EncounterId } from './Encounters';

const STORAGE_KEY = 'ffc_trobades_v1';

export class EncounterStore {
  private readonly counts: EncounterCounts = {};

  constructor() {
    try {
      const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') as Record<string, unknown> | null;
      for (const { id } of ENCOUNTERS) {
        const n = raw?.[id];
        if (typeof n === 'number' && n > 0) this.counts[id] = Math.floor(n);
      }
    } catch (err) {
      console.warn('[EncounterStore] No s’han pogut llegir les trobades.', err);
    }
  }

  /** Apunta la foto i torna els punts que s'han de pagar. */
  record(id: EncounterId): number {
    const done = this.counts[id] ?? 0;
    this.counts[id] = done + 1;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.counts));
    } catch (err) {
      console.warn('[EncounterStore] No s’ha pogut desar la trobada.', err);
    }
    return pointsForEncounter(done);
  }
}
