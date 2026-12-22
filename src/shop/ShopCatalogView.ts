import { COURSE_EXERCISES } from '../FotofilmHQ';
import type { CameraTierId, PlayerProfile } from '../types';
import {
  CATALOG_PAGES,
  COMPLEMENT_GROUPS,
  EQUIPMENT_SHEETS,
  complementStatus,
  courseSummary,
  equipmentStatus,
  getEquipmentSheet,
  isComplementEquipped,
  pageIndexForComplementGroup,
  pageIndexForItem,
  statusLabel,
  type ComplementGroup,
  type ShopItemStatus,
} from './ShopData';
import { illustrationSvg } from './ShopIllustrations';

export interface ShopActionResult {
  ok: boolean;
  message: string;
}

export interface ShopCatalogDeps {
  getProfile: () => PlayerProfile;
  buyEquipment: (itemId: string) => ShopActionResult;
  /** Equipa una càmera o un objectiu que ja és teu. */
  equipEquipment: (itemId: string) => ShopActionResult;
  /** Compra (si cal) i equipa un complement (filtre o accessori). */
  buyOrEquipComplement: (group: ComplementGroup, optionId: string) => ShopActionResult;
  isEquipmentActive: (itemId: string) => boolean;
  /** Càmera muntada ara mateix: els objectius intercanviables només funcionen amb una rèflex. */
  getActiveCamera: () => CameraTierId;
  onClose: () => void;
}

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

const CAMERA_LABEL: Record<CameraTierId, string> = {
  mobil_basic: 'Mòbil bàsic',
  compacta_bridge: 'Compacta / Bridge',
  reflex_mirrorless: 'Rèflex Full Frame / Mirrorless',
  reflex_4_3: 'Rèflex Micro Quatre Terços',
  reflex_medium_format: 'Rèflex de mig format',
};

function stampHtml(status: ShopItemStatus): string {
  return `<span class="cat-stamp is-${status.kind}">${esc(statusLabel(status))}</span>`;
}

/**
 * Catàleg Imprès de Foto-Film Calella (dossier §3.2 i §4.2): llibre obert a doble pàgina
 * (índex i especificacions a l'esquerra, il·lustració i compra a la dreta), saldo de tiquets
 * a dalt a la dreta i panell fix de controls al marge dret. Apareix a l'instant, sense animacions
 * lentes (regla 4 del dossier).
 */
export class ShopCatalogView {
  private readonly root: HTMLDivElement;
  private readonly book: HTMLElement;
  private readonly balance: HTMLElement;
  private readonly context: HTMLElement;
  private page = 0;
  private zoomed = false;
  private notice: { text: string; ok: boolean } | null = null;
  private open = false;

  constructor(private readonly deps: ShopCatalogDeps) {
    this.root = document.createElement('div');
    this.root.id = 'ffc-catalog';
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-label', 'Catàleg Foto-Film Calella');
    this.root.innerHTML = `
      <div class="cat-sign">Fàbrica Llobet-Guri</div>
      <div class="cat-balance" aria-live="polite"></div>
      <div class="cat-stage">
        <div class="cat-context" aria-live="polite"></div>
        <aside class="cat-controls" aria-label="Controls del catàleg">
        <button type="button" data-cat="prev"><span class="cat-key" data-dir="-1">←</span><span class="cat-key" data-dir="1">→</span>Passar pàgina</button>
        <button type="button" data-cat="zoom"><span class="cat-key">Z</span>Zoom</button>
        <button type="button" data-cat="index"><span class="cat-key">I</span>Índex</button>
        <button type="button" data-cat="buy"><span class="cat-key">Enter</span>Comprar</button>
        <button type="button" data-cat="close"><span class="cat-key">Esc</span>Tornar</button>
        </aside>
        <article class="cat-book"></article>
      </div>
    `;
    document.body.appendChild(this.root);
    this.book = this.root.querySelector('.cat-book') as HTMLElement;
    this.balance = this.root.querySelector('.cat-balance') as HTMLElement;
    this.context = this.root.querySelector('.cat-context') as HTMLElement;

    const ctl = (name: string, fn: () => void) =>
      this.root.querySelector(`[data-cat="${name}"]`)?.addEventListener('click', fn);
    // Tocar la fletxa ← tira enrere; la resta del botó, endavant
    this.root.querySelector('[data-cat="prev"]')?.addEventListener('click', (e) => {
      const dir = (e.target as HTMLElement).closest<HTMLElement>('[data-dir]')?.dataset.dir;
      this.turn(dir === '-1' ? -1 : 1);
    });
    ctl('zoom', () => this.toggleZoom());
    ctl('index', () => this.goTo(0));
    ctl('buy', () => this.buyCurrent());
    ctl('close', () => this.close());

    this.book.addEventListener('click', (e) => this.onBookClick(e));
    // Captura: el catàleg té prioritat sobre les tecles del joc mentre és obert.
    window.addEventListener('keydown', (e) => this.onKey(e), true);
  }

