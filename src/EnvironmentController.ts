import * as THREE from 'three';
import type { Engine } from './Engine';
import type { CalellaLoader } from './CalellaLoader';
import type { PlayerProfile, SeasonType, TimeOfDay, WeatherType } from './types';
import type { GradeSettings } from './style/PostFX';
import type { SkyPalette } from './style/StylizedSky';
import type { CoastFrame } from './style/LowPolyWorld';
import { BOGIE_M, CAR_PITCH_M, RodaliesTrain, TRAIN_CARS, TRAIN_LENGTH_M } from './world/RodaliesTrain';
import { trainAt } from './world/TrainTimetable';
import { setNightEmissiveBlend, setWetness, registerNightEmissive } from './style/LowPolyStyle';
import type { StreetLamps } from './world/StreetLamps';
import { calendarMonth, pickWeather, seasonOf, type Month } from './world/SeasonCalendar';

export interface EnvironmentState {
  month: Month;
  /** Cert si el mes és el del calendari i no un de triat a Configuració. */
  isCalendarMonth: boolean;
  season: SeasonType;
  timeOfDay: TimeOfDay;
  weather: WeatherType;
  fogDensity: number;
  windStrength: number; // 0..1 (alt durant temporal_llevant)
  waveHeightM: number;
  cloudCoverageFactor: number; // 0 = clar, 1 = núvol tapant el sol
  isTrainPassing: boolean;
  isLighthouseActive: boolean;
}

const SEASON_PRESETS: Record<
  SeasonType,
  {
    label: string;
    tempTintHex: number;
    sunElevationScale: number;
    baseFogScale: number;
  }
> = {
  primavera: {
    label: 'Primavera',
    tempTintHex: 0xfff8eb,
    sunElevationScale: 1.0,
    baseFogScale: 0.95,
  },
  estiu: {
    label: 'Estiu',
    tempTintHex: 0xfff0d4,
    sunElevationScale: 1.15,
    baseFogScale: 0.78,
  },
  tardor: {
    label: 'Tardor',
    tempTintHex: 0xfde2c4,
    sunElevationScale: 0.85,
    baseFogScale: 1.35,
  },
  hivern: {
    label: 'Hivern',
    tempTintHex: 0xdbeafe,
    sunElevationScale: 0.65,
    baseFogScale: 1.45,
  },
};

interface LightPreset {
  sky: SkyPalette;
  sunGlow: number;
  sunHex: number;
  sunIntensity: number;
  ambientSkyHex: number;
  ambientGroundHex: number;
  ambientIntensity: number;
  envIntensity: number;
  sunPos: [number, number, number];
  baseFog: number;
  grade: GradeSettings;
}

/**
 * Paletes inspirades en les il·lustracions low-poly de referència:
 * dia clar i càlid, capvespre lila-daurat i nit blau fosc amb fanals taronja.
 */
const LIGHT_PRESETS: Record<TimeOfDay, LightPreset> = {
  dia: {
    // Tarda clara (fase 3): cel blau net a dalt, horitzó càlid, sol una mica baix (ombres llargues)
    // i ombres neutres-càlides en lloc de blau-grises.
    sky: { top: 0x4f8ad6, horizon: 0xf4dcb6, bottom: 0xcdb79c, sunGlow: 0xfff0cf },
    sunGlow: 0.6,
    sunHex: 0xffe6bf,
    sunIntensity: 2.9,
    ambientSkyHex: 0x7d9cc4,
    ambientGroundHex: 0x9a7656,
    ambientIntensity: 0.78,
    envIntensity: 0.35,
    sunPos: [200, 190, 150], // elevació ~37°
    baseFog: 0.0005,
    grade: {
      bloomStrength: 0.2,
      bloomThreshold: 0.93,
      saturation: 1.14,
      contrast: 1.06,
      shadowTint: 0x6f6a8c,
      highlightTint: 0xffd29a,
      splitStrength: 0.1,
      vignette: 0.22,
    },
  },
  capvespre: {
    // Hora daurada de la referència (fase 3): cel blau a dalt i daurat a l'horitzó, sol baix
    // (~11°) que encén les façanes, ombres llargues marró-blavoses i boira daurada lleu.
    sky: { top: 0x5a86c8, horizon: 0xffc887, bottom: 0xa8806a, sunGlow: 0xffd9a0 },
    sunGlow: 1.25,
    sunHex: 0xffb260,
    sunIntensity: 3.4,
    ambientSkyHex: 0x8fa3c8,
    ambientGroundHex: 0x8c5e44,
    ambientIntensity: 0.62,
    envIntensity: 0.4,
    sunPos: [-320, 75, 220], // elevació ~11° (ombres llargues)
    baseFog: 0.0012,
    grade: {
      bloomStrength: 0.38,
      bloomThreshold: 0.88,
      saturation: 1.12,
      contrast: 1.08,
      shadowTint: 0x55608e,
      highlightTint: 0xffb25e,
      splitStrength: 0.14,
      vignette: 0.28,
    },
  },
  nit: {
    sky: { top: 0x070b24, horizon: 0x27285a, bottom: 0x0d0d1c, sunGlow: 0x8fa4ff },
    sunGlow: 0.25,
    sunHex: 0x8ea6ff,
    sunIntensity: 0.32,
    ambientSkyHex: 0x2c3870,
    ambientGroundHex: 0x2a2030,
    ambientIntensity: 0.85,
    envIntensity: 0.25,
    sunPos: [-120, 210, -140],
    baseFog: 0.0009,
    grade: {
      bloomStrength: 0.55,
      bloomThreshold: 0.9,
      saturation: 1.1,
      contrast: 1.08,
      shadowTint: 0x3b3f8f,
      highlightTint: 0xffa04a,
      splitStrength: 0.2,
      vignette: 0.4,
    },
  },
};

