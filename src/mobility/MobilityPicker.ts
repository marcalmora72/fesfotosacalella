import type { PlayerController } from '../PlayerController';
import type { TravelDistances } from '../progression/ProgressionStore';
import type { PlayerProfile, VehicleFamily, VehicleSetup, VehicleWheels } from '../types';
import { ridingSkillHtml } from '../skills/SkillUi';
import { tripsText } from './CarriletTickets';
import { formatKm } from './MobilityModes';
import {
  VEHICLE_COLORS,
  VEHICLE_MODELS,
  VEHICLE_WHEELS,
  ownsVehiclePart,
  vehicleArt,
  vehicleColorHex,
  vehicleModel,
  vehicleModelLabel,
  type VehicleModelId,
} from './VehicleCatalog';

export interface MobilityPickerOptions {
  player: PlayerController;
  getProfile: () => PlayerProfile;
  onProfileChanged: () => void;
  /** Metres acumulats de cada manera de desplaçar-se. */
  getDistances: () => TravelDistances;
  onClose: () => void;
  onOpenCarrilet: () => void;
  onOpenCatalog: (optionId: string) => void;
}

type Choice = 'a_peu' | 'carrilet' | VehicleModelId;
const CHOICES: readonly Choice[] = ['a_peu', ...VEHICLE_MODELS.map((m) => m.id), 'carrilet'];
const isVehicle = (id: Choice): id is VehicleModelId => id !== 'a_peu' && id !== 'carrilet';

/**
 * Selector de desplaçament: a peu, els quatre vehicles o el Carrilet (tecles 1-6). Les rodes i el
 * color només surten quan hi ha un vehicle triat, i són els d'aquell vehicle. Aquí es porta el que
 * ja és teu; es compra al catàleg de l'Associació.
 */
export class MobilityPicker {
  private readonly root: HTMLDivElement;
  private open = false;
  /** Vehicle triat: el que es porta, o un que encara no és teu i se'n mira el preu. */
  private selected: VehicleModelId | null = null;

  constructor(private readonly opts: MobilityPickerOptions) {
    injectStyles();
    this.root = document.createElement('div');
    this.root.id = 'ffc-mobility-picker';
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-label', 'Com et vols desplaçar?');
    this.root.addEventListener('click', (e) => {
      if (e.target === this.root) this.opts.onClose();
    });
    document.body.appendChild(this.root);

    // En fase de captura perquè 1-6 triïn (Esc el gestiona ScreenManager)
    window.addEventListener(
      'keydown',
      (e) => {
        if (!this.open || !/^Digit[1-6]$/.test(e.code)) return;
        e.stopImmediatePropagation();
        this.choose(CHOICES[Number(e.code.slice(5)) - 1]);
      },
      { capture: true }
    );
    opts.player.addMobilityListener(() => {
      if (this.open) this.render();
    });
  }

  isOpen(): boolean {
    return this.open;
  }

  toggle(force?: boolean): void {
    this.open = force ?? !this.open;
    if (this.open) {
      this.selected = this.riding();
      this.render();
    }
    this.root.classList.toggle('is-open', this.open);
  }

  /** Model damunt del qual es va ara, o null si es va a peu. */
  private riding(): VehicleModelId | null {
    const mode = this.opts.player.getMobilityMode();
    return mode === 'patinet' || mode === 'bici' ? this.opts.getProfile().vehicles[mode].model : null;
  }

  private choose(id: Choice): void {
    const { player } = this.opts;
    if (id === 'carrilet') return this.opts.onOpenCarrilet();
    if (id === 'a_peu') {
      player.setMobilityMode('a_peu');
      return this.opts.onClose();
    }
    const model = vehicleModel(id);
    if (ownsVehiclePart(this.opts.getProfile(), model)) {
      if (this.riding() === id) return this.opts.onClose(); // ja hi anava: tornar-lo a tocar és sortir
      this.customize(model.family, { model: id });
      player.setMobilityMode(model.family);
    }
    this.selected = id;
    this.render();
    this.root.querySelector<HTMLButtonElement>(`[data-choice="${id}"]`)?.focus();
  }

