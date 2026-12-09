import * as THREE from 'three';
import type { Engine } from './Engine';
import type { CalellaLoader } from './CalellaLoader';
import type { PlayerProfile, SeasonType, TimeOfDay, WeatherType } from './types';

export interface EnvironmentState {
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
    defaultWeather: WeatherType;
  }
> = {
  primavera: {
    label: 'Primavera',
    tempTintHex: 0xfff8eb,
    sunElevationScale: 1.0,
    baseFogScale: 0.95,
    defaultWeather: 'assolellat',
  },
  estiu: {
    label: 'Estiu',
    tempTintHex: 0xfff0d4,
    sunElevationScale: 1.15,
    baseFogScale: 0.78,
    defaultWeather: 'assolellat',
  },
  tardor: {
    label: 'Tardor',
    tempTintHex: 0xfde2c4,
    sunElevationScale: 0.85,
    baseFogScale: 1.35,
    defaultWeather: 'nuvol',
  },
  hivern: {
    label: 'Hivern',
    tempTintHex: 0xdbeafe,
    sunElevationScale: 0.65,
    baseFogScale: 1.45,
    defaultWeather: 'temporal_llevant',
  },
};

const LIGHT_PRESETS: Record<
  TimeOfDay,
  {
    skyHex: number;
    sunHex: number;
    sunIntensity: number;
    ambientSkyHex: number;
    ambientGroundHex: number;
    ambientIntensity: number;
    sunPos: [number, number, number];
    baseFog: number;
  }
> = {
  dia: {
    skyHex: 0x9ec5e8,
    sunHex: 0xfffbeb,
    sunIntensity: 2.05,
    ambientSkyHex: 0xdbeafe,
    ambientGroundHex: 0x475569,
    ambientIntensity: 0.85,
    sunPos: [180, 280, 140],
    baseFog: 0.00042,
  },
  capvespre: {
    skyHex: 0xf97316,
    sunHex: 0xfb923c,
    sunIntensity: 1.45,
    ambientSkyHex: 0xfdba74,
    ambientGroundHex: 0x312e81,
    ambientIntensity: 0.65,
    sunPos: [-320, 65, 220],
    baseFog: 0.00068,
  },
  nit: {
    skyHex: 0x0b1120,
    sunHex: 0x93c5fd,
    sunIntensity: 0.35,
    ambientSkyHex: 0x1e293b,
    ambientGroundHex: 0x020617,
    ambientIntensity: 0.42,
    sunPos: [-120, 210, -140],
    baseFog: 0.00085,
  },
};

const RAIN_DROP_COUNT = 2200;
const TRAIN_CYCLE_PERIOD_SEC = 48;
const TRAIN_VISIBLE_WINDOW_SEC = 14;

export class EnvironmentController {
  private readonly engine: Engine;
  private readonly loader: CalellaLoader;

  private season: SeasonType = 'estiu';
  private timeOfDay: TimeOfDay = 'dia';
  private weather: WeatherType = 'assolellat';
  private customFogMultiplier = 1.0;
  private autoCycleEnabled = true;
  private cycleTimerSec = 0;
  private readonly cycleDurationSec = 180;

  private rainPoints: THREE.Points | null = null;
  private puddlesGroup = new THREE.Group();
  private seaWavesGroup = new THREE.Group();
  private lighthouseBeamPivot: THREE.Group | null = null;
  private lighthouseSpot: THREE.SpotLight | null = null;
  private r1TrainGroup: THREE.Group | null = null;
  private r1StartPos = new THREE.Vector3(-1200, 1.4, -62);
  private r1EndPos = new THREE.Vector3(1200, 1.4, -62);
  private trainTimerSec = 12;
  private isTrainPassing = false;
  private cloudPhase = 0;
  private currentCloudCoverage = 0;

  private onChange?: (state: EnvironmentState) => void;

  constructor(engine: Engine, loader: CalellaLoader) {
    this.engine = engine;
    this.loader = loader;

    this.puddlesGroup.name = 'Calella_Rain_Puddles';
    this.seaWavesGroup.name = 'Calella_Sea_Waves';
    this.engine.scene.add(this.puddlesGroup, this.seaWavesGroup);

    this.buildRainSystem();
    this.buildPuddles();
    this.buildSeaWaves();
    this.buildLighthouseBeam();
    this.buildR1Train();
    this.applyLightingAndWeather();
  }

