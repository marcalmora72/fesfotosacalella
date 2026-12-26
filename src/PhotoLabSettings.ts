/** Paràmetres del laboratori de revelat (fitxer petit perquè PhotoLab.ts es pugui baixar a part). */
export type PhotoFilterId =
  | 'none'
  | 'bw_classic'
  | 'analog_film'
  | 'night_contrast'
  | 'sunset_tone';

export type CropAspectRatio = 'original' | '1:1' | '3:2' | '2:3' | '16:9';

export interface PhotoLabSettings {
  exposureEv: number; // -2.0 .. +2.0
  contrast: number; // -50 .. +50
  saturation: number; // -100 .. +100
  temperature: number; // -50 (fred) .. +50 (càlid)
  sharpness: number; // 0 .. 100
  filter: PhotoFilterId;
  /** Força del filtre: 0 = no es nota, 1 = sencer. */
  filterIntensity: number;
  cropAspect: CropAspectRatio;
  /** On cau el retall dins de la foto: 0 = esquerra o dalt, 0,5 = centre, 1 = dreta o baix. */
  cropX: number;
  cropY: number;
}

/** Una fila per canal (R, G, B): pes de cada canal d'entrada i valor afegit (0-255). */
export type ColorMatrix = readonly (readonly [number, number, number, number])[];

const IDENTITY: ColorMatrix = [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0]];
const BW_ROW = [0.336, 0.6608, 0.1232, -15.36] as const;
const FILTER_MATRICES: Record<PhotoFilterId, ColorMatrix> = {
  none: IDENTITY,
  bw_classic: [BW_ROW, BW_ROW, BW_ROW],
  analog_film: [[1.04, 0, 0, 6], [0, 1.01, 0, 3], [0, 0, 0.94, 8]],
  night_contrast: [[1.18, 0, 0, -29.04], [0, 1.18, 0, -27.04], [0, 0, 1.22, -24.16]],
  sunset_tone: [[1.1, 0, 0, 10], [0, 1.02, 0, 2], [0, 0, 0.88, 0]],
};

/** Matriu del filtre, barrejada amb la imatge original segons la intensitat. */
export function filterMatrix(filter: PhotoFilterId, intensity: number): ColorMatrix {
  const mix = (row: number, i: number) => IDENTITY[row][i] + (FILTER_MATRICES[filter][row][i] - IDENTITY[row][i]) * intensity;
  return [0, 1, 2].map((row) => [mix(row, 0), mix(row, 1), mix(row, 2), mix(row, 3)] as const);
}

export const DEFAULT_LAB_SETTINGS: PhotoLabSettings = {
  exposureEv: 0,
  contrast: 0,
  saturation: 0,
  temperature: 0,
  sharpness: 0,
  filter: 'none',
  filterIntensity: 1,
  cropAspect: 'original',
  cropX: 0.5,
  cropY: 0.5,
};