/** Fanals del nucli antic i del Passeig (lat, lon). */
const STREET_LAMPS: [number, number][] = [
  [41.6138, 2.65815], [41.61368, 2.65852], [41.61388, 2.65842], [41.61362, 2.65818],
  [41.61335, 2.65745], [41.61325, 2.65705], [41.61342, 2.65775], [41.6131, 2.65735],
  [41.61268, 2.65805], [41.61295, 2.6581], [41.61318, 2.65788],
  [41.6141, 2.6587], [41.61445, 2.6592], [41.6148, 2.6597], [41.61515, 2.6603],
  [41.6161, 2.66005], [41.61598, 2.66045], [41.61755, 2.66115], [41.6177, 2.6616],
];

const RAIN_DROP_COUNT = 2200;
const RAIN_AREA = 70;
const LAMP_LIGHT_POOL = 8;
/** Fanals amb llum real en mode lleuger (sempre els més propers al jugador). */
const LAMP_LIGHT_POOL_LOW = 4;
/** Centre de les andanes (x, z): el punt on s'atura el tren. */
const R1_STATION: [number, number] = [668, -106.8];
/** Distància (m) al Passeig per comptar que «passa el tren» (bonus de foto). */
const R1_PASSEIG_RADIUS_M = 260;

/** Tots els paràmetres visuals que es fonen durant una transició. */
interface EnvLook {
  skyTop: THREE.Color;
  skyHorizon: THREE.Color;
  skyBottom: THREE.Color;
  sunGlowColor: THREE.Color;
  sunGlow: number;
  fogDensity: number;
  sunColor: THREE.Color;
  sunDir: THREE.Vector3;
  sunIntensity: number;
  ambientSky: THREE.Color;
  ambientGround: THREE.Color;
  ambientIntensity: number;
  envIntensity: number;
  bloomStrength: number;
  bloomThreshold: number;
  saturation: number;
  contrast: number;
  shadowTint: THREE.Color;
  highlightTint: THREE.Color;
  splitStrength: number;
  vignette: number;
  wDay: number;
  wDusk: number;
  wNight: number;
  lighthouse: number;
}

function cloneLook(l: EnvLook): EnvLook {
  const out = { ...l } as EnvLook;
  for (const k of Object.keys(l) as (keyof EnvLook)[]) {
    const v = l[k];
    if (v instanceof THREE.Color || v instanceof THREE.Vector3) (out as unknown as Record<string, unknown>)[k] = v.clone();
  }
  return out;
}

/** out = a + (b - a) * t, camp a camp (colors, vectors i nombres). */
function lerpLook(out: EnvLook, a: EnvLook, b: EnvLook, t: number): void {
  const o = out as unknown as Record<string, unknown>;
  for (const k of Object.keys(a) as (keyof EnvLook)[]) {
    const va = a[k];
    const vb = b[k];
    if (va instanceof THREE.Color) (o[k] as THREE.Color).copy(va).lerp(vb as THREE.Color, t);
    else if (va instanceof THREE.Vector3) (o[k] as THREE.Vector3).copy(va).lerp(vb as THREE.Vector3, t).normalize();
    else o[k] = (va as number) + ((vb as number) - (va as number)) * t;
  }
}

const LAMP_LIGHT_INTENSITY = 20;
/** Durada de les transicions: canvi manual (botons) i cicle automàtic. */
const MANUAL_TRANSITION_SEC = 6;
const AUTO_TRANSITION_SEC = 30;

const CREST_STEP_M = 8;

/**
 * Línia de costa per a una cresta que passa a `offset` metres: com més endins del mar, més suau. Seguint cada roca de la
 * vora, les crestes es creuarien entre elles. Les normals miren totes cap al mar.
 */
function crestLine(coast: readonly [number, number][], offset: number): { line: [number, number][]; normals: [number, number][] } {
  let line: [number, number][] = [coast[0]];
  let left = CREST_STEP_M;
  for (let i = 1; i < coast.length; i++) {
    const [a, b] = [coast[i - 1], coast[i]];
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    let at = left;
    for (; at <= length; at += CREST_STEP_M) line.push([a[0] + ((b[0] - a[0]) * at) / length, a[1] + ((b[1] - a[1]) * at) / length]);
    left = at - length;
  }
  const last = line.length - 1;
  for (let pass = 0; pass < 4 + offset; pass++) {
    line = line.map((p, i) => (i === 0 || i === last ? p : [(line[i - 1][0] + 2 * p[0] + line[i + 1][0]) / 4, (line[i - 1][1] + 2 * p[1] + line[i + 1][1]) / 4]));
  }
  const normals = line.map((_, i): [number, number] => {
    const [a, b] = [line[Math.max(0, i - 1)], line[Math.min(last, i + 1)]];
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [-(b[1] - a[1]) / length, (b[0] - a[0]) / length];
  });
  if (normals.reduce((sum, v) => sum + v[1], 0) < 0) normals.forEach((v) => { v[0] = -v[0]; v[1] = -v[1]; });
  return { line, normals };
}

export class EnvironmentController {
  private readonly engine: Engine;
  private readonly loader: CalellaLoader;

  private month: Month = calendarMonth();
  /** Mes triat a Configuració; null = el del calendari. */
  private chosenMonth: Month | null = null;
  private season: SeasonType = seasonOf(this.month);
  private timeOfDay: TimeOfDay = 'dia';
  private weather: WeatherType = 'assolellat';
  private customFogMultiplier = 1.0;
  private autoCycleEnabled = true;
  /** Fals fins que es comença a jugar: abans, sempre fa bon temps. */
  private canWeatherChange: () => boolean = () => false;
  private hasMonthWeather = false;
  private cycleTimerSec = 0;
  private readonly cycleDurationSec = 180;

