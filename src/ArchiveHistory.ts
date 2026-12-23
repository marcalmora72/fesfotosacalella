/**
 * Memòria de l'Arxiu: de cada foto entregada en guarda només el que cal per saber si una altra
 * la repeteix. L'àlbum conserva 200 imatges com a màxim; aquest registre, sense imatges, dura més.
 */
import type { PhotoMetadata } from './types';

export type ArchiveRecord = Pick<
  PhotoMetadata,
  'id' | 'locationId' | 'lens' | 'timeOfDay' | 'weather' | 'season' | 'cameraPosition' | 'cameraRotationY' | 'natureSubject'
>;

const STORAGE_KEY = 'ffc_archive_history_v1';
const MAX_RECORDS = 5000;

const toRecord = (p: ArchiveRecord): ArchiveRecord => ({
  id: p.id,
  locationId: p.locationId,
  lens: p.lens,
  timeOfDay: p.timeOfDay,
  weather: p.weather,
  season: p.season,
  cameraPosition: p.cameraPosition,
  cameraRotationY: p.cameraRotationY,
  ...(p.natureSubject ? { natureSubject: p.natureSubject } : {}),
});

function isRecord(v: unknown): v is ArchiveRecord {
  const r = v as Partial<ArchiveRecord> | null;
  return (
    typeof r === 'object' &&
    r !== null &&
    typeof r.id === 'string' &&
    typeof r.lens === 'string' &&
    typeof r.cameraRotationY === 'number' &&
    typeof r.cameraPosition?.x === 'number' &&
    typeof r.cameraPosition?.z === 'number'
  );
}

export class ArchiveHistory {
  /** De la més antiga a la més recent. */
  private records: ArchiveRecord[] = [];

  constructor() {
    try {
      const raw: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]');
      if (Array.isArray(raw)) this.records = raw.filter(isRecord);
    } catch (err) {
      console.warn('[ArchiveHistory] No s’ha pogut llegir la memòria de l’Arxiu.', err);
    }
  }

  getRecords(): readonly ArchiveRecord[] {
    return this.records;
  }

  /** Afegeix fotos entregades, de la més antiga a la més recent. Les que ja hi són no es dupliquen. */
  add(photos: readonly ArchiveRecord[]): void {
    const known = new Set(this.records.map((r) => r.id));
    const fresh = photos.filter((p) => !known.has(p.id));
    if (fresh.length === 0) return;
    this.records = [...this.records, ...fresh.map(toRecord)].slice(-MAX_RECORDS);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.records));
    } catch (err) {
      console.warn('[ArchiveHistory] No s’ha pogut desar la memòria de l’Arxiu.', err);
    }
  }
}
