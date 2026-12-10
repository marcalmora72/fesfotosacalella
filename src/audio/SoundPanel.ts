import type { AudioSettingsStore, SoundCategory } from './AudioSettings';
import { DEFAULT_SPOTIFY_LINK } from './AudioSettings';
import type { CitySoundscape } from './CitySoundscape';

/**
 * Panell «So i música» (menú de pausa, tecla U).
 *
 * - Volums de l'ambient de la ciutat per famílies.
 * - Música opcional amb el reproductor oficial incrustat de Spotify
 *   (Spotify Embed + IFrame API). No cal cap Client ID ni servidor: si el
 *   jugador té la sessió de Spotify iniciada al navegador sent les cançons
 *   senceres; si no, Spotify en reprodueix mostres de 30 s.
 * - Mentre la música sona, l'ambient baixa al volum triat.
 */

interface SpotifyEmbedController {
  loadUri(uri: string): void;
  play(): void;
  togglePlay(): void;
  destroy(): void;
  addListener(event: 'ready' | 'playback_update', cb: (e: { data: { isPaused: boolean } }) => void): void;
}
interface SpotifyIFrameAPI {
  createController(
    el: HTMLElement,
    options: { uri: string; width?: string | number; height?: string | number; theme?: string },
    cb: (controller: SpotifyEmbedController) => void
  ): void;
}
declare global {
  interface Window {
    onSpotifyIframeApiReady?: (api: SpotifyIFrameAPI) => void;
  }
}

const SPOTIFY_API_URL = 'https://open.spotify.com/embed/iframe-api/v1';
const SPOTIFY_TYPES = ['playlist', 'album', 'track', 'artist', 'episode', 'show'] as const;

/** Converteix un enllaç (open.spotify.com/...) o URI (spotify:playlist:...) a URI. */
export function parseSpotifyLink(input: string): string | null {
  const text = input.trim();
  const uri = /^spotify:(playlist|album|track|artist|episode|show):([A-Za-z0-9]{10,40})$/.exec(text);
  if (uri) return `spotify:${uri[1]}:${uri[2]}`;
  try {
    const url = new URL(text);
    if (!/(^|\.)spotify\.com$/.test(url.hostname)) return null;
    const parts = url.pathname.split('/').filter(Boolean).filter((p) => !p.startsWith('intl-') && p !== 'embed');
    const type = parts[0] as (typeof SPOTIFY_TYPES)[number];
    const id = parts[1];
    if (SPOTIFY_TYPES.includes(type) && id && /^[A-Za-z0-9]{10,40}$/.test(id)) return `spotify:${type}:${id}`;
  } catch {
    /* no és una URL */
  }
  return null;
}

const CATEGORY_ROWS: Array<{ id: SoundCategory; icon: string; label: string }> = [
  { id: 'mar', icon: '🌊', label: 'Mar i gavines' },
  { id: 'ciutat', icon: '🏘️', label: 'Carrers i tren R1' },
  { id: 'natura', icon: '🐦', label: 'Ocells i grills' },
  { id: 'clima', icon: '🌧️', label: 'Pluja, vent i trons' },
];

export interface SoundPanelOptions {
  store: AudioSettingsStore;
  soundscape: CitySoundscape;
  toast: (msg: string) => void;
}

export class SoundPanel {
  readonly el: HTMLElement;
  private readonly opts: SoundPanelOptions;
  private controller: SpotifyEmbedController | null = null;
  private apiPromise: Promise<SpotifyIFrameAPI> | null = null;
  private fallbackIframe: HTMLIFrameElement | null = null;
  private readonly playerHost: HTMLDivElement;
  private readonly statusEl: HTMLParagraphElement;

