import './music.css';
import { bindFolds, controlRow, esc, rowGroup } from '../ui/rows';
import type { AudioSettingsStore } from './AudioSettings';
import type { CitySoundscape } from './CitySoundscape';

/**
 * App «Música» del mòbil del joc: reproductor oficial de Spotify incrustat
 * (Spotify Embed + IFrame API). No cal cap Client ID ni servidor: amb la
 * sessió de Spotify iniciada al navegador se senten les cançons senceres;
 * sense sessió, mostres de 30 s. Mentre sona, l'ambient de la ciutat baixa.
 *
 * «Entrar a Spotify» obre la pàgina d'accés de Spotify en una pestanya nova: el joc no veu mai el compte.
 * Un inici de sessió dins del joc demanaria una aplicació registrada, que en mode de desenvolupament
 * només admet 5 usuaris (Spotify, febrer de 2026).
 *
 * TRAMPA: segons altres desenvolupadors, `play()` i `resume()` poden fer sonar només la mostra de 30 s
 * encara que hi hagi sessió; el ▶ del reproductor, no. Per això la primera vegada el prem sempre el jugador.
 *
 * El reproductor viu en un «moll» fix al <body> que mai es mou de lloc al DOM
 * (moure un iframe el recarrega i talla la música). Quan l'app és visible, el
 * moll se superposa a la ranura de la pantalla del mòbil; quan no, s'amaga
 * fora de la vista i la música continua sonant.
 */

interface SpotifyEmbedController {
  loadUri(uri: string): void;
  pause(): void;
  resume(): void;
  destroy(): void;
  addListener(event: 'ready' | 'playback_update', cb: (e: { data: PlaybackData }) => void): void;
}
interface PlaybackData {
  isPaused: boolean;
  playingURI?: string;
  /** En mil·lisegons. */
  duration?: number;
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
const LOGIN_URL = `https://accounts.spotify.com/login?continue=${encodeURIComponent('https://open.spotify.com/')}`;
const SIGNUP_URL = 'https://www.spotify.com/signup';
/** Una peça que no passa d'aquí és la mostra que Spotify dona sense sessió (30 s). */
const SAMPLE_MAX_MS = 31_000;
/** Temps després d'encendre la música en què es comprova que no hagi tornat com a mostra. */
const RESUME_CHECK_MS = 6000;
const READY_TEXT = 'Ara prem ▶ al reproductor. La ciutat abaixarà el so tota sola.';

/** Al mòbil i al Safari, Spotify només sol donar mostres als reproductors incrustats, també amb sessió. */
const onlySamplesHere = (): boolean => {
  const ua = navigator.userAgent;
  return /Android|iPhone|iPad|Mobile/i.test(ua) || (/Safari/.test(ua) && !/Chrom|Edg|OPR/.test(ua));
};

/** Per a la icona del carrer: cap música, sonant o apagada. */
export type MusicState = 'none' | 'on' | 'off';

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
  /** Avís quan canvia l'estat (icona del carrer i pàgina «Música»). */
  onStateChange?: () => void;
  /** Obre la pàgina «Música»: cal quan només hi serveix el ▶ del reproductor de Spotify. */
  openPage: () => void;
}

export class MusicPlayer {
  private readonly opts: MusicPlayerOptions;
  private readonly dock: HTMLDivElement;
  private controller: SpotifyEmbedController | null = null;
  private apiPromise: Promise<SpotifyIFrameAPI> | null = null;
  private slot: HTMLElement | null = null;
  private status = '';
  private statusEl: HTMLElement | null = null;
  private loaded = false;
  /** Allò que hi ha posat, i si ja ha sonat algun cop: abans, la icona del carrer no surt. */
  private uri: string | null = null;
  private hasPlayed = false;
  /** Canvia a cada muntatge i en treure la música: descarta els reproductors que arriben tard. */
  private mountId = 0;
  /** El jugador ha anat a la pàgina d'accés de Spotify: en tornar cal refer el reproductor. */
  private awaitingLogin = false;
  private lastDurationMs = 0;
  private playingUri = '';
  private resumeCheck: { until: number; uri: string } | null = null;
  /** En aquest navegador, encendre-la des del joc només dona la mostra. */
  private needsSpotifyButton = false;
  /** Text a mig escriure: la pàgina es torna a dibuixar quan canvia l'estat. */
  private draft: string | null = null;

  constructor(opts: MusicPlayerOptions) {
    this.opts = opts;
    this.dock = document.createElement('div');
    this.dock.id = 'ffc-music-dock';
    this.dock.style.height = `${PLAYER_HEIGHT}px`;
    document.body.appendChild(this.dock);
    this.hideDock();
    const follow = (): void => {
      this.followSlot();
      requestAnimationFrame(follow);
    };
    requestAnimationFrame(follow);
    const back = (): void => {
      if (document.visibilityState === 'visible') this.returnFromLogin();
    };
    window.addEventListener('focus', back);
    document.addEventListener('visibilitychange', back);
  }

