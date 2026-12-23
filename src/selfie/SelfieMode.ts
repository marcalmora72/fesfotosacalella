/**
 * Selfie del Modo Foto: el mòbil es gira, el protagonista surt a la foto i el monument queda al fons.
 *
 * La càmera continua mirant cap on miraves: és el protagonista qui es posa davant, d'esquena al
 * monument. Aquí hi ha les poses, els valors ajustables i el càlcul (sense Three.js) de quina part
 * del quadre tapa el cos. La postura dels braços es fa a PhotographerModel i la posició a
 * PlayerController.
 */
import type { LensId, SelfiePoseId } from '../types';

export type SelfieSide = 'esquerra' | 'centre' | 'dreta';
type Vec3 = readonly [number, number, number];

export const SELFIE_TUNING = {
  /** Distància de la càmera a la cara (m): mòbil a la mà o recolzat per tenir les dues mans lliures. */
  handDistanceM: 0.85,
  proppedDistanceM: 1.75,
  /** Si hi ha una paret al darrere, el protagonista s'acosta fins aquí. */
  minDistanceM: 0.5,
  /** Espai que ocupa el cos darrere de la cara (m). */
  bodyDepthM: 0.3,
  /** On queda la cara dins del quadre (0 = centre, 1 = vora). */
  sideX: { esquerra: -0.44, centre: 0, dreta: 0.44 } as Record<SelfieSide, number>,
  handHeadY: -0.16,
  proppedHeadY: 0.12,
  /** Inclinació màxima de la càmera (rad): amb més, el cos es veuria des de dalt del cap. */
  maxPitchRad: 0.6,
  /** Rapidesa amb què es passa d'una posa o d'un costat a l'altre (1/s). */
  blendRate: 9,
  /** Mides del cos per saber què tapa (m). */
  headHalfWidthM: 0.16,
  headHalfHeightM: 0.2,
  bodyHalfWidthM: 0.27,
  /** Metres a banda i banda del centre de la façana que es miren per saber si el cos la tapa. */
  subjectSamplesM: [-6, -3, 0, 3, 6],
  /** Quants d'aquests punts han de quedar lliures perquè el monument compti com a motiu. */
  minFreeSamples: 3,
} as const;

/** La càmera de davant del mòbil només té un objectiu. */
export const SELFIE_LENS: LensId = '24mm';

/**
 * Objectiu d'un braç, en metres i vist des del protagonista: [cap enfora, amunt, endavant].
 * El mateix valor serveix per al braç dret i per a l'esquerre.
 */
export interface ArmTarget {
  hand: Vec3;
  elbow: Vec3;
  /** Cap on apunten els dits i cap on mira el palmell. */
  fingers: Vec3;
  palm: Vec3;
}

export interface BodyPose {
  id: string;
  /** Les dues mans fan el gest (al selfie, amb el mòbil recolzat). */
  propped: boolean;
  /** Boca de la posa. */
  mouth: 'somriure' | 'rialla';
  /** Ulls clucs de riure. */
  eyesClosed?: boolean;
  /** Quina mà fa el gest: la de la vora del quadre o la del costat del monument. */
  gestureArm: 'fora' | 'dins';
  /** Inclinació del cap cap al centre del quadre (graus). */
  headTiltDeg: number;
  /** Braç que fa el gest (i els dos, si el mòbil està recolzat), segons el temps en segons. */
  arm: (t: number) => ArmTarget;
  /** L'altre braç, si fa una cosa diferent (tocar la guitarra). Sense això, cau al costat. */
  otherArm?: (t: number) => ArmTarget;
}

export interface SelfiePose extends BodyPose {
  id: SelfiePoseId;
  icon: string;
  label: string;
  /** Quant s'acosta la cara al centre perquè el gest hi càpiga (1 = gens). */
  sideScale?: number;
}

/** Braç caigut al costat del cos. */
export const RELAXED_ARM: ArmTarget = {
  hand: [0.3, 0.92, 0.05],
  elbow: [0.45, 1.12, -0.25],
  fingers: [0, -1, 0.1],
  palm: [-1, 0, 0],
};