  isOpen(): boolean {
    return this.open;
  }

  /** Obre el catàleg a l'índex, a la fitxa d'una peça o a una secció de complements. */
  openAt(target?: { itemId?: string; complementGroup?: ComplementGroup }): void {
    if (target?.itemId) this.page = pageIndexForItem(target.itemId);
    else if (target?.complementGroup) this.page = pageIndexForComplementGroup(target.complementGroup);
    else this.page = 0;
    this.notice = null;
    this.open = true;
    document.exitPointerLock?.();
    this.root.classList.add('is-open');
    this.render();
  }

  close(): void {
    if (!this.open) return;
    this.open = false;
    this.root.classList.remove('is-open');
    this.deps.onClose();
  }

  /** Torna a pintar (p. ex. si el saldo canvia des d'un altre lloc). */
  refresh(): void {
    if (this.open) this.render();
  }

  // ------------------------------------------------------------------ Entrada

  private onKey(e: KeyboardEvent): void {
    if (!this.open) return;
    // Cap tecla arriba al joc (moviment, menús) mentre el catàleg és obert
    e.stopPropagation();
    if (e.repeat && !/^Arrow/.test(e.code)) return;
    switch (e.code) {
      case 'ArrowRight':
      case 'KeyD':
      case 'PageDown':
        e.preventDefault();
        this.turn(1);
        break;
      case 'ArrowLeft':
      case 'KeyA':
      case 'PageUp':
        e.preventDefault();
        this.turn(-1);
        break;
      case 'KeyZ':
        this.toggleZoom();
        break;
      case 'KeyI':
      case 'Home':
        this.goTo(0);
        break;
      case 'Enter':
      case 'NumpadEnter':
        e.preventDefault();
        this.buyCurrent();
        break;
      case 'Escape':
      case 'Backspace':
      case 'KeyE':
        e.preventDefault();
        this.close();
        break;
    }
  }

  private onBookClick(e: MouseEvent): void {
    const t = (e.target as HTMLElement).closest<HTMLElement>('[data-goto],[data-buy-item],[data-equip-item],[data-complement]');
    if (!t) return;
    if (t.dataset.goto !== undefined) this.goTo(Number(t.dataset.goto));
    else if (t.dataset.buyItem) this.applyResult(this.deps.buyEquipment(t.dataset.buyItem));
    else if (t.dataset.equipItem) this.applyResult(this.deps.equipEquipment(t.dataset.equipItem));
    else if (t.dataset.complement) {
      const [group, id] = t.dataset.complement.split(':');
      this.applyResult(this.deps.buyOrEquipComplement(group as ComplementGroup, id));
    }
  }

  private turn(delta: number): void {
    const n = CATALOG_PAGES.length;
    this.goTo((this.page + delta + n) % n);
  }

  private goTo(page: number): void {
    this.page = Math.max(0, Math.min(CATALOG_PAGES.length - 1, page));
    this.notice = null;
    this.render();
  }

  private toggleZoom(): void {
    this.zoomed = !this.zoomed;
    this.root.classList.toggle('is-zoomed', this.zoomed);
  }

