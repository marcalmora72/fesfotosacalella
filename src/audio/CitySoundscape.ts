import * as THREE from 'three';
import type { CalellaLoader } from '../CalellaLoader';
import type { EnvironmentState } from '../EnvironmentController';
import type { AudioSettings, SoundCategory } from './AudioSettings';
import {
  chain,
  makeCricketBuffer,
  makeFilter,
  makeGain,
  playBirdPhrase,
  playClink,
  playFootstep,
  playGearMount,
  playGull,
  playRailClack,
  playChime,
  playPointTick,
  playMilestone,
  playShutter,
  playThunder,
  playTrainHorn,
  startNoise,
  type GearMountSound,
} from './ProceduralSounds';

/**
 * Paisatge sonor de Calella amb àudio posicional de Three.js.
 *
 * - Mar i gavines: emissor que segueix la línia de costa real (calella_level.json)
 *   al punt més proper al jugador; les gavines criden sobre la platja.
 * - Ciutat: murmuri, passes i terrasses a les places del nucli antic i al Mercat.
 * - Tren R1: fregament i «ta-tac» lligats al comboi d'EnvironmentController.
 * - Natura: ocells al Parc Dalmau, al Passeig i al Capaspre (de dia); grills de nit.
 * - Clima: pluja, vent (més fort als miradors) i trons amb temporal de llevant.
 *
 * Els emissors fixos surten de public/data/locations.json (cap coordenada inventada).
 */

interface Emitter {
  audio: THREE.PositionalAudio;
  bus: GainNode;
  category: SoundCategory;
  /** Volum dinàmic (0..1) calculat cada fotograma segons hora/clima. */
  level: number;
  nextEventSec: number;
}

/** Localitzacions (ids de locations.json) on hi ha ocells. */
const BIRD_SPOTS = [
  'parc_dalmau',
  'refugi_antiaeri_parc_dalmau',
  'passeig_manuel_puigvert',
  'mas_salvador_capaspre',
  'les_torretes',
  'far_de_calella',
  'esglesia_santa_maria',
];
/** Places i carrers amb vida: murmuri, passes i terrasses. */
const STREET_SPOTS = [
  'can_salvador_placa', // Pl. de l'Ajuntament
  'esglesia_santa_maria', // Pl. de l'Església
  'mercat_municipal',
  'ca_aleix_serra', // C. de l'Església
  'passeig_manuel_puigvert',
  'teatre_orfeo_calellenc',
];
/** Terrasses on dringuen tasses i gots. */
const TERRACE_SPOTS = new Set(['can_salvador_placa', 'passeig_manuel_puigvert', 'esglesia_santa_maria']);

const BIRD_RANGE_M = 260;

export interface CitySoundscapeOptions {
  camera: THREE.Camera;
  scene: THREE.Scene;
  loader: CalellaLoader;
  getEnvironment: () => EnvironmentState;
  /** Comboi de l'R1 (o null si encara no s'ha creat). */
  getTrain: () => THREE.Object3D | null;
  /** Velocitat del tren en m/s (0 si és aturat). */
  getTrainSpeed: () => number;
}

export class CitySoundscape {
  readonly listener: THREE.AudioListener;
  private readonly ctx: AudioContext;
  private readonly root = new THREE.Group();
  private readonly opts: CitySoundscapeOptions;

  private settings: AudioSettings | null = null;
  private musicPlaying = false;
  private elapsed = 0;

  // Mar
  private coast: [number, number][] = [];
  private seaAudio: THREE.PositionalAudio;
  private seaSwell: GainNode;
  private seaFoamFilter: BiquadFilterNode;
  private gulls: Emitter;

  // Ciutat
  private streets: Array<Emitter & { terrace: boolean }> = [];
  private murmurBands: GainNode[] = [];
  private murmurNextSec = 0;

  // Tren
  private trainAudio: THREE.PositionalAudio;
  private trainRumble: GainNode;
  private trainAttachedTo: THREE.Object3D | null = null;
  private trainWasPassing = false;
  private trainHornDone = false;
  private nextClackSec = 0;

