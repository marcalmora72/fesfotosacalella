/**
 * Rang de Fotògraf i desafiaments: lògica pura (sense DOM ni emmagatzematge).
 *
 * Les quatre categories, els cinc rangs i què compta són de l'usuari (23-12-2026). Les quantitats, els
 * mèrits i els premis són una proposta: es toquen aquí i enlloc més.
 */
import type { PhotoMetadata, TimeOfDay } from '../types';

// ----------------------------------------------------------------------------- Rang de Fotògraf

export const RANK_TUNING = {
  /** Mèrits per: foto inèdita, missió completada i rang de desafiament superat. No es gasten. */
  unseenPhoto: 1,
  mission: 3,
  challengeRank: 2,
} as const;

export interface PhotographerRank {
  name: string;
  /** Mèrits que calen per arribar-hi. */
  merits: number;
  /** Què obre, a la botiga o al Quadern. */
  unlocks?: string;
}

export const PHOTOGRAPHER_RANKS: readonly PhotographerRank[] = [
  { name: 'Aprenent', merits: 0 },
  { name: 'Explorador', merits: 5, unlocks: 'objectiu de 12 mm a la botiga' },
  { name: 'Reporter', merits: 15, unlocks: 'càmera de mig format i encàrrec «Calella de nit»' },
  { name: 'Cronista', merits: 30, unlocks: 'encàrrec «Calella sota la pluja»' },
  { name: 'Mestre de Calella', merits: 50 },
];

/** Equip que demana un rang per comprar-lo. Qui ja el té el conserva. */
export const RANK_FOR_ITEM: Readonly<Record<string, number>> = { lens_12: 1, cam_reflex_medium: 2 };

export function rankFor(merits: number): number {
  return PHOTOGRAPHER_RANKS.filter((r) => merits >= r.merits).length - 1;
}

// ----------------------------------------------------------------------------- Recompte

/** Tot el que el jugador ha fet i compta per a algun desafiament. */
export interface ProgressionStats {
  unseen: number;
  /** Llocs diferents amb una foto lliurada, i amb quines llums. */
  places: Record<string, TimeOfDay[]>;
  dusk: number;
  night: number;
  rain: number;
  /** Fotos en blanc i negre (filtre d'Hora Daurada). */
  bw: number;
  thirds: number;
  tele: number;
  top: number;
  walkM: number;
  bikeM: number;
  /** Fotos fetes a persones: la popularitat (Popularity.ts). */
  people: number;
  /** Tram en patinet sense xocar: l'actual i el millor. */
  scooterM: number;
  scooterBestM: number;
  /** Tot el que s'ha fet en patinet o monopatí. */
  scooterTotalM: number;
  landmarks: string[];
  /** Parades del Carrilet on s'ha estat. */
  stops: string[];
}

export const emptyStats = (): ProgressionStats => ({
  unseen: 0, places: {}, dusk: 0, night: 0, rain: 0, bw: 0, thirds: 0, tele: 0, top: 0, people: 0,
  walkM: 0, bikeM: 0, scooterM: 0, scooterBestM: 0, scooterTotalM: 0, landmarks: [], stops: [],
});

/** El que se sap d'una foto lliurada. Les de l'Arxiu antic no tenen ni nota ni enquadrament. */
export type DeliveredPhoto = Pick<PhotoMetadata, 'locationId' | 'lens' | 'timeOfDay' | 'weather'> &
  Partial<Pick<PhotoMetadata, 'quality' | 'labFilter' | 'ofPeople'>>;

export interface PhotoVerdict {
  isRepeat: boolean;
  isUnseen: boolean;
  /** Nota de 0 a 10, si es coneix. */
  mark?: number;
}

const TOP_MARK = 8.5;
const TELE_MIN_MM = 85;
const THIRDS_X = { min: 0.25, max: 0.42 } as const;

const isOnThirds = (p: DeliveredPhoto): boolean => {
  const x = Math.abs(p.quality?.subjectX ?? 0);
  return !!p.quality?.inFocus && x >= THIRDS_X.min && x <= THIRDS_X.max;
};

/** Compta una foto lliurada. Una repetició no suma res, perquè no es pugi a còpia de fer la mateixa foto. */
export function countPhoto(s: ProgressionStats, p: DeliveredPhoto, v: PhotoVerdict): void {
  if (v.isRepeat) return;
  if (v.isUnseen) s.unseen++;
  if (p.locationId) {
    const lights = (s.places[p.locationId] ??= []);
    if (!lights.includes(p.timeOfDay)) lights.push(p.timeOfDay);
    if (!s.landmarks.includes(p.locationId)) s.landmarks.push(p.locationId);
  }
  if (p.timeOfDay === 'capvespre') s.dusk++;
  if (p.timeOfDay === 'nit') s.night++;
  if (p.weather === 'plujos' || p.weather === 'temporal_llevant') s.rain++;
  if (p.labFilter === 'bw_classic') s.bw++;
  if (p.ofPeople) s.people++;
  if (isOnThirds(p)) s.thirds++;
  if (parseInt(p.lens, 10) >= TELE_MIN_MM) s.tele++;
  if ((v.mark ?? 0) >= TOP_MARK) s.top++;
}

// ----------------------------------------------------------------------------- Desafiaments