  /** Enter / «Comprar»: compra la peça de la pàgina actual (o l'equipa si ja és teva). */
  private buyCurrent(): void {
    const page = CATALOG_PAGES[this.page];
    if (page.kind !== 'equipment') {
      if (page.kind === 'index') this.goTo(1);
      return;
    }
    const sheet = getEquipmentSheet(page.itemId);
    if (!sheet) return;
    const status = equipmentStatus(sheet.item, this.deps.getProfile());
    if (status.kind === 'owned') {
      if (sheet.item.kind === 'lens' && !this.activeCameraIsReflex()) {
        this.notice = { text: 'Primer equipa una càmera rèflex per muntar aquest objectiu.', ok: false };
        this.render();
        return;
      }
      if (!this.deps.isEquipmentActive(page.itemId)) this.applyResult(this.deps.equipEquipment(page.itemId));
      return;
    }
    // Si no arriba, el botó ja diu quants tiquets falten: no cal repetir-ho
    if (status.kind === 'available') this.applyResult(this.deps.buyEquipment(page.itemId));
  }

  private applyResult(res: ShopActionResult): void {
    this.notice = { text: res.message, ok: res.ok };
    this.render();
  }

  // ------------------------------------------------------------------ Pintat

  private render(): void {
    const profile = this.deps.getProfile();
    this.balance.innerHTML = `<b>${profile.tickets}</b><span>tiquets</span>`;
    const page = CATALOG_PAGES[this.page];
    const folio = `<div class="cat-folio">${this.page + 1} / ${CATALOG_PAGES.length}</div>`;
    let left = '';
    let right = '';
    if (page.kind === 'index') [left, right] = this.renderIndex(profile);
    else if (page.kind === 'equipment') [left, right] = this.renderEquipment(page.itemId, profile);
    else [left, right] = this.renderComplements(page.group, profile);

    const buyBtn = this.root.querySelector('[data-cat="buy"]') as HTMLButtonElement;
    buyBtn.disabled = page.kind === 'complements';

    this.context.innerHTML = this.renderContext(page, profile);
    this.book.innerHTML = `
      <section class="cat-page cat-left">${left}</section>
      <section class="cat-page cat-right">${right}${folio}</section>
    `;
  }

  private activeCameraIsReflex(): boolean {
    const camera = this.deps.getActiveCamera();
    return camera === 'reflex_mirrorless' || camera === 'reflex_4_3' || camera === 'reflex_medium_format';
  }

  private renderContext(page: (typeof CATALOG_PAGES)[number], profile: PlayerProfile): string {
    const currentCamera = CAMERA_LABEL[this.deps.getActiveCamera()];
    if (page.kind !== 'equipment') {
      return `
        <div class="cat-context-main"><span class="cat-context-kicker">CATÀLEG</span><strong>Índex i complements</strong></div>
        <div class="cat-context-chips"><span class="cat-context-chip">Pàgina ${this.page + 1} / ${CATALOG_PAGES.length}</span><span class="cat-context-chip">Càmera actual: ${esc(currentCamera)}</span><span class="cat-context-chip is-tickets">${profile.tickets} tiquets</span></div>
      `;
    }
    const sheet = getEquipmentSheet(page.itemId);
    if (!sheet) return '';
    const status = equipmentStatus(sheet.item, profile);
    const active = this.deps.isEquipmentActive(page.itemId);
    const needsReflex = sheet.item.kind === 'lens' && !this.activeCameraIsReflex();
    const needsReflexWarning = status.kind === 'owned' && needsReflex;
    const state = active ? 'EQUIPAT' : needsReflexWarning ? 'EQUIPA PRIMER UNA RÈFLEX' : statusLabel(status).toUpperCase();
    const stateClass = active ? 'is-active' : needsReflexWarning ? 'is-warning' : status.kind === 'owned' ? 'is-owned' : 'is-available';
    const compatibility = sheet.item.kind === 'lens'
      ? (needsReflex ? 'Incompatible amb la càmera actual' : 'Compatible amb la rèflex activa')
      : sheet.typeLabel;
    return `
      <div class="cat-context-main"><span class="cat-context-kicker">${esc(sheet.typeLabel)}</span><strong>${esc(sheet.item.name)}</strong></div>
      <div class="cat-context-chips"><span class="cat-context-chip ${stateClass}">${esc(state)}</span><span class="cat-context-chip">Compatibilitat: ${esc(compatibility)}</span><span class="cat-context-chip">Càmera activa: ${esc(currentCamera)}</span><span class="cat-context-chip is-tickets">${profile.tickets} tiquets</span></div>
    `;
  }