  private rainLines: THREE.LineSegments | null = null;
  private readonly rainOffsets = new Float32Array(RAIN_DROP_COUNT * 3);
  private wetness = 0;
  private envMapTarget: THREE.WebGLRenderTarget | null = null;
  private readonly envScene = new THREE.Scene();
  private readonly lampPositions: THREE.Vector3[] = [];
  private readonly lampLights: THREE.PointLight[] = [];
  /** Nivell d'encesa dels llums de la ciutat (0 de dia, 0,65 capvespre, 1 nit). */
  private lampLevel = 0;
  private lampAssignTimer = 0;
  private lampMeshes: THREE.Group | null = null;
  private readonly sunDir = new THREE.Vector3(0, 1, 0);
  private puddlesGroup = new THREE.Group();
  private seaWavesGroup = new THREE.Group();
  private lighthouseBeamPivot: THREE.Group | null = null;
  private lighthouseSpot: THREE.SpotLight | null = null;
  private lighthouseCone: THREE.Mesh | null = null;
  private pmrem: THREE.PMREMGenerator | null = null;
  private lighthouseConeMat: THREE.MeshBasicMaterial | null = null;
  private r1Train: RodaliesTrain | null = null;
  private trainClockSec = 0;
  /** Distància del centre de l'estació a l'inici de la via (m). */
  private stationAlongM = 0;
  /** Via real (x, y, z) i longitud acumulada de cada vèrtex; sense nivell no hi ha tren. */
  private railPts: THREE.Vector3[] | null = null;
  private railCum: number[] = [];
  private passeigAnchor = new THREE.Vector3();
  private isTrainPassing = false;
  private trainSpeedMs = 0;
  private readonly railFront = new THREE.Vector3();
  private readonly railBack = new THREE.Vector3();
  private cloudPhase = 0;
  private currentCloudCoverage = 0;
  private coastAligned = false;
  /** Crestes d'escuma que segueixen la línia de costa real (base, normal cap al mar i desplaçament). */
  private coastCrests: { mesh: THREE.Mesh; base: Float32Array; normal: Float32Array; offset: number }[] = [];
  private currentLook: EnvLook | null = null;
  private fromLook: EnvLook | null = null;
  private targetLook: EnvLook | null = null;
  private transitionT = 1;
  private transitionDurationSec = MANUAL_TRANSITION_SEC;
  private envMapTimerSec = 0;
  private streetLamps: StreetLamps | null = null;

  private onChange?: (state: EnvironmentState) => void;

  constructor(engine: Engine, loader: CalellaLoader) {
    this.engine = engine;
    this.loader = loader;

    this.puddlesGroup.name = 'Calella_Rain_Puddles';
    this.seaWavesGroup.name = 'Calella_Sea_Waves';
    this.engine.scene.add(this.puddlesGroup, this.seaWavesGroup);

    this.buildRainSystem();
    this.buildPuddles();
    this.buildStreetLamps();
    this.buildSeaWaves();
    this.buildLighthouseBeam();
    this.buildR1Train();
    this.startTransition(0);

    engine.onQualityChange((preset) => {
      const budget = preset === 'normal' ? LAMP_LIGHT_POOL : LAMP_LIGHT_POOL_LOW;
      this.lampLights.forEach((light, i) => (light.visible = i < budget));
    });
    // El mapa d'entorn només viu a la gràfica: si el context s'ha perdut, cal tornar-lo a dibuixar
    engine.onContextChange((lost) => {
      if (lost) return;
      this.pmrem = null;
      if (this.currentLook) this.updateEnvironmentMap(this.currentLook.envIntensity);
    });
  }

  setOnChange(cb: (state: EnvironmentState) => void): void {
    this.onChange = cb;
  }

  setAutoCycle(enabled: boolean): void {
    this.autoCycleEnabled = enabled;
  }

  /** Mentre la condició no es compleix (tutorial), el temps no canvia sol. */
  setWeatherGate(canChange: () => boolean): void {
    this.canWeatherChange = canChange;
  }

  /** Tria un mes, o torna al del calendari (null) amb l'hora i el temps canviant sols. */
  setMonth(month: Month | null): void {
    this.chosenMonth = month;
    this.syncMonth();
    this.weather = pickWeather(this.month, this.timeOfDay);
    if (month === null) {
      this.autoCycleEnabled = true;
      this.cycleTimerSec = 0;
    }
    this.startTransition(MANUAL_TRANSITION_SEC);
    this.emitState();
  }

  private syncMonth(): void {
    this.month = this.chosenMonth ?? calendarMonth();
    this.season = seasonOf(this.month);
  }

  setTimeOfDay(time: TimeOfDay, transitionSec = MANUAL_TRANSITION_SEC): void {
    this.timeOfDay = time;
    this.startTransition(transitionSec);
    this.emitState();
  }

  setWeather(weather: WeatherType): void {
    this.weather = weather;
    this.startTransition(MANUAL_TRANSITION_SEC);
    this.emitState();
  }

  /**
   * God Mode ambiental (desbloquejat amb l'Emblema d'Or) o selector manual de proves.
   */
  applyGodModeSettings(
    profile: PlayerProfile,
    time: TimeOfDay,
    weather: WeatherType,
    fogMultiplier = 1.0,
    season?: SeasonType
  ): boolean {
    if (!profile.godModeUnlocked) return false;
    this.autoCycleEnabled = false;
    if (season) this.season = season;
    this.timeOfDay = time;
    this.weather = weather;
    this.customFogMultiplier = THREE.MathUtils.clamp(fogMultiplier, 0.2, 3.0);
    this.startTransition(MANUAL_TRANSITION_SEC);
    this.emitState();
    return true;
  }

  getState(): EnvironmentState {
    const isStorm = this.weather === 'temporal_llevant';
    return {
      month: this.month,
      isCalendarMonth: this.chosenMonth === null,
      season: this.season,
      timeOfDay: this.timeOfDay,
      weather: this.weather,
      fogDensity:
        this.engine.scene.fog instanceof THREE.FogExp2
          ? this.engine.scene.fog.density
          : 0,
      windStrength: isStorm ? 0.95 : this.weather === 'plujos' ? 0.55 : 0.15,
      waveHeightM: isStorm ? 2.4 : this.weather === 'plujos' ? 1.1 : 0.35,
      cloudCoverageFactor: Number(this.currentCloudCoverage.toFixed(2)),
      isTrainPassing: this.isTrainPassing,
      isLighthouseActive: this.timeOfDay !== 'dia',
    };
  }

