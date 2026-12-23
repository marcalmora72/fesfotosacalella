/**
 * Validació de les 16 pràctiques del Curs d'Enquadrament: lògica pura (sense DOM ni Three.js).
 *
 * Cada pràctica demana una o més fotos reals. Es comproven amb el que la càmera mesura en
 * disparar: posició del motiu, inclinació, alçada, horitzó i distàncies dins del quadre.
 * Les fotos d'abans d'aquesta mesura no serveixen per a les pràctiques que la necessiten.
 */
import type { CompositionReading, PhotoMetadata } from '../types';

export const COURSE_TUNING = {
  /** Motiu en un punt fort: distància horitzontal al centre (0) respecte de la vora (1). */
  thirdMin: 0.2,
  thirdMax: 0.5,
  centeredMax: 0.15,
  highPitchDeg: -12,
  lowPitchDeg: 8,
  /** Per sota d'aquesta alçada dels ulls, el personatge està ajupit. */
  crouchEyeM: 1.2,
  viewpointsApartM: 10,
  horizonTolerance: 0.15,
  landscapeM: 60,
  fillMaxM: 25,
  fillObjects: 0.8,
  frameNearM: 15,
  frameDepthRatio: 2.5,
  foregroundM: 6,
  backgroundM: 25,
  leadingCenterM: 25,
  leadingStep: 1.3,
  emptyFarM: 150,
  minimalEmpty: 0.7,
  tensionPitchDeg: 15,
  tensionNearM: 25,
  tensionObjects: 0.4,
} as const;

export type CoursePhoto = Pick<
  PhotoMetadata,
  'id' | 'locationId' | 'lens' | 'personCategory' | 'selfie' | 'cameraPosition' | 'quality' | 'composition'
>;

export interface CourseStep {
  label: string;
  check: (p: CoursePhoto) => boolean;
}

export interface CourseTask {
  steps: CourseStep[];
  /** Totes les fotos han de ser del mateix lloc. */
  sameSubject?: boolean;
  /** Distància mínima (m) entre els punts des d'on es fan les fotos. */
  minApartM?: number;
  /** Aclariment quan el joc encara no permet fer l'exercici tal com és al curs. */
  note?: string;
}

const T = COURSE_TUNING;

// ----------------------------------------------------------------------------- Mesures

/** Graella de 5×5 distàncies, de dalt a baix i d'esquerra a dreta (vegeu CompositionReading). */
export const GRID = 5;
const at = (c: CompositionReading, row: number, col: number): number => c.cells[row * GRID + col] ?? 0;
const isObject = (d: number) => d > 0;
const isEmpty = (d: number) => d === 0 || Math.abs(d) > T.emptyFarM;
const share = (cells: readonly number[], test: (d: number) => boolean) =>
  cells.length ? cells.filter(test).length / cells.length : 0;

const withComposition = (test: (c: CompositionReading, p: CoursePhoto) => boolean) => (p: CoursePhoto) =>
  !!p.composition && test(p.composition, p);

const hasPlace = (p: CoursePhoto) => !!p.locationId;
const subjectX = (p: CoursePhoto) => (p.locationId && p.quality?.subjectX != null ? Math.abs(p.quality.subjectX) : null);
const onThird = (p: CoursePhoto) => {
  const x = subjectX(p);
  return x !== null && x >= T.thirdMin && x <= T.thirdMax;
};
const centered = (p: CoursePhoto) => {
  const x = subjectX(p);
  return x !== null && x <= T.centeredMax;
};
const horizonAt = (y: number) =>
  withComposition(
    (c) =>
      c.horizonY !== null &&
      Math.abs(c.horizonY - y) <= T.horizonTolerance &&
      c.cells.some((d) => d === 0 || Math.abs(d) >= T.landscapeM)
  );

/** Hi ha alguna cosa a prop a banda i banda, i el centre queda força més lluny. */
const framedBySides = withComposition((c) => {
  const side = (col: number) => {
    const near = [0, 1, 2, 3, 4].map((r) => at(c, r, col)).filter((d) => isObject(d) && d <= T.frameNearM);
    return near.length >= 2 ? Math.max(...near) : null;
  };
  const left = side(0);
  const right = side(GRID - 1);
  if (left === null || right === null) return false;
  const center = at(c, 2, 2);
  return center === 0 || Math.abs(center) >= Math.max(left, right) * T.frameDepthRatio;
});

/** Una façana, barana o carrer que s'allunya de la vora cap al centre. */
const leadingLines = withComposition((c) => {
  const center = Math.abs(at(c, 2, 2)) || T.emptyFarM;
  if (center < T.leadingCenterM) return false;
  return [
    [0, 1],
    [GRID - 1, GRID - 2],
  ].some(([edgeCol, midCol]) => {
    const edge = at(c, 2, edgeCol);
    const mid = at(c, 2, midCol);
    return isObject(edge) && isObject(mid) && mid >= edge * T.leadingStep && center >= mid * T.leadingStep;
  });
});

// ----------------------------------------------------------------------------- Pràctiques

