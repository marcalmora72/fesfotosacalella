/**
 * On desa les fotos cada càmera i quantes n'hi caben, i el màxim que l'Associació accepta per entrega.
 * Són dos límits diferents (decisió de l'usuari, 23-12-2026). Lògica pura.
 */
import type { CameraTierId } from '../types';

/** Fotos que l'Associació FFC accepta, de moment, cada vegada que s'hi entrega. */
export const DELIVERY_LIMIT = 24;

export interface CameraStorage {
  /** El mòbil no porta carret ni targeta: el jugador només hi veu el límit d'entrega. */
  kind: 'phone' | 'card' | 'film';
  shots: number;
}

/**
 * Una càmera de pel·lícula hi aniria amb `film` i 24 o 36. Les captures són PNG d'1 a 3 MB que
 * ocupen memòria fins que es lliuren: abans d'apujar aquests valors, cal provar-ho en un mòbil.
 */
export const CAMERA_STORAGE: Record<CameraTierId, CameraStorage> = {
  mobil_basic: { kind: 'phone', shots: 48 },
  compacta_bridge: { kind: 'card', shots: 48 },
  reflex_4_3: { kind: 'card', shots: 64 },
  reflex_mirrorless: { kind: 'card', shots: 64 },
  reflex_medium_format: { kind: 'card', shots: 48 },
};

const FULL_TEXT: Record<CameraStorage['kind'], string> = {
  phone: 'Mòbil ple',
  card: 'Targeta plena',
  film: 'Carret ple',
};

export function storageFullText(camera: CameraTierId): string {
  return FULL_TEXT[CAMERA_STORAGE[camera].kind];
}

/** «Targeta de 64 disparos»; res amb el mòbil. */
export function storageSpec(camera: CameraTierId): string | null {
  const { kind, shots } = CAMERA_STORAGE[camera];
  return kind === 'phone' ? null : `${kind === 'film' ? 'Carret' : 'Targeta'} de ${shots} disparos`;
}

/** «3/24 per lliurar» o, si n'hi ha més de les que s'accepten d'un cop, «30 per lliurar». */
export function deliveryText(pending: number): string {
  return pending > DELIVERY_LIMIT ? `${pending} per lliurar` : `${pending}/${DELIVERY_LIMIT} per lliurar`;
}

/** Comptador de la càmera: els disparos que queden o, amb el mòbil, les fotos per lliurar. */
export function counterText(camera: CameraTierId, shotsLeft: number, pending: number): string {
  const { kind, shots } = CAMERA_STORAGE[camera];
  return kind === 'phone' ? deliveryText(pending) : `${shotsLeft}/${shots} disparos`;
}