  setOnChange(cb: (state: EnvironmentState) => void): void {
    this.onChange = cb;
  }

  setAutoCycle(enabled: boolean): void {
    this.autoCycleEnabled = enabled;
  }

  setSeason(season: SeasonType, applySeasonalWeather = true): void {
    this.season = season;
    if (applySeasonalWeather) {
      this.weather = SEASON_PRESETS[season].defaultWeather;
    }
    this.applyLightingAndWeather();
    this.emitState();
  }

  setTimeOfDay(time: TimeOfDay): void {
    this.timeOfDay = time;
    this.applyLightingAndWeather();
    this.emitState();
  }

  setWeather(weather: WeatherType): void {
    this.weather = weather;
    this.applyLightingAndWeather();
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
    this.applyLightingAndWeather();
    this.emitState();
    return true;
  }

  getState(): EnvironmentState {
    const isStorm = this.weather === 'temporal_llevant';
    return {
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

    // 1. Cicle automàtic de llum
    if (this.autoCycleEnabled) {
      this.cycleTimerSec += deltaSec;
      if (this.cycleTimerSec >= this.cycleDurationSec) {
        this.cycleTimerSec = 0;
        const order: TimeOfDay[] = ['dia', 'capvespre', 'nit'];
        const nextIdx = (order.indexOf(this.timeOfDay) + 1) % order.length;
        this.setTimeOfDay(order[nextIdx]);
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

    const preset = LIGHT_PRESETS[this.timeOfDay];
    const cloudAttenuation = 1 - this.currentCloudCoverage * 0.48;
    this.engine.sunLight.intensity = preset.sunIntensity * cloudAttenuation;

    // 3. Sistema de pluja i temporal de llevant (amb inclinació pel vent)
    const isRaining = this.weather === 'plujos' || this.weather === 'temporal_llevant';
    if (this.rainPoints) {
      this.rainPoints.visible = isRaining;
      if (isRaining) {
        const windDrift = this.weather === 'temporal_llevant' ? 11 : 1.5;
        const fallSpeed = this.weather === 'temporal_llevant' ? 34 : 24;
        this.rainPoints.position.set(playerPos.x, 0, playerPos.z);
        const posAttr = this.rainPoints.geometry.getAttribute('position') as THREE.BufferAttribute;
        for (let i = 0; i < RAIN_DROP_COUNT; i++) {
          let x = posAttr.getX(i) - windDrift * deltaSec;
          let y = posAttr.getY(i) - fallSpeed * deltaSec;
          if (y < 0) {
            y = 26 + Math.random() * 8;
            x = (Math.random() - 0.5) * 60;
          }
          posAttr.setX(i, x);
          posAttr.setY(i, y);
        }
        posAttr.needsUpdate = true;
      }
    }

    // 4. Onatge marítim davant de la Platja Gran i Roca Grossa
    const waveAmp = this.weather === 'temporal_llevant' ? 1.4 : this.weather === 'plujos' ? 0.65 : 0.25;
    const waveSpeed = this.weather === 'temporal_llevant' ? 3.2 : 1.4;
    this.seaWavesGroup.children.forEach((crest, idx) => {
      const phase = this.cloudPhase * 4 * waveSpeed + idx * 0.9;
      crest.position.y = 0.25 + Math.sin(phase) * waveAmp;
      crest.position.z = 260 + idx * 45 + Math.cos(phase) * (waveAmp * 4);
    });

    // 5. Feix giratori del Far de Calella
    if (this.lighthouseBeamPivot && this.lighthouseSpot) {
      const active = this.timeOfDay !== 'dia';
      this.lighthouseBeamPivot.visible = active;
      this.lighthouseSpot.intensity = active ? (this.timeOfDay === 'nit' ? 18 : 9) : 0;
      if (active) {
        this.lighthouseBeamPivot.rotation.y += deltaSec * 0.55;
      }
    }

    // 6. Pas periòdic del tren Rodalies R1
    this.updateR1Train(deltaSec);
  }

  private applyLightingAndWeather(): void {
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

    const skyColor = new THREE.Color(preset.skyHex)
      .lerp(new THREE.Color(seasonPreset.tempTintHex), 0.14)
      .multiplyScalar(weatherTint);
    this.engine.scene.background = skyColor;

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

    const fogDensity =
      preset.baseFog * seasonPreset.baseFogScale * weatherFogBoost * this.customFogMultiplier;
    this.engine.scene.fog = new THREE.FogExp2(skyColor.getHex(), fogDensity);

    this.engine.sunLight.color.setHex(preset.sunHex).lerp(new THREE.Color(seasonPreset.tempTintHex), 0.25);
    this.engine.sunLight.position.set(
      preset.sunPos[0],
      preset.sunPos[1] * seasonPreset.sunElevationScale,
      preset.sunPos[2]
    );
    this.engine.ambientLight.color.setHex(preset.ambientSkyHex);
    this.engine.ambientLight.groundColor.setHex(preset.ambientGroundHex);
    this.engine.ambientLight.intensity = preset.ambientIntensity * weatherTint;

    this.puddlesGroup.visible =
      this.weather === 'plujos' || this.weather === 'temporal_llevant';
  }

  private buildRainSystem(): void {
    const positions = new Float32Array(RAIN_DROP_COUNT * 3);
    for (let i = 0; i < RAIN_DROP_COUNT; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 60;
      positions[i * 3 + 1] = Math.random() * 30;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 60;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));

    const mat = new THREE.PointsMaterial({
      color: 0xcbd5e1,
      size: 0.18,
      transparent: true,
      opacity: 0.68,
    });

    this.rainPoints = new THREE.Points(geo, mat);
    this.rainPoints.name = 'Calella_Rain_Particles';
    this.rainPoints.visible = false;
    this.engine.scene.add(this.rainPoints);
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
      const crest = new THREE.Mesh(new THREE.BoxGeometry(1800, 0.4, 3.2), foamMat);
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
    const coneMesh = new THREE.Mesh(coneGeo, coneMat);
    pivot.add(coneMesh);

    pivot.visible = false;
    this.engine.scene.add(pivot);
    this.lighthouseBeamPivot = pivot;
    this.lighthouseSpot = spot;
  }

  private buildR1Train(): void {
    const passeigPos = this.loader.latLonToLocal(41.61319, 2.66256, 1.4);
    this.r1StartPos.set(passeigPos.x - 900, passeigPos.y, passeigPos.z - 22);
    this.r1EndPos.set(passeigPos.x + 900, passeigPos.y, passeigPos.z - 22);

    const trainGroup = new THREE.Group();
    trainGroup.name = 'Rodalies_R1_Train';

    const bodyMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.4 });
    const stripeMat = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.5 });

    for (let i = 0; i < 4; i++) {
      const car = new THREE.Mesh(new THREE.BoxGeometry(22, 3.6, 2.9), bodyMat);
      car.position.set(i * 23.5, 1.8, 0);
      car.castShadow = true;
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(22.1, 0.65, 2.96), stripeMat);
      stripe.position.set(i * 23.5, 1.5, 0);
      trainGroup.add(car, stripe);
    }

    trainGroup.visible = false;
    this.engine.scene.add(trainGroup);
    this.r1TrainGroup = trainGroup;
  }

  private updateR1Train(deltaSec: number): void {
    if (!this.r1TrainGroup) return;

    this.trainTimerSec = (this.trainTimerSec + deltaSec) % TRAIN_CYCLE_PERIOD_SEC;
    const active = this.trainTimerSec <= TRAIN_VISIBLE_WINDOW_SEC;
    this.isTrainPassing = active;
    this.r1TrainGroup.visible = active;

    if (active) {
      const t = this.trainTimerSec / TRAIN_VISIBLE_WINDOW_SEC;
      this.r1TrainGroup.position.lerpVectors(this.r1StartPos, this.r1EndPos, t);
    }
  }

  private emitState(): void {
    this.onChange?.(this.getState());
  }
}