  // Natura
  private birds: Emitter[] = [];
  private crickets: THREE.Audio;
  /** Final de l'estona de grills en curs i principi de la següent (s). */
  private cricketsUntilSec = 0;
  private cricketsNextSec = 6;

  // Clima
  private rain: THREE.Audio;
  private wind: THREE.Audio;
  private windGust: GainNode;
  private windNextSec = 0;
  private thunder: THREE.Audio;
  private thunderBus: GainNode;
  private nextThunderSec = 20;

  private readonly tmp = new THREE.Vector3();

  constructor(opts: CitySoundscapeOptions) {
    this.opts = opts;
    this.listener = new THREE.AudioListener();
    opts.camera.add(this.listener);
    this.ctx = this.listener.context;
    this.listener.setMasterVolume(0);
    this.root.name = 'Calella_Audio';
    opts.scene.add(this.root);

    const coast = opts.loader.getLevelData()?.coastline;
    if (coast && coast.length > 1) this.coast = coast;

    const ctx = this.ctx;

    // ── Mar: onada greu + escuma, modulades per l'onatge ──────────────────
    this.seaSwell = makeGain(ctx, 0.6);
    const seaBody = chain(startNoise(ctx, 'brown'), makeFilter(ctx, 'lowpass', 520, 0.6), makeGain(ctx, 0.9));
    this.seaFoamFilter = makeFilter(ctx, 'bandpass', 1100, 0.55);
    const seaFoam = chain(startNoise(ctx, 'pink'), this.seaFoamFilter, makeGain(ctx, 0.55));
    seaBody.connect(this.seaSwell);
    seaFoam.connect(this.seaSwell);
    this.seaAudio = this.makePositional(this.seaSwell, 45, 1.1);
    this.seaAudio.position.set(0, 2, 60);

    this.gulls = this.makeEmitter('mar', 60, 1.3);

    // ── Ciutat: murmuri en tres bandes amb modulació «sil·làbica» ────────
    const murmurOut = makeGain(ctx, 1);
    [
      [380, 1.1],
      [720, 1.4],
      [1350, 1.8],
    ].forEach(([f, q]) => {
      const band = makeGain(ctx, 0.3);
      chain(startNoise(ctx, 'pink'), makeFilter(ctx, 'bandpass', f, q), band, murmurOut);
      this.murmurBands.push(band);
    });
    const murmurSoft = chain(murmurOut, makeFilter(ctx, 'lowpass', 1900, 0.7), makeGain(ctx, 0.5));
    for (const id of STREET_SPOTS) {
      const pos = this.locationPosition(id, 2);
      if (!pos) continue;
      const bus = makeGain(ctx, 1);
      murmurSoft.connect(bus);
      const audio = this.makePositional(bus, 18, 1.6);
      audio.position.copy(pos);
      this.streets.push({ audio, bus, category: 'ciutat', level: 0, nextEventSec: Math.random() * 4, terrace: TERRACE_SPOTS.has(id) });
    }

    // ── Tren R1: rodolament + xiscle de rodes ─────────────────────────────
    this.trainRumble = makeGain(ctx, 0);
    chain(startNoise(ctx, 'brown'), makeFilter(ctx, 'lowpass', 190, 0.8), makeGain(ctx, 1.6), this.trainRumble);
    chain(startNoise(ctx, 'white'), makeFilter(ctx, 'bandpass', 2600, 3), makeGain(ctx, 0.05), this.trainRumble);
    this.trainAudio = this.makePositional(this.trainRumble, 35, 1.0, false);

    // ── Ocells ─────────────────────────────────────────────────────────────
    for (const id of BIRD_SPOTS) {
      const pos = this.locationPosition(id, 8);
      if (!pos) continue;
      const em = this.makeEmitter('natura', 22, 1.4);
      em.audio.position.copy(pos);
      em.nextEventSec = Math.random() * 3;
      this.birds.push(em);
    }

    // ── Grills (nit), pluja, vent i trons: sons envolvents no posicionals ──
    const cricketSrc = ctx.createBufferSource();
    cricketSrc.buffer = makeCricketBuffer(ctx);
    cricketSrc.loop = true;
    cricketSrc.start();
    this.crickets = this.makeGlobal(chain(cricketSrc, makeFilter(ctx, 'highpass', 3000, 0.7)));

    const rainOut = makeGain(ctx, 1);
    chain(startNoise(ctx, 'white'), makeFilter(ctx, 'highpass', 900, 0.6), makeFilter(ctx, 'lowpass', 7000, 0.6), makeGain(ctx, 0.5), rainOut);
    chain(startNoise(ctx, 'pink'), makeFilter(ctx, 'lowpass', 450, 0.7), makeGain(ctx, 0.45), rainOut);
    this.rain = this.makeGlobal(rainOut);

    this.windGust = makeGain(ctx, 0.5);
    chain(startNoise(ctx, 'brown'), makeFilter(ctx, 'bandpass', 420, 0.6), makeGain(ctx, 1.4), this.windGust);
    this.wind = this.makeGlobal(this.windGust);

    this.thunderBus = makeGain(ctx, 1);
    this.thunder = this.makeGlobal(this.thunderBus);

    this.installUnlock();
  }