  isPlaying(): boolean {
    return this.opts.soundscape.isMusicPlaying();
  }

  getState(): MusicState {
    if (!this.uri || !this.hasPlayed) return 'none';
    return this.isPlaying() ? 'on' : 'off';
  }

  /** Icona del carrer i tecla O. */
  toggle(): void {
    if (!this.uri || !this.hasPlayed) {
      this.opts.openPage();
      return;
    }
    if (this.isPlaying()) {
      if (this.controller) this.controller.pause();
      else this.unmount(); // sense l'API no es pot aturar: es treu el reproductor
      this.setPlaying(false);
      this.setStatus("Música apagada.");
      return;
    }
    if (!this.controller || this.needsSpotifyButton) {
      if (!this.loaded) this.mount(this.uri);
      this.setStatus(READY_TEXT);
      this.opts.openPage();
      return;
    }
    if (this.lastDurationMs > SAMPLE_MAX_MS) this.resumeCheck = { until: performance.now() + RESUME_CHECK_MS, uri: this.playingUri };
    this.controller.resume();
  }

  /**
   * Pinta la pàgina «Música» dins `container`. Es pot cridar a cada redibuix: el reproductor no es recarrega.
   */
  renderInto(container: HTMLElement): void {
    const s = this.opts.store.settings;
    const app = document.createElement('div');
    app.className = 'ffc-music-app';
    app.innerHTML = `
      <p class="mus-lead">Per posar-hi la teva música has d’<strong>estar registrat a Spotify</strong> i haver-hi entrat en aquest navegador. Després ja pots afegir l’enllaç d’una llista, un àlbum o una cançó.</p>
      ${onlySamplesHere() ? '<p class="page-alert">En mòbils i al Safari, Spotify només sol deixar sentir mostres de 30 segons, també amb compte. Per sentir les cançons senceres, juga en un ordinador amb Chrome o Edge.</p>' : ''}
      <ol class="mus-steps">
        <li>
          <div><strong>Entra al teu compte</strong><small>S’obre la pàgina de Spotify en una pestanya nova. Quan hi hagis entrat, torna al joc. Sense entrar-hi només sentiràs mostres de 30 segons.</small></div>
          <div class="mus-do"><a class="mus-btn is-spotify" href="${LOGIN_URL}" target="_blank" rel="noopener" data-mus-login>Entrar a Spotify</a><a class="mus-more" href="${SIGNUP_URL}" target="_blank" rel="noopener">No tinc compte</a></div>
        </li>
        <li>
          <div><strong>Enganxa l’enllaç</strong><small>A Spotify, obre una llista, un àlbum o una cançó i tria Compartir › Copia l’enllaç.</small></div>
          <div class="mus-do"><input type="url" data-mus-link aria-label="Enllaç de Spotify" placeholder="https://open.spotify.com/…" value="${esc(this.draft ?? s.spotifyLink)}" /><button type="button" class="mus-btn" data-mus-load>Afegir</button></div>
        </li>
        <li>
          <div><strong>Prem ▶ al reproductor</strong><small>Continua sonant quan tornes al carrer. Allà, la icona de música o la tecla O l’apaguen i l’encenen.</small></div>
        </li>
      </ol>
      <p class="mus-status" role="status" data-mus-status></p>
      <div class="mus-slot" data-mus-slot></div>
      ${this.uri ? '<p class="page-actions"><button type="button" data-mus-close>Treure la música</button></p>' : ''}
      ${rowGroup('musica-volum', 'Volum', '', controlRow({ icon: 'sound', title: 'Ciutat mentre sona la música', sub: 'El volum de la música es canvia al reproductor o a l’ordinador.' }, `<input type="range" min="0" max="100" data-mus-duck value="${Math.round(s.duckWithMusic * 100)}"/>`, 'label'))}
      <p class="mission-note">Reproductor oficial de Spotify. El joc no veu ni desa el teu compte. Foto-Film Calella no hi té cap relació comercial.</p>
    `;
    container.appendChild(app);
    bindFolds(app);

    const linkInput = app.querySelector('[data-mus-link]') as HTMLInputElement;
    linkInput.addEventListener('input', () => (this.draft = linkInput.value));
    // Que escriure l'enllaç no mogui el personatge (WASD) ni obri panells
    linkInput.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') this.load(linkInput.value);
    });
    app.querySelector('[data-mus-load]')!.addEventListener('click', () => this.load(linkInput.value));
    app.querySelector('[data-mus-login]')!.addEventListener('click', () => {
      this.awaitingLogin = true;
    });
    app.querySelector('[data-mus-close]')?.addEventListener('click', () => this.close());

    const duck = app.querySelector('[data-mus-duck]') as HTMLInputElement;
    duck.addEventListener('input', () => {
      s.duckWithMusic = Number(duck.value) / 100;
      this.opts.store.commit();
    });

    const slot = app.querySelector('[data-mus-slot]') as HTMLElement;
    slot.style.height = this.loaded ? `${PLAYER_HEIGHT}px` : '0px';
    this.slot = slot;
    this.statusEl = app.querySelector('[data-mus-status]');
    this.setStatus(this.status);
  }

  // ── Spotify ─────────────────────────────────────────────────────────────

  private setStatus(text: string): void {
    this.status = text;
    if (this.statusEl?.isConnected) this.statusEl.textContent = text;
  }

  private setPlaying(playing: boolean): void {
    if (playing) this.hasPlayed = true;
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
    if (!link.trim()) {
      this.setStatus('Primer enganxa aquí l’enllaç d’una llista, un àlbum o una cançó de Spotify.');
      return;
    }
    const uri = parseSpotifyLink(link);
    if (!uri) {
      this.setStatus('Aquest enllaç no és de Spotify. A Spotify, tria Compartir › Copia l’enllaç i enganxa’l aquí.');
      return;
    }
    this.draft = null;
    this.opts.store.settings.spotifyLink = link.trim();
    this.opts.store.commit();
    this.mount(uri);
  }

  /** Treu el reproductor però recorda què hi havia posat. */
  private unmount(): void {
    this.mountId++;
    this.controller?.destroy();
    this.controller = null;
    this.dock.replaceChildren();
    this.loaded = false;
    this.lastDurationMs = 0;
    this.resumeCheck = null;
    if (this.slot) this.slot.style.height = '0px';
  }

  /** Sempre un reproductor nou: el de Spotify només mira si hi ha sessió quan es carrega. */
  private mount(uri: string): void {
    this.unmount();
    this.setPlaying(false);
    this.uri = uri;
    const id = this.mountId;
    this.setStatus('Carregant el reproductor de Spotify…');
    this.loadApi()
      .then((api) => {
        if (id !== this.mountId) return;
        const mount = document.createElement('div');
        this.dock.replaceChildren(mount);
        api.createController(mount, { uri, width: '100%', height: PLAYER_HEIGHT, theme: 'dark' }, (controller) => {
          if (id !== this.mountId) {
            controller.destroy();
            return;
          }
          this.controller = controller;
          this.setStatus(READY_TEXT);
          this.markLoaded();
          controller.addListener('playback_update', (e) => {
            if (id === this.mountId) this.onPlayback(e.data);
          });
        });
      })
      .catch(() => {
        if (id !== this.mountId) return;
        // L'API no ha carregat (bloquejador, xarxa...): reproductor simple; mentre hi sigui, ambient baix
        const iframe = document.createElement('iframe');
        iframe.src = embedUrl(uri);
        iframe.width = '100%';
        iframe.height = String(PLAYER_HEIGHT);
        iframe.style.border = '0';
        iframe.allow = 'autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture';
        this.dock.replaceChildren(iframe);
        this.setStatus('Prem ▶ al reproductor. Si no surt, Spotify no ha respost: comprova la connexió o el bloquejador d’anuncis.');
        this.markLoaded();
        this.setPlaying(true);
      });
  }

  private onPlayback(data: PlaybackData): void {
    const playing = !data.isPaused;
    const duration = data.duration ?? 0;
    const check = this.resumeCheck;
    if (check && playing && duration > 0) {
      if (performance.now() > check.until || duration > SAMPLE_MAX_MS) this.resumeCheck = null;
      else if (!data.playingURI || data.playingURI === check.uri) {
        // Abans sonava sencera i ara torna com a mostra: només hi serveix el ▶ de Spotify
        this.resumeCheck = null;
        this.needsSpotifyButton = true;
        this.controller?.pause();
        this.setPlaying(false);
        this.setStatus('Per sentir la cançó sencera, prem ▶ al reproductor de Spotify.');
        this.opts.openPage();
        return;
      }
    }
    if (duration > 0) this.lastDurationMs = duration;
    if (data.playingURI) this.playingUri = data.playingURI;
    if (playing !== this.isPlaying()) {
      this.setPlaying(playing);
      // El clic al reproductor s'endú el teclat: el tornem al joc perquè Esc i les dreceres funcionin
      if (this.dock.contains(document.activeElement)) {
        (document.activeElement as HTMLElement).blur();
        window.focus();
      }
    }
    const text = !playing
      ? 'En pausa. La ciutat torna al seu volum.'
      : duration > 0 && duration <= SAMPLE_MAX_MS
        ? 'Sona una mostra de 30 segons. Per sentir-la sencera, entra a Spotify, torna al joc i prem ▶ al reproductor.'
        : 'Sonant. La ciutat ha abaixat el so.';
    if (text !== this.status) this.setStatus(text);
  }

  private returnFromLogin(): void {
    if (!this.awaitingLogin) return;
    this.awaitingLogin = false;
    this.needsSpotifyButton = false;
    if (this.uri) this.mount(this.uri);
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
    this.unmount();
    this.uri = null;
    this.hasPlayed = false;
    this.setPlaying(false);
    this.setStatus('Has tret la música.');
    this.opts.onStateChange?.();
    this.opts.toast('Música de Spotify treta');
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
