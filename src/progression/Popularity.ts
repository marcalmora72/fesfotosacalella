/**
 * Popularitat: com més fotos fas a la gent, més et coneixen pel carrer. Lògica pura (sense Three.js ni DOM).
 *
 * Que les fotos a persones pugin la popularitat, que la gent et reconegui i que hi hagi medalla és de
 * l'usuari (26-12-2026). Els noms, les quantitats, les reaccions i les frases són una proposta: es
 * toquen aquí i enlloc més.
 */
import { ENCOUNTER_TUNING, type PersonInFrame } from '../encounters/Encounters';
import type { LivingSubjectType, TimeOfDay } from '../types';

/** Fotos a persones que calen per a la medalla. */
export const PORTRAIT_MEDAL_PHOTOS = 25;

export interface PopularityLevel {
  name: string;
  /** Fotos a persones, lliurades, que calen per arribar-hi. */
  photos: number;
  /** Què canvia al carrer. */
  effect: string;
  /** Probabilitat que un vianant et saludi en passar-hi a prop, i a quina distància (m). */
  greetChance: number;
  greetM: number;
  /** Des d'aquí (m) ve cap a tu a saludar-te; 0 si no ve. */
  approachM: number;
  /** Fins on posen quan els enfoques (m). */
  poseM: number;
}

export const POPULARITY_LEVELS: readonly PopularityLevel[] = [
  { name: 'Cara nova', photos: 0, effect: 'Encara no et coneix ningú', greetChance: 0, greetM: 0, approachM: 0, poseM: 10 },
  { name: 'Cara coneguda', photos: 3, effect: 'Alguns vianants et saluden en passar', greetChance: 0.5, greetM: 6, approachM: 0, poseM: 10 },
  { name: 'Com de casa', photos: 10, effect: 'Et saluden pel teu nom i posen des de més lluny', greetChance: 0.8, greetM: 7, approachM: 0, poseM: 14 },
  { name: 'Celebritat local', photos: 25, effect: 'La gent s’acosta a saludar-te', greetChance: 1, greetM: 7, approachM: 16, poseM: 16 },
  { name: 'Llegenda de Calella', photos: 50, effect: 'Tothom et coneix i et demana una foto', greetChance: 1, greetM: 8, approachM: 24, poseM: 20 },
];

export const GREETING_TUNING = {
  /** Quant dura la salutació (s). */
  lastSec: 3.2,
  /** Espera entre dues salutacions, siguin de qui siguin (s). */
  gapSec: 7,
  /** Quant triga la mateixa persona a tornar-te a saludar, o a repensar-s'ho si no ho ha fet (s). */
  againSec: 75,
  retrySec: 25,
} as const;

export const popularityLevel = (people: number): number => POPULARITY_LEVELS.filter((l) => people >= l.photos).length - 1;
export const popularityFor = (people: number): PopularityLevel => POPULARITY_LEVELS[popularityLevel(people)];

/** Què surt a la foto a part dels vianants. */
export interface PeopleContext {
  /** Gent de la trobada en curs, si la foto és bona. */
  encounterPeople: number;
  /** Foto de grup amb altres fotògrafs. */
  isGroupPhoto: boolean;
  /** Esdeveniments que hi ha a prop i dins del quadre. */
  events: readonly LivingSubjectType[];
  isSelfie: boolean;
}

/** Esdeveniments amb gent. Més lluny d'això (m) les persones no es distingeixen. */
export const PEOPLE_EVENT_M = 45;
const PEOPLE_EVENTS: readonly LivingSubjectType[] = [
  'cursa_ciclista', 'triatlo', 'esports_platja', 'sardanes', 'geganters', 'rua_carnaval', 'tirada_xarxa',
];

/** És una foto feta a algú? Una persona ben visible o un grup de tres; qui passa pel fons no compta, i un selfie tampoc. */
export function isPhotoOfPeople(passersby: readonly PersonInFrame[], ctx: PeopleContext): boolean {
  if (ctx.isSelfie) return false;
  const inside = passersby.filter((p) => p.isVisible && Math.abs(p.x) < 0.92 && Math.abs(p.y) < 0.92);
  return (
    inside.some((p) => p.height >= ENCOUNTER_TUNING.minHeightAlone) ||
    inside.filter((p) => p.height >= ENCOUNTER_TUNING.minHeightGroup).length >= 3 ||
    ctx.encounterPeople > 0 ||
    ctx.isGroupPhoto ||
    ctx.events.some((e) => PEOPLE_EVENTS.includes(e))
  );
}

const HELLO: Record<TimeOfDay, string> = { dia: 'Bon dia', capvespre: 'Bona tarda', nit: 'Bona nit' };

/** Què et diu un vianant. `name` buit si el jugador no se n'ha posat cap. */
export function greetingText(level: number, time: TimeOfDay, name: string, random: () => number): string {
  const hello = HELLO[time];
  const you = name ? `, ${name}` : '';
  const lines = [
    [],
    [`${hello}!`, 'Ei! Ets qui fa les fotos, oi?', 'Hola! Et tinc vist…'],
    [`${hello}${you}!`, `Ei${you}! Avui també fas fotos?`, `Hola${you}! Com va l’arxiu?`],
    [`${hello}${you}! He vist les teves fotos!`, `Ei${you}! Quina foto més maca, aquella!`, `Mira qui hi ha! ${hello}${you}!`],
    [`${name || 'Ei'}! Em fas una foto?`, `${hello}${you}! Tot Calella parla de tu`, `Hola${you}! Una foto, sisplau!`],
  ][level];
  return lines?.length ? lines[Math.floor(random() * lines.length)] : '';
}
