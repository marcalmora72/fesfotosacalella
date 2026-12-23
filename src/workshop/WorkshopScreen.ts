import * as THREE from 'three';
import type { GearMountSound } from '../audio/ProceduralSounds';
import { lensAvailability, type CameraSystem } from '../CameraSystem';
import {
  CAMERA_ACCESSORIES,
  CAMERA_FINISHES,
  CAMERA_SUPPORTS,
  LENS_HOODS,
  LENS_RINGS,
  OPTICAL_FILTERS,
  QUICK_COLORS,
  type CosmeticOption,
  type CustomizationManager,
} from '../CustomizationManager';
import type { CameraTierId, GearCustomization, LensId, PlayerProfile } from '../types';
import { ALL_LENSES, CAMERA_INFO, LENS_INFO, WORKSHOP_TIERS } from '../ui/gearInfo';
import { uiIcon } from '../ui/icons';
import { CameraWorkshop, type WorkshopSlot } from './CameraWorkshop';
import { workshopStats, type CameraSetup } from './workshopStats';
import './workshop.css';

/**
 * Taller de càmeres (maqueta de l'usuari, 23-12-2026): sis ranures a l'esquerra, la càmera per
 * peces al banc i les barres a baix a la dreta. El que es tria només es prova, i les barres ho
 * comparen amb el que es porta; «Equipar» (Enter) ho aplica. Aquí es munta el que ja es té: les
 * peces noves es compren a la Botiga, i només els acabats es poden pagar aquí mateix.
 */

export interface WorkshopScreenDeps {
  profile: PlayerProfile;
  customization: CustomizationManager;
  cameraSystem: CameraSystem;
  /** Es crida després d'equipar (punts, equip...) per refrescar el HUD. */
  onChanged?: () => void;
  /** Acabat acabat de pagar i ja posat (id de l'opció). */
  onUnlocked?: (optionId: string) => void;
  playGearMount?: (kind: GearMountSound) => void;
  openCatalog?: () => void;
}

type GearField = 'opticalFilter' | 'hood' | 'support' | 'accessory' | 'cameraFinish' | 'lensRing' | 'gripColor';

