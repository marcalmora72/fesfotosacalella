/**
 * FieldGuide — «Quadern del fotògraf» dins el joc (tecla J o menú ☰).
 *
 * Quadern de camp amb una pàgina per localització real: com arribar-hi des de la seu i
 * com fer-hi la foto. És una proposta, no l'única manera: el text ho diu clarament.
 * Les dades surten de `public/data/locations.json` i de les parades del Carrilet
 * (vegeu GuideRoutes.ts). Des d'una pàgina es pot marcar el lloc com a objectiu del mapa.
 */
import './fieldGuide.css';
import type { CalellaLocation, CircuitId } from '../../types';
import { formatMeters, suggestRoute, type GuideStop, type RouteSuggestion } from './GuideRoutes';

export interface FieldGuideOptions {
  locations: CalellaLocation[];
  stops: GuideStop[];
  /** Marca la localització com a objectiu (rombe ◆ a la brúixola, minimapa i mapa). */
  onMarkOnMap: (locationId: string) => void;
  /** Torna a començar el tutorial inicial. */
  onReplayTutorial?: () => void;
  /** Cert si el jugador ja hi ha fet alguna foto en aquesta partida. */
  isPhotographed?: (locationId: string) => boolean;
}

const CIRCUIT_LABEL: Record<CircuitId, string> = {
  nucli_antic: 'Nucli Antic i places',
  modernisme_cultura: 'Modernisme i equipaments',
  litoral_natura: 'Litoral, miradors i natura',
  memoria_democratica: 'Ruta dels Espais de Memòria',
};
const CIRCUIT_ORDER: CircuitId[] = ['nucli_antic', 'modernisme_cultura', 'litoral_natura', 'memoria_democratica'];
const MOBILITY_LABEL: Record<RouteSuggestion['mobility'], string> = {
  a_peu: '🚶 A peu',
  bici: '🚲 Bici o patinet',
  carrilet: '🚌 Carrilet + a peu',
};

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export class FieldGuide {
  private readonly root: HTMLDivElement;
  private readonly routes = new Map<string, RouteSuggestion>();
  private readonly hq: CalellaLocation | null;
  private open = false;
  private currentId: string | null = null;

  constructor(private readonly opts: FieldGuideOptions) {
    this.hq = opts.locations.find((l) => l.isHQ) ?? null;
    if (this.hq) {
      for (const loc of opts.locations) this.routes.set(loc.id, suggestRoute(loc, this.hq, opts.stops));
    }
    this.root = document.createElement('div');
    this.root.id = 'ffc-guide';
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-label', 'Quadern del fotògraf');
    this.root.addEventListener('click', (e) => {
      if (e.target === this.root) this.toggle(false);
    });
    document.body.appendChild(this.root);

    // Fase de captura: Esc tanca el quadern sense obrir el menú de pausa.
    window.addEventListener(
      'keydown',
      (e) => {
        if (!this.open) return;
        if (e.code === 'Escape' || e.code === 'KeyJ') {
          e.stopImmediatePropagation();
          this.toggle(false);
        }
      },
      { capture: true }
    );
  }

  isOpen(): boolean {
    return this.open;
  }

  toggle(force?: boolean, locationId?: string): void {
    this.open = force ?? !this.open;
    if (this.open) {
      document.exitPointerLock?.();
      if (locationId) this.currentId = locationId;
      this.render();
    }
    this.root.classList.toggle('is-open', this.open);
  }

  /** Obre el quadern directament a la pàgina d'una localització. */
  openAt(locationId: string): void {
    this.toggle(true, locationId);
  }

  getRoute(locationId: string): RouteSuggestion | null {
    return this.routes.get(locationId) ?? null;
  }

  private sortedLocations(): CalellaLocation[] {
    const dist = (l: CalellaLocation) => this.routes.get(l.id)?.distanceFromHqM ?? 0;
    return [...this.opts.locations].sort((a, b) => {
      if (a.isHQ !== b.isHQ) return a.isHQ ? -1 : 1;
      const ca = CIRCUIT_ORDER.indexOf(a.circuit);
      const cb = CIRCUIT_ORDER.indexOf(b.circuit);
      return ca !== cb ? ca - cb : dist(a) - dist(b);
    });
  }

  private render(): void {
    const locs = this.sortedLocations();
    if (!this.currentId || !locs.some((l) => l.id === this.currentId)) {
      this.currentId = locs.find((l) => !l.isHQ)?.id ?? locs[0]?.id ?? null;
    }
    let lastCircuit: CircuitId | null = null;
    const index = locs
      .map((l) => {
        const r = this.routes.get(l.id);
        let head = '';
        if (!l.isHQ && l.circuit !== lastCircuit) {
          lastCircuit = l.circuit;
          head = `<li class="fg-index-head">${esc(CIRCUIT_LABEL[l.circuit] ?? l.circuit)}</li>`;
        }
        const done = this.opts.isPhotographed?.(l.id) ? '<span class="fg-tick" title="Ja hi has fet foto">✓</span>' : '';
        const dist = l.isHQ ? 'seu' : r ? formatMeters(r.distanceFromHqM) : '';
        return `${head}<li><button type="button" class="fg-index-item ${l.id === this.currentId ? 'is-on' : ''}" data-loc="${esc(l.id)}">
          <span class="fg-index-name">${esc(shortTitle(l.name))}</span>${done}<span class="fg-index-dist">${dist}</span></button></li>`;
      })
      .join('');

    this.root.innerHTML = `
      <div class="fg-book">
        <header class="fg-head">
          <div>
            <p class="fg-kicker">Foto-Film Calella · quadern de camp</p>
            <h2 class="fg-title">Quadern del fotògraf</h2>
          </div>
          <button type="button" class="fg-close" aria-label="Tancar el quadern">✕</button>
        </header>
        <p class="fg-note">Cada pàgina proposa <em>una</em> via per arribar al lloc i fer-hi la foto. No és l’única: canvia el recorregut, l’hora o l’objectiu i busca la teva mirada.</p>
        <div class="fg-body">
          <ol class="fg-index">${index}</ol>
          <article class="fg-page">${this.currentId ? this.renderPage(this.currentId) : ''}</article>
        </div>
        <footer class="fg-foot">
          <span>Distàncies en línia recta des de la Fàbrica Llobet-Guri · dades: locations.json (© OpenStreetMap, Catastro, ICGC)</span>
          ${this.opts.onReplayTutorial ? '<button type="button" class="fg-link" data-act="tutorial">↺ Tornar a fer el tutorial</button>' : ''}
        </footer>
      </div>`;

    this.root.querySelector('.fg-close')?.addEventListener('click', () => this.toggle(false));
    this.root.querySelectorAll<HTMLButtonElement>('[data-loc]').forEach((btn) =>
      btn.addEventListener('click', () => {
        this.currentId = btn.dataset.loc ?? null;
        this.render();
        this.root.querySelector('.fg-page')?.scrollTo({ top: 0 });
      })
    );
    this.root.querySelector('[data-act="mark"]')?.addEventListener('click', () => {
      if (!this.currentId) return;
      this.opts.onMarkOnMap(this.currentId);
      this.toggle(false);
    });
    this.root.querySelector('[data-act="tutorial"]')?.addEventListener('click', () => {
      this.toggle(false);
      this.opts.onReplayTutorial?.();
    });
    this.root.querySelector('.fg-index-item.is-on')?.scrollIntoView({ block: 'nearest' });
  }

  private renderPage(id: string): string {
    const loc = this.opts.locations.find((l) => l.id === id);
    const r = this.routes.get(id);
    if (!loc || !r) return '';
    const stars = '●'.repeat(loc.difficulty) + '○'.repeat(5 - loc.difficulty);
    const list = (items: string[]) => items.map((t) => `<li>${esc(t)}</li>`).join('');
    const stop = r.nearestStop
      ? `<p class="fg-aside">🚌 Parada del Carrilet més propera: <strong>${esc(r.nearestStop.name)}</strong>, a ${formatMeters(r.nearestStop.distanceM)}.</p>`
      : '';
    const extras = r.extras.length
      ? `<h4>Al lloc també hi ha</h4><p class="fg-tags">${r.extras.map((e) => `<span>${esc(e)}</span>`).join('')}</p>`
      : '';
    return `
      <p class="fg-kicker">${esc(loc.isHQ ? 'La seu' : CIRCUIT_LABEL[loc.circuit] ?? '')}</p>
      <h3>${esc(loc.name)}</h3>
      <p class="fg-meta">${esc(loc.address)} · ${esc(loc.style)} · ${esc(loc.era)}</p>
      <p class="fg-meta">Dificultat d’accés <span class="fg-stars" aria-label="${loc.difficulty} de 5">${stars}</span>
        ${loc.isHQ ? '' : `· Proposta: <strong>${MOBILITY_LABEL[r.mobility]}</strong>`}</p>
      <h4>Com arribar-hi</h4>
      <ol>${list(r.howToGetThere)}</ol>
      ${stop}
      <h4>Com fer la foto</h4>
      <ul>${list(r.howToShoot)}</ul>
      <p class="fg-aside">Obre el visor amb <span class="fg-key">F</span>, enquadra i dispara. Les guies i els dials només surten dins el visor.</p>
      ${extras}
      <p class="fg-margin">— Proposta del quadern. Si trobes un altre camí o un altre angle, també val.</p>
      ${loc.isHQ ? '' : '<button type="button" class="fg-mark" data-act="mark">◆ Marcar al mapa</button>'}`;
  }
}

/** Títol curt per a l'índex (treu els parèntesis del nom oficial). */
function shortTitle(name: string): string {
  return name.replace(/\s*\(.*?\)\s*/g, ' ').trim();
}
