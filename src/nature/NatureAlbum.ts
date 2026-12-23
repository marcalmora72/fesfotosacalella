/** Àlbum «Patrimoni Natural» del Quadern: una fitxa per espècie, amb la foto del jugador. */
import './nature.css';
import type { PhotoMetadata } from '../types';
import { albumSpecies, isKnownSpecies } from './NatureLogic';
import { NEW_SPECIES_POINTS, SPECIES, getSpecies, type Species, type SpeciesId } from './species';

const STORAGE_KEY = 'ffc_nature_album_v1';
const THUMB_W = 240;

interface AlbumEntry {
  at: number;
  thumb: string;
}

export class NatureAlbum {
  private entries: Partial<Record<SpeciesId, AlbumEntry>> = {};

  constructor() {
    try {
      const raw: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}');
      if (!raw || typeof raw !== 'object') return;
      for (const [id, e] of Object.entries(raw as Record<string, Partial<AlbumEntry> | null>)) {
        if (isKnownSpecies(id) && typeof e?.at === 'number') {
          this.entries[id] = { at: e.at, thumb: typeof e.thumb === 'string' && e.thumb.startsWith('data:image/') ? e.thumb : '' };
        }
      }
    } catch (err) {
      console.warn('[NatureAlbum] No s’ha pogut llegir l’àlbum de natura.', err);
    }
  }

  getCount(): number {
    return Object.keys(this.entries).length;
  }

  has(id: SpeciesId): boolean {
    return !!this.entries[id];
  }

  /** Apunta les espècies noves d'unes fotos revelades. Retorna les que s'estrenen i els punts. */
  register(photos: readonly PhotoMetadata[]): { fresh: Species[]; points: number } {
    const fresh: Species[] = [];
    for (const photo of photos) {
      for (const id of albumSpecies(photo.nature)) {
        if (this.has(id)) continue;
        const entry: AlbumEntry = { at: photo.timestamp, thumb: '' };
        this.entries[id] = entry;
        fresh.push(getSpecies(id));
        void makeThumb(photo.dataUrl).then((thumb) => {
          entry.thumb = thumb;
          this.save();
        });
      }
    }
    if (fresh.length > 0) this.save();
    return { fresh, points: fresh.reduce((sum, s) => sum + NEW_SPECIES_POINTS[s.kind], 0) };
  }

  private save(): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.entries));
    } catch (err) {
      console.warn('[NatureAlbum] No s’ha pogut desar l’àlbum de natura.', err);
    }
  }

  html(): string {
    const section = (title: string, kind: Species['kind']) => {
      const list = SPECIES.filter((s) => s.kind === kind);
      const done = list.filter((s) => this.has(s.id)).length;
      return `<h3 class="nature-head">${title} <small>${done} de ${list.length}</small></h3>
        <div class="nature-grid">${list.map((s) => this.cardHtml(s)).join('')}</div>`;
    };
    return `<p class="nature-intro">Fotografia una espècie i revela la foto a l’Associació FFC: se n’obre la fitxa. La primera vegada, un ocell dona ${NEW_SPECIES_POINTS.ocell} punts i un arbre, ${NEW_SPECIES_POINTS.arbre}.</p>
      ${section('Ocells', 'ocell')}${section('Arbres', 'arbre')}`;
  }

  private cardHtml(s: Species): string {
    const e = this.entries[s.id];
    if (!e) {
      return `<article class="nature-card is-locked"><div class="nature-photo"><span>?</span></div>
        <strong>${s.name}</strong><p>${s.hint}</p></article>`;
    }
    const date = new Date(e.at).toLocaleDateString('ca-ES', { day: 'numeric', month: 'long', year: 'numeric' });
    return `<article class="nature-card"><div class="nature-photo">${e.thumb ? `<img src="${e.thumb}" alt="${s.name}" />` : '<span>✓</span>'}</div>
      <strong>${s.name}</strong><em>${s.scientific}</em><p>${s.note}</p><small>${date}</small></article>`;
  }
}

/** Còpia petita de la foto del jugador: l'original pot sortir de l'àlbum quan en té moltes. */
async function makeThumb(dataUrl: string): Promise<string> {
  try {
    const img = new Image();
    img.src = dataUrl;
    await img.decode();
    const canvas = document.createElement('canvas');
    canvas.width = THUMB_W;
    canvas.height = Math.round((THUMB_W * img.naturalHeight) / img.naturalWidth);
    canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.72);
  } catch (err) {
    console.warn('[NatureAlbum] No s’ha pogut fer la miniatura.', err);
    return '';
  }
}
