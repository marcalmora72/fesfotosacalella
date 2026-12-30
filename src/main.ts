import { StreetLamps } from './world/StreetLamps';
import { PasseigGarden } from './world/PasseigGarden';
import { SardanaMonument } from './world/SardanaMonument';
import { PasseigRailings } from './world/PasseigRailings';
import { TrainStation } from './world/TrainStation';
import { StreetProps } from './world/StreetProps';
import { NatureSystem } from './nature/NatureSystem';
import { NatureAlbum } from './nature/NatureAlbum';
import { getSpecies, isBird } from './nature/species';
import { mainNatureSubject, sightingName } from './nature/NatureLogic';
import { WorldCorrections } from './world/WorldCorrections';
import { CompanysViewpoint } from './world/CompanysViewpoint';
import { SchoolStairs } from './world/SchoolStairs';
import { MunicipalPool } from './world/MunicipalPool';
import { RieraCanal } from './world/RieraCanal';
import { Torrents } from './world/Torrents';
import { Roundabouts } from './world/Roundabouts';
import { MemorySites } from './world/MemorySites';
import { MarketCarPark } from './world/MarketCarPark';
import { MarketMural } from './world/MarketMural';
import { clearMarketCarPark } from './world/MarketCarParkPlan';
import { ParkWall } from './world/ParkWall';
import { Underpasses } from './world/Underpasses';
import { ParkedCars } from './world/ParkedCars';
import { calendarMonth, MONTH_NAMES, SEASON_MONTHS, type Month } from './world/SeasonCalendar';
import { SeasonalTrees } from './world/SeasonalTrees';
import { WorldColorProgress } from './world/WorldColorProgress';
import { loadCityColor, saveCityColor, type CityColor } from './world/CityColorChoice';
import { registerCityMaterials } from './style/LowPolyStyle';
import type { LowPolyWorld } from './style/LowPolyWorld';
import { LandmarkTitle } from './ui/hud/LandmarkTitle';
import { Lazy, prefetchWhenIdle } from './ui/LazyModule';
import * as THREE from 'three';
import { introStory, replayStory } from './story/IntroStory';
import { LITE_URL } from './story/LiteOffer';
import { hideSafeCover, showSafeCover } from './story/SafeCover';
import { prefersReducedMotion } from './perf/motion';
import { Engine } from './Engine';
import { CalellaLoader } from './CalellaLoader';
import { StreetNamesLayer } from './world/StreetNamesLayer';
import { PlayerController } from './PlayerController';
import { CAMERA_CAPS, CameraSystem, lensAvailability } from './CameraSystem';
import { CameraHud, LENSES, formatFocus } from './ui/hud/CameraHud';
import { SELFIE_POSES } from './selfie/SelfieMode';
import { EnvironmentController } from './EnvironmentController';
import { LivingWorldEvents } from './LivingWorldEvents';
import { MultiplayerBotsSystem } from './MultiplayerBotsSystem';
import { CARRILET_STOP_RADIUS_M, CarriletSystem } from './CarriletSystem';
import { DEFAULT_LAB_SETTINGS } from './PhotoLabSettings';
import { MissionController } from './missions/MissionController';
import { MissionCard, type MissionCardDetail, type MissionCardView } from './missions/MissionCard';
import { zoneOf, type ZoneId } from './data/zones';
import { PHOTOGRAPHER_RANKS, progressText } from './progression/ProgressionLogic';
import { medalTitle } from './progression/Medal';
import { BIKE_RACES, RACE_TUNING, RaceRun, formatTime, medalFor, raceCardText } from './progression/BikeRace';
import { RaceStore } from './progression/RaceStore';
import { EncounterDirector } from './encounters/EncounterDirector';
import { EncounterStore } from './encounters/EncounterStore';
import type { Encounter } from './encounters/Encounters';
import { GREETING_TUNING, PEOPLE_EVENT_M, POPULARITY_LEVELS, PORTRAIT_MEDAL_PHOTOS, greetingText, isPhotoOfPeople, popularityLevel } from './progression/Popularity';
import { SpeechBubble } from './ui/hud/SpeechBubble';
import { ProgressionStore } from './progression/ProgressionStore';
import { badgeInfo } from './progression/Badges';
import { countMedals, medalsHtml, missionMedalWhy } from './progression/MedalsPage';
import { PlayLog } from './stats/PlayLog';
import { statsHtml } from './stats/StatsPage';
import { progressionHtml } from './progression/ProgressionUi';
import { missionStep, toPlace } from './missions/MissionGuide';
import { MissionViewfinderPanel, bindDarkroom, darkroomHtml, bindMissionFolds, missionListHtml, splitMissions } from './missions/MissionUi';
import { CAMERA_STORAGE, DELIVERY_LIMIT, deliveryText, storageFullText } from './missions/CameraStorage';
import { type Mission, type PhotoFacts } from './missions/MissionLogic';
import { PLACE_NOTICE_COOLDOWN_MS, placeNotice } from './missions/PlaceNotice';
import { GoalPin, type PinTarget } from './ui/hud/GoalPin';
import { CourseController } from './course/CourseController';
import { courseCardHtml, courseStepsHtml } from './course/CourseUi';
import { PhotographerEye } from './skills/PhotographerEye';
import { FilterPreview } from './skills/FilterPreview';
import { SteadyHand, hasSway } from './skills/SteadyHand';
import { ARCHIVIST_BONUS, EYE_RANGE_M, skillLevel, upgradeSkill } from './skills/SkillLogic';
import { skillShopHtml } from './skills/SkillUi';
import { ArchiveHistory } from './ArchiveHistory';
import { PhotoEvaluator, type EvaluationResult } from './PhotoEvaluator';
import { NpcCrowdSystem } from './NpcCrowdSystem';
import { ExhibitionsManager } from './ExhibitionsManager';
import {
  COMPETITIONS,
  COURSE_EXERCISES,
  FotofilmHQ,
  SHOP_CATALOG,
  SOCIAL_LEAGUE_THEMES,
} from './FotofilmHQ';
import { FotofilmOffice, OFFICE_INTERACTION_RADIUS_M } from './FotofilmOffice';
import { hasLineOfSight, isWithinArrival } from './world/ArrivalZones';
import { CommunityGallery, type CommunityPhotoEntry } from './CommunityGallery';
import { GameHud, type HudObjective } from './ui/hud/GameHud';
import { Viewfinder } from './ui/hud/Viewfinder';
import { WheelStepper } from './ui/hud/WheelStepper';
import { MapData, type MapPoi } from './ui/hud/MapData';
import { shortName } from './ui/hud/MapRenderer';
import { AlbumView } from './AlbumView';
import { PhotoGallery } from './gallery/PhotoGallery';
import { PhotoMapPage } from './gallery/PhotoMapPage';
import { PhotoThumbs, retouchedThumb } from './gallery/PhotoThumbs';
import { RetouchStore } from './gallery/RetouchStore';
import { ScreenFade } from './ui/ScreenFade';
import { ScreenManager } from './ui/ScreenManager';
import { ExitScreen } from './ui/ExitScreen';
import { ShopController } from './shop/ShopController';
import { loadPhotoList, savePhotoList } from './PhotoStore';
import { TouchControls, isTouchDevice } from './TouchControls';
import { ProfileStore } from './ProfileStore';
import type { SheetTab } from './ui/CharacterSheet';
import { MobilityPicker } from './mobility/MobilityPicker';
import { MOBILITY_MODES, formatKm } from './mobility/MobilityModes';
import { DEFAULT_VEHICLES } from './mobility/VehicleCatalog';
import { CARRILET_PACKS, CARRILET_WELCOME_TRIPS, tripsLeftText, tripsText } from './mobility/CarriletTickets';
import { getAutoEquip } from './rewards/AutoEquip';
import { GearReveal, newPiece } from './rewards/GearReveal';
import { PointsCounter } from './rewards/PointsCounter';
import { MobilityHud } from './mobility/MobilityHud';
import { MovementSounds } from './audio/MovementSounds';
import { SurfaceProbe } from './world/SurfaceProbe';
import { AudioSettingsStore } from './audio/AudioSettings';
import { GAME_EDITION_TEXT } from './gameVersion';
import { CitySoundscape } from './audio/CitySoundscape';
import { SoundPanel } from './audio/SoundPanel';
import { TutorialStage } from './world/TutorialStage';
import { TutorialController } from './tutorial/TutorialController';
import type { TutorialPlace } from './tutorial/TutorialSteps';
import { StartScreen, bindChapterList, chapterListHtml } from './ui/StartScreen';
import {
  CustomizationManager,
  DEFAULT_CHARACTER_CUSTOMIZATION,
  DEFAULT_GEAR_CUSTOMIZATION,
} from './CustomizationManager';
import type {
  SkillId,
  CompetitionType,
  LensId,
  LivingSubjectType,
  PhotoMetadata,
  PlayerProfile,
  SeasonType,
  TimeOfDay,
  WeatherType,
} from './types';

/** Perfil inicial d'un jugador nou (també serveix de base per completar desats antics). */
const DEFAULT_PLAYER_PROFILE: PlayerProfile = {
  isMember: false,
  tickets: 40,
  deliveredPhotosCount: 0,
  unlockedCameras: ['mobil_basic'],
  unlockedLenses: ['24mm', '50mm'],
  unlockedGuides: ['none', 'thirds'],
  unlockedCosmetics: [],
  badges: [],
  completedCourseExercises: [],
  skills: { ull_fotograf: 0, pols_ferm: 0, hora_daurada: 0, arxiver: 0, ciclista: 0 },
  godModeUnlocked: false,
  photographerRank: 0,
  character: { ...DEFAULT_CHARACTER_CUSTOMIZATION },
  gear: { ...DEFAULT_GEAR_CUSTOMIZATION },
  vehicles: structuredClone(DEFAULT_VEHICLES),
  carriletTrips: CARRILET_WELCOME_TRIPS,
};

/** Perfil persistent: es carrega del navegador i es desa sol (vegeu ProfileStore.ts). */
const profileStore = ProfileStore.load(DEFAULT_PLAYER_PROFILE);
const playerProfile: PlayerProfile = profileStore.profile;

/** Cada quant es pot repetir l'avís de la vora del tutorial, i quan es reintenta una baixada (ms). */
const EDGE_NOTICE_MS = 9000;
/** Segons a la zona de l'Associació, sense visor ni menús, abans de lliurar les fotos soles. */
const AUTO_DELIVERY_DELAY_SEC = 1.2;
/** Cada quant es miren i es desen els desafiaments (s). */
const PROGRESSION_CHECK_SEC = 2;
/** Un cop s'ha arribat a un lloc de missió, cal allunyar-se'n aquest factor del radi per tornar a «Ves a…». */
const ARRIVAL_LEAVE_FACTOR = 1.35;
/** Cada quant es refresquen la targeta de l'objectiu i la llista del visor (s). */
const GUIDE_REFRESH_SEC = 0.2;
/** Durada del recordatori de l'objectiu (tecla R o tocar la targeta). */
const REMINDER_MS = 3000;
/** El text de l'encàrrec que surt amb R s'ha de poder llegir amb calma. */
const REMINDER_TEXT_MS = 9000;
const CITY_RETRY_MS = 15000;

const SEASON_LABELS: Record<SeasonType, string> = {
  primavera: '🌸 Primavera',
  estiu: '☀️ Estiu',
  tardor: '🍂 Tardor',
  hivern: '❄️ Hivern',
};

const monthLabel = (m: Month): string => MONTH_NAMES[m][0].toUpperCase() + MONTH_NAMES[m].slice(1);

const TIME_LABELS: Record<TimeOfDay, string> = { dia: '☀️ Dia', capvespre: '🌅 Capvespre', nit: '🌙 Nit' };

const WEATHER_LABELS: Record<WeatherType, string> = {
  assolellat: 'Assolellat',
  nuvol: 'Núvol',
  plujos: 'Plujós',
  temporal_llevant: 'Temporal de Llevant',
  boira_matinal: 'Boira Matinal',
};

const LIVING_LABELS: Record<LivingSubjectType, string> = {
  aus: '🕊️ Aus',
  animals_marins: '🐬 Animals Marins',
  cursa_ciclista: '🚴 Cursa Ciclista',
  triatlo: '🏊 Triatló',
  esports_platja: '🏐 Esports de Platja',
  sardanes: '🎶 Sardanes',
  geganters: '🗿 Geganters',
  rua_carnaval: '🎭 Rua de Carnaval',
  focs_artificials: '🎆 Focs Artificials',
  tirada_xarxa: '🎣 Tirada de Xarxa',
};

// Fase 8: la versió visible es llegeix de src/gameVersion.ts.
function setPreloadProgress(progress: number, label: string): void {
  const text = document.getElementById('ffc-preload-label');
  const percent = document.getElementById('ffc-preload-percent');
  const version = document.getElementById('ffc-preload-version');
  const value = Math.max(0, Math.min(100, Math.round(progress)));
  if (version) version.textContent = GAME_EDITION_TEXT;
  introStory.setProgress(value);
  if (text) text.textContent = label;
  if (percent) percent.textContent = String(value) + '%';
}
/** Es resol quan la pantalla de càrrega ha marxat: si s'està llegint la història, espera que s'acabi. */
function finishPreload(): Promise<void> {
  setPreloadProgress(100, 'Calella ja és a punt.');
  return introStory.finish();
}