  /** Canvia el model, les rodes o el color i ho aplica al moment. */
  private customize(family: VehicleFamily, change: Partial<VehicleSetup>): void {
    const setups = this.opts.getProfile().vehicles;
    Object.assign(setups[family], change);
    this.opts.player.setVehicles(setups);
    this.opts.onProfileChanged();
  }

  private optionsHtml(id: VehicleModelId): string {
    const profile = this.opts.getProfile();
    const model = vehicleModel(id);
    const name = vehicleModelLabel(id);
    if (!ownsVehiclePart(profile, model)) {
      return `<div class="mp-custom is-locked"><p><strong>${name}</strong> · ${model.tagline}. Encara no el tens: val ${model.cost} punts.</p>
        <button type="button" class="mp-go" data-catalog="${id}">Veure’l al catàleg</button></div>`;
    }
    const setup = profile.vehicles[model.family];
    const wheels = VEHICLE_WHEELS.map((w) => {
      const owned = ownsVehiclePart(profile, w);
      const on = w.id === setup.wheels;
      return `<button type="button" class="mp-opt ${on ? 'is-on' : ''} ${owned ? '' : 'is-locked'}" ${owned ? `data-wheels="${w.id}"` : `data-catalog="${w.id}"`} aria-pressed="${on}">
        <strong>${w.label}</strong><small>${owned ? w.tagline : `🔒 ${w.cost} punts al catàleg`}</small></button>`;
    }).join('');
    const colors = VEHICLE_COLORS.map(
      (c) => `<button type="button" class="mp-color ${c.id === setup.color ? 'is-on' : ''}" data-color="${c.id}" aria-pressed="${c.id === setup.color}" aria-label="${c.label}" title="${c.label}" style="--c:${c.hex}"></button>`
    ).join('');
    return `<div class="mp-custom">
      <h3>Rodes</h3><div class="mp-row is-wheels">${wheels}</div>
      <h3>Color</h3><div class="mp-row is-colors">${colors}<span>${VEHICLE_COLORS.find((c) => c.id === setup.color)?.label ?? ''}</span>
        <button type="button" class="mp-go" data-go>Som-hi</button></div>
      </div>
      <div class="mp-upgrade">${ridingSkillHtml(profile)}</div>`;
  }

  private cardHtml(id: Choice, i: number): string {
    const profile = this.opts.getProfile();
    const current = this.riding() ?? 'a_peu';
    let art = '<span class="mp-ico">🚶</span>';
    let label = 'A peu';
    let desc = document.body.classList.contains('is-touch') ? 'Botó «Córrer» per anar més de pressa' : 'Shift per córrer';
    let note = '';
    let mode = 'a_peu';
    if (id === 'carrilet') {
      art = '<span class="mp-ico">🚌</span>';
      label = 'Carrilet';
      desc = 'De parada en parada, a l’instant';
      note = `🎫 ${tripsText(profile.carriletTrips)}`;
      mode = 'carrilet';
    } else if (isVehicle(id)) {
      const model = vehicleModel(id);
      const own = profile.vehicles[model.family];
      const setup = { ...own, model: id };
      const cfg = this.opts.player.previewVehicle(setup);
      // Velocitat relativa (1-5 punts): l'escala del joc no és la del món real
      const pace = Math.max(1, Math.min(5, Math.round(cfg.speed / 5)));
      const parked = this.opts.player.getParkedMobility() === model.family && own.model === id;
      art = vehicleArt(id, vehicleColorHex(own.color), own.wheels);
      label = vehicleModelLabel(id);
      desc = model.tagline;
      mode = model.family;
      note = !ownsVehiclePart(profile, model) ? `🔒 ${model.cost} punts` : parked ? '🅿️ Aparcat' : `Velocitat ${'●'.repeat(pace)}${'○'.repeat(5 - pace)}`;
    }
    const on = id === (this.selected ?? current);
    return `<button type="button" class="mp-card ${on ? 'is-on' : ''}" data-choice="${id}" data-mode="${mode}" aria-pressed="${on}">
      ${art}<span class="mp-lbl">${label}</span><span class="mp-desc">${desc}</span><span class="mp-speed">${note}</span><span class="hud-key">${i + 1}</span></button>`;
  }

