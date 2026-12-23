import { APERTURE_STOPS, CAMERA_CAPS, equivalentFocalMm, filterStops } from '../CameraSystem';
import type { CameraTierId, GearCustomization, LensId } from '../types';

/** Configuració que es prova al taller, abans d'equipar-la. */
export interface CameraSetup {
  tier: CameraTierId;
  lens: LensId;
  gear: GearCustomization;
}

export interface WorkshopStat {
  label: string;
  value: string;
  /** Ompliment de la barra (0-1), amb el que es prova i amb el que es porta. */
  level: number;
  equipped: number;
  /** Diferència amb el que es porta, o buit si és igual. */
  delta: string;
  /** Encara no té cap efecte al joc: es mostra sense barra. */
  pending?: boolean;
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const REACH = { min: 12, max: 400 };
const reachLevel = (mm: number) => clamp01(Math.log(mm / REACH.min) / Math.log(REACH.max / REACH.min));
/** De f/16 (0) a f/1 (1), comptant els passos que es menja el filtre. */
const lightStops = (s: CameraSetup) => 8 - 2 * Math.log2(APERTURE_STOPS[0]) + filterStops(s.gear.opticalFilter);
const shutterDenominator = (s: CameraSetup) => Math.round(1 / CAMERA_CAPS[s.tier].shutterMinSec);

const decimal = (n: number) => String(n).replace('.', ',').replace('-', '−');
const signed = (n: number, unit = '') => (n === 0 ? '' : `${n > 0 ? '+' : ''}${decimal(n)}${unit}`);

/** Barres del taller. Tots els valors surten de les mateixes xifres que fa servir la càmera del joc. */
export function workshopStats(draft: CameraSetup, equipped: CameraSetup): WorkshopStat[] {
  const mm = equivalentFocalMm(draft.tier, draft.lens);
  const mmNow = equivalentFocalMm(equipped.tier, equipped.lens);
  const stops = filterStops(draft.gear.opticalFilter);
  const speed = shutterDenominator(draft);
  const speedNow = shutterDenominator(equipped);
  return [
    { label: 'Abast focal', value: `${mm} mm${mm === parseInt(draft.lens, 10) ? '' : ' eq.'}`, level: reachLevel(mm), equipped: reachLevel(mmNow), delta: signed(mm - mmNow) },
    {
      label: 'Lluminositat',
      value: `f/${decimal(APERTURE_STOPS[0])}${stops ? ` ${decimal(stops)} EV` : ''}`,
      level: clamp01(lightStops(draft) / 8),
      equipped: clamp01(lightStops(equipped) / 8),
      delta: signed(Math.round((stops - filterStops(equipped.gear.opticalFilter)) * 100) / 100),
    },
    { label: 'Estabilitat', value: 'En preparació', level: 0, equipped: 0, delta: '', pending: true },
    { label: 'Velocitat', value: `1/${speed} s`, level: clamp01(speed / 4000), equipped: clamp01(speedNow / 4000), delta: signed(speed - speedNow) },
  ];
}
