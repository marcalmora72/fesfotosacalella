import * as THREE from 'three';
import { disposeObject } from '../AvatarBuilder';
import { buildCameraMesh } from '../CameraModels';
import { PhotographerAvatar, type AvatarMotion } from '../PhotographerModel';
import {
  AVATAR_POSES,
  BAG_STYLES,
  CAMERA_ACCESSORIES,
  CAMERA_FINISHES,
  GLASSES_STYLES,
  HAIR_STYLES,
  HAT_STYLES,
  IDENTITY_LOOKS,
  LENS_RINGS,
  OPTICAL_FILTERS,
  PANTS_STYLES,
  QUICK_COLORS,
  SHOE_STYLES,
  SKIN_TONES,
  TOP_STYLES,
  lookOf,
  type CharacterLook,
  type CosmeticOption,
  type CustomizationManager,
} from '../CustomizationManager';
import type { CameraSystem } from '../CameraSystem';
import type { PlayerController } from '../PlayerController';
import type { CameraTierId, CharacterGender, LensId, PlayerProfile } from '../types';
import { SKILLS as SKILL_INFO, SKILL_MAX_LEVEL, skillLevel } from '../skills/SkillLogic';
import { skillEffectText } from '../skills/SkillUi';
import { CameraWorkshop, WORKSHOP_TIERS } from '../workshop/CameraWorkshop';
import type { GearMountSound } from '../audio/ProceduralSounds';
import { uiIcon } from './icons';
import './character.css';

/**
 * Full del personatge (estil de la maqueta personatge.jpeg): el model 3D en gran, girable, i al
 * costat els controls directes de la part triada, que la càmera enquadra. És el mateix model que
 * es veu al món i cada canvi s'hi aplica a l'instant. Aquí només hi ha el que es porta posat:
 * comprar equip és cosa de la Botiga, i les fotos i insígnies, de l'Associació FFC.
 */

export interface CharacterSheetDeps {
  profile: PlayerProfile;
  customization: CustomizationManager;
  cameraSystem: CameraSystem;
  player: PlayerController;
  /** Es crida després de qualsevol canvi (punts, equip...) per refrescar el HUD. */
  onChanged?: () => void;
  /** So de muntar o treure una peça al taller. */
  playGearMount?: (kind: GearMountSound) => void;
}

type SheetTab = 'aparenca' | 'equip' | 'habilitats';

const CAMERA_INFO: Record<CameraTierId, { label: string; spec: string }> = {
  mobil_basic: {
    label: 'Mòbil bàsic',
    spec: 'Zoom digital limitat i soroll de nit. Suficient per a les 16 pràctiques del curs.',
  },
  compacta_bridge: {
    label: 'Compacta / Bridge',
    spec: "Zoom òptic moderat, compensació d'exposició i obturació esglaonada.",
  },
  reflex_mirrorless: {
    label: 'Rèflex / Mirrorless Full Frame',
    spec: "Triangle d'exposició complet (1/2000 a 6 s), focus manual i sensor net de nit.",
  },
  reflex_4_3: {
    label: 'Rèflex Micro Quatre Terços',
    spec: 'Cos lleuger i versàtil, amb sensor 4/3 i bon abast per a carrers i natura.',
  },
  reflex_medium_format: {
    label: 'Rèflex de mig format',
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
  '85mm': { label: 'Retrat 85 mm', spec: 'Bokeh i nota màxima en retrats.' },
  '200mm': { label: 'Teleobjectiu 200 mm', spec: 'Detalls elevats i marcatge des de Les Torretes.' },
};

const ALL_CAMERAS: CameraTierId[] = ['mobil_basic', 'compacta_bridge', 'reflex_mirrorless', 'reflex_4_3', 'reflex_medium_format'];
const ALL_LENSES: LensId[] = ['12mm', '18mm', '22mm', '24mm', '45mm', '50mm', '55mm', '85mm', '200mm'];

const esc = (txt: string) =>
  txt.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]!);

const IDENTITIES: { id: CharacterGender; label: string; desc: string }[] = [
  { id: 'masculi', label: 'Noi', desc: 'Explorador dels carrers de Calella' },
  { id: 'femeni', label: 'Noia', desc: 'Exploradora a la recerca del patrimoni' },
  { id: 'neutre', label: 'Neutre', desc: 'Estil unisex, còmode per caminar' },
];

const TABS: { id: SheetTab; label: string }[] = [
  { id: 'aparenca', label: 'Aparença' },
  { id: 'equip', label: 'Equip fotogràfic' },
  { id: 'habilitats', label: 'Habilitats' },
];

/** Enquadrament de la vista prèvia: centre i mitja amplada/alçada que hi han de cabre (metres). */
interface Frame {
  x: number;
  y: number;
  halfW: number;
  halfH: number;
}

interface Part {
  id: string;
  icon: string;
  label: string;
  frame: Frame;
}

const FULL_BODY: Frame = { x: -0.02, y: 0.86, halfW: 0.9, halfH: 1.13 };
const ON_TABLE: Frame = { x: -0.5, y: 0.94, halfW: 0.3, halfH: 0.24 };

const PARTS: Record<Exclude<SheetTab, 'habilitats'>, Part[]> = {
  aparenca: [
    { id: 'cap', icon: 'hat', label: 'Cabell i gorra', frame: { x: 0.3, y: 1.6, halfW: 0.34, halfH: 0.36 } },
    { id: 'rostre', icon: 'face', label: 'Rostre i posat', frame: { x: 0.3, y: 1.56, halfW: 0.34, halfH: 0.32 } },
    { id: 'jaqueta', icon: 'jacket', label: 'Jaqueta', frame: { x: 0.3, y: 1.22, halfW: 0.48, halfH: 0.52 } },
    { id: 'motxilla', icon: 'bag', label: 'Motxilla', frame: { x: 0.3, y: 1.18, halfW: 0.5, halfH: 0.54 } },
    { id: 'pantalons', icon: 'pants', label: 'Pantalons i calçat', frame: { x: 0.3, y: 0.52, halfW: 0.5, halfH: 0.6 } },
  ],
  equip: [
    { id: 'cos', icon: 'camera', label: 'Càmera', frame: ON_TABLE },
    { id: 'objectiu', icon: 'lens', label: 'Objectiu', frame: ON_TABLE },
    { id: 'colors', icon: 'body', label: 'Colors', frame: ON_TABLE },
    { id: 'detalls', icon: 'golden', label: 'Filtre i accessori', frame: ON_TABLE },
    { id: 'reticula', icon: 'reticle', label: 'Retícula', frame: { x: 0.2, y: 1.6, halfW: 0.5, halfH: 0.48 } },
  ],
};