  private noticeHtml(): string {
    if (!this.notice) return '';
    return `<p class="cat-notice ${this.notice.ok ? 'is-ok' : 'is-ko'}">${esc(this.notice.text)}</p>`;
  }

  private renderIndex(profile: PlayerProfile): [string, string] {
    const rows = EQUIPMENT_SHEETS.map((s) => {
      const status = equipmentStatus(s.item, profile);
      return `<li><button type="button" class="cat-row" data-goto="${pageIndexForItem(s.item.id)}">
        <span class="cat-row-name">${esc(s.item.name)}</span>
        <span class="cat-row-dots"></span>
        <span class="cat-row-price">${s.item.costTickets} tiquets</span>
        ${status.kind === 'owned' ? '<span class="cat-row-tag">✓</span>' : ''}
      </button></li>`;
    }).join('');
    const compRows = COMPLEMENT_GROUPS.map((g) => {
      const prices = g.options.map((o) => o.costTickets);
      return `<li><button type="button" class="cat-row" data-goto="${pageIndexForComplementGroup(g.group)}">
        <span class="cat-row-name">${esc(g.title)}</span>
        <span class="cat-row-dots"></span>
        <span class="cat-row-price">${Math.min(...prices)}–${Math.max(...prices)} tiquets</span>
      </button></li>`;
    }).join('');
    const left = `
      <h1 class="cat-title">Catàleg<br/>Foto-Film Calella</h1>
      <p class="cat-sub">Equipament fotogràfic · Edició de la Seu</p>
      <ol class="cat-index">${rows}</ol>
      <h2 class="cat-h2">Complements</h2>
      <ol class="cat-index">${compRows}</ol>
    `;
    const c = courseSummary(profile);
    const nextEx = COURSE_EXERCISES.find((e) => !profile.completedCourseExercises.includes(e.id));
    const right = `
      <div class="cat-illus">${illustrationSvg('reflex')}</div>
      <div class="cat-box">
        <h2 class="cat-h2">Formació gratuïta</h2>
        <p>El <b>Curs d'Enquadrament</b> és de franc: cada pràctica dona entre <b>${c.minReward} i ${c.maxReward} tiquets</b>, guies al visor, filtres i acabats.</p>
        <p>Portes <b>${c.done}/${c.total}</b> pràctiques. ${
          c.pendingTickets > 0
            ? `Encara hi pots guanyar <b>${c.pendingTickets} tiquets</b>${nextEx ? ` (la pròxima: «${esc(nextEx.title)}»)` : ''}.`
            : 'Ja tens el Diploma d’Enquadrament.'
        }</p>
      </div>
      <p class="cat-hint">Toca un article de l'índex o passa pàgina per veure'n la fitxa.</p>
    `;
    return [left, right];
  }

