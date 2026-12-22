import * as THREE from 'three';
import { buildCameraMesh, disposeObject } from '../AvatarBuilder';
import { PhotographerAvatar, type AvatarMotion } from '../PhotographerModel';
import {
  AVATAR_POSES,
  CAMERA_ACCESSORIES,
  CAMERA_FINISHES,
  CLOTHING_PALETTE,
  GLASSES_STYLES,
  HAIR_PALETTE,
  HAIR_STYLES,
  HAT_STYLES,
  LENS_RINGS,
  OPTICAL_FILTERS,
  SKIN_TONES,
  TOP_STYLES,
  type CosmeticOption,
  type CustomizationManager,
} from '../CustomizationManager';
import type { CameraSystem } from '../CameraSystem';
import type { PlayerController } from '../PlayerController';
import { SHOP_CATALOG, type FotofilmHQ } from '../FotofilmHQ';
import type {
  BadgeId,
  CameraTierId,
  CharacterCustomization,
  GearCustomization,
  LensId,
  PlayerProfile,
} from '../types';

/**
 * Full del personatge: pantalla completa per veure i personalitzar
 * el fotògraf/a (aparença) i el seu equip (càmeres, objectius i acabats),
 * amb una previsualització 3D en directe del mateix model que es veu al món.
 */

export interface CharacterSheetDeps {
  profile: PlayerProfile;
  customization: CustomizationManager;
  cameraSystem: CameraSystem;
  player: PlayerController;
  hq: FotofilmHQ;
  /** Es crida després de qualsevol canvi (tiquets, equip...) per refrescar el HUD. */
  onChanged?: () => void;
}

type SheetTab = 'aparenca' | 'camera';
type PreviewMode = 'cos' | 'camera';

const CAMERA_INFO: Record<CameraTierId, { label: string; icon: string; spec: string }> = {
  mobil_basic: {
    label: 'Mòbil bàsic',
    icon: '📱',
    spec: 'Zoom digital limitat i soroll de nit. Suficient per a les 16 pràctiques del curs.',
  },
  compacta_bridge: {
    label: 'Compacta / Bridge',
    icon: '📷',
    spec: "Zoom òptic moderat, compensació d'exposició i obturació esglaonada.",
  },
  reflex_mirrorless: {
    label: 'Rèflex / Mirrorless Full Frame',
    icon: '🎞️',
    spec: "Triangle d'exposició complet (1/2000 a 6 s), focus manual i sensor net de nit.",
  },
  reflex_4_3: {
    label: 'Rèflex Micro Quatre Terços',
    icon: '📷',
    spec: 'Cos lleuger i versàtil, amb sensor 4/3 i bon abast per a carrers i natura.',
  },
  reflex_medium_format: {
    label: 'Rèflex de mig format',
    icon: '📸',
    spec: 'Sensor gran, màxim detall i profunditat de color per a façanes i textures.',
  },
};

const LENS_INFO: Record<LensId, { label: string; spec: string }> = {
  '12mm': { label: 'Ultra gran angular 12 mm', spec: 'Perspectives molt àmplies per a places, platja i arquitectura.' },
  '18mm': { label: 'Gran angular 18 mm', spec: 'Carrers estrets, edificis sencers i escenes urbanes.' },
  '22mm': { label: 'Gran angular 22 mm', spec: 'Equilibri entre amplitud i proporció en façanes.' },
  '24mm': { label: 'Gran angular 24 mm', spec: 'Places estretes i panoràmiques des dels miradors.' },
  '45mm': { label: 'Fix natural 45 mm', spec: 'Perspectiva natural amb una mica més d’abast.' },
  '50mm': { label: 'Fix estàndard 50 mm', spec: 'Perspectiva natural per a façanes modernistes.' },
  '55mm': { label: 'Fix estàndard 55 mm', spec: 'Detall quotidià i retrats amb proporcions naturals.' },
  '85mm': { label: 'Retrat 85 mm', spec: 'Bokeh i màxima puntuació en retrats.' },
  '200mm': { label: 'Teleobjectiu 200 mm', spec: 'Detalls elevats i marcatge des de Les Torretes.' },
};

const BADGE_LABELS: Partial<Record<BadgeId, string>> = {
  emblema_bronze: '🥉 Emblema de Bronze',
  emblema_plata: '🥈 Emblema de Plata',
  emblema_or: "🥇 Emblema d'Or",
  mestre_fotograf: '🎖️ Mestre Fotògraf',
  ull_unic: '👁️ Ull Únic',
  purista: '🔍 Purista',
  mes_votat: '⭐ Més Votat',
  cronista_nucli_antic: '🏛️ Cronista del Nucli Antic',
  especialista_modernisme: '🌿 Especialista en Modernisme',
  vigilant_litoral_far: '🗼 Vigilant del Litoral i del Far',
  cacador_r1: '🚆 Caçador de l’R1',
  diploma_enquadrament: '📜 Diploma d’Enquadrament',
};

const ALL_CAMERAS: CameraTierId[] = ['mobil_basic', 'compacta_bridge', 'reflex_mirrorless', 'reflex_4_3', 'reflex_medium_format'];
const ALL_LENSES: LensId[] = ['12mm', '18mm', '22mm', '24mm', '45mm', '50mm', '55mm', '85mm', '200mm'];

