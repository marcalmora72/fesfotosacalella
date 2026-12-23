import type { PlayerController } from '../PlayerController';
import type { PlayerProfile, VehicleFamily, VehicleWheels } from '../types';
import { ridingSkillHtml } from '../skills/SkillUi';
import { MOBILITY_ORDER, type MobilityMode } from './MobilityModes';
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

/**
 * Selector de desplaçament (s'obre des del menú de pausa): quatre targetes grans
 * per triar a peu, corrent, patinet o bici (tecles 1-4) i, a sota, el model, les rodes i el
 * color del vehicle. Aquí es porta el que ja és teu; es compra al catàleg de l'Associació.
 */
export class MobilityPicker {
  private readonly root: HTMLDivElement;
  private open = false;
  /** Vehicle que es personalitza: el que es porta o l'últim que s'ha tocat. */
  private family: VehicleFamily = 'bici';

  constructor(
    private readonly player: PlayerController,
    private readonly getProfile: () => PlayerProfile,
    private readonly onProfileChanged: () => void
  ) {
    injectStyles();
    this.root = document.createElement('div');
    this.root.id = 'ffc-mobility-picker';
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-label', 'Com et vols desplaçar?');
    this.root.addEventListener('click', (e) => {
      if (e.target === this.root) this.toggle(false);
    });
    document.body.appendChild(this.root);

    // En fase de captura perquè 1-4 triïn vehicle (Esc el gestiona ScreenManager)
    window.addEventListener(
      'keydown',
      (e) => {
        if (!this.open) return;
        if (/^Digit[1-4]$/.test(e.code)) {
          e.stopImmediatePropagation();
          this.choose(MOBILITY_ORDER[Number(e.code.slice(5)) - 1]);
        }
      },
      { capture: true }
    );
    player.addMobilityListener(() => {
      if (this.open) this.render();
    });
  }

  isOpen(): boolean {
    return this.open;
  }

  toggle(force?: boolean): void {
    this.open = force ?? !this.open;
    if (this.open) {
      const mode = this.player.getMobilityMode();
      if (mode === 'patinet' || mode === 'bici') this.family = mode;
      this.render();
    }
    this.root.classList.toggle('is-open', this.open);
  }

  private choose(mode: MobilityMode | undefined): void {
    if (!mode) return;
    if (this.player.setMobilityMode(mode)) this.toggle(false);
  }

  /** Canvia el model, les rodes o el color i ho aplica al moment. */
  private customize(kind: string, id: string): void {
    const setups = this.getProfile().vehicles;
    if (kind === 'model') {
      const model = vehicleModel(id as VehicleModelId);
      this.family = model.family;
      setups[model.family].model = model.id;
    } else if (kind === 'wheels') setups[this.family].wheels = id as VehicleWheels;
    else setups[this.family].color = id;
    this.player.setVehicles(setups);
    this.onProfileChanged();
    this.render();
    this.root.querySelector<HTMLButtonElement>(`[data-kind="${kind}"][data-id="${id}"]`)?.focus();
  }

  private customHtml(): string {
    const profile = this.getProfile();
    const setup = profile.vehicles[this.family];
    const option = (kind: string, part: { id: VehicleModelId | VehicleWheels; cost: number; tagline: string }, label: string, on: boolean, art = '') => {
      const owned = ownsVehiclePart(profile, part);
      return `<button type="button" class="mp-opt ${on ? 'is-on' : ''}" data-kind="${kind}" data-id="${part.id}" aria-pressed="${on}" ${owned ? '' : 'disabled'}>
        ${art}<strong>${label}</strong><small>${owned ? part.tagline : `🔒 ${part.cost} punts al catàleg`}</small></button>`;
    };
    const models = VEHICLE_MODELS.map((m) => {
      const own = profile.vehicles[m.family];
      return option('model', m, vehicleModelLabel(m.id), m.id === setup.model, vehicleArt(m.id, vehicleColorHex(own.color), own.wheels));
    }).join('');
    const wheels = VEHICLE_WHEELS.map((w) => option('wheels', w, w.label, w.id === setup.wheels)).join('');
    const colors = VEHICLE_COLORS.map(
      (c) => `<button type="button" class="mp-color ${c.id === setup.color ? 'is-on' : ''}" data-kind="color" data-id="${c.id}" aria-pressed="${c.id === setup.color}" aria-label="${c.label}" title="${c.label}" style="--c:${c.hex}"></button>`
    ).join('');
    return `<div class="mp-custom">
      <h3>Model</h3><div class="mp-row is-models">${models}</div>
      <h3>Rodes</h3><div class="mp-row is-wheels">${wheels}</div>
      <h3>Color</h3><div class="mp-row is-colors">${colors}<span>${VEHICLE_COLORS.find((c) => c.id === setup.color)?.label ?? ''}</span></div>
    </div>`;
  }