  private renderEquipment(itemId: string, profile: PlayerProfile): [string, string] {
    const sheet = getEquipmentSheet(itemId);
    if (!sheet) return ['', ''];
    const { item } = sheet;
    const status = equipmentStatus(item, profile);
    const active = this.deps.isEquipmentActive(itemId);
    const isReflex = this.activeCameraIsReflex();
    const lensNeedsReflex = item.kind === 'lens' && !isReflex;
    const left = `
      <p class="cat-kicker">${esc(sheet.typeLabel)}</p>
      <h1 class="cat-title is-item">${esc(item.name)}</h1>
      <p class="cat-price">${item.costTickets} tiquets ${stampHtml(status)}</p>
      <h2 class="cat-h2">Què desbloqueja</h2>
      <ul class="cat-specs">${sheet.unlocks.map((u) => `<li>${esc(u)}</li>`).join('')}</ul>
      ${sheet.comparison ? `<div class="cat-compare"><b>Comparativa:</b> ${esc(sheet.comparison)}</div>` : ''}
      ${item.kind === 'lens' ? '<div class="cat-compare"><b>Requisit:</b> primer has d\'equipar-te amb una càmera rèflex.</div>' : ''}
    `;
    let action: string;
    if (status.kind === 'owned') {
      action = active
        ? `<button type="button" class="cat-buy is-done" disabled>Equipat</button>`
        : lensNeedsReflex
          ? `<button type="button" class="cat-buy" disabled>Primer equipa la rèflex</button>`
          : `<button type="button" class="cat-buy" data-equip-item="${item.id}">Equipar ara</button>`;
    } else if (status.kind === 'available') {
      action = `<button type="button" class="cat-buy" data-buy-item="${item.id}">Comprar per ${item.costTickets} tiquets</button>`;
    } else {
      action = `<button type="button" class="cat-buy" disabled>Et falten ${status.missingTickets} tiquets</button>`;
    }
    const compatibility = item.kind === 'lens'
      ? (lensNeedsReflex ? 'Equipa primer una rèflex' : 'Compatible amb la rèflex activa')
      : sheet.typeLabel;
    const sensor = item.kind === 'camera'
      ? sheet.typeLabel.replace('Rèflex · ', 'Sensor ')
      : 'Objectiu intercanviable';
    const right = `
      <div class="cat-illus">${illustrationSvg(sheet.illustration)}</div>
      <p class="cat-desc">${esc(item.description)}</p>
      <div class="cat-tech-grid" aria-label="Fitxa tècnica">
        <div><span>TIPUS</span><b>${esc(sheet.typeLabel)}</b></div>
        <div><span>ESTAT</span><b class="is-${status.kind}">${esc(statusLabel(status))}</b></div>
        <div><span>FORMAT</span><b>${esc(sensor)}</b></div>
        <div class="cat-tech-compat ${lensNeedsReflex ? 'is-warning' : 'is-ok'}"><span>COMPATIBILITAT</span><b>${esc(compatibility)}</b></div>
      </div>
      ${lensNeedsReflex && status.kind === 'owned' ? '<p class="cat-hint cat-gear-hint">Aquest objectiu és teu, però primer has d\'equipar-te amb una càmera rèflex.</p>' : ''}
      ${action}
      ${this.noticeHtml()}
    `;
    return [left, right];
  }

  private renderComplements(group: ComplementGroup, profile: PlayerProfile): [string, string] {
    const def = COMPLEMENT_GROUPS.find((g) => g.group === group);
    if (!def) return ['', ''];
    const rows = def.options.map((o) => {
      const status = complementStatus(o, profile);
      const equipped = isComplementEquipped(group, o.id, profile);
      let btn: string;
      if (equipped) btn = `<button type="button" class="cat-mini is-done" disabled>Equipat</button>`;
      else if (status.kind === 'owned') btn = `<button type="button" class="cat-mini" data-complement="${group}:${o.id}">Equipar</button>`;
      else if (status.kind === 'available') btn = `<button type="button" class="cat-mini" data-complement="${group}:${o.id}">Comprar per ${o.costTickets} tiquets</button>`;
      else btn = `<button type="button" class="cat-mini" disabled>Et falten ${status.missingTickets} tiquets</button>`;
      return `<li class="cat-comp">
        <div class="cat-comp-head"><b>${esc(o.label)}</b><span>${o.costTickets} tiquets</span></div>
        ${o.description ? `<p>${esc(o.description)}</p>` : ''}
        <div class="cat-comp-foot">${stampHtml(status)}${btn}</div>
      </li>`;
    }).join('');
    const left = `
      <p class="cat-kicker">Complements</p>
      <h1 class="cat-title is-item">${esc(def.title)}</h1>
      <ul class="cat-comps">${rows}</ul>
    `;
    const right = `
      <div class="cat-illus">${illustrationSvg(def.illustration)}</div>
      <p class="cat-desc">${
        group === 'opticalFilter'
          ? 'Es munten davant de l’objectiu i canvien la llum de la foto. Alguns també s’obtenen de franc amb les pràctiques del curs.'
          : 'S’acoblen a la càmera i es veuen al teu personatge. En comprar-ne un, queda equipat al moment.'
      }</p>
      <p class="cat-hint">També els pots canviar al Full del personatge (K).</p>
      ${this.noticeHtml()}
    `;
    return [left, right];
  }
}
