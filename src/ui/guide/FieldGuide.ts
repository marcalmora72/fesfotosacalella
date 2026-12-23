/**
 * FieldGuide — pestanya «Rutes i llocs» del Quadern (tecla Q o menú).
 *
 * Quadern de camp amb una pàgina per localització real: com arribar-hi des de la seu i
 * com fer-hi la foto. És una proposta, no l'única manera: el text ho diu clarament.
 * Les dades surten de `public/data/locations.json` i de les parades del Carrilet
 * (vegeu GuideRoutes.ts). Des d'una pàgina es pot marcar el lloc com a objectiu del mapa.
 */
import './fieldGuide.css';
import type { CalellaLocation, CircuitId } from '../../types';
import { ZONES, zoneOf, type ZoneId } from '../../data/zones';
import { formatMeters, suggestRoute, type GuideStop, type RouteSuggestion } from './GuideRoutes';

export interface FieldGuideOptions {
  locations: CalellaLocation[];
  stops: GuideStop[];
  /** Pestanyes del Quadern (Encàrrecs i curs / Rutes i llocs). */
  tabsHtml?: string;
  /** Marca la localització com a objectiu (punt groc al GPS i al plànol). */
  onMarkOnMap: (locationId: string) => void;
  /** Cert si el jugador ja hi ha fet alguna foto en aquesta partida. */
  isPhotographed?: (locationId: string) => boolean;
  isMissionDone?: (missionId: string) => boolean;
  missionTitle?: (missionId: string) => string;
}

const CIRCUIT_LABEL: Record<CircuitId, string> = {
  nucli_antic: 'Carrers i places històriques',
  modernisme_cultura: 'Modernisme i equipaments',
  litoral_natura: 'Litoral, miradors i natura',
  memoria_democratica: 'Ruta dels Espais de Memòria',
};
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
    this.root.setAttribute('aria-label', 'Quadern: rutes i llocs');
    this.root.addEventListener('click', (e) => {
      if (e.target === this.root) this.toggle(false);
    });
    document.body.appendChild(this.root);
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
      return zoneIndex(a) - zoneIndex(b) || dist(a) - dist(b);
    });
  }

  private render(): void {
    const locs = this.sortedLocations();
    if (!this.currentId || !locs.some((l) => l.id === this.currentId)) {
      this.currentId = locs.find((l) => !l.isHQ)?.id ?? locs[0]?.id ?? null;
    }
    let lastZone: ZoneId | null = null;
    const index = locs
      .map((l) => {
        const r = this.routes.get(l.id);
        let head = '';
        const zone = zoneOf(l.id);
        if (!l.isHQ && zone !== lastZone) {
          lastZone = zone;
          const places = locs.filter((p) => !p.isHQ && zoneOf(p.id) === zone);
          const seen = places.filter((p) => this.opts.isPhotographed?.(p.id)).length;
          head = `<li class="fg-index-head"><span>${esc(ZONES[zoneIndex(l)].title)}</span><span>${seen}/${places.length}</span></li>`;
        }
        const done = this.opts.isPhotographed?.(l.id) ? '<span class="fg-tick" title="Ja hi has fet foto">✓</span>' : '';
        const dist = l.isHQ ? 'seu' : r ? formatMeters(r.distanceFromHqM) : '';
        return `${head}<li><button type="button" class="fg-index-item ${l.id === this.currentId ? 'is-on' : ''}" data-loc="${esc(l.id)}">
          <span class="fg-index-name">${esc(shortTitle(l.name))}</span>${done}<span class="fg-index-dist">${dist}</span></button></li>`;
      })
      .join('');

    this.root.innerHTML = `
      <div class="fg-book">
        ${this.opts.tabsHtml ?? ''}
        <header class="fg-head">
          <div>
            <p class="fg-kicker">Foto-Film Calella · quadern de camp</p>
            <h2 class="fg-title">Rutes i llocs de Calella</h2>
          </div>
        </header>
        <p class="fg-note">Cada pàgina proposa <em>una</em> via per arribar al lloc i fer-hi la foto. No és l’única: canvia el recorregut, l’hora o l’objectiu i busca la teva mirada.</p>
        <div class="fg-body">
          <ol class="fg-index">${index}</ol>
          <article class="fg-page">${this.currentId ? this.renderPage(this.currentId) : ''}</article>
        </div>
        <footer class="fg-foot">
          <span>Distàncies en línia recta des de la Fàbrica Llobet-Guri · dades: locations.json (© OpenStreetMap, Catastro, ICGC)</span>
        </footer>
      </div>`;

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
    this.root.querySelector('.fg-index-item.is-on')?.scrollIntoView({ block: 'nearest' });
  }

  private historyHtml(loc: CalellaLocation): string {
    if (!loc.history) return '';
    const { facts, missionId } = loc.history;
    const open = missionId ? this.opts.isMissionDone?.(missionId) : this.opts.isPhotographed?.(loc.id);
    if (open) return `<h4>Fitxa històrica</h4>${facts.map((t) => `<p>${esc(t)}</p>`).join('')}`;
    const how = missionId ? `Completa la missió «${this.opts.missionTitle?.(missionId) ?? ''}»` : 'Fes una foto del lloc';
    return `<h4>Fitxa històrica</h4><p class="fg-aside">${esc(how)} per obrir-la.</p>`;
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
      <p class="fg-kicker">${esc(loc.isHQ ? 'La seu' : `${ZONES[zoneIndex(loc)].title} · ${CIRCUIT_LABEL[loc.circuit] ?? ''}`)}</p>
      <h3>${esc(loc.name)}</h3>
      <p class="fg-meta">${esc(loc.address)} · ${esc(loc.style)} · ${esc(loc.era)}</p>
      <p class="fg-meta">Dificultat d’accés <span class="fg-stars" aria-label="${loc.difficulty} de 5">${stars}</span>
        ${loc.isHQ ? '' : `· Proposta: <strong>${MOBILITY_LABEL[r.mobility]}</strong>`}</p>
      <h4>Com arribar-hi</h4>
      <ol>${list(r.howToGetThere)}</ol>
      ${stop}
      <h4>Com fer la foto</h4>
      <ul>${list(r.howToShoot)}</ul>
      <p class="fg-aside">Obre el visor amb <span class="fg-key">F</span>, enquadra i dispara.${document.body.classList.contains('is-touch') ? '' : ` Dins el visor, el <span class="fg-key">Botó dret</span> tria què ajustes i la <span class="fg-key">Rodeta</span> en canvia el valor.`}</p>
      ${extras}
      ${this.historyHtml(loc)}
      <p class="fg-margin">— Proposta del quadern. Si trobes un altre camí o un altre angle, també val.</p>
      ${loc.isHQ ? '' : '<button type="button" class="fg-mark" data-act="mark">● Marcar al mapa</button>'}`;
  }
}

function zoneIndex(l: CalellaLocation): number {
  return ZONES.findIndex((z) => z.id === zoneOf(l.id));
}

/** Títol curt per a l'índex (treu els parèntesis del nom oficial). */
function shortTitle(name: string): string {
  return name.replace(/\s*\(.*?\)\s*/g, ' ').trim();
}
