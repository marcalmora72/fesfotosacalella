/**
 * Trobades pel carrer: qui hi ha, quan surt i quina foto compta. Lògica pura (sense Three.js ni DOM).
 *
 * Els quatre exemples i el «?» blau són de l'usuari (23-12-2026). Els llocs exactes, els temps, les
 * distàncies i els punts són una proposta: es toquen aquí i enlloc més.
 */
import type { TimeOfDay, WeatherType } from '../types';

export const ENCOUNTER_TUNING = {
  /** Espera abans de la primera trobada i entre una i la següent (s). */
  firstDelaySec: 60,
  gapSec: 150,
  /** Si ara mateix no n'hi pot haver cap, es torna a mirar al cap d'això (s). */
  retrySec: 10,
  /** Quant s'espera qui et demana la foto (s). */
  lastSec: 240,
  /** A quina distància del jugador pot sortir (m): ni a sobre ni lluny de tot. */
  minDistM: 30,
  maxDistM: 260,
  /** Si te n'allunyes tant, marxa (m). */
  leaveDistM: 420,
  /** Mentre siguis tan a prop no marxa encara que s'acabi el temps (m). */
  waitDistM: 25,
  /** En arribar tan a prop, et parla (m). */
  greetDistM: 14,
  /** Punts de la primera foto de cada trobada i de les següents. */
  firstPoints: 15,
  repeatPoints: 5,
  /** Part de l'alçada del quadre que ha d'ocupar una persona, sola o en colla. */
  minHeightAlone: 0.2,
  minHeightGroup: 0.12,
} as const;

export type EncounterId = 'pescador' | 'artista' | 'colla' | 'vei';

export interface Encounter {
  id: EncounterId;
  /** Com surt al plànol i als avisos. */
  title: string;
  /** El que et diuen en acostar-t'hi. */
  ask: string;
  /** Lloc fix, o null si surt en un carrer a prop del jugador. */
  place: { lat: number; lon: number } | null;
  times: readonly TimeOfDay[];
  /** Amb pluja o temporal també hi és? */
  inRain: boolean;
  people: number;
}

export const ENCOUNTERS: readonly Encounter[] = [
  {
    id: 'pescador',
    title: 'Pescador a les Barques',
    ask: 'Avui piquen! Em fas una foto amb la canya?',
    place: { lat: 41.6131, lon: 2.664 },
    times: ['dia', 'capvespre'],
    inRain: false,
    people: 1,
  },
  {
    id: 'artista',
    title: 'Músic al Passeig',
    ask: 'Una foto mentre toco? Així em coneixerà més gent',
    place: { lat: 41.61319, lon: 2.66256 },
    times: ['dia', 'capvespre'],
    inRain: false,
    people: 1,
  },
  {
    id: 'colla',
    title: 'Colla assajant sardanes',
    ask: 'Estem assajant. Ens hi treus a tots?',
    place: { lat: 41.6133, lon: 2.6572 },
    times: ['capvespre', 'nit'],
    inRain: false,
    people: 4,
  },
  {
    id: 'vei',
    title: 'Un veí et demana una foto',
    ask: 'Perdona, em fas una foto ràpida?',
    place: null,
    times: ['dia', 'capvespre', 'nit'],
    inRain: true,
    people: 1,
  },
];

export interface EncounterMoment {
  timeOfDay: TimeOfDay;
  weather: WeatherType;
}

export function isInSeason(e: Encounter, m: EncounterMoment): boolean {
  const isWet = m.weather === 'plujos' || m.weather === 'temporal_llevant';
  return e.times.includes(m.timeOfDay) && (e.inRain || !isWet);
}

/** `distanceM`: del jugador al lloc de la trobada (null si no té lloc fix). */
export function pickEncounter(
  moment: EncounterMoment,
  distanceM: (e: Encounter) => number | null,
  last: EncounterId | null,
  random: () => number
): Encounter | null {
  const T = ENCOUNTER_TUNING;
  const open = ENCOUNTERS.filter((e) => {
    const d = distanceM(e);
    return e.id !== last && isInSeason(e, moment) && (d === null || (d >= T.minDistM && d <= T.maxDistM));
  });
  // El que és d'un lloc concret passa davant: el veí pot sortir a tot arreu
  const local = open.filter((e) => e.place);
  const from = local.length ? local : open;
  return from.length ? from[Math.floor(random() * from.length)] : null;
}

/** Una persona vista pel visor. */
export interface PersonInFrame {
  /** Centre del cos dins del quadre (±1 = vora). */
  x: number;
  y: number;
  /** Part de l'alçada del quadre que ocupa. */
  height: number;
  isVisible: boolean;
}

/** `far`: hi són tots però massa petits; `missing`: en falta algun de la colla. */
export type EncounterShot = 'good' | 'far' | 'missing' | 'none';

export function judgeShot(people: readonly PersonInFrame[]): EncounterShot {
  const inside = people.filter((p) => p.isVisible && Math.abs(p.x) < 0.92 && Math.abs(p.y) < 0.92);
  if (!inside.length) return 'none';
  if (inside.length < people.length) return 'missing';
  const min = people.length > 1 ? ENCOUNTER_TUNING.minHeightGroup : ENCOUNTER_TUNING.minHeightAlone;
  return Math.min(...inside.map((p) => p.height)) >= min ? 'good' : 'far';
}

export type EncounterCounts = Partial<Record<EncounterId, number>>;

export const pointsForEncounter = (timesDone: number): number =>
  timesDone > 0 ? ENCOUNTER_TUNING.repeatPoints : ENCOUNTER_TUNING.firstPoints;