  // ── API pública ────────────────────────────────────────────────────────

  applySettings(settings: AudioSettings): void {
    this.settings = settings;
    this.updateMaster();
  }

  /** Spotify sona: l'ambient baixa al nivell triat al panell. */
  setMusicPlaying(playing: boolean): void {
    this.musicPlaying = playing;
    this.updateMaster();
  }

  isMusicPlaying(): boolean {
    return this.musicPlaying;
  }

  /** So de l'obturador en disparar (només si l'àudio està activat). */
  playShutter(shutterSec: number): void {
    if (!this.settings?.enabled || this.ctx.state !== 'running') return;
    playShutter(this.ctx, this.listener.getInput(), this.ctx.currentTime, Math.min(0.9, Math.max(0.05, shutterSec + 0.04)));
  }

  /**
   * Sons de recompensa: respecten l'interruptor, el volum general i la baixada amb la música.
   * Cada clic del comptador porta la posició dins la pujada (0..1) i la mida del premi (0..1).
   */
  readonly rewards = {
    pointTick: (progress: number, size: number): void =>
      this.playUi((out) => playPointTick(this.ctx, out, progress, size)),
    pointsEnd: (size: number): void =>
      this.playUi((out) => playChime(this.ctx, out, size > 0.3 ? [1318.5, 1760] : [1318.5], 0.07 + 0.04 * size, 0.07)),
    /** Acord d'equip nou. */
    newGear: (): void => this.playUi((out) => playChime(this.ctx, out, [587.3, 740, 880, 1174.7], 0.09, 0.075)),
    /** Foto que fa avançar una missió o d'un lloc nou: una sola nota baixa de volum. */
    photoCounts: (): void => this.playUi((out) => playChime(this.ctx, out, [1174.7], 0.05, 0)),
  };

  private playUi(play: (out: AudioNode) => void): void {
    if (!this.settings?.enabled || this.ctx.state !== 'running') return;
    play(this.listener.getInput());
  }

  /** So subtil d'una fita gran (missió completada, emblema…). */
  playMilestone(): void {
    if (!this.settings?.enabled || this.ctx.state !== 'running') return;
    playMilestone(this.ctx, this.listener.getInput());
  }

  /** So d'una peça de la càmera en muntar-la o treure-la, al taller. */
  playGearMount(kind: GearMountSound): void {
    if (!this.settings?.enabled || this.ctx.state !== 'running') return;
    playGearMount(this.ctx, this.listener.getInput(), kind);
  }

