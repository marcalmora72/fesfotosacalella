import type { AudioSettingsStore, SoundCategory } from './AudioSettings';
import type { CitySoundscape } from './CitySoundscape';

/**
 * Panell «So i música» (dins de Configuració, tecla U): volums de l'ambient de la
 * ciutat per famílies. La música amb Spotify és una app del mòbil del joc
 * (src/audio/MusicPlayer.ts); aquí només hi ha l'accés directe.
 */

const CATEGORY_ROWS: Array<{ id: SoundCategory; icon: string; label: string }> = [
  { id: 'mar', icon: '🌊', label: 'Mar i gavines' },
  { id: 'ciutat', icon: '🏘️', label: 'Carrers i tren R1' },
  { id: 'natura', icon: '🐦', label: 'Ocells' },
  { id: 'clima', icon: '🌧️', label: 'Pluja, vent i trons' },
  { id: 'moviment', icon: '👣', label: 'Passes, patinets i bicis' },
];

export interface SoundPanelOptions {
  store: AudioSettingsStore;
  soundscape: CitySoundscape;
  /** Obre l'app «Música» del mòbil del joc. */
  openMusicApp: () => void;
}

export class SoundPanel {
  readonly el: HTMLElement;
  private readonly opts: SoundPanelOptions;

  constructor(opts: SoundPanelOptions) {
    this.opts = opts;
    const el = document.createElement('aside');
    el.id = 'ffc-sound-panel';
    el.setAttribute('aria-label', 'So i música');
    el.style.display = 'none';
    this.el = el;
    document.body.appendChild(el);
    injectStyles();

    const s = opts.store.settings;
    el.innerHTML = `
      <label class="snd-row snd-switch"><input type="checkbox" data-k="enabled" ${s.enabled ? 'checked' : ''}/> <span>So ambient de Calella</span></label>
      <label class="snd-row"><span>🎚️ Volum general</span><input type="range" min="0" max="100" data-k="master" value="${Math.round(s.master * 100)}"/></label>
      ${CATEGORY_ROWS.map(
        (r) =>
          `<label class="snd-row"><span>${r.icon} ${r.label}</span><input type="range" min="0" max="100" data-cat="${r.id}" value="${Math.round(s.categories[r.id] * 100)}"/></label>`
      ).join('')}
      <label class="snd-row snd-switch"><input type="checkbox" data-k="crickets" ${s.crickets ? 'checked' : ''}/> <span>🦗 Grills de nit, de tant en tant</span></label>
      <p class="snd-hint" data-unlock>Fes clic o prem una tecla dins el joc perquè el navegador deixi sonar l'àudio.</p>

      <label class="snd-row"><span>🔉 Ambient mentre sona la música</span><input type="range" min="0" max="100" data-k="duckWithMusic" value="${Math.round(s.duckWithMusic * 100)}"/></label>

      <h4 class="snd-h2">🎵 Música amb Spotify <small>(opcional)</small></h4>
      <p class="snd-hint">La música és una app del mòbil del joc (tecla O → 🎵). Continua sonant encara que tanquis el mòbil.</p>
      <div class="snd-actions"><button type="button" class="snd-btn" data-open-music>📱 Obrir l'app Música</button></div>
      <p class="snd-credits">Sons ambientals sintetitzats en temps real amb Web Audio (sense mostres externes).</p>
    `;

    el.querySelectorAll<HTMLInputElement>('input[data-k], input[data-cat]').forEach((input) => {
      input.addEventListener('input', () => this.readControls());
      input.addEventListener('change', () => this.readControls());
    });
    el.querySelector('[data-open-music]')!.addEventListener('click', () => opts.openMusicApp());

    opts.soundscape.applySettings(s);
    opts.store.onChange((settings) => opts.soundscape.applySettings(settings));
  }

