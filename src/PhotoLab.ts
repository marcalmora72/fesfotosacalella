import type { PhotoMetadata } from './types';
import { filterMatrix, type CropAspectRatio, type PhotoLabSettings } from './PhotoLabSettings';

export * from './PhotoLabSettings';

export class PhotoLab {
  /**
   * Comprova si s'ha aplicat cap retoc respecte a la fotografia original.
   * Si és false, la foto manté l'etiqueta «Original» i el multiplicador superior de punts.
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

    const canvas = this.render(await this.loadImage(original.dataUrl), settings);
    return {
      ...original,
      dataUrl: canvas.toDataURL('image/png', 0.94),
      isEdited: true,
    };
  }

  /**
   * Revela la foto en un llenç: retall, color, filtre i nitidesa. Amb `maxSide`, surt reduïda (vista prèvia).
   */
  render(img: HTMLImageElement, settings: PhotoLabSettings, maxSide = Infinity): HTMLCanvasElement {
    const crop = this.computeCropRect(img.naturalWidth, img.naturalHeight, settings);
    const scale = Math.min(1, maxSide / Math.max(crop.w, crop.h));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(crop.w * scale));
    canvas.height = Math.max(1, Math.round(crop.h * scale));
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) {
      throw new Error('No s’ha pogut inicialitzar el context 2D del laboratori digital.');
    }
    ctx.drawImage(img, crop.x, crop.y, crop.w, crop.h, 0, 0, canvas.width, canvas.height);

    const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    this.applyPixelAdjustments(imageData.data, settings);
    if (settings.sharpness > 1) {
      this.applySharpen(imageData, canvas.width, canvas.height, settings.sharpness / 100);
    }
    ctx.putImageData(imageData, 0, 0);
    return canvas;
  }

  /** Part de la foto que queda dins del retall, en píxels de la foto. */
  computeCropRect(
    srcW: number,
    srcH: number,
    settings: Pick<PhotoLabSettings, 'cropAspect' | 'cropX' | 'cropY'>
  ): { x: number; y: number; w: number; h: number } {
    const aspect = settings.cropAspect;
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
      x: Math.round((srcW - w) * settings.cropX),
      y: Math.round((srcH - h) * settings.cropY),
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
    const matrix = filterMatrix(settings.filter, settings.filterIntensity);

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
      if (settings.filter !== 'none') {
        const [mr, mg, mb] = matrix;
        const [r0, g0, b0] = [r, g, b];
        r = mr[0] * r0 + mr[1] * g0 + mr[2] * b0 + mr[3];
        g = mg[0] * r0 + mg[1] * g0 + mg[2] * b0 + mg[3];
        b = mb[0] * r0 + mb[1] * g0 + mb[2] * b0 + mb[3];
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

  loadImage(src: string): Promise<HTMLImageElement> {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = (err) => reject(err);
      img.src = src;
    });
  }
}
