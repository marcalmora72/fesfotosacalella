/**
 * Mòduls de càrrega diferida (code-splitting amb `import()` dinàmic).
 *
 * Els panells que no calen per començar a caminar (Full del personatge, Quadern, reproductor
 * de música, laboratori, catàleg i interior de la botiga) viuen en fitxers JS a part. Així el
 * primer fitxer que baixa el navegador és més petit i el joc arrenca abans. Quan el jugador
 * ja és al carrer, `prefetchWhenIdle` els baixa en segon pla perquè obrir-los sigui instantani.
 */
export class Lazy<T> {
  /**
   * Avís global quan un mòdul no es pot baixar (sense xarxa o, sobretot, perquè s'ha publicat
   * una versió nova del joc i el fitxer antic ja no hi és). Abans només sortia a la consola i el
   * panell es quedava esperant per sempre.
   */
  static onLoadError: ((label: string, err: unknown) => void) | null = null;

  /** Temps màxim per baixar i crear el mòdul abans de donar-lo per fallit. */
  static timeoutMs = 20_000;

  private value: T | null = null;
  private pending: Promise<T> | null = null;
  private error: unknown = null;

  constructor(
    private readonly factory: () => Promise<T>,
    private readonly label = 'mòdul'
  ) {}

  /** El valor si ja s'ha carregat; si no, null (no dispara la càrrega). */
  get current(): T | null {
    return this.value;
  }

  /** L'últim error de càrrega (null si no n'hi ha hagut o si ja s'ha tornat a provar). */
  get lastError(): unknown {
    return this.error;
  }

  /** Carrega el mòdul (un sol cop) i el retorna. */
  load(): Promise<T> {
    if (this.value) return Promise.resolve(this.value);
    if (!this.pending) {
      this.error = null;
      // Si la baixada no acaba mai (xarxa penjada, versió vella a la memòria cau), no deixem el
      // panell esperant per sempre: passat el temps, compta com a error i es pot tornar a provar.
      let timer = 0;
      const timeout = new Promise<never>((_, reject) => {
        timer = window.setTimeout(() => reject(new Error(`temps esgotat carregant ${this.label}`)), Lazy.timeoutMs);
      });
      this.pending = Promise.race([this.factory(), timeout]).finally(() => window.clearTimeout(timer)).then(
        (v) => {
          this.value = v;
          return v;
        },
        (err: unknown) => {
          // Si falla (xarxa), deixem tornar-ho a provar el pròxim cop
          this.pending = null;
          this.error = err;
          throw err;
        }
      );
    }
    return this.pending;
  }

  /** Executa `fn` ara mateix si ja està carregat, o tan bon punt es carregui. */
  with(fn: (v: T) => void, onError?: (err: unknown) => void): void {
    if (this.value) {
      fn(this.value);
      return;
    }
    this.load().then(fn, (err: unknown) => {
      console.warn(`No s'ha pogut carregar ${this.label}:`, err);
      Lazy.onLoadError?.(this.label, err);
      onError?.(err);
    });
  }
}

/** Precàrrega en segon pla quan el navegador estigui desocupat (sense frenar el primer fotograma). */
export function prefetchWhenIdle(items: { load(): Promise<unknown> }[], delayMs = 2500): void {
  const run = (): void => {
    let i = 0;
    const next = (): void => {
      const item = items[i++];
      if (!item) return;
      item.load().catch(() => undefined).finally(() => idle(next));
    };
    next();
  };
  window.setTimeout(() => idle(run), delayMs);
}

function idle(fn: () => void): void {
  const ric = (window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }).requestIdleCallback;
  if (ric) ric(fn, { timeout: 3000 });
  else window.setTimeout(fn, 200);
}
