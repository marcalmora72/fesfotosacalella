import type { AudioSettingsStore } from './AudioSettings';
import { DEFAULT_SPOTIFY_LINK } from './AudioSettings';
import type { CitySoundscape } from './CitySoundscape';

/**
 * App «Música» del mòbil del joc: reproductor oficial de Spotify incrustat
 * (Spotify Embed + IFrame API). No cal cap Client ID ni servidor: amb la
 * sessió de Spotify iniciada al navegador se senten les cançons senceres;
 * sense sessió, mostres de 30 s. Mentre sona, l'ambient de la ciutat baixa.
 *
 * El reproductor viu en un «moll» fix al <body> que mai es mou de lloc al DOM
 * (moure un iframe el recarrega i talla la música). Quan l'app és visible, el
 * moll se superposa a la ranura de la pantalla del mòbil; quan no, s'amaga
 * fora de la vista i la música continua sonant.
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
const PLAYER_HEIGHT = 152;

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

export interface MusicPlayerOptions {
  store: AudioSettingsStore;
  soundscape: CitySoundscape;
  toast: (msg: string) => void;
  /** Avís quan canvia l'estat (per redibuixar indicadors com la pestanya del mòbil). */
  onStateChange?: () => void;
}

export class MusicPlayer {
  private readonly opts: MusicPlayerOptions;
  private readonly dock: HTMLDivElement;
  private controller: SpotifyEmbedController | null = null;
  private apiPromise: Promise<SpotifyIFrameAPI> | null = null;
  private fallbackIframe: HTMLIFrameElement | null = null;
  private slot: HTMLElement | null = null;
  private status = '';
  private statusEl: HTMLElement | null = null;
  private loaded = false;

  constructor(opts: MusicPlayerOptions) {
    this.opts = opts;
    injectStyles();
    this.dock = document.createElement('div');
    this.dock.id = 'ffc-music-dock';
    document.body.appendChild(this.dock);
    this.hideDock();
    const follow = (): void => {
      this.followSlot();
      requestAnimationFrame(follow);
    };
    requestAnimationFrame(follow);
  }

  /** Hi ha un reproductor carregat (sonant o en pausa). */
  hasPlayer(): boolean {
    return this.loaded;
  }

  isPlaying(): boolean {
    return this.opts.soundscape.isMusicPlaying();
  }