  /** Context d'àudio actiu (els navegadors exigeixen un gest de l'usuari). */
  isRunning(): boolean {
    return this.ctx.state === 'running';
  }

  update(deltaSec: number, playerPos: THREE.Vector3): void {
    if (!this.settings?.enabled || this.ctx.state !== 'running') return;
    this.elapsed += deltaSec;
    const now = this.ctx.currentTime;
    const env = this.opts.getEnvironment();
    const cat = this.settings.categories;

    const night = env.timeOfDay === 'nit';
    const dusk = env.timeOfDay === 'capvespre';
    const rainLevel = env.weather === 'temporal_llevant' ? 1 : env.weather === 'plujos' ? 0.55 : 0;
    const storm = env.weather === 'temporal_llevant';
    const winter = env.season === 'hivern';
    const summer = env.season === 'estiu';
    const altitude = Math.max(0, playerPos.y - 20);

    // ── Mar ─────────────────────────────────────────────────────────────
    this.placeOnCoast(playerPos, this.seaAudio.position, 0, 14);
    const waveNorm = Math.min(1, env.waveHeightM / 2.4);
    const period = 7.5 - waveNorm * 2.5;
    const phase = (this.elapsed / period) % 1;
    // Onada que puja de pressa i es retira lentament
    const swell = phase < 0.25 ? phase / 0.25 : 1 - (phase - 0.25) / 0.75;
    this.seaSwell.gain.setTargetAtTime(0.25 + swell * (0.55 + waveNorm * 0.6), now, 0.15);
    this.seaFoamFilter.frequency.setTargetAtTime(900 + swell * 900, now, 0.2);
    this.seaAudio.setVolume((0.65 + waveNorm * 0.5) * cat.mar);

    // ── Gavines ────────────────────────────────────────────────────────
    const gullRate = night ? 0 : storm ? 0.15 : rainLevel > 0 ? 0.4 : winter ? 0.7 : 1;
    this.gulls.audio.setVolume(cat.mar);
    if (gullRate > 0 && this.elapsed > this.gulls.nextEventSec) {
      const along = (Math.random() - 0.5) * 160;
      this.placeOnCoast(playerPos, this.gulls.audio.position, along, 10 + Math.random() * 40);
      this.gulls.audio.position.y = 12 + Math.random() * 18;
      playGull(this.ctx, this.gulls.bus, now + 0.05);
      this.gulls.nextEventSec = this.elapsed + (4 + Math.random() * 9) / gullRate;
    }

    // ── Ciutat ─────────────────────────────────────────────────────────
    const crowd =
      (night ? 0.3 : dusk ? 0.85 : 1) * (rainLevel > 0 ? 0.35 : 1) * (summer ? 1.15 : winter ? 0.75 : 1);
    if (this.elapsed > this.murmurNextSec) {
      this.murmurBands.forEach((band) => band.gain.setTargetAtTime(0.1 + Math.random() * 0.45, now, 0.09));
      this.murmurNextSec = this.elapsed + 0.12 + Math.random() * 0.2;
    }
    for (const st of this.streets) {
      st.audio.setVolume(crowd * cat.ciutat);
      const dist = st.audio.position.distanceTo(playerPos);
      if (dist > 120 || this.elapsed < st.nextEventSec) continue;
      if (st.terrace && !night && rainLevel === 0 && Math.random() < 0.45) {
        playClink(this.ctx, st.bus, now + 0.02);
      } else {
        const steps = 3 + Math.floor(Math.random() * 5);
        const pace = 0.42 + Math.random() * 0.15;
        for (let i = 0; i < steps; i++) playFootstep(this.ctx, st.bus, now + 0.02 + i * pace, 0.22);
      }
      st.nextEventSec = this.elapsed + (2 + Math.random() * 5) / Math.max(0.3, crowd);
    }

    // ── Tren R1 ────────────────────────────────────────────────────────
    const train = this.opts.getTrain();
    if (train && this.trainAttachedTo !== train) {
      train.add(this.trainAudio);
      this.trainAudio.position.set(0, 2, 0);
      this.trainAttachedTo = train;
    }
    // Se sent mentre el tren és a la vista (sobre la via real recorre tot Calella, no només el Passeig)
    const passing = !!train && (env.isTrainPassing || (train.visible && (train.parent?.visible ?? false)));
    // Aturat a l'andana només es queda el ronc dels motors, sense el cop de les juntes
    const trainSpeed = Math.min(1, this.opts.getTrainSpeed() / 22);
    this.trainRumble.gain.setTargetAtTime(passing ? 0.12 + 0.88 * trainSpeed : 0, now, passing ? 0.6 : 1.2);
    this.trainAudio.setVolume(cat.ciutat * 1.1);
    if (passing && train) {
      if (!this.trainWasPassing) this.trainHornDone = false;
      train.getWorldPosition(this.tmp);
      const d = this.tmp.distanceTo(playerPos);
      if (!this.trainHornDone && d < 350) {
        playTrainHorn(this.ctx, this.trainRumble, now + 0.05);
        this.trainHornDone = true;
      }
      if (trainSpeed > 0.08 && this.elapsed > this.nextClackSec) {
        playRailClack(this.ctx, this.trainRumble, now + 0.02);
        this.nextClackSec = this.elapsed + (0.32 + Math.random() * 0.12) / trainSpeed;
      }
    }
    this.trainWasPassing = passing;

    // ── Ocells (de dia) ────────────────────────────────────────────────
    const birdRate = night ? 0 : (rainLevel > 0 ? 0.2 : 1) * (dusk ? 0.6 : 1) * (winter ? 0.5 : 1);
    for (const b of this.birds) {
      b.audio.setVolume(cat.natura);
      if (birdRate === 0 || this.elapsed < b.nextEventSec) continue;
      if (b.audio.position.distanceTo(playerPos) < BIRD_RANGE_M) playBirdPhrase(this.ctx, b.bus, now + 0.02);
      b.nextEventSec = this.elapsed + (1.5 + Math.random() * 5) / birdRate;
    }

    // ── Grills (nits sense pluja, no a l'hivern) ───────────────────────
    // Canten una estona curta i callen: sempre sonant, cansen
    const cricketNight = this.settings.crickets && night && rainLevel === 0 && !winter;
    if (cricketNight && this.elapsed > this.cricketsNextSec) {
      this.cricketsUntilSec = this.elapsed + 3 + Math.random() * 3;
      this.cricketsNextSec = this.cricketsUntilSec + 30 + Math.random() * 40;
    }
    const cricketLevel = cricketNight && this.elapsed < this.cricketsUntilSec ? (summer ? 0.4 : 0.28) : 0;
    this.crickets.gain.gain.setTargetAtTime(cricketLevel * cat.natura, now, 0.6);

    // ── Clima ─────────────────────────────────────────────────────────
    this.rain.gain.gain.setTargetAtTime(rainLevel * 0.75 * cat.clima, now, 1.2);
    const windLevel = Math.min(1, env.windStrength * 0.6 + Math.min(1, altitude / 40) * 0.35);
    this.wind.gain.gain.setTargetAtTime(windLevel * cat.clima, now, 1.0);
    if (this.elapsed > this.windNextSec) {
      this.windGust.gain.setTargetAtTime(0.25 + Math.random() * 0.75, now, 0.8 + Math.random());
      this.windNextSec = this.elapsed + 1.5 + Math.random() * 3;
    }
    this.thunder.gain.gain.setTargetAtTime(cat.clima * 0.9, now, 0.1);
    if (storm && this.elapsed > this.nextThunderSec) {
      playThunder(this.ctx, this.thunderBus, now + 0.05);
      this.nextThunderSec = this.elapsed + 14 + Math.random() * 26;
    }
  }