const OLD_TOWN = [
  'esglesia_santa_maria', 'can_salvador_placa', 'can_galceran', 'can_basart', 'hostal_vell_can_saleta', 'capella_sant_elm',
  'can_bartrina', 'finestral_can_llort', 'can_rodona', 'museu_arxiu_calella', 'can_mainegre', 'casa_marre',
];
const MODERNISM = ['torre_macaya', 'els_filipinos', 'cal_menuts', 'casa_sant_josep_16', 'ca_aleix_serra', 'capelleta_can_quadras'];
const INDUSTRY = ['fabrica_llobet_guri', 'mercat_municipal', 'escorxador_municipal'];
const SEASIDE = ['passeig_manuel_puigvert', 'platja_gran_caseta_barques', 'platja_les_roques', 'far_de_calella', 'les_torretes'];

export type ChallengeId = 'patrimoni' | 'llum' | 'tecnica' | 'explorador';

export interface ChallengeRank {
  goal: string;
  target: number;
  /** Metres: es mostra en km. */
  isDistance?: boolean;
  value: (s: ProgressionStats) => number;
}

export interface Challenge {
  id: ChallengeId;
  title: string;
  ranks: readonly ChallengeRank[];
}

const placesIn = (ids: readonly string[]) => (s: ProgressionStats) => ids.filter((id) => s.places[id]).length;

export const CHALLENGES: readonly Challenge[] = [
  {
    id: 'patrimoni',
    title: 'Patrimoni i Arquitectura',
    ranks: [
      { goal: 'Fotografia 3 llocs del Nucli Antic', target: 3, value: placesIn(OLD_TOWN) },
      { goal: 'Fotografia 3 edificis modernistes', target: 3, value: placesIn(MODERNISM) },
      { goal: 'Fotografia 2 espais de treball: la Fàbrica Llobet-Guri, el Mercat o l’Escorxador', target: 2, value: placesIn(INDUSTRY) },
      { goal: 'Fotografia 3 llocs del litoral: el Passeig, les platges, el Far o Les Torretes', target: 3, value: placesIn(SEASIDE) },
      { goal: 'Fotografia 20 llocs diferents de Calella', target: 20, value: (s) => Object.keys(s.places).length },
    ],
  },
  {
    id: 'llum',
    title: 'Mestre de la Llum',
    ranks: [
      { goal: 'Fes 2 fotos al capvespre', target: 2, value: (s) => s.dusk },
      { goal: 'Fes 3 fotos de nit', target: 3, value: (s) => s.night },
      { goal: 'Fes 3 fotos amb pluja', target: 3, value: (s) => s.rain },
      { goal: 'Fes 5 fotos en blanc i negre (filtre d’Hora Daurada, nivell 3)', target: 5, value: (s) => s.bw },
      {
        goal: 'Fotografia 3 llocs amb les tres llums: dia, capvespre i nit',
        target: 3,
        value: (s) => Object.values(s.places).filter((l) => l.length >= 3).length,
      },
    ],
  },
  {
    id: 'tecnica',
    title: 'Tècnica i Enquadrament',
    ranks: [
      { goal: 'Fes 3 fotos amb el motiu enfocat i en un terç', target: 3, value: (s) => s.thirds },
      { goal: 'Fes una foto amb nota de 8,5 o més', target: 1, value: (s) => s.top },
      { goal: 'Fes 5 fotos amb teleobjectiu (85 mm o més)', target: 5, value: (s) => s.tele },
      { goal: 'Fes 12 fotos amb el motiu enfocat i en un terç', target: 12, value: (s) => s.thirds },
      { goal: 'Fes 8 fotos amb nota de 8,5 o més', target: 8, value: (s) => s.top },
    ],
  },
  {
    id: 'explorador',
    title: 'Explorador Urbà',
    ranks: [
      { goal: 'Camina 1 km per Calella', target: 1000, isDistance: true, value: (s) => s.walkM },
      { goal: 'Visita 4 parades del Carrilet', target: 4, value: (s) => s.stops.length },
      { goal: 'Fes 500 m en patinet sense xocar', target: 500, isDistance: true, value: (s) => s.scooterBestM },
      { goal: 'Descobreix 15 llocs del plànol', target: 15, value: (s) => s.landmarks.length },
      { goal: 'Recorre 5 km en bici', target: 5000, isDistance: true, value: (s) => s.bikeM },
    ],
  },
];

/** Punts que dona cada rang de desafiament, del primer al cinquè. */
export const CHALLENGE_POINTS = [20, 30, 45, 60, 90] as const;

const meters = (m: number) => (m >= 1000 ? `${(Math.floor(m / 100) / 10).toFixed(1).replace('.', ',').replace(',0', '')} km` : `${Math.floor(m)} m`);

/** «2/3» o «320 m/1 km». */
export function progressText(rank: ChallengeRank, value: number): string {
  const v = Math.min(value, rank.target);
  return rank.isDistance ? `${meters(v)} de ${meters(rank.target)}` : `${v}/${rank.target}`;
}

/** Rangs seguits que ja es compleixen a partir de `done`. */
export function ranksReached(c: Challenge, done: number, s: ProgressionStats): number {
  let n = done;
  while (n < c.ranks.length && c.ranks[n].value(s) >= c.ranks[n].target) n++;
  return n;
}

export function meritsOf(s: ProgressionStats, missionsDone: number, challengeRanks: number): number {
  return s.unseen * RANK_TUNING.unseenPhoto + missionsDone * RANK_TUNING.mission + challengeRanks * RANK_TUNING.challengeRank;
}