async function bootstrap(): Promise<void> {
  introStory.begin();
  setPreloadProgress(5, 'Preparant la càmera i el perfil…');
  const appContainer = document.getElementById('app');
  if (!appContainer) {
    throw new Error("No s'ha trobat el contenidor #app");
  }

  const customizationManager = new CustomizationManager();
  customizationManager.loadSaved(playerProfile);

  const engine = new Engine(appContainer, 'normal');
  setPreloadProgress(15, 'Inicialitzant el món 3D…');
  const loader = new CalellaLoader(engine.scene);
  const catalog = await loader.loadLocations(import.meta.env.BASE_URL + 'data/locations.json');
  setPreloadProgress(24, 'Carregant els llocs fotogràfics…');
  const colorProgress = new WorldColorProgress(loader.getPlayableBounds());
  let cityColor = loadCityColor();
  colorProgress.setWholeCity(cityColor === 'whole', false);

  let lowPolyWorld: LowPolyWorld | null = null;
  let cityLampSources: THREE.Vector3[] = [];
  // S'arrenca només amb l'espai del tutorial; la ciutat sencera es demana en acabar-lo o amb «Jugar»
  let sectorInfo = await TutorialStage.fetchInfo(import.meta.env.BASE_URL + 'models/tutorial/');
  const parkedCars = new ParkedCars((group) => colorProgress.registerRoot(group));
  // Arbres podats, florits o amb fulla segons el mes
  const seasonalTrees = new SeasonalTrees(
    calendarMonth(),
    (mesh) => colorProgress.registerRoot(mesh),
    (mesh) => colorProgress.unregisterRoot(mesh)
  );
  const onCityPart = (part: THREE.Object3D): void => {
    // El generador hi posa places i murets per norma: src/world/MarketCarPark.ts hi fa els reals
    clearMarketCarPark(part);
    // Abans que res: canvia les caixes dels cotxes aparcats pels models
    parkedCars.absorb(part);
    seasonalTrees.addPart(part);
    cityLampSources.push(...registerCityMaterials(part));
    colorProgress.registerRoot(part);
  };
  try {
    const spawnGuess = loader.getSpawnPosition();
    setPreloadProgress(34, 'Carregant els carrers de Calella…');
    const zones = await loader.loadCityZones(spawnGuess, onCityPart, sectorInfo?.sector).catch((err) => {
      if (!sectorInfo) throw err;
      console.warn("No s'ha pogut carregar l'espai del tutorial; s'arrenca amb la ciutat de sempre.", err);
      sectorInfo = null;
      return loader.loadCityZones(spawnGuess, onCityPart);
    });
    if (!zones) sectorInfo = null;
    if (!zones) {
      // Nivell antic d'un sol fitxer
      const city = await loader.loadCityMesh(import.meta.env.BASE_URL + 'models/calella_base.glb');
      colorProgress.registerRoot(city);
      cityLampSources = registerCityMaterials(city);
    }
  } catch (err) {
    console.warn('calella_base.glb no trobat; carregant entorn provisional low-poly.', err);
    const { LowPolyWorld } = await import('./style/LowPolyWorld');
    lowPolyWorld = new LowPolyWorld(engine.scene, loader);
    colorProgress.registerRoot(lowPolyWorld.group);
  }
  if (loader.hasCityMesh()) {
    setPreloadProgress(56, 'Preparant el terreny i les col·lisions…');
    try {
      await loader.loadLevelData(import.meta.env.BASE_URL + 'models/');
    } catch (err) {
      console.warn('calella_level.json no trobat; el terreny es tractarà com a pla.', err);
    }
  }
  if (loader.hasCityMesh()) {
    setPreloadProgress(67, 'Carregant els edificis singulars…');
    // Edificis singulars detallats (opcional): es carreguen per sobre de la malla base
    const heroesUrl = import.meta.env.BASE_URL + 'models/calella_heroes';
    const heroAssets = await loader.loadHeroAssets(sectorInfo?.heroes.first.url ?? `${heroesUrl}.glb`, `${heroesUrl}.json`);
    if (heroAssets) colorProgress.registerRoot(heroAssets);
  }

  setPreloadProgress(78, 'Afegint carrers, piscina i mobiliari urbà…');
  // Correccions urbanes modulars: bungalous, benzineres, carrers i arbrat.
  const worldCorrections = new WorldCorrections(engine.scene, loader);
  colorProgress.registerRoot(worldCorrections.group);
  if (loader.getLevelData()) colorProgress.registerRoot(new MunicipalPool(engine.scene, loader).group);
  // Mirador Lluís Companys, amb les escales que hi pugen des de la piscina i la N-II
  if (loader.getLevelData()) colorProgress.registerRoot(new CompanysViewpoint(engine.scene, loader).group);
  // Escales del lateral de La Minerva cap al Parc Dalmau
  if (loader.getLevelData()) colorProgress.registerRoot(new SchoolStairs(engine.scene, loader).group);
  // Rotondes de la N-II al carrer de Sant Jaume i el tram de carretera que les uneix
  if (loader.getLevelData()) {
    const roundabouts = new Roundabouts(engine.scene, loader);
    void roundabouts.load().then(() => colorProgress.registerRoot(roundabouts.group));
    // Avinguda de la Riera de Capaspre: calçades (mateix format que les rotondes) i canal obert
    const avenue = new Roundabouts(engine.scene, loader);
    void avenue.load(import.meta.env.BASE_URL + 'data/riera_capaspre.json').then(() => colorProgress.registerRoot(avenue.group));
    colorProgress.registerRoot(new RieraCanal(engine.scene, loader).group);
    colorProgress.registerRoot(new Torrents(engine.scene, loader).group);
  }
  // Accés al refugi del Parc Dalmau i làpida del Pati de l'Ós
  if (loader.getLevelData()) colorProgress.registerRoot(new MemorySites(engine.scene, loader).group);
  if (loader.getLevelData()) {
    const sardana = new SardanaMonument(loader);
    engine.scene.add(sardana.group);
    colorProgress.registerRoot(sardana.group);
  }
  // Mur del Parc Dalmau al carrer de Sant Jaume
  if (loader.getLevelData()) colorProgress.registerRoot(new ParkWall(engine.scene, loader).group);
  // Aparcament del costat del mercat: files, jardinera, murs, motos i fanals
  const marketCarPark = loader.getLevelData() ? new MarketCarPark(engine.scene, loader) : null;
  if (marketCarPark) {
    // Bloc de darrere, amb la façana pintada
    colorProgress.registerRoot(new MarketMural(engine.scene, loader).group);
    colorProgress.registerRoot(marketCarPark.group);
    parkedCars.addFixed(marketCarPark.cars, (x, z) => loader.getGroundHeight(x, z));
  }
  // Passos soterrats de la via: el jugador es mou pel seu món de dos nivells
  const underpasses = loader.getLevelData() ? new Underpasses(engine.scene, loader) : null;
  if (underpasses) colorProgress.registerRoot(underpasses.group);

  setPreloadProgress(84, 'Col·locant el fotògraf i la càmera…');
  const spawnPos = loader.getSpawnPosition();
  // Aparició a la plaça de davant la Policia Local i l'entrada de la seu, mai dins o sota un edifici
  loader.placeSpawn(spawnPos);
  const player = new PlayerController(
    engine.scene,
    engine.camera,
    spawnPos,
    loader.getPlayableBounds(),
    'third_person',
    playerProfile.character,
    playerProfile.gear
  );

  // Noms reals dels carrers (OSM) pintats al terra; es mostren/amaguen amb la tecla N
  const streetNames = new StreetNamesLayer(engine.scene, loader);
  streetNames.load().catch((err) => console.warn('street_names.json no disponible:', err));

  let tutorialStage =
    sectorInfo && loader.getLevelData()
      ? new TutorialStage(sectorInfo, engine.scene, engine.renderer, (x, z) => loader.getGroundHeight(x, z))
      : null;

  if (loader.getLevelData()) {
    player.setWorldQuery(underpasses?.world ?? loader);
    player.teleportTo(spawnPos, loader.getSpawnFacing(spawnPos) ?? loader.getOpenHeading(spawnPos.x, spawnPos.z));
  }

  const environment = new EnvironmentController(engine, loader);
  environment.setLampSources(cityLampSources);

  // Fanals al llarg dels carrers reals (OSM); s'encenen amb la transició cap a la nit
  const streetLamps = new StreetLamps(loader);
  engine.scene.add(streetLamps.group);
  // Balustrada antiga del Passeig i tanques de la via; els fanals de la balustrada també fan llum
  const railings = new PasseigRailings(loader);
  engine.scene.add(railings.group);
  const railingsReady = loader.getLevelData()
    ? railings
        .load()
        .then(() => colorProgress.registerRoot(railings.group))
        .catch((err) => console.warn('No s\'ha pogut crear la balustrada del Passeig:', err))
    : Promise.resolve();
  // Estació de l'R1: andanes, marquesines i edifici
  const station = new TrainStation(loader);
  engine.scene.add(station.group);
  if (loader.getLevelData()) {
    station
      .load()
      .then(() => colorProgress.registerRoot(station.group))
      .catch((err) => console.warn("No s'ha pogut crear l'estació:", err));
  }
  railingsReady
    .then(() => streetLamps.load(cityLampSources, [...railings.bulbs, ...(marketCarPark?.bulbs ?? [])]))
    .then(() => environment.attachStreetLamps(streetLamps))
    .catch((err) => console.warn('No s\'han pogut crear els fanals dels carrers:', err));
  // Escocells, gelosies, bancs i parterre del Passeig (el sauló i els arbres són al nivell)
  const passeigGarden = new PasseigGarden(loader);
  engine.scene.add(passeigGarden.group);
  if (loader.getLevelData()) {
    passeigGarden
      .load()
      .then(() => colorProgress.registerRoot(passeigGarden.group))
      .catch((err) => console.warn('No s\'ha pogut crear el jardí del Passeig:', err));
  }
  // Bancs, papereres, jardineres, bicis aparcades i pilones (OSM, fase 3)
  const streetProps = new StreetProps(loader);
  engine.scene.add(streetProps.group);
  streetProps.load().catch((err) => console.warn('No s\'ha pogut crear el mobiliari urbà:', err));
  // Onatge sobre la línia de costa real del nivell (si n'hi ha); si no, l'entorn provisional
  const levelCoast = loader.getLevelData()?.coastline;
  if (levelCoast && levelCoast.length >= 2) environment.followCoastline(levelCoast, loader.getLevelData()?.seaLevel ?? 0);
  if (lowPolyWorld) {
    const world = lowPolyWorld;
    player.setGroundSampler((x, z) => world.heightAt(x, z));
    if (!levelCoast?.length) environment.alignSeaToCoast(world.coast);
    const far = loader.latLonToLocal(41.60807, 2.64642, 0);
    environment.setLighthouseHeight(world.heightAt(far.x, far.z) + 13.3);
  }
  const livingEvents = new LivingWorldEvents(engine.scene, loader);
  const multiplayerBots = new MultiplayerBotsSystem(engine.scene, loader);
  const carrilet = new CarriletSystem(engine.scene, loader);
  if (lowPolyWorld) {
    const world = lowPolyWorld;
    carrilet.setGroundSampler((x, z) => world.heightAt(x, z));
  }
  const screenFade = new ScreenFade();
  carrilet.setTransition(screenFade);
  const cameraSystem = new CameraSystem(engine, player, playerProfile.gear, loader);
  const nature = new NatureSystem(engine.scene, loader, cameraSystem);
  nature.load().catch((err) => console.warn('No s\'han pogut carregar els arbres i els ocells:', err));
  nature.onScared = () => hud.toast('Els ocells s’han espantat. Espera’t una mica i acosta-t’hi a poc a poc o ajup-te.', { kind: 'hint' });
  cameraSystem.setFocusProbe(() => nature.focusDistance());
  const natureAlbum = new NatureAlbum();
  cameraSystem.setLocations(
    catalog.locations.filter((l) => {
      const at = loader.latLonToLocal(l.lat, l.lon);
      return !tutorialStage || tutorialStage.contains(at.x, at.z);
    })
  );

  // Torna a muntar la càmera i l'objectiu que portava el jugador en l'última partida.
  const savedGear = profileStore.getEquipped();
  if (savedGear) {
    cameraSystem.selectCameraTier(savedGear.camera, playerProfile);
    cameraSystem.selectLens(savedGear.lens, playerProfile);
  }

  /**
   * Crida-la després de qualsevol acció que canviï el perfil (compres, entregues, curs…):
   * el desa a l'instant i avisa els oients (`profileStore.onChange` / `onTicketsChange`).
   * Encara que no es cridi, ProfileStore el desa sol cada 1,5 s i en tancar la pestanya.
   */
  const onProfileChanged = (): void => {
    profileStore.commit();
  };

  const npcCrowd = new NpcCrowdSystem(engine.scene, loader);
  const exhibitions = new ExhibitionsManager(engine.scene, loader);
  // Laboratori de revelat: només es baixa quan cal processar la primera foto
  const photoLab = new Lazy(async () => new (await import('./PhotoLab')).PhotoLab(), 'el laboratori');
  const photoEvaluator = new PhotoEvaluator();
  const hq = new FotofilmHQ();
  const office = new FotofilmOffice(loader);
  const communityGallery = new CommunityGallery();
  const album = new AlbumView();
  const retouches = new RetouchStore();
  const archive = new ArchiveHistory();
  const missions = new MissionController(
    () => office.getPendingPhotos(),
    () => playerProfile.photographerRank
  );
  const course = new CourseController(playerProfile, () => [...office.getPendingPhotos(), ...album.getPhotos()]);
  const missionPanel = new MissionViewfinderPanel(missions, () => {
    const view = course.getCurrent();
    return view ? { title: `Curs · ${view.exercise.title}`, stepsHtml: courseStepsHtml(view) } : null;
  });

  // Fotos pròpies persistents: les pendents d'entregar i les ja entregades (àlbum).
  const PENDING_STORAGE_KEY = 'fotofilm_calella_pending_v1';
  const savePendingPhotos = (): Promise<boolean> => savePhotoList(PENDING_STORAGE_KEY, [...office.getPendingPhotos()]);
  const ownPhotosReady = Promise.all([album.ready, loadPhotoList(PENDING_STORAGE_KEY), retouches.ready]).then(
    ([, storedPending]) => {
      // Les llistes es desen de la més nova a la més antiga i les dues fan unshift.
      const delivered = [...album.getPhotos()].reverse();
      for (const p of delivered) communityGallery.publishOwnPhoto(p);
      // Partides d'abans de la memòria de l'Arxiu: es reconstrueix amb les fotos de l'àlbum.
      archive.add(delivered);
      const known = new Set(office.getPendingPhotos().map((p) => p.id));
      for (const p of [...storedPending].reverse()) {
        if (!known.has(p.id)) office.addPendingPhoto(p);
      }
      missions.store.reconcile(new Set(storedPending.map((p) => p.id)));
    }
  );

  /** Totes les fotos del jugador, pendents i entregades, de la més nova a la més antiga. */
  const getOwnEntries = (): CommunityPhotoEntry[] =>
    [
      ...office.getPendingPhotos().map((p) => communityGallery.ownEntryFromPhoto(p, 'pendent')),
      ...communityGallery.getAllEntries().filter((e) => e.isOwnPhoto),
    ]
      .map((e) => ({ ...e, retouchUrl: retouches.get(e.id)?.dataUrl }))
      .sort((a, b) => (b.timestamp ?? 0) - (a.timestamp ?? 0));

  let activeCompetition: CompetitionType = 'arxiu_general';
  let lastOfficeNotice = '';
  /** Desglossament de l'última entrega (HTML ja escapat), sota l'avís de l'Associació FFC. */
  let lastDeliveryDetail = '';
  let lastCommunityNotice = '';
  /** Vistes que comparteixen panell: cada una és una pàgina del menú (menuTree.ts). */
  let activeHqTab: 'office' | 'community' = 'office';
  let activeMobileTab: 'map' | 'messages' | 'mine' | 'music' = 'map';
  /** El jugador ha demanat tornar a baixar l'app de música després d'un error. */
  let musicRetrying = false;
  let lastCarriletNotice = '';
  let lastGroupNotice = '';

  const syncWorldWithEnv = () => {
    const env = environment.getState();
    cameraSystem.setEnvironmentState(env.timeOfDay, env.weather, env.season);
    if (seasonalTrees.setMonth(env.month)) engine.renderer.shadowMap.needsUpdate = true;
    livingEvents.syncWithEnvironment(env.month, env.season, env.timeOfDay, env.weather);
  };
  syncWorldWithEnv();

  carrilet.setOnArrival((_destStop, dropPos, yaw) => {
    player.teleportTo(dropPos, yaw);
    multiplayerBots.repositionGroupWithPlayer(dropPos);
  });
  carrilet.setOnStopActivated((stop) => {
    lastCarriletNotice = `✨ Parada activada: ${stop.name}. Ja hi pots tornar amb el Carrilet des de qualsevol parada.`;
    hud.toast(`🚌 Parada del Carrilet activada: ${shortName(stop.name)}`);
  });
  carrilet.onChange(() => {
    if (carriletPanel.style.display === 'block') renderCarriletPanel();
    syncUi();
  });

  const STAGE_EDGE_NOTICE = 'La resta de Calella encara no hi és: s’obre en acabar el tutorial.';
  /** Durant el tutorial només hi ha les parades de dins del seu espai. */
  const isStopOpen = (stopId: string): boolean => {
    const at = carrilet.getStopWorldPosition(stopId);
    return !tutorialStage || (!!at && tutorialStage.contains(at.x, at.z));
  };

  /** Durant el tutorial el Carrilet no gasta bitllet: no s'hi pot quedar ningú encallat. */
  const isCarriletFree = (): boolean => tutorial.isActive();
  /** Es pot agafar el Carrilet ara? Ha de ser en una parada i amb algun viatge al bitllet. */
  const checkCarriletTrip = (stopId: string): { ok: boolean; message: string } => {
    const check = carrilet.canTravel(player.position, stopId);
    if (!check.ok) return check;
    if (isCarriletFree()) return { ok: true, message: 'Hi pots anar a l’instant. Durant el tutorial no gastes bitllet.' };
    const left = playerProfile.carriletTrips;
    if (left < 1) return { ok: false, message: 'No et queden viatges. Compra un bitllet a la pantalla del Carrilet.' };
    return { ok: true, message: `Hi pots anar a l’instant. ${tripsLeftText(left)}.` };
  };
  const buyCarriletPack = (trips: number): void => {
    const pack = CARRILET_PACKS.find((p) => p.trips === trips);
    if (!pack || playerProfile.tickets < pack.cost) return;
    playerProfile.tickets -= pack.cost;
    playerProfile.carriletTrips += pack.trips;
    profileStore.commit();
    lastCarriletNotice = `Bitllet de ${tripsText(pack.trips)} comprat (-${pack.cost} punts).`;
    renderCarriletPanel();
    syncUi();
  };

  /** Viatge ràpid en Carrilet (el fa servir el panell i el pot fer servir el mapa gran del HUD). */
  const travelWithCarrilet = async (destStopId: string): Promise<void> => {
    if (!tutorial.allows('travel')) return;
    const dest = carrilet.getStops().find((s) => s.id === destStopId);
    if (!isStopOpen(destStopId)) return hud.toast(STAGE_EDGE_NOTICE);
    const check = checkCarriletTrip(destStopId);
    if (!check.ok) return hud.toast(check.message);
    const isFree = isCarriletFree();
    if (cameraSystem.getState().isMounted) cameraSystem.toggleCamera();
    screenFade.setLabel(dest ? `🚌 Carrilet cap a ${dest.name}…` : '');
    const from = player.position.clone();
    const res = await carrilet.travelTo(player.position, destStopId);
    const to = carrilet.getStopWorldPosition(destStopId);
    if (res.ok && to) playLog.addCarriletTrip(Math.hypot(to.x - from.x, to.z - from.z));
    if (res.ok && !isFree) {
      playerProfile.carriletTrips--;
      profileStore.commit();
      res.message += ` ${tripsLeftText(playerProfile.carriletTrips)}.`;
    }
    lastCarriletNotice = res.message;
    hud.toast(res.message);
    if (res.ok) {
      tutorial.notify('travel');
      screens.closeAll();
    }
    if (carriletPanel.style.display === 'block') renderCarriletPanel();
    syncUi();
  };

  // La botiga s'hi connecta més avall (finestrals segons l'hora del dia)
  let syncShopWithEnv = (): void => undefined;
  environment.setOnChange(() => {
    syncWorldWithEnv();
    syncShopWithEnv();
    if (eventsPanel.style.display === 'block') renderEventsPanel();
  });

  // Elements UI del HUD base d'exploració
  const contactStrip = document.getElementById('contact-strip');

  // Elements exclusius del Punt de Vista de la Càmera i Dials (només Modo Foto)
  // Visor fotogràfic emmascarat (quadre, guies, dades i llegenda). Només amb la càmera muntada.
  const viewfinder = new Viewfinder(
    {
      onRectChange: (rect) => cameraSystem.setViewfinderRect(rect),
      getUnlockedGuides: () => playerProfile.unlockedGuides,
      onSelectGuide: (guide) => {
        if (cameraSystem.selectGuide(guide, playerProfile)) {
          hud.toast(`Guia: ${viewfinder.guideLabel(guide)}`);
        }
      },
      releasePointer: () => screens.releasePointer(),
      onSettingsToggle: () => syncUi(),
    },
    isTouchDevice()
  );
  // HUD propi de cada càmera, a sobre i a sota del quadre (mai a dins).
  const cameraHud = new CameraHud(
    {
      getLensAvailability: (lens) => cameraSystem.lensAvailability(lens, playerProfile),
      getPendingPhotos: () => office.getStatus(player.position, playerProfile).pendingCount,
      getSceneTags: () => {
        const tags = livingEvents.detectVisibleSubjects(engine.camera).map((sub) => LIVING_LABELS[sub]);
        for (const s of nature.scan().sightings) if (isBird(s.species)) tags.push(`🐦 ${getSpecies(s.species).name}`);
        const group = multiplayerBots.detectGroupPhotoContext(engine.camera);
        if (group.isGroupPhoto) tags.push('👥 Foto de grup!');
        else if (group.groupMemberCount > 0) tags.push(`👥 En grup (${group.groupMemberCount})`);
        return tags;
      },
      onSelectLens: (lens) => selectLensFromViewfinder(lens),
      onExposure: (partial) => cameraSystem.updateExposure(partial),
      onGolden: (setting) => cameraSystem.setGolden(setting),
      onToggleFocusMode: () => toggleFocusMode(),
      onShutter: () => triggerCapture(),
      onOpenOptions: () => viewfinder.toggleSettings(),
      onDeliver: () => deliverPhotos(),
      onExit: () => cameraSystem.unmountCamera(),
      onToggleSelfie: () => toggleSelfie(),
      onSelfiePose: (pose) => cameraSystem.setSelfiePose(pose),
      onSelfieSide: () => cameraSystem.cycleSelfieSide(),
    },
    viewfinder,
    isTouchDevice()
  );

  // Pantalla d'inici: abans que cap altra, perquè mentre és oberta el joc no rebi cap tecla.
  const startScreen = new StartScreen();

  // Gestor de pantalles (barra comuna i Esc). Es crea abans que cap altra pantalla perquè la
  // seva captura de la tecla Esc sigui la primera; les pantalles s'hi registren més avall.
  const screens = new ScreenManager(() => {
    if (exitScreen.isOpen()) exitScreen.close();
    else if (viewfinder.isSettingsOpen()) viewfinder.toggleSettings(false);
    else if (cameraSystem.isViewfinderActive()) cameraSystem.unmountCamera();
    else if (!screenFade.isActive()) screens.open('menu'); // porta «Desar o sortir» i «Continuar»
  }, () => missions.getCounterText(cameraSystem.getState().activeCamera));
  const exitScreen = new ExitScreen({
    save: async () => {
      const profileSaved = profileStore.saveNow();
      await ownPhotosReady;
      return (await savePendingPhotos()) && profileSaved;
    },
    onOpenMenu: () => screens.open('menu'),
  });

  // Accions del joc. La barra de botons antiga ja no es mostra: ara s'hi accedeix des del
  // menú de pausa (Esc / ☰) i amb les tecles. Els botons queden fora del DOM com a disparadors.
  const toolbar = document.createElement('nav');
  const toggleCustomBtn = document.createElement('button');
  toggleCustomBtn.textContent = '🧑‍🎨 Avatar (K)';
  toggleCustomBtn.title = 'Full del personatge: aparença i càmeres';
  toolbar.appendChild(toggleCustomBtn);

  const toggleNotebookBtn = document.createElement('button');
  toggleNotebookBtn.textContent = '📔 Quadern de Tasques (Q)';
  toolbar.appendChild(toggleNotebookBtn);


  const toggleGroupBtn = document.createElement('button');
  toggleGroupBtn.textContent = '👥 Grup / Multi (G)';
  toolbar.appendChild(toggleGroupBtn);

  const toggleMobileWebBtn = document.createElement('button');
  toggleMobileWebBtn.textContent = '📱 Telèfon (T)';
  toolbar.appendChild(toggleMobileWebBtn);

  const toggleHqBtn = document.createElement('button');
  toggleHqBtn.textContent = '🏛️ Associació FFC (H)';
  toolbar.appendChild(toggleHqBtn);

  const toggleCarriletBtn = document.createElement('button');
  toggleCarriletBtn.textContent = '🚌 Carrilet (C)';
  toolbar.appendChild(toggleCarriletBtn);

  const toggleStreetNamesBtn = document.createElement('button');
  toggleStreetNamesBtn.textContent = '🪧 Noms dels carrers (N)';
  toggleStreetNamesBtn.title = 'Mostra o amaga els noms dels carrers pintats al terra';
  toggleStreetNamesBtn.setAttribute('aria-pressed', String(streetNames.isEnabled()));
  toggleStreetNamesBtn.classList.toggle('is-active', streetNames.isEnabled());
  toggleStreetNamesBtn.addEventListener('click', () => {
    const on = streetNames.toggle();
    toggleStreetNamesBtn.setAttribute('aria-pressed', String(on));
    toggleStreetNamesBtn.classList.toggle('is-active', on);
  });
  toolbar.appendChild(toggleStreetNamesBtn);

  // Panells flotants
  // Full del personatge (K): fitxer JS a part, es baixa en obrir-lo o en segon pla
  const characterSheet = new Lazy(
    async () =>
      new (await import('./ui/CharacterSheet')).CharacterSheet({
        profile: playerProfile,
        customization: customizationManager,
        cameraSystem,
        player,
        onChanged: () => syncUi(),
        // El full ja l'ha posat i l'ensenya: aquí es prepara l'estrena per quan es tanqui
        onUnlocked: (id) => announcePiece(id, true),
        openWorkshop: () => screens.open('workshop', true),
      }),
    'el Full del personatge'
  );
  const cameraWorkshop = new Lazy(
    async () =>
      new (await import('./workshop/WorkshopScreen')).WorkshopScreen({
        profile: playerProfile,
        customization: customizationManager,
        cameraSystem,
        onChanged: () => syncUi(),
        // Pagat i posat al taller: l'estrena surt quan es tanca
        onUnlocked: (id) => announcePiece(id, true),
        playGearMount: (kind) => soundscape.playGearMount(kind),
        openCatalog: () => screens.open('catalog', true),
      }),
    'el Taller de càmeres'
  );

  viewfinder.getNatureName = (hasPlace) => {
    const subject = mainNatureSubject(nature.scan().sightings, hasPlace ? { x: 0, y: 0 } : null);
    return subject && sightingName(subject);
  };
  const naturePanel = document.createElement('aside');
  naturePanel.style.display = 'none';
  document.body.appendChild(naturePanel);
  const medalsPanel = document.createElement('aside');
  medalsPanel.style.display = 'none';
  document.body.appendChild(medalsPanel);
  const statsPanel = document.createElement('aside');
  statsPanel.style.display = 'none';
  document.body.appendChild(statsPanel);
  const progressPanel = document.createElement('aside');
  progressPanel.style.display = 'none';
  document.body.appendChild(progressPanel);
  const notebookPanel = document.createElement('aside');
  notebookPanel.style.display = 'none';
  document.body.appendChild(notebookPanel);

  const coursePanel = document.createElement('aside');
  coursePanel.style.display = 'none';
  document.body.appendChild(coursePanel);

  const eventsPanel = document.createElement('aside');
  eventsPanel.style.display = 'none';
  document.body.appendChild(eventsPanel);

  const carriletPanel = document.createElement('aside');
  carriletPanel.style.display = 'none';
  document.body.appendChild(carriletPanel);

  const groupPanel = document.createElement('aside');
  groupPanel.style.display = 'none';
  document.body.appendChild(groupPanel);

  const mobileWebPanel = document.createElement('aside');
  mobileWebPanel.style.display = 'none';
  document.body.appendChild(mobileWebPanel);

  const tutorialPanel = document.createElement('aside');
  tutorialPanel.style.display = 'none';
  document.body.appendChild(tutorialPanel);

  const hqPanel = document.createElement('aside');
  hqPanel.style.display = 'none';
  document.body.appendChild(hqPanel);

  // ---------------------------------------------------------------- So ambient i música (src/audio/)
  const soundscape = new CitySoundscape({
    camera: engine.camera,
    scene: engine.scene,
    loader,
    getEnvironment: () => environment.getState(),
    getTrain: () => environment.getR1Train(),
    getTrainSpeed: () => environment.getR1Speed(),
  });
  const audioSettings = new AudioSettingsStore();
  document.addEventListener('click', (e) => {
    if ((e.target as HTMLElement).closest('[data-hq-missions]')) screens.open('notebook');
  });
  const soundPanel = new SoundPanel({ store: audioSettings, soundscape, openMusicApp: () => openMusicApp() });
  // App «Música» del mòbil del joc (Spotify); el reproductor sobreviu als redibuixos del mòbil
  const musicPlayer = new Lazy(
    async () =>
      new (await import('./audio/MusicPlayer')).MusicPlayer({
        store: audioSettings,
        soundscape,
        toast: (msg) => hud.toast(msg),
        onStateChange: () => {
          if (mobileWebPanel.style.display === 'block') renderMobileWebPanel();
        },
      }),
    'el reproductor de música'
  );
  const openMusicApp = (): void => {
    screens.open('music', true);
  };

  // ---------------------------------------------------------------- HUD de joc (GPS)
  for (const [id, panel] of Object.entries({ notebook: notebookPanel, course: coursePanel, settings: eventsPanel, carrilet: carriletPanel, group: groupPanel, phone: mobileWebPanel, hq: hqPanel, sound: soundPanel.el, nature: naturePanel, progress: progressPanel, medals: medalsPanel, stats: statsPanel, tutorial: tutorialPanel })) {
    panel.classList.add('ffc-panel');
    panel.dataset.panel = id;
  }

  const mapData = new MapData(loader);
  mapData.setArea(tutorialStage?.info.outline ?? null);
  const encounters = new EncounterDirector(engine.scene, loader, mapData);
  // Localitzacions amb una foto pròpia ja feta. Es reconstrueix des de l'àlbum i les pendents.
  const photographedLocationIds = new Set<string>();
  /** Llocs on encara falta una foto de la missió en curs (anella verda del plànol). */
  let missionPlaces: ReadonlySet<string> = new Set();
  const pendingColorReveals = new Set<string>();
  let waypoint: MapPoi | null = null;

  // La ciutat comença desaturada. Una foto d'una localització recupera el color
  // de l'edifici hero i d'un radi proper de l'entorn.
  const revealPhotographedLocation = (locationId: string, animate = false): void => {
    const location = catalog.locations.find((candidate) => candidate.id === locationId);
    if (!location) return;
    const point = loader.latLonToGround(location.lat, location.lon, location.elevationM);
    const radius = Math.max(34, (location.arrivalRadiusM ?? 35) * 0.9);
    const worldPoint = new THREE.Vector3(point.x, point.y, point.z);
    if (animate) colorProgress.beginReveal(worldPoint, radius);
    else colorProgress.revealLocation(worldPoint, radius);
  };

  const hud: GameHud = new GameHud({
    onMilestone: () => soundscape.playMilestone(),
    loader,
    map: mapData,
    getPlayer: () => {
      const dir = engine.camera.getWorldDirection(new THREE.Vector3());
      // Rumb: 0 = nord (-Z), sentit horari (est = +X)
      // heading: cap on camina el protagonista (fletxa verda del mapa)
      return {
        x: player.position.x,
        z: player.position.z,
        bearing: Math.atan2(dir.x, -dir.z),
        heading: player.getHeadingBearing(),
      };
    },
    getCompanions: () => multiplayerBots.getBotPositions().filter((b) => !tutorialStage || tutorialStage.contains(b.x, b.z)),
    getRevealZones: () => colorProgress.getRevealZones(),
    getEncounters: () => encounters.getPois(),
    getMissionPlaces: () => missionPlaces,
    isPhotographed: (id) => photographedLocationIds.has(id),
    onPhotoMode: () => togglePhotoMode(),
    onSetWaypoint: (poi) => {
      waypoint = poi;
      if (poi) {
        tutorial.notify('waypoint');
        hud.toast(`● Destinació marcada: ${shortName(poi.name)}`);
      }
      syncUi();
    },
    onMapZoom: () => tutorial.notify('zoom'),
    onOpenMedals: () => screens.open('medals'),
    getCarriletTravel: (stopId) => {
      const check = checkCarriletTrip(stopId);
      return { activated: carrilet.isActivated(stopId), canTravel: check.ok, reason: check.message };
    },
    onTravelCarrilet: (stopId) => void travelWithCarrilet(stopId),
    onOpenCarrilet: () => {
      screens.open('carrilet', true);
    },
    menu: [
      { id: 'map', group: 'now', label: 'Destinació', key: 'P', metric: () => (hud.getSummary().objective ?? 'Cap lloc marcat').replace(/^Fotografia: /, ''), action: () => screens.open('map') },
      { id: 'notebook', group: 'now', label: 'Encàrrec en curs', key: 'Q', metric: () => missions.getActive()?.title ?? 'Cap: tria’n un', action: () => screens.open('notebook') },
      {
        id: 'photo', group: 'now', label: 'Modo Foto', key: 'F',
        metric: () => {
          const n = office.getPendingPhotos().length;
          return n > 0 ? `${n} ${n === 1 ? 'foto' : 'fotos'} per entregar` : 'Cap foto per entregar';
        },
        action: () => togglePhotoMode(),
      },
      { id: 'gear', group: 'now', label: 'Càmera i objectiu', metric: () => hud.getSummary().camera ?? '', action: () => screens.open('gear') },
      { id: 'mobility', group: 'now', label: 'Com et mous', key: 'B', metric: () => `${player.getMobilityConfig().label} · ${formatKm(totalDistanceM())}`, action: () => screens.open('mobility') },
      { id: 'settings', group: 'now', label: 'Hora i temps', key: 'X', metric: () => { const env = environment.getState(); return `${monthLabel(env.month)} · ${TIME_LABELS[env.timeOfDay]} · ${WEATHER_LABELS[env.weather]}`; }, action: () => screens.open('settings') },
      { id: 'view', group: 'game', label: 'Vista', key: 'V', stay: true, metric: () => (player.getViewMode() === 'first_person' ? '1a persona' : '3a persona'), action: () => player.toggleViewMode() },
      { id: 'streets', group: 'game', label: 'Noms dels carrers', key: 'N', stay: true, metric: () => (streetNames.isEnabled() ? 'Sí' : 'No'), action: () => toggleStreetNamesBtn.click() },
      { id: 'restart', group: 'game', label: 'Tornar a començar', note: 'Et porta davant la seu. No esborra el progrés.', confirm: 'Segur? Prem un altre cop', action: () => void returnToStart() },
      { id: 'exit', group: 'game', label: 'Desar o sortir', action: () => exitScreen.open() },
    ],
  });
  // Punts que pugen a la pastilla del carrer i a la barra dels menús: qualsevol cobrament els engega
  const pointsCounter = new PointsCounter(profileStore.getTickets(), {
    tick: (progress, size) => soundscape.rewards.pointTick(progress, size),
    end: (size) => soundscape.rewards.pointsEnd(size),
  });
  pointsCounter.mount(hud.scoreBoard.pointsEl, '');
  pointsCounter.mount(screens.pointsEl);
  profileStore.onTicketsChange((total, delta) => pointsCounter.update(total, delta));
  // Equip nou: acord, avís, llum al personatge i pols de la pastilla, quan res no ho tapa
  const gearReveal = new GearReveal({
    hud,
    chord: () => soundscape.rewards.newGear(),
    showOnAvatar: (anchor) => player.playGearReveal(anchor),
    isStageFree: () =>
      !screens.isOpen() &&
      !startScreen.isOpen() &&
      !screenFade.isActive() &&
      !cameraSystem.isViewfinderActive(),
    isCounting: () => pointsCounter.isRolling(),
  });
  const announcePiece = (id: string, equip: boolean): void => {
    const hasLens = cameraSystem.getState().activeCamera !== 'mobil_basic';
    const piece = newPiece(id, playerProfile, hasLens, equip);
    if (piece) gearReveal.add(piece);
  };

  engine.onQualityChange((preset) => {
    if (preset === 'low-poly') {
      hud.toast('⚙️ Rendiment adaptat: mode lleuger actiu per mantenir la fluïdesa.', { strong: true });
    }
  });

  // «Hi ets» (HUD, tutorial i destins marcats): dins del radi i amb el lloc a la vista
  const canSeeFromPlayer = (x: number, z: number): boolean =>
    !loader.getLevelData() || hasLineOfSight(player.position.x, player.position.z, x, z, (qx, qz) => loader.isBlocked(qx, qz) && !loader.isOpenView(qx, qz));
  hud.setArrivalTest((o) => canSeeFromPlayer(o.x, o.z));
  // Si un panell de càrrega diferida no es pot baixar, avisem en lloc de quedar-nos esperant
  Lazy.onLoadError = (label) =>
    hud.toast(`⚠️ No s’ha pogut obrir ${label}. Si s’ha publicat una versió nova, recarrega la pàgina (el progrés és desat).`);
  // «Tornar a començar» (menú): porta el jugador al punt d'inici de la partida, amb fos a negre.
  // Només mou el jugador: punts, fotos, equip i tutorial es conserven.
  let returningToStart = false;
  const returnToStart = async (): Promise<void> => {
    if (returningToStart) return;
    returningToStart = true;
    try {
      if (cameraSystem.isViewfinderActive()) cameraSystem.unmountCamera();
      screens.closeAll();
      await shop.leaveIfInside();
      screenFade.setLabel('Plaça de Muriel Casals · Foto-Film Calella');
      await screenFade.fadeOut();
      const start = loader.getSpawnPosition();
      loader.placeSpawn(start);
      player.teleportTo(start, loader.getSpawnFacing(start) ?? loader.getOpenHeading(start.x, start.z));
      multiplayerBots.repositionGroupWithPlayer(start);
      await screenFade.fadeIn();
      screenFade.setLabel('');
      hud.toast('↩️ De tornada a l’inici, davant de la seu de Foto-Film');
    } finally {
      returningToStart = false;
    }
  };
  // Desplaçament (B o menú): pastilla de mode, recordatori de baixar i sons propis
  const totalDistanceM = (): number => Object.values(progression.getDistances()).reduce((sum, m) => sum + m, 0);
  const mobilityPicker = new MobilityPicker({
    player,
    getProfile: () => playerProfile,
    onProfileChanged,
    getDistances: () => progression.getDistances(),
    onClose: () => screens.closeAll(),
    onOpenCarrilet: () => screens.open('carrilet', true),
    onOpenCatalog: (optionId) => {
      screens.open('catalog', true);
      void shop.loadModules().then(() => screens.isWanted('catalog') && shop.openCatalog({ optionId }), () => undefined);
    },
  });
  const mobilityHud = new MobilityHud({
    root: hud.root,
    player,
    getSkillLevel: () => skillLevel(playerProfile, 'ciclista'),
    getDistances: () => progression.getDistances(),
    nearestPlace: (x, z, dist) => mapData.nearestPoi(x, z, dist),
    isBlocked: (x, z) => loader.isBlocked(x, z),
    onDismount: () => togglePhotoMode(),
  });
  const surfaceProbe = new SurfaceProbe(engine.scene);
  const movementSounds = new MovementSounds(soundscape.listener, player, (x, z, y) =>
    shop.isInside() ? 'asfalt' : surfaceProbe.at(x, z, y)
  );
  player.addMobilityListener((_mode, reason) => {
    if (reason === 'photo_dismount') hud.toast('📷 Baixes i deixes el vehicle aparcat per fer fotos', { strong: true });
    else if (reason === 'parked') hud.toast('🅿️ El vehicle ha quedat aparcat · torna-hi caminant per pujar-hi', { strong: true });
  });
  // ---------------------------------------------------------------- Botiga de la Llobet-Guri
  // Vitrines 3D i Catàleg Imprès (dossier-botiga-seu-rdr2.md). Les compres passen per
  // FotofilmHQ i CustomizationManager i es desen amb onProfileChanged (ProfileStore).
  const streetGroundAt = (x: number, z: number): number =>
    lowPolyWorld ? lowPolyWorld.heightAt(x, z) : loader.getGroundHeight(x, z);
  const shop = new ShopController({
    scene: engine.scene,
    camera: engine.camera,
    loader,
    player,
    cameraSystem,
    hud,
    fade: screenFade,
    hq,
    customization: customizationManager,
    profile: playerProfile,
    groundAt: streetGroundAt,
    restoreWorld: () => {
      player.setWorldQuery(underpasses?.world ?? null);
      if (lowPolyWorld) {
        const world = lowPolyWorld;
        player.setGroundSampler((x, z) => world.heightAt(x, z));
      } else if (!loader.getLevelData()) {
        player.setGroundSampler(() => 0);
      }
    },
    canEnter: () => tutorial.allows('door'),
    onNewGear: (gear) => gearReveal.add(gear),
    onProfileChanged: () => {
      onProfileChanged();
      characterSheet.current?.refresh();
      if (hqPanel.style.display === 'block') renderHqPanel();
      syncUi();
    },
  });
  syncShopWithEnv = () => shop.setTimeOfDay(environment.getState().timeOfDay);
  syncShopWithEnv();

  /** Parades del mapa: posició a peu de carrer (on baixa el jugador) i si ja estan activades. */
  const syncCarriletMapStops = () => {
    for (const ms of carrilet.getMapStops()) {
      const poi = mapData.pois.find((p) => p.stop?.id === ms.stop.id);
      if (!poi) continue;
      poi.x = ms.worldX;
      poi.z = ms.worldZ;
      poi.activated = ms.activated;
    }
    hud.refreshMap();
  };
  mapData
    .load(import.meta.env.BASE_URL + 'data/street_names.json', carrilet.getStops())
    .then(syncCarriletMapStops)
    .catch((err) => console.warn('Minimapa sense dades:', err));
  carrilet.onChange(syncCarriletMapStops);

  // ---------------------------------------------------------------- Quadern (rutes i llocs) i tutorial
  // Propostes per a cada lloc (menú) i tutorial per capítols (es desa al perfil).
  const markLocationOnMap = (locationId: string) => {
    const poi = mapData.pois.find((p) => p.id === locationId);
    if (!poi) {
      if (tutorialStage) hud.toast(STAGE_EDGE_NOTICE);
      return;
    }
    waypoint = poi;
    hud.toast(`● Destinació marcada: ${shortName(poi.name)}`);
    syncUi();
  };
  const fieldGuide = new Lazy(
    async () =>
      new (await import('./ui/guide/FieldGuide')).FieldGuide({
        locations: catalog.locations,
        stops: carrilet.getStops(),
        onMarkOnMap: markLocationOnMap,
        isPhotographed: (id) => photographedLocationIds.has(id),
        isMissionDone: (id) => missions.isDone(id),
        missionTitle: (id) => missions.getMissions().find((m) => m.id === id)?.title ?? '',
      }),
    'el Quadern'
  );
  const tutorialMission = missions.getMissions()[0];
  let tutorialStop: TutorialPlace | null = null;
  /** Llocs del tutorial. La parada no canvia mentre s'hi va, encara que se'n trobi una altra de camí. */
  const getTutorialPlace = (id: TutorialPlace['id']): TutorialPlace => {
    if (id === 'stop') {
      const near = carrilet.getNearestStop(player.position);
      const me = player.position;
      const keep = tutorialStop && Math.hypot(tutorialStop.x - me.x, tutorialStop.z - me.z) < near.distanceM + 120;
      if (!keep) {
        const at = carrilet.getMapStops().find((s) => s.stop.id === near.stop.id)!;
        tutorialStop = { id, label: shortName(near.stop.name), x: at.worldX, z: at.worldZ, radiusM: CARRILET_STOP_RADIUS_M };
      }
      return tutorialStop!;
    }
    const poi = mapData.pois.find((p) => (id === 'hq' ? p.kind === 'hq' : p.id === tutorialMission.locationId))!;
    // A l'Associació, el punt groc és a la porta i no al mig de la fàbrica
    const door = id === 'hq' ? shop.getDoorApproach(0).pos : null;
    return {
      id,
      label: id === 'hq' ? 'Associació FFC' : shortName(poi.name),
      x: door?.x ?? poi.x,
      z: door?.z ?? poi.z,
      radiusM: id === 'hq' ? OFFICE_INTERACTION_RADIUS_M : poi.arrivalRadiusM,
    };
  };
  /** Punt de carrer davant d'un lloc, amb el lloc a la vista i com més enrere millor (hi cap sencer). */
  const findViewpoint = (place: TutorialPlace): { pos: THREE.Vector3; yaw: number } => {
    for (let r = place.radiusM * 0.95; r > 4; r -= 4) {
      for (let k = 0; k < 24; k++) {
        const a = (k / 24) * Math.PI * 2;
        const x = place.x + Math.cos(a) * r;
        const z = place.z + Math.sin(a) * r;
        if (tutorialStage?.keepInside(x, z)) continue;
        if (loader.isBlocked(x, z) || loader.getClearance(x, z, 4) < 2) continue;
        if (!hasLineOfSight(x, z, place.x, place.z, (qx, qz) => loader.isBlocked(qx, qz)) || !loader.isOpenArea(x, z)) continue;
        return { pos: new THREE.Vector3(x, streetGroundAt(x, z) + 1.7, z), yaw: Math.atan2(x - place.x, z - place.z) };
      }
    }
    const pos = loader.findStreetSpawn(new THREE.Vector3(place.x, 0, place.z), 1.7, Math.max(12, place.radiusM * 0.8), 1.5);
    return { pos, yaw: Math.atan2(pos.x - place.x, pos.z - place.z) };
  };
  const getTargetPhotos = () => office.getPendingPhotos().filter((p) => p.locationId === tutorialMission.locationId);
  const tutorial: TutorialController = new TutorialController(
    {
      isTouch: () => document.body.classList.contains('is-touch'),
      getPlayerXZ: () => ({ x: player.position.x, z: player.position.z }),
      getBearing: () => {
        const dir = engine.camera.getWorldDirection(new THREE.Vector3());
        return Math.atan2(dir.x, -dir.z);
      },
      getScreenAnchor: () => {
        const cam = engine.camera;
        const toY = (p: THREE.Vector3): number => ((1 - p.project(cam).y) / 2) * window.innerHeight;
        const dir = cam.getWorldDirection(new THREE.Vector3()).setY(0).normalize();
        const horizonY = toY(cam.position.clone().addScaledVector(dir, 200));
        const box = player.getViewMode() === 'first_person' ? null : player.position.clone().setY(player.position.y + 0.3);
        return { headY: box ? toY(box) : null, horizonY };
      },
      isRiding: () => MOBILITY_MODES[player.getMobilityMode()].isVehicle,
      isJumping: () => player.isJumping(),
      isRunning: () => player.getMotionState().running,
      isCrouching: () => player.isCrouched(),
      getView: () => player.getViewMode(),
      getPlace: getTutorialPlace,
      bringTo: async (id) => {
        if (cameraSystem.isViewfinderActive()) cameraSystem.unmountCamera();
        screens.closeAll();
        await shop.leaveIfInside();
        const place = getTutorialPlace(id);
        screenFade.setLabel(place.label);
        await screenFade.fadeOut();
        const at = id === 'hq' ? shop.getDoorApproach(5) : findViewpoint(place);
        player.teleportTo(at.pos, at.yaw);
        multiplayerBots.repositionGroupWithPlayer(at.pos);
        await screenFade.fadeIn();
      },
      getScreen: () => screens.getCurrent(),
      isInsideOffice: () => shop.isInside(),
      isAtOffice: () => office.getStatus(player.position, playerProfile).isAtOffice,
      isAtStop: () => carrilet.getStatus(player.position).atStop !== null,
      isViewfinderActive: () => cameraSystem.isViewfinderActive(),
      isViewfinderOptionsOpen: () => viewfinder.isSettingsOpen(),
      closeViewfinderOptions: () => {
        if (viewfinder.isSettingsOpen()) viewfinder.toggleSettings(false);
      },
      getGuide: () => cameraSystem.getState().activeGuide,
      getLookKey: () => JSON.stringify(playerProfile.character),
      getWeatherKey: () => {
        const env = environment.getState();
        return `${env.timeOfDay}|${env.month}|${env.weather}`;
      },
      isLookingAtItem: () => shop.isLookingAtItem(),
      // Si ja n'hi ha una altra en curs, no es toca: la foto del Mercat es cobra igualment
      acceptMission: () => {
        if (!missions.getActive()) missions.accept(tutorialMission.id);
        syncUi();
      },
      hasTargetPhoto: () => getTargetPhotos().length > 0,
      deliverTargetPhotos: () => {
        const before = playerProfile.tickets;
        missions.store.developRoll();
        const photos = getTargetPhotos();
        const active = missions.getActive();
        const wanted = active?.id === tutorialMission.id ? Object.values(missions.getAssignment(active)) : [];
        const forMission = photos.filter((p) => wanted.includes(p.id));
        const ok = deliverBatch('presencial', forMission.length ? forMission : photos.slice(-1));
        return ok ? playerProfile.tickets - before : null;
      },
      isStorageFull: () => missions.getShotsLeft(cameraSystem.getState().activeCamera) === 0,
      getDeliveredCount: () => playerProfile.deliveredPhotosCount,
      getPoints: () => playerProfile.tickets,
      clearScreen: () => {
        if (cameraSystem.isViewfinderActive()) cameraSystem.unmountCamera();
        screens.closeAll();
        screens.releasePointer();
      },
      releasePointer: () => screens.releasePointer(),
    },
    { get: () => profileStore.getTutorial(), set: (p) => profileStore.setTutorial(p) }
  );
  screens.canOpen = (id) => tutorial.allows(id);
  const renderTutorialPanel = () => {
    tutorialPanel.innerHTML = `
      <p style="margin:0 0 12px;">Repeteix el capítol que vulguis. Fa servir la teva partida: no perds res del que tens.</p>
      ${chapterListHtml(tutorial)}`;
    bindChapterList(tutorialPanel, tutorial, () => screens.closeAll());
  };

  const progression = new ProgressionStore(
    () => missions.getMissions().filter((m) => missions.isDone(m.id)).length,
    { get: () => playerProfile.photographerRank, set: (r) => (playerProfile.photographerRank = r) }
  );
  const renderProgressPanel = () => {
    progressPanel.innerHTML = progressionHtml(progression, races, raceRun?.race.id ?? null);
  };
  const races = new RaceStore();
  const medalSources = () => ({ profile: playerProfile, missions, races, people: progression.stats.people });
  const playLog = new PlayLog(
    !progression.isNew ||
      playerProfile.deliveredPhotosCount > 0 ||
      playerProfile.tickets !== DEFAULT_PLAYER_PROFILE.tickets ||
      missions.store.getRoll().length > 0
  );
  profileStore.onTicketsChange((_balance, delta) => playLog.addPoints(delta));
  const renderStatsPanel = () => {
    statsPanel.innerHTML = statsHtml({
      ...medalSources(),
      log: playLog,
      progression,
      nature: natureAlbum,
      archive: archive.getRecords(),
      pendingPhotos: office.getPendingPhotos().length,
      places: new Map(catalog.locations.map((l) => [l.id, shortName(l.name)])),
      stopCount: carrilet.getStops().length,
    });
  };
  let raceRun: RaceRun | null = null;
  /** Cursa acabada i fotografiada: s'anuncia i es paga en sortir del visor. */
  let raceDone: RaceRun | null = null;
  progressPanel.addEventListener('click', (e) => {
    const button = (e.target as HTMLElement).closest<HTMLElement>('[data-race]');
    if (!button) return;
    const race = BIKE_RACES.find((r) => r.id === button.dataset.race);
    if (!race) {
      raceRun = null;
      renderProgressPanel();
      return;
    }
    const from = mapData.pois.find((p) => p.id === race.from);
    const finish = mapData.pois.find((p) => p.id === race.to);
    const start = from && mapData.getRouter()?.snap(from.x, from.z);
    if (!start || !finish) {
      hud.toast('Aquesta cursa encara no es pot córrer: el plànol s’està carregant');
      return;
    }
    waypoint = null;
    raceRun = new RaceRun(race, start, finish);
    screens.closeAll();
    hud.toast(`Cursa: ${race.title}. Sortida: ${race.startName}`, { kind: 'mission' });
    syncUi();
  });
  const updateRace = (deltaSec: number): void => {
    if (tutorial.isActive() || startScreen.isOpen() || screens.isOpen()) return;
    if (raceDone && !cameraSystem.isViewfinderActive()) {
      const { race, timeSec } = raceDone;
      raceDone = null;
      const { medal, points, isBest } = races.record(race, timeSec);
      if (points > 0) {
        playerProfile.tickets += points;
        profileStore.commit();
      }
      const detail = [formatTime(timeSec), points > 0 ? `+${points} punts` : isBest ? 'millor temps' : ''].filter(Boolean).join(' · ');
      if (medal) hud.milestone({ kicker: race.title, title: medalTitle(medal), detail });
      syncUi();
    }
    if (!raceRun) return;
    const event = raceRun.update(deltaSec, player.position, player.getMotionState().mode);
    if (event === 'started') hud.toast('Cursa en marxa!', { kind: 'mission', strong: true });
    else if (event === 'arrived') {
      const text = medalFor(raceRun.race, raceRun.timeSec) ? 'Fes una foto aquí perquè compti' : 'Fora de temps. Torna a la sortida per repetir-la';
      hud.toast(`Arribada: ${formatTime(raceRun.timeSec)}. ${text}`, { kind: 'mission', strong: true });
    } else if (event === 'cancelled') hud.toast('Cursa anul·lada: s’ha de fer tota en bici', { kind: 'mission' });
    else if (event === 'left') hud.toast('Has marxat de l’arribada: torna a la sortida per repetir-la', { kind: 'mission' });
  };
  const encounterStore = new EncounterStore();
  /** Trobada ja fotografiada: es paga en sortir del visor, com les curses. */
  let encounterDone: Encounter | null = null;
  const updateEncounters = (deltaSec: number): void => {
    const isAiming = cameraSystem.isViewfinderActive();
    if (encounterDone && !isAiming) {
      const points = encounterStore.record(encounterDone.id);
      encounterDone = null;
      encounters.finish();
      playerProfile.tickets += points;
      profileStore.commit();
      hud.toast(`«Moltes gràcies!» +${points} punts`, { kind: 'points', strong: true });
      syncUi();
    }
    if (startScreen.isOpen() || screens.isOpen() || shop.isInside()) return;
    const event = encounters.update(deltaSec, player.position, engine.camera.position, environment.getState(), {
      canStart: !tutorial.isActive() && !tutorialStage && !raceRun && !isAiming,
      isAiming,
    });
    if (event?.type === 'appeared') hud.toast(`${event.encounter.title}. Busca el «?» blau al mapa`, { kind: 'hint' });
    else if (event?.type === 'greeted') hud.toast(`«${event.encounter.ask}»`, { kind: 'mission', strong: true });
    else if (event?.type === 'left' && waypoint?.id === event.poi.id) waypoint = null;
  };
  /** Els vianants que et reconeixen, segons la popularitat. */
  const speech = new SpeechBubble(hud.root);
  const updateCrowd = (deltaSec: number, paused: boolean): void => {
    const isAiming = cameraSystem.isViewfinderActive();
    const isBusy =
      isAiming || startScreen.isOpen() || screens.isOpen() || shop.isInside() || screenFade.isActive() || hud.isMapOpen() ||
      !!tutorial.isActive() || raceRun !== null;
    const level = popularityLevel(progression.stats.people);
    const greeter = npcCrowd.update(
      deltaSec, engine.camera, isAiming && !cameraSystem.isSelfieActive(), paused, POPULARITY_LEVELS[level], isBusy ? null : player.position
    );
    if (greeter) {
      const name = playerProfile.character.photographerName.trim();
      const known = name === DEFAULT_CHARACTER_CUSTOMIZATION.photographerName ? '' : name;
      speech.say(greetingText(level, environment.getState().timeOfDay, known, Math.random), greeter, GREETING_TUNING.lastSec);
    }
    speech.update(deltaSec, engine.camera, isBusy);
  };
  /** Paga els rangs de desafiament acabats de superar i anuncia el Rang de Fotògraf nou. */
  const settleProgression = (): void => {
    const { completed, points, newRank, newPopularity } = progression.settle();
    if (points > 0) playerProfile.tickets += points;
    // Un sol avís encara que se'n superin uns quants alhora: al mòbil, dos ja toquen el bàner
    const names = completed.map((c) => `${c.challenge.title}, rang ${c.rank + 1}`);
    if (names.length > 2) hud.toast(`${names.length} rangs de desafiament superats: +${points} punts`, { kind: 'mission', strong: true });
    else if (names.length) hud.toast(`Desafiament superat: ${names.join(' · ')}. +${points} punts`, { kind: 'mission', strong: true });
    if (newRank !== null) {
      const rank = PHOTOGRAPHER_RANKS[newRank];
      hud.milestone({ kicker: 'Nou Rang de Fotògraf', title: rank.name, detail: rank.unlocks && `S’ha obert: ${rank.unlocks}` });
    }
    if (newPopularity !== null) {
      const level = POPULARITY_LEVELS[newPopularity];
      hud.milestone({ kicker: 'Popularitat', title: level.name, detail: level.effect });
    }
    // Com la resta d'insígnies, demana el carnet; en fer-se'n, compten les fotos d'abans
    const isPortraitist =
      playerProfile.isMember && progression.stats.people >= PORTRAIT_MEDAL_PHOTOS && !playerProfile.badges.includes('retratista');
    if (isPortraitist) playerProfile.badges.push('retratista');
    if (completed.length || newRank !== null || isPortraitist) profileStore.commit();
    if (isPortraitist) syncUi();
  };

  const renderNaturePanel = () => {
    naturePanel.innerHTML = natureAlbum.html();
  };

  /** On porta el mapa una missió: el seu lloc o, si es pot triar, el primer de la seva ruta que encara no hi compta. */
  const getMissionTarget = (mission: Mission): MapPoi | null => {
    const placeId = missions.getNextPlaceId(mission);
    if (placeId) return mapData.pois.find((p) => p.id === placeId) ?? null;
    const used = missions.getUsedPlaces(mission);
    const planned = mapData.pois.find((p) => p.id === mission.route?.find((id) => !used.has(id)));
    if (planned) return planned;
    const distance = (p: MapPoi) => Math.hypot(p.x - player.position.x, p.z - player.position.z);
    const open = mapData.pois.filter((p) => p.kind === 'location' && !used.has(p.id));
    const fresh = open.filter((p) => !photographedLocationIds.has(p.id));
    return (fresh.length ? fresh : open).reduce<MapPoi | null>((a, b) => (a && distance(a) <= distance(b) ? a : b), null);
  };

  /** El GPS i la targeta porten a la missió: deixa de manar qualsevol altre lloc marcat. */
  const followMission = (): void => {
    waypoint = null;
    const objective = computeMissionObjective();
    if (objective) hud.toast(`Destinació: ${objective.label}`, { kind: 'mission' });
    syncUi();
  };

  /** El destí marcat ja és de la missió: deixa de tapar-ne l'objectiu. */
  const isMissionPlaceDone = (mission: Mission, placeId: string): boolean =>
    placeId === mission.locationId ||
    mission.shots.some((s) => s.placeId === placeId) ||
    (!mission.locationId && missions.getUsedPlaces(mission).has(placeId));

  const hasMissionGear = (mission: Mission): boolean =>
    mission.shots.every((s) => {
      const { lenses, cameras: wanted } = s.conditions;
      const cameras = playerProfile.unlockedCameras.filter((camera) => !wanted || wanted.includes(camera));
      if (cameras.length === 0) return false;
      return (
        !lenses ||
        cameras.some((camera) => lenses.some((lens) => lensAvailability(camera, lens, playerProfile.unlockedLenses, null).ok))
      );
    });

  /** Lloc de la missió on el jugador ja ha arribat; no es perd per moure's una mica buscant l'enquadrament. */
  let arrivedPlaceId: string | null = null;
  const isAtMissionPlace = (poi: MapPoi): boolean => {
    const near = (factor: number) =>
      isWithinArrival(player.position.x, player.position.z, poi.x, poi.z, (poi.arrivalRadiusM ?? OFFICE_INTERACTION_RADIUS_M) * factor);
    const at = arrivedPlaceId === poi.id ? near(ARRIVAL_LEAVE_FACTOR) : near(1) && canSeeFromPlayer(poi.x, poi.z);
    if (at) arrivedPlaceId = poi.id;
    else if (arrivedPlaceId === poi.id) arrivedPlaceId = null;
    return at;
  };

  /** Pas següent de la missió en curs i on porta. */
  const getMissionStep = () => {
    const mission = missions.getActive();
    if (!mission) return null;
    const place = getMissionTarget(mission);
    const camera = cameraSystem.getState().activeCamera;
    const step = missionStep({
      mission,
      openShots: missions.getShots(mission).filter((s) => !s.delivered && !s.ready).map((s) => s.shot),
      placeName: place ? shortName(place.name) : '',
      atPlace: !!place && isAtMissionPlace(place),
      hasGear: hasMissionGear(mission),
      storageFull: missions.getShotsLeft(camera) === 0 ? storageFullText(camera) : null,
      timeOfDay: environment.getState().timeOfDay,
      onlyKept: missions.getReadyToDeliver().length === 0,
    });
    const poi = step.goal === 'hq' ? mapData.pois.find((p) => p.kind === 'hq') : place;
    return poi ? { mission, step, poi } : null;
  };

  /** La missió en curs mana, tret que el jugador hagi marcat un altre lloc al mapa. */
  const computeMissionObjective = (): HudObjective | null => {
    const next = getMissionStep();
    if (!next || (waypoint && !isMissionPlaceDone(next.mission, waypoint.id))) return null;
    const toHq = next.step.goal === 'hq';
    return {
      id: `missio_${next.mission.id}_${next.poi.id}`,
      label: toHq ? 'Associació FFC' : shortName(next.poi.name),
      x: next.poi.x,
      z: next.poi.z,
      radiusM: toHq ? OFFICE_INTERACTION_RADIUS_M : next.poi.arrivalRadiusM,
    };
  };

  let reminderUntil = 0;
  let reminderTextUntil = 0;
  const remindGoal = (): void => {
    if (tutorial.isActive() || startScreen.isOpen() || shop.isInside() || cameraSystem.isViewfinderActive()) return;
    const now = performance.now();
    // Un segon toc amaga el text
    const isOpen = now < reminderTextUntil;
    reminderUntil = isOpen ? 0 : now + REMINDER_MS;
    reminderTextUntil = isOpen ? 0 : now + REMINDER_TEXT_MS;
  };
  const missionCard = new MissionCard(hud.root, remindGoal);
  const goalPin = new GoalPin(hud.root);
  const distanceTo = (p: { x: number; z: number }): number => Math.hypot(p.x - player.position.x, p.z - player.position.z);
  /** Què diu la targeta de dalt a l'esquerra. Durant el tutorial només parla el tutorial. */
  const getMissionCardView = (): MissionCardView | null => {
    if (tutorial.isActive() || startScreen.isOpen() || shop.isInside()) return null;
    if (raceRun) {
      const goal = raceRun.getGoal();
      return { ...raceCardText(raceRun, player.getMotionState().mode), distanceM: goal && distanceTo(goal) };
    }
    const next = getMissionStep();
    if (waypoint && !(next && isMissionPlaceDone(next.mission, waypoint.id))) {
      return { title: 'Lloc que has marcat', step: `Ves ${toPlace(shortName(waypoint.name))}`, distanceM: distanceTo(waypoint) };
    }
    if (next) return { title: next.mission.title, step: next.step.text, distanceM: next.step.arrived ? null : distanceTo(next.poi) };
    const chapter = missions.getNextChapter();
    if (chapter) return { title: 'Missió principal, al Quadern', step: chapter.title, distanceM: null };
    const anyLeft = missions.getMissions().some((m) => !missions.isDone(m.id) && !missions.getLock(m));
    return anyLeft ? { title: 'Sense cap missió', step: 'Tria’n una al Quadern', distanceM: null } : null;
  };

  /** Text de l'encàrrec i què hi falta, per al recordatori. Sense cap en curs, parla del capítol que toca. */
  const getMissionDetail = (): MissionCardDetail | null => {
    if (raceRun) return null;
    const active = missions.getActive();
    const mission = active ?? missions.getNextChapter();
    if (!mission) return null;
    const shots = missions.getShots(mission).map((s) => ({ label: s.placeName ?? s.shot.label, done: s.delivered || s.ready }));
    const left = shots.filter((s) => !s.done).length;
    if (mission.extra) shots.push({ label: mission.extra.label, done: missions.isExtraMet(mission) });
    const note = !active
      ? `Encara no l’has acceptat: ${touchMode ? 'és al Quadern, dins del menú' : 'obre el Quadern (Q)'}.`
      : left === 0
        ? 'Ja tens totes les fotos: porta-les a l’Associació FFC.'
        : `${left === 1 ? 'Et falta 1 foto' : `Et falten ${left} fotos`} · +${mission.rewardPoints} punts`;
    return { title: active && !waypoint ? '' : mission.title, brief: mission.brief, shots, note };
  };

  /** On clava el senyal groc: el mateix lloc que diu la targeta, fins que s'hi arriba. */
  const getPinTarget = (): PinTarget | null => {
    if (tutorial.isActive() || startScreen.isOpen() || shop.isInside()) return null;
    if (raceRun) {
      const goal = raceRun.getGoal();
      return goal && { x: goal.x, z: goal.z, groundY: loader.getGroundHeight(goal.x, goal.z), distanceM: distanceTo(goal) };
    }
    const next = getMissionStep();
    const marked = waypoint && !(next && isMissionPlaceDone(next.mission, waypoint.id)) ? waypoint : null;
    const goal = marked ?? (next && !next.step.arrived ? next.poi : null);
    return goal && { x: goal.x, z: goal.z, groundY: loader.getGroundHeight(goal.x, goal.z), distanceM: distanceTo(goal) };
  };

  /** Avisa un sol cop quan la missió en curs ja té totes les fotos. */
  let readyMissionId: string | null = null;
  const syncMissionReady = (silent = false): boolean => {
    const mission = missions.getActive();
    const id = mission && missions.isReady(mission) ? mission.id : null;
    const isNew = id !== null && id !== readyMissionId;
    readyMissionId = id;
    if (!isNew || !mission || silent || tutorial.isActive()) return false;
    const extra = mission.extra && !missions.isExtraMet(mission) ? ` Et falta l’extra${missions.store.getProgress(mission.id).extraPaid ? ', per a la medalla' : `: +${mission.extra.rewardPoints} punts`}.` : '';
    hud.toast(`Associació FFC: ja tens totes les fotos de «${mission.title}». Torna quan vulguis.${extra}`, { kind: 'mission', strong: true });
    return true;
  };

  /** Insígnies noves, vinguin d'on vinguin: cada una té el seu bàner. */
  const knownBadges = new Set(playerProfile.badges);
  const announceBadges = (): void => {
    if (tutorial.isActive()) return;
    for (const badge of playerProfile.badges) {
      if (knownBadges.has(badge)) continue;
      knownBadges.add(badge);
      const info = badgeInfo(badge);
      if (info) hud.milestone({ kicker: 'Medalla nova', title: info.name, detail: `Per ${info.why}` });
    }
  };

  const computeObjective = (pendingCount: number): HudObjective | null => {
    const tutorialObjective = tutorial.getObjective();
    // Durant el tutorial només hi ha l'objectiu del pas: cap altre no l'ha de distreure
    if (tutorialObjective || tutorial.isActive()) return tutorialObjective;
    if (raceRun) {
      const toStart = raceRun.phase === 'toStart' || raceRun.phase === 'ready';
      const goal = toStart ? raceRun.start : raceRun.finish;
      const label = toStart ? 'Sortida de la cursa' : 'Arribada de la cursa';
      return { id: `cursa_${raceRun.race.id}_${toStart}`, label, x: goal.x, z: goal.z, radiusM: toStart ? RACE_TUNING.startRadiusM : RACE_TUNING.finishRadiusM };
    }
    const missionObjective = computeMissionObjective();
    if (missionObjective) return missionObjective;
    if (waypoint) {
      const alreadyDone = waypoint.kind === 'location' && photographedLocationIds.has(waypoint.id);
      return {
        id: waypoint.id,
        label: alreadyDone ? `✓ Foto ja feta: ${shortName(waypoint.name)}` : shortName(waypoint.name),
        x: waypoint.x,
        z: waypoint.z,
        radiusM: waypoint.arrivalRadiusM,
      };
    }
    const hqPoi = mapData.pois.find((p) => p.kind === 'hq');
    if (pendingCount >= 3 && hqPoi) {
      return {
        id: 'deliver',
        label: `Entrega ${pendingCount} fotos a Fotofilm Calella`,
        x: hqPoi.x,
        z: hqPoi.z,
        radiusM: OFFICE_INTERACTION_RADIUS_M,
      };
    }
    let best: MapPoi | null = null;
    let bestD = Infinity;
    for (const p of mapData.pois) {
      if (p.kind !== 'location' || photographedLocationIds.has(p.id)) continue;
      const d = Math.hypot(p.x - player.position.x, p.z - player.position.z);
      if (d < bestD) {
        bestD = d;
        best = p;
      }
    }
    return best
      ? { id: `foto_${best.id}`, label: `Fotografia: ${shortName(best.name)}`, x: best.x, z: best.z, radiusM: best.arrivalRadiusM }
      : null;
  };


  const renderCarriletPanel = () => {
    const status = carrilet.getStatus(player.position);
    const mapStops = carrilet.getMapStops().filter((s) => isStopOpen(s.stop.id));
    const trips = playerProfile.carriletTrips;
    const canPay = trips > 0 || isCarriletFree();
    const packsHtml = CARRILET_PACKS.map((p) => {
      const missing = p.cost - playerProfile.tickets;
      return `<button data-carrilet-pack="${p.trips}" ${missing > 0 ? 'disabled' : ''} style="flex:1;min-width:120px;padding:7px 8px;">
        <strong>${p.trips} viatges</strong><br/><small>${p.cost} punts${missing > 0 ? ` · te’n falten ${missing}` : ''}</small></button>`;
    }).join('');

    const stopsHtml = mapStops
      .map(({ stop: s, activated, isCurrent }) => {
        const disabled = !status.atStop || isCurrent || !activated || status.isTraveling || !canPay ? 'disabled' : '';
        const icon = isCurrent ? '📍 ' : activated ? '🚌 ' : '🔒 ';
        const label = isCurrent ? 'Ets aquí' : activated ? 'Viatjar' : 'Per activar';
        return `
          <div style="margin:5px 0;padding:7px;border-radius:8px;opacity:${activated ? 1 : 0.7};background:${isCurrent ? 'rgba(245,158,11,0.16)' : 'rgba(255,255,255,0.05)'};border:1px solid ${isCurrent ? 'rgba(245,158,11,0.45)' : 'rgba(255,255,255,0.1)'};">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
              <strong>${icon}${s.name}</strong>
              <button data-carrilet-dest="${s.id}" ${disabled} style="font-size:11px;padding:3px 8px;background:${activated ? '#0284c7' : '#475569'};">
                ${label}
              </button>
            </div>
            <small style="color:#cbd5e1;">${activated ? s.description : 'Arriba-hi caminant una vegada per activar-la.'}</small>
          </div>
        `;
      })
      .join('');

    carriletPanel.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
        <strong>Viatge ràpid entre parades</strong>
        <span style="font-size:11px;color:#fbbf24;">${mapStops.filter((s) => s.activated).length}/${mapStops.length} parades</span>
      </div>
      <div style="margin-bottom:10px;padding:8px;border-radius:8px;background:${status.atStop ? 'rgba(16,185,129,0.14)' : 'rgba(245,158,11,0.12)'};border:1px solid ${status.atStop ? 'rgba(16,185,129,0.4)' : 'rgba(245,158,11,0.35)'};">
        ${
          status.atStop
            ? `<strong style="color:#6ee7b7;">✅ Ets a la parada: ${status.atStop.name}</strong><br/>
               <small>Tria una parada activada i el Carrilet t’hi porta a l’instant.</small>`
            : `<strong>🚶 No ets a cap parada</strong><br/>
               <small>Apropa’t caminant a una parada. La més propera és <b>${status.nearestStop.name}</b> (a <b>${status.distanceToNearestM} m</b>). Cada parada nova que trobis queda activada.</small>`
        }
      </div>
      ${lastCarriletNotice ? `<div style="margin-bottom:8px;padding:6px;background:rgba(56,189,248,0.15);border-radius:6px;color:#bae6fd;"><small>${lastCarriletNotice}</small></div>` : ''}
      <div style="margin-bottom:10px;">
        <strong>🎫 ${isCarriletFree() ? 'Durant el tutorial no gastes bitllet' : trips > 0 ? tripsLeftText(trips) : 'No et queden viatges: compra un bitllet'}</strong>
        <div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:6px;">${packsHtml}</div>
      </div>
      <strong>Parades:</strong>
      <div class="ffc-cols">
        ${stopsHtml}
      </div>
    `;

    carriletPanel.querySelectorAll<HTMLButtonElement>('[data-carrilet-pack]').forEach((btn) => {
      btn.addEventListener('click', () => buyCarriletPack(Number(btn.dataset.carriletPack)));
    });
    carriletPanel.querySelectorAll<HTMLButtonElement>('[data-carrilet-dest]').forEach((btn) => {
      btn.addEventListener('click', () => {
        void travelWithCarrilet(btn.dataset.carriletDest!);
      });
    });
  };

  const renderGroupPanel = () => {
    const bots = multiplayerBots.getBotStates(player.position);
    const groupMembers = multiplayerBots.getGroupMembers();
    const camState = cameraSystem.getState();

    const activeGroupHtml =
      groupMembers.length === 0
        ? '<small style="color:#94a3b8;">Encara no vas en grup. Obre els <b>Missatges del Telèfon (T)</b> per veure on es troben els altres fotògrafs i anar-hi caminant o amb el Carrilet.</small>'
        : groupMembers
            .map(
              (m) => `
              <div style="margin:4px 0;padding:7px;background:rgba(245,158,11,0.14);border:1px solid rgba(245,158,11,0.35);border-radius:8px;">
                <div style="display:flex;justify-content:space-between;align-items:center;">
                  <div>
                    <strong>📷 ${m.alias}</strong> <small>(${m.lens}${m.lentOutToPlayer ? ' · lent teva' : ''})</small><br/>
                    <small style="color:#fde68a;">${m.lentOutToPlayer ? `T’ha prestat el seu ${m.originalLens}` : m.specialty}</small>
                  </div>
                  <button data-group-leave="${m.id}" style="font-size:11px;padding:3px 7px;">Separar-se</button>
                </div>
                <div style="margin-top:6px;">
                  <button data-swap-lens="${m.id}" style="width:100%;font-size:11px;padding:4px 8px;background:${m.lentOutToPlayer ? '#b45309' : '#0284c7'};">
                    ${m.lentOutToPlayer ? `↩️ Retornar objectiu (${m.originalLens})` : `🔄 Intercanviar objectiu (provar ${m.lens})`}
                  </button>
                </div>
              </div>
            `
            )
            .join('');

    const nearbyHtml = bots
      .filter((b) => !b.inGroup)
      .map((b) => {
        const nearest = carrilet.getNearestStop(player.position);
        const canJoin = b.distanceToPlayerM <= 30;
        return `
          <div style="margin:6px 0;padding:8px;background:rgba(255,255,255,0.05);border:1px solid rgba(255,255,255,0.1);border-radius:8px;">
            <div style="display:flex;justify-content:space-between;align-items:center;">
              <strong>${b.alias}</strong>
              <span style="font-size:11px;color:#7dd3fc;">${b.distanceToPlayerM} m</span>
            </div>
            <small style="color:#cbd5e1;display:block;margin:2px 0;">
              ${b.cameraTier} (${b.lens}) · ${b.specialty}
            </small>
            <small style="color:#94a3b8;display:block;margin-bottom:5px;">
              📍 Ara a: ${b.currentAreaName}
            </small>
            <div style="display:flex;gap:6px;">
              <button data-group-join="${b.id}" ${canJoin ? '' : 'disabled'} style="font-size:11px;padding:3px 8px;background:#0284c7;">
                ${canJoin ? '🤝 Unir-se aquí' : 'Apropa’t (< 30 m)'}
              </button>
              <button data-open-msg="${b.id}" style="font-size:11px;padding:3px 8px;">💬 Missatge al mòbil</button>
            </div>
            <small style="display:none;">${nearest.stop.name}</small>
          </div>
        `;
      })
      .join('');

    groupPanel.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
        <strong>👥 Sortides en Grup (${groupMembers.length}/4)</strong>
        <span style="font-size:11px;color:#fbbf24;">+12 punts/company · +30 punts Foto Grup</span>
      </div>
      ${
        camState.borrowedLens
          ? `<div style="margin-bottom:8px;padding:6px;background:rgba(56,189,248,0.16);border-radius:6px;color:#bae6fd;"><small>🔄 Portes un objectiu prestat del grup: <b>${camState.borrowedLens}</b> (es retornarà en separar-te).</small></div>`
          : ''
      }
      ${lastGroupNotice ? `<div style="margin-bottom:8px;padding:6px;background:rgba(16,185,129,0.16);border-radius:6px;color:#a7f3d0;"><small>${lastGroupNotice}</small></div>` : ''}
      <div style="margin-bottom:10px;padding:8px;background:rgba(255,255,255,0.06);border-radius:8px;">
        <strong>El teu Grup actual:</strong>
        <div style="margin-top:4px;">${activeGroupHtml}</div>
        <div style="display:flex;gap:6px;margin-top:8px;">
          <button id="btn-pose-group" ${groupMembers.length === 0 ? 'disabled' : ''} style="flex:1;background:#d97706;border-color:#fbbf24;color:#0f172a;font-weight:700;">
            📸 Alinear per Foto de Grup
          </button>
          <button id="btn-leave-all-group" ${groupMembers.length === 0 ? 'disabled' : ''} style="font-size:11px;padding:4px 8px;">
            🚪 Separar-se
          </button>
        </div>
      </div>
      <strong>Altres jugadors a Calella:</strong>
      <div class="ffc-cols">
        ${nearbyHtml}
      </div>
    `;

    groupPanel.querySelector('#btn-pose-group')?.addEventListener('click', () => {
      const res = multiplayerBots.poseGroupForPhoto(player.position, engine.camera.rotation.y);
      lastGroupNotice = res.message;
      renderGroupPanel();
    });

    groupPanel.querySelector('#btn-leave-all-group')?.addEventListener('click', () => {
      const res = multiplayerBots.leaveAllGroup();
      if (res.returnedBorrowedLens) {
        cameraSystem.setBorrowedLens(null, playerProfile);
      }
      lastGroupNotice = res.message;
      renderGroupPanel();
      syncUi();
    });

    groupPanel.querySelectorAll<HTMLButtonElement>('[data-swap-lens]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const currentLens = cameraSystem.getState().activeLens;
        const res = multiplayerBots.swapLensWithBot(btn.dataset.swapLens!, currentLens);
        if (res.ok) {
          cameraSystem.setBorrowedLens(res.borrowedLens, playerProfile);
        }
        lastGroupNotice = res.message;
        renderGroupPanel();
        syncUi();
      });
    });

    groupPanel.querySelectorAll<HTMLButtonElement>('[data-group-join]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const res = multiplayerBots.joinGroupAtMeetup(btn.dataset.groupJoin!, player.position);
        lastGroupNotice = res.message;
        renderGroupPanel();
        syncUi();
      });
    });

    groupPanel.querySelectorAll<HTMLButtonElement>('[data-group-leave]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const res = multiplayerBots.removeFromGroup(btn.dataset.groupLeave!);
        if (res.returnedBorrowedLens) {
          cameraSystem.setBorrowedLens(null, playerProfile);
        }
        lastGroupNotice = res.message;
        renderGroupPanel();
        syncUi();
      });
    });

    groupPanel.querySelectorAll<HTMLButtonElement>('[data-open-msg]').forEach((btn) => {
      btn.addEventListener('click', () => {
        screens.open('messages', true);
      });
    });
  };

  const renderEventsPanel = () => {
    const env = environment.getState();
    const events = livingEvents.getEvents();

    const monthButtons = (Object.keys(SEASON_MONTHS) as SeasonType[])
      .map(
        (s) => `
          <div class="month-season" role="group" aria-label="${SEASON_LABELS[s]}">
            <small>${SEASON_LABELS[s]}</small>
            ${SEASON_MONTHS[s]
              .map((m) => `<button data-month="${m}" class="${env.month === m ? 'is-active' : ''}">${monthLabel(m)}</button>`)
              .join('')}
          </div>`
      )
      .join('');

    const timeButtons = (['dia', 'capvespre', 'nit'] as TimeOfDay[])
      .map(
        (t) =>
          `<button data-time="${t}" class="${env.timeOfDay === t ? 'is-active' : ''}" style="flex:1;">${TIME_LABELS[t]}</button>`
      )
      .join('');

    const weatherButtons = (
      ['assolellat', 'nuvol', 'plujos', 'temporal_llevant', 'boira_matinal'] as WeatherType[]
    )
      .map(
        (w) =>
          `<button data-weather="${w}" class="${env.weather === w ? 'is-active' : ''}" style="margin:2px;">${WEATHER_LABELS[w]}</button>`
      )
      .join('');

    const eventsListHtml = events
      .map(
        (ev) => `
          <div style="margin:6px 0;padding:8px;border-radius:8px;background:${ev.active ? 'rgba(16,185,129,0.14)' : 'rgba(255,255,255,0.05)'};border:1px solid ${ev.active ? 'rgba(16,185,129,0.4)' : 'rgba(255,255,255,0.1)'};">
            <div style="display:flex;justify-content:space-between;align-items:center;">
              <strong>${LIVING_LABELS[ev.id]}</strong>
              <span style="font-size:11px;color:${ev.active ? '#6ee7b7' : '#94a3b8'};">${ev.active ? '● Actiu ara' : '○ Inactiu'}</span>
            </div>
            <small style="color:#cbd5e1;display:block;margin:3px 0;">${ev.description}</small>
            <small style="color:#fde68a;display:block;margin-bottom:5px;">💡 ${ev.recommendedTip}</small>
            <div style="display:flex;gap:6px;">
              <button data-toggle-ev="${ev.id}" style="font-size:11px;padding:3px 8px;">${ev.active ? 'Amagar' : 'Activar ara'}</button>
              <button data-goto-ev="${ev.id}" style="font-size:11px;padding:3px 8px;background:#0284c7;">🚌 Parada Carrilet</button>
            </div>
          </div>
        `
      )
      .join('');

    const colorButtons = (
      [
        ['whole', 'Tota a color'],
        ['photographed', 'Només els llocs fotografiats'],
      ] as [CityColor, string][]
    )
      .map(
        ([id, label]) =>
          `<button data-city-color="${id}" class="${cityColor === id ? 'is-active' : ''}" aria-pressed="${cityColor === id}" style="flex:1;">${label}</button>`
      )
      .join('');

    eventsPanel.innerHTML = `
      <div style="margin-bottom:8px;">
        <small style="color:#94a3b8;">Color de la ciutat (les fotos fetes no es perden en canviar-ho):</small>
        <div style="display:flex;gap:4px;margin-top:4px;">${colorButtons}</div>
      </div>
      <div style="margin-bottom:8px;">
        <small style="color:#94a3b8;">Mes de l'any (canvia el temps, els arbres i les festes):</small>
        <div class="month-picker">
          <button data-month="auto" class="${env.isCalendarMonth ? 'is-active' : ''}">📅 Segons el calendari (${MONTH_NAMES[calendarMonth()]})</button>
          ${monthButtons}
        </div>
      </div>
      <div style="margin-bottom:8px;">
        <small style="color:#94a3b8;">Franja horària:</small>
        <div style="display:flex;gap:4px;margin-top:4px;">${timeButtons}</div>
      </div>
      <div style="margin-bottom:10px;">
        <small style="color:#94a3b8;">Fenomen meteorològic (Onatge: ${env.waveHeightM.toFixed(1)} m):</small><br/>
        <div style="margin-top:4px;">${weatherButtons}</div>
      </div>
      <strong>📸 Esdeveniments i Fauna Fotografiables:</strong>
      <div class="ffc-cols">
        ${eventsListHtml}
      </div>
      <div class="game-links">
        <button type="button" data-replay-story>Llegir la història</button>
        <a href="${LITE_URL}" target="_blank" rel="noopener">Versió lite, recomanada al mòbil</a>
        <span>${GAME_EDITION_TEXT}</span>
      </div>
    `;
    eventsPanel.querySelector('[data-replay-story]')!.addEventListener('click', () => void replayStory());

    eventsPanel.querySelectorAll<HTMLButtonElement>('[data-city-color]').forEach((btn) => {
      btn.addEventListener('click', () => {
        cityColor = btn.dataset.cityColor as CityColor;
        saveCityColor(cityColor);
        colorProgress.setWholeCity(cityColor === 'whole');
        renderEventsPanel();
      });
    });

    eventsPanel.querySelectorAll<HTMLButtonElement>('[data-month]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const isAuto = btn.dataset.month === 'auto';
        if (!isAuto) environment.setAutoCycle(false);
        environment.setMonth(isAuto ? null : (Number(btn.dataset.month) as Month));
        renderEventsPanel();
        syncUi();
      });
    });

    eventsPanel.querySelectorAll<HTMLButtonElement>('[data-time]').forEach((btn) => {
      btn.addEventListener('click', () => {
        environment.setAutoCycle(false);
        environment.setTimeOfDay(btn.dataset.time as TimeOfDay);
        renderEventsPanel();
        syncUi();
      });
    });

    eventsPanel.querySelectorAll<HTMLButtonElement>('[data-weather]').forEach((btn) => {
      btn.addEventListener('click', () => {
        environment.setAutoCycle(false);
        environment.setWeather(btn.dataset.weather as WeatherType);
        renderEventsPanel();
        syncUi();
      });
    });

    eventsPanel.querySelectorAll<HTMLButtonElement>('[data-toggle-ev]').forEach((btn) => {
      btn.addEventListener('click', () => {
        livingEvents.forceToggleEvent(btn.dataset.toggleEv as LivingSubjectType);
        renderEventsPanel();
      });
    });

    eventsPanel.querySelectorAll<HTMLButtonElement>('[data-goto-ev]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const ev = livingEvents.getEvents().find((x) => x.id === btn.dataset.gotoEv);
        if (!ev) return;
        if (!ev.active) livingEvents.forceToggleEvent(ev.id);
        const nearest = carrilet.getNearestStop(ev.worldPosition);
        lastCarriletNotice = `Per veure ${LIVING_LABELS[ev.id]}, agafa el Carrilet fins a: ${nearest.stop.name} (a ${nearest.distanceM} m de l’esdeveniment).`;
        screens.open('carrilet', true);
      });
    });
  };

  const renderCommunityCardsHtml = (prefix: string, entries: CommunityPhotoEntry[]): string => {
    if (entries.length === 0) {
      return '<p class="page-note">Encara no hi ha cap foto. Fes-ne una amb el Modo Foto i sortirà aquí.</p>';
    }
    return entries
      .map((entry) => {
        const starButtons = entry.isOwnPhoto
          ? entry.ownStatus === 'pendent'
            ? '<small style="color:#fbbf24;">📥 Pendent d’entregar a Foto-Film Calella</small>'
            : '<small style="color:#94a3b8;">✅ Entregada · pendent de vots d’altres</small>'
          : [1, 2, 3, 4, 5]
              .map((star) => {
                const selected = entry.myVote === star;
                return `<button data-rate-prefix="${prefix}" data-photo-id="${entry.id}" data-stars="${star}" style="padding:3px 7px;${selected ? 'background:#f59e0b;color:#0f172a;font-weight:700;' : ''}" ${entry.myVote !== undefined ? 'disabled' : ''}>${star}★</button>`;
              })
              .join(' ');

        const coordText = `${entry.geoCoord.lat.toFixed(5)}, ${entry.geoCoord.lon.toFixed(5)}`;
        const subjectLine = entry.subjectGeoCoord
          ? `<br/>🎯 Motiu: ${entry.subjectGeoCoord.lat.toFixed(5)}, ${entry.subjectGeoCoord.lon.toFixed(5)}`
          : '';
        const subjectLink = entry.subjectOsmUrl
          ? `<a href="${entry.subjectOsmUrl}" target="_blank" rel="noopener noreferrer" style="color:#fbbf24;font-size:12px;text-decoration:none;border:1px solid rgba(251,191,36,0.45);border-radius:6px;padding:3px 7px;">🎯 Motiu a OSM</a>`
          : '';
        const subjectsTag =
          entry.livingSubjects && entry.livingSubjects.length > 0
            ? `<div style="margin-bottom:4px;color:#6ee7b7;font-size:11px;">${entry.livingSubjects.map((s) => LIVING_LABELS[s]).join(' · ')}</div>`
            : '';

        return `
          <div style="margin:8px 0;padding:8px;background:rgba(255,255,255,0.06);border:1px solid rgba(255,255,255,0.12);border-radius:10px;">
            <img src="${entry.dataUrl}" alt="${entry.locationName}" style="width:100%;height:130px;object-fit:cover;border-radius:6px;margin-bottom:6px;" />
            <div style="display:flex;justify-content:space-between;align-items:center;">
              <strong>${entry.locationName}</strong>
              <span style="color:#fbbf24;">★ ${entry.starsAvg.toFixed(1)} (${entry.votesCount})</span>
            </div>
            ${subjectsTag}
            <small style="color:#cbd5e1;display:block;margin:2px 0;">
              ${entry.authorAlias} · ${entry.lens} · ${entry.shutterLabel} · ${entry.apertureLabel} · ISO ${entry.iso}
            </small>
            <small style="color:#7dd3fc;display:block;margin-bottom:6px;">
              📍 Presa des de: ${coordText}${subjectLine}
            </small>
            <div style="display:flex;gap:6px;margin-bottom:6px;flex-wrap:wrap;">
              <a href="${entry.osmUrl}" target="_blank" rel="noopener noreferrer" style="color:#38bdf8;font-size:12px;text-decoration:none;border:1px solid rgba(56,189,248,0.45);border-radius:6px;padding:3px 7px;">
                🗺️ ${entry.subjectOsmUrl ? 'Des d’on a OSM' : 'Obrir a OpenStreetMap'}
              </a>
              ${subjectLink}
              <button data-focus-osm="${entry.id}" style="font-size:12px;padding:3px 7px;">
                📍 Veure al Mapa
              </button>
            </div>
            <div style="display:flex;gap:4px;flex-wrap:wrap;align-items:center;">
              ${starButtons}
            </div>
          </div>
        `;
      })
      .join('');
  };

  const bindCommunityInteractions = (container: HTMLElement, prefix: string, onUpdated: () => void) => {
    container
      .querySelectorAll<HTMLButtonElement>(`[data-rate-prefix="${prefix}"]`)
      .forEach((btn) => {
        btn.addEventListener('click', () => {
          const photoId = btn.dataset.photoId!;
          const stars = Number(btn.dataset.stars) as 1 | 2 | 3 | 4 | 5;
          const res = communityGallery.ratePhoto(photoId, stars, playerProfile);
          lastCommunityNotice = res.message;
          onUpdated();
          syncUi();
        });
      });

    container.querySelectorAll<HTMLButtonElement>('[data-focus-osm]').forEach((btn) => {
      btn.addEventListener('click', () => {
        photoMap.selectedId = btn.dataset.focusOsm!;
        screens.open('phone', true);
      });
    });
  };

  // Inclou també les fotos pendents d'entregar
  const getMapEntries = (): CommunityPhotoEntry[] => [...getOwnEntries(), ...communityGallery.getOtherPlayersEntries()];
  const photoThumbs = new PhotoThumbs((id) => {
    for (const e of getMapEntries()) {
      if (e.id === id) return e.dataUrl;
      if (retouchedThumb(e.id) === id) return e.retouchUrl;
    }
    return undefined;
  });
  const photoEditor = new Lazy(async () => (await import('./gallery/PhotoEditor')).PhotoEditor, 'l’editor de fotos');
  const photoMap = new PhotoMapPage({
    thumbs: photoThumbs,
    getEntries: getMapEntries,
    getPlayer: () => player.position,
    toLocal: (geo) => loader.latLonToLocal(geo.lat, geo.lon, 0),
    toGeo: (p) => loader.localToLatLon(p.x, p.z),
    osmUrl: (geo) => loader.buildOpenStreetMapUrl(geo.lat, geo.lon),
    drawMap: (canvas, x, z, scale) => hud.drawMapInto(canvas, x, z, scale),
    nearestStopName: (geo) => carrilet.getNearestStopToLatLon(geo.lat, geo.lon).stop.name,
    openCarrilet: () => screens.open('carrilet', true),
  });
  const photoGallery: PhotoGallery = new PhotoGallery({
    thumbs: photoThumbs,
    getEntries: getOwnEntries,
    showOnMap: (id) => {
      photoMap.selectedId = id;
      screens.open('phone', true);
    },
    onStepChange: () => screens.refresh(),
    retouches,
    openEditor: (root, options, isWanted) =>
      photoEditor.with((Editor) => {
        Editor.open(root, options, isWanted).then(
          (editor) => editor && photoGallery.editorOpened(),
          () => hud.toast('No s’ha pogut obrir aquesta foto per retocar-la')
        );
      }),
    notify: (text) => hud.toast(text),
  });

  const renderMobileWebPanel = () => {
    if (activeMobileTab === 'map') {
      photoMap.render(mobileWebPanel);
    } else if (activeMobileTab === 'messages') {
      const messages = multiplayerBots.getMeetupMessages(player.position);
      const msgsHtml = messages
        .map((m) => {
          const nearestStop = carrilet.getNearestStopToLatLon(m.meetingLat, m.meetingLon);
          return `
            <div style="margin:8px 0;padding:8px;border-radius:10px;background:${m.inGroup ? 'rgba(16,185,129,0.14)' : 'rgba(255,255,255,0.06)'};border:1px solid ${m.inGroup ? 'rgba(16,185,129,0.4)' : 'rgba(255,255,255,0.14)'};">
              <div style="display:flex;justify-content:space-between;align-items:center;">
                <strong>💬 ${m.senderAlias}</strong>
                <small style="color:#7dd3fc;">${m.distanceToPlayerM} m</small>
              </div>
              <p style="margin:4px 0;color:#e2e8f0;font-size:12px;">${m.text}</p>
              <small style="color:#fde68a;display:block;margin-bottom:6px;">
                📍 Punt de trobada: <b>${m.meetingAreaName}</b><br/>
                🚌 Parada Carrilet propera: <b>${nearestStop.stop.name}</b>
              </small>
              ${
                m.inGroup
                  ? '<small style="color:#6ee7b7;">✅ Ja aneu junts en grup!</small>'
                  : `<button data-msg-join="${m.botId}" ${m.canJoinHere ? '' : 'disabled'} style="width:100%;font-size:12px;padding:5px;background:#0284c7;">
                      ${m.canJoinHere ? '🤝 Iniciar sortida en grup aquí' : `Ves fins a ${m.meetingAreaName} (< 30 m) per començar`}
                    </button>`
              }
            </div>
          `;
        })
        .join('');

      mobileWebPanel.innerHTML = `
        <small style="color:#94a3b8;display:block;margin-bottom:6px;">
          Les trobades grupals comencen quan arribes caminant o en Carrilet al punt indicat. En grup podreu intercanviar objectius!
        </small>
        ${lastGroupNotice ? `<div style="margin-bottom:6px;padding:6px;background:rgba(16,185,129,0.16);border-radius:6px;color:#a7f3d0;"><small>${lastGroupNotice}</small></div>` : ''}
        ${msgsHtml}
      `;

      mobileWebPanel.querySelectorAll<HTMLButtonElement>('[data-msg-join]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const res = multiplayerBots.joinGroupAtMeetup(btn.dataset.msgJoin!, player.position);
          lastGroupNotice = res.message;
          renderMobileWebPanel();
          if (groupPanel.style.display === 'block') renderGroupPanel();
          syncUi();
        });
      });
    } else if (activeMobileTab === 'music') {
      mobileWebPanel.innerHTML = '';
      const mp = musicPlayer.current;
      const redrawIfStillHere = () => {
        if (activeMobileTab === 'music' && mobileWebPanel.style.display === 'block') renderMobileWebPanel();
      };
      if (mp) mp.renderInto(mobileWebPanel);
      else if (musicPlayer.lastError && !musicRetrying) {
        // No s'ha pogut baixar l'app: ho diem i deixem tornar-ho a provar o recarregar
        mobileWebPanel.insertAdjacentHTML(
          'beforeend',
          `<div data-lazy-error style="margin:14px 4px;line-height:1.45;">
            <p style="margin:0 0 8px;">No s’ha pogut obrir l’app de música.</p>
            <p style="margin:0 0 10px;opacity:.75;font-size:12px;">Pot ser que s’hagi publicat una versió nova del joc. Recarregar la pàgina ho arregla; el progrés i les fotos queden desats.</p>
            <button type="button" data-act="music-retry" style="margin-right:6px;">Tornar-ho a provar</button>
            <button type="button" data-act="reload">Recarregar la pàgina</button>
          </div>`
        );
        mobileWebPanel.querySelector('[data-act="music-retry"]')?.addEventListener('click', () => {
          musicRetrying = true;
          renderMobileWebPanel();
        });
        mobileWebPanel.querySelector('[data-act="reload"]')?.addEventListener('click', () => location.reload());
      } else {
        musicRetrying = false;
        mobileWebPanel.insertAdjacentHTML('beforeend', '<p style="opacity:.7;margin:14px 4px">Obrint l’app de música…</p>');
        // Quan arriba el mòdul (o falla), redibuixem només si el jugador encara és a la pestanya
        musicPlayer.with(redrawIfStillHere, redrawIfStillHere);
      }
    } else {
      photoGallery.render(mobileWebPanel);
    }
  };

  /** Peça que dona una pràctica: es posa sola si el jugador ho vol, menys els filtres, que canvien l'exposició. */
  const announceCourseReward = (exerciseId: number, alreadyOwned: readonly string[]): void => {
    const ex = COURSE_EXERCISES.find((e) => e.id === exerciseId);
    if (ex?.unlockCosmetic && !alreadyOwned.includes(ex.unlockCosmetic)) {
      announcePiece(ex.unlockCosmetic, getAutoEquip());
      player.setCharacterCustomization(playerProfile.character);
      cameraSystem.setGearCustomization(playerProfile.gear);
      customizationManager.save(playerProfile);
      characterSheet.current?.refresh();
    }
    if (ex?.unlockFilter && !alreadyOwned.includes(ex.unlockFilter)) announcePiece(ex.unlockFilter, false);
  };

  /** Botó de cobrar la pràctica del curs: només amb les fotos que la validen. */
  const bindCourseClaim = (root: HTMLElement, refresh: () => void) => {
    const btn = root.querySelector<HTMLButtonElement>('[data-course-claim]');
    btn?.addEventListener('click', () => {
      const id = Number(btn.dataset.courseClaim);
      const proof = course.getProof(id);
      const alreadyOwned = [...playerProfile.unlockedCosmetics];
      const res = hq.completeCourseExercise(id, playerProfile, proof);
      if (res.ok && proof) course.markUsed(proof);
      if (res.ok) announceCourseReward(id, alreadyOwned);
      hud.toast(res.message, { kind: res.ok ? 'points' : 'hint' });
      refresh();
      syncUi();
    });
  };

  const zonePlaces = (zone: ZoneId) => {
    const places = catalog.locations.filter((l) => !l.isHQ && zoneOf(l.id) === zone);
    return { done: places.filter((l) => photographedLocationIds.has(l.id)).length, total: places.length };
  };

  const renderCoursePanel = () => {
    const courseListHtml = COURSE_EXERCISES.map((ex) => {
      const done = playerProfile.completedCourseExercises.includes(ex.id);
      return `
        <div style="padding:6px;margin:4px 0;border-radius:6px;background:${done ? 'rgba(34,197,94,0.14)' : 'rgba(255,255,255,0.05)'};border:1px solid ${done ? 'rgba(34,197,94,0.35)' : 'rgba(255,255,255,0.1)'};">
          <div style="display:flex;justify-content:space-between;">
            <strong>${done ? '✅' : '⬜'} #${ex.id} ${ex.title}</strong>
            <small style="color:#fbbf24;">${ex.rewardSummary}</small>
          </div>
          <small style="color:#cbd5e1;">${ex.objective}</small>
        </div>
      `;
    }).join('');

    coursePanel.innerHTML = `
      ${courseCardHtml(course)}
      <h3>Les 16 pràctiques i els seus premis</h3>
      <div class="ffc-cols">${courseListHtml}</div>
    `;
    bindCourseClaim(coursePanel, () => renderCoursePanel());
  };

  const renderNotebookPanel = () => {
    notebookPanel.innerHTML = missionListHtml(missions, {
      hasGear: hasMissionGear,
      placeName: (id) => shortName(catalog.locations.find((l) => l.id === id)?.name ?? id),
      zonePlaces,
      medalWhy: (mission) => missionMedalWhy(missions, mission),
    });
    bindMissionFolds(notebookPanel);

    notebookPanel.querySelectorAll<HTMLButtonElement>('[data-mission-accept]').forEach((btn) =>
      btn.addEventListener('click', () => {
        const mission = missions.accept(btn.dataset.missionAccept!);
        renderNotebookPanel();
        if (!mission) return;
        followMission();
        syncMissionReady();
        // Es torna al carrer: la targeta de dalt a l'esquerra ja diu què toca fer
        if (!tutorial.isActive()) screens.closeAll();
      })
    );
    notebookPanel.querySelectorAll<HTMLButtonElement>('[data-mission-map]').forEach((btn) =>
      btn.addEventListener('click', () => {
        followMission();
        if (!tutorial.isActive()) screens.open('map');
      })
    );
  };


  const archivistNote = (): string => {
    const bonus = ARCHIVIST_BONUS[skillLevel(playerProfile, 'arxiver')];
    return bonus > 0 ? ` · Arxiver (+${Math.round(bonus * 100)} %)` : '';
  };

  /**
   * En trepitjar la zona de l'Associació, les fotos es revelen i es lliuren soles (decisió de
   * l'usuari), com a màxim DELIVERY_LIMIT cada vegada. Espera un moment sense visor ni menús, perquè fent fotos allà mateix es puguin descartar.
   */
  let deliverWaitSec = 0;
  /** N'han quedat per a la pròxima entrega: no surten soles fins que el jugador se'n va i torna. */
  let waitForNextVisit = false;
  let progressionAccum = 0;
  let progressionReady = false;
  const updateProgression = (deltaSec: number): void => {
    if (!ownPhotosLoaded || startScreen.isOpen() || shop.isInside()) return;
    if (!progressionReady) {
      progressionReady = true;
      // Partides d'abans dels desafiaments: el que ja consta a l'Arxiu també compta
      if (progression.isNew) {
        progression.addPhotos(photoEvaluator.replayArchive(archive.getRecords()).map((r) => ({ photo: r.photo, verdict: r })));
      }
      // L'Arxiu no diu si hi havia gent; l'àlbum sí
      if (progression.lacksPeople) {
        progression.addOldPeople(album.getPhotos().filter((p) => !p.selfie && ['grup', 'model_retrat'].includes(p.personCategory)).length);
        progression.save();
      }
    }
    const motion = player.getMotionState();
    progression.addMotion({ x: player.position.x, z: player.position.z, mode: motion.mode, collisions: motion.collisions });
    progressionAccum += deltaSec;
    if (progressionAccum < PROGRESSION_CHECK_SEC) return;
    progressionAccum = 0;
    if (currentZoneId) progression.addVisit('landmarks', currentZoneId);
    const stopId = carrilet.getStatus(player.position).atStop?.id;
    if (stopId) progression.addVisit('stops', stopId);
    progression.save();
    if (!tutorial.isActive() && !cameraSystem.isViewfinderActive() && !screens.isOpen()) settleProgression();
  };
  const updateAutoDelivery = (deltaSec: number): void => {
    const blocked =
      !ownPhotosLoaded || tutorial.isActive() || startScreen.isOpen() || screenFade.isActive() || screens.isOpen() ||
      exitScreen.isOpen() || hud.isOverlayOpen() || cameraSystem.isViewfinderActive();
    const isAtOffice = office.getStatus(player.position, playerProfile).isAtOffice;
    if (!isAtOffice) waitForNextVisit = false;
    if (blocked || missions.getReadyToDeliver().length === 0 || !isAtOffice || (waitForNextVisit && !missions.hasMissionPhotos())) {
      deliverWaitSec = 0;
      return;
    }
    deliverWaitSec += deltaSec;
    if (deliverWaitSec < AUTO_DELIVERY_DELAY_SEC) return;
    deliverWaitSec = 0;
    missions.store.developRoll();
    deliverBatch('presencial', missions.getBatch());
  };

  /** Entrega unes fotos ja revelades i cobra la missió, si queda completa. Cert si s'han pogut entregar. */
  const deliverBatch = (method: 'presencial' | 'email', deliveredBatch: PhotoMetadata[]): boolean => {
    const env = environment.getState();
    const activeMission = missions.getActive();
    const assignment = activeMission ? missions.getAssignment(activeMission) : {};
    const res = office.deliverPendingPhotos(
      method,
      player.position,
      playerProfile,
      archive,
      photoEvaluator,
      npcCrowd,
      exhibitions,
      album,
      {
        isTrainPassing: env.isTrainPassing,
        isLighthouseBeamVisible: env.timeOfDay === 'nit' || env.timeOfDay === 'capvespre',
      },
      new Set(deliveredBatch.map((p) => p.id))
    );
    let missionNotice = '';
    if (res.ok) {
      const left = missions.getReadyToDeliver().length;
      if (deliveredBatch.length === DELIVERY_LIMIT && left > 0) {
        waitForNextVisit = true;
        const leftText = `de moment acceptem ${DELIVERY_LIMIT} fotos cada vegada: ${left === 1 ? 'te’n queda 1' : `te’n queden ${left}`} per a la pròxima.`;
        missionNotice = `<br/>Associació FFC: ${leftText}`;
        hud.toast(`Associació FFC: ${leftText}`, { kind: 'mission', strong: true });
      }
      const outcome = missions.deliver(assignment, deliveredBatch, new Map(res.results.map((r) => [r.photoId, r.techniqueScore])));
      if (outcome?.completed) {
        playerProfile.tickets += outcome.points;
        const { mission, medal, previousMedal } = outcome;
        const pointsNote = outcome.points > 0 ? `+${outcome.points} punts${outcome.extraMet && mission.chapter ? ' (extra inclòs)' : ''}` : '';
        // En repetir un encàrrec, la medalla que surt és la que es té: no baixa mai
        const isSameMedal = !!previousMedal && medal === previousMedal;
        const medalNote = medal ? (isSameMedal ? `Es manté la ${medalTitle(medal)}` : `${medalTitle(medal)}, ${missionMedalWhy(missions, mission)}`) : '';
        const detail = [medalNote, pointsNote].filter(Boolean).join(' · ');
        const nextChapter = mission.chapter ? missions.getNextChapter() : null;
        missionNotice += `<br/>Missió completada: «${mission.title}». ${detail}.`;
        if (!tutorial.isActive()) {
          hud.milestone({ kicker: 'Missió completada', title: outcome.mission.title, detail });
          if (nextChapter) hud.toast(`Missió principal ${nextChapter.chapter} oberta al Quadern: ${nextChapter.title}`, { kind: 'mission', strong: true });
        }
        if (waypoint && isMissionPlaceDone(outcome.mission, waypoint.id)) waypoint = null;
      } else if (outcome?.acceptedShots.length) {
        const n = outcome.acceptedShots.length;
        missionNotice += `<br/>Missió «${outcome.mission.title}»: ${n === 1 ? '1 foto acceptada' : `${n} fotos acceptades`}. Encara no és completa.`;
        if (!tutorial.isActive()) {
          const shots = missions.getShots(outcome.mission);
          hud.toast(`${outcome.mission.title}: ${shots.filter((s) => s.delivered).length} de ${shots.length} fotos lliurades`, { kind: 'mission' });
        }
      }
      if (!tutorial.isActive()) {
        const count = res.deliveredCount === 1 ? '1 foto lliurada' : `${res.deliveredCount} fotos lliurades`;
        hud.toast(`${count}: +${res.totalTicketsEarned} punts${archivistNote()}`, { kind: 'points' });
      }
      const byId = new Map(deliveredBatch.map((p) => [p.id, p]));
      const peopleBefore = progression.stats.people;
      const advanced = progression.addPhotos(
        res.results.flatMap((r) => {
          const photo = byId.get(r.photoId);
          return photo ? [{ photo, verdict: { isRepeat: r.isRepeat, isUnseen: r.isUnseen, mark: r.techniqueScore } }] : [];
        })
      );
      progression.save();
      if (!tutorial.isActive()) {
        // Només els que segueixen a mitges: els acabats ja tenen el seu avís
        const halfway = advanced.flatMap((c) => {
          const rank = c.ranks[progression.getDone(c.id)];
          const value = progression.getValue(c, progression.getDone(c.id));
          return value < rank.target ? [`${c.title} (${progressText(rank, value)})`] : [];
        });
        if (halfway.length) hud.toast(`${halfway.length > 1 ? 'Desafiaments' : 'Desafiament'}: ${halfway.join(', ')}`, { kind: 'mission' });
        settleProgression();
      }
      const people = progression.stats.people;
      const nextLevel = POPULARITY_LEVELS[popularityLevel(people) + 1];
      // Si ha pujat de nivell, ja ho diu el bàner
      if (!tutorial.isActive() && people > peopleBefore && nextLevel && popularityLevel(people) === popularityLevel(peopleBefore)) {
        hud.toast(`Popularitat: ${people} de ${nextLevel.photos} fotos a persones`, { kind: 'mission' });
      }
      const found = natureAlbum.register(deliveredBatch);
      if (found.fresh.length > 0) {
        playerProfile.tickets += found.points;
        const list = found.fresh.map((s) => s.name).join(', ');
        missionNotice += `<br/>Patrimoni Natural: ${list} (+${found.points} punts).`;
        if (!tutorial.isActive()) hud.toast(`Fitxa nova al Quadern: ${list} · +${found.points} punts`, { kind: 'points', strong: true });
      }
      for (const p of deliveredBatch) {
        communityGallery.publishOwnPhoto(p);
      }
      void savePendingPhotos();
    }
    lastOfficeNotice = res.message + missionNotice;
    lastDeliveryDetail = res.ok ? renderDeliveryBreakdown([...deliveredBatch].reverse(), res.results) : '';
    if (hqPanel.style.display === 'block') renderHqPanel();
    if (notebookPanel.style.display === 'block') renderNotebookPanel();
    if (mobileWebPanel.style.display === 'block') renderMobileWebPanel();
    syncUi();
    return res.ok;
  };

  const renderHqPanel = () => {
    const officeStatus = office.getStatus(player.position, playerProfile);

    if (activeHqTab === 'community') {
      hqPanel.innerHTML = [
        '<p class="page-note">Fotos d’altres fotògrafs de Calella. Cada vot que fas et dona 2 punts.</p>',
        lastCommunityNotice ? '<div class="office-notice">' + lastCommunityNotice + '</div>' : '',
        '<div class="photo-cards">' + renderCommunityCardsHtml('hq', communityGallery.getAllEntries()) + '</div>',
      ].join('');
      bindCommunityInteractions(hqPanel, 'hq', () => {
        renderHqPanel();
        if (mobileWebPanel.style.display === 'block') renderMobileWebPanel();
      });
    } else {
      const compButtons = COMPETITIONS.map((c) => {
        const disabled = c.membersOnly && !playerProfile.isMember ? 'disabled' : '';
        const active = activeCompetition === c.id ? 'is-active' : '';
        return '<button data-comp="' + c.id + '" ' + disabled + ' class="office-competition-btn ' + active + '">' +
          c.name + (c.membersOnly ? ' 🔒' : '') + '</button>';
      }).join('');

      const ownedEquipment = SHOP_CATALOG.filter((item) =>
        item.kind === 'camera'
          ? playerProfile.unlockedCameras.includes(item.targetId as (typeof playerProfile.unlockedCameras)[number])
          : playerProfile.unlockedLenses.includes(item.targetId as (typeof playerProfile.unlockedLenses)[number])
      ).length;
      const canBrowseCatalog = shop.isInside() || officeStatus.isAtOffice;

      const missionCount = splitMissions(missions);
      const randomLeagueTheme =
        SOCIAL_LEAGUE_THEMES[Math.floor(Math.random() * SOCIAL_LEAGUE_THEMES.length)];

      const deliverySection = darkroomHtml(
        missions,
        {
          atOffice: officeStatus.isAtOffice,
          emailUnlocked: officeStatus.emailUnlocked,
          distanceM: officeStatus.distanceToOfficeM,
          camera: cameraSystem.getState().activeCamera,
          notice: lastOfficeNotice,
          detailHtml: lastDeliveryDetail,
        },
        office.getPendingPhotos()
      );

      hqPanel.innerHTML = [
        '<div class="office-layout">',
        '<aside class="office-departments"><h3>DEPARTAMENTS</h3>',
        '<article class="office-department-card"><span>🧪</span><div><strong>Laboratori de Revelat</strong><small>Revelat químic i gestió de negatius</small></div></article>',
        '<article class="office-department-card"><span>🏛️</span><div><strong>Arxiu Patrimonial</strong><small>Col·lecció històrica de Calella</small><em>' + photographedLocationIds.size + '/' + catalog.locations.length + ' llocs fotografiats</em></div></article>',
        '<article class="office-department-card is-link is-active" data-hq-missions role="button" tabindex="0"><span>📋</span><div><strong>Encàrrecs</strong><small>Obre la llista al Quadern</small><em>' + missionCount.open.length + ' per fer · ' + missionCount.done.length + (missionCount.done.length === 1 ? ' fet' : ' fets') + '</em></div></article>',
        '<button id="btn-toggle-member" class="office-member-action">' + (playerProfile.isMember ? '🪪 Carnet actiu · Soci/a' : '🪪 Fer-se soci/a') + '</button>',
        '</aside>',
        '<section class="office-contracts"><div class="office-section-head"><div><h3>ENCÀRRECS I CONTRACTES DE PATRIMONI</h3><p>Completa els objectius fotogràfics i cobra les recompenses.</p></div><span class="office-section-kicker">PATRIMONI</span></div>',
        deliverySection,
        '<div class="office-contract-panel"><div class="office-contract-toolbar"><strong>Certamen actiu</strong><div>' + compButtons + '</div></div>',
        (playerProfile.isMember && activeCompetition === 'lliga_social'
          ? '<div class="office-notice">Tema Lliga Social: <b>' + randomLeagueTheme.title + '</b> — ' + randomLeagueTheme.rule + '</div>'
          : ''),
        skillShopHtml(playerProfile, canBrowseCatalog) + '</div>',
        '</section>',
        '<aside class="office-summary"><h3>RESUM I OPERACIONS</h3>',
        '<div class="office-summary-card"><strong>📥 PER ENTREGAR</strong><b>' + officeStatus.pendingCount + (officeStatus.pendingCount === 1 ? ' foto' : ' fotos') + '</b><small>Revela-les, tria les bones i entrega-les.</small></div>',
        '<div class="office-summary-card"><strong>📸 PROGRÉS FOTOGRÀFIC</strong><b>' + playerProfile.deliveredPhotosCount + ' fotos entregades</b><small>' + playerProfile.badges.length + ' insígnies · ' + ownedEquipment + '/' + SHOP_CATALOG.length + ' equip</small>' +
          (playerProfile.badges.length ? '<small>' + playerProfile.badges.flatMap((b) => badgeInfo(b)?.name ?? []).join(' · ') + '</small>' : '') + '</div>',
        '</aside></div>',
      ].join('');

      bindDarkroom(hqPanel, missions, {
        onDevelop: () => {
          const n = missions.store.developRoll();
          lastOfficeNotice = `${n === 1 ? '1 foto revelada' : `${n} fotos revelades`}. Tria quines entregues.`;
          lastDeliveryDetail = '';
          renderHqPanel();
          syncUi();
        },
        onDiscard: (id) => {
          office.removePendingPhoto(id);
          void retouches.set(id, null);
          missions.store.removeFromRoll(id);
          contactStrip?.querySelector(`[data-photo-id="${id}"]`)?.remove();
          void savePendingPhotos();
          syncUi();
        },
        onDeliver: (method) => void deliverBatch(method, missions.getBatch()),
        refresh: () => renderHqPanel(),
      });

      hqPanel.querySelector('#btn-toggle-member')?.addEventListener('click', () => {
        hq.toggleMembership(playerProfile);
        renderHqPanel();
      });

      hqPanel.querySelectorAll<HTMLButtonElement>('[data-comp]').forEach((btn) => {
        btn.addEventListener('click', () => {
          activeCompetition = btn.dataset.comp as CompetitionType;
          renderHqPanel();
        });
      });

      hqPanel.querySelectorAll<HTMLButtonElement>('[data-skill-up]').forEach((btn) =>
        btn.addEventListener('click', () => {
          const res = upgradeSkill(playerProfile, btn.dataset.skillUp as SkillId);
          hud.toast(res.message, { kind: res.ok ? 'skill' : 'hint' });
          renderHqPanel();
          syncUi();
        })
      );
    }
  };

  // ---------------------------------------------------------------- Pantalles i barra comuna
  /** Obre una pantalla de càrrega diferida, si el jugador encara la vol quan acaba de baixar. */
  const openLazy = <T,>(id: string, lazy: Lazy<T>, fn: (v: T) => void): void | Promise<void> => {
    if (lazy.current) return fn(lazy.current);
    return new Promise((resolve) =>
      lazy.with(
        (v) => {
          if (screens.isWanted(id)) fn(v);
          resolve();
        },
        () => resolve()
      )
    );
  };
  /** Un panell lateral: es mostra i es pinta en obrir-lo. */
  const panelScreen = (panel: HTMLElement, render: () => void) => ({
    panel: true,
    open: () => {
      panel.style.display = 'block';
      panel.scrollTop = 0;
      render();
    },
    close: () => {
      panel.style.display = 'none';
    },
    isOpen: () => panel.style.display === 'block',
  });
  let guideTarget: string | undefined;
  /** Una de les vistes d'un panell que en té unes quantes. */
  const viewScreen = <T,>(panel: HTMLElement, surface: string, view: T, get: () => T, set: (v: T) => void, render: () => void) => {
    const base = panelScreen(panel, render);
    return {
      ...base,
      surface,
      open: () => {
        set(view);
        base.open();
      },
      isOpen: () => base.isOpen() && get() === view,
    };
  };
  const phoneScreen = (view: typeof activeMobileTab) =>
    viewScreen(mobileWebPanel, 'phone', view, () => activeMobileTab, (v) => (activeMobileTab = v), () => renderMobileWebPanel());
  const hqScreen = (view: typeof activeHqTab) =>
    viewScreen(hqPanel, 'hq', view, () => activeHqTab, (v) => (activeHqTab = v), () => renderHqPanel());
  const avatarScreen = (id: string, tab: SheetTab) => ({
    id,
    surface: 'avatar',
    open: () => openLazy(id, characterSheet, (sheet) => sheet.open(tab)),
    close: () => characterSheet.current?.close(),
    isOpen: () => characterSheet.current?.getOpenTab() === tab,
  });
  // On surt cada una i com es diu: src/ui/menuTree.ts
  screens.register([
    { id: 'menu', open: () => hud.toggleMenu(true), close: () => hud.toggleMenu(false), isOpen: () => hud.isMenuOpen() },
    { id: 'tutorial', ...panelScreen(tutorialPanel, () => renderTutorialPanel()) },
    { id: 'map', open: () => hud.toggleMap(true), close: () => hud.toggleMap(false), isOpen: () => hud.isMapOpen() },
    {
      id: 'guide',
      open: () =>
        openLazy('guide', fieldGuide, (g) => {
          g.toggle(true, guideTarget);
          guideTarget = undefined;
        }),
      close: () => fieldGuide.current?.toggle(false),
      isOpen: () => fieldGuide.current?.isOpen() ?? false,
    },
    { id: 'mobility', open: () => mobilityPicker.toggle(true), close: () => mobilityPicker.toggle(false), isOpen: () => mobilityPicker.isOpen() },
    { id: 'carrilet', ...panelScreen(carriletPanel, () => renderCarriletPanel()) },
    { id: 'notebook', ...panelScreen(notebookPanel, () => renderNotebookPanel()) },
    { id: 'course', ...panelScreen(coursePanel, () => renderCoursePanel()) },
    { id: 'progress', ...panelScreen(progressPanel, () => renderProgressPanel()) },
    { id: 'medals', ...panelScreen(medalsPanel, () => (medalsPanel.innerHTML = medalsHtml(medalSources()))) },
    { id: 'stats', ...panelScreen(statsPanel, () => renderStatsPanel()) },
    { id: 'nature', ...panelScreen(naturePanel, () => renderNaturePanel()) },
    avatarScreen('character', 'aparenca'),
    avatarScreen('gear', 'equip'),
    avatarScreen('skills', 'habilitats'),
    {
      id: 'workshop',
      open: () => openLazy('workshop', cameraWorkshop, (w) => w.open()),
      close: () => cameraWorkshop.current?.close(),
      isOpen: () => cameraWorkshop.current?.isVisible() ?? false,
    },
    { id: 'hq', ...hqScreen('office') },
    {
      id: 'catalog',
      open: () => {
        if (shop.isCatalogReady()) return shop.openCatalog();
        return shop
          .loadModules()
          .catch(() => undefined)
          .then(() => {
            if (screens.isWanted('catalog')) shop.openCatalog();
          });
      },
      close: () => shop.closeCatalog(),
      isOpen: () => shop.isCatalogOpen(),
    },
    { id: 'community', ...hqScreen('community') },
    { id: 'phone', ...phoneScreen('map') },
    {
      id: 'mine',
      ...phoneScreen('mine'),
      close: () => {
        mobileWebPanel.style.display = 'none';
        photoGallery.reset();
      },
      step: { isOpen: () => photoGallery.isPhotoOpen(), close: () => photoGallery.closePhoto() },
    },
    { id: 'messages', ...phoneScreen('messages') },
    { id: 'group', ...panelScreen(groupPanel, () => renderGroupPanel()) },
    { id: 'music', ...phoneScreen('music') },
    { id: 'settings', ...panelScreen(eventsPanel, () => renderEventsPanel()) },
    { id: 'sound', panel: true, open: () => soundPanel.toggle(true), close: () => soundPanel.toggle(false), isOpen: () => soundPanel.isOpen() },
  ]);

  toggleCustomBtn.addEventListener('click', () => screens.toggle('character'));
  toggleNotebookBtn.addEventListener('click', () => screens.toggle('notebook'));
  toggleCarriletBtn.addEventListener('click', () => screens.toggle('carrilet'));
  toggleGroupBtn.addEventListener('click', () => screens.toggle('group'));
  toggleMobileWebBtn.addEventListener('click', () => screens.toggle('phone'));
  toggleHqBtn.addEventListener('click', () => screens.toggle('hq'));

  /** F: entra o surt del Modo Foto; si hi ha cap pantalla oberta, primer es tanca. */
  const togglePhotoMode = (): void => {
    if (!cameraSystem.isViewfinderActive() && !tutorial.allows('photo')) return;
    screens.closeAll();
    // Recordatori en obrir el visor: què fan el botó dret i la rodeta.
    if (cameraSystem.toggleCamera() && !touchMode) showCameraMode(true);
  };

  // H: entregar les fotos al taulell (Associació FFC). Si la càmera és muntada, primer es desmunta.
  const deliverPhotos = () => {
    if (!screens.isOpen() && !tutorial.allows('hq')) return;
    if (cameraSystem.isViewfinderActive()) {
      cameraSystem.unmountCamera();
      screens.open('hq');
      return;
    }
    screens.toggle('hq');
  };

  // Estat del HUD (ubicació, hora/clima, punts i objectiu)
  const syncMissionPlaces = (): void => {
    const mission = missions.getActive();
    missionPlaces = mission ? missions.getOpenPlaceIds(mission) : new Set();
  };
  const syncHud = () => {
    syncMissionPlaces();
    const state = cameraSystem.getState();
    const env = environment.getState();
    const officeStatus = office.getStatus(player.position, playerProfile);
    const nearPoi = mapData.nearestPoi(player.position.x, player.position.z, 70);
    const street = mapData.nearestStreet(player.position.x, player.position.z, 30);
    const placeName = shop.isInside()
      ? 'Associació FFC'
      : state.targetedLocation?.name ?? nearPoi?.name ?? street ?? 'Carrers de Calella';
    const carriletStatus = carrilet.getStatus(player.position);
    hud.setStatus({
      placeName: shortName(placeName),
      placeSub: shop.isInside() ? 'Fàbrica Llobet-Guri' : street && street !== placeName ? street : 'Calella · Maresme',
      timeOfDay: env.timeOfDay,
      weather: env.weather,
      month: monthLabel(env.month),
      score: {
        photos: playerProfile.deliveredPhotosCount + officeStatus.pendingCount,
        meters: totalDistanceM(),
        medals: countMedals(medalSources()),
      },
      rollLabel: CAMERA_STORAGE[state.activeCamera].kind === 'phone' ? '' : missions.getCounterText(state.activeCamera),
      deliveryLabel: deliveryText(officeStatus.pendingCount),
      pendingPhotos: officeStatus.pendingCount,
      groupCount: multiplayerBots.getGroupMembers().length,
      atStopName: carriletStatus.atStop?.name ?? null,
      cameraLabel: (() => {
        const cs = cameraSystem.getState();
        const short = {
          mobil_basic: 'Mòbil',
          compacta_bridge: 'Compacta',
          reflex_mirrorless: 'Rèflex Full Frame',
          reflex_4_3: 'Rèflex 4/3',
          reflex_medium_format: 'Rèflex Mig Format',
        }[cs.activeCamera];
        return `${short} · ${parseInt(cs.activeLens, 10)} mm`;
      })(),
    });
    hud.setObjective(computeObjective(officeStatus.pendingCount));
  };

  /** Què surt de la trobada en curs a la foto que es faria ara. */
  const judgeEncounter = () => encounters.judge((p) => cameraSystem.projectToFrame(p), engine.camera.position);
  const getPersonCategory = () => encounters.personCategory(judgeEncounter()) ?? npcCrowd.detectPersonCategoryInView(engine.camera);

  /** Dades de la foto que sortiria si es disparés ara, per marcar la llista del visor. */
  const getFrameFacts = (): PhotoFacts => {
    const state = cameraSystem.getState();
    const env = environment.getState();
    const view = nature.scan();
    return {
      id: '',
      locationId: state.targetedLocation?.id ?? null,
      locationName: state.targetedLocation?.name ?? '',
      lens: state.activeLens,
      timeOfDay: env.timeOfDay,
      weather: env.weather,
      personCategory: getPersonCategory(),
      isEdited: state.golden.filter !== 'none',
      cameraTier: state.activeCamera,
      exposure: state.exposure,
      quality: { inFocus: state.subjectInFocus },
      nature: view.sightings,
      scenery: view.scenery,
    };
  };
  /** Falta a la missió en curs la foto que sortiria ara? */
  const isMissionFrame = (): boolean => {
    const mission = missions.getActive();
    if (!mission) return false;
    const frame = getFrameFacts();
    return missions.getShots(mission).some((s) => !s.delivered && !s.ready && missions.isFramed(mission, s.shot, frame));
  };
  const syncMissionPanel = (): void => {
    const mounted = cameraSystem.isViewfinderActive();
    missionPanel.update(mounted, cameraSystem.getState().activeCamera, mounted && missions.getActive() ? getFrameFacts() : null);
  };

  const syncUi = () => {
    const state = cameraSystem.getState();
    // Desa el perfil si alguna acció l'ha canviat (punts, equip, curs…).
    if (!state.borrowedLens && !state.selfie) profileStore.setEquipped(state.activeCamera, state.activeLens);
    onProfileChanged();
    syncHud();

    viewfinder.update(state);
    const subjectId = state.targetedLocation?.id;
    viewfinder.setSubjectCompleted(Boolean(subjectId && photographedLocationIds.has(subjectId) && !missions.needsPhotoOf(subjectId)));
    cameraHud.update(state);
    syncMissionPanel();
    announceBadges();
    if (contactStrip) contactStrip.style.display = state.isMounted ? 'flex' : 'none';
  };

  let ownPhotosLoaded = false;
  player.setOnViewModeChange(() => syncUi());
  // Quan s'han recuperat les fotos desades, reconstrueix l'estat «ja feta» i actualitza el HUD.
  void ownPhotosReady.then(() => {
    for (const photo of [...office.getPendingPhotos(), ...album.getPhotos()]) {
      if (photo.locationId) {
        photographedLocationIds.add(photo.locationId);
        revealPhotographedLocation(photo.locationId);
      }
    }
    syncMissionReady(true);
    ownPhotosLoaded = true;
    syncUi();
  });
  cameraSystem.setOnStateChange(() => {
    if (!cameraSystem.isViewfinderActive() && pendingColorReveals.size > 0) {
      for (const locationId of pendingColorReveals) revealPhotographedLocation(locationId, true);
      pendingColorReveals.clear();
    }
    syncUi();
  });

  // Perfil persistent: refresca el HUD si el perfil canvia fora d'un syncUi i desa sol.
  profileStore.onChange(() => {
    syncHud();
    shop.onProfileUpdated();
  });
  profileStore.startAutoSave();

  /** Punts que valdria la foto si s'entregués ara, després de les que ja esperen. Es cobren en entregar. */
  const estimatePoints = (photo: PhotoMetadata): number => {
    const location = catalog.locations.find((l) => l.id === photo.locationId) ?? null;
    const before = [...archive.getRecords(), ...[...office.getPendingPhotos()].reverse()];
    return photoEvaluator.evaluatePhoto(photo, location, before, playerProfile, photo.moment).ticketsEarned;
  };

  cameraSystem.setOnPhotoCaptured(async (photo) => {
    playLog.addShot(!!photo.selfie);
    const wasAlreadyPhotographed = Boolean(photo.locationId && photographedLocationIds.has(photo.locationId));
    if (photo.locationId) {
      photographedLocationIds.add(photo.locationId);
      // El color queda pendent fins que el jugador surt del visor: mai no canvia mentre el Modo Foto és actiu.
      if (!wasAlreadyPhotographed) pendingColorReveals.add(photo.locationId);
    }
    photo.competition = activeCompetition;
    // Abans de cap espera: la gent es mou
    photo.ofPeople = isPhotoOfPeople(npcCrowd.peopleInFrame((p) => cameraSystem.projectToFrame(p), engine.camera.position), {
      encounterPeople: judgeEncounter() === 'good' ? (encounters.getActive()?.people ?? 0) : 0,
      isGroupPhoto: photo.isGroupPhoto ?? false,
      events: livingEvents.detectVisibleSubjects(engine.camera, PEOPLE_EVENT_M),
      isSelfie: !!photo.selfie,
    });
    const env = environment.getState();
    photo.moment = {
      isTrainPassing: env.isTrainPassing,
      isLighthouseBeamVisible: env.timeOfDay === 'nit' || env.timeOfDay === 'capvespre',
    };
    missions.store.addToRoll(photo.id);
    if (raceRun?.canPhotoCount(player.position) && medalFor(raceRun.race, raceRun.timeSec)) {
      raceDone = raceRun;
      raceRun = null;
      hud.toast('Foto de l’arribada feta', { kind: 'mission' });
    }
    if (!encounterDone && !photo.selfie) {
      const shot = judgeEncounter();
      if (shot === 'good') {
        encounterDone = encounters.getActive();
        hud.toast('Foto de la trobada feta', { kind: 'mission' });
      } else if (shot === 'far') hud.toast('Acosta-t’hi una mica més', { kind: 'hint' });
      else if (shot === 'missing') hud.toast('Falta algú de la colla dins la foto', { kind: 'hint' });
    }

    const golden = cameraSystem.getGolden(); // abans de cap espera: després podria haver canviat
    const labSettings = { ...DEFAULT_LAB_SETTINGS, filter: golden.filter, filterIntensity: golden.intensity };
    if (photo.opticalFilter === 'polaritzador_cpl') {
      labSettings.contrast = 1.12;
      labSettings.saturation = 1.15;
    }

    photo.dataUrl = (await (await photoLab.load()).processPhoto(photo, labSettings)).dataUrl;
    // El polaritzador és una peça de l'equip; un filtre de color sí que és un retoc
    photo.isEdited = golden.filter !== 'none';
    if (photo.isEdited) photo.labFilter = golden.filter;

    await Promise.all([ownPhotosReady, cameraSystem.whenMeasured(photo)]);
    const estimate = estimatePoints(photo);
    office.addPendingPhoto(photo);
    void savePendingPhotos();

    if (contactStrip) {
      const img = document.createElement('img');
      img.src = photo.dataUrl;
      img.title = `${photo.locationName} (${photo.geoCoord.lat.toFixed(5)}, ${photo.geoCoord.lon.toFixed(5)}) · clic per veure al Mapa OSM`;
      img.className = 'thumb';
      img.dataset.photoId = photo.id;
      img.style.cursor = 'pointer';
      img.addEventListener('click', () => {
        photoMap.selectedId = photo.id;
        screens.open('phone', true);
      });
      contactStrip.prepend(img);
    }

    if (hqPanel.style.display === 'block') renderHqPanel();
    if (notebookPanel.style.display === 'block') renderNotebookPanel();
    if (mobileWebPanel.style.display === 'block') renderMobileWebPanel();
    syncUi();
    // Confirmació visible: miniatura de la foto i quantes en queden per entregar.
    if (cameraSystem.isViewfinderActive()) {
      const pending = office.getStatus(player.position, playerProfile).pendingCount;
      const subject = photo.natureSubject ? getSpecies(photo.natureSubject).name : shortName(photo.locationName);
      const missionShot = missions.getShotCoveredBy(photo.id);
      const captureState = missionShot
        ? `✓ Missió: ${missions.getActive()?.distinctPlaces ? subject : missionShot.label}`
        : `${photo.natureSubject ? '✓ Natura' : wasAlreadyPhotographed ? 'Ja hi tenies foto' : photo.locationId ? '✓ Lloc nou' : photo.ofPeople ? '✓ Foto a una persona' : '✓ Foto feta'}: ${subject}`;
      // Els punts es cobren en entregar: aquí només un so discret si la foto serveix per a alguna cosa
      if (missionShot || (photo.locationId && !wasAlreadyPhotographed) || (photo.natureSubject && !natureAlbum.has(photo.natureSubject))) soundscape.rewards.photoCounts();
      const value = estimate > 0 ? `≈ ${estimate} punts` : 'Repetida: ja no val punts';
      const count = `${deliveryText(pending)}${touchMode ? '' : ' (H)'}`;
      if (tutorial.isActive()) viewfinder.showCaptureThumb(photo.dataUrl, `${value} · ${count}\n${captureState}`);
      else {
        // Els punts i la missió van als avisos; la miniatura només confirma la foto
        viewfinder.showCaptureThumb(photo.dataUrl, `${captureState}\n${count}`);
        hud.toast(estimate > 0 ? `${value} en lliurar-la${archivistNote()}` : value, { kind: 'points' });
        const active = missions.getActive();
        if (!syncMissionReady() && missionShot && active) {
          const shots = missions.getShots(active);
          hud.toast(`${active.title}: ${shots.filter((s) => s.ready || s.delivered).length} de ${shots.length} fotos`, { kind: 'mission' });
        }
      }
    } else syncMissionReady();
  });

  const toggleFocusMode = () => {
    if (!CAMERA_CAPS[cameraSystem.getState().activeCamera].manualFocus) {
      hud.toast('Aquesta càmera enfoca sola (AF)');
      return;
    }
    const mode = cameraSystem.toggleFocusMode();
    hud.toast(mode === 'AF' ? 'AF: enfoca el centre del visor' : 'MF: enfocament manual (rodeta, ◀ ▶ o − / +)');
  };

  /** J («jo»): gira el mòbil per sortir a la foto. */
  const toggleSelfie = () => {
    const wasPhone = cameraSystem.getState().activeCamera === 'mobil_basic';
    if (!cameraSystem.toggleSelfie()) return;
    if (!wasPhone) hud.toast('El selfie es fa amb el mòbil. En acabar, tornes a tenir la teva càmera.');
  };

  const triggerCapture = () => {
    const camera = cameraSystem.getState().activeCamera;
    if (missions.getShotsLeft(camera) === 0) {
      hud.toast(`${storageFullText(camera)}: descarta una foto o revela-les (${touchMode ? 'menú ☰' : 'H'})`, { strong: true });
      return;
    }
    const personCategory = getPersonCategory();
    const natureView = nature.scan(true);
    const livingSubjects = livingEvents.detectVisibleSubjects(engine.camera);
    if (natureView.sightings.some((s) => isBird(s.species))) livingSubjects.push('aus');
    const groupCtx = multiplayerBots.detectGroupPhotoContext(engine.camera);
    const targetBeforeCapture = cameraSystem.getState().targetedLocation;
    if (
      targetBeforeCapture?.id &&
      photographedLocationIds.has(targetBeforeCapture.id) &&
      !missions.needsPhotoOf(targetBeforeCapture.id) &&
      !isMissionFrame()
    ) {
      hud.toast(`⚠️ Ja tens la foto de ${shortName(targetBeforeCapture.name)}. Si la repeteixes igual, val menys.`, { strong: true });
    }
    multiplayerBots.notifyPlayerShutter();
    cameraSystem.capturePhoto(
      personCategory,
      undefined,
      () => {
        // Resposta immediata: cortina d'obturador i so (si l'àudio és actiu).
        viewfinder.flash();
        soundscape.playShutter(cameraSystem.getState().exposure.shutterSpeedSec);
        syncUi();
      },
      livingSubjects,
      groupCtx,
      natureView
    );
  };

  const touchMode = isTouchDevice();
  document.body.classList.toggle('is-touch', touchMode);
  const touchControls = touchMode
    ? new TouchControls(player, engine.renderer.domElement, {
        onToggleCamera: () => togglePhotoMode(),
        onToggleView: () => player.toggleViewMode(),
        onShutter: () => triggerCapture(),
        canCycleMobility: () => tutorial.allows('vehicle'),
      })
    : null;

  engine.renderer.domElement.addEventListener('click', () => {
    // Al mòbil el dit serveix per mirar; es dispara amb el botó rodó.
    if (touchMode) return;
    if (document.pointerLockElement !== engine.renderer.domElement) {
      engine.renderer.domElement.requestPointerLock?.();
    } else if (cameraSystem.isViewfinderActive()) {
      triggerCapture();
    }
  });

  // Canvi directe d'objectiu (clic o 1-9), sense submenús (dossier 2, §4).
  const selectLensFromViewfinder = (lens: LensId) => {
    const avail = cameraSystem.lensAvailability(lens, playerProfile);
    if (!avail.ok) hud.toast(`🔒 ${avail.reason}`);
    else cameraSystem.selectLens(lens, playerProfile);
  };

  // Modo Foto: el botó dret passa de mode i la rodeta canvia el valor del mode actiu.
  // Amb un menú o les opcions del visor oberts, el ratolí és per al menú.
  const viewfinderHasMouse = () =>
    cameraSystem.isViewfinderActive() && !viewfinder.isSettingsOpen() && !screens.isOpen() && !exitScreen.isOpen();
  const showCameraMode = (intro = false) => {
    const card = cameraHud.modeCard();
    if (card) viewfinder.showModeCard(card, intro);
  };
  const nextCameraMode = () => {
    cameraHud.cycleMode();
    tutorial.notify('mode');
    showCameraMode();
  };
  const changeCameraValue = (dir: 1 | -1) => {
    cameraHud.nudgeSelected(dir);
    tutorial.notify('value');
    showCameraMode();
  };
  // «mousedown» i no «contextmenu»: també arriba sempre amb el ratolí capturat.
  window.addEventListener('mousedown', (e) => {
    if (e.button !== 2 || !viewfinderHasMouse()) return;
    e.preventDefault();
    nextCameraMode();
  });
  window.addEventListener('contextmenu', (e) => {
    if (cameraSystem.isViewfinderActive()) e.preventDefault();
  });
  const wheelStepper = new WheelStepper();
  window.addEventListener(
    'wheel',
    (e) => {
      if (!viewfinderHasMouse()) return;
      e.preventDefault(); // amb Ctrl (ajupir-se), el navegador ampliaria la pàgina
      const dir = wheelStepper.push(e, performance.now());
      if (dir !== 0) changeCameraValue(dir);
    },
    { passive: false }
  );


  // ---------------------------------------------------------------- Dreceres de les pantalles
  // Les lletres subratllades de la barra. Al carrer, la A camina cap a l'esquerra: l'avatar s'obre
  // amb K, o amb A des de qualsevol pantalla oberta.
  const SCREEN_KEYS: Record<string, string> = {
    KeyM: 'menu', KeyP: 'map', KeyA: 'character', KeyK: 'character', KeyQ: 'notebook', KeyH: 'hq', KeyT: 'phone',
    KeyC: 'carrilet', KeyG: 'group', KeyB: 'mobility', KeyX: 'settings', KeyU: 'sound',
  };
  const isTyping = (e: KeyboardEvent): boolean => {
    const t = e.target as HTMLElement | null;
    return !!t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) && !/^(range|checkbox|radio|color)$/.test((t as HTMLInputElement).type);
  };
  /** Dins l'Associació el plànol no s'obre amb la tecla (decisió de l'usuari). */
  const toggleScreenByKey = (id: string): void => {
    if (id === 'map' && shop.isInside()) hud.toast('El plànol s’obre al carrer: primer surt de l’Associació');
    else screens.toggle(id);
  };
  // En captura: amb una pantalla oberta, les dreceres salten a una altra abans que ella vegi la tecla.
  window.addEventListener(
    'keydown',
    (e) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || !screens.isOpen() || exitScreen.isOpen() || isTyping(e)) return;
      if (e.code === 'KeyL' && shop.isCatalogOpen()) screens.back();
      else if (SCREEN_KEYS[e.code]) toggleScreenByKey(SCREEN_KEYS[e.code]);
      else return;
      e.preventDefault();
      e.stopImmediatePropagation();
    },
    { capture: true }
  );
  window.addEventListener('keydown', (e) => {
    if (e.repeat) return;
    if (isTyping(e) || e.ctrlKey || e.metaKey || e.altKey) return;
    if (exitScreen.isOpen()) return;
    if (e.code === 'KeyF') togglePhotoMode();
    const inViewfinder = cameraSystem.isViewfinderActive();
    // Dins el visor, G canvia la guia de composició i T marca amb el teleobjectiu (més avall).
    if (e.code === 'KeyG' && inViewfinder) viewfinder.cycleGuide(cameraSystem.getState().activeGuide);
    else if (e.code === 'KeyH') deliverPhotos();
    else if (e.code === 'KeyL' && !inViewfinder) shop.openCatalogAtFocus();
    else if (SCREEN_KEYS[e.code] && e.code !== 'KeyA' && !(e.code === 'KeyT' && inViewfinder)) toggleScreenByKey(SCREEN_KEYS[e.code]);
    if (e.code === 'Tab' && cameraSystem.isViewfinderActive()) {
      e.preventDefault();
      viewfinder.toggleSettings();
    }
    // El mateix que el ratolí, amb teclat: R canvia de mode i − / + el valor.
    if (cameraSystem.isViewfinderActive() && e.code === 'KeyZ') toggleFocusMode();
    if (cameraSystem.isViewfinderActive() && e.code === 'KeyR') {
      nextCameraMode();
    }
    if (cameraSystem.isViewfinderActive() && /^(Minus|Equal|NumpadSubtract|NumpadAdd|BracketLeft|BracketRight)$/.test(e.code)) {
      changeCameraValue(/Minus|Subtract|BracketLeft/.test(e.code) ? -1 : 1);
    }
    if (cameraSystem.isViewfinderActive() && /^Digit[1-9]$/.test(e.code)) {
      const index = Number(e.code.slice(5)) - 1;
      const lens = LENSES[index];
      const pose = SELFIE_POSES[index];
      if (cameraSystem.isSelfieActive()) {
        if (pose) cameraSystem.setSelfiePose(pose.id);
      } else if (lens) selectLensFromViewfinder(lens);
    }
    // Esc: el gestiona ScreenManager (tanca la pantalla oberta o, si no n'hi ha cap, desar i sortir).
    if (e.code === 'KeyN') toggleStreetNamesBtn.click();
    if (e.code === 'KeyR' && !inViewfinder) remindGoal();
    if (e.code === 'KeyJ' && inViewfinder) toggleSelfie();
    if (e.code === 'Space' && cameraSystem.isSelfieActive()) {
      e.preventDefault(); // l'espai tornaria a prémer l'últim botó
      cameraSystem.cycleSelfieSide();
    }
    if (e.code === 'Enter' && cameraSystem.isViewfinderActive()) triggerCapture();
    if (e.code === 'KeyT' && cameraSystem.isViewfinderActive()) {
      const tagged = cameraSystem.scanWithTelephoto();
      if (tagged) hud.toast(`🔭 Marcat: ${tagged.name}`);
    }
  });

  // Avís discret en entrar a la zona d'un lloc fotografiable (dins del radi i a la vista)
  let currentZoneId: string | null = null;
  const placeNoticeAt = new Map<string, number>();
  const announceZone = () => {
    if (cameraSystem.isViewfinderActive() || shop.isInside()) return;
    const px = player.position.x;
    const pz = player.position.z;
    let inside: (typeof mapData.pois)[number] | null = null;
    let bestD = Infinity;
    for (const p of mapData.pois) {
      if (p.kind !== 'location' && p.kind !== 'hq') continue;
      const d = Math.hypot(p.x - px, p.z - pz);
      if (d < bestD && isWithinArrival(px, pz, p.x, p.z, p.arrivalRadiusM) && canSeeFromPlayer(p.x, p.z)) {
        bestD = d;
        inside = p;
      }
    }
    const id = inside?.id ?? null;
    if (id === currentZoneId) return;
    currentZoneId = id;
    if (inside && inside.kind !== 'hq' && !tutorial.isActive()) {
      const now = performance.now();
      if (now - (placeNoticeAt.get(inside.id) ?? -Infinity) < PLACE_NOTICE_COOLDOWN_MS) return;
      const active = missions.getActive();
      const notice = placeNotice({
        placeId: inside.id,
        placeName: shortName(inside.name),
        photographed: photographedLocationIds.has(inside.id),
        timeOfDay: environment.getState().timeOfDay,
        active: active && {
          mission: active,
          openShots: missions.getShots(active).filter((s) => !s.delivered && !s.ready).map((s) => s.shot),
          usedPlaces: missions.getUsedPlaces(active),
          hasGear: hasMissionGear(active),
        },
        missions: missions
          .getMissions()
          .filter((m) => !missions.getLock(m))
          .map((mission) => {
            const { status } = missions.store.getProgress(mission.id);
            return { mission, status: status === 'available' && missions.isDone(mission.id) ? 'claimed' : status };
          }),
        photoKey: touchMode ? 'botó de càmera' : 'tecla F',
      });
      if (!notice) return;
      placeNoticeAt.set(inside.id, now);
      hud.toast(notice.text, { kind: notice.kind });
    }
  };

  // Nom sobreimprès 3 s en acostar-se a arbres AIL, edificis singulars, aparcaments, esports, estació, soterrats i parades
  const landmarkTitle = new LandmarkTitle(hud.root, {
    latLonToLocal: (lat, lon) => loader.latLonToLocal(lat, lon),
    heroFootprints: () => loader.getHeroFootprints(),
    canSee: (x, z) => canSeeFromPlayer(x, z),
  });

  const cityZones = loader.getCityZones();
  // Dins del grup de la ciutat: l'enfocament del visor hi troba els cotxes com qualsevol paret
  cityZones?.root.add(parkedCars.group);
  let hudSyncAccum = 0;
  let guideAccum = 0;
  let pinTarget: PinTarget | null = null;
  const photographerEye = new PhotographerEye(
    cameraSystem,
    () => viewfinder.getRect(),
    () => EYE_RANGE_M[skillLevel(playerProfile, 'ull_fotograf')]
  );
  const steadyHand = new SteadyHand(engine.camera);
  const filterPreview = new FilterPreview(engine.renderer.domElement);

  // ---------------------------------------------------------------- De l'espai del tutorial a tota la ciutat
  let lastEdgeNotice = 0;
  player.setMoveLimit(
    tutorialStage &&
      ((x, z) => {
        const at = shop.isInside() ? null : (tutorialStage?.keepInside(x, z) ?? null);
        if (at && performance.now() - lastEdgeNotice > EDGE_NOTICE_MS) {
          lastEdgeNotice = performance.now();
          hud.toast(STAGE_EDGE_NOTICE);
        }
        return at;
      })
  );
  const loadHeroesRest = async (url: string): Promise<void> => {
    const rest = await loader.loadMoreHeroAssets(url);
    if (rest) colorProgress.registerRoot(rest);
    else setTimeout(() => void loadHeroesRest(url), CITY_RETRY_MS);
  };
  /**
   * Treu la maqueta del tutorial i posa-hi tota Calella. La partida i la posició no canvien.
   * Si la baixada falla, es continua dins l'espai del tutorial i es torna a provar tot sol.
   */
  const openWholeCity = async (stage: TutorialStage): Promise<void> => {
    const zones = cityZones!;
    screenFade.setLabel('Obrint tota Calella…');
    await screenFade.fadeOut();
    if (!(await zones.prepareZones(stage.info.zones))) {
      await screenFade.fadeIn();
      hud.toast('No s’ha pogut baixar la resta de Calella. Ho tornem a provar.');
      do await new Promise((resolve) => setTimeout(resolve, CITY_RETRY_MS));
      while (!(await zones.prepareZones(stage.info.zones)));
      return openWholeCity(stage);
    }
    tutorialStage = null;
    stage.dispose();
    const sector = zones.replaceSector();
    if (sector) {
      parkedCars.forget(sector);
      seasonalTrees.removePart(sector);
      colorProgress.unregisterRoot(sector);
    }
    player.setMoveLimit(null);
    cameraSystem.setLocations(catalog.locations);
    mapData.setArea(null);
    syncCarriletMapStops();
    zones.startBackground();
    void loadHeroesRest(stage.info.heroes.rest.url);
    await screenFade.fadeIn();
  };
  /** Cert des que s'ha triat «Tutorial» o «Jugar» a la pantalla d'inici. */
  let hasChosen = false;
  let isOpeningCity = false;
  let isPreparingCity = false;
  const updateTutorialStage = (): void => {
    if (!tutorialStage || isOpeningCity) return;
    if (startScreen.isOpen()) hasChosen = true;
    else if (hasChosen && !tutorial.isActive() && !screenFade.isActive()) {
      isOpeningCity = true;
      void openWholeCity(tutorialStage);
    } else if (tutorial.isActive() && tutorial.getResume()?.number === tutorial.getChapters().length) {
      // A l'últim capítol es comença a baixar la ciutat, perquè en acabar s'obri a l'instant
      if (!isPreparingCity) void cityZones?.prepareZones(tutorialStage.info.zones);
      isPreparingCity = true;
    }
  };

  engine.onUpdate((deltaSec, elapsedSec) => {
    photographerEye.update(performance.now());
    lowPolyWorld?.update(elapsedSec);
    colorProgress.update(deltaSec);
    // Zones i LOD dels edificis: segons on mira la càmera (i el zoom del visor)
    cityZones?.update(deltaSec, engine.camera);
    if (cityZones) parkedCars.update(deltaSec, engine.camera, cityZones.root, (x, z) => loader.getGroundHeight(x, z));
    const paused = cameraSystem.isPausedForPhoto();
    player.update(deltaSec, paused || shop.isCatalogOpen());
    // El balanceig va abans de tot el que mira pel visor: enfocament, marques i foto veuen el mateix quadre
    const motion = player.getMotionState();
    steadyHand.update(deltaSec, {
      active: cameraSystem.isViewfinderActive() && !cameraSystem.isSelfieActive() && !screens.isOpen() && hasSway(cameraSystem.getActiveLens()),
      paused,
      still: prefersReducedMotion(),
      level: skillLevel(playerProfile, 'pols_ferm'),
      speed: motion.speed,
      crouching: motion.crouching,
      rect: viewfinder.getRect(),
    });
    // Dins la botiga, la pluja, els fanals i el so ambient es calculen a la porta del carrer
    const outdoorPos = shop.getOutdoorAnchor(player.position);
    environment.update(deltaSec, outdoorPos, paused);
    // Far de la bici i del patinet: s'encén amb els fanals
    player.setHeadlightLevel(environment.getLampLevel());
    soundscape.update(deltaSec, outdoorPos);
    cameraSystem.setGoldenLevel(skillLevel(playerProfile, 'hora_daurada'));
    filterPreview.update(cameraSystem.isViewfinderActive() ? cameraSystem.getGolden() : null);
    player.setRidingSkill(skillLevel(playerProfile, 'ciclista'));
    player.setVehicles(playerProfile.vehicles);
    const canHearSteps = audioSettings.settings.enabled && !paused && !startScreen.isOpen();
    movementSounds.update(deltaSec, canHearSteps ? audioSettings.settings.categories.moviment : 0);
    mobilityHud.update(deltaSec, {
      quiet: !!tutorial.isActive() || shop.isInside(),
      covered: cameraSystem.isViewfinderActive() || screens.isOpen() || startScreen.isOpen(),
    });
    shop.update(deltaSec);
    livingEvents.update(deltaSec, paused);
    nature.update(deltaSec, player.position, player.isCrouched(), environment.getState().timeOfDay, livingEvents.isActive('aus'), paused);
    multiplayerBots.update(deltaSec, player.position, player.avatarGroup.rotation.y, paused);
    updateCrowd(deltaSec, paused);
    carrilet.update(player.position);
    const viewfinderOn = cameraSystem.isViewfinderActive();
    // Autofocus i telèmetre del visor (raig al centre, 8 cops per segon).
    const focus = cameraSystem.updateAutofocus(deltaSec);
    if (focus) {
      viewfinder.setFocusReadout(focus, formatFocus);
      cameraHud.setFocusReadout(focus);
    }
    streetNames.setSuppressed(viewfinderOn);
    streetNames.update(deltaSec, player.position);
    screens.sync();
    hud.update(deltaSec);
    gearReveal.update();
    if (!startScreen.isOpen()) tutorial.update(deltaSec);
    updateTutorialStage();
    updateAutoDelivery(deltaSec);
    updateProgression(deltaSec);
    playLog.tick(performance.now(), !startScreen.isOpen());
    updateRace(deltaSec);
    updateEncounters(deltaSec);
    guideAccum += deltaSec;
    if (guideAccum > GUIDE_REFRESH_SEC) {
      guideAccum = 0;
      const cardView = getMissionCardView();
      missionCard.update(cardView);
      hud.setObjectiveTold(!!cardView && cardView.distanceM !== null);
      pinTarget = getPinTarget();
      if (viewfinderOn) syncMissionPanel();
    }
    const reminding = performance.now() < reminderUntil;
    const isTextOpen = performance.now() < reminderTextUntil;
    missionCard.setReminding(reminding || isTextOpen, isTextOpen ? getMissionDetail() : null);
    goalPin.update(engine.camera, viewfinderOn ? null : pinTarget, reminding);
    hudSyncAccum += deltaSec;
    if (hudSyncAccum > 0.75) {
      hudSyncAccum = 0;
      // Arribada a l'objectiu marcat (radi segons la mida del lloc) i nom del lloc on som
      if (
        waypoint &&
        isWithinArrival(player.position.x, player.position.z, waypoint.x, waypoint.z, waypoint.arrivalRadiusM) &&
        canSeeFromPlayer(waypoint.x, waypoint.z)
      ) {
        if (!tutorial.isActive()) hud.toast(`✅ Has arribat ${toPlace(shortName(waypoint.name))}`);
        waypoint = null;
      }
      announceZone();
      const titleOff = raceRun?.phase === 'running' || hud.isMilestoneVisible() || cameraSystem.isViewfinderActive() || shop.isInside() || !!tutorial.isActive() || hud.isMapOpen();
      if (titleOff) landmarkTitle.hide();
      landmarkTitle.update(player.position.x, player.position.z, titleOff);
      syncHud();
      // El motiu del visor depèn de cap on mires: es refresca mentre enquadres
      if (viewfinderOn) {
        const camState = cameraSystem.getState();
        viewfinder.update(camState);
        cameraHud.update(camState);
      }
    }
    if (viewfinderOn !== document.body.classList.contains('viewfinder-on')) {
      document.body.classList.toggle('viewfinder-on', viewfinderOn);
      touchControls?.setViewfinderActive(viewfinderOn);
    }
  });

  // Amb un menú a sobre, la ciutat es queda quieta amb l'última imatge i la gràfica descansa.
  // A Configuració es continua dibuixant, perquè s'hi veu canviar l'hora i el temps.
  engine.setDrawInterval(() => {
    if (startScreen.isOpen()) return prefersReducedMotion() ? 2000 : 0;
    const screen = screens.getCurrent();
    return screen && screen !== 'settings' && screen !== 'sound' && screens.isOpen() ? Infinity : 0;
  });
  let coverTimer = 0;
  engine.onContextChange((lost) => {
    window.clearTimeout(coverTimer);
    if (!lost) return hideSafeCover();
    profileStore.saveNow();
    // Si es recupera de seguida, no cal espantar ningú amb la portada
    coverTimer = window.setTimeout(() => showSafeCover('lost'), 600);
  });

  syncUi();
  engine.start();
  // La resta de la ciutat (zones veïnes i edificis detallats) arriba ara, amb el joc ja en marxa;
  // si s'ha arrencat amb l'espai del tutorial, no es demana fins que s'obre (openWholeCity)
  if (!tutorialStage) cityZones?.startBackground();

  // Code-splitting: amb el jugador ja al carrer, baixem en segon pla els panells que viuen en
  // fitxers JS a part (la botiga primer, perquè s'apareix just al davant de la seu).
  prefetchWhenIdle([{ load: () => shop.loadModules() }, photoLab, photoEditor, characterSheet, cameraWorkshop, fieldGuide]);

  // Accés de depuració només en mode desenvolupament (captures de prova)
  if (import.meta.env.DEV) {
    (window as unknown as Record<string, unknown>).__ffc = { parkedCars, encounters, progression, playLog, races, getRace: () => raceRun, nature, seasonalTrees, natureAlbum, npcCrowd, THREE, engine, player, environment, loader, carrilet, travelWithCarrilet, hud, mapData, cameraSystem, viewfinder, profileStore, cityZones, soundscape, soundPanel, musicPlayer, streetProps, railings, shop, screens, exitScreen, tutorial, startScreen, mobilityHud, movementSounds, surfaceProbe, underpasses, playerProfile, fieldGuide, worldCorrections, colorProgress, missions, office, course, album, retouches, pointsCounter, gearReveal, getTutorialStage: () => tutorialStage };
  }

  // Mentre es llegeix la història, la ciutat es continua baixant per sota.
  await finishPreload();
  engine.startQualityProbe();
  const { deliveredPhotosCount: delivered, tickets } = playerProfile;
  const hasSavedGame = delivered > 0 || tickets !== DEFAULT_PLAYER_PROFILE.tickets || missions.getActive() !== null;
  // Qui ja té partida i no té cap tutorial a mitges segurament triarà «Jugar»: s'hi avança feina
  if (tutorialStage && hasSavedGame && !tutorial.getResume()) void cityZones?.prepareZones(tutorialStage.info.zones);
  // El temps del mes arriba en començar a jugar; el tutorial es fa sempre amb bon temps
  environment.setWeatherGate(() => !startScreen.isOpen() && !tutorial.isActive());
  startScreen.open(tutorial, hasSavedGame ? `${tickets} punts · ${delivered} ${delivered === 1 ? 'foto entregada' : 'fotos entregades'}` : null);
}