  constructor(opts: SoundPanelOptions) {
    this.opts = opts;
    const el = document.createElement('aside');
    el.id = 'ffc-sound-panel';
    el.setAttribute('aria-label', 'So i música');
    el.style.cssText =
      'position:fixed;top:96px;left:12px;width:min(390px,calc(100vw - 24px));max-height:min(74vh,calc(100dvh - 110px));overflow-y:auto;background:rgba(30,21,15,0.94);backdrop-filter:blur(10px);border:1px solid rgba(253,186,116,0.45);border-radius:12px;padding:14px;display:none;z-index:31;font-size:13px;color:#fdf6e3;';
    this.el = el;
    document.body.appendChild(el);
    injectStyles();

    const s = opts.store.settings;
    el.innerHTML = `
      <h3 class="snd-h">🔊 So i música</h3>
      <label class="snd-row snd-switch"><input type="checkbox" data-k="enabled" ${s.enabled ? 'checked' : ''}/> <span>So ambient de Calella</span></label>
      <label class="snd-row"><span>🎚️ Volum general</span><input type="range" min="0" max="100" data-k="master" value="${Math.round(s.master * 100)}"/></label>
      ${CATEGORY_ROWS.map(
        (r) =>
          `<label class="snd-row"><span>${r.icon} ${r.label}</span><input type="range" min="0" max="100" data-cat="${r.id}" value="${Math.round(s.categories[r.id] * 100)}"/></label>`
      ).join('')}
      <p class="snd-hint" data-unlock>Fes clic o prem una tecla dins el joc perquè el navegador deixi sonar l'àudio.</p>

      <h4 class="snd-h2">🎵 Música amb Spotify <small>(opcional)</small></h4>
      <p class="snd-hint">Enganxa l'enllaç d'una llista, àlbum o cançó de Spotify. Amb la sessió de Spotify iniciada en aquest navegador sentiràs les cançons senceres; sense sessió, mostres de 30 s.</p>
      <div class="snd-link">
        <input type="url" data-spotify-link placeholder="https://open.spotify.com/playlist/..." value="${escapeAttr(s.spotifyLink)}"/>
        <button type="button" class="snd-btn" data-spotify-load>▶ Carregar</button>
      </div>
      <div data-player class="snd-player"></div>
      <p class="snd-status" data-status></p>
      <label class="snd-row"><span>🔉 Ambient mentre sona la música</span><input type="range" min="0" max="100" data-k="duckWithMusic" value="${Math.round(s.duckWithMusic * 100)}"/></label>
      <div class="snd-actions">
        <button type="button" class="snd-btn ghost" data-spotify-default>Llista per defecte</button>
        <button type="button" class="snd-btn ghost" data-spotify-close>✕ Treure Spotify</button>
      </div>
      <p class="snd-credits">Sons ambientals sintetitzats en temps real amb Web Audio (sense mostres externes). Música servida pel reproductor oficial de Spotify; Foto-Film Calella no hi té cap relació comercial.</p>
    `;

    this.playerHost = el.querySelector('[data-player]') as HTMLDivElement;
    this.statusEl = el.querySelector('[data-status]') as HTMLParagraphElement;

    el.querySelectorAll<HTMLInputElement>('input[data-k], input[data-cat]').forEach((input) => {
      input.addEventListener('input', () => this.readControls());
      input.addEventListener('change', () => this.readControls());
    });
    const linkInput = el.querySelector('[data-spotify-link]') as HTMLInputElement;
    // Que escriure l'enllaç no mogui el personatge (WASD) ni obri panells
    linkInput.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') this.loadSpotify(linkInput.value);
    });
    el.querySelector('[data-spotify-load]')!.addEventListener('click', () => this.loadSpotify(linkInput.value));
    el.querySelector('[data-spotify-default]')!.addEventListener('click', () => {
      linkInput.value = DEFAULT_SPOTIFY_LINK;
      this.loadSpotify(DEFAULT_SPOTIFY_LINK);
    });
    el.querySelector('[data-spotify-close]')!.addEventListener('click', () => this.closeSpotify());

    opts.soundscape.applySettings(s);
    opts.store.onChange((settings) => opts.soundscape.applySettings(settings));
  }

  toggle(force?: boolean): void {
    const open = force ?? this.el.style.display !== 'block';
    this.el.style.display = open ? 'block' : 'none';
    if (open) {
      // Calen el ratolí lliure per als controls lliscants
      if (document.pointerLockElement) document.exitPointerLock?.();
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
      else if (k === 'master') s.master = Number(input.value) / 100;
      else if (k === 'duckWithMusic') s.duckWithMusic = Number(input.value) / 100;
    });
    this.el.querySelectorAll<HTMLInputElement>('input[data-cat]').forEach((input) => {
      s.categories[input.dataset.cat as SoundCategory] = Number(input.value) / 100;
    });
    this.opts.store.commit();
  }

  // ── Spotify ─────────────────────────────────────────────────────────────

  private setStatus(text: string): void {
    this.statusEl.textContent = text;
  }

  private loadSpotify(link: string): void {
    const uri = parseSpotifyLink(link);
    if (!uri) {
      this.setStatus("⚠️ No reconec l'enllaç. Copia'l des de Spotify: Compartir → Copiar l'enllaç.");
      return;
    }
    this.opts.store.settings.spotifyLink = link.trim();
    this.opts.store.commit();

    if (this.controller) {
      this.controller.loadUri(uri);
      this.controller.play();
      return;
    }
    if (this.fallbackIframe) {
      this.fallbackIframe.src = embedUrl(uri);
      return;
    }
    this.setStatus('Carregant el reproductor de Spotify…');
    this.loadApi()
      .then((api) => {
        const mount = document.createElement('div');
        this.playerHost.replaceChildren(mount);
        api.createController(mount, { uri, width: '100%', height: 152, theme: 'dark' }, (controller) => {
          this.controller = controller;
          controller.addListener('ready', () => this.setStatus('Prem ▶ al reproductor per començar. L\'ambient baixarà sol.'));
          controller.addListener('playback_update', (e) => {
            const playing = !e.data.isPaused;
            if (playing !== this.opts.soundscape.isMusicPlaying()) {
              this.opts.soundscape.setMusicPlaying(playing);
              this.setStatus(playing ? '🎵 Sonant. L\'ambient s\'ha abaixat.' : '⏸ En pausa. L\'ambient torna al volum normal.');
            }
          });
        });
      })
      .catch(() => {
        // L'API no ha carregat (bloquejador, xarxa...): reproductor simple; mentre hi sigui, ambient baix
        const iframe = document.createElement('iframe');
        iframe.src = embedUrl(uri);
        iframe.width = '100%';
        iframe.height = '152';
        iframe.style.border = '0';
        iframe.style.borderRadius = '12px';
        iframe.allow = 'autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture';
        iframe.loading = 'lazy';
        this.playerHost.replaceChildren(iframe);
        this.fallbackIframe = iframe;
        this.opts.soundscape.setMusicPlaying(true);
        this.setStatus('Reproductor simple carregat. L\'ambient queda abaixat mentre el tinguis obert.');
      });
  }

  private loadApi(): Promise<SpotifyIFrameAPI> {
    if (this.apiPromise) return this.apiPromise;
    this.apiPromise = new Promise<SpotifyIFrameAPI>((resolve, reject) => {
      const timer = window.setTimeout(() => reject(new Error('timeout')), 9000);
      window.onSpotifyIframeApiReady = (api) => {
        window.clearTimeout(timer);
        resolve(api);
      };
      const script = document.createElement('script');
      script.src = SPOTIFY_API_URL;
      script.async = true;
      script.onerror = () => {
        window.clearTimeout(timer);
        reject(new Error('script'));
      };
      document.head.appendChild(script);
    });
    this.apiPromise.catch(() => {
      this.apiPromise = null;
    });
    return this.apiPromise;
  }

  private closeSpotify(): void {
    this.controller?.destroy();
    this.controller = null;
    this.fallbackIframe = null;
    this.playerHost.replaceChildren();
    this.opts.soundscape.setMusicPlaying(false);
    this.setStatus('Spotify tancat.');
    this.opts.toast('🔇 Música de Spotify tancada');
  }
}

