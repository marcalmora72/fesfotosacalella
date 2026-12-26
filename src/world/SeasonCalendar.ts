/**
 * Calendari del joc: el mes real del dispositiu decideix l'estació, el temps que pot fer i com estan
 * els arbres (SeasonalTrees.ts). Lògica pura, sense Three.js.
 *
 * Fonts:
 *  - Pluja i núvols: mitjanes mensuals de Calella 1980-2016 de WeatherSpark (dies de pluja del mes i
 *    part del temps amb el cel més aviat tapat).
 *  - Poda al novembre i flor al febrer: decisió de l'usuari (25-12-2026). Ràdio Calella diu que els 271
 *    plataners del Passeig es poden preferiblement entre novembre i març.
 *
 * Per provar un altre mes sense canviar la data de l'ordinador: Configuració, o `?mes=2` a l'adreça.
 */
import type { SeasonType, TimeOfDay, WeatherType } from '../types';

/** 1 = gener … 12 = desembre. */
export type Month = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12;

export const MONTH_NAMES: Readonly<Record<Month, string>> = {
  1: 'gener', 2: 'febrer', 3: 'març', 4: 'abril', 5: 'maig', 6: 'juny',
  7: 'juliol', 8: 'agost', 9: 'setembre', 10: 'octubre', 11: 'novembre', 12: 'desembre',
};

/** Estacions senceres per mesos: l'hivern comença al desembre. */
export const SEASON_MONTHS: Readonly<Record<SeasonType, readonly Month[]>> = {
  hivern: [12, 1, 2],
  primavera: [3, 4, 5],
  estiu: [6, 7, 8],
  tardor: [9, 10, 11],
};

export function seasonOf(month: Month): SeasonType {
  return (Object.keys(SEASON_MONTHS) as SeasonType[]).find((s) => SEASON_MONTHS[s].includes(month))!;
}

interface MonthClimate {
  /** Dies de pluja del mes. */
  rainDays: number;
  /** Part del temps amb el cel més aviat tapat (0..1). */
  cloudy: number;
  /** Part dels dies de pluja que són temporal de llevant. Valor de joc, no mesurat. */
  storm: number;
  /** Part dels matins amb boira. Valor de joc, no mesurat. */
  fog: number;
}

const CLIMATE: Readonly<Record<Month, MonthClimate>> = {
  1: { rainDays: 4.1, cloudy: 0.43, storm: 0.3, fog: 0.08 },
  2: { rainDays: 4.0, cloudy: 0.43, storm: 0.3, fog: 0.1 },
  3: { rainDays: 4.9, cloudy: 0.43, storm: 0.3, fog: 0.1 },
  4: { rainDays: 5.5, cloudy: 0.43, storm: 0.2, fog: 0.08 },
  5: { rainDays: 6.1, cloudy: 0.44, storm: 0.1, fog: 0.05 },
  6: { rainDays: 4.6, cloudy: 0.32, storm: 0, fog: 0.02 },
  7: { rainDays: 3.3, cloudy: 0.17, storm: 0, fog: 0 },
  8: { rainDays: 4.6, cloudy: 0.23, storm: 0, fog: 0 },
  9: { rainDays: 5.7, cloudy: 0.36, storm: 0.1, fog: 0.02 },
  10: { rainDays: 6.3, cloudy: 0.47, storm: 0.3, fog: 0.05 },
  11: { rainDays: 5.1, cloudy: 0.45, storm: 0.35, fog: 0.08 },
  12: { rainDays: 3.8, cloudy: 0.42, storm: 0.3, fog: 0.08 },
};

const DAYS_PER_MONTH = 30.4;

/** Probabilitat de cada temps en una franja del dia. Sumen 1, i tots els mesos hi pot ploure. */
export function weatherOdds(month: Month, time: TimeOfDay): Record<WeatherType, number> {
  const c = CLIMATE[month];
  const rain = c.rainDays / DAYS_PER_MONTH;
  // La pluja ja és cel tapat: no es compta dos cops
  const cloud = Math.max(0, c.cloudy - rain);
  const fog = time === 'dia' ? c.fog : 0;
  return {
    plujos: rain * (1 - c.storm),
    temporal_llevant: rain * c.storm,
    nuvol: cloud,
    boira_matinal: fog,
    assolellat: 1 - rain - cloud - fog,
  };
}

/** Tria el temps d'una franja segons el mes. `roll` va de 0 a 1. */
export function pickWeather(month: Month, time: TimeOfDay, roll = Math.random()): WeatherType {
  const odds = Object.entries(weatherOdds(month, time)) as [WeatherType, number][];
  let left = roll;
  for (const [weather, p] of odds) {
    if (left < p) return weather;
    left -= p;
  }
  return 'assolellat';
}

/** Mes de `?mes=N` a l'adreça (1-12), només per fer proves; null si no hi és o no és vàlid. */
export function monthFromUrl(search: string): Month | null {
  const raw = new URLSearchParams(search).get('mes');
  return raw && /^([1-9]|1[0-2])$/.test(raw) ? (Number(raw) as Month) : null;
}

/** Mes que diu el calendari del dispositiu (o l'adreça, en proves). */
export function calendarMonth(now = new Date()): Month {
  return monthFromUrl(globalThis.location?.search ?? '') ?? ((now.getMonth() + 1) as Month);
}
