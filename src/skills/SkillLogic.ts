/** Habilitats del fotògraf: preus, nivells i compra. Lògica pura amb els valors definits per l'usuari. */
import type { PlayerProfile, SkillId } from '../types';

export const SKILL_MAX_LEVEL = 5;
/** Preu de cada nivell (1 a 5), igual per a totes les habilitats. */
export const SKILL_PRICES = [40, 80, 130, 190, 260] as const;

/** Ull de Fotògraf: distància (m) a què el visor ressalta els llocs, per nivell. 0 = no ressalta. */
export const EYE_RANGE_M = [0, 50, 55, 60, 65, 70] as const;

export interface SkillInfo {
  id: SkillId;
  name: string;
  description: string;
  /** Què fa en un nivell, en poques paraules. */
  effect: (level: number) => string;
}

export const SKILLS: readonly SkillInfo[] = [
  {
    id: 'ull_fotograf',
    name: 'Ull de Fotògraf',
    description: 'El visor marca els llocs del catàleg que tens a l’abast, i el punt central es torna taronja quan n’hi ha un d’enfocat.',
    effect: (level) => (level === 0 ? 'No ressalta' : `Abast ${EYE_RANGE_M[level]} m`),
  },
];

export function skillLevel(profile: PlayerProfile, id: SkillId): number {
  return profile.skills[id] ?? 0;
}

/** Preu del nivell següent, o null si ja és al màxim. */
export function nextSkillPrice(profile: PlayerProfile, id: SkillId): number | null {
  return SKILL_PRICES[skillLevel(profile, id)] ?? null;
}

export function upgradeSkill(profile: PlayerProfile, id: SkillId): { ok: boolean; message: string } {
  const info = SKILLS.find((s) => s.id === id);
  if (!info) return { ok: false, message: 'Habilitat no trobada.' };
  const price = nextSkillPrice(profile, id);
  if (price === null) return { ok: false, message: `${info.name} ja és al nivell màxim.` };
  if (profile.tickets < price) return { ok: false, message: `Et falten ${price - profile.tickets} punts.` };
  const level = skillLevel(profile, id) + 1;
  profile.tickets -= price;
  profile.skills[id] = level;
  return { ok: true, message: `${info.name}, nivell ${level}: ${info.effect(level)}.` };
}