const esc = (txt: string) =>
  txt.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]!);

const STYLE_ID = 'character-sheet-styles';
const STYLES = `
.cs-overlay { position:fixed; inset:0; z-index:60; display:none; background:radial-gradient(ellipse at 30% 20%, rgba(120,72,32,0.55), rgba(20,14,10,0.94) 70%); backdrop-filter:blur(6px); color:#fdf6e3; font-size:13px; }
.cs-overlay.open { display:flex; }
.cs-sheet { margin:auto; width:min(1180px,96vw); height:min(760px,94vh); display:grid; grid-template-columns: 1.05fr 1.25fr 0.9fr; grid-template-rows:auto 1fr; gap:12px; background:linear-gradient(160deg,#2b1d12 0%,#1c140e 60%,#17110c 100%); border:1px solid rgba(251,191,36,0.35); border-radius:18px; box-shadow:0 30px 70px rgba(0,0,0,0.6); padding:14px 16px; }
.cs-header { grid-column:1 / -1; display:flex; align-items:center; justify-content:space-between; gap:12px; border-bottom:1px solid rgba(251,191,36,0.2); padding-bottom:8px; }
.cs-header h2 { font-size:18px; letter-spacing:0.04em; color:#fbbf24; font-weight:700; }
.cs-header .cs-sub { color:#d6c3a3; font-size:12px; }
.cs-col { min-height:0; overflow-y:auto; background:rgba(0,0,0,0.18); border:1px solid rgba(255,255,255,0.06); border-radius:12px; padding:12px; }
.cs-preview { display:flex; flex-direction:column; gap:8px; overflow:hidden; }
.cs-canvas-wrap { position:relative; flex:1; min-height:240px; border-radius:10px; overflow:hidden; background:linear-gradient(180deg,#f6c27a 0%,#e0864a 55%,#7a3e22 100%); cursor:grab; touch-action:none; }
.cs-canvas-wrap:active { cursor:grabbing; }
.cs-canvas-wrap canvas { display:block; width:100%; height:100%; }
.cs-hint { position:absolute; bottom:8px; left:0; right:0; text-align:center; font-size:11px; color:rgba(40,20,8,0.75); pointer-events:none; }
.cs-row { display:flex; gap:6px; flex-wrap:wrap; }
.cs-section { margin-bottom:14px; }
.cs-section h3 { font-size:11px; text-transform:uppercase; letter-spacing:0.08em; color:#fbbf24; margin-bottom:6px; font-weight:700; }
.cs-chip { background:#3a2817; border:1px solid rgba(253,230,138,0.18); color:#fdf6e3; border-radius:999px; padding:5px 11px; font-size:12px; }
.cs-chip:hover { background:#4a331d; }
.cs-chip.active { background:#b45309; border-color:#fbbf24; color:#fff; }
.cs-chip.locked { opacity:0.75; border-style:dashed; }
.cs-chip small { opacity:0.85; margin-left:4px; }
.cs-swatch { width:24px; height:24px; padding:0; border-radius:6px; border:2px solid rgba(0,0,0,0.35); }
.cs-swatch.active { outline:2px solid #fbbf24; outline-offset:2px; }
.cs-swatch-row { display:flex; gap:6px; flex-wrap:wrap; align-items:center; }
.cs-swatch-row input[type=color] { width:28px; height:26px; padding:0; border:none; background:none; cursor:pointer; }
.cs-tabs { display:flex; gap:6px; margin-bottom:12px; }
.cs-tabs button { flex:1; background:#2a1c10; border-color:rgba(251,191,36,0.2); }
.cs-tabs button.active { background:#b45309; border-color:#fbbf24; }
.cs-card { display:flex; gap:10px; align-items:flex-start; background:#2a1c10; border:1px solid rgba(253,230,138,0.14); border-radius:10px; padding:8px 10px; margin-bottom:6px; text-align:left; width:100%; }
.cs-card.active { border-color:#fbbf24; background:#3b2512; }
.cs-card.locked { opacity:0.7; }
.cs-card .cs-card-icon { font-size:20px; line-height:1; }
.cs-card .cs-card-body { flex:1; }
.cs-card .cs-card-title { font-weight:600; font-size:13px; }
.cs-card .cs-card-spec { color:#d6c3a3; font-size:11px; margin-top:2px; }
.cs-card .cs-card-tag { font-size:11px; color:#fbbf24; white-space:nowrap; }
.cs-stat { display:flex; justify-content:space-between; padding:5px 0; border-bottom:1px dashed rgba(253,230,138,0.12); }
.cs-stat b { color:#fbbf24; }
.cs-bar { height:7px; background:#3a2817; border-radius:4px; overflow:hidden; margin-top:4px; }
.cs-bar > span { display:block; height:100%; background:linear-gradient(90deg,#d97706,#fbbf24); }
.cs-name { width:100%; background:#2a1c10; color:#fdf6e3; border:1px solid rgba(251,191,36,0.3); border-radius:8px; padding:7px 9px; font-size:15px; font-weight:600; }
.cs-msg { min-height:18px; font-size:12px; color:#fde68a; }
.cs-msg.err { color:#fca5a5; }
.cs-badges { display:flex; flex-wrap:wrap; gap:4px; }
.cs-badges span { background:#3a2817; border-radius:6px; padding:3px 7px; font-size:11px; }
.cs-desc { color:#d6c3a3; font-size:11px; margin-top:4px; min-height:14px; }
@media (max-width: 900px) {
  .cs-sheet { grid-template-columns:1fr 1fr; grid-template-rows:auto auto auto; height:94vh; overflow-y:auto; }
  .cs-preview { grid-column:1 / -1; height:300px; }
  .cs-col { overflow:visible; }
}

/* Pell Bento compartida amb el menú principal. */
.cs-overlay { background: linear-gradient(135deg, rgba(8,11,16,.72), rgba(52,29,18,.78)); backdrop-filter: blur(12px); }
.cs-sheet {
  background: linear-gradient(145deg, rgba(28,32,38,.97), rgba(32,20,15,.97));
  border: 1px solid rgba(253,186,116,.34); border-radius: 22px;
  box-shadow: 0 24px 80px rgba(0,0,0,.62), inset 0 1px 0 rgba(255,255,255,.07);
}
.cs-header { border-bottom-color: rgba(226,232,240,.16); }
.cs-header h2 { color: #fb923c; font-weight: 900; letter-spacing: .06em; }
.cs-header .cs-sub { color: #aeb6c4; letter-spacing: .06em; }
.cs-header button { border-color: rgba(226,232,240,.28); background: rgba(15,23,42,.42); color: #f8fafc; font-weight: 800; }
.cs-header button:hover { border-color: #fb923c; background: rgba(251,146,60,.2); }
.cs-col { background: rgba(15,23,42,.38); border-color: rgba(226,232,240,.14); border-radius: 15px; }
.cs-canvas-wrap { background: linear-gradient(180deg,#8ec5dd 0%,#d98a54 58%,#2b211b 100%); border: 1px solid rgba(226,232,240,.12); }
.cs-section h3 { color: #fb923c; }
.cs-chip { background: rgba(51,65,85,.34); border-color: rgba(226,232,240,.2); }
.cs-chip:hover { background: rgba(124,67,30,.42); border-color: #fb923c; }
.cs-chip.active { background: linear-gradient(145deg,#c2410c,#9a3412); border-color: #fb923c; }
.cs-card { background: rgba(51,65,85,.27); border-color: rgba(226,232,240,.14); }
.cs-card.active { background: rgba(124,67,30,.42); border-color: #fb923c; }
.cs-card .cs-card-spec { color: #c4cad4; }
.cs-stat { border-bottom-color: rgba(226,232,240,.14); }
.cs-stat b { color: #fbbf24; }
.cs-bar { background: rgba(148,163,184,.25); }
.cs-bar > span { background: linear-gradient(90deg,#fb923c,#fbbf24); }
.cs-name { background: rgba(15,23,42,.48); border-color: rgba(251,146,60,.42); }
.cs-badges span { background: rgba(51,65,85,.34); }

`;