const svg = (d: string): string =>
  `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;

const SLOTS: { id: WorkshopSlot; label: string; icon: string }[] = [
  { id: 'body', label: 'Cos', icon: uiIcon('photo') },
  { id: 'lens', label: 'Objectiu', icon: svg('<ellipse cx="12" cy="5" rx="7" ry="2.4"/><path d="M5 5v5l1.5 1.5V17L8 20.500h8L17.5 17v-5.500L19 10V5M5 10c3 1.8 11 1.8 14 0M6.5 14.500c3 1.5 8 1.5 11 0"/>') },
  { id: 'front', label: 'Filtre / Para-sol', icon: svg('<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="6"/><path d="M9 11a3.2 3.2 0 0 1 2.5-2.3"/>') },
  { id: 'support', label: 'Estabilització', icon: svg('<path d="M8 3h8v5H8zM12 8v4M12 12l-5 9M12 12l5 9M12 12v8"/>') },
  { id: 'accessory', label: 'Accessoris', icon: svg('<path d="M6 3h12v7H6zM9 10h6v7H9zM10.5 17h3v3h-3zM9 6.500h6"/>') },
  { id: 'finish', label: 'Acabat', icon: svg('<path d="M7 10h7v11H7zM8.5 10V7h4v3M10 7V5M16 5h.01M18.5 3.500h.01M18.5 6.500h.01M21 5h.01"/>') },
];

const GEAR_LISTS: Record<Exclude<GearField, 'gripColor'>, CosmeticOption[]> = {
  opticalFilter: OPTICAL_FILTERS,
  hood: LENS_HOODS,
  support: CAMERA_SUPPORTS,
  accessory: CAMERA_ACCESSORIES,
  cameraFinish: CAMERA_FINISHES,
  lensRing: LENS_RINGS,
};

const SHOP_NOTE = "<p class=\"ws-note\">Aquí hi ha el que ja tens. La resta es compra a la Botiga.</p>";
const NO_EFFECT = '<p class="ws-note">De moment no canvia la foto.</p>';

export class WorkshopScreen {
  private readonly overlay: HTMLDivElement;
  private readonly wrap: HTMLElement;
  private readonly options: HTMLElement;
  private readonly equipBtn: HTMLButtonElement;
  private readonly slider: HTMLInputElement;

  private renderer: THREE.WebGLRenderer | null = null;
  private workshop: CameraWorkshop | null = null;
  private resizeObs: ResizeObserver | null = null;
  private slot: WorkshopSlot | null = null;
  /** El que es prova, encara sense equipar. */
  private draft!: CameraSetup;
  private message = '';
  private readonly held = new Set<string>();
  private rafId = 0;
  private lastFrame = 0;

  constructor(private readonly deps: WorkshopScreenDeps) {
    this.overlay = document.createElement('div');
    this.overlay.className = 'ws-overlay';
    this.overlay.setAttribute('role', 'dialog');
    this.overlay.setAttribute('aria-label', 'Taller de càmeres');
    this.overlay.innerHTML = `
      <div class="ws-stage"></div>
      <div class="ws-empty"><p>Aquí es desmunten les càmeres rèflex peça per peça, i ara no en portes cap.</p>
        <p>Si ja en tens una, posa-te-la a «Equip fotogràfic». Si no, n’hi ha al catàleg.</p>
        <button type="button" data-act="catalog">Obrir el catàleg</button></div>
      <section class="ws-panel">
        <div class="ws-slots" role="group" aria-label="Ranures de la càmera"></div>
        <div class="ws-options"></div>
      </section>
      <dl class="ws-stats"></dl>
      <footer class="ws-foot">
        <p class="ws-msg" role="status"></p>
        <label class="ws-range"><span>Separació</span><input type="range" min="0" max="100" value="0" data-explode aria-label="Separació de les peces" /></label>
        <button type="button" data-act="rotate"><kbd>R</kbd> Girar</button>
        <button type="button" data-act="explode"><kbd>E</kbd> <span>Desmuntar</span></button>
        <button type="button" class="ws-equip" data-act="equip"><kbd>Enter</kbd> <span>Equipar</span></button>
      </footer>`;
    document.body.appendChild(this.overlay);
    const find = <T extends HTMLElement>(sel: string) => this.overlay.querySelector(sel) as T;
    this.wrap = find('.ws-stage');
    this.options = find('.ws-options');
    this.equipBtn = find('[data-act="equip"]');
    this.slider = find('[data-explode]');

    this.overlay.addEventListener('click', (e) => this.onClick(e));
    this.overlay.addEventListener('input', (e) => {
      const t = e.target as HTMLInputElement;
      if (t === this.slider) this.workshop?.setExplode(Number(t.value) / 100);
      else if (t.type === 'color') this.setGear('gripColor', t.value, false);
    });
    // Mentre el taller és obert, les tecles no mouen el jugador ni obren altres panells (Esc la porta ScreenManager)
    window.addEventListener('keydown', (e) => this.onKeyDown(e), true);
    window.addEventListener('keyup', (e) => this.held.delete(e.code), true);
    window.addEventListener('blur', () => this.held.clear());
  }

  isVisible(): boolean {
    return this.overlay.classList.contains('open');
  }

  open(): void {
    if (this.isVisible()) return;
    this.draft = this.equipped();
    this.slot = null;
    this.message = '';
    this.overlay.classList.add('open');
    const canOpen = WORKSHOP_TIERS.includes(this.draft.tier);
    this.overlay.classList.toggle('is-empty', !canOpen);
    if (!canOpen) return;

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.wrap.append(renderer.domElement);
    this.renderer = renderer;
    this.workshop = new CameraWorkshop(renderer, this.wrap, {
      onSound: (kind) => this.deps.playGearMount?.(kind),
      onExplode: (value, target) => {
        this.slider.value = String(Math.round(value * 100));
        (this.overlay.querySelector('[data-act="explode"] span') as HTMLElement).textContent = target > 0 ? 'Muntar' : 'Desmuntar';
      },
    });
    this.render();
    this.workshop.setSetup(this.draft);
    this.resizeObs = new ResizeObserver(() => this.resize());
    this.resizeObs.observe(this.wrap);
    this.resize();
    this.workshop.enter();
    this.lastFrame = performance.now();
    this.rafId = requestAnimationFrame((t) => this.loop(t));
  }

  /** Surt sense aplicar el que només s'estava provant, i no deixa res a la memòria de vídeo. */
  close(): void {
    this.overlay.classList.remove('open');
    if (!this.renderer) return;
    cancelAnimationFrame(this.rafId);
    this.held.clear();
    this.resizeObs?.disconnect();
    this.resizeObs = null;
    this.workshop?.dispose();
    this.workshop = null;
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
    this.renderer = null;
  }

  // ---------------------------------------------------------------------------

  private equipped(): CameraSetup {
    const { activeCamera, activeLens } = this.deps.cameraSystem.getState();
    return { tier: activeCamera, lens: activeLens, gear: { ...this.deps.profile.gear } };
  }

  private lenses(tier: CameraTierId): LensId[] {
    const { borrowedLens } = this.deps.cameraSystem.getState();
    return ALL_LENSES.filter((id) => lensAvailability(tier, id, this.deps.profile.unlockedLenses, borrowedLens).ok);
  }

  private owned(o: CosmeticOption): boolean {
    return this.deps.customization.isUnlocked(o.id, o.costTickets, this.deps.profile);
  }

  /** Camps que canvien si s'equipa el que es prova, i acabats que abans s'han de pagar. */
  private changes(): { gear: GearField[]; any: boolean; unpaid: CosmeticOption[]; cost: number } {
    const now = this.equipped();
    const gear = ([...Object.keys(GEAR_LISTS), 'gripColor'] as GearField[]).filter((f) => this.draft.gear[f] !== now.gear[f]);
    const unpaid = gear.flatMap((f) => (f === 'gripColor' ? [] : GEAR_LISTS[f].filter((o) => o.id === this.draft.gear[f] && !this.owned(o))));
    return {
      gear,
      any: gear.length > 0 || this.draft.tier !== now.tier || this.draft.lens !== now.lens,
      unpaid,
      cost: unpaid.reduce((sum, o) => sum + o.costTickets, 0),
    };
  }

  private equip(): void {
    const { profile, customization, cameraSystem } = this.deps;
    const { gear, any, unpaid, cost } = this.changes();
    if (!any) return;
    if (cost > profile.tickets) {
      this.message = `Et falten ${cost - profile.tickets} punts per a aquest acabat.`;
      this.render();
      return;
    }
    for (const o of unpaid) customization.unlockOrEquipOption(o.id, o.costTickets, profile, () => undefined);
    const target = profile.gear as unknown as Record<GearField, string>;
    for (const f of gear) target[f] = this.draft.gear[f];
    cameraSystem.setGearCustomization(profile.gear);
    const now = this.equipped();
    if (this.draft.tier !== now.tier) cameraSystem.selectCameraTier(this.draft.tier, profile);
    if (this.draft.lens !== cameraSystem.getState().activeLens) cameraSystem.selectLens(this.draft.lens, profile);
    customization.save(profile);
    this.message = cost ? `Comprat i equipat (−${cost} punts).` : 'Equipat.';
    this.deps.playGearMount?.('lock');
    for (const o of unpaid) this.deps.onUnlocked?.(o.id);
    this.deps.onChanged?.();
    this.render();
  }

  private setGear(field: GearField, value: string, rerender = true): void {
    this.apply({ ...this.draft, gear: { ...this.draft.gear, [field]: value } as GearCustomization }, rerender);
  }

  private apply(next: CameraSetup, rerender = true): void {
    this.draft = next;
    this.message = '';
    this.workshop?.setSetup(next);
    if (rerender) this.render();
    else this.renderStatus();
  }

  // ---------------------------------------------------------------------------

  private label(field: Exclude<GearField, 'gripColor'>): string {
    return GEAR_LISTS[field].find((o) => o.id === this.draft.gear[field])?.label ?? '';
  }

  private summary(slot: WorkshopSlot): string {
    const g = this.draft.gear;
    switch (slot) {
      case 'body':
        return CAMERA_INFO[this.draft.tier].label;
      case 'lens':
        return LENS_INFO[this.draft.lens].label;
      case 'front':
        return [g.opticalFilter, g.hood].every((v) => v === 'cap')
          ? 'Cap peça'
          : [g.opticalFilter !== 'cap' && this.label('opticalFilter').replace(/ \(.*/, ''), g.hood !== 'cap' && 'Para-sol'].filter(Boolean).join(' + ');
      case 'support':
        return g.support === 'cap' ? 'Cap peça' : this.label('support');
      case 'accessory':
        return g.accessory === 'cap' ? 'Cap peça' : this.label('accessory');
      case 'finish':
        return this.label('cameraFinish');
    }
  }

  private changed(slot: WorkshopSlot): boolean {
    const now = this.equipped();
    const differs = (...fields: GearField[]) => fields.some((f) => now.gear[f] !== this.draft.gear[f]);
    switch (slot) {
      case 'body':
        return now.tier !== this.draft.tier;
      case 'lens':
        return now.lens !== this.draft.lens;
      case 'front':
        return differs('opticalFilter', 'hood');
      case 'finish':
        return differs('cameraFinish', 'lensRing', 'gripColor');
      default:
        return differs(slot);
    }
  }

  private render(): void {
    const focused = document.activeElement as HTMLElement | null;
    const key = focused && this.overlay.contains(focused) ? focused.dataset.key : undefined;
    this.overlay.classList.toggle('has-slot', this.slot !== null);
    this.overlay.querySelector('.ws-slots')!.innerHTML = SLOTS.map(
      (s) =>
        `<button type="button" data-slot="${s.id}" data-key="slot-${s.id}" class="${s.id === this.slot ? 'active' : ''}${this.changed(s.id) ? ' changed' : ''}" aria-pressed="${s.id === this.slot}" aria-label="${s.label}: ${this.summary(s.id)}">${s.icon}<span><strong>${s.label}</strong><small>${this.summary(s.id)}</small></span></button>`
    ).join('');
    this.options.innerHTML = this.slot ? this.renderOptions(this.slot) : '';
    this.renderStatus();
    if (key) this.overlay.querySelector<HTMLElement>(`[data-key="${CSS.escape(key)}"]`)?.focus({ preventScroll: true });
  }

  private renderStatus(): void {
    const { any, cost } = this.changes();
    this.equipBtn.disabled = !any;
    (this.equipBtn.querySelector('span') as HTMLElement).textContent = !any ? 'Equipat' : cost ? `Comprar i equipar · ${cost} punts` : 'Equipar';
    this.overlay.querySelector('.ws-msg')!.textContent = this.message;
    this.overlay.querySelector('.ws-stats')!.innerHTML = workshopStats(this.draft, this.equipped())
      .map((s) => {
        const pct = (v: number) => `${(v * 100).toFixed(1)}%`;
        const bar = s.pending
          ? '<i class="ws-bar off"></i>'
          : `<i class="ws-bar"><b style="width:${pct(s.level)}"></b>${s.delta ? `<u class="${s.level >= s.equipped ? 'up' : 'down'}" style="left:${pct(Math.min(s.level, s.equipped))};width:${pct(Math.abs(s.level - s.equipped))}"></u>` : ''}<em style="left:${pct(s.equipped)}"></em></i>`;
        const delta = s.delta ? ` <span class="${s.level >= s.equipped ? 'up' : 'down'}">(${s.delta})</span>` : '';
        return `<div class="${s.pending ? 'pending' : ''}"><dt>${s.label}</dt>${bar}<dd>${s.value}${delta}</dd></div>`;
      })
      .join('');
  }

  private group(title: string, body: string): string {
    return `<div class="ws-group"><h3>${title}</h3><div class="ws-list">${body}</div></div>`;
  }

  private option(data: string, label: string, active: boolean, price = ''): string {
    return `<button type="button" ${data} data-key="${data.replaceAll('"', '')}" class="${active ? 'active' : ''}" aria-pressed="${active}">${label}${price ? `<small>${price}</small>` : ''}</button>`;
  }

  /** `buy` ensenya també les que encara s'han de pagar (només els acabats). */
  private gearOptions(field: Exclude<GearField, 'gripColor'>, buy = false): string {
    return GEAR_LISTS[field]
      .filter((o) => buy || this.owned(o))
      .map((o) => this.option(`data-field="${field}" data-value="${o.id}"`, o.label, this.draft.gear[field] === o.id, this.owned(o) ? '' : `${o.costTickets} punts`))
      .join('');
  }

  private renderOptions(slot: WorkshopSlot): string {
    switch (slot) {
      case 'body':
        return (
          this.group(
            'Càmera',
            WORKSHOP_TIERS.filter((id) => this.deps.profile.unlockedCameras.includes(id) || id === this.draft.tier)
              .map((id) => this.option(`data-tier="${id}"`, CAMERA_INFO[id].label, id === this.draft.tier))
              .join('')
          ) + `<p class="ws-note">${CAMERA_INFO[this.draft.tier].spec}</p>${SHOP_NOTE}`
        );
      case 'lens':
        return (
          this.group(
            'Objectiu',
            this.lenses(this.draft.tier)
              .map((id) => this.option(`data-lens="${id}"`, LENS_INFO[id].label, id === this.draft.lens))
              .join('')
          ) + `<p class="ws-note">${LENS_INFO[this.draft.lens].spec}</p>${SHOP_NOTE}`
        );
      case 'front':
        return this.group('Filtre', this.gearOptions('opticalFilter')) + this.group('Para-sol', this.gearOptions('hood')) + SHOP_NOTE;
      case 'support':
        return this.group('Base', this.gearOptions('support')) + NO_EFFECT + SHOP_NOTE;
      case 'accessory':
        return this.group('Sabata superior', this.gearOptions('accessory')) + NO_EFFECT + SHOP_NOTE;
      case 'finish': {
        const cur = this.draft.gear.gripColor.toLowerCase();
        const swatches = QUICK_COLORS.gripColor
          .map((c) => `<button type="button" class="ws-swatch${c === cur ? ' active' : ''}" style="background:${c}" data-field="gripColor" data-value="${c}" data-key="grip-${c}" aria-label="Color ${c}"></button>`)
          .join('');
        return (
          this.group('Metall', this.gearOptions('cameraFinish', true)) +
          this.group("Anell de l'objectiu", this.gearOptions('lensRing', true)) +
          `<div class="ws-group"><h3>Folre</h3><div class="ws-colors">${swatches}<label class="ws-swatch ws-custom" title="Un altre color"><input type="color" value="${cur}" aria-label="Un altre color" /></label></div></div>`
        );
      }
    }
  }

  private onClick(e: Event): void {
    const el = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
    if (!el) return;
    const d = el.dataset;
    if (d.slot) {
      // Tornar a prémer la ranura activa torna a la càmera sencera
      this.slot = this.slot === d.slot ? null : (d.slot as WorkshopSlot);
      this.message = '';
      this.workshop?.setFocus(this.slot);
      this.render();
      this.options.scrollTop = 0;
      this.resize();
    } else if (d.act === 'rotate') this.workshop?.turn(Math.PI / 4);
    else if (d.act === 'explode') this.workshop?.toggle();
    else if (d.act === 'equip') this.equip();
    else if (d.act === 'catalog') this.deps.openCatalog?.();
    else if (d.tier) {
      const tier = d.tier as CameraTierId;
      const fits = this.lenses(tier);
      this.apply({ ...this.draft, tier, lens: fits.includes(this.draft.lens) ? this.draft.lens : fits[0] });
    } else if (d.lens) this.apply({ ...this.draft, lens: d.lens as LensId });
    else if (d.field && d.value) this.setGear(d.field as GearField, d.value);
  }

  private onKeyDown(e: KeyboardEvent): void {
    if (!this.renderer) return;
    e.stopImmediatePropagation();
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const target = e.target as HTMLElement | null;
    if ((e.code === 'ArrowLeft' || e.code === 'ArrowRight') && !target?.matches?.('input')) this.held.add(e.code);
    else if (e.repeat) return;
    // Enter damunt d'un botó triat amb el teclat ha de prémer aquell botó
    else if (e.code === 'Enter' && target?.matches?.('button:focus-visible, input') && this.overlay.contains(target)) return;
    else if (e.code === 'KeyR') this.workshop?.turn(Math.PI / 4);
    else if (e.code === 'KeyE') this.workshop?.toggle();
    else if (e.code === 'Enter') this.equip();
    else return;
    e.preventDefault();
  }

  private resize(): void {
    if (!this.renderer) return;
    const w = Math.max(1, this.wrap.clientWidth);
    const h = Math.max(1, this.wrap.clientHeight);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(w, h, false);
    const panel = this.overlay.querySelector('.ws-panel') as HTMLElement;
    const foot = this.overlay.querySelector('.ws-foot') as HTMLElement;
    // Amb la pantalla dreta, la llista és a sota i no al costat
    const below = panel.offsetWidth > w * 0.7;
    this.workshop?.resize(w, h, below ? 0 : panel.offsetLeft + panel.offsetWidth, below ? h - panel.offsetTop : foot.offsetHeight);
  }

  private loop(now: number): void {
    if (!this.workshop) return;
    const dt = Math.min(0.05, (now - this.lastFrame) / 1000);
    this.lastFrame = now;
    const turn = (this.held.has('ArrowRight') ? 1 : 0) - (this.held.has('ArrowLeft') ? 1 : 0);
    if (turn) this.workshop.turn(turn * dt * 2.4);
    this.workshop.update(dt);
    this.workshop.render();
    this.rafId = requestAnimationFrame((t) => this.loop(t));
  }
}
