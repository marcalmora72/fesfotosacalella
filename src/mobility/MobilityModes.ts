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
  /** Velocitat amb Maj (esprint / pedalar fort). */
  sprintSpeed: number;
  /** Cert si és un vehicle (inèrcia, direcció amb A/D, cal baixar per fer fotos). */
  isVehicle: boolean;
  /** Acceleració i frenada (m/s²) dels vehicles. */
  accel: number;
  brake: number;
  /** Velocitat màxima marxa enrere (m/s). */
  reverseSpeed: number;
  /** Gir màxim amb A/D (rad/s). */
  turnRate: number;
  /** Alçada extra dels peus del personatge (plataforma del patinet). */
  feetOffset: number;
  /** Alçada dels ulls respecte a terra. */
  eyeHeight: number;
  /** Distància de la càmera en tercera persona. */
  thirdPersonDistance: number;
}

export const MOBILITY_MODES: Record<MobilityMode, MobilityConfig> = {
  a_peu: {
    id: 'a_peu', icon: '🚶', label: 'A peu', desc: 'Caminar (Maj per córrer)',
    speed: 4.5, sprintSpeed: 8.5, isVehicle: false,
    accel: 0, brake: 0, reverseSpeed: 0, turnRate: 0,
    feetOffset: 0, eyeHeight: 1.68, thirdPersonDistance: 3.6,
  },
  corrent: {
    id: 'corrent', icon: '🏃', label: 'Corrent', desc: 'Córrer sense prémer Maj',
    speed: 8.5, sprintSpeed: 10.5, isVehicle: false,
    accel: 0, brake: 0, reverseSpeed: 0, turnRate: 0,
    feetOffset: 0, eyeHeight: 1.66, thirdPersonDistance: 3.8,
  },
  patinet: {
    id: 'patinet', icon: '🛴', label: 'Patinet', desc: 'Impulsa\'t amb el peu · A/D per girar',
    speed: 11, sprintSpeed: 13, isVehicle: true,
    accel: 4.2, brake: 7.5, reverseSpeed: 1.6, turnRate: 2.1,
    feetOffset: 0.12, eyeHeight: 1.8, thirdPersonDistance: 4.2,
  },
  bici: {
    id: 'bici', icon: '🚲', label: 'Bicicleta', desc: 'La més ràpida · A/D per girar',
    speed: 14, sprintSpeed: 17, isVehicle: true,
    accel: 5.0, brake: 9.0, reverseSpeed: 1.4, turnRate: 1.8,
    feetOffset: 0, eyeHeight: 1.62, thirdPersonDistance: 4.6,
  },
};

export const MOBILITY_ORDER: MobilityMode[] = ['a_peu', 'corrent', 'patinet', 'bici'];

export function nextMobilityMode(mode: MobilityMode): MobilityMode {
  const i = MOBILITY_ORDER.indexOf(mode);
  return MOBILITY_ORDER[(i + 1) % MOBILITY_ORDER.length];
}