export class CharacterSheet {
  private readonly deps: CharacterSheetDeps;
  private readonly overlay: HTMLDivElement;
  private readonly optionsCol: HTMLDivElement;
  private readonly infoCol: HTMLDivElement;
  private readonly canvasWrap: HTMLDivElement;
  private readonly msgEl: HTMLDivElement;
  private readonly previewModeBtns: HTMLButtonElement[] = [];

  private tab: SheetTab = 'aparenca';
  private previewMode: PreviewMode = 'cos';
  private isOpen = false;

  // Previsualització 3D
  private renderer: THREE.WebGLRenderer | null = null;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(28, 1, 0.05, 50);
  private readonly turntable = new THREE.Group();
  private readonly avatarModel = new PhotographerAvatar();
  private readonly avatar = this.avatarModel.group;
  private previewMotion: AvatarMotion | 'posat' = 'posat';
  private readonly motionBtns: HTMLButtonElement[] = [];
  private readonly cameraModel = new THREE.Group();
  private yaw = Math.PI + 0.5; // tres quarts de cara
  private dragging = false;
  private lastPointerX = 0;
  private idleTime = 0;
  private rafId = 0;
  private lastFrame = 0;
  private resizeObs: ResizeObserver | null = null;

  constructor(deps: CharacterSheetDeps) {
    this.deps = deps;
    this.injectStyles();

    this.overlay = document.createElement('div');
    this.overlay.className = 'cs-overlay';
    this.overlay.setAttribute('role', 'dialog');
    this.overlay.setAttribute('aria-label', 'Full del personatge');
    this.overlay.innerHTML = `
      <div class="cs-sheet">
        <header class="cs-header">
          <div>
            <h2>📷 FOTO-FILM CALELLA 3D</h2>
            <div class="cs-sub">PERSONALITZACIÓ DE L'AVATAR (P) · MODIFICABLE</div>
          </div>
          <div style="display:flex;gap:10px;align-items:center;">
            <span id="cs-tickets" style="font-weight:700;color:#fbbf24;"></span>
            <button id="cs-close" type="button" title="Desar i tornar (P o Esc)">[ESC] DESAR I TORNAR</button>
          </div>
        </header>
        <section class="cs-col cs-preview">
          <div class="cs-row">
            <button type="button" class="cs-chip active" data-preview="cos">🧍 Cos sencer</button>
            <button type="button" class="cs-chip" data-preview="camera">📷 Càmera de prop</button>
          </div>
          <div class="cs-canvas-wrap"><div class="cs-hint">Arrossega per girar</div></div>
          <div class="cs-row cs-motion-row" title="Animacions del personatge">
            <button type="button" class="cs-chip active" data-motion="posat">🧍 Posat</button>
            <button type="button" class="cs-chip" data-motion="walk">🚶 Caminar</button>
            <button type="button" class="cs-chip" data-motion="run">🏃 Córrer</button>
            <button type="button" class="cs-chip" data-motion="crouch">🧎 Ajupir-se</button>
            <button type="button" class="cs-chip" data-motion="photo">📸 Fer foto</button>
          </div>
          <div class="cs-msg" id="cs-msg"></div>
        </section>
        <section class="cs-col" id="cs-options"></section>
        <aside class="cs-col" id="cs-info"></aside>
      </div>
    `;
    document.body.appendChild(this.overlay);

    this.optionsCol = this.overlay.querySelector('#cs-options') as HTMLDivElement;
    this.infoCol = this.overlay.querySelector('#cs-info') as HTMLDivElement;
    this.canvasWrap = this.overlay.querySelector('.cs-canvas-wrap') as HTMLDivElement;
    this.msgEl = this.overlay.querySelector('#cs-msg') as HTMLDivElement;
    this.overlay.querySelectorAll<HTMLButtonElement>('[data-preview]').forEach((b) => {
      this.previewModeBtns.push(b);
      b.addEventListener('click', () => this.setPreviewMode(b.dataset.preview as PreviewMode));
    });

    this.overlay.querySelectorAll<HTMLButtonElement>('[data-motion]').forEach((b) => {
      this.motionBtns.push(b);
      b.addEventListener('click', () => {
        this.previewMotion = b.dataset.motion as AvatarMotion | 'posat';
        this.motionBtns.forEach((x) => x.classList.toggle('active', x === b));
        this.applyPreviewMotion();
      });
    });

    this.overlay.querySelector('#cs-close')?.addEventListener('click', () => this.close());
    this.overlay.addEventListener('click', (e) => {
      if (e.target === this.overlay) this.close();
    });

    // Mentre el full és obert, les tecles no mouen el jugador ni obren altres panells.
    window.addEventListener('keydown', (e) => this.onKeyDownCapture(e), true);

    this.optionsCol.addEventListener('click', (e) => this.onOptionClick(e));
    this.optionsCol.addEventListener('input', (e) => this.onColorInput(e));
    this.infoCol.addEventListener('click', (e) => this.onOptionClick(e));
    this.infoCol.addEventListener('input', (e) => {
      const t = e.target as HTMLInputElement;
      if (t.id === 'cs-name') {
        this.deps.profile.character.photographerName = t.value.slice(0, 28);
        this.deps.customization.save(this.deps.profile);
      }
    });

    this.bindDrag();
  }

