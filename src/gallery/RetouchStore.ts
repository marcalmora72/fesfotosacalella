/**
 * Retocs fets a la galeria. Van a part de les fotos: la captura original no es toca mai, i és la que
 * es lliura, puntua i compta per als encàrrecs. Aquí només hi ha els ajustos i la imatge retocada.
 */
import type { PhotoLabSettings } from '../PhotoLabSettings';
import { loadRecords, putRecord } from '../PhotoStore';

const LIST_KEY = 'fotofilm_calella_retocs_v1';

export interface RetouchResult {
  settings: PhotoLabSettings;
  dataUrl: string;
}
interface RetouchRecord extends RetouchResult {
  id: string;
}

export class RetouchStore {
  private readonly records = new Map<string, RetouchResult>();
  readonly ready: Promise<void> = loadRecords<RetouchRecord>(LIST_KEY).then((saved) => {
    for (const { id, ...result } of saved) if (!this.records.has(id)) this.records.set(id, result);
  });

  get(id: string): RetouchResult | undefined {
    return this.records.get(id);
  }

  /** Amb `null`, la foto torna a ser l'original. Diu si ha quedat desat al navegador. */
  set(id: string, result: RetouchResult | null): Promise<boolean> {
    if (result) this.records.set(id, result);
    else this.records.delete(id);
    return putRecord(LIST_KEY, id, result && ({ id, ...result } satisfies RetouchRecord));
  }
}