  private render(): void {
    const d = this.opts.getDistances();
    this.root.innerHTML = `
      <div class="mp-panel">
        <header><h2>Vehicles i mobilitat</h2>
          <p class="mp-km">Has fet <strong>${formatKm(d.a_peu + d.patinet + d.bici)}</strong> · a peu ${formatKm(d.a_peu)} · patinets ${formatKm(d.patinet)} · bicis ${formatKm(d.bici)}</p></header>
        <div class="mp-grid">${CHOICES.map((id, i) => this.cardHtml(id, i)).join('')}</div>
        ${this.selected ? this.optionsHtml(this.selected) : ''}
        <p class="mp-foot"><span class="hud-key">1</span>-<span class="hud-key">6</span> trien · <span class="hud-key">Shift</span> corre a peu i dona impuls amb els vehicles · per fer fotos baixes i el deixes aparcat</p>
      </div>`;
    const on = (attr: string, fn: (value: string) => void) =>
      this.root.querySelectorAll<HTMLButtonElement>(`[data-${attr}]`).forEach((btn) => btn.addEventListener('click', () => fn(btn.getAttribute(`data-${attr}`) ?? '')));
    const update = (attr: string, id: string, change: Partial<VehicleSetup>) => {
      if (!this.selected) return;
      this.customize(vehicleModel(this.selected).family, change);
      this.render();
      this.root.querySelector<HTMLButtonElement>(`[data-${attr}="${id}"]`)?.focus();
    };
    on('choice', (id) => this.choose(id as Choice));
    on('wheels', (id) => update('wheels', id, { wheels: id as VehicleWheels }));
    on('color', (id) => update('color', id, { color: id }));
    on('catalog', (id) => this.opts.onOpenCatalog(id));
    on('go', () => this.opts.onClose());
  }
}