  isVisible(): boolean {
    return this.isOpen;
  }

  toggle(): void {
    if (this.isOpen) this.close();
    else this.open();
  }

  open(): void {
    if (this.isOpen) return;
    this.isOpen = true;
    if (document.pointerLockElement) document.exitPointerLock();
    this.overlay.classList.add('open');
    this.ensureRenderer();
    this.rebuildPreview();
    this.render();
    this.lastFrame = performance.now();
    this.rafId = requestAnimationFrame((t) => this.loop(t));
  }

  close(): void {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.overlay.classList.remove('open');
    cancelAnimationFrame(this.rafId);
    this.deps.onChanged?.();
  }

  /** Refresca el contingut si el full és obert (p. ex. després d'una compra a l'Oficina). */
  refresh(): void {
    if (!this.isOpen) return;
    this.rebuildPreview();
    this.render();
  }

  // ---------------------------------------------------------------------------
  // Render HTML
  // ---------------------------------------------------------------------------

  private render(): void {
    const p = this.deps.profile;
    const ticketsEl = this.overlay.querySelector('#cs-tickets');
    if (ticketsEl) ticketsEl.textContent = `🎟️ ${p.tickets} tiquets`;
    this.optionsCol.innerHTML = this.tab === 'aparenca' ? this.renderAppearance() : this.renderGear();
    this.infoCol.innerHTML = this.renderInfo();
  }

  private renderTabs(): string {
    return `
      <div class="cs-tabs">
        <button type="button" data-tab="aparenca" class="${this.tab === 'aparenca' ? 'active' : ''}">👤 Aparença</button>
        <button type="button" data-tab="camera" class="${this.tab === 'camera' ? 'active' : ''}">📷 Càmeres i objectius</button>
      </div>`;
  }

