/**
 * Qualitat d'una foto: enquadrament i llum, cadascun de 0,6 (fallada) a 1,3 (excel·lent).
 * Una foto correcta (motiu centrat, enfocada i ben exposada) és a 1,0.
 *
 * Lògica pura. Les mesures es prenen en disparar (CameraSystem) i es desen amb la foto. Les
 * fotos d'abans d'aquesta mesura no en tenen i es valoren com a correctes: no perden punts.
 */
import type { CalellaLocation, PhotoMetadata, PhotoQualityReading } from './types';

export const QUALITY_TUNING = {
  min: 0.6,
  max: 1.3,
  /** Passos d'error que encara es veuen bé (igual que la zona verda de l'exposímetre). */
  exposureOkEv: 0.7,
  /** Passos d'error a partir dels quals la foto és cremada o negra. */
  exposureLostEv: 3,
  bonusSpecialHour: 0.15,
  bonusSpecialWeather: 0.15,
  penaltyWrongHour: 0.1,
  penaltyPhoneLowLight: 0.1,
  /** Posició horitzontal dels punts forts dels terços (0 = centre, 1 = vora del quadre). */
  thirdsX: 1 / 3,
  /** Marge al voltant del punt fort que encara compta del tot. */
  thirdsTolerance: 0.08,
  penaltyLens: 0.1,
  penaltyOutOfFocus: 0.4,
} as const;

export interface QualityFactor {
  multiplier: number;
  notes: string[];
}

const T = QUALITY_TUNING;
const clamp = (v: number) => Math.min(T.max, Math.max(T.min, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * Math.min(1, Math.max(0, t));

/** Del centre (1,0) al terç (1,3), i del terç a la vora (0,6). Simètric a banda i banda. */
function positionScore(reading: PhotoQualityReading): number {
  const x = Math.abs(reading.subjectX ?? 0);
  if (x > 1 || Math.abs(reading.subjectY ?? 0) > 1) return T.min;
  const inner = T.thirdsX - T.thirdsTolerance;
  const outer = T.thirdsX + T.thirdsTolerance;
  if (x <= inner) return lerp(1, T.max, x / inner);
  return lerp(T.max, T.min, (x - outer) / (1 - outer));
}

export function framingFactor(photo: PhotoMetadata, location: CalellaLocation | null): QualityFactor {
  const reading = photo.quality;
  if (!reading) return { multiplier: 1, notes: [] };
  const notes: string[] = [];
  let m = 1;
  // Un arbre o un ocell no té objectiu recomanat: només compta on és dins del quadre
  if ((location || photo.natureSubject) && reading.subjectX !== null) {
    m = positionScore(reading);
    if (m >= 1.2) notes.push('Motiu en un punt fort dels terços');
    else if (m < 0.9) notes.push('El motiu queda fora o massa a la vora del quadre');
    else notes.push('Motiu centrat: prova de posar-lo en un terç');
    if (location && !location.recommendedLenses.includes(photo.lens)) {
      m -= T.penaltyLens;
      notes.push(`Aquí va millor un objectiu de ${location.recommendedLenses.map((l) => l.replace('mm', ' mm')).join(' o ')}`);
    }
  }
  if (!reading.inFocus) {
    m -= T.penaltyOutOfFocus;
    notes.push('Desenfocada');
  }
  return { multiplier: clamp(m), notes };
}

export function lightFactor(photo: PhotoMetadata, location: CalellaLocation | null): QualityFactor {
  const reading = photo.quality;
  if (!reading) return { multiplier: 1, notes: [] };
  const notes: string[] = [];
  const error = Math.abs(reading.meterEv);
  const exposure = lerp(1, T.min, (error - T.exposureOkEv) / (T.exposureLostEv - T.exposureOkEv));
  if (error <= T.exposureOkEv) notes.push('Ben exposada');
  else {
    const steps = error.toFixed(1).replace('.', ',');
    notes.push(reading.meterEv > 0 ? `Massa clara (${steps} passos)` : `Massa fosca (${steps} passos)`);
  }

  let m = exposure;
  // Una hora o un temps especials només ajuden si l'exposició és bona.
  if (location && error <= T.exposureOkEv) {
    const goodHour = location.recommendedLight.includes(photo.timeOfDay);
    if (goodHour && photo.timeOfDay !== 'dia') {
      m += T.bonusSpecialHour;
      notes.push('Hora de llum especial per a aquest lloc');
    }
    if (location.recommendedWeather.includes(photo.weather) && photo.weather !== 'assolellat') {
      m += T.bonusSpecialWeather;
      notes.push('El temps afavoreix aquest lloc');
    }
  }
  if (location && !location.recommendedLight.includes(photo.timeOfDay)) {
    m -= T.penaltyWrongHour;
    notes.push('No és la millor hora per a aquest lloc');
  }
  const lowLight =
    photo.timeOfDay === 'nit' || photo.weather === 'plujos' || photo.weather === 'temporal_llevant';
  if (lowLight && photo.cameraTier === 'mobil_basic') {
    m -= T.penaltyPhoneLowLight;
    notes.push('Soroll del mòbil amb poca llum');
  }
  return { multiplier: clamp(m), notes };
}

/** Nota de 0 a 10: només enquadrament i llum. Una foto correcta en treu 5,7. */
export function qualityMark(framing: number, light: number): number {
  const range = 2 * (T.max - T.min);
  return Math.round(((framing + light - 2 * T.min) / range) * 100) / 10;
}
