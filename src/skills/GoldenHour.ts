/** Hora Daurada: compensació ràpida de la llum i filtres que s'obren per nivell. Lògica pura. */
import { GOLDEN_RANGE_EV } from './SkillLogic';
import type { PhotoFilterId } from '../PhotoLabSettings';

const EV_STEP = 0.5;
export const FILTER_INTENSITIES = [0.25, 0.5, 0.75, 1] as const;
/** Nivell a partir del qual la intensitat dels filtres es pot regular. */
const INTENSITY_LEVEL = 5;

/** Filtres en l'ordre del dial, amb el nivell que els obre. */
export const GOLDEN_FILTERS: readonly { id: PhotoFilterId; label: string; short: string; level: number }[] = [
  { id: 'none', label: 'Cap', short: 'Cap', level: 0 },
  { id: 'sunset_tone', label: 'To de capvespre', short: 'Capvespre', level: 1 },
  { id: 'analog_film', label: 'Pel·lícula analògica', short: 'Analògica', level: 2 },
  { id: 'bw_classic', label: 'Blanc i negre', short: 'B i N', level: 3 },
  { id: 'night_contrast', label: 'Contrast nocturn', short: 'Nocturn', level: 4 },
];

export interface GoldenSetting {
  /** Passos de llum que s'afegeixen (o es treuen) a l'exposició de la càmera. */
  ev: number;
  filter: PhotoFilterId;
  intensity: number;
}
export const DEFAULT_GOLDEN: Readonly<GoldenSetting> = { ev: 0, filter: 'none', intensity: 1 };

export type GoldenDial = 'ev' | 'filter' | 'intensity';
export const GOLDEN_DIAL_NAMES: Record<GoldenDial, string> = { ev: 'Llum', filter: 'Filtre', intensity: 'Intensitat' };

/** Dials que es poden tocar en aquest nivell. */
export function goldenDials(level: number, s: GoldenSetting): GoldenDial[] {
  if (level < 1) return [];
  return level >= INTENSITY_LEVEL && s.filter !== 'none' ? ['ev', 'filter', 'intensity'] : ['ev', 'filter'];
}

/** Treu el que el nivell no permet. */
export function clampGolden(s: GoldenSetting, level: number): GoldenSetting {
  const range = GOLDEN_RANGE_EV[level];
  const isOpen = GOLDEN_FILTERS.some((f) => f.id === s.filter && f.level <= level);
  return {
    ev: Math.min(range, Math.max(-range, s.ev)),
    filter: isOpen ? s.filter : 'none',
    intensity: level >= INTENSITY_LEVEL ? s.intensity : 1,
  };
}

const neighbour = <T>(list: readonly T[], at: number, dir: 1 | -1): T => list[Math.min(list.length - 1, Math.max(0, at + dir))];

/** Un pas del dial. Al límit, es queda igual. */
export function stepGolden(s: GoldenSetting, level: number, dial: GoldenDial, dir: 1 | -1): GoldenSetting {
  if (dial === 'ev') return clampGolden({ ...s, ev: s.ev + dir * EV_STEP }, level);
  if (dial === 'intensity') {
    return { ...s, intensity: neighbour(FILTER_INTENSITIES, FILTER_INTENSITIES.findIndex((v) => v === s.intensity), dir) };
  }
  const open = GOLDEN_FILTERS.filter((f) => f.level <= level);
  return { ...s, filter: neighbour(open, open.findIndex((f) => f.id === s.filter), dir).id };
}

/** `short`: per al dial, on el nom sencer del filtre no hi cap. */
export function formatGolden(s: GoldenSetting, dial: GoldenDial, short = false): string {
  if (dial === 'ev') return `${s.ev > 0 ? '+' : s.ev < 0 ? '−' : '±'}${Math.abs(s.ev).toFixed(1).replace('.', ',')} EV`;
  if (dial === 'intensity') return `${Math.round(s.intensity * 100)} %`;
  const filter = GOLDEN_FILTERS.find((f) => f.id === s.filter);
  return (short ? filter?.short : filter?.label) ?? '';
}
