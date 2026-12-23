/** Natura a les fotos: lògica pura (sense DOM ni Three.js). */
import { SPECIES, getSpecies, isBird, type SpeciesId } from './species';

/** Espècie que surt en una foto. Es desa amb la foto. */
export interface NatureSighting {
  species: SpeciesId;
  /** Lloc del catàleg on és l'arbre o l'ocell. */
  placeId: string | null;
  /** Nom propi del catàleg d'arbres («Alzina del Parc Dalmau»). */
  name?: string;
  /** Quants se'n veuen, sense res al davant. */
  count: number;
  /** Mida del més ben enquadrat respecte de l'alçada de la foto (1 = l'omple de dalt a baix). */
  size: number;
  /** On és dins del quadre: 0 = centre, ±1 = vora. */
  x: number;
  y: number;
}

/** Coses del voltant que una missió pot demanar que surtin a la foto. */
export type SceneryId = 'cami' | 'banc';

/** El que demana una missió: qualsevol de les espècies, al lloc i amb la mida que digui. */
export interface NatureCondition {
  species: readonly SpeciesId[];
  placeId?: string;
  minCount?: number;
  minSize?: number;
}

export const NATURE_TUNING = {
  /** Mida mínima perquè es reconegui i compti a l'àlbum. */
  minSizeBird: 0.04,
  minSizeTree: 0.3,
  /** Un ocell així de gran és el motiu de la foto, encara que darrere hi hagi un monument. */
  mainBirdSize: 0.1,
  /** Per ser el motiu ha de quedar dins d'aquesta part del quadre. */
  mainMaxOffset: 0.85,
} as const;

export function meetsNature(sightings: readonly NatureSighting[] | undefined, c: NatureCondition): boolean {
  return (sightings ?? []).some(
    (s) =>
      c.species.includes(s.species) &&
      (!c.placeId || s.placeId === c.placeId) &&
      s.count >= (c.minCount ?? 1) &&
      s.size >= (c.minSize ?? minSizeOf(s.species))
  );
}

export function minSizeOf(id: SpeciesId): number {
  return isBird(id) ? NATURE_TUNING.minSizeBird : NATURE_TUNING.minSizeTree;
}

/**
 * Quan el motiu de la foto és natural i no un monument. Un monument dins del quadre mana sempre,
 * tret que hi hagi un ocell prou gran: així les fotos d'edificis es valoren com fins ara.
 */
export function mainNatureSubject(
  sightings: readonly NatureSighting[],
  /** Posició del monument al quadre, o null si no n'hi ha cap. */
  place: { x: number | null; y: number | null } | null
): NatureSighting | null {
  const placeInFrame =
    !!place && place.x !== null && place.y !== null && Math.abs(place.x) <= 1 && Math.abs(place.y) <= 1;
  const T = NATURE_TUNING;
  const centred = sightings.filter(
    (s) => Math.abs(s.x) <= T.mainMaxOffset && Math.abs(s.y) <= T.mainMaxOffset && s.size >= minSizeOf(s.species)
  );
  const birds = centred.filter((s) => isBird(s.species) && (!placeInFrame || s.size >= T.mainBirdSize));
  const pool = birds.length > 0 ? birds : placeInFrame ? [] : centred;
  return pool.reduce<NatureSighting | null>((a, b) => (a && Math.hypot(a.x, a.y) <= Math.hypot(b.x, b.y) ? a : b), null);
}

export function sightingName(s: NatureSighting): string {
  return s.name ?? getSpecies(s.species).name;
}

/** Espècies d'una foto que ja compten per a l'àlbum. */
export function albumSpecies(sightings: readonly NatureSighting[] | undefined): SpeciesId[] {
  return (sightings ?? []).filter((s) => s.size >= minSizeOf(s.species)).map((s) => s.species);
}

export function isKnownSpecies(id: string): id is SpeciesId {
  return SPECIES.some((s) => s.id === id);
}

// ----------------------------------------------------------------------------- Ocells

export interface FlushDistances {
  crouched: number;
  walking: number;
  fast: number;
}

/** A quants metres s'espanta cada ocell posat. Les gavines ja volen i no s'espanten. */
export const FLUSH_M: Partial<Record<SpeciesId, FlushDistances>> = {
  corb_mari: { crouched: 3, walking: 7, fast: 24 },
  mallerenga: { crouched: 1.5, walking: 3, fast: 15 },
};

/** Per sobre d'aquesta velocitat (m/s) no és caminar: córrer, patinet o bici. */
export const FAST_MS = 5.5;

export function flushDistance(d: FlushDistances, speedMs: number, crouched: boolean): number {
  if (speedMs > FAST_MS) return d.fast;
  return crouched || speedMs < 0.3 ? d.crouched : d.walking;
}
