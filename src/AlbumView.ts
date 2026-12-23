import * as THREE from 'three';
import type { PhotoMetadata } from './types';
import { loadPhotoList, savePhotoList } from './PhotoStore';

const STORAGE_KEY = 'fotofilm_calella_album_v1';
const MAX_ALBUM_PHOTOS = 200;

export class AlbumView {
  private photos: PhotoMetadata[] = [];
  /** Es resol quan l'àlbum desat (IndexedDB) ja s'ha carregat. */
  readonly ready: Promise<void>;

  constructor() {
    this.ready = this.loadFromStorage();
  }

  addPhoto(photo: PhotoMetadata): void {
    this.photos = this.photos.filter((p) => p.id !== photo.id);
    this.photos.unshift(photo);
    this.saveToStorage();
  }

  getPhotos(): PhotoMetadata[] {
    return this.photos;
  }

  /**
   * Descarrega la captura real en PNG amb opció de marc postal de Foto-Film Calella.
   */
  async downloadPostcard(photo: PhotoMetadata): Promise<void> {
    const img = await this.loadImage(photo.dataUrl);
    const pad = 32;
    const footerH = 74;

    const canvas = document.createElement('canvas');
    canvas.width = img.width + pad * 2;
    canvas.height = img.height + pad + footerH;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, pad, pad);

    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 20px system-ui, sans-serif';
    ctx.fillText(`Foto-Film Calella · ${photo.locationName}`, pad, img.height + pad + 34);

    ctx.fillStyle = '#475569';
    ctx.font = '14px system-ui, sans-serif';
    const tag = `${photo.isEdited ? 'Retocada' : 'Original'}${photo.selfie ? ' · 🤳 Selfie' : ''}`;
    ctx.fillText(
      `${photo.cameraTier} · ${photo.lens} · ${photo.timeOfDay}/${photo.weather} · ${tag}`,
      pad,
      img.height + pad + 58
    );

    const link = document.createElement('a');
    link.download = `calella-${photo.locationId ?? 'carrers'}-${photo.id}.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
  }

  /**
   * Compartició directa des del navegador mòbil (Web Share API).
   */
  async sharePhoto(photo: PhotoMetadata): Promise<boolean> {
    if (!navigator.share) return false;
    try {
      const res = await fetch(photo.dataUrl);
      const blob = await res.blob();
      const file = new File([blob], `fotofilm-calella-${photo.id}.png`, { type: 'image/png' });
      await navigator.share({
        title: `Foto-Film Calella: ${photo.locationName}`,
        text: `Captura real a Calella 3D (${photo.lens}, ${photo.isEdited ? 'Retocada' : 'Original'})`,
        files: [file],
      });
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Viatge ràpid (Photo Fast Travel): retorna la posició i orientació exacta de la foto.
   */
  getFastTravelTarget(photo: PhotoMetadata): { position: THREE.Vector3; yawRad: number } {
    return {
      position: new THREE.Vector3(photo.cameraPosition.x, photo.cameraPosition.y, photo.cameraPosition.z),
      yawRad: photo.cameraRotationY,
    };
  }

  private loadImage(src: string): Promise<HTMLImageElement> {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = src;
    });
  }

  private async loadFromStorage(): Promise<void> {
    const stored = await loadPhotoList(STORAGE_KEY);
    // Conserva les fotos afegides abans que acabés la càrrega asíncrona.
    const ids = new Set(this.photos.map((p) => p.id));
    this.photos = [...this.photos, ...stored.filter((p) => !ids.has(p.id))];
  }

  private saveToStorage(): void {
    void this.ready.then(() => savePhotoList(STORAGE_KEY, this.photos.slice(0, MAX_ALBUM_PHOTOS)));
  }
}