  update(
    deltaSec: number,
    playerPosOrElapsed: THREE.Vector3 | number,
    isScenePaused = false
  ): void {
    if (isScenePaused) return;

    const playerPos =
      playerPosOrElapsed instanceof THREE.Vector3
        ? playerPosOrElapsed
        : this.engine.camera.position;

    // 1. Primer temps del mes en començar a jugar, i cicle automàtic de llum
    if (!this.hasMonthWeather && this.autoCycleEnabled && this.canWeatherChange()) {
      this.hasMonthWeather = true;
      this.setWeather(pickWeather(this.month, this.timeOfDay));
    }
    if (this.autoCycleEnabled) {
      this.cycleTimerSec += deltaSec;
      if (this.cycleTimerSec >= this.cycleDurationSec) {
        this.cycleTimerSec = 0;
        const order: TimeOfDay[] = ['dia', 'capvespre', 'nit'];
        const nextIdx = (order.indexOf(this.timeOfDay) + 1) % order.length;
        // Cada franja torna a mirar el calendari i pot portar un altre temps
        this.syncMonth();
        if (this.canWeatherChange()) this.weather = pickWeather(this.month, order[nextIdx]);
        this.setTimeOfDay(order[nextIdx], AUTO_TRANSITION_SEC);
      }
    }

    // 2. Pas realista de núvols sobre el sol
    this.cloudPhase += deltaSec * (this.weather === 'temporal_llevant' ? 0.28 : 0.12);
    const baseCloud =
      this.weather === 'assolellat'
        ? 0.12
        : this.weather === 'boira_matinal'
          ? 0.45
          : this.weather === 'nuvol'
            ? 0.65
            : 0.88;
    const wave = (Math.sin(this.cloudPhase) * 0.5 + 0.5) * 0.35;
    this.currentCloudCoverage = THREE.MathUtils.clamp(baseCloud + wave - 0.15, 0, 1);

    // 2b. Transició suau de cel, sol, boira, ambient, postprocessat i llums
    this.advanceTransition(deltaSec);
    const cloudAttenuation = 1 - this.currentCloudCoverage * 0.48;
    this.engine.sunLight.intensity = this.currentSunIntensity() * cloudAttenuation;

    // 3. Pluja en traços inclinats pel vent + paviment que es mulla i s'asseca
    const isRaining = this.weather === 'plujos' || this.weather === 'temporal_llevant';
    if (this.rainLines) {
      this.rainLines.visible = isRaining;
      if (isRaining) {
        const windDrift = this.weather === 'temporal_llevant' ? 11 : 1.5;
        const fallSpeed = this.weather === 'temporal_llevant' ? 34 : 24;
        const streak = 0.9;
        this.rainLines.position.set(playerPos.x, 0, playerPos.z);
        const posAttr = this.rainLines.geometry.getAttribute('position') as THREE.BufferAttribute;
        const arr = posAttr.array as Float32Array;
        const o = this.rainOffsets;
        for (let i = 0; i < RAIN_DROP_COUNT; i++) {
          const k = i * 3;
          o[k] -= windDrift * deltaSec;
          o[k + 1] -= fallSpeed * deltaSec;
          if (o[k + 1] < playerPos.y - 6) {
            o[k] = (Math.random() - 0.5) * RAIN_AREA;
            o[k + 1] = playerPos.y + 14 + Math.random() * 10;
            o[k + 2] = (Math.random() - 0.5) * RAIN_AREA;
          }
          const j = i * 6;
          arr[j] = o[k];
          arr[j + 1] = o[k + 1];
          arr[j + 2] = o[k + 2];
          arr[j + 3] = o[k] + (windDrift / fallSpeed) * streak;
          arr[j + 4] = o[k + 1] + streak;
          arr[j + 5] = o[k + 2];
        }
        posAttr.needsUpdate = true;
      }
    }
    const targetWet = isRaining ? 1 : 0;
    if (this.wetness !== targetWet) {
      const rate = isRaining ? 0.25 : 0.05; // es mulla de pressa, s'asseca a poc a poc
      this.wetness = THREE.MathUtils.clamp(
        this.wetness + Math.sign(targetWet - this.wetness) * rate * deltaSec,
        0,
        1
      );
      setWetness(this.wetness);
    }

    // 3b. Ombres del sol centrades al jugador (més definició amb el mateix mapa d'ombres)
    const sun = this.engine.sunLight;
    sun.target.position.set(playerPos.x, 0, playerPos.z);
    sun.position.copy(sun.target.position).addScaledVector(this.sunDir, 420);

    // 3c. Els llums dels fanals segueixen el jugador (pool petit = bon rendiment)
    this.lampAssignTimer -= deltaSec;
    if (this.lampAssignTimer <= 0) {
      this.lampAssignTimer = 0.5;
      this.assignLampLights(playerPos);
    }

    // 4. Onatge marítim davant de la Platja Gran i Roca Grossa
    const waveAmp = this.weather === 'temporal_llevant' ? 1.4 : this.weather === 'plujos' ? 0.65 : 0.25;
    const waveSpeed = this.weather === 'temporal_llevant' ? 3.2 : 1.4;
    if (this.coastCrests.length) {
      this.updateCoastCrests(waveAmp, waveSpeed);
    } else this.seaWavesGroup.children.forEach((crest, idx) => {
      const phase = this.cloudPhase * 4 * waveSpeed + idx * 0.9;
      crest.position.y = (this.coastAligned ? 1.5 : 0.25) + Math.sin(phase) * waveAmp * 0.5;
      crest.position.z =
        (this.coastAligned ? 8 + idx * 22 : 260 + idx * 45) + Math.cos(phase) * (waveAmp * 4);
    });

    // 5. Feix giratori del Far de Calella
    if (this.lighthouseBeamPivot && this.lighthouseSpot) {
      const level = this.currentLighthouseLevel();
      const active = level > 0.02;
      // Només s'amaga el con: si el focus sortís de l'escena de dia, canviaria el nombre de llums i
      // cada capvespre es recompilarien tots els materials, amb una estrebada.
      if (this.lighthouseCone) this.lighthouseCone.visible = active;
      this.lighthouseSpot.intensity = 18 * level;
      if (this.lighthouseConeMat) this.lighthouseConeMat.opacity = 0.09 * Math.min(1, level * 2);
      if (active) {
        this.lighthouseBeamPivot.rotation.y += deltaSec * 0.55;
      }
    }

    // 6. Pas periòdic del tren Rodalies R1
    this.updateR1Train(deltaSec);
  }

