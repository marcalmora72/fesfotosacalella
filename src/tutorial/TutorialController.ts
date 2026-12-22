/**
 * TutorialController — Tutorial inicial de partida nova, pas a pas.
 *
 * Només ensenya el bucle bàsic: sortir de la seu cap a una localització propera real,
 * triar com et mous, arribar-hi amb el mapa i el minimapa, fer la foto amb el visor i
 * tornar a Foto-Film Calella a entregar-la a l'Associació FFC. La resta del joc no s'explica.
 *
 * - Es pot saltar en qualsevol moment i no torna a sortir (es desa amb ProfileStore).
 * - Si es recarrega la pàgina a mig tutorial, es reprèn al mateix pas.
 * - La targeta és una nota de quadern discreta; s'amaga dins el visor (sense HUD de càmera).
 * - El tutorial no toca el joc directament: tot passa per `TutorialHost`, que implementa main.ts.
 */
import './tutorial.css';
import type { HudObjective } from '../ui/hud/GameHud';
import type { TutorialProgress } from '../ProfileStore';
import { formatMeters, type RouteSuggestion } from '../ui/guide/GuideRoutes';

/** El que el tutorial necessita saber i fer del joc. */
export interface TutorialHost {
  getPlayerXZ(): { x: number; z: number };
  getMobilityMode(): string;
  isMobilityPickerOpen(): boolean;
  openMobilityPicker(): void;
  isMapOpen(): boolean;
  openMap(): void;
  /** Cert si hi ha un panell lateral obert (Associació FFC…) que ocuparia el lloc de la nota. */
  isSidePanelOpen?(): boolean;
  /** Cert si des d'on és el jugador es veu el lloc (cap edifici al mig). Sense, compta el radi. */
  canSee?(place: { x: number; z: number }): boolean;
  isViewfinderActive(): boolean;
  getPendingCount(): number;
  getDeliveredCount(): number;
  isAtOffice(): boolean;
  openOffice(): void;
  openGuideAt(locationId: string): void;
  isTouch(): boolean;
}

export interface TutorialStorage {
  get(): TutorialProgress | null;
  set(progress: TutorialProgress): void;
}

export interface TutorialPlace {
  id: string;
  name: string;
  x: number;
  z: number;
  /** Radi d'arribada (m); les localitzacions són edificis i compta ser-ne davant. */
  radiusM: number;
}

const STEPS = ['benvinguda', 'mobilitat', 'mapa', 'arribar', 'foto', 'tornar', 'entregar', 'fi'] as const;
type StepId = (typeof STEPS)[number];
/** Passos numerats que veu el jugador (la targeta final no compta). */
const VISIBLE_STEPS = STEPS.length - 1;

