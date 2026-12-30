/**
 * Miniatures quadrades (1:1) de les fotos. Les captures són PNG grans i un mòbil no en pot descodificar
 * desenes alhora: es fan d'una en una, només quan entren a la vista, i es guarden mentre duri la partida.
 */
export type ThumbSize = 'small' | 'large';

const SIDE_PX: Record<ThumbSize, number> = { small: 320, large: 720 };
const JPEG_QUALITY = 0.86;

/** Marca d'una miniatura; la imatge hi arriba quan es crida `attach()`. */
export const thumbHtml = (id: string, alt: string, size: ThumbSize = 'small'): string =>
  `<img class="thumb-sq" data-thumb="${id}" data-thumb-size="${size}" alt="${alt}" />`;

/** Id de la miniatura de la còpia retocada d'una foto: l'original en té una altra. */
export const retouchedThumb = (photoId: string): string => `${photoId}#retoc`;

export class PhotoThumbs {
  private readonly urls = new Map<string, string>();
  private queue: Promise<void> = Promise.resolve();
  private readonly observer = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        this.observer.unobserve(e.target);
        this.enqueue(e.target as HTMLImageElement);
      }
    },
    { rootMargin: '200px' }
  );

  constructor(private readonly getSource: (id: string) => string | undefined) {}

  /** Omple les miniatures d'una pantalla acabada de pintar. */
  attach(root: HTMLElement): void {
    root.querySelectorAll<HTMLImageElement>('img[data-thumb]').forEach((img) => {
      const ready = this.urls.get(keyOf(img));
      if (ready) img.src = ready;
      else this.observer.observe(img);
    });
  }

  /** La imatge ha canviat: la miniatura s'ha de tornar a fer. */
  forget(id: string): void {
    for (const [key, url] of this.urls) {
      if (!key.startsWith(`${id}@`)) continue;
      URL.revokeObjectURL(url);
      this.urls.delete(key);
    }
  }

  private enqueue(img: HTMLImageElement): void {
    this.queue = this.queue.then(async () => {
      if (!img.isConnected) return; // la pantalla ja s'ha tornat a pintar o s'ha tancat
      const key = keyOf(img);
      const source = this.getSource(img.dataset.thumb!);
      if (!source) return;
      try {
        const url = this.urls.get(key) ?? (await makeSquare(source, SIDE_PX[img.dataset.thumbSize as ThumbSize]));
        this.urls.set(key, url);
        img.src = url;
      } catch (err) {
        console.warn('[PhotoThumbs] No s’ha pogut fer la miniatura.', err);
        img.src = source;
      }
    });
  }
}

const keyOf = (img: HTMLImageElement): string => `${img.dataset.thumb}@${img.dataset.thumbSize}`;

/** Quadrat del centre de la foto. */
async function makeSquare(source: string, maxSide: number): Promise<string> {
  const img = new Image();
  img.src = source;
  await img.decode();
  const crop = Math.min(img.naturalWidth, img.naturalHeight);
  const side = Math.min(maxSide, crop);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = side;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Sense context 2D');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, (img.naturalWidth - crop) / 2, (img.naturalHeight - crop) / 2, crop, crop, 0, 0, side, side);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', JPEG_QUALITY));
  if (!blob) throw new Error('Miniatura buida');
  return URL.createObjectURL(blob);
}
