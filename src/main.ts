import { TouchControls, isTouchDevice } from './TouchControls';
import * as THREE from 'three';
import { Engine } from './Engine';
import { CalellaLoader } from './CalellaLoader';
import { PlayerController } from './PlayerController';
import {
  APERTURE_STOPS,
  CameraSystem,
  ISO_VALUES,
  SHUTTER_SPEEDS_SEC,
} from './CameraSystem';
import { EnvironmentController } from './EnvironmentController';
import { LivingWorldEvents } from './LivingWorldEvents';
import { MultiplayerBotsSystem } from './MultiplayerBotsSystem';
import { CarriletSystem } from './CarriletSystem';
import { PhotoLab, DEFAULT_LAB_SETTINGS } from './PhotoLab';
import { PhotoEvaluator } from './PhotoEvaluator';
import { NpcCrowdSystem } from './NpcCrowdSystem';
import { ExhibitionsManager } from './ExhibitionsManager';
import {
  COMPETITIONS,
  COURSE_EXERCISES,
  FotofilmHQ,
  SHOP_CATALOG,
  SOCIAL_LEAGUE_THEMES,
} from './FotofilmHQ';
import { FotofilmOffice } from './FotofilmOffice';
import { CommunityGallery, type CommunityPhotoEntry } from './CommunityGallery';
import { AlbumView } from './AlbumView';
import {
  AVATAR_POSES,
  CAMERA_ACCESSORIES,
  CAMERA_FINISHES,
  CustomizationManager,
  DEFAULT_CHARACTER_CUSTOMIZATION,
  DEFAULT_GEAR_CUSTOMIZATION,
  GLASSES_STYLES,
  HAIR_STYLES,
  HAT_STYLES,
  LENS_RINGS,
  OPTICAL_FILTERS,
  SKIN_TONES,
} from './CustomizationManager';
import type {
  AvatarPose,
  CameraAccessory,
  CameraFinish,
  CameraTierId,
  CompetitionType,
  CompositionGuide,
  GlassesStyle,
  HairStyle,
  HatStyle,
  LensId,
  LensRingColor,
  LivingSubjectType,
  OpticalFilterType,
  PhotoMetadata,
  PlayerProfile,
  SeasonType,
  TimeOfDay,
  WeatherType,
} from './types';

const playerProfile: PlayerProfile = {
  isMember: false,
  tickets: 40,
  deliveredPhotosCount: 0,
  unlockedCameras: ['mobil_basic'],
  unlockedLenses: ['24mm', '50mm'],
  unlockedGuides: ['none', 'thirds'],
  unlockedCosmetics: [],
  badges: [],
  completedCourseExercises: [],
  godModeUnlocked: false,
  character: { ...DEFAULT_CHARACTER_CUSTOMIZATION },
  gear: { ...DEFAULT_GEAR_CUSTOMIZATION },
};

const SEASON_LABELS: Record<SeasonType, string> = {
  primavera: '🌸 Primavera',
  estiu: '☀️ Estiu',
  tardor: '🍂 Tardor',
  hivern: '❄️ Hivern',
};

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

function formatShutter(sec: number): string {
  if (sec >= 1) return `${sec.toFixed(0)}s`;
  return `1/${Math.round(1 / sec)}`;
}

function renderGuideSvg(guide: CompositionGuide, color: string): string {
  if (guide === 'thirds') {
    return `
      <line x1="33.33" y1="0" x2="33.33" y2="100" stroke="${color}" stroke-width="0.25" />
      <line x1="66.66" y1="0" x2="66.66" y2="100" stroke="${color}" stroke-width="0.25" />
      <line x1="0" y1="33.33" x2="100" y2="33.33" stroke="${color}" stroke-width="0.25" />
      <line x1="0" y1="66.66" x2="100" y2="66.66" stroke="${color}" stroke-width="0.25" />
    `;
  }
  if (guide === 'golden') {
    return `
      <line x1="38.2" y1="0" x2="38.2" y2="100" stroke="${color}" stroke-width="0.25" />
      <line x1="61.8" y1="0" x2="61.8" y2="100" stroke="${color}" stroke-width="0.25" />
      <line x1="0" y1="38.2" x2="100" y2="38.2" stroke="${color}" stroke-width="0.25" />
      <line x1="0" y1="61.8" x2="100" y2="61.8" stroke="${color}" stroke-width="0.25" />
    `;
  }
  if (guide === 'dynamic_symmetry') {
    return `
      <line x1="0" y1="0" x2="100" y2="100" stroke="${color}" stroke-width="0.25" />
      <line x1="100" y1="0" x2="0" y2="100" stroke="${color}" stroke-width="0.25" />
      <line x1="0" y1="100" x2="61.8" y2="0" stroke="${color}" stroke-width="0.2" stroke-dasharray="1.5,1.5" />
      <line x1="100" y1="100" x2="38.2" y2="0" stroke="${color}" stroke-width="0.2" stroke-dasharray="1.5,1.5" />
    `;
  }
  if (guide === 'horizon') {
    return `
      <line x1="15" y1="50" x2="42" y2="50" stroke="${color}" stroke-width="0.3" />
      <line x1="58" y1="50" x2="85" y2="50" stroke="${color}" stroke-width="0.3" />
      <circle cx="50" cy="50" r="1.2" fill="none" stroke="${color}" stroke-width="0.3" />
    `;
  }
  return '';
}

function createPlaceholderWorld(scene: THREE.Scene, loader: CalellaLoader): void {
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(3600, 3000),
    new THREE.MeshStandardMaterial({ color: 0x3b4252, roughness: 0.92 })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  const sea = new THREE.Mesh(
    new THREE.PlaneGeometry(3600, 1200),
    new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.2, metalness: 0.1 })
  );
  sea.rotation.x = -Math.PI / 2;
  sea.position.set(0, -0.1, 850);
  scene.add(sea);

  const boxGeo = new THREE.BoxGeometry(16, 14, 16);
  for (const loc of loader.getLocations()) {
    const pos = loader.latLonToLocal(loc.lat, loc.lon, loc.elevationM);
    const mat = new THREE.MeshStandardMaterial({
      color: loc.isHQ ? 0xd97706 : loc.isHeroAsset ? 0x94a3b8 : 0x64748b,
      roughness: 0.75,
    });
    const building = new THREE.Mesh(boxGeo, mat);
    building.position.set(pos.x, pos.y + 7, pos.z);
    building.castShadow = true;
    building.receiveShadow = true;
    scene.add(building);
  }
}