let stylesInjected = false;
function injectStyles(): void {
  if (stylesInjected) return;
  stylesInjected = true;
  const css = document.createElement('style');
  css.textContent = `
    #ffc-mobility-picker { position: fixed; inset: var(--nav-h) 0 0; z-index: 60; display: none; align-items: center; justify-content: center;
      background: var(--ui-scrim); backdrop-filter: blur(4px); }
    #ffc-mobility-picker.is-open { display: flex; }
    #ffc-mobility-picker .mp-panel { padding: 22px 24px 16px; border-radius: var(--ui-radius); max-width: min(820px, 94vw); max-height: calc(100% - 20px); box-sizing: border-box; overflow-y: auto; color: var(--ui-text); background: var(--ui-window); border: 1px solid var(--ui-border); box-shadow: var(--ui-shadow); }
    #ffc-mobility-picker header { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 4px 16px; margin-bottom: 14px; }
    #ffc-mobility-picker .mp-km { margin: 0; font-size: 12.5px; color: var(--ui-soft); }
    #ffc-mobility-picker .mp-km strong { color: var(--ui-text); }
    #ffc-mobility-picker h2 { margin: 0; font-size: 18px; font-weight: 700; letter-spacing: .04em; color: var(--ui-accent); }
    #ffc-mobility-picker .mp-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; }
    #ffc-mobility-picker .mp-card { position: relative; display: flex; flex-direction: column; align-items: flex-start; gap: 4px; padding: 14px 12px 12px;
      border-radius: 14px; border: 1px solid var(--ui-line); background: var(--ui-card); color: inherit; text-align: left; cursor: pointer; }
    #ffc-mobility-picker .mp-card:hover { border-color: var(--ui-accent); background: var(--ui-hover); }
    #ffc-mobility-picker .mp-card.is-on { border-color: var(--ui-accent); background: var(--ui-hover); box-shadow: inset 0 0 0 1px rgba(251, 146, 60, .3); }
    #ffc-mobility-picker .mp-ico { display: grid; place-items: center; width: 100%; height: 64px; font-size: 38px; line-height: 1; }
    #ffc-mobility-picker .mp-card svg { width: 100%; height: 64px; border-radius: 8px; background: #a9b4c4; }
    #ffc-mobility-picker .mp-lbl { font-weight: 700; font-size: 15px; }
    #ffc-mobility-picker .mp-desc { font-size: 11.5px; opacity: .82; }
    #ffc-mobility-picker .mp-speed { font-size: 11px; color: #fdba74; font-weight: 600; }
    #ffc-mobility-picker .mp-card .hud-key { position: absolute; z-index: 1; top: 8px; right: 8px; background: var(--ui-window); }
    .is-touch #ffc-mobility-picker .hud-key, .is-touch #ffc-mobility-picker .mp-foot { display: none; }
    #ffc-mobility-picker .mp-custom { display: grid; grid-template-columns: auto 1fr; gap: 10px 14px; align-items: center; margin-top: 14px; }
    #ffc-mobility-picker .mp-custom h3 { margin: 0; font-size: 12.5px; font-weight: 700; color: var(--ui-soft); }
    #ffc-mobility-picker .mp-row { display: grid; gap: 8px; }
    #ffc-mobility-picker .is-wheels { grid-template-columns: repeat(3, 1fr); }
    #ffc-mobility-picker .mp-opt { display: grid; gap: 2px; padding: 8px 10px; border-radius: 11px; border: 1px solid var(--ui-line); background: var(--ui-card); color: inherit; font: inherit; text-align: left; cursor: pointer; }
    #ffc-mobility-picker .mp-opt strong { font-size: 13px; }
    #ffc-mobility-picker .mp-opt small { font-size: 11px; color: var(--ui-soft); }
    #ffc-mobility-picker .mp-opt:hover { border-color: var(--ui-accent); }
    #ffc-mobility-picker .mp-opt.is-on { border-color: var(--ui-accent); background: var(--ui-hover); box-shadow: inset 0 0 0 1px rgba(251, 146, 60, .3); }
    #ffc-mobility-picker .mp-opt.is-locked strong { opacity: .6; }
    #ffc-mobility-picker .mp-custom.is-locked { grid-template-columns: 1fr auto; font-size: 13px; }
    #ffc-mobility-picker .mp-custom p { margin: 0; }
    #ffc-mobility-picker .mp-go { margin-left: auto; padding: 9px 18px; border: 0; border-radius: 10px; background: var(--ui-accent); color: #1c1208; font: inherit; font-weight: 700; cursor: pointer; }
    #ffc-mobility-picker .is-colors { display: flex; align-items: center; gap: 10px; font-size: 12.5px; }
    #ffc-mobility-picker .mp-color { width: 32px; height: 32px; padding: 0; border-radius: 50%; border: 2px solid rgba(255, 255, 255, .28); background: var(--c); cursor: pointer; }
    #ffc-mobility-picker .mp-color.is-on { outline: 2px solid var(--ui-accent); outline-offset: 3px; }
    #ffc-mobility-picker .mp-upgrade { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 4px 12px; margin-top: 12px; padding: 9px 12px; border: 1px dashed var(--ui-line); border-radius: 12px; font-size: 12px; color: var(--ui-soft); }
    #ffc-mobility-picker .mp-foot { margin: 12px 0 0; font-size: 11.5px; opacity: .75; }
    @media (max-height: 520px) {
      #ffc-mobility-picker .mp-panel { padding: 12px 14px 10px; }
      #ffc-mobility-picker header { margin-bottom: 8px; }
      #ffc-mobility-picker .mp-grid { grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 7px; }
      #ffc-mobility-picker .mp-card { padding: 7px; }
      #ffc-mobility-picker .mp-card svg, #ffc-mobility-picker .mp-ico { height: 42px; }
      #ffc-mobility-picker .mp-lbl { font-size: 12.5px; }
      #ffc-mobility-picker .mp-desc, #ffc-mobility-picker .mp-foot, #ffc-mobility-picker .hud-key { display: none; }
    }
  `;
  document.head.appendChild(css);
}