  private render(): void {
    const current = this.player.getMobilityMode();
    const parked = this.player.getParkedMobility();
    const cards = MOBILITY_ORDER.map((id, i) => {
      const m = this.player.getMobilityConfig(id);
      // Velocitat relativa (1-5 punts): l'escala del joc no és la del món real
      const pace = Math.max(1, Math.min(5, Math.round(m.speed / 5)));
      const dots = '●'.repeat(pace) + '○'.repeat(5 - pace);
      const note = parked === id ? '🅿️ Aparcat' : `Velocitat ${dots}`;
      return `
        <button type="button" class="mp-card ${id === current ? 'is-on' : ''}" data-mode="${id}">
          <span class="mp-ico">${m.icon}</span>
          <span class="mp-lbl">${m.label}</span>
          <span class="mp-desc">${m.desc}</span>
          <span class="mp-speed">${note}</span>
          <span class="hud-key">${i + 1}</span>
        </button>`;
    }).join('');
    this.root.innerHTML = `
      <div class="mp-panel">
        <h2>Vehicles i mobilitat</h2>
        <div class="mp-grid">${cards}</div>
        ${this.customHtml()}
        <div class="mp-upgrade">${ridingSkillHtml(this.getProfile())}</div>
        <p class="mp-foot"><span class="hud-key">B</span> obre i tanca aquesta pantalla · <span class="hud-key">1</span>-<span class="hud-key">4</span> trien · per fer fotos baixes del vehicle i el deixes aparcat</p>
      </div>`;
    this.root.querySelectorAll<HTMLButtonElement>('[data-kind]').forEach((btn) => {
      btn.addEventListener('click', () => this.customize(btn.dataset.kind ?? '', btn.dataset.id ?? ''));
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-mode]').forEach((btn) => {
      btn.addEventListener('click', () => this.choose(btn.dataset.mode as MobilityMode));
    });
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
    #ffc-mobility-picker h2 { margin: 0 0 14px; font-size: 18px; font-weight: 700; letter-spacing: .04em; color: var(--ui-accent); }
    #ffc-mobility-picker .mp-grid { display: grid; grid-template-columns: repeat(4, minmax(120px, 1fr)); gap: 12px; }
    #ffc-mobility-picker .mp-card { position: relative; display: flex; flex-direction: column; align-items: flex-start; gap: 4px; padding: 14px 12px 12px;
      border-radius: 14px; border: 1px solid var(--ui-line); background: var(--ui-card); color: inherit; text-align: left; cursor: pointer; }
    #ffc-mobility-picker .mp-card:hover { border-color: var(--ui-accent); background: var(--ui-hover); }
    #ffc-mobility-picker .mp-card.is-on { border-color: var(--ui-accent); background: var(--ui-hover); box-shadow: inset 0 0 0 1px rgba(251, 146, 60, .3); }
    #ffc-mobility-picker .mp-ico { font-size: 30px; line-height: 1; }
    #ffc-mobility-picker .mp-lbl { font-weight: 700; font-size: 15px; }
    #ffc-mobility-picker .mp-desc { font-size: 11.5px; opacity: .82; min-height: 2.4em; }
    #ffc-mobility-picker .mp-speed { font-size: 11px; color: #fdba74; font-weight: 600; }
    #ffc-mobility-picker .mp-card .hud-key { position: absolute; top: 8px; right: 8px; }
    #ffc-mobility-picker .mp-custom { display: grid; grid-template-columns: auto 1fr; gap: 10px 14px; align-items: center; margin-top: 14px; }
    #ffc-mobility-picker .mp-custom h3 { margin: 0; font-size: 12.5px; font-weight: 700; color: var(--ui-soft); }
    #ffc-mobility-picker .mp-row { display: grid; gap: 8px; }
    #ffc-mobility-picker .is-models { grid-template-columns: repeat(4, 1fr); }
    #ffc-mobility-picker .is-wheels { grid-template-columns: repeat(3, 1fr); }
    #ffc-mobility-picker .mp-opt { display: grid; gap: 2px; padding: 8px 10px; border-radius: 11px; border: 1px solid var(--ui-line); background: var(--ui-card); color: inherit; font: inherit; text-align: left; cursor: pointer; }
    #ffc-mobility-picker .mp-opt svg { width: 100%; height: 56px; margin-bottom: 4px; border-radius: 8px; background: #a9b4c4; }
    #ffc-mobility-picker .mp-opt strong { font-size: 13px; }
    #ffc-mobility-picker .mp-opt small { font-size: 11px; color: var(--ui-soft); }
    #ffc-mobility-picker .mp-opt:hover:not(:disabled) { border-color: var(--ui-accent); }
    #ffc-mobility-picker .mp-opt.is-on { border-color: var(--ui-accent); background: var(--ui-hover); box-shadow: inset 0 0 0 1px rgba(251, 146, 60, .3); }
    #ffc-mobility-picker .mp-opt:disabled { cursor: default; }
    #ffc-mobility-picker .mp-opt:disabled svg, #ffc-mobility-picker .mp-opt:disabled strong { opacity: .5; }
    #ffc-mobility-picker .is-colors { display: flex; align-items: center; gap: 10px; font-size: 12.5px; }
    #ffc-mobility-picker .mp-color { width: 32px; height: 32px; padding: 0; border-radius: 50%; border: 2px solid rgba(255, 255, 255, .28); background: var(--c); cursor: pointer; }
    #ffc-mobility-picker .mp-color.is-on { outline: 2px solid var(--ui-accent); outline-offset: 3px; }
    #ffc-mobility-picker .mp-upgrade { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 4px 12px; margin-top: 12px; padding: 9px 12px; border: 1px dashed var(--ui-line); border-radius: 12px; font-size: 12px; color: var(--ui-soft); }
    #ffc-mobility-picker .mp-foot { margin: 12px 0 0; font-size: 11.5px; opacity: .75; }
    @media (max-width: 720px) { #ffc-mobility-picker .mp-grid, #ffc-mobility-picker .is-models { grid-template-columns: repeat(2, 1fr); } }
  `;
  document.head.appendChild(css);
}
