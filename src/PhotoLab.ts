import type { PhotoMetadata } from './types';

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

export class PhotoLab {
  /**
   * Comprova si s'ha aplicat cap retoc respecte a la fotografia original.
   * Si és false, la foto manté l'etiqueta «Original» i el multiplicador superior de tiquets.
   */
  static hasEdits(settings: PhotoLabSettings): boolean {
    return (
      Math.abs(settings.exposureEv) > 0.01 ||
      Math.abs(settings.contrast) > 0.5 ||
      Math.abs(settings.saturation) > 0.5 ||
      Math.abs(settings.temperature) > 0.5 ||
      settings.sharpness > 0.5 ||
      settings.filter !== 'none' ||
      settings.cropAspect !== 'original'
    );
  }

  /**
   * Aplica els ajustos de revelat digital, filtres i retall (cropping) sobre la captura real.
   */
  async processPhoto(
    original: PhotoMetadata,
    settings: PhotoLabSettings
  ): Promise<PhotoMetadata> {
    const edited = PhotoLab.hasEdits(settings);
    if (!edited) {
      return { ...original, isEdited: false };
    }

    const img = await this.loadImage(original.dataUrl);
    const cropRect = this.computeCropRect(img.width, img.height, settings.cropAspect);

    const canvas = document.createElement('canvas');
    canvas.width = cropRect.w;
    canvas.height = cropRect.h;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('No s’ha pogut inicialitzar el context 2D del laboratori digital.');
    }

    ctx.drawImage(
      img,
      cropRect.x,
      cropRect.y,
      cropRect.w,
      cropRect.h,
      0,
      0,
      cropRect.w,
      cropRect.h
    );

    const imageData = ctx.getImageData(0, 0, cropRect.w, cropRect.h);
    this.applyPixelAdjustments(imageData.data, settings);

    if (settings.sharpness > 1) {
      this.applySharpen(imageData, cropRect.w, cropRect.h, settings.sharpness / 100);
    }

    ctx.putImageData(imageData, 0, 0);

    return {
      ...original,
      dataUrl: canvas.toDataURL('image/png', 0.94),
      isEdited: true,
    };
  }

  private computeCropRect(
    srcW: number,
    srcH: number,
    aspect: CropAspectRatio
  ): { x: number; y: number; w: number; h: number } {
    if (aspect === 'original') {
      return { x: 0, y: 0, w: srcW, h: srcH };
    }

    const ratioMap: Record<Exclude<CropAspectRatio, 'original'>, number> = {
      '1:1': 1,
      '3:2': 3 / 2,
      '2:3': 2 / 3,
      '16:9': 16 / 9,
    };

    const targetRatio = ratioMap[aspect];
    const srcRatio = srcW / srcH;

    let w = srcW;
    let h = srcH;
    if (srcRatio > targetRatio) {
      w = Math.round(srcH * targetRatio);
    } else {
      h = Math.round(srcW / targetRatio);
    }

    return {
      x: Math.round((srcW - w) / 2),
      y: Math.round((srcH - h) / 2),
      w,
      h,
    };
  }

  private applyPixelAdjustments(data: Uint8ClampedArray, settings: PhotoLabSettings): void {
    const exposureMult = Math.pow(2, settings.exposureEv);
    const contrastFactor =
      (259 * (settings.contrast + 255)) / (255 * (259 - settings.contrast));
    const satFactor = 1 + settings.saturation / 100;
    const tempShift = settings.temperature * 0.65;

    for (let i = 0; i < data.length; i += 4) {
      let r = data[i];
      let g = data[i + 1];
      let b = data[i + 2];

      // 1. Exposició i temperatura de color
      r = r * exposureMult + tempShift;
      g = g * exposureMult;
      b = b * exposureMult - tempShift;

      // 2. Contrast
      r = contrastFactor * (r - 128) + 128;
      g = contrastFactor * (g - 128) + 128;
      b = contrastFactor * (b - 128) + 128;

      // 3. Saturació
      const luma = 0.299 * r + 0.587 * g + 0.114 * b;
      r = luma + (r - luma) * satFactor;
      g = luma + (g - luma) * satFactor;
      b = luma + (b - luma) * satFactor;

      // 4. Filtres predefinits
      if (settings.filter === 'bw_classic') {
        const bw = 0.3 * r + 0.59 * g + 0.11 * b;
        const bwContrast = 1.12 * (bw - 128) + 128;
        r = bwContrast;
        g = bwContrast;
        b = bwContrast;
      } else if (settings.filter === 'analog_film') {
        r = r * 1.04 + 6;
        g = g * 1.01 + 3;
        b = b * 0.94 + 8;
      } else if (settings.filter === 'night_contrast') {
        r = 1.18 * (r - 128) + 122;
        g = 1.18 * (g - 128) + 124;
        b = 1.22 * (b - 128) + 132;
      } else if (settings.filter === 'sunset_tone') {
        r = r * 1.1 + 10;
        g = g * 1.02 + 2;
        b = b * 0.88;
      }

      data[i] = this.clampByte(r);
      data[i + 1] = this.clampByte(g);
      data[i + 2] = this.clampByte(b);
    }
  }

  private applySharpen(
    imageData: ImageData,
    width: number,
    height: number,
    amount: number
  ): void {
    const src = new Uint8ClampedArray(imageData.data);
    const dst = imageData.data;
    const strength = amount * 0.65;

    for (let y = 1; y < height - 1; y++) {
      for (let x = 1; x < width - 1; x++) {
        const idx = (y * width + x) * 4;
        for (let c = 0; c < 3; c++) {
          const center = src[idx + c];
          const neighbors =
            (src[idx - 4 + c] +
              src[idx + 4 + c] +
              src[idx - width * 4 + c] +
              src[idx + width * 4 + c]) *
            0.25;
          const sharpened = center + (center - neighbors) * strength;
          dst[idx + c] = this.clampByte(sharpened);
        }
      }
    }
  }

  private clampByte(value: number): number {
    return value < 0 ? 0 : value > 255 ? 255 : Math.round(value);
  }

  private loadImage(src: string): Promise<HTMLImageElement> {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = (err) => reject(err);
      img.src = src;
    });
  }
}
