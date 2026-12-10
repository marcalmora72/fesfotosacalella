import type { PhotoMetadata } from './types';

/**
 * Magatzem persistent de captures reals (IndexedDB).
 *
 * Les captures PNG del llenç WebGL pesen diversos MB en base64 (sobretot als mòbils amb
 * devicePixelRatio alt), i el LocalStorage (~5 MB) s'omplia amb la primera o segona foto:
 * l'error s'ignorava i les fotos desapareixien en recarregar. IndexedDB no té aquest límit
 * pràctic. Si el navegador no el permet (mode privat antic), es fa servir LocalStorage.
 */
const DB_NAME = 'fotofilm_calella_3d';
const DB_VERSION = 1;
const STORE = 'photo_lists';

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
        const req = db.transaction(STORE, 'readonly').objectStore(STORE).get(key);
        req.onsuccess = () => resolve(Array.isArray(req.result) ? (req.result as PhotoMetadata[]) : null);
        req.onerror = () => resolve(null);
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

export async function savePhotoList(key: string, photos: PhotoMetadata[]): Promise<boolean> {
  const db = await openDb();
  if (db) {
    const ok = await new Promise<boolean>((resolve) => {
      try {
        const tx = db.transaction(STORE, 'readwrite');
        tx.objectStore(STORE).put(photos, key);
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