  dispose(): void {
    this.root.removeFromParent();
    this.listener.removeFromParent();
    void this.ctx.close();
  }

  // ── Auxiliars ─────────────────────────────────────────────────────────

  private updateMaster(): void {
    const s = this.settings;
    const target = !s || !s.enabled ? 0 : s.master * (this.musicPlaying ? s.duckWithMusic : 1);
    this.listener.gain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.4);
  }

  private makePositional(source: AudioNode, refDistance: number, rolloff: number, addToRoot = true): THREE.PositionalAudio {
    const audio = new THREE.PositionalAudio(this.listener);
    audio.setNodeSource(source as AudioBufferSourceNode);
    audio.setDistanceModel('inverse');
    audio.setRefDistance(refDistance);
    audio.setRolloffFactor(rolloff);
    audio.setMaxDistance(4000);
    audio.setVolume(0);
    if (addToRoot) this.root.add(audio);
    return audio;
  }

  private makeEmitter(category: SoundCategory, refDistance: number, rolloff: number): Emitter {
    const bus = makeGain(this.ctx, 1);
    return { audio: this.makePositional(bus, refDistance, rolloff), bus, category, level: 0, nextEventSec: 2 };
  }

  private makeGlobal(source: AudioNode): THREE.Audio {
    const audio = new THREE.Audio(this.listener);
    audio.setNodeSource(source as AudioBufferSourceNode);
    audio.gain.gain.value = 0;
    return audio;
  }

  private locationPosition(id: string, height: number): THREE.Vector3 | null {
    const loc = this.opts.loader.getLocations().find((l) => l.id === id);
    if (!loc) return null;
    const p = this.opts.loader.latLonToLocal(loc.lat, loc.lon);
    const ground = this.opts.loader.getGroundHeight(p.x, p.z);
    return new THREE.Vector3(p.x, (Number.isFinite(ground) ? ground : 0) + height, p.z);
  }

  /**
   * Col·loca `out` al punt de la costa més proper al jugador, desplaçat
   * `along` metres seguint la costa i `seaward` metres mar endins (+z).
   */
  private placeOnCoast(player: THREE.Vector3, out: THREE.Vector3, along: number, seaward: number): void {
    const c = this.coast;
    if (c.length < 2) {
      // Sense nivell generat: el mar queda al +z del centre, com al pla antic
      out.set(player.x + along, 1.5, Math.max(player.z + 120, 220) + seaward);
      return;
    }
    let best = Infinity;
    let bx = c[0][0];
    let bz = c[0][1];
    let tx = 1;
    let tz = 0;
    for (let i = 0; i < c.length - 1; i++) {
      const [ax, az] = c[i];
      const [cx, cz] = c[i + 1];
      const dx = cx - ax;
      const dz = cz - az;
      const len2 = dx * dx + dz * dz || 1;
      const t = Math.max(0, Math.min(1, ((player.x - ax) * dx + (player.z - az) * dz) / len2));
      const px = ax + dx * t;
      const pz = az + dz * t;
      const d = (px - player.x) ** 2 + (pz - player.z) ** 2;
      if (d < best) {
        best = d;
        bx = px;
        bz = pz;
        const len = Math.sqrt(len2);
        tx = dx / len;
        tz = dz / len;
      }
    }
    // Normal cap al mar: la costa va de SO a NE i el mar queda a +z
    let nx = -tz;
    let nz = tx;
    if (nz < 0) {
      nx = -nx;
      nz = -nz;
    }
    out.set(bx + tx * along + nx * seaward, 1.5, bz + tz * along + nz * seaward);
  }

  /** Els navegadors només deixen sonar àudio després d'un gest de l'usuari. */
  private installUnlock(): void {
    const unlock = (): void => {
      if (this.ctx.state === 'suspended' && !document.hidden) this.ctx.resume().catch(() => undefined);
    };
    ['pointerdown', 'keydown', 'touchend'].forEach((ev) => window.addEventListener(ev, unlock, { passive: true }));
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.ctx.suspend().catch(() => undefined);
      else if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => undefined);
    });
  }
}