export const SELFIE_POSES: readonly SelfiePose[] = [
  {
    id: 'somriure',
    icon: '😊',
    label: 'Somriure',
    propped: false,
    mouth: 'somriure',
    gestureArm: 'fora',
    headTiltDeg: 7,
    arm: () => RELAXED_ARM,
  },
  {
    id: 'saludar',
    sideScale: 0.7,
    icon: '👋',
    label: 'Saludar',
    propped: false,
    mouth: 'rialla',
    gestureArm: 'fora',
    headTiltDeg: 3,
    arm: (t) => {
      const s = Math.sin(t * 7);
      return {
        hand: [0.29 + 0.03 * s, 1.6, 0.14],
        elbow: [0.5, 1.0, 0.1],
        fingers: [0.35 * s, 1, 0],
        palm: [0, 0, 1],
      };
    },
  },
  {
    id: 'aplaudir',
    icon: '👏',
    label: 'Aplaudir',
    propped: true,
    mouth: 'rialla',
    eyesClosed: true,
    gestureArm: 'fora',
    headTiltDeg: 3,
    arm: (t) => {
      const open = 0.5 + 0.5 * Math.cos(t * 13);
      return {
        hand: [0.03 + 0.11 * open, 1.26, 0.3],
        elbow: [0.5, 1.0, 0.02],
        fingers: [-0.1, 0.9, 0.55],
        palm: [-1, 0, 0],
      };
    },
  },
  {
    id: 'assenyalar',
    icon: '👉',
    label: 'Assenyalar',
    propped: false,
    mouth: 'somriure',
    gestureArm: 'dins',
    headTiltDeg: -4,
    arm: (t) => ({
      hand: [0.73, 1.52 + 0.012 * Math.sin(t * 3), -0.04],
      elbow: [0.45, 1.1, -0.1],
      fingers: [1, 0.2, -0.15],
      palm: [0, 0.3, 1],
    }),
  },
];

/** Poses dels vianants quan els enfoques. */
export const PASSERBY_POSES: readonly BodyPose[] = [
  SELFIE_POSES[1],
  {
    id: 'gerra',
    propped: true,
    mouth: 'somriure',
    gestureArm: 'fora',
    headTiltDeg: 5,
    arm: () => ({ hand: [0.2, 1.02, 0.1], elbow: [0.75, 1.2, -0.2], fingers: [-0.6, -0.35, 0.7], palm: [-0.7, 0, -0.6] }),
  },
];

export function selfiePose(id: SelfiePoseId): SelfiePose {
  return SELFIE_POSES.find((p) => p.id === id) ?? SELFIE_POSES[0];
}

const SIDE_ORDER: SelfieSide[] = ['esquerra', 'dreta', 'centre'];
export function nextSelfieSide(side: SelfieSide): SelfieSide {
  return SIDE_ORDER[(SIDE_ORDER.indexOf(side) + 1) % SIDE_ORDER.length];
}

/** El protagonista dins del quadre: posició de la cara (±1 = vora) i distància a la càmera. */
export interface BodyInFrame {
  headX: number;
  headY: number;
  distanceM: number;
  /** Mitja amplada i mitja alçada del quadre a 1 m de la càmera (m). */
  halfWidthPerM: number;
  halfHeightPerM: number;
}

/** El cos del protagonista tapa aquest punt del quadre? */
export function bodyCovers(b: BodyInFrame, x: number, y: number): boolean {
  const T = SELFIE_TUNING;
  const dx = Math.abs(x - b.headX) * b.halfWidthPerM * b.distanceM;
  const dy = (y - b.headY) * b.halfHeightPerM * b.distanceM;
  if ((dx / T.headHalfWidthM) ** 2 + (dy / T.headHalfHeightM) ** 2 <= 1) return true;
  return dy < -T.headHalfHeightM * 0.8 && dx <= T.bodyHalfWidthM;
}