  private chips<T extends string>(
    group: string,
    options: CosmeticOption<T>[],
    current: string
  ): string {
    const currentOpt = options.find((o) => o.id === current);
    return `
      <div class="cs-row">
        ${options
          .map((o) => {
            const unlocked = this.deps.customization.isUnlocked(o.id, o.costTickets, this.deps.profile);
            const cls = ['cs-chip', o.id === current ? 'active' : '', unlocked ? '' : 'locked'].join(' ');
            const cost = unlocked ? '' : `<small>🔒 ${o.costTickets} 🎟️</small>`;
            const title = o.description ? ` title="${esc(o.description)}"` : '';
            return `<button type="button" class="${cls}" data-group="${group}" data-id="${o.id}"${title}>${esc(o.label)}${cost}</button>`;
          })
          .join('')}
      </div>
      ${currentOpt?.description !== undefined || options.some((o) => o.description) ? `<div class="cs-desc">${esc(currentOpt?.description ?? '')}</div>` : ''}`;
  }

  private swatches(field: string, palette: string[], current: string): string {
    const cur = current.toLowerCase();
    return `
      <div class="cs-swatch-row">
        ${palette
          .map(
            (c) =>
              `<button type="button" class="cs-swatch ${c.toLowerCase() === cur ? 'active' : ''}" style="background:${c}" data-color-field="${field}" data-color="${c}" aria-label="${c}"></button>`
          )
          .join('')}
        <input type="color" data-color-field="${field}" value="${esc(current)}" title="Color personalitzat" />
      </div>`;
  }

  private renderAppearance(): string {
    const c = this.deps.profile.character;
    return `
      ${this.renderTabs()}
      <div class="cs-section cs-gender-section"><h3>Model del personatge</h3>
        <div class="cs-desc">Tria la variant corporal del fotògraf/a. Es veu igual al món i a la previsualització 3D.</div>
        <div class="cs-row">
          <button type="button" class="cs-chip ${c.gender === 'masculi' ? 'active' : ''}" data-group="gender" data-id="masculi">♂ Masculí</button>
          <button type="button" class="cs-chip ${c.gender === 'femeni' ? 'active' : ''}" data-group="gender" data-id="femeni">♀ Femení</button>
          <button type="button" class="cs-chip ${c.gender === 'neutre' ? 'active' : ''}" data-group="gender" data-id="neutre">◈ Neutre</button>
        </div>
      </div>
      <div class="cs-section"><h3>To de pell</h3>
        ${this.swatches('skinTone', SKIN_TONES.map((s) => s.id), c.skinTone)}
      </div>
      <div class="cs-section"><h3>Pentinat</h3>
        ${this.chips('hairStyle', HAIR_STYLES, c.hairStyle)}
        <div style="margin-top:6px;">${this.swatches('hairColor', HAIR_PALETTE, c.hairColor)}</div>
      </div>
      <div class="cs-section"><h3>Barret o caputxa</h3>
        ${this.chips('hat', HAT_STYLES, c.hat)}
      </div>
      <div class="cs-section"><h3>Ulleres</h3>
        ${this.chips('glasses', GLASSES_STYLES, c.glasses)}
      </div>
      <div class="cs-section"><h3>Peça superior</h3>
        ${this.chips('topStyle', TOP_STYLES, c.topStyle)}
        <div style="margin-top:6px;">${this.swatches('jacketColor', CLOTHING_PALETTE, c.jacketColor)}</div>
      </div>
      <div class="cs-section"><h3>${c.topStyle === 'armilla' ? 'Samarreta (mànigues)' : 'Samarreta'}</h3>
        ${this.swatches('shirtColor', CLOTHING_PALETTE, c.shirtColor)}
      </div>
      <div class="cs-section"><h3>Pantalons</h3>
        ${this.swatches('pantsColor', CLOTHING_PALETTE, c.pantsColor)}
      </div>
      <div class="cs-section"><h3>Motxilla fotogràfica</h3>
        <div class="cs-row" style="margin-bottom:6px;">
          <button type="button" class="cs-chip ${c.hasBackpack ? 'active' : ''}" data-group="hasBackpack" data-id="si">🎒 Amb motxilla</button>
          <button type="button" class="cs-chip ${!c.hasBackpack ? 'active' : ''}" data-group="hasBackpack" data-id="no">Sense motxilla</button>
        </div>
        ${c.hasBackpack ? this.swatches('backpackColor', CLOTHING_PALETTE, c.backpackColor) : ''}
      </div>
      <div class="cs-section"><h3>Corretja de la càmera</h3>
        ${this.swatches('strapColor', CLOTHING_PALETTE, c.strapColor)}
      </div>
      <div class="cs-section"><h3>Posat i expressió (autoretrats)</h3>
        ${this.chips('pose', AVATAR_POSES, c.pose)}
      </div>`;
  }