function embedUrl(uri: string): string {
  const [, type, id] = uri.split(':');
  return `https://open.spotify.com/embed/${type}/${id}?utm_source=generator&theme=0`;
}

function escapeAttr(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
}

let stylesInjected = false;
function injectStyles(): void {
  if (stylesInjected) return;
  stylesInjected = true;
  const css = document.createElement('style');
  css.textContent = `
#ffc-sound-panel .snd-h { margin: 0 0 10px; font-size: 16px; color: #fcd34d; }
#ffc-sound-panel .snd-h2 { margin: 16px 0 6px; font-size: 14px; color: #fcd34d; border-top: 1px solid rgba(253,186,116,0.25); padding-top: 12px; }
#ffc-sound-panel .snd-h2 small { color: #d6c3a5; font-weight: 400; }
#ffc-sound-panel .snd-row { display: grid; grid-template-columns: 1fr 130px; align-items: center; gap: 10px; margin: 7px 0; }
#ffc-sound-panel .snd-switch { grid-template-columns: auto 1fr; font-weight: 600; }
#ffc-sound-panel input[type=range] { width: 100%; accent-color: #fb923c; }
#ffc-sound-panel input[type=checkbox] { accent-color: #fb923c; width: 16px; height: 16px; }
#ffc-sound-panel .snd-hint { color: #d6c3a5; font-size: 12px; line-height: 1.4; margin: 6px 0; }
#ffc-sound-panel .snd-link { display: flex; gap: 6px; margin: 8px 0; }
#ffc-sound-panel .snd-link input { flex: 1; min-width: 0; padding: 7px 9px; border-radius: 8px; border: 1px solid rgba(253,186,116,0.35); background: rgba(0,0,0,0.3); color: #fdf6e3; font-size: 12px; }
#ffc-sound-panel .snd-btn { padding: 7px 11px; border-radius: 8px; border: 1px solid #fb923c; background: linear-gradient(160deg,#fb923c,#b85a3a); color: #fff; font-weight: 700; cursor: pointer; font-size: 12px; white-space: nowrap; }
#ffc-sound-panel .snd-btn.ghost { background: transparent; color: #fdf6e3; border-color: rgba(253,186,116,0.4); font-weight: 600; }
#ffc-sound-panel .snd-actions { display: flex; gap: 6px; flex-wrap: wrap; margin-top: 6px; }
#ffc-sound-panel .snd-player:empty { display: none; }
#ffc-sound-panel .snd-player { margin: 6px 0; }
#ffc-sound-panel .snd-status { min-height: 1em; font-size: 12px; color: #ffedd5; margin: 4px 0; }
#ffc-sound-panel .snd-credits { font-size: 10.5px; color: #a8957a; margin-top: 12px; line-height: 1.4; }
`;
  document.head.appendChild(css);
}
