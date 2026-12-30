/**
 * Preferències de so i música del jugador (localStorage).
 * Es desen a part del perfil perquè són del navegador, no de la partida.
 */

export type SoundCategory = 'mar' | 'ciutat' | 'natura' | 'clima' | 'moviment';

export interface AudioSettings {
  version: 1;
  /** So ambient de la ciutat activat. */
  enabled: boolean;
  /** Volum general de l'ambient (0..1). */
  master: number;
  /** Volum de cada família de sons (0..1). */
  categories: Record<SoundCategory, number>;
  /** Grills de nit. */
  crickets: boolean;
  /** Volum de l'ambient mentre sona Spotify (0..1 del volum normal). */
  duckWithMusic: number;
  /** Darrer enllaç o URI de Spotify que ha posat el jugador. Buit si encara no n'ha posat cap. */
  spotifyLink: string;
}

const STORAGE_KEY = 'ffc_so_i_musica';

/** Llista que el joc posava sola fins al 30-12-2026: es treu de les preferències desades. */
const RETIRED_DEFAULT_LINK = 'https://open.spotify.com/playlist/37i9dQZF1DWWQRwui0ExPn';

export const DEFAULT_AUDIO_SETTINGS: AudioSettings = {
  version: 1,
  enabled: true,
  master: 0.8,
  categories: { mar: 0.9, ciutat: 0.75, natura: 0.85, clima: 0.8, moviment: 0.7 },
  crickets: true,
  duckWithMusic: 0.3,
  spotifyLink: '',
};

const clamp01 = (v: unknown, fallback: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : fallback;

export class AudioSettingsStore {
  readonly settings: AudioSettings;
  private listeners: Array<(s: AudioSettings) => void> = [];

  constructor() {
    this.settings = AudioSettingsStore.load();
  }

  private static load(): AudioSettings {
    const d = DEFAULT_AUDIO_SETTINGS;
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return structuredClone(d);
      const p = JSON.parse(raw) as Partial<AudioSettings>;
      const cats = (p.categories ?? {}) as Partial<Record<SoundCategory, number>>;
      return {
        version: 1,
        enabled: typeof p.enabled === 'boolean' ? p.enabled : d.enabled,
        master: clamp01(p.master, d.master),
        categories: {
          mar: clamp01(cats.mar, d.categories.mar),
          ciutat: clamp01(cats.ciutat, d.categories.ciutat),
          natura: clamp01(cats.natura, d.categories.natura),
          clima: clamp01(cats.clima, d.categories.clima),
          moviment: clamp01(cats.moviment, d.categories.moviment),
        },
        crickets: typeof p.crickets === 'boolean' ? p.crickets : d.crickets,
        duckWithMusic: clamp01(p.duckWithMusic, d.duckWithMusic),
        spotifyLink: typeof p.spotifyLink === 'string' && p.spotifyLink !== RETIRED_DEFAULT_LINK ? p.spotifyLink : d.spotifyLink,
      };
    } catch {
      return structuredClone(d);
    }
  }

  /** Desa i avisa els oients (cridar després de modificar `settings`). */
  commit(): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.settings));
    } catch {
      /* navegació privada o quota plena: les preferències només duren la sessió */
    }
    this.listeners.forEach((fn) => fn(this.settings));
  }

  onChange(fn: (s: AudioSettings) => void): void {
    this.listeners.push(fn);
  }
}
