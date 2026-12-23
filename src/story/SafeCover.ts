import './story.css';
import { LITE_URL } from './LiteOffer';

/**
 * SafeCover — Portada segura quan la vista 3D no es pot fer servir. Reaprofita la pantalla de càrrega
 * (#ffc-preload) i sempre ofereix la versió lite, que no necessita 3D.
 */
export type CoverReason = 'unsupported' | 'failed' | 'lost';

const TEXT: Record<CoverReason, { title: string; body: string; retry: string | null }> = {
  unsupported: {
    title: 'La vista 3D no està disponible',
    body: 'Aquest navegador no té activats els gràfics 3D que el joc necessita (WebGL 2). Pots jugar a la versió lite, o provar-ho amb un navegador actualitzat.',
    retry: null,
  },
  failed: {
    title: 'No s’ha pogut carregar Calella',
    body: 'Comprova la connexió i torna-ho a provar. El teu progrés és desat.',
    retry: 'Tornar a carregar',
  },
  lost: {
    title: 'La vista 3D s’ha aturat',
    body: 'El dispositiu ha necessitat la memòria gràfica per a una altra cosa. El teu progrés és desat. Si la recupera, el joc continua tot sol.',
    retry: 'Tornar a carregar',
  },
};

let cover: HTMLElement | null = null;

export function showSafeCover(reason: CoverReason, detail = ''): void {
  hideSafeCover();
  const root = document.getElementById('ffc-preload');
  if (!root) return;
  const text = TEXT[reason];
  cover = document.createElement('section');
  cover.className = 'lite-offer';
  cover.setAttribute('role', 'alert');
  cover.innerHTML = `
    <h1>${text.title}</h1>
    <p>${text.body}</p>
    ${text.retry ? `<button type="button">${text.retry}</button>` : ''}
    <a href="${LITE_URL}" class="is-primary">Jugar a la versió lite</a>
    <small></small>`;
  cover.querySelector('small')!.textContent = detail;
  cover.querySelector('button')?.addEventListener('click', () => location.reload());
  if (document.pointerLockElement) document.exitPointerLock();
  root.classList.remove('is-done', 'is-reading');
  root.classList.add('is-lite-offer');
  root.prepend(cover);
}

export function hideSafeCover(): void {
  if (!cover) return;
  cover.remove();
  cover = null;
  document.getElementById('ffc-preload')?.classList.remove('is-lite-offer');
  document.getElementById('ffc-preload')?.classList.add('is-done');
}
