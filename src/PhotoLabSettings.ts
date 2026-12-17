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
  cropAspect: CropAspectRatio;
}

export const DEFAULT_LAB_SETTINGS: PhotoLabSettings = {
  exposureEv: 0,
  contrast: 0,
  saturation: 0,
  temperature: 0,
  sharpness: 0,
  filter: 'none',
  cropAspect: 'original',
};