  // ---------------------------------------------------------------------------
  // Aspecte ambiental interpolable (transicions suaus entre franges i climes)
  // ---------------------------------------------------------------------------

  /** Calcula l'aspecte objectiu per a la franja i el clima actuals. */
  private computeLook(): EnvLook {
    const preset = LIGHT_PRESETS[this.timeOfDay];
    const seasonPreset = SEASON_PRESETS[this.season];

    const weatherTint =
      this.weather === 'temporal_llevant'
        ? 0.48
        : this.weather === 'plujos'
          ? 0.62
          : this.weather === 'boira_matinal'
            ? 0.86
            : this.weather === 'nuvol'
              ? 0.78
              : 1.0;
    // De nit el cel ja és fosc: la pluja el canvia menys perquè es mantingui el blau profund
    const overcast = (1 - weatherTint) * (this.timeOfDay === 'nit' ? 0.4 : 1);

    const season = new THREE.Color(seasonPreset.tempTintHex);
    const weatherize = (hex: THREE.ColorRepresentation): THREE.Color => {
      const c = new THREE.Color(hex).lerp(season, 0.08);
      const grey = c.r * 0.3 + c.g * 0.55 + c.b * 0.15;
      return c
        .lerp(new THREE.Color(grey, grey, grey * 1.08), Math.min(1, overcast * 1.5))
        .multiplyScalar(1 - overcast * 0.45);
    };

    const weatherFogBoost =
      this.weather === 'boira_matinal'
        ? 3.2
        : this.weather === 'temporal_llevant'
          ? 2.2
          : this.weather === 'plujos'
            ? 1.7
            : this.weather === 'nuvol'
              ? 1.25
              : 1.0;

    const rainy = this.weather === 'plujos' || this.weather === 'temporal_llevant';
    const g = preset.grade;
    return {
      skyTop: weatherize(preset.sky.top),
      skyHorizon: weatherize(preset.sky.horizon),
      skyBottom: weatherize(preset.sky.bottom),
      sunGlowColor: new THREE.Color(preset.sky.sunGlow),
      sunGlow: preset.sunGlow * Math.max(0, 1 - overcast * 1.7),
      fogDensity: preset.baseFog * seasonPreset.baseFogScale * weatherFogBoost * this.customFogMultiplier,
      sunColor: new THREE.Color(preset.sunHex).lerp(season, 0.15),
      sunDir: new THREE.Vector3(
        preset.sunPos[0],
        preset.sunPos[1] * seasonPreset.sunElevationScale,
        preset.sunPos[2]
      ).normalize(),
      sunIntensity: preset.sunIntensity,
      ambientSky: new THREE.Color(preset.ambientSkyHex),
      ambientGround: new THREE.Color(preset.ambientGroundHex),
      ambientIntensity: preset.ambientIntensity * (0.75 + weatherTint * 0.25),
      envIntensity: preset.envIntensity,
      bloomStrength: g.bloomStrength * (rainy && this.timeOfDay !== 'dia' ? 1.25 : 1),
      bloomThreshold: g.bloomThreshold,
      saturation: g.saturation * (1 - overcast * 0.35),
      contrast: g.contrast,
      shadowTint: new THREE.Color(g.shadowTint),
      highlightTint: new THREE.Color(g.highlightTint),
      splitStrength: g.splitStrength * (1 - overcast * 0.5),
      vignette: g.vignette,
      wDay: this.timeOfDay === 'dia' ? 1 : 0,
      wDusk: this.timeOfDay === 'capvespre' ? 1 : 0,
      wNight: this.timeOfDay === 'nit' ? 1 : 0,
      lighthouse: this.timeOfDay === 'nit' ? 1 : this.timeOfDay === 'capvespre' ? 0.5 : 0,
    };
  }

  /** Inicia una transició cap a l'aspecte de l'estat actual (0 = immediata). */
  private startTransition(durationSec: number): void {
    const target = this.computeLook();
    this.puddlesGroup.visible = this.weather === 'plujos' || this.weather === 'temporal_llevant';
    if (!this.currentLook || durationSec <= 0) {
      this.currentLook = target;
      this.fromLook = cloneLook(target);
      this.targetLook = target;
      this.transitionT = 1;
      this.applyLook(this.currentLook, true);
      return;
    }
    this.fromLook = cloneLook(this.currentLook);
    this.targetLook = target;
    this.transitionDurationSec = durationSec;
    this.transitionT = 0;
  }

  private advanceTransition(deltaSec: number): void {
    if (!this.currentLook || !this.fromLook || !this.targetLook || this.transitionT >= 1) return;
    this.transitionT = Math.min(1, this.transitionT + deltaSec / this.transitionDurationSec);
    const t = this.transitionT;
    const e = t * t * (3 - 2 * t); // smoothstep: comença i acaba suau
    lerpLook(this.currentLook, this.fromLook, this.targetLook, e);
    // El mapa d'entorn (reflexos) és car de regenerar: 2 cops per segon n'hi ha prou
    this.envMapTimerSec -= deltaSec;
    const refreshEnv = this.envMapTimerSec <= 0 || t >= 1;
    if (refreshEnv) this.envMapTimerSec = 0.5;
    this.applyLook(this.currentLook, refreshEnv);
  }