  private renderGear(): string {
    const p = this.deps.profile;
    const g = p.gear;
    const state = this.deps.cameraSystem.getState();

    const cameraCards = ALL_CAMERAS.map((tier) => {
      const info = CAMERA_INFO[tier];
      const owned = p.unlockedCameras.includes(tier);
      const active = state.activeCamera === tier;
      const shop = SHOP_CATALOG.find((s) => s.kind === 'camera' && s.targetId === tier);
      const tag = active ? '✔ Equipada' : owned ? 'Equipar' : shop ? `🔒 ${shop.costTickets} 🎟️ · Comprar` : '🔒';
      const action = owned ? `data-equip-camera="${tier}"` : shop ? `data-buy="${shop.id}"` : '';
      return `
        <button type="button" class="cs-card ${active ? 'active' : ''} ${owned ? '' : 'locked'}" ${action}>
          <span class="cs-card-icon">${info.icon}</span>
          <span class="cs-card-body"><span class="cs-card-title">${info.label}</span><div class="cs-card-spec">${info.spec}</div></span>
          <span class="cs-card-tag">${tag}</span>
        </button>`;
    }).join('');

    const lensCards = ALL_LENSES.map((lens) => {
      const info = LENS_INFO[lens];
      const owned = p.unlockedLenses.includes(lens) || state.borrowedLens === lens;
      const active = state.activeLens === lens;
      const shop = SHOP_CATALOG.find((s) => s.kind === 'lens' && s.targetId === lens);
      const tag = active ? '✔ Muntat' : owned ? 'Muntar' : shop ? `🔒 ${shop.costTickets} 🎟️ · Comprar` : '🔒';
      const action = owned ? `data-equip-lens="${lens}"` : shop ? `data-buy="${shop.id}"` : '';
      return `
        <button type="button" class="cs-card ${active ? 'active' : ''} ${owned ? '' : 'locked'}" ${action}>
          <span class="cs-card-icon">🔭</span>
          <span class="cs-card-body"><span class="cs-card-title">${info.label}</span><div class="cs-card-spec">${info.spec}</div></span>
          <span class="cs-card-tag">${tag}</span>
        </button>`;
    }).join('');

    const lensNote =
      state.activeCamera === 'mobil_basic'
        ? '<div class="cs-desc">El mòbil no té objectius intercanviables: l\'objectiu, l\'anell, el filtre i el para-sol es veuran muntats quan equipis una compacta o una rèflex.</div>'
        : '';

    return `
      ${this.renderTabs()}
      <div class="cs-section"><h3>Cos de càmera</h3>${cameraCards}</div>
      <div class="cs-section"><h3>Objectiu</h3>${lensCards}${lensNote}</div>
      <div class="cs-section"><h3>Acabat del cos</h3>${this.chips('cameraFinish', CAMERA_FINISHES, g.cameraFinish)}</div>
      <div class="cs-section"><h3>Anell de l'objectiu</h3>${this.chips('lensRing', LENS_RINGS, g.lensRing)}</div>
      <div class="cs-section"><h3>Accessori</h3>${this.chips('accessory', CAMERA_ACCESSORIES, g.accessory)}</div>
      <div class="cs-section"><h3>Filtre òptic</h3>${this.chips('opticalFilter', OPTICAL_FILTERS, g.opticalFilter)}</div>
      <div class="cs-section"><h3>Color del grip</h3>${this.swatches('gripColor', ['#1c1917', '#44403c', '#7c2d12', '#6b5a3e', '#8a7a55', '#1e3a5f'], g.gripColor)}</div>
      <div class="cs-section"><h3>Retícula del visor</h3>${this.swatches('reticleColor', ['#ffffff', '#fbbf24', '#f87171', '#4ade80', '#38bdf8'], g.reticleColor)}</div>`;
  }

  private renderInfo(): string {
    const p = this.deps.profile;
    const state = this.deps.cameraSystem.getState();
    const delivered = p.deliveredPhotosCount;
    const nextGoal = delivered < 50 ? 50 : delivered < 100 ? 100 : delivered < 200 ? 200 : 200;
    const nextName =
      nextGoal === 50 ? 'Emblema de Bronze' : nextGoal === 100 ? 'Emblema de Plata' : "Emblema d'Or";
    const pct = Math.min(100, Math.round((delivered / nextGoal) * 100));
    const course = p.completedCourseExercises.length;
    const badges = p.badges
      .map((b) => `<span>${esc(BADGE_LABELS[b] ?? b.replace(/_/g, ' '))}</span>`)
      .join('');

    return `
      <div class="cs-section"><h3>Nom de fotògraf/a</h3>
        <input id="cs-name" class="cs-name" maxlength="28" value="${esc(p.character.photographerName)}" />
      </div>
      <div class="cs-section"><h3>Fitxa</h3>
        <div class="cs-stat"><span>Carnet</span><b>${p.isMember ? '🪪 Soci/a de Fotofilm' : 'Sense carnet de soci'}</b></div>
        <div class="cs-stat"><span>Tiquets</span><b>🎟️ ${p.tickets}</b></div>
        <div class="cs-stat"><span>Fotos entregades</span><b>${delivered}</b></div>
        <div class="cs-stat"><span>Curs d'enquadrament</span><b>${course} / 16</b></div>
        <div class="cs-stat"><span>Equip actiu</span><b>${CAMERA_INFO[state.activeCamera].icon} ${state.activeLens}</b></div>
      </div>
      <div class="cs-section"><h3>Propera medalla</h3>
        <div style="display:flex;justify-content:space-between;font-size:12px;"><span>${delivered >= 200 ? "Emblema d'Or assolit!" : nextName}</span><span>${Math.min(delivered, nextGoal)} / ${nextGoal}</span></div>
        <div class="cs-bar"><span style="width:${pct}%"></span></div>
        ${p.isMember ? '' : '<div class="cs-desc">Les medalles per volum són només per a socis.</div>'}
      </div>
      <div class="cs-section"><h3>Insígnies</h3>
        ${badges ? `<div class="cs-badges">${badges}</div>` : '<div class="cs-desc">Encara cap. Entrega fotos a l’Oficina per guanyar-ne.</div>'}
      </div>
      <div class="cs-section"><h3>Col·lecció d'equip</h3>
        <div class="cs-stat"><span>Càmeres</span><b>${p.unlockedCameras.length} / ${ALL_CAMERAS.length}</b></div>
        <div class="cs-stat"><span>Objectius</span><b>${p.unlockedLenses.length} / ${ALL_LENSES.length}</b></div>
        <div class="cs-stat"><span>Accessoris</span><b>${p.unlockedCosmetics.length}</b></div>
      </div>`;
  }