interface StepButton {
  label: string;
  primary?: boolean;
  onClick: () => void;
}

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export class TutorialController {
  private readonly card: HTMLDivElement;
  private step: StepId | null = null;
  private pickerSeenOpen = false;
  private startMode = '';
  private basePending = 0;
  private baseDelivered = 0;
  private lastBodyKey = '';

  constructor(
    private readonly host: TutorialHost,
    private readonly storage: TutorialStorage,
    private readonly target: TutorialPlace,
    private readonly route: RouteSuggestion | null,
    private readonly hq: TutorialPlace
  ) {
    this.card = document.createElement('div');
    this.card.id = 'ffc-tutorial';
    this.card.setAttribute('role', 'status');
    this.card.setAttribute('aria-live', 'polite');
    document.body.appendChild(this.card);
  }

  /**
   * Arrenca el tutorial si toca: partida nova (sense estat desat i sense fotos entregades)
   * o un tutorial començat que es va quedar a mig fer.
   */
  startIfNeeded(): void {
    const saved = this.storage.get();
    if (saved) {
      if (saved.status !== 'active') return;
      this.goTo(STEPS[Math.min(saved.step, STEPS.length - 1)] ?? 'benvinguda');
      return;
    }
    // Desats d'abans que existís el tutorial: si ja ha entregat fotos, no és partida nova.
    if (this.host.getDeliveredCount() > 0) {
      this.storage.set({ status: 'done', step: 0 });
      return;
    }
    this.goTo('benvinguda');
  }

  /** Torna a començar el tutorial des del principi (des del Quadern del fotògraf). */
  restart(): void {
    this.goTo('benvinguda');
  }

  isActive(): boolean {
    return this.step !== null;
  }

  /** Objectiu de la brúixola i del minimapa mentre dura el tutorial (o null). */
  getObjective(): HudObjective | null {
    switch (this.step) {
      case 'benvinguda':
      case 'mobilitat':
      case 'mapa':
      case 'arribar':
      case 'foto':
        return {
          id: `tutorial_${this.target.id}`,
          label: `Primera foto: ${this.target.name}`,
          x: this.target.x,
          z: this.target.z,
          radiusM: this.target.radiusM,
        };
      case 'tornar':
      case 'entregar':
        return { id: 'tutorial_hq', label: `Entrega la foto a ${this.hq.name}`, x: this.hq.x, z: this.hq.z, radiusM: this.hq.radiusM };
      default:
        return null;
    }
  }

  /** Cridar a cada fotograma (és barat: només compara estat). */
  update(): void {
    if (!this.step) return;
    this.card.classList.toggle(
      'is-hidden',
      this.host.isViewfinderActive() || this.host.isMapOpen() || (this.host.isSidePanelOpen?.() ?? false)
    );
    switch (this.step) {
      case 'mobilitat': {
        if (this.host.isMobilityPickerOpen()) this.pickerSeenOpen = true;
        const changed = this.host.getMobilityMode() !== this.startMode;
        if (changed || (this.pickerSeenOpen && !this.host.isMobilityPickerOpen())) this.goTo('mapa');
        break;
      }
      case 'mapa':
        if (this.host.isMapOpen()) this.goTo('arribar');
        break;
      case 'arribar':
        if (this.distanceTo(this.target) <= this.target.radiusM && (this.host.canSee?.(this.target) ?? true)) this.goTo('foto');
        else this.renderLiveDistance();
        break;
      case 'foto':
        if (this.host.getPendingCount() > this.basePending) this.goTo('tornar');
        break;
      case 'tornar':
        if (this.host.getDeliveredCount() > this.baseDelivered) this.goTo('fi');
        else if (this.host.isAtOffice()) this.goTo('entregar');
        else this.renderLiveDistance();
        break;
      case 'entregar':
        if (this.host.getDeliveredCount() > this.baseDelivered) this.goTo('fi');
        break;
      default:
        break;
    }
  }

  private distanceTo(p: TutorialPlace): number {
    const me = this.host.getPlayerXZ();
    return Math.hypot(p.x - me.x, p.z - me.z);
  }

  private skip(): void {
    this.storage.set({ status: 'skipped', step: this.step ? STEPS.indexOf(this.step) : 0 });
    this.close();
  }

  private close(): void {
    this.step = null;
    this.card.classList.remove('is-open');
  }

  private goTo(step: StepId): void {
    this.step = step;
    // Punts de partida de cada pas (també en reprendre després de recarregar)
    if (step === 'mobilitat') {
      this.pickerSeenOpen = false;
      this.startMode = this.host.getMobilityMode();
    }
    if (step === 'foto') this.basePending = this.host.getPendingCount();
    if (step === 'tornar' || step === 'entregar') {
      // En reprendre sense cap foto pendent (p. ex. esborrada), cal tornar a fer-ne una.
      if (this.host.getPendingCount() === 0 && step !== 'entregar') {
        this.goTo('arribar');
        return;
      }
      if (step === 'tornar') this.baseDelivered = this.host.getDeliveredCount();
    }
    if (step === 'fi') this.storage.set({ status: 'done', step: STEPS.indexOf('fi') });
    else this.storage.set({ status: 'active', step: STEPS.indexOf(step) });
    this.lastBodyKey = '';
    this.render();
  }

  private renderLiveDistance(): void {
    const el = this.card.querySelector<HTMLElement>('[data-live="dist"]');
    if (!el) return;
    const place = this.step === 'tornar' ? this.hq : this.target;
    const txt = formatMeters(this.distanceTo(place));
    if (el.textContent !== txt) el.textContent = txt;
  }

  private render(): void {
    if (!this.step) return;
    const key = (k: string, touch: string) =>
      this.host.isTouch() ? esc(touch) : `<span class="tut-key">${esc(k)}</span>`;
    const name = `<strong>${esc(this.target.name)}</strong>`;
    const r = this.route;
    const dist = r ? formatMeters(r.distanceFromHqM) : '';
    const dir = r?.directionFromHq ?? '';

    let title = '';
    let body = '';
    let buttons: StepButton[] = [];

    switch (this.step) {
      case 'benvinguda':
        title = 'Primera sortida';
        body = `Ets a la seu de Foto-Film Calella, a la Fàbrica Llobet-Guri. La primera feina: fotografiar ${name}, a uns ${esc(dist)} cap al ${esc(dir)}. Et guio pas a pas.`;
        buttons = [{ label: 'Som-hi', primary: true, onClick: () => this.goTo('mobilitat') }];
        break;
      case 'mobilitat':
        title = 'Tria com et mous';
        body = `A peu, corrent, en patinet o en bici. Obre el selector amb ${key('B', 'el botó del costat del joystick')}. Quan vulguis fer fotos, baixaràs del vehicle i el deixaràs aparcat.`;
        buttons = [
          { label: '🚲 Triar desplaçament', primary: true, onClick: () => this.host.openMobilityPicker() },
          { label: 'Hi vaig a peu', onClick: () => this.goTo('mapa') },
        ];
        break;
      case 'mapa':
        title = 'Mira el plànol';
        body = `Obre el plànol amb ${key('P', 'un toc al minimapa')}. ${name} ja hi és marcat amb el rombe ◆.`;
        buttons = [{ label: '🗺️ Obrir el plànol', primary: true, onClick: () => this.host.openMap() }];
        break;
      case 'arribar':
        title = 'Arriba-hi';
        body = `Tanca el plànol i segueix el ◆ de la brúixola (a dalt) i del minimapa fins a ${name}. Hi ha <strong data-live="dist">${esc(formatMeters(this.distanceTo(this.target)))}</strong>.`;
        buttons = [{ label: '📔 Proposta del quadern', onClick: () => this.host.openGuideAt(this.target.id) }];
        break;
      case 'foto': {
        title = 'Fes la foto';
        const tip = r?.howToShoot[0] ? `<span class="tut-tip">Proposta: ${esc(r.howToShoot[0])}</span>` : '';
        body = `Ja hi ets. Obre el visor amb ${key('F', 'el botó de càmera')}, enquadra i dispara (${this.host.isTouch() ? 'botó rodó' : 'clic o Enter'}). ${this.host.isTouch() ? '' : `Dins el visor, el ${key('Botó dret', '')} tria què ajustes (zoom, obturació, ISO…) i la ${key('Rodeta', '')} en canvia el valor. `}${tip}`;
        break;
      }
      case 'tornar':
        title = 'Torna a Foto-Film';
        body = `Foto feta! Ara torna a la Fàbrica Llobet-Guri seguint el ◆. Hi ha <strong data-live="dist">${esc(formatMeters(this.distanceTo(this.hq)))}</strong>.`;
        break;
      case 'entregar':
        title = 'Entrega la foto';
        body = `Obre l’Associació FFC amb ${key('H', 'el menú ☰ → Associació FFC')}, prem «🧪 Revelar» i després «🏛️ Entregar». A canvi rebràs punts.`;
        buttons = [{ label: '🏛️ Obrir l’Associació FFC', primary: true, onClick: () => this.host.openOffice() }];
        break;
      case 'fi':
        title = 'Ja tens el ritme';
        body = `Sortir, arribar, fotografiar i entregar: això és tot. A la pestanya «Rutes i llocs» del Quadern (${key('Q', 'menú ☰')}) tens una proposta per arribar a cada lloc i fer-hi la foto. És una via possible, no l’única.`;
        buttons = [
          { label: '📔 Obrir el quadern', primary: true, onClick: () => { this.close(); this.host.openGuideAt(this.target.id); } },
          { label: 'Tancar', onClick: () => this.close() },
        ];
        break;
    }

    const idx = STEPS.indexOf(this.step);
    const counter = this.step === 'fi' ? 'Tutorial acabat' : `Pas ${idx + 1} de ${VISIBLE_STEPS}`;
    const bodyKey = `${this.step}|${this.host.isTouch()}`;
    if (bodyKey === this.lastBodyKey) return;
    this.lastBodyKey = bodyKey;

    this.card.innerHTML = `
      <div class="tut-top">
        <span class="tut-count">${counter}</span>
        ${this.step === 'fi' ? '' : '<button type="button" class="tut-skip" data-act="skip">Saltar tutorial</button>'}
      </div>
      <h3 class="tut-title">${esc(title)}</h3>
      <p class="tut-body">${body}</p>
      ${buttons.length ? `<div class="tut-actions">${buttons.map((b, i) => `<button type="button" class="tut-btn ${b.primary ? 'is-primary' : ''}" data-btn="${i}">${esc(b.label)}</button>`).join('')}</div>` : ''}
      <div class="tut-dots">${STEPS.slice(0, VISIBLE_STEPS).map((_, i) => `<i class="${i < idx ? 'is-done' : i === idx ? 'is-on' : ''}"></i>`).join('')}</div>`;
    this.card.querySelector('[data-act="skip"]')?.addEventListener('click', () => this.skip());
    this.card.querySelectorAll<HTMLButtonElement>('[data-btn]').forEach((el) => {
      const b = buttons[Number(el.dataset.btn)];
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        b?.onClick();
      });
    });
    this.card.classList.add('is-open');
  }
}