const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** Llista de cada foto entregada amb els punts i els motius de la nota. */
function renderDeliveryBreakdown(photos: PhotoMetadata[], results: EvaluationResult[]): string {
  const rows = results
    .map((r, i) => {
      const photo = photos[i];
      const name = escapeHtml(shortName(photo?.locationName ?? 'Foto'));
      const notes = r.summaryNotes.map((n) => `<li>${escapeHtml(n)}</li>`).join('');
      return `<details class="ffc-delivery-item"${i === 0 ? ' open' : ''}>
          <summary><strong>${name}</strong> · +${r.ticketsEarned} punts</summary>
          <ul style="margin:4px 0 0 16px;padding:0;">${notes}</ul>
        </details>`;
    })
    .join('');
  if (!rows) return '';
  const totalTickets = results.reduce((sum, result) => sum + result.ticketsEarned, 0);
  const averageTechnique = (results.reduce((sum, result) => sum + result.techniqueScore, 0) / results.length)
    .toFixed(1)
    .replace('.', ',');
  const bestPhoto = Math.max(...results.map((result) => result.ticketsEarned));
  return `<div class="ffc-delivery-summary">
      <strong>📊 RESUM DE L’ENTREGA</strong>
      <span>+${totalTickets} punts en aquesta entrega · nota tècnica mitjana ${averageTechnique}</span>
      <small>Millor fotografia de la sèrie: +${bestPhoto} punts</small>
    </div>
    <div style="margin-top:6px;font-size:12px;line-height:1.35;">${rows}</div>`;
}

bootstrap().catch((err) => {
  console.error('Error iniciant Fotofilm Calella 3D:', err);
  introStory.abort();
  // Portada amb «Tornar a carregar» i la versió lite; el detall ajuda a trobar la causa
  showSafeCover('failed', err instanceof Error ? err.message : String(err));
});