  // ---------------------------------------------------------------------------
  // Interacció
  // ---------------------------------------------------------------------------

  private onKeyDownCapture(e: KeyboardEvent): void {
    if (!this.isOpen) return;
    const typing = (e.target as HTMLElement | null)?.tagName === 'INPUT';
    if (!typing && (e.code === 'KeyP' || e.code === 'Escape') && !e.repeat) {
      e.preventDefault();
      this.close();
    } else if (typing && e.code === 'Escape') {
      (e.target as HTMLInputElement).blur();
    }
    e.stopPropagation();
  }

  private setMessage(text: string, isError = false): void {
    this.msgEl.textContent = text;
    this.msgEl.classList.toggle('err', isError);
  }

  private onOptionClick(e: Event): void {
    const el = (e.target as HTMLElement).closest('button') as HTMLButtonElement | null;
    if (!el) return;
    const { profile, customization, cameraSystem, hq } = this.deps;

    if (el.dataset.tab) {
      this.tab = el.dataset.tab as SheetTab;
      this.setPreviewMode(this.tab === 'camera' ? 'camera' : 'cos');
      this.render();
      return;
    }

    if (el.dataset.equipCamera) {
      cameraSystem.selectCameraTier(el.dataset.equipCamera as CameraTierId, profile);
      this.setMessage(`Càmera equipada: ${CAMERA_INFO[el.dataset.equipCamera as CameraTierId].label}.`);
      this.afterChange(false);
      return;
    }

    if (el.dataset.equipLens) {
      cameraSystem.selectLens(el.dataset.equipLens as LensId, profile);
      this.setMessage(`Objectiu muntat: ${LENS_INFO[el.dataset.equipLens as LensId].label}.`);
      this.afterChange(false);
      return;
    }

    if (el.dataset.buy) {
      const res = hq.buyItem(el.dataset.buy, profile);
      this.setMessage(res.message, !res.ok);
      this.afterChange(false);
      return;
    }

    if (el.dataset.colorField && el.dataset.color) {
      this.applyColor(el.dataset.colorField, el.dataset.color);
      return;
    }

    const group = el.dataset.group;
    const id = el.dataset.id;
    if (!group || !id) return;

    if (group === 'hasBackpack') {
      profile.character.hasBackpack = id === 'si';
      this.afterChange(true);
      return;
    }

    if (group === 'gender') {
      profile.character.gender = id as CharacterCustomization['gender'];
      this.setMessage(`Model seleccionat: ${id}.`);
      this.afterChange(true);
      return;
    }

    const lists: Record<string, { list: CosmeticOption[]; target: 'character' | 'gear' }> = {
      hairStyle: { list: HAIR_STYLES, target: 'character' },
      hat: { list: HAT_STYLES, target: 'character' },
      glasses: { list: GLASSES_STYLES, target: 'character' },
      topStyle: { list: TOP_STYLES, target: 'character' },
      pose: { list: AVATAR_POSES, target: 'character' },
      cameraFinish: { list: CAMERA_FINISHES, target: 'gear' },
      lensRing: { list: LENS_RINGS, target: 'gear' },
      accessory: { list: CAMERA_ACCESSORIES, target: 'gear' },
      opticalFilter: { list: OPTICAL_FILTERS, target: 'gear' },
    };
    const entry = lists[group];
    const opt = entry?.list.find((o) => o.id === id);
    if (!entry || !opt) return;

    const res = customization.unlockOrEquipOption(opt.id, opt.costTickets, profile, () => {
      if (entry.target === 'character') {
        (profile.character as unknown as Record<string, string>)[group] = opt.id;
      } else {
        (profile.gear as unknown as Record<string, string>)[group] = opt.id;
      }
    });
    this.setMessage(res.ok && opt.costTickets > 0 ? res.message : res.ok ? '' : res.message, !res.ok);
    this.afterChange(entry.target === 'character');
  }

  private onColorInput(e: Event): void {
    const t = e.target as HTMLInputElement;
    if (t.type !== 'color' || !t.dataset.colorField) return;
    this.applyColor(t.dataset.colorField, t.value, false);
  }

  private applyColor(field: string, color: string, rerender = true): void {
    const { profile } = this.deps;
    if (field in profile.character) {
      (profile.character as unknown as Record<string, string>)[field] = color;
      this.afterChange(true, rerender);
    } else if (field in profile.gear) {
      (profile.gear as unknown as Record<string, string>)[field] = color;
      this.afterChange(false, rerender);
    }
  }