  private applyLook(look: EnvLook, refreshEnvMap: boolean): void {
    this.engine.sky.setPalette(
      { top: look.skyTop, horizon: look.skyHorizon, bottom: look.skyBottom, sunGlow: look.sunGlowColor },
      look.sunGlow
    );

    // Boira daurada (o grisa si plou) del mateix color que l'horitzó
    const scene = this.engine.scene;
    if (scene.background instanceof THREE.Color) scene.background.copy(look.skyHorizon);
    else scene.background = look.skyHorizon.clone();
    if (scene.fog instanceof THREE.FogExp2) {
      scene.fog.color.copy(look.skyHorizon);
      scene.fog.density = look.fogDensity;
    } else {
      scene.fog = new THREE.FogExp2(look.skyHorizon.getHex(), look.fogDensity);
    }

    this.engine.sunLight.color.copy(look.sunColor);
    this.sunDir.copy(look.sunDir);
    this.engine.sky.setSunDirection(this.sunDir);
    this.engine.ambientLight.color.copy(look.ambientSky);
    this.engine.ambientLight.groundColor.copy(look.ambientGround);
    this.engine.ambientLight.intensity = look.ambientIntensity;

    this.engine.postFx.setGrade({
      bloomStrength: look.bloomStrength,
      bloomThreshold: look.bloomThreshold,
      saturation: look.saturation,
      contrast: look.contrast,
      shadowTint: look.shadowTint,
      highlightTint: look.highlightTint,
      splitStrength: look.splitStrength,
      vignette: look.vignette,
    });

    // Finestres, fanals i llanterna del far s'encenen de mica en mica
    setNightEmissiveBlend(look.wDay, look.wDusk, look.wNight);
    const lampLevel = look.wDusk * 0.65 + look.wNight;
    this.lampLevel = lampLevel;
    for (const l of this.lampLights) l.intensity = LAMP_LIGHT_INTENSITY * lampLevel;
    this.streetLamps?.setLevel(lampLevel);

    if (refreshEnvMap) this.updateEnvironmentMap(look.envIntensity);
    else scene.environmentIntensity = look.envIntensity;
  }

  /** Nivell dels fanals (0 de dia, 1 de nit): el fan servir també el far de la bici. */
  getLampLevel(): number {
    return this.lampLevel;
  }

  /** Intensitat del sol abans de l'atenuació per núvols (interpolada). */
  private currentSunIntensity(): number {
    return this.currentLook?.sunIntensity ?? LIGHT_PRESETS[this.timeOfDay].sunIntensity;
  }

  /** Nivell del far (0 apagat, 0,5 capvespre, 1 nit), interpolat. */
  private currentLighthouseLevel(): number {
    return this.currentLook?.lighthouse ?? 0;
  }

  private updateEnvironmentMap(intensity: number): void {
    const scene = this.engine.scene;
    if (this.envScene.children.length === 0) {
      const skyClone = new THREE.Mesh(this.engine.sky.mesh.geometry, this.engine.sky.mesh.material);
      this.envScene.add(skyClone);
      // Three.js crea i llença aquest mateix material a cada mapa d'entorn. Amb una còpia que es queda, el
      // programa ja hi és i no es torna a compilar dues vegades per segon mentre canvia l'hora o el temps.
      const keepAlive = new THREE.MeshBasicMaterial({ name: 'PMREM.Background', side: THREE.BackSide, depthWrite: false, depthTest: false });
      const box = new THREE.Mesh(new THREE.BoxGeometry(), keepAlive);
      box.renderOrder = -1;
      this.envScene.add(box);
    }
    // Es reaprofita: crear-ne un cada cop torna a compilar els seus shaders enmig de la transició
    this.pmrem ??= new THREE.PMREMGenerator(this.engine.renderer);
    const target = this.pmrem.fromScene(this.envScene, 0.02, 0.1, 5000);
    this.envMapTarget?.dispose();
    this.envMapTarget = target;
    scene.environment = target.texture;
    scene.environmentIntensity = intensity;
  }

  private buildRainSystem(): void {
    // Cada gota és un traç curt (2 vèrtexs): es llegeix com a pluja real a la càmera
    const positions = new Float32Array(RAIN_DROP_COUNT * 6);
    for (let i = 0; i < RAIN_DROP_COUNT; i++) {
      this.rainOffsets[i * 3] = (Math.random() - 0.5) * RAIN_AREA;
      this.rainOffsets[i * 3 + 1] = Math.random() * 24;
      this.rainOffsets[i * 3 + 2] = (Math.random() - 0.5) * RAIN_AREA;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));

    const mat = new THREE.LineBasicMaterial({
      color: 0xb8c4e0,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
    });