  toggle(force?: boolean): void {
    const open = force ?? this.el.style.display !== 'block';
    this.el.style.display = open ? 'block' : 'none';
    if (open) {
      // Calen el ratolí lliure per als controls lliscants
      if (document.pointerLockElement) document.exitPointerLock?.();
      // L'app Música del mòbil també toca el volum de l'ambient: refresca els controls
      const st = this.opts.store.settings;
      this.el.querySelectorAll<HTMLInputElement>('input[data-k]').forEach((input) => {
        const k = input.dataset.k;
        if (k === 'enabled') input.checked = st.enabled;
        else if (k === 'crickets') input.checked = st.crickets;
        else if (k === 'master') input.value = String(Math.round(st.master * 100));
        else if (k === 'duckWithMusic') input.value = String(Math.round(st.duckWithMusic * 100));
      });
      const unlockHint = this.el.querySelector('[data-unlock]') as HTMLElement;
      unlockHint.style.display = this.opts.soundscape.isRunning() ? 'none' : 'block';
    }
  }

  isOpen(): boolean {
    return this.el.style.display === 'block';
  }

  private readControls(): void {
    const s = this.opts.store.settings;
    this.el.querySelectorAll<HTMLInputElement>('input[data-k]').forEach((input) => {
      const k = input.dataset.k;
      if (k === 'enabled') s.enabled = input.checked;
      else if (k === 'crickets') s.crickets = input.checked;
      else if (k === 'master') s.master = Number(input.value) / 100;
      else if (k === 'duckWithMusic') s.duckWithMusic = Number(input.value) / 100;
    });
    this.el.querySelectorAll<HTMLInputElement>('input[data-cat]').forEach((input) => {
      s.categories[input.dataset.cat as SoundCategory] = Number(input.value) / 100;
    });
    this.opts.store.commit();
  }
}

let stylesInjected = false;
function injectStyles(): void {
  if (stylesInjected) return;
  stylesInjected = true;
  const css = document.createElement('style');
  css.textContent = `
#ffc-sound-panel .snd-h2 { margin: 16px 0 6px; font-size: 14px; color: var(--ui-accent); border-top: 1px solid var(--ui-line); padding-top: 12px; }
#ffc-sound-panel .snd-h2 small { color: var(--ui-soft); font-weight: 400; }
#ffc-sound-panel .snd-row { display: grid; grid-template-columns: 1fr 130px; align-items: center; gap: 10px; margin: 7px 0; }
#ffc-sound-panel .snd-switch { grid-template-columns: auto 1fr; font-weight: 600; }
#ffc-sound-panel input[type=range] { width: 100%; accent-color: #fb923c; }
#ffc-sound-panel input[type=checkbox] { accent-color: #fb923c; width: 16px; height: 16px; }
#ffc-sound-panel .snd-hint { color: var(--ui-soft); font-size: 12px; line-height: 1.4; margin: 6px 0; }
#ffc-sound-panel .snd-link { display: flex; gap: 6px; margin: 8px 0; }
#ffc-sound-panel .snd-link input { flex: 1; min-width: 0; padding: 7px 9px; border-radius: 8px; border: 1px solid rgba(253,186,116,0.35); background: rgba(0,0,0,0.3); color: var(--ui-text); font-size: 12px; }
#ffc-sound-panel .snd-btn { padding: 7px 11px; border-radius: 8px; border: 1px solid #fb923c; background: linear-gradient(160deg,#fb923c,#b85a3a); color: #fff; font-weight: 700; cursor: pointer; font-size: 12px; white-space: nowrap; }
#ffc-sound-panel .snd-btn.ghost { background: transparent; color: var(--ui-text); border-color: rgba(253,186,116,0.4); font-weight: 600; }
#ffc-sound-panel .snd-actions { display: flex; gap: 6px; flex-wrap: wrap; margin-top: 6px; }
#ffc-sound-panel .snd-player:empty { display: none; }
#ffc-sound-panel .snd-player { margin: 6px 0; }
#ffc-sound-panel .snd-status { min-height: 1em; font-size: 12px; color: var(--ui-text); margin: 4px 0; }
#ffc-sound-panel .snd-credits { font-size: 10.5px; color: var(--ui-soft); margin-top: 12px; line-height: 1.4; }
`;
  document.head.appendChild(css);
}
