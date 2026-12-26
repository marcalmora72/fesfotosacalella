import type { PhotoMetadata } from './types';

/**
 * Magatzem persistent de captures reals (IndexedDB).
 *
 * Les captures PNG del llenç WebGL pesen diversos MB en base64 (sobretot als mòbils amb
 * devicePixelRatio alt), i el LocalStorage (~5 MB) s'omplia amb la primera o segona foto:
 * l'error s'ignorava i les fotos desapareixien en recarregar. IndexedDB no té aquest límit
 * pràctic. Si el navegador no el permet (mode privat antic), es fa servir LocalStorage.
 *
 * Cada foto té el seu registre («llista/id») i la llista només en guarda l'ordre. Desades totes juntes,
 * el navegador en rebutjava el desat a partir d'uns 130 MB (48 fotos de 3 MB) i cada dispar les reescrivia
 * totes. Les partides antigues, amb la llista sencera en un sol registre, es passen al format nou en desar.
 */
const DB_NAME = 'fotofilm_calella_3d';
const DB_VERSION = 1;
const STORE = 'photo_lists';

/** Ordre d'una llista; les fotos són als registres «llista/id». */
interface PhotoOrder {
  ids: string[];
}

const photoKey = (listKey: string, id: string): string => `${listKey}/${id}`;
const photoRange = (listKey: string): IDBKeyRange => IDBKeyRange.bound(`${listKey}/`, `${listKey}/\uffff`);

function isPhotoOrder(v: unknown): v is PhotoOrder {
  return typeof v === 'object' && v !== null && Array.isArray((v as PhotoOrder).ids);
}

let dbPromise: Promise<IDBDatabase | null> | null = null;

function openDb(): Promise<IDBDatabase | null> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve) => {
    try {
      if (typeof indexedDB === 'undefined') {
        resolve(null);
        return;
      }
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return dbPromise;
}

export async function loadPhotoList(key: string): Promise<PhotoMetadata[]> {
  const db = await openDb();
  if (db) {
    const fromDb = await new Promise<PhotoMetadata[] | null>((resolve) => {
      try {
        const tx = db.transaction(STORE, 'readonly');
        const store = tx.objectStore(STORE);
        const req = store.get(key);
        req.onerror = () => resolve(null);
        req.onsuccess = () => {
          const saved: unknown = req.result;
          if (Array.isArray(saved)) return resolve(saved as PhotoMetadata[]); // format antic
          if (!isPhotoOrder(saved)) return resolve(null);
          // Totes les peticions alhora: d'una en una, cadascuna esperaria un fotograma del joc
          const photos = saved.ids.map((id) => store.get(photoKey(key, id)));
          tx.oncomplete = () => resolve(photos.flatMap((r) => (r.result as PhotoMetadata | undefined) ?? []));
          tx.onabort = () => resolve(null);
        };
      } catch {
        resolve(null);
      }
    });
    if (fromDb) return fromDb;
  }
  // Migració / alternativa: dades antigues guardades al LocalStorage.
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as PhotoMetadata[]) : [];
  } catch {
    return [];
  }
}

/** Tots els registres solts d'una llista (sense ordre). */
export async function loadRecords<T>(listKey: string): Promise<T[]> {
  const db = await openDb();
  if (!db) return [];
  return new Promise((resolve) => {
    try {
      const req = db.transaction(STORE, 'readonly').objectStore(STORE).getAll(photoRange(listKey));
      req.onsuccess = () => resolve(req.result as T[]);
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

/** Desa un registre solt, o l'esborra si `value` és nul. Diu si s'ha pogut fer. */
export async function putRecord(listKey: string, id: string, value: unknown): Promise<boolean> {
  const db = await openDb();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE, 'readwrite');
      if (value === null) tx.objectStore(STORE).delete(photoKey(listKey, id));
      else tx.objectStore(STORE).put(value, photoKey(listKey, id));
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
      tx.onabort = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

export async function savePhotoList(key: string, photos: PhotoMetadata[]): Promise<boolean> {
  const db = await openDb();
  if (db) {
    const ok = await new Promise<boolean>((resolve) => {
      try {
        const tx = db.transaction(STORE, 'readwrite');
        const store = tx.objectStore(STORE);
        const existing = store.getAllKeys(photoRange(key));
        existing.onsuccess = () => {
          const saved = new Set(existing.result as string[]);
          const wanted = new Set(photos.map((p) => photoKey(key, p.id)));
          // Una foto desada ja no canvia: només s'escriuen les noves i s'esborren les que ja no hi són
          for (const p of photos) if (!saved.has(photoKey(key, p.id))) store.put(p, photoKey(key, p.id));
          for (const k of saved) if (!wanted.has(k)) store.delete(k);
          store.put({ ids: photos.map((p) => p.id) } satisfies PhotoOrder, key);
        };
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => resolve(false);
        tx.onabort = () => resolve(false);
      } catch {
        resolve(false);
      }
    });
    if (ok) {
      // Les dades ja són a IndexedDB: allibera la còpia antiga del LocalStorage.
      try {
        localStorage.removeItem(key);
      } catch {
        /* sense LocalStorage */
      }
      return true;
    }
  }
  try {
    localStorage.setItem(key, JSON.stringify(photos));
    return true;
  } catch (err) {
    console.warn(`[PhotoStore] No s'han pogut desar les fotos (${key}):`, err);
    return false;
  }
}
