import { bindFolds, controlRow, linkRow, rowGroup } from '../ui/rows';
import type { AudioSettingsStore, SoundCategory } from './AudioSettings';
import type { CitySoundscape } from './CitySoundscape';

/**
 * Panell «So i música» (dins de Configuració, tecla U): volums de l'ambient de la
 * ciutat per famílies. La música amb Spotify és una app del mòbil del joc
 * (src/audio/MusicPlayer.ts); aquí només hi ha l'accés directe.
 */

const CATEGORY_ROWS: Array<{ id: SoundCategory; icon: string; label: string }> = [
  { id: 'mar', icon: 'waves', label: 'Mar i gavines' },
  { id: 'ciutat', icon: 'streets', label: 'Carrers i tren R1' },
  { id: 'natura', icon: 'leaf', label: 'Ocells' },
  { id: 'clima', icon: 'rain', label: 'Pluja, vent i trons' },
  { id: 'moviment', icon: 'run', label: 'Passes, patinets i bicis' },
];

export interface SoundPanelOptions {
  store: AudioSettingsStore;
  soundscape: CitySoundscape;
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

    const s = opts.store.settings;
    const slider = (attr: string, value: number): string => `<input type="range" min="0" max="100" ${attr} value="${Math.round(value * 100)}"/>`;
    const check = (key: 'enabled' | 'crickets'): string => `<input type="checkbox" data-k="${key}" ${s[key] ? 'checked' : ''}/>`;
    el.innerHTML = `
      <p class="page-alert" data-unlock>Fes clic o prem una tecla dins el joc perquè el navegador deixi sonar l’àudio.</p>
      ${controlRow({ icon: 'sound', title: 'So de Calella', sub: 'Tots els sons de la ciutat.' }, check('enabled'), 'label')}
      ${controlRow({ icon: 'settings', title: 'Volum general' }, slider('data-k="master"', s.master), 'label')}
      ${rowGroup('so-volums', 'Volum de cada so', '', CATEGORY_ROWS.map((r) => controlRow({ icon: r.icon, title: r.label }, slider(`data-cat="${r.id}"`, s.categories[r.id]), 'label')).join('') + controlRow({ icon: 'moon', title: 'Grills de nit', sub: 'De tant en tant.' }, check('crickets'), 'label'))}
      ${rowGroup('so-musica', 'Música', '', linkRow('music', { icon: 'music', title: 'Música amb Spotify', sub: 'Cal estar registrat a Spotify. Hi pots afegir una llista, un àlbum o una cançó.', state: 'Obrir' }) + controlRow({ icon: 'sound', title: 'Ciutat mentre sona la música' }, slider('data-k="duckWithMusic"', s.duckWithMusic), 'label'))}
      <p class="mission-note">Els sons de la ciutat els genera el joc: no són gravacions.</p>
    `;
    bindFolds(el);

    el.querySelectorAll<HTMLInputElement>('input[data-k], input[data-cat]').forEach((input) => {
      input.addEventListener('input', () => this.readControls());
      input.addEventListener('change', () => this.readControls());
    });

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