async function bootstrap(): Promise<void> {
  const appContainer = document.getElementById('app');
  if (!appContainer) {
    throw new Error("No s'ha trobat el contenidor #app");
  }

  const customizationManager = new CustomizationManager();
  customizationManager.loadSaved(playerProfile);

  const engine = new Engine(appContainer, 'normal');
  const loader = new CalellaLoader(engine.scene);
  const catalog = await loader.loadLocations(import.meta.env.BASE_URL + 'data/locations.json');

  try {
    await loader.loadCityMesh(import.meta.env.BASE_URL + 'models/calella_base.glb');
  } catch {
    console.warn('calella_base.glb no trobat; carregant entorn provisional de proves.');
    createPlaceholderWorld(engine.scene, loader);
  }
  if (loader.hasCityMesh()) {
    try {
      await loader.loadLevelData(import.meta.env.BASE_URL + 'models/');
    } catch (err) {
      console.warn('calella_level.json no trobat; el terreny es tractarà com a pla.', err);
    }
  }

  const spawnPos = loader.getSpawnPosition();
  loader.snapToFreeGround(spawnPos);
  const player = new PlayerController(
    engine.scene,
    engine.camera,
    spawnPos,
    loader.getPlayableBounds(),
    'third_person',
    playerProfile.character,
    playerProfile.gear
  );

  if (loader.getLevelData()) {
    player.setWorldQuery(loader);
    player.teleportTo(spawnPos, loader.getOpenHeading(spawnPos.x, spawnPos.z));
  }

  const environment = new EnvironmentController(engine, loader);
  const livingEvents = new LivingWorldEvents(engine.scene, loader);
  const multiplayerBots = new MultiplayerBotsSystem(engine.scene, loader);
  const carrilet = new CarriletSystem(engine.scene, loader);
  const cameraSystem = new CameraSystem(engine, player, playerProfile.gear, loader);
  cameraSystem.setLocations(catalog.locations);

  const npcCrowd = new NpcCrowdSystem(engine.scene, loader);
  const exhibitions = new ExhibitionsManager(engine.scene, loader);
  const photoLab = new PhotoLab();
  const photoEvaluator = new PhotoEvaluator();
  const hq = new FotofilmHQ();
  const office = new FotofilmOffice(loader);
  const communityGallery = new CommunityGallery();
  const album = new AlbumView();

  const archivedPhotos: PhotoMetadata[] = [];
  let activeCompetition: CompetitionType = 'arxiu_general';
  let lastOfficeNotice = '';
  let lastCommunityNotice = '';
  let activeHqTab: 'office' | 'community' = 'office';
  let activeMobileTab: 'map' | 'messages' | 'gallery' | 'mine' = 'map';
  let lastCarriletNotice = '';
  let selectedMapPhotoId: string | null = null;
  let lastGroupNotice = '';

  const syncWorldWithEnv = () => {
    const env = environment.getState();
    cameraSystem.setEnvironmentState(env.timeOfDay, env.weather, env.season);
    livingEvents.syncWithEnvironment(env.season, env.timeOfDay, env.weather);
  };
  syncWorldWithEnv();

  carrilet.setOnTripCompleted((destStop, dropPos) => {
    player.teleportTo(dropPos, 0);
    multiplayerBots.repositionGroupWithPlayer(dropPos);
    lastCarriletNotice = `🚌 Has arribat amb el Carrilet a: ${destStop.name}!`;
    if (carriletPanel.style.display === 'block') renderCarriletPanel();
    syncUi();
  });

  environment.setOnChange(() => {
    syncWorldWithEnv();
    if (eventsPanel.style.display === 'block') renderEventsPanel();
  });

  // Elements UI del HUD base d'exploració
  const viewModeBtn = document.getElementById('btn-view-mode') as HTMLButtonElement | null;
  const mountCamBtn = document.getElementById('btn-mount-camera') as HTMLButtonElement | null;
  const statusLocationEl = document.getElementById('status-location');
  const contactStrip = document.getElementById('contact-strip');

  // Elements exclusius del Punt de Vista de la Càmera i Dials (només Modo Foto)
  const viewfinderFrame = document.getElementById('viewfinder-frame');
  const guideOverlay = document.getElementById('guide-overlay');
  const guideSvg = guideOverlay?.querySelector('svg') ?? null;
  const cameraDialsPanel = document.getElementById('camera-dials-panel');
  const camPovTitle = document.getElementById('cam-pov-title');
  const camEvReadout = document.getElementById('cam-ev-readout');
  const shutterBtn = document.getElementById('btn-shutter') as HTMLButtonElement | null;
  const pauseBtn = document.getElementById('btn-pause-scene') as HTMLButtonElement | null;
  const guideSelect = document.getElementById('select-guide') as HTMLSelectElement | null;
  const lensSelect = document.getElementById('select-lens') as HTMLSelectElement | null;
  const shutterRange = document.getElementById('range-shutter') as HTMLInputElement | null;
  const shutterLabel = document.getElementById('label-shutter');
  const apertureRange = document.getElementById('range-aperture') as HTMLInputElement | null;
  const apertureLabel = document.getElementById('label-aperture');
  const isoRange = document.getElementById('range-iso') as HTMLInputElement | null;
  const isoLabel = document.getElementById('label-iso');
  const focusRange = document.getElementById('range-focus') as HTMLInputElement | null;
  const focusLabel = document.getElementById('label-focus');

  // Botons d'accés ràpid sota la barra superior, dins una barra flexible que
  // s'adapta a l'amplada de la pantalla (al mòbil es plega dins el menú ☰).
  const toolbar = document.createElement('nav');
  toolbar.id = 'hud-toolbar';
  toolbar.setAttribute('aria-label', 'Menú del joc');
  document.body.appendChild(toolbar);

  const menuBtn = document.createElement('button');
  menuBtn.id = 'btn-menu';
  menuBtn.type = 'button';
  menuBtn.textContent = '☰ Menú';
  menuBtn.setAttribute('aria-expanded', 'false');
  document.querySelector('.hud-top .hud-pill:last-child')?.prepend(menuBtn);
  const setMenuOpen = (open: boolean) => {
    document.body.classList.toggle('menu-open', open);
    menuBtn.setAttribute('aria-expanded', String(open));
  };
  menuBtn.addEventListener('click', () => setMenuOpen(!document.body.classList.contains('menu-open')));
  // En triar una opció del menú, el menú es tanca i queda el panell obert.
  toolbar.addEventListener('click', (e) => {
    if ((e.target as HTMLElement).closest('button')) setMenuOpen(false);
  });
  const toggleCustomBtn = document.createElement('button');
  toggleCustomBtn.textContent = '🎨 Personalitzar (K)';
  toolbar.appendChild(toggleCustomBtn);

  const toggleNotebookBtn = document.createElement('button');
  toggleNotebookBtn.textContent = '📔 Quadern de Tasques (Q)';
  toolbar.appendChild(toggleNotebookBtn);

  const toggleEventsBtn = document.createElement('button');
  toggleEventsBtn.textContent = '🌦️ Estacions i Esdeveniments (E)';
  toolbar.appendChild(toggleEventsBtn);

  const toggleGroupBtn = document.createElement('button');
  toggleGroupBtn.textContent = '👥 Grup / Multi (G)';
  toolbar.appendChild(toggleGroupBtn);

  const toggleMobileWebBtn = document.createElement('button');
  toggleMobileWebBtn.textContent = '📱 Mòbil / Mapa OSM (M)';
  toolbar.appendChild(toggleMobileWebBtn);

  const toggleHqBtn = document.createElement('button');
  toggleHqBtn.textContent = '🏛️ Oficina Foto-Film (H)';
  toolbar.appendChild(toggleHqBtn);

  const toggleCarriletBtn = document.createElement('button');
  toggleCarriletBtn.textContent = '🚌 Carrilet (B)';
  toolbar.appendChild(toggleCarriletBtn);

  // Panells flotants
  const customPanel = document.createElement('aside');
  customPanel.style.cssText =
    'position:fixed;top:96px;left:12px;width:min(340px,calc(100vw - 24px));max-height:min(74vh,calc(100dvh - 110px));overflow-y:auto;background:rgba(15,23,42,0.93);backdrop-filter:blur(10px);border:1px solid rgba(255,255,255,0.2);border-radius:12px;padding:14px;display:none;z-index:30;font-size:13px;color:#f8fafc;';
  document.body.appendChild(customPanel);

  const notebookPanel = document.createElement('aside');
  notebookPanel.style.cssText =
    'position:fixed;top:96px;left:12px;width:min(370px,calc(100vw - 24px));max-height:min(74vh,calc(100dvh - 110px));overflow-y:auto;background:rgba(15,23,42,0.94);backdrop-filter:blur(10px);border:1px solid rgba(251,191,36,0.35);border-radius:12px;padding:14px;display:none;z-index:31;font-size:13px;color:#f8fafc;';
  document.body.appendChild(notebookPanel);

  const eventsPanel = document.createElement('aside');
  eventsPanel.style.cssText =
    'position:fixed;top:96px;left:12px;width:min(390px,calc(100vw - 24px));max-height:min(74vh,calc(100dvh - 110px));overflow-y:auto;background:rgba(15,23,42,0.94);backdrop-filter:blur(10px);border:1px solid rgba(56,189,248,0.35);border-radius:12px;padding:14px;display:none;z-index:31;font-size:13px;color:#f8fafc;';
  document.body.appendChild(eventsPanel);

  const carriletPanel = document.createElement('aside');
  carriletPanel.style.cssText =
    'position:fixed;top:96px;left:12px;width:min(390px,calc(100vw - 24px));max-height:min(74vh,calc(100dvh - 110px));overflow-y:auto;background:rgba(15,23,42,0.94);backdrop-filter:blur(10px);border:1px solid rgba(245,158,11,0.45);border-radius:12px;padding:14px;display:none;z-index:31;font-size:13px;color:#f8fafc;';
  document.body.appendChild(carriletPanel);

  const groupPanel = document.createElement('aside');
  groupPanel.style.cssText =
    'position:fixed;top:96px;left:12px;width:min(395px,calc(100vw - 24px));max-height:min(74vh,calc(100dvh - 110px));overflow-y:auto;background:rgba(15,23,42,0.94);backdrop-filter:blur(10px);border:1px solid rgba(16,185,129,0.4);border-radius:12px;padding:14px;display:none;z-index:31;font-size:13px;color:#f8fafc;';
  document.body.appendChild(groupPanel);

  const mobileWebPanel = document.createElement('aside');
  mobileWebPanel.style.cssText =
    'position:fixed;top:96px;right:12px;width:min(350px,calc(100vw - 24px));max-height:min(76vh,calc(100dvh - 110px));overflow-y:auto;background:linear-gradient(180deg,#0f172a,#1e293b);border:3px solid #475569;border-radius:24px;padding:14px;display:none;z-index:32;font-size:13px;color:#f8fafc;box-shadow:0 18px 40px rgba(0,0,0,0.55);';
  document.body.appendChild(mobileWebPanel);

  const hqPanel = document.createElement('aside');
  hqPanel.style.cssText =
    'position:fixed;top:96px;right:12px;width:min(380px,calc(100vw - 24px));max-height:min(74vh,calc(100dvh - 110px));overflow-y:auto;background:rgba(15,23,42,0.94);backdrop-filter:blur(10px);border:1px solid rgba(255,255,255,0.2);border-radius:12px;padding:14px;display:none;z-index:30;font-size:13px;color:#f8fafc;';
  document.body.appendChild(hqPanel);

  let activeCustomTab: 'character' | 'gear' = 'character';

  const renderCarriletPanel = () => {
    const status = carrilet.getStatus(player.position);
    const stops = carrilet.getStops();

    const stopsHtml = stops
      .map((s) => {
        const isHere = status.atStop?.id === s.id;
        const disabled = !status.atStop || isHere || status.phase === 'waiting' ? 'disabled' : '';
        return `
          <div style="margin:5px 0;padding:7px;border-radius:8px;background:${isHere ? 'rgba(245,158,11,0.16)' : 'rgba(255,255,255,0.05)'};border:1px solid ${isHere ? 'rgba(245,158,11,0.45)' : 'rgba(255,255,255,0.1)'};">
            <div style="display:flex;justify-content:space-between;align-items:center;">
              <strong>${isHere ? '📍 ' : '🚌 '}${s.name}</strong>
              <button data-carrilet-dest="${s.id}" ${disabled} style="font-size:11px;padding:3px 8px;background:#0284c7;">
                ${isHere ? 'Ets aquí' : 'Anar-hi'}
              </button>
            </div>
            <small style="color:#cbd5e1;">${s.description}</small>
          </div>
        `;
      })
      .join('');

    carriletPanel.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
        <strong>🚌 Carrilet / Bus Urbà de Calella</strong>
        <span style="font-size:11px;color:#fbbf24;">Sense teletransport</span>
      </div>
      <div style="margin-bottom:10px;padding:8px;border-radius:8px;background:${status.atStop ? 'rgba(16,185,129,0.14)' : 'rgba(245,158,11,0.12)'};border:1px solid ${status.atStop ? 'rgba(16,185,129,0.4)' : 'rgba(245,158,11,0.35)'};">
        ${
          status.phase === 'waiting'
            ? `<strong style="color:#fde68a;">⏳ El Carrilet arriba en ${status.waitRemainingSec.toFixed(1)} s...</strong><br/>
               <small>Destinació: ${status.destinationStop?.name ?? ''}</small><br/>
               <button id="btn-cancel-carrilet" style="margin-top:6px;font-size:11px;">Cancel·lar</button>`
            : status.atStop
              ? `<strong style="color:#6ee7b7;">✅ Ets a la parada: ${status.atStop.name}</strong><br/>
                 <small>Tria a quina parada de Calella vols que et porti el Carrilet.</small>`
              : `<strong>🚶 No ets a cap parada</strong><br/>
                 <small>Apropa’t caminant a una parada de bus/carrilet. La més propera és <b>${status.nearestStop.name}</b> (a <b>${status.distanceToNearestM} m</b>).</small>`
        }
      </div>
      ${lastCarriletNotice ? `<div style="margin-bottom:8px;padding:6px;background:rgba(56,189,248,0.15);border-radius:6px;color:#bae6fd;"><small>${lastCarriletNotice}</small></div>` : ''}
      <div>
        <strong>Parades disponibles:</strong>
        ${stopsHtml}
      </div>
    `;

    carriletPanel.querySelectorAll<HTMLButtonElement>('[data-carrilet-dest]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const res = carrilet.requestRide(player.position, btn.dataset.carriletDest!);
        lastCarriletNotice = res.message;
        renderCarriletPanel();
        syncUi();
      });
    });

    carriletPanel.querySelector('#btn-cancel-carrilet')?.addEventListener('click', () => {
      carrilet.cancelRide();
      lastCarriletNotice = 'Viatge en Carrilet cancel·lat.';
      renderCarriletPanel();
      syncUi();
    });
  };

  const renderGroupPanel = () => {
    const bots = multiplayerBots.getBotStates(player.position);
    const groupMembers = multiplayerBots.getGroupMembers();
    const camState = cameraSystem.getState();

    const activeGroupHtml =
      groupMembers.length === 0
        ? '<small style="color:#94a3b8;">Encara no vas en grup. Obre els <b>Missatges del Mòbil (M)</b> per veure on es troben els altres fotògrafs i anar-hi caminant o amb el Carrilet.</small>'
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
        <span style="font-size:11px;color:#fbbf24;">+12 🎟️/company · +30 🎟️ Foto Grup</span>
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
      <div>
        <strong>Altres jugadors a Calella:</strong>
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
        activeMobileTab = 'messages';
        mobileWebPanel.style.display = 'block';
        renderMobileWebPanel();
      });
    });
  };

  const renderEventsPanel = () => {
    const env = environment.getState();
    const events = livingEvents.getEvents();

    const seasonButtons = (['primavera', 'estiu', 'tardor', 'hivern'] as SeasonType[])
      .map(
        (s) =>
          `<button data-season="${s}" style="flex:1;padding:4px 6px;${env.season === s ? 'border:1px solid #38bdf8;background:#0369a1;' : ''}">${SEASON_LABELS[s]}</button>`
      )
      .join('');

    const timeButtons = (['dia', 'capvespre', 'nit'] as TimeOfDay[])
      .map(
        (t) =>
          `<button data-time="${t}" style="flex:1;padding:4px 6px;${env.timeOfDay === t ? 'border:1px solid #f59e0b;background:#b45309;' : ''}">${t.toUpperCase()}</button>`
      )
      .join('');

    const weatherButtons = (
      ['assolellat', 'nuvol', 'plujos', 'temporal_llevant', 'boira_matinal'] as WeatherType[]
    )
      .map(
        (w) =>
          `<button data-weather="${w}" style="margin:2px;padding:4px 7px;${env.weather === w ? 'border:1px solid #38bdf8;background:#0284c7;' : ''}">${WEATHER_LABELS[w]}</button>`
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

    eventsPanel.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
        <strong>🌦️ Estacions, Clima i Vida a Calella</strong>
      </div>
      <div style="margin-bottom:8px;">
        <small style="color:#94a3b8;">Estació de l'any (condiciona clima i festes):</small>
        <div style="display:flex;gap:4px;margin-top:4px;">${seasonButtons}</div>
      </div>
      <div style="margin-bottom:8px;">
        <small style="color:#94a3b8;">Franja horària:</small>
        <div style="display:flex;gap:4px;margin-top:4px;">${timeButtons}</div>
      </div>
      <div style="margin-bottom:10px;">
        <small style="color:#94a3b8;">Fenomen meteorològic (Onatge: ${env.waveHeightM.toFixed(1)} m):</small><br/>
        <div style="margin-top:4px;">${weatherButtons}</div>
      </div>
      <div>
        <strong>📸 Esdeveniments i Fauna Fotografiables:</strong>
        ${eventsListHtml}
      </div>
    `;

    eventsPanel.querySelectorAll<HTMLButtonElement>('[data-season]').forEach((btn) => {
      btn.addEventListener('click', () => {
        environment.setAutoCycle(false);
        environment.setSeason(btn.dataset.season as SeasonType, true);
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
        carriletPanel.style.display = 'block';
        renderCarriletPanel();
        renderEventsPanel();
      });
    });
  };

  const renderCommunityCardsHtml = (prefix: string, entries: CommunityPhotoEntry[]): string => {
    if (entries.length === 0) {
      return '<small style="color:#94a3b8;">Encara no hi ha fotografies en aquesta llista.</small>';
    }
    return entries
      .map((entry) => {
        const starButtons = entry.isOwnPhoto
          ? '<small style="color:#94a3b8;">La teva foto (pendent de vots d’altres)</small>'
          : [1, 2, 3, 4, 5]
              .map((star) => {
                const selected = entry.myVote === star;
                return `<button data-rate-prefix="${prefix}" data-photo-id="${entry.id}" data-stars="${star}" style="padding:3px 7px;${selected ? 'background:#f59e0b;color:#0f172a;font-weight:700;' : ''}" ${entry.myVote !== undefined ? 'disabled' : ''}>${star}★</button>`;
              })
              .join(' ');

        const coordText = `${entry.geoCoord.lat.toFixed(5)}, ${entry.geoCoord.lon.toFixed(5)}`;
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
              📍 GPS: ${coordText}
            </small>
            <div style="display:flex;gap:6px;margin-bottom:6px;flex-wrap:wrap;">
              <a href="${entry.osmUrl}" target="_blank" rel="noopener noreferrer" style="color:#38bdf8;font-size:12px;text-decoration:none;border:1px solid rgba(56,189,248,0.45);border-radius:6px;padding:3px 7px;">
                🗺️ Obrir a OpenStreetMap
              </a>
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
        selectedMapPhotoId = btn.dataset.focusOsm!;
        activeMobileTab = 'map';
        mobileWebPanel.style.display = 'block';
        renderMobileWebPanel();
      });
    });
  };

  const renderMobileMapTab = (): string => {
    const playerGeo = loader.localToLatLon(player.position.x, player.position.z);
    const playerOsmUrl = loader.buildOpenStreetMapUrl(playerGeo.lat, playerGeo.lon);
    const allPhotos = communityGallery.getAllEntries();
    const bounds = loader.getPlayableBounds();

    const projectToPercent = (lat: number, lon: number) => {
      const local = loader.latLonToLocal(lat, lon, 0);
      const px = THREE.MathUtils.clamp(((local.x - bounds.minX) / (bounds.maxX - bounds.minX)) * 100, 5, 95);
      const py = THREE.MathUtils.clamp(((local.z - bounds.minZ) / (bounds.maxZ - bounds.minZ)) * 100, 5, 95);
      return { px, py };
    };

    const playerPt = projectToPercent(playerGeo.lat, playerGeo.lon);

    const pinsHtml = allPhotos
      .map((entry) => {
        const pt = projectToPercent(entry.geoCoord.lat, entry.geoCoord.lon);
        const isSelected = selectedMapPhotoId === entry.id;
        const color = entry.isOwnPhoto ? '#f59e0b' : '#10b981';
        return `<button data-pin-id="${entry.id}" title="${entry.locationName}" style="position:absolute;left:${pt.px}%;top:${pt.py}%;transform:translate(-50%,-50%);width:${isSelected ? '18px' : '14px'};height:${isSelected ? '18px' : '14px'};border-radius:50%;padding:0;background:${color};border:2px solid ${isSelected ? '#ffffff' : '#0f172a'};z-index:${isSelected ? 5 : 2};"></button>`;
      })
      .join('');

    const selectedEntry =
      allPhotos.find((p) => p.id === selectedMapPhotoId) ?? allPhotos[0] ?? null;

    const selectedCard = selectedEntry
      ? `
        <div style="margin-top:8px;padding:8px;background:rgba(255,255,255,0.08);border-radius:10px;">
          <img src="${selectedEntry.dataUrl}" alt="${selectedEntry.locationName}" style="width:100%;height:110px;object-fit:cover;border-radius:6px;margin-bottom:6px;" />
          <strong>${selectedEntry.locationName}</strong><br/>
          <small style="color:#7dd3fc;">GPS: ${selectedEntry.geoCoord.lat.toFixed(5)}, ${selectedEntry.geoCoord.lon.toFixed(5)}</small><br/>
          <small style="color:#cbd5e1;">${selectedEntry.authorAlias} · ${selectedEntry.lens} · ${selectedEntry.shutterLabel}</small>
          <div style="display:flex;gap:6px;margin-top:6px;flex-wrap:wrap;">
            <a href="${selectedEntry.osmUrl}" target="_blank" rel="noopener noreferrer" style="color:#f8fafc;background:#0284c7;font-size:12px;text-decoration:none;border-radius:6px;padding:5px 8px;">
              🗺️ Veure a OpenStreetMap
            </a>
            <button id="btn-map-carrilet" style="font-size:12px;padding:5px 8px;">
              🚌 Parada Carrilet: ${carrilet.getNearestStopToLatLon(selectedEntry.geoCoord.lat, selectedEntry.geoCoord.lon).stop.name}
            </button>
          </div>
        </div>
      `
      : '';

    return `
      <div style="margin-bottom:8px;padding:7px;background:rgba(56,189,248,0.12);border:1px solid rgba(56,189,248,0.3);border-radius:8px;">
        <small style="color:#bae6fd;">📍 La teva posició actual a Calella:</small><br/>
        <strong>${playerGeo.lat.toFixed(5)}, ${playerGeo.lon.toFixed(5)}</strong>
        <a href="${playerOsmUrl}" target="_blank" rel="noopener noreferrer" style="float:right;color:#38bdf8;font-size:12px;text-decoration:none;">
          OSM ↗
        </a>
      </div>
      <div style="position:relative;width:100%;height:175px;border-radius:10px;overflow:hidden;border:1px solid rgba(255,255,255,0.2);background:linear-gradient(180deg,#334155 0%,#475569 58%,#0369a1 62%,#0ea5e9 100%);">
        <span style="position:absolute;top:6px;left:8px;font-size:10px;color:#cbd5e1;">Capaspre / N-II / Parc Dalmau</span>
        <span style="position:absolute;bottom:6px;right:8px;font-size:10px;color:#e0f2fe;">Mar Mediterrània</span>
        <div title="Tu ets aquí" style="position:absolute;left:${playerPt.px}%;top:${playerPt.py}%;transform:translate(-50%,-50%);width:12px;height:12px;border-radius:50%;background:#38bdf8;border:2px solid #ffffff;z-index:6;"></div>
        ${pinsHtml}
      </div>
      <div style="display:flex;justify-content:space-between;font-size:11px;color:#94a3b8;margin-top:4px;">
        <span>🔵 Tu</span><span>🟠 Les teves fotos</span><span>🟢 Altres jugadors</span>
      </div>
      ${selectedCard}
    `;
  };

  const renderMobileWebPanel = () => {
    const tabs = `
      <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid rgba(255,255,255,0.14);padding-bottom:8px;margin-bottom:8px;">
        <strong>📱 fotofilmcalella.cat</strong>
        <span>🎟️ ${playerProfile.tickets}</span>
      </div>
      <div style="display:flex;gap:4px;margin-bottom:8px;">
        <button id="mob-tab-map" style="flex:1;padding:5px;${activeMobileTab === 'map' ? 'border:1px solid #38bdf8;' : ''}">🗺️ Mapa</button>
        <button id="mob-tab-messages" style="flex:1;padding:5px;${activeMobileTab === 'messages' ? 'border:1px solid #f59e0b;' : ''}">💬 Missatges</button>
        <button id="mob-tab-gallery" style="flex:1;padding:5px;${activeMobileTab === 'gallery' ? 'border:1px solid #38bdf8;' : ''}">🖼️ Galeria</button>
        <button id="mob-tab-mine" style="flex:1;padding:5px;${activeMobileTab === 'mine' ? 'border:1px solid #38bdf8;' : ''}">📷 Meves</button>
      </div>
    `;

    if (activeMobileTab === 'map') {
      mobileWebPanel.innerHTML = `${tabs}${renderMobileMapTab()}`;
      mobileWebPanel.querySelectorAll<HTMLButtonElement>('[data-pin-id]').forEach((btn) => {
        btn.addEventListener('click', () => {
          selectedMapPhotoId = btn.dataset.pinId!;
          renderMobileWebPanel();
        });
      });
      mobileWebPanel.querySelector('#btn-map-carrilet')?.addEventListener('click', () => {
        carriletPanel.style.display = 'block';
        renderCarriletPanel();
      });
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
        ${tabs}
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
    } else if (activeMobileTab === 'gallery') {
      mobileWebPanel.innerHTML = `
        ${tabs}
        ${lastCommunityNotice ? `<div style="margin-bottom:8px;padding:6px;background:rgba(56,189,248,0.16);border-radius:6px;color:#bae6fd;"><small>${lastCommunityNotice}</small></div>` : ''}
        ${renderCommunityCardsHtml('mobile', communityGallery.getOtherPlayersEntries())}
      `;
      bindCommunityInteractions(mobileWebPanel, 'mobile', () => {
        renderMobileWebPanel();
        if (hqPanel.style.display === 'block') renderHqPanel();
      });
    } else {
      const own = communityGallery.getAllEntries().filter((e) => e.isOwnPhoto);
      mobileWebPanel.innerHTML = `
        ${tabs}
        ${renderCommunityCardsHtml('mobile_own', own)}
      `;
      bindCommunityInteractions(mobileWebPanel, 'mobile_own', () => renderMobileWebPanel());
    }

    mobileWebPanel.querySelector('#mob-tab-map')?.addEventListener('click', () => {
      activeMobileTab = 'map';
      renderMobileWebPanel();
    });
    mobileWebPanel.querySelector('#mob-tab-messages')?.addEventListener('click', () => {
      activeMobileTab = 'messages';
      renderMobileWebPanel();
    });
    mobileWebPanel.querySelector('#mob-tab-gallery')?.addEventListener('click', () => {
      activeMobileTab = 'gallery';
      renderMobileWebPanel();
    });
    mobileWebPanel.querySelector('#mob-tab-mine')?.addEventListener('click', () => {
      activeMobileTab = 'mine';
      renderMobileWebPanel();
    });
  };

  const renderNotebookPanel = () => {
    const officeStatus = office.getStatus(player.position, playerProfile);
    const nextExercise = COURSE_EXERCISES.find(
      (ex) => !playerProfile.completedCourseExercises.includes(ex.id)
    );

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

    notebookPanel.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
        <strong>📔 Quadern de Tasques</strong>
        <span>🎟️ ${playerProfile.tickets} · 🏅 ${playerProfile.badges.length}</span>
      </div>

      <div style="margin-bottom:10px;padding:8px;background:rgba(56,189,248,0.14);border:1px solid rgba(56,189,248,0.35);border-radius:8px;">
        <strong>👀 Comunitat i Mapa OpenStreetMap</strong><br/>
        <small>Mira les fotos dels altres jugadors o consulta les coordenades reals a OpenStreetMap.</small><br/>
        <div style="display:flex;gap:6px;margin-top:6px;">
          <button id="btn-notebook-view-others" style="flex:1;background:#0284c7;border-color:#38bdf8;">
            🖼️ Fotos dels altres
          </button>
          <button id="btn-notebook-open-osm" style="flex:1;">
            🗺️ Mapa OSM
          </button>
        </div>
      </div>

      <div style="margin-bottom:10px;padding:8px;background:rgba(245,158,11,0.12);border:1px solid rgba(245,158,11,0.3);border-radius:8px;">
        <strong>📥 Entregues pendents: ${officeStatus.pendingCount}</strong><br/>
        <small>${
          officeStatus.emailUnlocked
            ? 'Pots entregar des de l’Oficina o per Email.'
            : `Porta les fotos a la Fàbrica Llobet-Guri (a ${officeStatus.distanceToOfficeM} m).`
        }</small>
      </div>

      <div style="margin-bottom:8px;">
        <strong>🎓 Curs Foto-Film (${playerProfile.completedCourseExercises.length}/16) — Premi en cada repte:</strong>
        ${
          nextExercise
            ? `<div style="margin:6px 0;padding:8px;background:rgba(255,255,255,0.08);border-radius:8px;">
                <strong>Repte actual #${nextExercise.id}: ${nextExercise.title}</strong><br/>
                <small>${nextExercise.objective}</small><br/>
                <small style="color:#fbbf24;">Premi: ${nextExercise.rewardSummary}</small><br/>
                <button id="btn-notebook-complete-ex" data-ex="${nextExercise.id}" style="margin-top:6px;">
                  🏆 Completar i cobrar premi
                </button>
              </div>`
            : '<div style="margin:6px 0;color:#86efac;"><strong>🎓 Tots els reptes completats! Diploma d’Enquadrament obtingut.</strong></div>'
        }
      </div>

      <details>
        <summary style="cursor:pointer;color:#cbd5e1;margin-bottom:4px;">Veure tots els 16 reptes i premis</summary>
        ${courseListHtml}
      </details>
    `;

    notebookPanel.querySelector('#btn-notebook-view-others')?.addEventListener('click', () => {
      activeMobileTab = 'gallery';
      mobileWebPanel.style.display = 'block';
      renderMobileWebPanel();
    });

    notebookPanel.querySelector('#btn-notebook-open-osm')?.addEventListener('click', () => {
      activeMobileTab = 'map';
      mobileWebPanel.style.display = 'block';
      renderMobileWebPanel();
    });

    const exBtn = notebookPanel.querySelector<HTMLButtonElement>('#btn-notebook-complete-ex');
    exBtn?.addEventListener('click', () => {
      const res = hq.completeCourseExercise(Number(exBtn.dataset.ex), playerProfile);
      lastOfficeNotice = res.message;
      renderNotebookPanel();
      if (hqPanel.style.display === 'block') renderHqPanel();
      syncUi();
    });
  };

  const renderCustomPanel = () => {
    const camState = cameraSystem.getState();

    const tabHeader = `
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
        <strong>🎨 Personalització</strong>
        <span>🎟️ ${playerProfile.tickets}</span>
      </div>
      <div style="display:flex;gap:6px;margin-bottom:10px;">
        <button id="tab-char" style="flex:1;${activeCustomTab === 'character' ? 'border:1px solid #38bdf8;' : ''}">👤 Personatge</button>
        <button id="tab-gear" style="flex:1;${activeCustomTab === 'gear' ? 'border:1px solid #38bdf8;' : ''}">📷 Càmera i Lents</button>
      </div>
    `;

    if (activeCustomTab === 'character') {
      const c = playerProfile.character;
      customPanel.innerHTML = `
        ${tabHeader}
        <label style="display:block;margin-bottom:6px;">To de pell:
          <select id="cust-skin" style="width:100%;margin-top:2px;">
            ${SKIN_TONES.map((s) => `<option value="${s.id}" ${c.skinTone === s.id ? 'selected' : ''}>${s.label}</option>`).join('')}
          </select>
        </label>
        <label style="display:block;margin-bottom:6px;">Pentinat:
          <select id="cust-hair" style="width:100%;margin-top:2px;">
            ${HAIR_STYLES.map((h) => `<option value="${h.id}" ${c.hairStyle === h.id ? 'selected' : ''}>${h.label}</option>`).join('')}
          </select>
        </label>
        <div style="display:flex;gap:8px;margin-bottom:6px;">
          <label style="flex:1;">Cabell: <input id="cust-hair-color" type="color" value="${c.hairColor}" /></label>
          <label style="flex:1;">Jaqueta: <input id="cust-jacket" type="color" value="${c.jacketColor}" /></label>
          <label style="flex:1;">Pantalons: <input id="cust-pants" type="color" value="${c.pantsColor}" /></label>
        </div>
        <label style="display:block;margin-bottom:6px;">Barret:
          <select id="cust-hat" style="width:100%;margin-top:2px;">
            ${HAT_STYLES.map((h) => {
              const unlocked = customizationManager.isUnlocked(h.id, h.costTickets, playerProfile);
              const tag = unlocked ? '' : ` (${h.costTickets} 🎟️)`;
              return `<option value="${h.id}" ${c.hat === h.id ? 'selected' : ''}>${h.label}${tag}</option>`;
            }).join('')}
          </select>
        </label>
        <label style="display:block;margin-bottom:6px;">Ulleres:
          <select id="cust-glasses" style="width:100%;margin-top:2px;">
            ${GLASSES_STYLES.map((g) => {
              const unlocked = customizationManager.isUnlocked(g.id, g.costTickets, playerProfile);
              const tag = unlocked ? '' : ` (${g.costTickets} 🎟️)`;
              return `<option value="${g.id}" ${c.glasses === g.id ? 'selected' : ''}>${g.label}${tag}</option>`;
            }).join('')}
          </select>
        </label>
        <label style="display:block;margin-bottom:6px;">Posat (Autoretrats):
          <select id="cust-pose" style="width:100%;margin-top:2px;">
            ${AVATAR_POSES.map((p) => `<option value="${p.id}" ${c.pose === p.id ? 'selected' : ''}>${p.label}</option>`).join('')}
          </select>
        </label>
        <div style="display:flex;justify-content:space-between;align-items:center;margin-top:6px;">
          <label><input id="cust-backpack" type="checkbox" ${c.hasBackpack ? 'checked' : ''} /> Motxilla fotogràfica</label>
          <label>Corretja: <input id="cust-strap" type="color" value="${c.strapColor}" /></label>
        </div>
      `;

      const applyChar = () => {
        player.setCharacterCustomization(playerProfile.character);
        customizationManager.save(playerProfile);
      };

      customPanel.querySelector('#cust-skin')?.addEventListener('change', (e) => {
        playerProfile.character.skinTone = (e.target as HTMLSelectElement).value;
        applyChar();
      });
      customPanel.querySelector('#cust-hair')?.addEventListener('change', (e) => {
        playerProfile.character.hairStyle = (e.target as HTMLSelectElement).value as HairStyle;
        applyChar();
      });
      customPanel.querySelector('#cust-hair-color')?.addEventListener('input', (e) => {
        playerProfile.character.hairColor = (e.target as HTMLInputElement).value;
        applyChar();
      });
      customPanel.querySelector('#cust-jacket')?.addEventListener('input', (e) => {
        playerProfile.character.jacketColor = (e.target as HTMLInputElement).value;
        applyChar();
      });
      customPanel.querySelector('#cust-pants')?.addEventListener('input', (e) => {
        playerProfile.character.pantsColor = (e.target as HTMLInputElement).value;
        applyChar();
      });
      customPanel.querySelector('#cust-strap')?.addEventListener('input', (e) => {
        playerProfile.character.strapColor = (e.target as HTMLInputElement).value;
        applyChar();
      });
      customPanel.querySelector('#cust-backpack')?.addEventListener('change', (e) => {
        playerProfile.character.hasBackpack = (e.target as HTMLInputElement).checked;
        applyChar();
      });
      customPanel.querySelector('#cust-pose')?.addEventListener('change', (e) => {
        playerProfile.character.pose = (e.target as HTMLSelectElement).value as AvatarPose;
        applyChar();
      });
      customPanel.querySelector('#cust-hat')?.addEventListener('change', (e) => {
        const val = (e.target as HTMLSelectElement).value as HatStyle;
        const opt = HAT_STYLES.find((x) => x.id === val);
        customizationManager.unlockOrEquipOption(val, opt?.costTickets ?? 0, playerProfile, () => {
          playerProfile.character.hat = val;
        });
        applyChar();
        renderCustomPanel();
      });
      customPanel.querySelector('#cust-glasses')?.addEventListener('change', (e) => {
        const val = (e.target as HTMLSelectElement).value as GlassesStyle;
        const opt = GLASSES_STYLES.find((x) => x.id === val);
        customizationManager.unlockOrEquipOption(val, opt?.costTickets ?? 0, playerProfile, () => {
          playerProfile.character.glasses = val;
        });
        applyChar();
        renderCustomPanel();
      });
    } else {
      const g = playerProfile.gear;
      customPanel.innerHTML = `
        ${tabHeader}
        <label style="display:block;margin-bottom:6px;">Cos de càmera equipat:
          <select id="gear-camera" style="width:100%;margin-top:2px;">
            ${playerProfile.unlockedCameras.map((cam) => `<option value="${cam}" ${camState.activeCamera === cam ? 'selected' : ''}>${cam}</option>`).join('')}
          </select>
        </label>
        <label style="display:block;margin-bottom:6px;">Objectiu equipat:
          <select id="gear-lens" style="width:100%;margin-top:2px;">
            ${playerProfile.unlockedLenses.map((l) => `<option value="${l}" ${camState.activeLens === l ? 'selected' : ''}>${l}</option>`).join('')}
          </select>
        </label>
        <label style="display:block;margin-bottom:6px;">Acabat del cos:
          <select id="gear-finish" style="width:100%;margin-top:2px;">
            ${CAMERA_FINISHES.map((f) => {
              const unlocked = customizationManager.isUnlocked(f.id, f.costTickets, playerProfile);
              return `<option value="${f.id}" ${g.cameraFinish === f.id ? 'selected' : ''}>${f.label}${unlocked ? '' : ` (${f.costTickets} 🎟️)`}</option>`;
            }).join('')}
          </select>
        </label>
        <label style="display:block;margin-bottom:6px;">Anell de l'objectiu:
          <select id="gear-ring" style="width:100%;margin-top:2px;">
            ${LENS_RINGS.map((r) => {
              const unlocked = customizationManager.isUnlocked(r.id, r.costTickets, playerProfile);
              return `<option value="${r.id}" ${g.lensRing === r.id ? 'selected' : ''}>${r.label}${unlocked ? '' : ` (${r.costTickets} 🎟️)`}</option>`;
            }).join('')}
          </select>
        </label>
        <label style="display:block;margin-bottom:6px;">Accessori físic:
          <select id="gear-acc" style="width:100%;margin-top:2px;">
            ${CAMERA_ACCESSORIES.map((a) => {
              const unlocked = customizationManager.isUnlocked(a.id, a.costTickets, playerProfile);
              return `<option value="${a.id}" ${g.accessory === a.id ? 'selected' : ''}>${a.label}${unlocked ? '' : ` (${a.costTickets} 🎟️)`}</option>`;
            }).join('')}
          </select>
        </label>
        <label style="display:block;margin-bottom:6px;">Filtre òptic:
          <select id="gear-filter" style="width:100%;margin-top:2px;">
            ${OPTICAL_FILTERS.map((fl) => {
              const unlocked = customizationManager.isUnlocked(fl.id, fl.costTickets, playerProfile);
              return `<option value="${fl.id}" ${g.opticalFilter === fl.id ? 'selected' : ''}>${fl.label}${unlocked ? '' : ` (${fl.costTickets} 🎟️)`}</option>`;
            }).join('')}
          </select>
        </label>
        <div style="display:flex;gap:8px;margin-top:6px;">
          <label style="flex:1;">Grip: <input id="gear-grip" type="color" value="${g.gripColor}" /></label>
          <label style="flex:1;">Retícula visor: <input id="gear-reticle" type="color" value="${g.reticleColor}" /></label>
        </div>
      `;

      const applyGear = () => {
        cameraSystem.setGearCustomization(playerProfile.gear);
        customizationManager.save(playerProfile);
      };
      customPanel.querySelector('#gear-camera')?.addEventListener('change', (e) => {
        cameraSystem.selectCameraTier((e.target as HTMLSelectElement).value as CameraTierId, playerProfile);
        renderCustomPanel();
      });
      customPanel.querySelector('#gear-lens')?.addEventListener('change', (e) => {
        cameraSystem.selectLens((e.target as HTMLSelectElement).value as LensId, playerProfile);
        renderCustomPanel();
      });
      customPanel.querySelector('#gear-grip')?.addEventListener('input', (e) => {
        playerProfile.gear.gripColor = (e.target as HTMLInputElement).value;
        applyGear();
      });
      customPanel.querySelector('#gear-reticle')?.addEventListener('input', (e) => {
        playerProfile.gear.reticleColor = (e.target as HTMLInputElement).value;
        applyGear();
      });
      customPanel.querySelector('#gear-finish')?.addEventListener('change', (e) => {
        const val = (e.target as HTMLSelectElement).value as CameraFinish;
        const opt = CAMERA_FINISHES.find((x) => x.id === val);
        customizationManager.unlockOrEquipOption(val, opt?.costTickets ?? 0, playerProfile, () => {
          playerProfile.gear.cameraFinish = val;
        });
        applyGear();
        renderCustomPanel();
      });
      customPanel.querySelector('#gear-ring')?.addEventListener('change', (e) => {
        const val = (e.target as HTMLSelectElement).value as LensRingColor;
        const opt = LENS_RINGS.find((x) => x.id === val);
        customizationManager.unlockOrEquipOption(val, opt?.costTickets ?? 0, playerProfile, () => {
          playerProfile.gear.lensRing = val;
        });
        applyGear();
        renderCustomPanel();
      });
      customPanel.querySelector('#gear-acc')?.addEventListener('change', (e) => {
        const val = (e.target as HTMLSelectElement).value as CameraAccessory;
        const opt = CAMERA_ACCESSORIES.find((x) => x.id === val);
        customizationManager.unlockOrEquipOption(val, opt?.costTickets ?? 0, playerProfile, () => {
          playerProfile.gear.accessory = val;
        });
        applyGear();
        renderCustomPanel();
      });
      customPanel.querySelector('#gear-filter')?.addEventListener('change', (e) => {
        const val = (e.target as HTMLSelectElement).value as OpticalFilterType;
        const opt = OPTICAL_FILTERS.find((x) => x.id === val);
        customizationManager.unlockOrEquipOption(val, opt?.costTickets ?? 0, playerProfile, () => {
          playerProfile.gear.opticalFilter = val;
        });
        applyGear();
        renderCustomPanel();
      });
    }

    customPanel.querySelector('#tab-char')?.addEventListener('click', () => {
      activeCustomTab = 'character';
      renderCustomPanel();
    });
    customPanel.querySelector('#tab-gear')?.addEventListener('click', () => {
      activeCustomTab = 'gear';
      renderCustomPanel();
    });
  };

  const renderHqPanel = () => {
    const officeStatus = office.getStatus(player.position, playerProfile);

    const tabsHtml = `
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
        <strong>🏛️ Oficina Foto-Film Calella</strong>
        <span>🎟️ ${playerProfile.tickets} · 🏅 ${playerProfile.badges.length}</span>
      </div>
      <div style="display:flex;gap:6px;margin-bottom:10px;">
        <button id="hq-tab-office" style="flex:1;${activeHqTab === 'office' ? 'border:1px solid #f59e0b;' : ''}">📥 Taulell i Botiga</button>
        <button id="hq-tab-community" style="flex:1;${activeHqTab === 'community' ? 'border:1px solid #f59e0b;' : ''}">🖼️ Fotos dels Altres</button>
      </div>
    `;

    if (activeHqTab === 'community') {
      hqPanel.innerHTML = `
        ${tabsHtml}
        <small style="color:#94a3b8;display:block;margin-bottom:8px;">
          Visualitza i puntua les fotografies geolocalitzades d’altres jugadors (+2 🎟️ per votació) o obre-les a OpenStreetMap.
        </small>
        ${lastCommunityNotice ? `<div style="margin-bottom:8px;padding:6px;background:rgba(56,189,248,0.16);border-radius:6px;color:#bae6fd;"><small>${lastCommunityNotice}</small></div>` : ''}
        ${renderCommunityCardsHtml('hq', communityGallery.getAllEntries())}
      `;
      bindCommunityInteractions(hqPanel, 'hq', () => {
        renderHqPanel();
        if (mobileWebPanel.style.display === 'block') renderMobileWebPanel();
      });
    } else {
      const compButtons = COMPETITIONS.map((c) => {
        const disabled = c.membersOnly && !playerProfile.isMember ? 'disabled' : '';
        const active = activeCompetition === c.id ? 'border:1px solid #f59e0b;' : '';
        return `<button data-comp="${c.id}" ${disabled} style="margin:2px;${active}">${c.name}${c.membersOnly ? ' 🔒' : ''}</button>`;
      }).join('');

      const shopButtons = SHOP_CATALOG.map(
        (item) =>
          `<div style="margin:6px 0;padding:6px;background:rgba(255,255,255,0.06);border-radius:6px;">
            <strong>${item.name}</strong> (${item.costTickets} tiquets)<br/>
            <small>${item.description}</small><br/>
            <button data-buy="${item.id}" style="margin-top:4px;">Bescanviar</button>
          </div>`
      ).join('');

      const nextExercise = COURSE_EXERCISES.find(
        (ex) => !playerProfile.completedCourseExercises.includes(ex.id)
      );
      const randomLeagueTheme =
        SOCIAL_LEAGUE_THEMES[Math.floor(Math.random() * SOCIAL_LEAGUE_THEMES.length)];

      const deliverySection = `
        <div style="margin-bottom:10px;padding:8px;background:rgba(245,158,11,0.12);border:1px solid rgba(245,158,11,0.35);border-radius:8px;">
          <strong>📥 Taulell d'Entregues (${officeStatus.pendingCount} pendents)</strong><br/>
          <small>
            ${
              officeStatus.isAtOffice
                ? 'Ets dins l’Oficina de Foto-Film (Fàbrica Llobet-Guri).'
                : `Ets a ${officeStatus.distanceToOfficeM} m de la Fàbrica Llobet-Guri.`
            }
            ${
              officeStatus.emailUnlocked
                ? '<br/>📧 Enviament per Email desbloquejat (tens emblema)!'
                : '<br/>🔒 Aconsegueix 1 emblema per poder enviar fotos per Email.'
            }
          </small>
          <div style="display:flex;gap:6px;margin-top:6px;">
            <button id="btn-deliver-office" ${officeStatus.pendingCount === 0 || !officeStatus.isAtOffice ? 'disabled' : ''}>
              🏛️ Entregar aquí
            </button>
            <button id="btn-deliver-email" ${officeStatus.pendingCount === 0 || !officeStatus.emailUnlocked ? 'disabled' : ''}>
              📧 Enviar per Email
            </button>
          </div>
          ${lastOfficeNotice ? `<div style="margin-top:6px;color:#fde68a;"><small>${lastOfficeNotice}</small></div>` : ''}
        </div>
      `;

      hqPanel.innerHTML = `
        ${tabsHtml}
        ${deliverySection}
        <div style="margin-bottom:8px;">
          Estat: <strong>${playerProfile.isMember ? 'Soci/a oficial' : 'Visitant'}</strong>
          <button id="btn-toggle-member" style="margin-left:6px;">${playerProfile.isMember ? 'Carnet actiu' : 'Fer-se soci'}</button>
        </div>
        <div style="margin-bottom:8px;">
          <strong>Certamen actiu:</strong><br/>${compButtons}
          ${playerProfile.isMember && activeCompetition === 'lliga_social' ? `<div style="margin-top:4px;color:#fcd34d;"><small>Tema Lliga Social: <b>${randomLeagueTheme.title}</b> — ${randomLeagueTheme.rule}</small></div>` : ''}
        </div>
        <div style="margin-bottom:8px;">
          <strong>🎓 Curs d'Enquadrament (${playerProfile.completedCourseExercises.length}/16):</strong><br/>
          ${
            nextExercise
              ? `<small>#${nextExercise.id} ${nextExercise.title}: ${nextExercise.objective}</small><br/>
                 <small style="color:#fbbf24;">Premi: ${nextExercise.rewardSummary}</small><br/>
                 <button id="btn-complete-ex" data-ex="${nextExercise.id}" style="margin-top:4px;">🏆 Validar repte i cobrar premi</button>`
              : '<small>Diploma d’Enquadrament obtingut!</small>'
          }
        </div>
        <div>
          <strong>🛒 Botiga d'Equipament:</strong>
          ${shopButtons}
        </div>
      `;

      const handleDelivery = (method: 'presencial' | 'email') => {
        const env = environment.getState();
        const deliveredBatch = [...office.getPendingPhotos()];
        const res = office.deliverPendingPhotos(
          method,
          player.position,
          playerProfile,
          archivedPhotos,
          photoEvaluator,
          npcCrowd,
          exhibitions,
          album,
          {
            isTrainPassing: env.isTrainPassing,
            isLighthouseBeamVisible: env.timeOfDay === 'nit' || env.timeOfDay === 'capvespre',
          }
        );
        if (res.ok) {
          for (const p of deliveredBatch) {
            communityGallery.publishOwnPhoto(p);
          }
        }
        lastOfficeNotice = res.message;
        renderHqPanel();
        if (notebookPanel.style.display === 'block') renderNotebookPanel();
        if (mobileWebPanel.style.display === 'block') renderMobileWebPanel();
        syncUi();
      };

      hqPanel.querySelector('#btn-deliver-office')?.addEventListener('click', () => handleDelivery('presencial'));
      hqPanel.querySelector('#btn-deliver-email')?.addEventListener('click', () => handleDelivery('email'));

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

      hqPanel.querySelectorAll<HTMLButtonElement>('[data-buy]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const res = hq.buyItem(btn.dataset.buy!, playerProfile);
          lastOfficeNotice = res.message;
          renderHqPanel();
          if (customPanel.style.display === 'block') renderCustomPanel();
          syncUi();
        });
      });

      const exBtn = hqPanel.querySelector<HTMLButtonElement>('#btn-complete-ex');
      exBtn?.addEventListener('click', () => {
        const res = hq.completeCourseExercise(Number(exBtn.dataset.ex), playerProfile);
        lastOfficeNotice = res.message;
        renderHqPanel();
        if (notebookPanel.style.display === 'block') renderNotebookPanel();
        syncUi();
      });
    }

    hqPanel.querySelector('#hq-tab-office')?.addEventListener('click', () => {
      activeHqTab = 'office';
      renderHqPanel();
    });
    hqPanel.querySelector('#hq-tab-community')?.addEventListener('click', () => {
      activeHqTab = 'community';
      renderHqPanel();
    });
  };

  toggleCustomBtn.addEventListener('click', () => {
    const show = customPanel.style.display === 'none';
    notebookPanel.style.display = 'none';
    eventsPanel.style.display = 'none';
    groupPanel.style.display = 'none';
    customPanel.style.display = show ? 'block' : 'none';
    if (show) renderCustomPanel();
  });

  toggleNotebookBtn.addEventListener('click', () => {
    const show = notebookPanel.style.display === 'none';
    customPanel.style.display = 'none';
    eventsPanel.style.display = 'none';
    groupPanel.style.display = 'none';
    notebookPanel.style.display = show ? 'block' : 'none';
    if (show) renderNotebookPanel();
  });

  toggleEventsBtn.addEventListener('click', () => {
    const show = eventsPanel.style.display === 'none';
    customPanel.style.display = 'none';
    notebookPanel.style.display = 'none';
    groupPanel.style.display = 'none';
    eventsPanel.style.display = show ? 'block' : 'none';
    if (show) renderEventsPanel();
  });

  toggleCarriletBtn.addEventListener('click', () => {
    const show = carriletPanel.style.display === 'none';
    customPanel.style.display = 'none';
    notebookPanel.style.display = 'none';
    eventsPanel.style.display = 'none';
    groupPanel.style.display = 'none';
    carriletPanel.style.display = show ? 'block' : 'none';
    if (show) renderCarriletPanel();
  });

  toggleGroupBtn.addEventListener('click', () => {
    carriletPanel.style.display = 'none';
    const show = groupPanel.style.display === 'none';
    customPanel.style.display = 'none';
    notebookPanel.style.display = 'none';
    eventsPanel.style.display = 'none';
    groupPanel.style.display = show ? 'block' : 'none';
    if (show) renderGroupPanel();
  });

  toggleMobileWebBtn.addEventListener('click', () => {
    const show = mobileWebPanel.style.display === 'none';
    hqPanel.style.display = 'none';
    mobileWebPanel.style.display = show ? 'block' : 'none';
    if (show) renderMobileWebPanel();
  });

  toggleHqBtn.addEventListener('click', () => {
    const show = hqPanel.style.display === 'none';
    mobileWebPanel.style.display = 'none';
    hqPanel.style.display = show ? 'block' : 'none';
    if (show) renderHqPanel();
  });

  const syncUi = () => {
    const state = cameraSystem.getState();
    const env = environment.getState();
    const viewMode = player.getViewMode();
    const officeStatus = office.getStatus(player.position, playerProfile);

    if (viewModeBtn) {
      viewModeBtn.textContent =
        viewMode === 'third_person' ? 'Vista: 3a Persona (V)' : 'Vista: 1a Persona (V)';
      viewModeBtn.disabled = state.isMounted;
    }
    if (mountCamBtn) {
      mountCamBtn.textContent = state.isMounted ? 'Sortir Modo Foto (F)' : 'Modo Foto (F)';
    }
    if (statusLocationEl) {
      const locText = state.targetedLocation ? state.targetedLocation.name : 'Carrers de Calella';
      const pendingTag = officeStatus.pendingCount > 0 ? ` · 📥 ${officeStatus.pendingCount}` : '';
      const groupCount = multiplayerBots.getGroupMembers().length;
      const groupTag = groupCount > 0 ? ` · 👥 Grup: ${groupCount}` : '';
      const carriletStatus = carrilet.getStatus(player.position);
      const stopTag = carriletStatus.atStop ? ' · 🚌 Parada Carrilet (B)' : '';
      statusLocationEl.textContent = `📍 ${locText} · ${SEASON_LABELS[env.season]} · ${env.timeOfDay}/${WEATHER_LABELS[env.weather]} · 🎟️ ${playerProfile.tickets}${groupTag}${pendingTag}`;
    }

    const showCamHud = state.isMounted;
    if (viewfinderFrame) viewfinderFrame.style.display = showCamHud ? 'block' : 'none';
    if (cameraDialsPanel) cameraDialsPanel.style.display = showCamHud ? 'flex' : 'none';
    if (contactStrip) contactStrip.style.display = showCamHud ? 'flex' : 'none';

    if (guideOverlay && guideSvg) {
      guideOverlay.style.display = showCamHud && state.activeGuide !== 'none' ? 'block' : 'none';
      guideSvg.innerHTML = showCamHud ? renderGuideSvg(state.activeGuide, state.reticleColor) : '';
    }

    if (showCamHud) {
      const visibleLiving = livingEvents.detectVisibleSubjects(engine.camera);
      const groupCtx = multiplayerBots.detectGroupPhotoContext(engine.camera);
      const livingTag =
        visibleLiving.length > 0
          ? ` · ${visibleLiving.map((s) => LIVING_LABELS[s]).join(', ')}`
          : '';
      const groupHudTag = groupCtx.isGroupPhoto
        ? ' · 👥 FOTO DE GRUP!'
        : groupCtx.groupMemberCount > 0
          ? ` · 👥 En grup (${groupCtx.groupMemberCount})`
          : '';
      if (camPovTitle) {
        camPovTitle.textContent = `📷 Punt de Vista Càmera · ${state.activeCamera} (${state.activeLens})${livingTag}${groupHudTag}`;
      }
      if (camEvReadout) {
        camEvReadout.textContent = `${formatShutter(state.exposure.shutterSpeedSec)} · f/${state.exposure.aperture} · ISO ${state.exposure.iso} · ${state.exposure.focusDistanceM} m`;
      }
      if (shutterLabel) shutterLabel.textContent = formatShutter(state.exposure.shutterSpeedSec);
      if (apertureLabel) apertureLabel.textContent = `f/${state.exposure.aperture}`;
      if (isoLabel) isoLabel.textContent = `${state.exposure.iso}`;
      if (focusLabel) focusLabel.textContent = `${state.exposure.focusDistanceM} m`;

      if (apertureRange) apertureRange.disabled = state.activeCamera === 'mobil_basic';
      if (isoRange) isoRange.disabled = state.activeCamera === 'mobil_basic';
      if (focusRange) focusRange.disabled = state.activeCamera !== 'reflex_mirrorless';
      if (pauseBtn) {
        pauseBtn.textContent = state.isScenePaused ? 'Reprendre (P)' : 'Pausar (P)';
      }
    }
  };

  player.setOnViewModeChange(() => syncUi());
  cameraSystem.setOnStateChange(() => syncUi());

  cameraSystem.setOnPhotoCaptured(async (photo) => {
    photo.competition = activeCompetition;

    const labSettings = { ...DEFAULT_LAB_SETTINGS };
    if (photo.opticalFilter === 'polaritzador_cpl') {
      labSettings.contrast = 1.12;
      labSettings.saturation = 1.15;
    }

    photo.dataUrl = (await photoLab.processPhoto(photo, labSettings)).dataUrl;
    photo.isEdited = false;

    office.addPendingPhoto(photo);

    if (contactStrip) {
      const img = document.createElement('img');
      img.src = photo.dataUrl;
      img.title = `${photo.locationName} (${photo.geoCoord.lat.toFixed(5)}, ${photo.geoCoord.lon.toFixed(5)}) · clic per veure al Mapa OSM`;
      img.className = 'thumb';
      img.style.cursor = 'pointer';
      img.addEventListener('click', () => {
        selectedMapPhotoId = photo.id;
        activeMobileTab = 'map';
        mobileWebPanel.style.display = 'block';
        renderMobileWebPanel();
      });
      contactStrip.prepend(img);
    }

    if (hqPanel.style.display === 'block') renderHqPanel();
    if (notebookPanel.style.display === 'block') renderNotebookPanel();
    if (mobileWebPanel.style.display === 'block') renderMobileWebPanel();
    syncUi();
  });

  const triggerCapture = () => {
    const personCategory = npcCrowd.detectPersonCategoryInView(engine.camera);
    const livingSubjects = livingEvents.detectVisibleSubjects(engine.camera);
    const groupCtx = multiplayerBots.detectGroupPhotoContext(engine.camera);
    multiplayerBots.notifyPlayerShutter();
    cameraSystem.capturePhoto(
      personCategory,
      () => {
        if (viewfinderFrame) viewfinderFrame.style.display = 'none';
        if (cameraDialsPanel) cameraDialsPanel.style.display = 'none';
      },
      () => syncUi(),
      livingSubjects,
      groupCtx
    );
  };

  const touchMode = isTouchDevice();
  document.body.classList.toggle('is-touch', touchMode);
  const touchControls = touchMode
    ? new TouchControls(player, engine.renderer.domElement, {
        onToggleCamera: () => cameraSystem.toggleCamera(),
        onToggleView: () => player.toggleViewMode(),
        onShutter: () => triggerCapture(),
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

  viewModeBtn?.addEventListener('click', () => player.toggleViewMode());
  mountCamBtn?.addEventListener('click', () => cameraSystem.toggleCamera());
  pauseBtn?.addEventListener('click', () => cameraSystem.toggleScenePause());
  shutterBtn?.addEventListener('click', triggerCapture);

  lensSelect?.addEventListener('change', () => {
    cameraSystem.selectLens(lensSelect.value as LensId, playerProfile);
  });

  guideSelect?.addEventListener('change', () => {
    cameraSystem.selectGuide(guideSelect.value as CompositionGuide, playerProfile);
  });

  shutterRange?.addEventListener('input', () => {
    const speed = SHUTTER_SPEEDS_SEC[Number(shutterRange.value)] ?? 1 / 250;
    cameraSystem.updateExposure({ shutterSpeedSec: speed });
  });

  apertureRange?.addEventListener('input', () => {
    const ap = APERTURE_STOPS[Number(apertureRange.value)] ?? 5.6;
    cameraSystem.updateExposure({ aperture: ap });
  });

  isoRange?.addEventListener('input', () => {
    const iso = ISO_VALUES[Number(isoRange.value)] ?? 100;
    cameraSystem.updateExposure({ iso });
  });

  focusRange?.addEventListener('input', () => {
    cameraSystem.updateExposure({ focusDistanceM: Number(focusRange.value) });
  });

  window.addEventListener('keydown', (e) => {
    if (e.repeat) return;
    const target = e.target as HTMLElement | null;
    if (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName) && (target as HTMLInputElement).type !== 'range') return;
    if (e.code === 'KeyF') cameraSystem.toggleCamera();
    if (e.code === 'KeyP') cameraSystem.toggleScenePause();
    if (e.code === 'KeyH') toggleHqBtn.click();
    if (e.code === 'KeyK') toggleCustomBtn.click();
    if (e.code === 'KeyQ') toggleNotebookBtn.click();
    if (e.code === 'KeyE') toggleEventsBtn.click();
    if (e.code === 'KeyG') toggleGroupBtn.click();
    if (e.code === 'KeyB') toggleCarriletBtn.click();
    if (e.code === 'KeyM') toggleMobileWebBtn.click();
    if (e.code === 'Enter' && cameraSystem.isViewfinderActive()) triggerCapture();
    if (e.code === 'KeyT' && cameraSystem.isViewfinderActive()) {
      const tagged = cameraSystem.scanWithTelephoto();
      if (tagged && statusLocationEl) {
        statusLocationEl.textContent = `🔭 Marcat: ${tagged.name}`;
      }
    }
  });

  engine.onUpdate((deltaSec) => {
    const paused = cameraSystem.isPausedForPhoto();
    player.update(deltaSec, paused);
    environment.update(deltaSec, player.position, paused);
    livingEvents.update(deltaSec, paused);
    multiplayerBots.update(deltaSec, player.position, player.avatarGroup.rotation.y, paused);
    npcCrowd.update(deltaSec, paused);
    const viewfinderOn = cameraSystem.isViewfinderActive();
    if (viewfinderOn !== document.body.classList.contains('viewfinder-on')) {
      document.body.classList.toggle('viewfinder-on', viewfinderOn);
      touchControls?.setViewfinderActive(viewfinderOn);
    }
  });

  syncUi();
  engine.start();
}

bootstrap().catch((err) => console.error('Error iniciant Fotofilm Calella 3D:', err));
