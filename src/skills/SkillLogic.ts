/** Habilitats del fotògraf: preus, nivells i compra. Lògica pura amb els valors definits per l'usuari. */
import type { PlayerProfile, SkillId } from '../types';

export const SKILL_MAX_LEVEL = 5;
/** Preu de cada nivell (1 a 5), igual per a totes les habilitats. */
export const SKILL_PRICES = [40, 80, 130, 190, 260] as const;

/** Ull de Fotògraf: distància (m) a què el visor ressalta els llocs, per nivell. 0 = no ressalta. */
export const EYE_RANGE_M = [0, 50, 55, 60, 65, 70] as const;

/** Pols Ferm: part del balanceig que es treu amb els teleobjectius, per nivell (0,1 = −10 %). */
export const STEADY_HAND_REDUCTION = [0, 0.1, 0.2, 0.35, 0.45, 0.6] as const;

/** Hora Daurada: passos de llum (EV) que es poden afegir o treure al visor, per nivell. */
export const GOLDEN_RANGE_EV = [0, 1, 1.5, 2, 2.5, 3] as const;
/** Què obre cada nivell d'Hora Daurada, a més de la llum. */
const GOLDEN_UNLOCKS = ['', 'filtre de capvespre', 'pel·lícula analògica', 'blanc i negre', 'contrast nocturn', 'intensitat dels filtres'] as const;

/** Arxiver de Calella: bonificació de punts de cada foto entregada, per nivell (0,05 = +5 %). */
export const ARCHIVIST_BONUS = [0, 0.05, 0.1, 0.15, 0.2, 0.25] as const;

/** Ciclista Urbà: millores de la bici i el patinet per nivell (0,06 = +6 %). */
export const CYCLIST_ACCEL = [0, 0.06, 0.12, 0.18, 0.25, 0.3] as const;
export const CYCLIST_SPEED = [0, 0.02, 0.04, 0.06, 0.08, 0.1] as const;
export const CYCLIST_GRIP = [0, 0.1, 0.2, 0.35, 0.5, 0.65] as const;
const pct = (v: number) => `+${Math.round(v * 100)} %`;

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
  {
    id: 'pols_ferm',
    name: 'Pols Ferm',
    description: 'A partir de 85 mm la imatge es mou amb la teva mà. Cada nivell ho calma, i aturar-te o ajupir-te també hi ajuda.',
    effect: (level) => (level === 0 ? 'Balanceig sencer' : `−${Math.round(STEADY_HAND_REDUCTION[level] * 100)} % de balanceig`),
  },
  {
    id: 'hora_daurada',
    name: 'Hora Daurada',
    description: 'Un dial de llum al visor va més enllà del límit de la càmera. Cada nivell obre també un filtre; amb filtre, la foto compta com a retocada.',
    effect: (level) => (level === 0 ? 'Sense dial' : `Llum ±${String(GOLDEN_RANGE_EV[level]).replace('.', ',')} EV i ${GOLDEN_UNLOCKS[level]}`),
  },
  {
    id: 'arxiver',
    name: 'Arxiver de Calella',
    description: 'L’Arxiu valora més les teves fotos. En disparar veus quants punts val cada una; els cobres en entregar-la.',
    effect: (level) => (level === 0 ? 'Sense bonificació' : `+${Math.round(ARCHIVIST_BONUS[level] * 100)} % de punts`),
  },
  {
    id: 'ciclista',
    name: 'Ciclista Urbà',
    description: 'La bici i el patinet arrenquen abans, corren una mica més i s’agafen millor als revolts. Es veu a Mobilitat.',
    effect: (level) =>
      level === 0
        ? 'Sense millora'
        : `${pct(CYCLIST_ACCEL[level])} acceleració, ${pct(CYCLIST_SPEED[level])} velocitat, ${pct(CYCLIST_GRIP[level])} adherència`,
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
  return { ok: true, message: `Habilitat millorada: ${info.name}, nivell ${level} · ${info.effect(level)}` };
}