  /** Aplica el perfil al món, desa i refresca. */
  private afterChange(characterChanged: boolean, rerender = true): void {
    const { profile, player, cameraSystem, customization } = this.deps;
    if (characterChanged) {
      player.setCharacterCustomization(profile.character);
    }
    cameraSystem.setGearCustomization(profile.gear);
    customization.save(profile);
    this.rebuildPreview();
    if (rerender) this.render();
    this.deps.onChanged?.();
  }

  // ---------------------------------------------------------------------------
  // Previsualització 3D
  // ---------------------------------------------------------------------------

  private setPreviewMode(mode: PreviewMode): void {
    this.previewMode = mode;
    this.previewModeBtns.forEach((b) => b.classList.toggle('active', b.dataset.preview === mode));
    this.rebuildPreview();
  }

  private ensureRenderer(): void {
    if (this.renderer) return;
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: false });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.canvasWrap.prepend(renderer.domElement);
    this.renderer = renderer;

    // Llum càlida de capvespre, com la portada
    const hemi = new THREE.HemisphereLight(0xffe2b8, 0x6b3f24, 1.5);
    const sun = new THREE.DirectionalLight(0xffb36b, 2.6);
    sun.position.set(-2.4, 3.6, 3.2);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.near = 0.5;
    sun.shadow.camera.far = 12;
    sun.shadow.camera.left = -2;
    sun.shadow.camera.right = 2;
    sun.shadow.camera.top = 3;
    sun.shadow.camera.bottom = -1;
    sun.shadow.bias = -0.0008;
    const rim = new THREE.DirectionalLight(0xffd9a0, 1.4);
    rim.position.set(2.6, 2.2, -3);
    this.scene.add(hemi, sun, rim);

    // Pedestal low-poly (roca del Capaspre)
    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(0.85, 1.0, 0.18, 7),
      new THREE.MeshStandardMaterial({ color: 0xb07a4a, roughness: 0.95, flatShading: true })
    );
    base.position.y = -0.09;
    base.receiveShadow = true;
    this.turntable.add(base, this.avatar, this.cameraModel);
    this.scene.add(this.turntable);

    this.resizeObs = new ResizeObserver(() => this.resize());
    this.resizeObs.observe(this.canvasWrap);
    this.resize();
  }

  private resize(): void {
    if (!this.renderer) return;
    const w = Math.max(1, this.canvasWrap.clientWidth);
    const h = Math.max(1, this.canvasWrap.clientHeight);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  private rebuildPreview(): void {
    if (!this.renderer) return;
    const { profile, cameraSystem } = this.deps;
    const state = cameraSystem.getState();
    const character: CharacterCustomization = profile.character;
    const gear: GearCustomization = profile.gear;

    if (this.previewMode === 'cos') {
      this.avatarModel.setLook(character, gear, state.activeCamera, state.activeLens);
      this.applyPreviewMotion();
      disposeObject(this.cameraModel);
      this.cameraModel.clear();
      this.avatar.visible = true;
      this.camera.position.set(0, 1.2, 5.2);
      this.camera.lookAt(0, 0.92, 0);
    } else {
      disposeObject(this.cameraModel);
      this.cameraModel.clear();
      const cam = buildCameraMesh(gear, state.activeCamera, state.activeLens);
      cam.scale.setScalar(state.activeCamera === 'mobil_basic' ? 7 : 5.2);
      cam.position.set(0, 0.75, 0);
      this.cameraModel.add(cam);
      this.avatar.visible = false;
      this.camera.position.set(0, 1.35, 3.6);
      this.camera.lookAt(0, 0.72, 0);
    }
  }

  /** Animació de la previsualització: el posat triat o un cicle de mostra. */
  private applyPreviewMotion(): void {
    const motion =
      this.previewMotion === 'posat'
        ? PhotographerAvatar.restingMotion(this.deps.profile.character.pose)
        : this.previewMotion;
    const speed = motion === 'walk' ? 3 : motion === 'run' ? 6.5 : 0;
    this.avatarModel.setMotion(motion, speed);
  }

  private bindDrag(): void {
    const wrap = this.canvasWrap;
    wrap.addEventListener('pointerdown', (e) => {
      this.dragging = true;
      this.lastPointerX = e.clientX;
      wrap.setPointerCapture(e.pointerId);
    });
    wrap.addEventListener('pointermove', (e) => {
      if (!this.dragging) return;
      this.yaw += (e.clientX - this.lastPointerX) * 0.012;
      this.lastPointerX = e.clientX;
      this.idleTime = 0;
    });
    const stop = () => {
      this.dragging = false;
    };
    wrap.addEventListener('pointerup', stop);
    wrap.addEventListener('pointercancel', stop);
  }

  private loop(now: number): void {
    if (!this.isOpen || !this.renderer) return;
    const dt = Math.min(0.05, (now - this.lastFrame) / 1000);
    this.lastFrame = now;
    this.idleTime += dt;
    // Gir automàtic suau quan no s'arrossega
    if (!this.dragging && this.idleTime > 2.5) this.yaw += dt * 0.35;
    this.turntable.rotation.y = this.yaw;
    this.avatarModel.update(dt);
    this.renderer.render(this.scene, this.camera);
    this.rafId = requestAnimationFrame((t) => this.loop(t));
  }

  private injectStyles(): void {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = STYLES;
    document.head.appendChild(style);
  }
}
