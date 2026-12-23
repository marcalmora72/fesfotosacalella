/** Camp de visió vertical (graus) del passeig; el del visor depèn de l'objectiu. */
export const BASE_WALK_FOV = 50;

/**
 * Modes de desplaçament del jugador: a peu, corrent, patinet i bicicleta.
 *
 * Les velocitats segueixen l'escala del joc (caminar ja era 4,5 m/s perquè Calella
 * es pugui recórrer sense avorrir-se), però mantenen la proporció realista entre
 * modes: córrer ≈ 2× caminar, patinet ≈ 2,5× i bici ≈ 3×.
 * No és cap viatge ràpid: per a distàncies llargues hi ha el Carrilet.
 */
export type MobilityMode = 'a_peu' | 'corrent' | 'patinet' | 'bici';

export interface MobilityConfig {
  id: MobilityMode;
  icon: string;
  label: string;
  /** Text curt per al menú i el selector. */
  desc: string;
  /** Velocitat de creuer (m/s) amb W o el joystick a fons. */
  speed: number;
  /** Velocitat mantinguda amb Shift, quan s'acaba l'impuls. */
  sprintSpeed: number;
  /** Cert si és un vehicle (inèrcia, direcció amb A/D, cal baixar per fer fotos). */
  isVehicle: boolean;
  /** Acceleració i frenada (m/s²) dels vehicles. */
  accel: number;
  brake: number;
  /** Velocitat màxima marxa enrere (m/s). */
  reverseSpeed: number;
  /**
   * Radi mínim de gir (m) amb el manillar a fons i anant a poc a poc. Els vehicles
   * no giren sobre el seu eix: fer mitja volta vol dir traçar un semicercle d'aquest radi.
   */
  minTurnRadius: number;
  /**
   * Acceleració lateral màxima (m/s²) a les corbes. A més velocitat el radi de gir
   * creix (r = v² / a), com a la realitat: a tota velocitat no es pot girar en sec.
   */
  maxLateralAccel: number;
  /** Penalització de les pujades: velocitat de creuer = speed / (1 + climbPenalty · pendent). */
  climbPenalty: number;
  /** Resistència a rodolar (m/s²): rodes petites del patinet en tenen més. */
  rollingResistance: number;
  /** Desacceleració suau en deixar anar W (fregament i fre lleuger), m/s². */
  coastDecel: number;
  /**
   * Fre suau en deixar anar W, a sobre del fregament (m/s²). Sense això, el patinet rodava
   * 125 m i la bici 230 m sols, i als carrers estrets no hi havia manera d'aturar-se on tocava.
   * De baixada s'apaga, perquè el pendent continuï donant velocitat.
   */
  easeOff: number;
  /**
   * Radi (m) al qual tendeix un revolt sostingut: amb el manillar girat, el vehicle afluixa
   * fins a la velocitat a què pot traçar aquest radi amb l'adherència que té.
   */
  corneringRadius: number;
  /** Desacceleració (m/s²) amb què afluixa als revolts. */
  corneringBrake: number;
  /** Graus que s'obre el camp de visió a velocitat màxima. */
  fovBoost: number;
  /** Es pot saltar damunt del vehicle (monopatí). */
  canJump?: boolean;
  /** Alçada extra dels peus del personatge (plataforma del patinet). */
  feetOffset: number;
  /** Alçada dels ulls respecte a terra. */
  eyeHeight: number;
  /** Distància de la càmera en tercera persona. */
  thirdPersonDistance: number;
}

export const MOBILITY_MODES: Record<MobilityMode, MobilityConfig> = {
  a_peu: {
    id: 'a_peu', icon: '🚶', label: 'A peu', desc: 'Shift per córrer',
    speed: 4.5, sprintSpeed: 8.5, isVehicle: false,
    accel: 0, brake: 0, reverseSpeed: 0,
    minTurnRadius: 0, maxLateralAccel: 0, climbPenalty: 0, rollingResistance: 0, coastDecel: 0,
    easeOff: 0, corneringRadius: 0, corneringBrake: 0, fovBoost: 0,
    feetOffset: 0, eyeHeight: 1.68, thirdPersonDistance: 3.0,
  },
  corrent: {
    id: 'corrent', icon: '🏃', label: 'Corrent', desc: 'Shift',
    speed: 8.5, sprintSpeed: 10.5, isVehicle: false,
    accel: 0, brake: 0, reverseSpeed: 0,
    minTurnRadius: 0, maxLateralAccel: 0, climbPenalty: 0, rollingResistance: 0, coastDecel: 0,
    easeOff: 0, corneringRadius: 0, corneringBrake: 0, fovBoost: 0,
    feetOffset: 0, eyeHeight: 1.66, thirdPersonDistance: 3.0,
  },
  patinet: {
    id: 'patinet', icon: '🛴', label: 'Patinet', desc: 'Impulsa\'t amb el peu · A/D per girar',
    speed: 16.5, sprintSpeed: 19.5, isVehicle: true,
    accel: 4.2, brake: 12, reverseSpeed: 1.6,
    minTurnRadius: 0.9, maxLateralAccel: 14, climbPenalty: 11, rollingResistance: 0.14, coastDecel: 0.55,
    easeOff: 3.2, corneringRadius: 4.5, corneringBrake: 10, fovBoost: 4,
    feetOffset: 0.12, eyeHeight: 1.8, thirdPersonDistance: 4.2,
  },
  bici: {
    id: 'bici', icon: '🚲', label: 'Bicicleta', desc: 'La més ràpida · A/D per girar',
    speed: 21, sprintSpeed: 25.5, isVehicle: true,
    accel: 5.0, brake: 12, reverseSpeed: 1.4,
    minTurnRadius: 1.3, maxLateralAccel: 12, climbPenalty: 6, rollingResistance: 0.08, coastDecel: 0.35,
    easeOff: 2.2, corneringRadius: 13, corneringBrake: 7, fovBoost: 8,
    feetOffset: 0, eyeHeight: 1.62, thirdPersonDistance: 4.6,
  },
};

/**
 * Impuls amb Shift damunt d'un vehicle: una empenta curta per sobre de la velocitat mantinguda.
 * Amb la tecla premuda es repeteix cada `sec + rechargeSec`.
 */
export const VEHICLE_IMPULSE = {
  sec: 1.4,
  rechargeSec: 3,
  /** Empenta (m/s²). */
  accel: 9,
  /** Velocitat màxima de l'impuls respecte a `sprintSpeed`. */
  topSpeed: 1.18,
  /** Graus extra de camp de visió. */
  fov: 5,
} as const;

/** Modes que es trien. Córrer no hi és: es fa anant a peu, amb Shift o el botó «Córrer» del mòbil. */
export const MOBILITY_ORDER: MobilityMode[] = ['a_peu', 'patinet', 'bici'];

export function nextMobilityMode(mode: MobilityMode): MobilityMode {
  const i = MOBILITY_ORDER.indexOf(mode);
  return MOBILITY_ORDER[(i + 1) % MOBILITY_ORDER.length];
}

export function formatKm(meters: number): string {
  return `${(meters / 1000).toLocaleString('ca-ES', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} km`;
}