export const COURSE_TASKS: Readonly<Record<number, CourseTask>> = {
  1: {
    steps: [
      { label: 'Situa l’escena: un lloc amb 24 mm', check: (p) => hasPlace(p) && p.lens === '24mm' },
      { label: 'Presenta algú: una foto amb gent', check: (p) => p.personCategory !== 'cap' },
      { label: 'Tanca amb un detall de 50 mm', check: (p) => p.lens === '50mm' },
    ],
  },
  2: {
    sameSubject: true,
    minApartM: T.viewpointsApartM,
    steps: [
      { label: 'Una foto d’un lloc', check: hasPlace },
      { label: `El mateix lloc, des d’un punt a més de ${T.viewpointsApartM} m`, check: hasPlace },
    ],
    note: 'El visor encara no gira en vertical: de moment compares dos punts de vista.',
  },
  3: {
    steps: [
      {
        label: 'Un selfie amb un lloc al fons i tu a un costat (visor, tecla J)',
        check: (p) => !!p.selfie && hasPlace(p) && Math.abs(p.selfie.faceX) >= T.thirdMin,
      },
    ],
  },
  4: {
    steps: [{ label: 'Un lloc sense ningú a la foto', check: (p) => hasPlace(p) && p.personCategory === 'cap' && !p.selfie }],
  },
  5: {
    steps: [
      { label: 'Una foto mirant cap avall', check: withComposition((c) => c.pitchDeg <= T.highPitchDeg) },
      {
        label: 'Una foto ajupit i mirant amunt',
        check: withComposition((c) => c.eyeHeightM <= T.crouchEyeM && c.pitchDeg >= T.lowPitchDeg),
      },
    ],
  },
  6: { steps: [{ label: 'Un grup de tres persones o més', check: (p) => p.personCategory === 'grup' }] },
  7: {
    steps: [
      { label: 'El lloc en un terç i algú més a l’escena', check: (p) => onThird(p) && p.personCategory !== 'cap' },
    ],
  },
  8: {
    sameSubject: true,
    steps: [
      { label: 'Un lloc amb pla obert (24 mm)', check: (p) => hasPlace(p) && p.lens === '24mm' },
      { label: 'El mateix lloc amb pla tancat (50 mm)', check: (p) => hasPlace(p) && p.lens === '50mm' },
    ],
    note: 'El laboratori encara no té retalls: de moment reenquadres amb l’objectiu.',
  },
  9: {
    sameSubject: true,
    steps: [
      { label: 'Un lloc al centre del quadre', check: centered },
      { label: 'El mateix lloc en un terç', check: onThird },
    ],
  },
  10: { steps: [{ label: 'Elements a prop a banda i banda, i el fons lluny', check: framedBySides }] },
  11: {
    steps: [
      {
        label: 'Una façana o un detall que ompli tot el quadre',
        check: withComposition(
          (c) =>
            c.cells.every((d) => d !== 0 && Math.abs(d) <= T.fillMaxM) && share(c.cells, isObject) >= T.fillObjects
        ),
      },
    ],
  },
  12: {
    steps: [
      {
        label: `Alguna cosa a menys de ${T.foregroundM} m i un fons llunyà`,
        check: withComposition(
          (c) => c.cells.some((d) => isObject(d) && d <= T.foregroundM) && c.cells.some((d) => d >= T.backgroundM)
        ),
      },
    ],
  },
  13: {
    steps: [
      { label: 'Horitzó al centre', check: horizonAt(0) },
      { label: 'Horitzó al terç inferior', check: horizonAt(-1 / 3) },
      { label: 'Horitzó al terç superior', check: horizonAt(1 / 3) },
    ],
  },
  14: { steps: [{ label: 'Un carrer o una façana que fugi cap al centre', check: leadingLines }] },
  15: {
    steps: [
      {
        label: 'Un motiu petit amb un 70 % de cel o de buit',
        check: withComposition(
          (c) => share(c.cells, isEmpty) >= T.minimalEmpty && c.cells.some((d) => isObject(d) && !isEmpty(d))
        ),
      },
    ],
  },
  16: {
    steps: [
      {
        label: 'Un edifici a prop, mirant amunt perquè les línies fugin',
        check: withComposition(
          (c) =>
            c.pitchDeg >= T.tensionPitchDeg &&
            share(c.cells, isObject) >= T.tensionObjects &&
            c.cells.some((d) => isObject(d) && d <= T.tensionNearM)
        ),
      },
    ],
  },
};

// ----------------------------------------------------------------------------- Assignació

export interface CourseEvaluation {
  /** Foto que cobreix cada pas, o null si encara falta. */
  photoIds: (string | null)[];
  complete: boolean;
}

/** Prou per trobar una combinació vàlida sense recórrer tot l'àlbum. */
const MAX_CANDIDATES = 30;

/** Busca les fotos que cobreixen més passos. Cada foto només en pot cobrir un. */
export function evaluateTask(
  task: CourseTask,
  photos: readonly CoursePhoto[],
  usedIds: ReadonlySet<string> = new Set()
): CourseEvaluation {
  const candidates = task.steps.map((s) =>
    photos.filter((p) => !usedIds.has(p.id) && s.check(p)).slice(0, MAX_CANDIDATES)
  );
  const fits = (p: CoursePhoto, chosen: readonly (CoursePhoto | null)[]) =>
    chosen.every((o) => {
      if (!o) return true;
      if (o.id === p.id) return false;
      if (task.sameSubject && o.locationId !== p.locationId) return false;
      if (!task.minApartM) return true;
      return (
        Math.hypot(o.cameraPosition.x - p.cameraPosition.x, o.cameraPosition.z - p.cameraPosition.z) >= task.minApartM
      );
    });

  let best: (CoursePhoto | null)[] = task.steps.map(() => null);
  let bestCount = 0;
  const search = (step: number, chosen: (CoursePhoto | null)[], count: number): boolean => {
    if (count + (task.steps.length - step) <= bestCount) return false;
    if (step === task.steps.length) {
      best = chosen;
      bestCount = count;
      return count === task.steps.length;
    }
    for (const p of candidates[step]) {
      if (fits(p, chosen) && search(step + 1, [...chosen, p], count + 1)) return true;
    }
    return search(step + 1, [...chosen, null], count);
  };
  search(0, [], 0);
  return { photoIds: best.map((p) => p?.id ?? null), complete: bestCount === task.steps.length };
}
