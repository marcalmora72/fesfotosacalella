/**
 * Peces de les pàgines del menú amb l'estil del Quadern: files amb icona rodona, títol i estat, i grups
 * que s'obren i es tanquen. Les classes són les de la pàgina «Encàrrecs» (missions.css i rows.css).
 */
import '../missions/missions.css';
import './rows.css';
import { uiIcon } from './icons';

export const esc = (s: string): string =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

// ----------------------------------------------------------------------------- Desplegables

/** Files i grups que el jugador ha obert o tancat a mà: es conserven quan la pàgina es torna a dibuixar. */
const toggled = new Map<string, boolean>();
export const foldAttr = (key: string, byDefault: boolean): string => `data-fold="${key}" ${toggled.get(key) ?? byDefault ? 'open' : ''}`;

/** Recorda què s'obre i què es tanca. Cal cridar-ho cada cop que es dibuixa la pàgina. */
export function bindFolds(root: HTMLElement): void {
  root.querySelectorAll<HTMLDetailsElement>('[data-fold]').forEach((fold) =>
    // El clic arriba abans que el canvi: l'estat nou és el contrari del que es veu
    fold.querySelector('summary')!.addEventListener('click', () => toggled.set(fold.dataset.fold!, !fold.open))
  );
}

// ----------------------------------------------------------------------------- Files

/** Color de la fila: groc «en marxa», verd «fet» i apagat «tancat». */
export type RowTone = 'active' | 'done' | 'locked' | 'todo';

export interface RowHead {
  icon: string;
  title: string;
  /** Línia de sota el títol (HTML ja escapat). */
  sub?: string;
  /** Estat, a la dreta (HTML ja escapat). */
  state?: string;
  tone?: RowTone;
  /** Miniatura quadrada en lloc de la icona (vegeu PhotoThumbs). */
  thumb?: string;
}

const headHtml = (r: RowHead): string =>
  `${r.thumb ?? `<i>${uiIcon(r.icon)}</i>`}<span><strong>${esc(r.title)}</strong>${r.sub ? `<small>${r.sub}</small>` : ''}</span>${r.state ? `<b>${r.state}</b>` : ''}`;

/** Fila que s'obre allà mateix. */
export const foldRow = (key: string, head: RowHead, body: string, byDefault = false): string =>
  `<details class="mission-row is-${head.tone ?? 'todo'}" ${foldAttr(key, byDefault)}><summary>${headHtml(head)}</summary><div class="mission-body">${body}</div></details>`;

/** Fila que porta a una altra pàgina del menú (l'escolta main.ts). */
export const linkRow = (screenId: string, head: RowHead): string =>
  `<button type="button" class="mission-row is-link is-${head.tone ?? 'todo'}" data-open-screen="${screenId}"><span class="row-line">${headHtml(head)}</span></button>`;

/** Fila que és un botó de triar o de fer. `attrs`: data-… i, si cal, disabled. */
export const buttonRow = (attrs: string, head: RowHead): string =>
  `<button type="button" class="mission-row is-pick is-${head.tone ?? 'todo'}" ${attrs}><span class="row-line">${headHtml(head)}</span></button>`;

/** Fila fixa amb un control a la dreta. */
export const controlRow = (head: RowHead, control: string, tag: 'div' | 'label' = 'div'): string =>
  `<${tag} class="mission-row is-${head.tone ?? 'todo'}"><span class="row-line">${headHtml(head)}${control}</span></${tag}>`;

export const rowGroup = (key: string, title: string, count: string | number, body: string, byDefault = true): string =>
  `<details class="mission-group" ${foldAttr(key, byDefault)}><summary>${title}${count === '' ? '' : ` <b>${count}</b>`}</summary>${body}</details>`;

/** Resum de dalt de la pàgina, amb la barra. */
export const totalHtml = (strong: string, rest: string, share: number): string =>
  `<div class="mission-total"><strong>${strong}</strong> ${rest}<span class="prog-bar"><i style="width:${Math.round(Math.min(1, Math.max(0, share)) * 100)}%"></i></span></div>`;

/** Les etiquetes antigues porten un emoji al davant; a les files ja hi ha la icona. */
export const plainLabel = (label: string): string => label.replace(/^[^\p{L}]+/u, '');
