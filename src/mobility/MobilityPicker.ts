import type { PlayerController } from '../PlayerController';
import { MOBILITY_MODES, MOBILITY_ORDER, type MobilityMode } from './MobilityModes';

/**
 * Selector de desplaçament (s'obre des del menú de pausa): quatre targetes grans
 * per triar a peu, corrent, patinet o bici. Tecles 1-4 per triar i Esc per tancar.
 */
export class MobilityPicker {
  private readonly root: HTMLDivElement;
  private open = false;

  constructor(private readonly player: PlayerController) {
    injectStyles();
    this.root = document.createElement('div');
    this.root.id = 'ffc-mobility-picker';
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-label', 'Com et vols desplaçar?');
    this.root.addEventListener('click', (e) => {
      if (e.target === this.root) this.toggle(false);
    });
    document.body.appendChild(this.root);

    // En fase de captura perquè Esc no obri també el menú de pausa
    window.addEventListener(
      'keydown',
      (e) => {
        if (!this.open) return;
        if (e.code === 'Escape') {
          e.stopImmediatePropagation();
          this.toggle(false);
        } else if (/^Digit[1-4]$/.test(e.code)) {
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
    if (this.open) this.render();
    this.root.classList.toggle('is-open', this.open);
  }

  private choose(mode: MobilityMode | undefined): void {
    if (!mode) return;
    if (this.player.setMobilityMode(mode)) this.toggle(false);
  }

  private render(): void {
    const current = this.player.getMobilityMode();
    const parked = this.player.getParkedMobility();
    const cards = MOBILITY_ORDER.map((id, i) => {
      const m = MOBILITY_MODES[id];
      // Velocitat relativa (1-4 punts): l'escala del joc no és la del món real
      const dots = '●'.repeat(i + 1) + '○'.repeat(MOBILITY_ORDER.length - i - 1);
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
      <div class="mp-panel glass">
        <h2>Com et vols moure per Calella?</h2>
        <div class="mp-grid">${cards}</div>
        <p class="mp-foot"><span class="hud-key">X</span> canvia de mode en qualsevol moment · per fer fotos baixes del vehicle i el deixes aparcat</p>
      </div>`;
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
    #ffc-mobility-picker { position: fixed; inset: 0; z-index: 60; display: none; align-items: center; justify-content: center;
      background: rgba(20, 14, 10, 0.45); backdrop-filter: blur(3px); }
    #ffc-mobility-picker.is-open { display: flex; }
    #ffc-mobility-picker .mp-panel { padding: 22px 24px 16px; border-radius: 18px; max-width: min(760px, 94vw); color: #fdf6e9; }
    #ffc-mobility-picker h2 { margin: 0 0 14px; font-size: 18px; font-weight: 700; letter-spacing: .01em; }
    #ffc-mobility-picker .mp-grid { display: grid; grid-template-columns: repeat(4, minmax(120px, 1fr)); gap: 12px; }
    #ffc-mobility-picker .mp-card { position: relative; display: flex; flex-direction: column; align-items: flex-start; gap: 4px; padding: 14px 12px 12px;
      border-radius: 14px; border: 1.5px solid rgba(253, 230, 190, 0.28); background: rgba(30, 21, 15, 0.55); color: inherit; text-align: left; cursor: pointer; }
    #ffc-mobility-picker .mp-card:hover { border-color: rgba(253, 186, 116, 0.8); }
    #ffc-mobility-picker .mp-card.is-on { border-color: #fdba74; background: rgba(184, 90, 58, 0.55); }
    #ffc-mobility-picker .mp-ico { font-size: 30px; line-height: 1; }
    #ffc-mobility-picker .mp-lbl { font-weight: 700; font-size: 15px; }
    #ffc-mobility-picker .mp-desc { font-size: 11.5px; opacity: .82; min-height: 2.4em; }
    #ffc-mobility-picker .mp-speed { font-size: 11px; color: #fdba74; font-weight: 600; }
    #ffc-mobility-picker .mp-card .hud-key { position: absolute; top: 8px; right: 8px; }
    #ffc-mobility-picker .mp-foot { margin: 12px 0 0; font-size: 11.5px; opacity: .75; }
    @media (max-width: 720px) { #ffc-mobility-picker .mp-grid { grid-template-columns: repeat(2, 1fr); } }
  `;
  document.head.appendChild(css);
}