    this.rainLines = new THREE.LineSegments(geo, mat);
    this.rainLines.name = 'Calella_Rain_Streaks';
    this.rainLines.frustumCulled = false;
    this.rainLines.visible = false;
    this.engine.scene.add(this.rainLines);
  }

  private buildStreetLamps(): void {
    const group = new THREE.Group();
    group.name = 'Calella_Street_Lamps';
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x23211f, roughness: 0.6, metalness: 0.4 });
    const bulbMat = new THREE.MeshStandardMaterial({
      color: 0xffe2b0,
      emissive: 0xffb45e,
      emissiveIntensity: 0,
    });
    registerNightEmissive(bulbMat, { day: 0, dusk: 2.5, night: 4 });

    const poleGeo = new THREE.CylinderGeometry(0.09, 0.14, 4.2, 6);
    poleGeo.translate(0, 2.1, 0);
    const headGeo = new THREE.CylinderGeometry(0.32, 0.18, 0.55, 6);
    const poles = new THREE.InstancedMesh(poleGeo, poleMat, STREET_LAMPS.length);
    const heads = new THREE.InstancedMesh(headGeo, bulbMat, STREET_LAMPS.length);
    const m = new THREE.Matrix4();

    STREET_LAMPS.forEach(([lat, lon], i) => {
      const p = this.loader.latLonToLocal(lat, lon, 0);
      const g = this.loader.getGroundHeight(p.x, p.z);
      this.lampPositions.push(new THREE.Vector3(p.x, g + 4.4, p.z));
      m.makeTranslation(p.x, g, p.z);
      poles.setMatrixAt(i, m);
      m.makeTranslation(p.x, g + 4.45, p.z);
      heads.setMatrixAt(i, m);
    });
    poles.castShadow = true;
    this.lampMeshes = new THREE.Group();
    this.lampMeshes.add(poles, heads);
    group.add(this.lampMeshes);

    for (let i = 0; i < LAMP_LIGHT_POOL; i++) {
      // Sempre visibles (intensitat 0 de dia): així no es recompilen shaders en encendre'ls
      const light = new THREE.PointLight(0xffa857, 0, 30, 2);
      group.add(light);
      this.lampLights.push(light);
    }
    this.engine.scene.add(group);
  }

  /**
   * Fa servir els fanals del GLB de la ciutat com a fonts del pool de llums i
   * amaga els fanals provisionals (per no duplicar-los).
   */
  setLampSources(positions: THREE.Vector3[]): void {
    if (positions.length === 0) return;
    this.lampPositions.length = 0;
    for (const p of positions) {
      // Evita duplicats (un fanal partit entre dues cel·les)
      if (this.lampPositions.some((q) => q.distanceToSquared(p) < 2.25)) continue;
      this.lampPositions.push(p.clone().setY(p.y - 0.4));
    }
    if (this.lampMeshes) this.lampMeshes.visible = false;
    this.lampAssignTimer = 0;
  }

  /** Connecta els fanals dels carrers: s'encenen amb la transició i alimenten el pool de llums reals. */
  attachStreetLamps(lamps: StreetLamps): void {
    this.streetLamps = lamps;
    // assignLampLights baixa 0,35 m la llum: es compensa per deixar-la al centre de la bombeta
    for (const p of lamps.bulbPositions) this.lampPositions.push(new THREE.Vector3(p.x, p.y + 0.35, p.z));
    if (this.currentLook) lamps.setLevel(this.currentLook.wDusk * 0.65 + this.currentLook.wNight);
    this.lampAssignTimer = 0;
  }

  /** Col·loca el pool de llums puntuals als fanals més propers al jugador. */
  private assignLampLights(playerPos: THREE.Vector3): void {
    if (this.lampLights.length === 0) return;
    const sorted = this.lampPositions
      .map((p) => ({ p, d: p.distanceToSquared(playerPos) }))
      .sort((a, b) => a.d - b.d);
    this.lampLights.forEach((light, i) => {
      const slot = sorted[i];
      if (slot) light.position.set(slot.p.x, slot.p.y - 0.35, slot.p.z);
    });
  }

  /** Alinea les crestes d'escuma amb la línia de costa real (SO-NE). */
  alignSeaToCoast(coast: CoastFrame): void {
    this.seaWavesGroup.position.copy(coast.anchor);
    this.seaWavesGroup.rotation.y = coast.yaw;
    this.coastAligned = true;
  }

  /**
   * Onatge sobre la línia de costa real del nivell (`coastline`, el mar queda a +z): crestes
   * d'escuma paral·leles a la costa, també on fa corba (Capaspre, Garbí), en lloc de barres rectes.
   */
  followCoastline(coast: [number, number][], seaLevel: number): void {
    if (coast.length < 2) return;
    this.seaWavesGroup.clear();
    this.seaWavesGroup.position.set(0, 0, 0);
    this.seaWavesGroup.rotation.set(0, 0, 0);
    const foamMat = new THREE.MeshStandardMaterial({ color: 0xe0f2fe, roughness: 0.4, transparent: true, opacity: 0.65 });
    const halfWidth = 0.7;
    for (let c = 0; c < 6; c++) {
      const offset = 6 + c * 12;
      const { line, normals } = crestLine(coast, offset);
      const n = line.length;
      const base = new Float32Array(n * 2 * 3);
      const normal = new Float32Array(n * 2 * 2);
      for (let i = 0; i < n; i++) {
        const [x, z] = line[i];
        const [nx, nz] = normals[i];
        for (let side = 0; side < 2; side++) {
          const w = side === 0 ? -halfWidth : halfWidth;
          const k = i * 2 + side;
          base[k * 3] = x + nx * (offset + w);
          base[k * 3 + 1] = seaLevel + 0.18;
          base[k * 3 + 2] = z + nz * (offset + w);
          normal[k * 2] = nx;
          normal[k * 2 + 1] = nz;
        }
      }
      const index: number[] = [];
      for (let i = 0; i < n - 1; i++) {
        const a = i * 2;
        index.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(base.slice(), 3));
      geo.setIndex(index);
      geo.computeVertexNormals();
      const mesh = new THREE.Mesh(geo, foamMat);
      mesh.name = `Calella_Sea_Wave_${c}`;
      mesh.frustumCulled = false;
      this.seaWavesGroup.add(mesh);
      this.coastCrests.push({ mesh, base, normal, offset });
    }
    this.coastAligned = true;
  }

  private updateCoastCrests(waveAmp: number, waveSpeed: number): void {
    this.coastCrests.forEach((crest, idx) => {
      const phase = this.cloudPhase * 4 * waveSpeed + idx * 0.9;
      const shift = Math.cos(phase) * waveAmp * 4; // avança i recula cap a la sorra
      const lift = Math.sin(phase) * waveAmp * 0.5;
      const attr = crest.mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
      const arr = attr.array as Float32Array;
      const verts = crest.base.length / 3;
      for (let k = 0; k < verts; k++) {
        arr[k * 3] = crest.base[k * 3] + crest.normal[k * 2] * shift;
        arr[k * 3 + 1] = crest.base[k * 3 + 1] + lift;
        arr[k * 3 + 2] = crest.base[k * 3 + 2] + crest.normal[k * 2 + 1] * shift;
      }
      attr.needsUpdate = true;
    });
  }

  /** Ajusta l'alçada del feix del far a la llanterna del model. */
  setLighthouseHeight(y: number): void {
    if (this.lighthouseBeamPivot) this.lighthouseBeamPivot.position.y = y;
  }

  private buildPuddles(): void {
    const puddleMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.06,
      metalness: 0.85,
      transparent: true,
      opacity: 0.72,
    });

    const puddleCoords = [
      { lat: 41.61375, lon: 2.65833, radius: 4.5 },
      { lat: 41.61328, lon: 2.65728, radius: 5.2 },
      { lat: 41.61319, lon: 2.66256, radius: 6.0 },
      { lat: 41.61761, lon: 2.66137, radius: 5.0 },
    ];

    for (const p of puddleCoords) {
      const pos = this.loader.latLonToLocal(p.lat, p.lon, 0.04);
      const puddle = new THREE.Mesh(new THREE.CircleGeometry(p.radius, 24), puddleMat);
      puddle.rotation.x = -Math.PI / 2;
      puddle.position.set(pos.x, pos.y, pos.z);
      this.puddlesGroup.add(puddle);
    }
    this.puddlesGroup.visible = false;
  }

  private buildSeaWaves(): void {
    const foamMat = new THREE.MeshStandardMaterial({
      color: 0xe0f2fe,
      roughness: 0.4,
      transparent: true,
      opacity: 0.65,
    });
    for (let i = 0; i < 6; i++) {
      const crest = new THREE.Mesh(new THREE.BoxGeometry(3000, 0.2, 1.4), foamMat);
      crest.position.set(0, 0.25, 260 + i * 45);
      this.seaWavesGroup.add(crest);
    }
  }

  private buildLighthouseBeam(): void {
    const farPos = this.loader.latLonToLocal(41.60802, 2.64621, 52);
    const pivot = new THREE.Group();
    pivot.name = 'Calella_Lighthouse_Beam';
    pivot.position.set(farPos.x, farPos.y, farPos.z);

    const spot = new THREE.SpotLight(0xfef08a, 0, 520, Math.PI / 14, 0.45, 1.2);
    spot.position.set(0, 0, 0);
    const target = new THREE.Object3D();
    target.position.set(0, -18, 120);
    pivot.add(spot, target);
    spot.target = target;

    const coneGeo = new THREE.ConeGeometry(22, 160, 16, 1, true);
    coneGeo.translate(0, -80, 0);
    coneGeo.rotateX(Math.PI / 2);
    const coneMat = new THREE.MeshBasicMaterial({
      color: 0xfef08a,
      transparent: true,
      opacity: 0.09,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.lighthouseConeMat = coneMat;
    const coneMesh = new THREE.Mesh(coneGeo, coneMat);
    coneMesh.visible = false;
    pivot.add(coneMesh);
    this.lighthouseCone = coneMesh;

    this.engine.scene.add(pivot);
    this.lighthouseBeamPivot = pivot;
    this.lighthouseSpot = spot;
  }

  private buildR1Train(): void {
    const passeigPos = this.loader.latLonToLocal(41.61319, 2.66256, 1.4);
    this.passeigAnchor.set(passeigPos.x, passeigPos.y, passeigPos.z);

    // Via real del nivell (OSM): sense nivell no hi ha via i, per tant, tampoc tren
    const rail = this.loader.getLevelData()?.railPath;
    if (!rail || rail.length < 2) return;
    this.railPts = rail.map(([x, y, z]) => new THREE.Vector3(x, y, z));
    this.railCum = [0];
    let nearest = Infinity;
    this.railPts.forEach((p, i) => {
      if (i > 0) this.railCum.push(this.railCum[i - 1] + p.distanceTo(this.railPts![i - 1]));
      const d = Math.hypot(p.x - R1_STATION[0], p.z - R1_STATION[1]);
      if (d < nearest) {
        nearest = d;
        this.stationAlongM = this.railCum[i];
      }
    });

    this.r1Train = new RodaliesTrain();
    this.r1Train.group.visible = false;
    this.engine.scene.add(this.r1Train.group);
  }

  /** Punt de la via a la distància `s` (m) des de l'inici; més enllà dels extrems segueix recta i plana. */
  private railPoint(s: number, out: THREE.Vector3): THREE.Vector3 {
    const pts = this.railPts!;
    const cum = this.railCum;
    let i = 1;
    while (i < cum.length - 1 && cum[i] < s) i++;
    const t = (s - cum[i - 1]) / (cum[i] - cum[i - 1] || 1);
    out.lerpVectors(pts[i - 1], pts[i], t);
    if (t < 0) out.y = pts[0].y;
    else if (t > 1) out.y = pts[pts.length - 1].y;
    return out;
  }

  /** Comboi de l'R1 (per lligar-hi el so posicional): el cotxe del mig, perquè el grup no es mou. */
  getR1Train(): THREE.Object3D | null {
    return this.r1Train?.cars[TRAIN_CARS / 2] ?? null;
  }

  /** Velocitat del tren (m/s); 0 si és aturat a l'andana o no n'hi ha cap. */
  getR1Speed(): number {
    return this.trainSpeedMs;
  }

  /** Col·loca cada cotxe sobre els seus dos bogis, de manera que segueix les corbes i el pendent. */
  private updateR1Train(deltaSec: number): void {
    if (!this.r1Train) return;
    this.trainClockSec += deltaSec;
    const total = this.railCum[this.railCum.length - 1];
    const now = trainAt(this.trainClockSec, total, this.stationAlongM, TRAIN_LENGTH_M);
    this.r1Train.group.visible = !!now;
    this.trainSpeedMs = now?.speedMs ?? 0;
    if (!now) {
      this.isTrainPassing = false;
      return;
    }
    const front = this.railFront;
    const back = this.railBack;
    const at = (along: number, out: THREE.Vector3) => this.railPoint(now.forward ? along : total - along, out);
    this.r1Train.cars.forEach((car, i) => {
      const along = now.headM - (i + 0.5) * CAR_PITCH_M;
      // Fora de la via: encara és dins del túnel o ja ha sortit del mapa
      car.visible = along > -CAR_PITCH_M / 2 && along < total + CAR_PITCH_M / 2;
      at(along + BOGIE_M, front);
      at(along - BOGIE_M, back);
      car.position.lerpVectors(back, front, 0.5);
      const run = Math.hypot(front.x - back.x, front.z - back.z);
      car.rotation.set(0, Math.atan2(back.z - front.z, front.x - back.x), Math.atan2(front.y - back.y, run));
    });
    const center = at(now.headM - TRAIN_LENGTH_M / 2, front);
    this.isTrainPassing =
      Math.hypot(center.x - this.passeigAnchor.x, center.z - this.passeigAnchor.z) < R1_PASSEIG_RADIUS_M;
  }

  private emitState(): void {
    this.onChange?.(this.getState());
  }
}