  /**
   * Pinta l'app «Música» dins `container` (la pantalla del mòbil). Es pot
   * cridar a cada redibuix: el reproductor no es recarrega.
   */
  renderInto(container: HTMLElement): void {
    const s = this.opts.store.settings;
    const app = document.createElement('div');
    app.className = 'ffc-music-app';
    app.innerHTML = `
      <div class="mus-head">
        <div class="mus-logo">♫</div>
        <div>
          <div class="mus-title">Música</div>
          <div class="mus-sub">Spotify · opcional</div>
        </div>
      </div>
      <p class="mus-hint">Enganxa l'enllaç d'una llista, àlbum o cançó de Spotify (Compartir → Copiar l'enllaç). Amb la sessió de Spotify iniciada en aquest navegador sentiràs les cançons senceres; sense, mostres de 30 s.</p>
      <div class="mus-link">
        <input type="url" data-mus-link placeholder="https://open.spotify.com/playlist/..." />
        <button type="button" class="mus-btn" data-mus-load>▶</button>
      </div>
      <div class="mus-slot" data-mus-slot></div>
      <p class="mus-status" data-mus-status></p>
      <label class="mus-row"><span>🔉 Ambient de la ciutat mentre sona</span><input type="range" min="0" max="100" data-mus-duck /></label>
      <div class="mus-actions">
        <button type="button" class="mus-btn ghost" data-mus-default>Llista per defecte</button>
        <button type="button" class="mus-btn ghost" data-mus-close>✕ Treure</button>
      </div>
      <p class="mus-credits">Reproductor oficial de Spotify. Foto-Film Calella no hi té cap relació comercial. Volums de l'ambient: menú → So i música (U).</p>
    `;
    container.appendChild(app);

    const linkInput = app.querySelector('[data-mus-link]') as HTMLInputElement;
    linkInput.value = s.spotifyLink;
    // Que escriure l'enllaç no mogui el personatge (WASD) ni obri panells
    linkInput.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') this.load(linkInput.value);
    });
    app.querySelector('[data-mus-load]')!.addEventListener('click', () => this.load(linkInput.value));
    app.querySelector('[data-mus-default]')!.addEventListener('click', () => {
      linkInput.value = DEFAULT_SPOTIFY_LINK;
      this.load(DEFAULT_SPOTIFY_LINK);
    });
    app.querySelector('[data-mus-close]')!.addEventListener('click', () => this.close());

    const duck = app.querySelector('[data-mus-duck]') as HTMLInputElement;
    duck.value = String(Math.round(s.duckWithMusic * 100));
    duck.addEventListener('input', () => {
      s.duckWithMusic = Number(duck.value) / 100;
      this.opts.store.commit();
    });

    const slot = app.querySelector('[data-mus-slot]') as HTMLElement;
    slot.style.height = this.loaded ? `${PLAYER_HEIGHT}px` : '0px';
    this.slot = slot;
    this.statusEl = app.querySelector('[data-mus-status]');
    this.setStatus(this.status || (this.loaded ? '' : 'Tria una llista i prem ▶.'));
  }

  // ── Spotify ─────────────────────────────────────────────────────────────

  private setStatus(text: string): void {
    this.status = text;
    if (this.statusEl?.isConnected) this.statusEl.textContent = text;
  }

  private setPlaying(playing: boolean): void {
    if (playing === this.opts.soundscape.isMusicPlaying()) return;
    this.opts.soundscape.setMusicPlaying(playing);
    this.opts.onStateChange?.();
  }

  private markLoaded(): void {
    this.loaded = true;
    if (this.slot) this.slot.style.height = `${PLAYER_HEIGHT}px`;
    this.opts.onStateChange?.();
  }

  load(link: string): void {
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
        this.dock.replaceChildren(mount);
        api.createController(mount, { uri, width: '100%', height: PLAYER_HEIGHT, theme: 'dark' }, (controller) => {
          this.controller = controller;
          this.markLoaded();
          controller.addListener('ready', () => this.setStatus("Prem ▶ al reproductor. L'ambient baixarà sol."));
          controller.addListener('playback_update', (e) => {
            const playing = !e.data.isPaused;
            if (playing === this.isPlaying()) return;
            this.setPlaying(playing);
            this.setStatus(playing ? "🎵 Sonant. L'ambient s'ha abaixat." : "⏸ En pausa. L'ambient torna al volum normal.");
          });
        });
      })
      .catch(() => {
        // L'API no ha carregat (bloquejador, xarxa...): reproductor simple; mentre hi sigui, ambient baix
        const iframe = document.createElement('iframe');
        iframe.src = embedUrl(uri);
        iframe.width = '100%';
        iframe.height = String(PLAYER_HEIGHT);
        iframe.style.border = '0';
        iframe.allow = 'autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture';
        this.dock.replaceChildren(iframe);
        this.fallbackIframe = iframe;
        this.markLoaded();
        this.setPlaying(true);
        this.setStatus("Reproductor simple carregat. L'ambient queda abaixat mentre el tinguis.");
      });
  }

  private loadApi(): Promise<SpotifyIFrameAPI> {
    if (this.apiPromise) return this.apiPromise;
    const promise = new Promise<SpotifyIFrameAPI>((resolve, reject) => {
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
    promise.catch(() => {
      this.apiPromise = null;
    });
    this.apiPromise = promise;
    return promise;
  }

  close(): void {
    this.controller?.destroy();
    this.controller = null;
    this.fallbackIframe = null;
    this.dock.replaceChildren();
    this.loaded = false;
    if (this.slot) this.slot.style.height = '0px';
    this.setPlaying(false);
    this.setStatus('Música tancada.');
    this.opts.onStateChange?.();
    this.opts.toast('🔇 Música de Spotify tancada');
  }

  // ── Moll del reproductor ────────────────────────────────────────────────

  private hideDock(): void {
    // Fora de la vista però «visible»: amb display:none alguns navegadors aturen l'iframe
    const st = this.dock.style;
    st.left = '-10000px';
    st.top = '0px';
    st.width = '320px';
    st.visibility = 'hidden';
    st.pointerEvents = 'none';
  }

  private followSlot(): void {
    const slot = this.slot;
    if (!this.loaded || !slot || !slot.isConnected) {
      this.hideDock();
      return;
    }
    const r = slot.getBoundingClientRect();
    // La ranura és visible si té mida i el panell del mòbil no està amagat
    if (r.width === 0 || slot.offsetParent === null) {
      this.hideDock();
      return;
    }
    const panel = slot.closest('aside');
    const clip = panel?.getBoundingClientRect();
    const st = this.dock.style;
    st.left = `${r.left}px`;
    st.top = `${r.top}px`;
    st.width = `${r.width}px`;
    st.visibility = 'visible';
    st.pointerEvents = 'auto';
    // Retalla el reproductor si el mòbil s'ha desplaçat i la ranura en surt
    if (clip) {
      const top = Math.max(0, clip.top - r.top);
      const bottom = Math.max(0, r.bottom - clip.bottom);
      st.clipPath = top || bottom ? `inset(${top}px 0 ${bottom}px 0)` : '';
      if (top >= PLAYER_HEIGHT || bottom >= PLAYER_HEIGHT) st.pointerEvents = 'none';
    }
  }
}

function embedUrl(uri: string): string {
  const [, type, id] = uri.split(':');
  return `https://open.spotify.com/embed/${type}/${id}?utm_source=generator&theme=0`;
}

let stylesInjected = false;
function injectStyles(): void {
  if (stylesInjected) return;
  stylesInjected = true;
  const css = document.createElement('style');
  css.textContent = `
#ffc-music-dock { position: fixed; z-index: 33; height: ${PLAYER_HEIGHT}px; border-radius: 12px; overflow: hidden; }
#ffc-music-dock iframe { display: block; border-radius: 12px; }
.ffc-music-app { display: flex; flex-direction: column; gap: 6px; }
.ffc-music-app .mus-head { display: flex; align-items: center; gap: 10px; }
.ffc-music-app .mus-logo { width: 40px; height: 40px; border-radius: 11px; display: grid; place-items: center; font-size: 22px; font-weight: 800; color: #0f172a; background: linear-gradient(150deg, #1ed760, #128a3e); box-shadow: inset 0 -2px 0 rgba(0,0,0,0.25); }
.ffc-music-app .mus-title { font-size: 16px; font-weight: 800; }
.ffc-music-app .mus-sub { font-size: 11px; color: #94a3b8; text-transform: uppercase; letter-spacing: 0.08em; }
.ffc-music-app .mus-hint { color: #cbd5e1; font-size: 12px; line-height: 1.4; margin: 2px 0; }
.ffc-music-app .mus-link { display: flex; gap: 6px; }
.ffc-music-app .mus-link input { flex: 1; min-width: 0; padding: 7px 9px; border-radius: 10px; border: 1px solid #475569; background: rgba(0,0,0,0.35); color: #f8fafc; font-size: 12px; }
.ffc-music-app .mus-btn { padding: 7px 12px; border-radius: 10px; border: 1px solid #1ed760; background: #1ed760; color: #0f172a; font-weight: 800; cursor: pointer; font-size: 12px; white-space: nowrap; }
.ffc-music-app .mus-btn.ghost { background: transparent; color: #f8fafc; border-color: #475569; font-weight: 600; }
.ffc-music-app .mus-slot { border-radius: 12px; background: rgba(0,0,0,0.3); transition: height 0.2s ease; }
.ffc-music-app .mus-status { min-height: 1em; font-size: 12px; color: #bbf7d0; margin: 2px 0; }
.ffc-music-app .mus-row { display: grid; grid-template-columns: 1fr 110px; gap: 8px; align-items: center; font-size: 12px; }
.ffc-music-app .mus-row input { width: 100%; accent-color: #1ed760; }
.ffc-music-app .mus-actions { display: flex; gap: 6px; flex-wrap: wrap; }
.ffc-music-app .mus-credits { font-size: 10.5px; color: #64748b; line-height: 1.4; margin-top: 4px; }
`;
  document.head.appendChild(css);
}
