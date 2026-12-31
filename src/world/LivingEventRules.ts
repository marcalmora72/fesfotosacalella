/**
 * Quan surt cada animal i cada festa: s'activa sol amb les fotos entregades i, un cop activat, hi és
 * els mesos, les hores i el temps que li toquen. Lògica pura, sense Three.js.
 *
 * Demanat per l'usuari (25-12-2026): «s'han d'activar sols a mesura que vas pujant les quantitats de
 * fotos». Quantitats i ordre: proposta de Claude.
 */
import type { LivingSubjectType, SeasonType, TimeOfDay, WeatherType } from '../types';
import type { Month } from './SeasonCalendar';

export interface LivingConditions {
  month: Month;
  season: SeasonType;
  timeOfDay: TimeOfDay;
  weather: WeatherType;
}

export interface LivingEventRule {
  /** Fotos entregades que calen perquè s'activi. */
  photos: number;
  /** Quan es pot veure un cop activat, per a la pàgina del menú. */
  when: string;
  isOn: (c: LivingConditions) => boolean;
}

const isCalmDay = (c: LivingConditions): boolean => c.timeOfDay !== 'nit' && c.weather !== 'temporal_llevant';
const isWarmDay = (c: LivingConditions): boolean => isCalmDay(c) && (c.season === 'estiu' || c.season === 'primavera');

const CALM_DAY = 'Surt de dia i al capvespre, si no hi ha temporal.';
const WARM_DAY = 'Surt a la primavera i a l’estiu, de dia i al capvespre, si no hi ha temporal.';

export const LIVING_EVENT_RULES: Readonly<Record<LivingSubjectType, LivingEventRule>> = {
  // Els ocells hi són des del principi: el Quadern ja en demana a les missions de natura
  aus: { photos: 0, when: 'Surten de dia i al capvespre.', isOn: (c) => c.timeOfDay !== 'nit' },
  tirada_xarxa: { photos: 3, when: CALM_DAY, isOn: isCalmDay },
  animals_marins: { photos: 6, when: 'Hi són a qualsevol hora.', isOn: () => true },
  sardanes: { photos: 10, when: CALM_DAY, isOn: isCalmDay },
  cursa_ciclista: { photos: 15, when: CALM_DAY, isOn: isCalmDay },
  geganters: { photos: 20, when: CALM_DAY, isOn: isCalmDay },
  esports_platja: { photos: 30, when: WARM_DAY, isOn: isWarmDay },
  triatlo: { photos: 40, when: WARM_DAY, isOn: isWarmDay },
  rua_carnaval: { photos: 50, when: 'Surt al febrer, de dia i al capvespre.', isOn: (c) => c.month === 2 && c.timeOfDay !== 'nit' },
  focs_artificials: {
    photos: 75,
    when: 'Surten de nit, si no hi ha temporal.',
    isOn: (c) => c.timeOfDay === 'nit' && c.weather !== 'temporal_llevant',
  },
};

export const isEventUnlocked = (id: LivingSubjectType, delivered: number): boolean => delivered >= LIVING_EVENT_RULES[id].photos;

/** El que s'activa en passar de `before` a `after` fotos entregades. */
export const newlyUnlockedEvents = (before: number, after: number): LivingSubjectType[] =>
  (Object.keys(LIVING_EVENT_RULES) as LivingSubjectType[]).filter((id) => !isEventUnlocked(id, before) && isEventUnlocked(id, after));
