import type { CarriletTransition } from '../CarriletSystem';

/**
 * Fos a negre de pantalla completa per a transicions curtes (viatge en Carrilet).
 * Mostra un rètol opcional al mig mentre la pantalla és negra.
 */
export class ScreenFade implements CarriletTransition {
  private readonly el: HTMLDivElement;
  private readonly label: HTMLDivElement;
  private readonly durationMs: number;
  private readonly holdMs: number;

  constructor(durationMs = 280, holdMs = 140) {
    this.durationMs = durationMs;
    this.holdMs = holdMs;
    this.el = document.createElement('div');
    this.el.id = 'screen-fade';
    this.el.style.cssText = `position:fixed;inset:0;background:#05070d;opacity:0;pointer-events:none;z-index:80;transition:opacity ${durationMs}ms ease;display:flex;align-items:center;justify-content:center;`;
    this.label = document.createElement('div');
    this.label.style.cssText =
      'color:#fde68a;font:600 15px/1.4 system-ui,sans-serif;letter-spacing:0.04em;text-align:center;padding:0 24px;text-shadow:0 2px 8px rgba(0,0,0,0.6);';
    this.el.appendChild(this.label);
    document.body.appendChild(this.el);
  }

  /** Hi ha un fos en marxa (viatge, entrada a la botiga…). */
  isActive(): boolean {
    return this.el.style.pointerEvents === 'auto';
  }

  setLabel(text: string): void {
    this.label.textContent = text;
  }

  async fadeOut(): Promise<void> {
    this.el.style.pointerEvents = 'auto';
    this.el.style.opacity = '1';
    await wait(this.durationMs + this.holdMs);
  }

  async fadeIn(): Promise<void> {
    // Un fotograma perquè l'escena es redibuixi ja al destí abans de tornar-la a mostrar
    await new Promise<void>((r) => requestAnimationFrame(() => r()));
    this.el.style.opacity = '0';
    await wait(this.durationMs);
    this.el.style.pointerEvents = 'none';
    this.label.textContent = '';
  }
}

function wait(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}