const PREVIEW_MOTIONS: { id: AvatarMotion | 'posat'; label: string }[] = [
  { id: 'posat', label: 'Posat' },
  { id: 'walk', label: 'Caminar' },
  { id: 'run', label: 'Córrer' },
  { id: 'crouch', label: 'Ajupir-se' },
  { id: 'photo', label: 'Fer foto' },
];

/** Les que no són a SkillLogic encara no tenen mecànica i es mostren «en preparació». */
const SKILLS: { icon: string; label: string }[] = [
  { icon: 'eye', label: 'Ull de Fotògraf' },
  { icon: 'steady', label: 'Pols Ferm' },
  { icon: 'golden', label: 'Hora Daurada' },
  { icon: 'archive', label: 'Arxiver de Calella' },
];

const svg = (d: string): string =>
  `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;

const ICONS: Record<string, string> = {
  hat: svg('<path d="M4 14a8 8 0 0 1 16 0z"/><path d="M12 14h9.5c0 2-2.5 3-5 3H4v-3"/>'),
  hair: svg('<path d="M5 13c0-6 3-9 7-9s7 3 7 9"/><path d="M5 13c3 0 6-1.5 7-4 1.5 2.5 4 4 7 4"/><path d="M7 14c0 4 2.2 6 5 6s5-2 5-6"/>'),
  jacket: svg('<path d="M8 4l4 3 4-3 4 4-1.5 6-1.5-1v8H7v-8l-1.5 1L4 8z"/><path d="M12 7v14"/>'),
  bag: svg('<path d="M6 10a6 6 0 0 1 12 0v10H6z"/><path d="M9.5 4.5V3h5v1.5M9 14h6v6M9 14v6M9 10h6"/>'),
  camera: uiIcon('photo'),
  pants: svg('<path d="M7 3h10l1.5 18h-4.7L12 10l-1.8 11H5.5z"/><path d="M7 6.5h10"/>'),
  face: svg('<circle cx="12" cy="12" r="8.5"/><path d="M9 10v.5M15 10v.5M9 15c1.8 1.6 4.2 1.6 6 0"/>'),
  eye: uiIcon('view'),
  reticle: svg('<path d="M4 9V5h4M16 5h4v4M20 15v4h-4M8 19H4v-4"/><circle cx="12" cy="12" r="1.4" fill="currentColor"/>'),
  lens: svg('<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><path d="M9.8 11a2.4 2.4 0 0 1 1.6-1.5"/>'),
  body: svg('<path d="M4 8h3l1.5-2.5h7L17 8h3v11H4zM4 11.5h5M15 11.5h5"/><circle cx="12" cy="13.5" r="3"/>'),
  steady: svg('<path d="M8 4h8v6H8zM12 10v3M12 13l-5 8M12 13l5 8M12 13v7"/><circle cx="12" cy="7" r="1.5"/>'),
  golden: svg('<path d="M3 18h18M6 18a6 6 0 0 1 12 0"/><path d="M12 5v3M4.5 9.5l2 2M19.5 9.5l-2 2M7 21.5h10"/>'),
  archive: svg('<path d="M4 4h16v5H4zM5.5 9v11h13V9M10 13h4"/>'),
};

/** Opcions d'estil: on es desen i d'on surten. */
const STYLE_GROUPS: Record<string, { list: CosmeticOption[]; target: 'character' | 'gear' }> = {
  hat: { list: HAT_STYLES, target: 'character' },
  hairStyle: { list: HAIR_STYLES, target: 'character' },
  topStyle: { list: TOP_STYLES, target: 'character' },
  bag: { list: BAG_STYLES, target: 'character' },
  pantsStyle: { list: PANTS_STYLES, target: 'character' },
  shoes: { list: SHOE_STYLES, target: 'character' },
  glasses: { list: GLASSES_STYLES, target: 'character' },
  pose: { list: AVATAR_POSES, target: 'character' },
  cameraFinish: { list: CAMERA_FINISHES, target: 'gear' },
  lensRing: { list: LENS_RINGS, target: 'gear' },
  accessory: { list: CAMERA_ACCESSORIES, target: 'gear' },
  opticalFilter: { list: OPTICAL_FILTERS, target: 'gear' },
};

type ColorField = keyof typeof QUICK_COLORS;

const THUMB_W = 260;
const THUMB_H = 230;

/** Claror (0-100) d'un color, i el mateix color amb una altra claror. */
const toneOf = (hex: string): number => Math.round(new THREE.Color(hex).getHSL({ h: 0, s: 0, l: 0 }, THREE.SRGBColorSpace).l * 100);
const withTone = (hex: string, tone: number): string => {
  const c = new THREE.Color(hex);
  const hsl = c.getHSL({ h: 0, s: 0, l: 0 }, THREE.SRGBColorSpace);
  return '#' + c.setHSL(hsl.h, hsl.s, tone / 100, THREE.SRGBColorSpace).getHexString();
};

export class CharacterSheet {
  private readonly deps: CharacterSheetDeps;
  private readonly overlay: HTMLDivElement;
  private readonly optionsCol: HTMLDivElement;
  private readonly partsBar: HTMLDivElement;
  private readonly canvasWrap: HTMLDivElement;
  private readonly msgEl: HTMLDivElement;
  private readonly nameInput: HTMLInputElement;

  private tab: SheetTab = 'aparenca';
  private readonly part = { aparenca: 'cap', equip: 'cos' };
  /** Cos sencer (en obrir, o mentre es miren els moviments) o només la part que s'edita. */
  private wholeBody = true;
  private reticleTimer = 0;
  private readonly frame: Frame = { ...FULL_BODY };
  private isOpen = false;
  /** Aspecte d'abans de reiniciar o de provar-ne un d'aleatori, per poder-lo desfer. */
  private undoLook: { gender: CharacterGender; look: CharacterLook } | null = null;
  /** Color de partida mentre s'arrossega el regulador de claror (no perd el matís pel camí). */
  private toneBase: { field: string; color: string } | null = null;

  // Previsualització 3D
  private renderer: THREE.WebGLRenderer | null = null;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(24, 1, 0.05, 50);
  private readonly stage = new THREE.Group();
  private readonly avatarModel = new PhotographerAvatar();
  private readonly sun = new THREE.DirectionalLight(0xffe6c8, 2.5);
  private readonly pedestal = new THREE.Group();
  private readonly cameraModel = new THREE.Group();
  private readonly thumbScene = new THREE.Scene();
  private readonly thumbCamera = new THREE.PerspectiveCamera(20, THUMB_W / THUMB_H, 0.05, 20);
  private readonly thumbAvatar = new PhotographerAvatar();
  private thumbsPending = new Set<CharacterGender>();
  private previewMotion: AvatarMotion | 'posat' = 'posat';
  private yaw = Math.PI + 0.5; // tres quarts de cara
  private dragging = false;
  private lastPointerX = 0;
  private readonly turnKeys = new Set<string>();
  private rafId = 0;
  private lastFrame = 0;
  private resizeObs: ResizeObserver | null = null;

  /** Taller: la càmera equipada en gran i per peces, al lloc del personatge. */
  private workshop: CameraWorkshop | null = null;
  private inWorkshop = false;

  constructor(deps: CharacterSheetDeps) {
    this.deps = deps;

    this.overlay = document.createElement('div');
    this.overlay.className = 'cs-overlay';
    this.overlay.setAttribute('role', 'dialog');
    this.overlay.setAttribute('aria-label', "Personalització de l'avatar");
    this.overlay.innerHTML = `
      <div class="cs-sheet">
        <section class="cs-stage">
          <div class="cs-canvas-wrap">
            <button type="button" class="cs-turn" data-turn="-1" aria-label="Girar cap a l'esquerra">${svg('<path d="M20 7c-1-2.5-4-4-8-4-5 0-9 2.5-9 6 0 3.2 3.5 5.7 8 6"/><path d="M8 11.5l3.5 3.5L8 18.5"/>')}</button>
            <button type="button" class="cs-turn" data-turn="1" aria-label="Girar cap a la dreta">${svg('<path d="M4 7c1-2.5 4-4 8-4 5 0 9 2.5 9 6 0 3.2-3.5 5.7-8 6"/><path d="M16 11.5L12.5 15l3.5 3.5"/>')}</button>
          </div>
          <div class="cs-finder" aria-hidden="true"><div class="vf-reticle"><i></i><i></i><i></i><i></i><b></b><span class="vf-dist">3,2 m</span></div></div>
          <div class="cs-ids" role="group" aria-label="Identitat">
            ${IDENTITIES.map(
              (i, n) => `
              <button type="button" class="cs-id" data-gender="${i.id}" title="${i.desc}">
                <canvas width="${THUMB_W}" height="${THUMB_H}" data-thumb="${i.id}" aria-hidden="true"></canvas>
                <span><strong>${i.label}</strong><kbd>${n + 1}</kbd></span>
              </button>`
            ).join('')}
          </div>
          <div class="cs-tags" aria-hidden="true"></div>
          <div class="cs-stage-foot">
            <button type="button" class="cs-open-workshop" data-act="workshop">${svg('<path d="M4 8h3l1.5-2.5h7L17 8h3v11H4z"/><path d="M12 11v5M9.5 13.5h5"/>')} Desmuntar la càmera</button>
            <div class="cs-workshop" role="group" aria-label="Taller de la càmera">
              <button type="button" data-act="explode"></button>
              <input type="range" min="0" max="100" value="0" data-explode data-key="explode" aria-label="Separació de les peces" />
              <button type="button" data-act="leave-workshop">Tornar a l'avatar</button>
            </div>
            <div class="cs-motions" role="group" aria-label="Moviments">
              ${PREVIEW_MOTIONS.map((m) => `<button type="button" data-motion="${m.id}">${m.label}</button>`).join('')}
            </div>
            <p class="cs-hint"><kbd>←</kbd> <kbd>→</kbd> Girar el model, o arrossega'l<span class="cs-hint-zoom">. Rodeta per acostar-t'hi</span></p>
          </div>
        </section>
        <section class="cs-panel">
          <header class="cs-head">
            <h2>Personalització de l'avatar</h2>
            <label class="cs-name"><span>Nom</span><input id="cs-name" maxlength="28" autocomplete="off" aria-label="Nom de fotògraf/a" /></label>
          </header>
          <div class="cs-tabs" role="tablist">
            ${TABS.map((t) => `<button type="button" role="tab" data-tab="${t.id}">${t.label}</button>`).join('')}
          </div>
          <div class="cs-parts" role="group" aria-label="Què vols canviar"></div>
          <div class="cs-options"></div>
          <div class="cs-msg" role="status"></div>
          <footer class="cs-foot">
            <button type="button" data-act="reset"><kbd>R</kbd> Reiniciar</button>
            <button type="button" data-act="random"><kbd>F</kbd> Aleatori</button>
            <button type="button" class="cs-confirm" data-act="confirm">Confirmar avatar <kbd>Enter</kbd></button>
          </footer>
        </section>
      </div>`;
    document.body.appendChild(this.overlay);

    this.optionsCol = this.overlay.querySelector('.cs-options') as HTMLDivElement;
    this.partsBar = this.overlay.querySelector('.cs-parts') as HTMLDivElement;
    this.canvasWrap = this.overlay.querySelector('.cs-canvas-wrap') as HTMLDivElement;
    this.msgEl = this.overlay.querySelector('.cs-msg') as HTMLDivElement;
    this.nameInput = this.overlay.querySelector('#cs-name') as HTMLInputElement;

    this.overlay.addEventListener('click', (e) => {
      if (e.target === this.overlay) this.close();
      else this.onClick(e);
    });
    this.overlay.addEventListener('input', (e) => this.onInput(e.target as HTMLInputElement));
    this.overlay.addEventListener('change', (e) => {
      const t = e.target as HTMLInputElement;
      this.toneBase = null;
      if (t.dataset.toneField || t.dataset.colorField) this.renderOptions();
    });

    // Mentre el full és obert, les tecles no mouen el jugador ni obren altres panells.
    window.addEventListener('keydown', (e) => this.onKeyDownCapture(e), true);
    window.addEventListener('keyup', (e) => this.turnKeys.delete(e.code), true);
    window.addEventListener('blur', () => this.turnKeys.clear());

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
    this.setMessage('');
    this.undoLook = null;
    this.wholeBody = true;
    this.ensureRenderer();
    Object.assign(this.frame, this.targetFrame());
    this.queueThumbs();
    this.rebuildPreview();
    this.render();
    this.lastFrame = performance.now();
    this.rafId = requestAnimationFrame((t) => this.loop(t));
  }

  close(): void {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.leaveWorkshop();
    this.turnKeys.clear();
    this.overlay.classList.remove('open');
    cancelAnimationFrame(this.rafId);
    this.releaseRenderer();
    this.deps.onChanged?.();
  }

  /** Refresca el contingut si el full és obert (p. ex. després d'una compra a la Botiga). */
  refresh(): void {
    if (!this.isOpen) return;
    this.rebuildPreview();
    this.render();
  }

  // ---------------------------------------------------------------------------
  // Render HTML
  // ---------------------------------------------------------------------------

  private render(): void {
    const { character } = this.deps.profile;
    this.overlay.querySelectorAll<HTMLElement>('[data-gender]').forEach((b) => {
      const on = b.dataset.gender === character.gender;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', String(on));
    });
    this.overlay.querySelectorAll<HTMLElement>('.cs-tabs [data-tab]').forEach((b) => {
      const on = b.dataset.tab === this.tab;
      b.classList.toggle('active', on);
      b.setAttribute('aria-selected', String(on));
    });
    this.overlay.querySelectorAll<HTMLElement>('[data-motion]').forEach((b) => b.classList.toggle('active', b.dataset.motion === this.previewMotion));
    this.overlay.dataset.tab = this.tab;
    this.overlay.classList.toggle('finder', this.showsFinder());
    this.overlay.classList.toggle('can-workshop', this.canUseWorkshop());
    this.overlay.classList.toggle('workshop', this.inWorkshop);
    this.previewReticle();
    const tab = this.tab;
    this.partsBar.innerHTML =
      tab === 'habilitats'
        ? ''
        : PARTS[tab]
            .map((p) => `<button type="button" data-part="${p.id}" class="${p.id === this.part[tab] ? 'active' : ''}" aria-pressed="${p.id === this.part[tab]}">${ICONS[p.icon]}<span>${p.label}</span></button>`)
            .join('');
    if (document.activeElement !== this.nameInput) this.nameInput.value = character.photographerName;
    this.renderOptions();
  }

  private renderOptions(): void {
    // Es repinta tot el bloc: cal tornar el focus on era per poder seguir amb el teclat
    const f = document.activeElement as HTMLElement | null;
    const key = f && this.optionsCol.contains(f) ? f.dataset.key : undefined;
    this.optionsCol.innerHTML =
      this.tab === 'aparenca' ? this.renderAppearance() : this.tab === 'equip' ? this.renderGear() : this.renderSkills();
    if (key) this.optionsCol.querySelector<HTMLElement>(`[data-key="${CSS.escape(key)}"]`)?.focus({ preventScroll: true });
  }

  /** Exemple del visor damunt del personatge mentre es tria la retícula. */
  private showsFinder(): boolean {
    return this.tab === 'equip' && this.part.equip === 'reticula' && !this.wholeBody;
  }

  /** De moment el taller només coneix les càmeres de WORKSHOP_TIERS, i la que portes a la mà. */
  private canUseWorkshop(): boolean {
    return this.tab === 'equip' && this.part.equip !== 'reticula' && WORKSHOP_TIERS.includes(this.deps.cameraSystem.getState().activeCamera);
  }

  private enterWorkshop(): void {
    if (!this.renderer || this.inWorkshop || !this.canUseWorkshop()) return;
    this.workshop = new CameraWorkshop(this.renderer, this.canvasWrap, this.overlay.querySelector('.cs-tags') as HTMLElement, {
      onSound: (kind) => this.deps.playGearMount?.(kind),
      onExplode: (value, target) => this.syncExplode(value, target),
    });
    this.inWorkshop = true;
    this.turnKeys.clear();
    this.render(); // abans de mesurar: canvia els botons de sota i ensenya les etiquetes
    this.rebuildPreview();
    this.resize();
    this.workshop.enter();
  }

  private leaveWorkshop(): void {
    if (!this.inWorkshop) return;
    this.inWorkshop = false;
    this.workshop?.dispose();
    this.workshop = null;
    this.overlay.classList.remove('workshop');
  }

  private syncExplode(value: number, target: number): void {
    const slider = this.overlay.querySelector('[data-explode]') as HTMLInputElement;
    slider.value = String(Math.round(value * 100));
    (this.overlay.querySelector('[data-act="explode"]') as HTMLElement).textContent = target > 0 ? 'Muntar' : 'Desmuntar';
  }

  /** Pinta la retícula amb el color triat i repeteix el gest d'enfocar, com al visor de debò. */
  private previewReticle(): void {
    if (!this.showsFinder()) return;
    const reticle = this.overlay.querySelector('.cs-finder .vf-reticle') as HTMLElement;
    reticle.style.setProperty('--vf-reticle', this.deps.profile.gear.reticleColor);
    reticle.classList.remove('is-sharp');
    window.clearTimeout(this.reticleTimer);
    this.reticleTimer = window.setTimeout(() => reticle.classList.add('is-sharp'), 700);
  }

  private value(field: string): string {
    const { character, gear } = this.deps.profile;
    return ({ ...character, ...gear } as unknown as Record<string, string>)[field];
  }

  private group(title: string, body: string): string {
    return `<div class="cs-group"><h3>${title}</h3>${body}</div>`;
  }

  private chips(group: string, ownedOnly = false): string {
    const current = this.value(group);
    const list = STYLE_GROUPS[group].list.filter((o) => !ownedOnly || this.deps.customization.isUnlocked(o.id, o.costTickets, this.deps.profile));
    return `<div class="cs-chips">${list
      .map((o) => {
        const unlocked = this.deps.customization.isUnlocked(o.id, o.costTickets, this.deps.profile);
        const on = o.id === current;
        const title = o.description ? ` title="${esc(o.description)}"` : '';
        return `<button type="button" class="cs-chip${on ? ' active' : ''}${unlocked ? '' : ' locked'}" data-group="${group}" data-id="${o.id}" data-key="${group}-${o.id}" aria-pressed="${on}"${title}>
          <span class="cs-step" data-step="-1">‹</span><span class="cs-chip-l">${esc(o.label)}${unlocked ? '' : `<small>${o.costTickets} punts</small>`}</span><span class="cs-step" data-step="1">›</span></button>`;
      })
      .join('')}</div>`;
  }

  /** Regulador de claror, colors ràpids i selector lliure. */
  private colors(field: ColorField, label = '', disabled = false): string {
    const cur = this.value(field).toLowerCase();
    const quick = QUICK_COLORS[field] as readonly string[];
    const dis = disabled ? ' disabled' : '';
    return `<div class="cs-colors${disabled ? ' off' : ''}">
      ${label ? `<span class="cs-colors-l">${label}</span>` : ''}
      <input type="range" min="10" max="90" value="${toneOf(cur)}" data-tone-field="${field}" data-key="tone-${field}" aria-label="Claror: ${label || field}"${dis} />
      ${quick
        .map((c) => `<button type="button" class="cs-swatch${c === cur ? ' active' : ''}" style="background:${c}" data-color-field="${field}" data-color="${c}" data-key="${field}-${c}" aria-label="Color ${c}"${dis}></button>`)
        .join('')}
      <label class="cs-swatch cs-custom${quick.includes(cur) ? '' : ' active'}" style="--c:${cur}" title="Un altre color"><input type="color" data-color-field="${field}" data-key="custom-${field}" value="${cur}" aria-label="Un altre color"${dis} /></label>
    </div>`;
  }

  private renderAppearance(): string {
    const c = this.deps.profile.character;
    switch (this.part.aparenca) {
      case 'cap':
        return (
          this.group('Gorra', this.chips('hat') + this.colors('hatColor', 'Color', c.hat === 'cap' || c.hat === 'caputxa')) +
          this.group('Cabell', this.chips('hairStyle') + this.colors('hairColor', 'Color'))
        );
      case 'rostre':
        return (
          this.group(
            'Pell',
            `<div class="cs-colors">${SKIN_TONES.map(
              (s) => `<button type="button" class="cs-swatch${s.id === c.skinTone ? ' active' : ''}" style="background:${s.id}" data-color-field="skinTone" data-color="${s.id}" data-key="skin-${s.id}" title="${s.label}" aria-label="${s.label}"></button>`
            ).join('')}</div>`
          ) +
          this.group('Ulleres', this.chips('glasses')) +
          this.group(
            'Posat',
            this.chips('pose') +
              (c.pose === 'camera_a_punt' && this.deps.cameraSystem.getState().activeCamera === 'mobil_basic'
                ? '<p class="cs-note">Ara portes el mòbil: aquest posat es veurà amb una compacta o una rèflex.</p>'
                : '')
          )
        );
      case 'jaqueta':
        return this.group('Jaqueta / Superior', this.chips('topStyle') + this.colors('jacketColor', 'Peça') + this.colors('shirtColor', 'Samarreta'));
      case 'motxilla':
        return this.group('Motxilla', this.chips('bag') + this.colors('backpackColor', 'Bossa', c.bag === 'cap') + this.colors('strapColor', 'Corretges'));
      default:
        return (
          this.group('Pantalons', this.chips('pantsStyle') + this.colors('pantsColor', 'Color')) +
          this.group('Calçat', this.chips('shoes') + this.colors('shoeColor', 'Color'))
        );
    }
  }

  private renderGear(): string {
    const p = this.deps.profile;
    const state = this.deps.cameraSystem.getState();
    const phone = state.activeCamera === 'mobil_basic';
    const item = (id: string, info: { label: string; spec: string }, active: boolean, attr: string) =>
      `<button type="button" class="cs-item${active ? ' active' : ''}" data-key="item-${id}" data-${attr}="${id}" aria-pressed="${active}">
        <span><strong>${info.label}</strong><small>${info.spec}</small></span>${active ? '<em>En ús</em>' : ''}</button>`;
    const shopNote = "<p class=\"cs-note\">Aquí tries entre el que ja tens. L'equip nou es compra a la Botiga.</p>";
    const phoneNote = phone ? '<p class="cs-note">Ara portes el mòbil a la mà: al carrer, això es veurà quan equipis una compacta o una rèflex.</p>' : '';

    switch (this.part.equip) {
      case 'cos':
        return this.group(
          'Càmera equipada',
          `<div class="cs-items">${ALL_CAMERAS.filter((id) => p.unlockedCameras.includes(id))
            .map((id) => item(id, CAMERA_INFO[id], state.activeCamera === id, 'equip-camera'))
            .join('')}</div>${shopNote}`
        );
      case 'objectiu':
        return this.group(
          'Objectiu muntat',
          `<div class="cs-items">${ALL_LENSES.filter((id) => p.unlockedLenses.includes(id) || state.borrowedLens === id)
            .map((id) => item(id, LENS_INFO[id], state.activeLens === id, 'equip-lens'))
            .join('')}</div>${phone ? '<p class="cs-note">El mòbil no té objectius intercanviables.</p>' : ''}${shopNote}`
        );
      case 'colors':
        return (
          this.group('Folre', this.colors('gripColor')) +
          this.group('Acabat', this.chips('cameraFinish')) +
          this.group("Anell de l'objectiu", this.chips('lensRing')) +
          phoneNote
        );
      case 'reticula':
        return this.group(
          'Retícula del visor',
          this.colors('reticleColor') +
            '<p class="cs-note">És la marca del centre del visor. En enfocar, les cantonades es tanquen i la distància passa a verd.</p>'
        );
      default:
        return this.group('Accessori', this.chips('accessory', true)) + this.group('Filtre òptic', this.chips('opticalFilter', true)) + shopNote + phoneNote;
    }
  }

  private renderSkills(): string {
    return `<div class="cs-skills">${SKILLS.map((s) => {
      const info = SKILL_INFO.find((i) => i.name === s.label);
      const level = info ? skillLevel(this.deps.profile, info.id) : 0;
      return `<div class="cs-skill">${ICONS[s.icon]}<strong>${s.label}</strong><small>${info ? `Nivell ${level} de ${SKILL_MAX_LEVEL}<br/>${skillEffectText(info, level)}` : 'En preparació'}</small></div>`;
    }).join('')}</div>
      <p class="cs-note">Es milloren amb punts a l'Associació FFC.</p>`;
  }

  // ---------------------------------------------------------------------------
  // Interacció
  // ---------------------------------------------------------------------------

  private onKeyDownCapture(e: KeyboardEvent): void {
    if (!this.isOpen) return;
    e.stopImmediatePropagation();
    if (e.target === this.nameInput) {
      if (e.code === 'Enter') this.nameInput.blur();
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    // Les fletxes giren el model, tret que el focus sigui en un regulador
    if ((e.code === 'ArrowLeft' || e.code === 'ArrowRight') && !(e.target as HTMLElement | null)?.matches?.('input')) {
      e.preventDefault();
      this.turnKeys.add(e.code);
      return;
    }
    if (e.repeat) return;
    // Enter damunt d'un botó triat amb el teclat ha de prémer aquell botó
    const focused = document.activeElement as HTMLElement | null;
    if (e.code === 'Enter' && focused?.matches('button:focus-visible, input') && this.overlay.contains(focused)) return;
    const digit = /^(?:Digit|Numpad)([123])$/.exec(e.code);
    if (digit) this.selectIdentity(IDENTITIES[Number(digit[1]) - 1].id);
    else if (e.code === 'KeyR') this.resetLook();
    else if (e.code === 'KeyF') this.randomLook();
    else if (e.code === 'Enter') this.close();
    else return;
    e.preventDefault();
  }

  private setMessage(text: string, isError = false, undo = false): void {
    this.msgEl.textContent = text;
    this.msgEl.classList.toggle('err', isError);
    if (undo) {
      const b = document.createElement('button');
      b.type = 'button';
      b.dataset.act = 'undo';
      b.textContent = 'Desfer';
      this.msgEl.append(' ', b);
    }
  }

  private onClick(e: Event): void {
    const target = e.target as HTMLElement;
    const el = target.closest<HTMLButtonElement>('button');
    if (!el) return;
    const d = el.dataset;
    const { profile, cameraSystem } = this.deps;

    if (d.gender) this.selectIdentity(d.gender as CharacterGender);
    else if (d.act === 'confirm') this.close();
    else if (d.act === 'reset') this.resetLook();
    else if (d.act === 'random') this.randomLook();
    else if (d.act === 'undo') this.undo();
    else if (d.act === 'workshop') this.enterWorkshop();
    else if (d.act === 'explode') this.workshop?.toggle();
    else if (d.act === 'leave-workshop') {
      this.leaveWorkshop();
      this.rebuildPreview();
      this.render();
    }
    else if (d.tab) {
      this.tab = d.tab as SheetTab;
      this.optionsCol.scrollTop = 0;
      this.wholeBody = this.tab === 'habilitats';
      this.setMessage('');
      this.rebuildPreview();
      this.render();
    } else if (d.part && this.tab !== 'habilitats') {
      // Tornar a prémer la part activa alterna entre el detall i el cos sencer
      this.wholeBody = this.part[this.tab] === d.part && !this.wholeBody;
      this.part[this.tab] = d.part;
      this.optionsCol.scrollTop = 0;
      this.setMessage('');
      this.rebuildPreview();
      this.render();
    } else if (d.motion) {
      this.wholeBody = true;
      this.previewMotion = d.motion as AvatarMotion | 'posat';
      this.applyPreviewMotion();
      this.render();
    } else if (d.equipCamera) {
      cameraSystem.selectCameraTier(d.equipCamera as CameraTierId, profile);
      this.setMessage(`Càmera equipada: ${CAMERA_INFO[d.equipCamera as CameraTierId].label}.`);
      this.afterChange(false);
    } else if (d.equipLens) {
      cameraSystem.selectLens(d.equipLens as LensId, profile);
      this.setMessage(`Objectiu muntat: ${LENS_INFO[d.equipLens as LensId].label}.`);
      this.afterChange(false);
    } else if (d.colorField && d.color) this.applyColor(d.colorField, d.color);
    else if (d.group && d.id) {
      // A l'opció triada, les fletxes passen a l'anterior o a la següent
      const step = Number(target.closest<HTMLElement>('[data-step]')?.dataset.step ?? 0);
      if (el.classList.contains('active')) {
        if (step) this.stepStyle(d.group, step);
      } else this.selectStyle(d.group, d.id);
    }
  }

  private onInput(t: HTMLInputElement): void {
    if ('explode' in t.dataset) this.workshop?.setExplode(Number(t.value) / 100);
    else if (t === this.nameInput) {
      this.deps.profile.character.photographerName = t.value;
      this.deps.customization.save(this.deps.profile);
    } else if (t.dataset.toneField) {
      const field = t.dataset.toneField;
      if (this.toneBase?.field !== field) this.toneBase = { field, color: this.value(field) };
      this.applyColor(field, withTone(this.toneBase.color, Number(t.value)), false);
    } else if (t.type === 'color' && t.dataset.colorField) this.applyColor(t.dataset.colorField, t.value, false);
  }

  /** Passa a l'opció següent o anterior saltant les que encara s'han de comprar. */
  private stepStyle(group: string, step: number): void {
    const { profile, customization } = this.deps;
    const list = STYLE_GROUPS[group].list.filter((o) => customization.isUnlocked(o.id, o.costTickets, profile));
    const i = list.findIndex((o) => o.id === this.value(group));
    this.selectStyle(group, list[(i + step + list.length) % list.length].id);
  }

  private selectStyle(group: string, id: string): void {
    const { profile, customization } = this.deps;
    const entry = STYLE_GROUPS[group];
    const opt = entry?.list.find((o) => o.id === id);
    if (!opt) return;
    const wasLocked = !customization.isUnlocked(opt.id, opt.costTickets, profile);
    const res = customization.unlockOrEquipOption(opt.id, opt.costTickets, profile, () => {
      (profile[entry.target] as unknown as Record<string, string>)[group] = opt.id;
    });
    this.setMessage(!res.ok || wasLocked ? res.message : '', !res.ok);
    if (group === 'pose') {
      this.previewMotion = 'posat';
      this.wholeBody = true;
    }
    this.afterChange(entry.target === 'character');
  }

  private selectIdentity(gender: CharacterGender): void {
    const { profile, customization } = this.deps;
    if (profile.character.gender === gender) return;
    customization.switchIdentity(gender, profile);
    this.undoLook = null;
    this.setMessage('');
    this.afterChange(true);
  }

  private replaceLook(look: Partial<CharacterLook>, message: string): void {
    const { character } = this.deps.profile;
    this.undoLook = { gender: character.gender, look: lookOf(character) };
    Object.assign(character, look);
    this.setMessage(message, false, true);
    this.afterChange(true);
  }

  private resetLook(): void {
    this.replaceLook(IDENTITY_LOOKS[this.deps.profile.character.gender], 'Aspecte inicial recuperat.');
  }

  private randomLook(): void {
    const { profile, customization } = this.deps;
    const pick = <T>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)];
    const look: Record<string, string> = {};
    for (const [group, entry] of Object.entries(STYLE_GROUPS)) {
      if (entry.target !== 'character' || group === 'pose') continue;
      look[group] = pick(entry.list.filter((o) => customization.isUnlocked(o.id, o.costTickets, profile))).id;
    }
    for (const [field, list] of Object.entries(QUICK_COLORS)) if (field in profile.character) look[field] = pick(list as readonly string[]);
    this.replaceLook(look as Partial<CharacterLook>, 'Aspecte aleatori.');
  }

  private undo(): void {
    const { character } = this.deps.profile;
    if (this.undoLook?.gender !== character.gender) return;
    Object.assign(character, this.undoLook.look);
    this.undoLook = null;
    this.setMessage('Aspecte anterior recuperat.');
    this.afterChange(true);
  }

  private applyColor(field: string, color: string, rerender = true): void {
    const { profile } = this.deps;
    const target = field in profile.character ? 'character' : 'gear';
    (profile[target] as unknown as Record<string, string>)[field] = color;
    this.afterChange(target === 'character', rerender);
  }

  /** Aplica el perfil al món, desa i refresca. */
  private afterChange(characterChanged: boolean, rerender = true): void {
    const { profile, player, cameraSystem, customization } = this.deps;
    if (characterChanged) player.setCharacterCustomization(profile.character);
    cameraSystem.setGearCustomization(profile.gear);
    customization.save(profile);
    if (characterChanged) this.queueThumbs(profile.character.gender);
    else this.queueThumbs();
    this.rebuildPreview();
    if (rerender) this.render();
    else this.previewReticle();
    this.deps.onChanged?.();
  }

  // ---------------------------------------------------------------------------
  // Previsualització 3D
  // ---------------------------------------------------------------------------

  private ensureRenderer(): void {
    if (this.renderer) return;
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.95;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.canvasWrap.prepend(renderer.domElement);
    this.renderer = renderer;
    if (!this.stage.children.length) this.buildScene();
    this.resizeObs = new ResizeObserver(() => this.resize());
    this.resizeObs.observe(this.canvasWrap);
    this.resize();
  }

  /** En tornar al carrer no ha de quedar cap context WebGL del Full ocupant memòria de vídeo. */
  private releaseRenderer(): void {
    const { renderer } = this;
    if (!renderer) return;
    this.resizeObs?.disconnect();
    this.resizeObs = null;
    disposeObject(this.cameraModel);
    this.cameraModel.clear();
    this.sun.shadow.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
    renderer.domElement.remove();
    this.renderer = null;
  }

  private buildScene(): void {
    const light = (scene: THREE.Scene, shadows: boolean) => {
      const sun = shadows ? this.sun : new THREE.DirectionalLight(0xffe6c8, 2.5);
      sun.position.set(-2.2, 3.6, 3.6);
      if (shadows) {
        sun.castShadow = true;
        sun.shadow.mapSize.set(1024, 1024);
        Object.assign(sun.shadow.camera, { left: -1.6, right: 1.6, top: 2.6, bottom: -1, near: 0.5, far: 12 });
        sun.shadow.bias = -0.0006;
        sun.shadow.normalBias = 0.012;
      }
      const rim = new THREE.DirectionalLight(0xffb070, 1.7);
      rim.position.set(2.8, 2.2, -3);
      scene.add(new THREE.HemisphereLight(0xeaf0ff, 0x7a5a44, 1.7), sun, rim);
    };
    light(this.scene, true);
    light(this.thumbScene, false);

    // Tauleta amb la càmera, com a la maqueta
    const steel = new THREE.MeshStandardMaterial({ color: 0x5b5f61, roughness: 0.75 });
    const disc = (r: number, h: number, y: number) => {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 32), steel);
      m.position.y = y;
      m.castShadow = m.receiveShadow = true;
      this.pedestal.add(m);
    };
    disc(0.2, 0.035, 0.018);
    disc(0.03, 0.76, 0.4);
    disc(0.24, 0.045, 0.8);
    this.cameraModel.position.y = 0.822;
    this.pedestal.add(this.cameraModel);

    const floor = new THREE.Mesh(new THREE.CircleGeometry(1.5, 40), new THREE.ShadowMaterial({ opacity: 0.35 }));
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.stage.add(floor, this.avatarModel.group, this.pedestal);
    this.scene.add(this.stage);

    this.thumbScene.add(this.thumbAvatar.group);
    this.thumbAvatar.group.rotation.y = Math.PI - 0.45;
    this.thumbCamera.position.set(0.02, 1.46, 3.05);
    this.thumbCamera.lookAt(0.02, 1.40, 0);
  }

  private resize(): void {
    if (!this.renderer) return;
    const w = Math.max(1, this.canvasWrap.clientWidth);
    const h = Math.max(1, this.canvasWrap.clientHeight);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.workshop?.resize(w, h, (this.overlay.querySelector('.cs-stage-foot') as HTMLElement).offsetHeight + 14);
    this.frameCamera();
  }

  private targetFrame(): Frame {
    if (this.wholeBody || this.tab === 'habilitats') return FULL_BODY;
    return PARTS[this.tab].find((p) => p.id === this.part[this.tab as keyof typeof this.part])!.frame;
  }

  /** Allunya la càmera el just perquè l'enquadrament hi càpiga, sigui quina sigui la forma del requadre. */
  private frameCamera(): void {
    const f = this.frame;
    const tan = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
    const dist = Math.max(f.halfH / tan, f.halfW / (tan * this.camera.aspect)) + 0.2;
    this.camera.position.set(f.x, f.y + dist * 0.07, dist);
    this.camera.lookAt(f.x, f.y, 0);
    this.camera.updateProjectionMatrix();
  }

  private rebuildPreview(): void {
    if (!this.renderer) return;
    const { profile, cameraSystem } = this.deps;
    const state = cameraSystem.getState();

    if (this.inWorkshop && !this.canUseWorkshop()) this.leaveWorkshop();
    if (this.inWorkshop) this.workshop?.setGear(profile.gear, state.activeCamera, state.activeLens);

    this.avatarModel.setLook(profile.character, profile.gear, state.activeCamera, state.activeLens);
    this.avatarModel.group.position.x = 0.3;
    this.applyPreviewMotion();

    disposeObject(this.cameraModel);
    this.cameraModel.clear();
    // El mòbil només surt a la tauleta quan es tria càmera o objectiu; si no, es veuen els colors en una rèflex
    const phone = state.activeCamera === 'mobil_basic' && this.tab === 'equip' && (this.part.equip === 'cos' || this.part.equip === 'objectiu' || this.part.equip === 'reticula');
    const sample = state.activeCamera === 'mobil_basic' && !phone;
    const mesh = buildCameraMesh(profile.gear, sample ? 'reflex_mirrorless' : state.activeCamera, sample ? '50mm' : state.activeLens);
    mesh.scale.setScalar(1.65);
    const box = new THREE.Box3().setFromObject(mesh);
    mesh.position.set(0, -box.min.y, phone ? 0 : 0.05);
    this.cameraModel.add(mesh);
    this.pedestal.position.x = -0.52;
  }

  /** Animació de la previsualització: el posat triat o un cicle de mostra. */
  private applyPreviewMotion(): void {
    const motion = this.previewMotion === 'posat' ? PhotographerAvatar.restingMotion(this.deps.profile.character.pose) : this.previewMotion;
    this.avatarModel.setMotion(motion, motion === 'walk' ? 3 : motion === 'run' ? 6.5 : 0);
  }

  private queueThumbs(only?: CharacterGender): void {
    for (const i of IDENTITIES) if (!only || i.id === only) this.thumbsPending.add(i.id);
  }

  /** Retrats de les targetes: mateix renderitzador, copiats a un llenç 2D dins del mateix fotograma. */
  private renderThumbs(): void {
    if (!this.renderer || !this.thumbsPending.size || !this.thumbAvatar.isRigged) return;
    const { profile, customization } = this.deps;
    const tier = this.deps.cameraSystem.getState().activeCamera;
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(THUMB_W, THUMB_H, false);
    for (const gender of this.thumbsPending) {
      const look = customization.getIdentityLook(gender, profile);
      // El retrat sempre ensenya la càmera a les mans, com a la maqueta
      this.thumbAvatar.setLook({ photographerName: '', gender, ...look }, profile.gear, tier === 'mobil_basic' ? 'reflex_mirrorless' : tier, '50mm');
      this.thumbAvatar.setMotion('hold');
      this.thumbAvatar.update(1);
      this.renderer.render(this.thumbScene, this.thumbCamera);
      const ctx = this.overlay.querySelector<HTMLCanvasElement>(`[data-thumb="${gender}"]`)?.getContext('2d');
      ctx?.clearRect(0, 0, THUMB_W, THUMB_H);
      ctx?.drawImage(this.renderer.domElement, 0, 0);
    }
    this.thumbsPending.clear();
    this.resize();
  }

  private bindDrag(): void {
    const wrap = this.canvasWrap;
    let turning = '';
    wrap.addEventListener('pointerdown', (e) => {
      const turn = (e.target as HTMLElement).closest<HTMLElement>('[data-turn]')?.dataset.turn;
      if (this.inWorkshop) return; // el gir i el zoom els porta el taller
      wrap.setPointerCapture(e.pointerId);
      if (turn) {
        turning = turn === '1' ? 'ArrowRight' : 'ArrowLeft';
        this.turnKeys.add(turning);
        return;
      }
      this.dragging = true;
      this.lastPointerX = e.clientX;
    });
    wrap.addEventListener('pointermove', (e) => {
      if (!this.dragging) return;
      this.yaw += (e.clientX - this.lastPointerX) * 0.012;
      this.lastPointerX = e.clientX;
    });
    const stop = () => {
      this.dragging = false;
      this.turnKeys.delete(turning);
    };
    wrap.addEventListener('pointerup', stop);
    wrap.addEventListener('pointercancel', stop);
    // Amb el teclat, cada pulsació fa un petit gir
    wrap.addEventListener('click', (e) => {
      const turn = (e.target as HTMLElement).closest<HTMLElement>('[data-turn]')?.dataset.turn;
      if (turn && e.detail === 0) this.yaw += Number(turn) * 0.4;
    });
  }

  private loop(now: number): void {
    if (!this.isOpen || !this.renderer) return;
    const dt = Math.min(0.05, (now - this.lastFrame) / 1000);
    this.lastFrame = now;
    const turn = ((this.turnKeys.has('ArrowRight') ? 1 : 0) - (this.turnKeys.has('ArrowLeft') ? 1 : 0)) * dt * 2.4;
    if (this.inWorkshop && this.workshop) {
      this.workshop.turn(turn);
      this.workshop.update(dt);
      this.workshop.render();
      this.rafId = requestAnimationFrame((t) => this.loop(t));
      return;
    }
    this.yaw += turn;
    const target = this.targetFrame();
    const k = 1 - Math.exp(-dt * 7);
    for (const key of ['x', 'y', 'halfW', 'halfH'] as const) this.frame[key] += (target[key] - this.frame[key]) * k;
    this.frameCamera();
    this.avatarModel.group.rotation.y = this.yaw;
    this.cameraModel.rotation.y = this.yaw;
    this.avatarModel.update(dt);
    this.renderThumbs();
    this.renderer.render(this.scene, this.camera);
    this.rafId = requestAnimationFrame((t) => this.loop(t));
  }
}
