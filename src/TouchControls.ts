import { mobilityIcon } from './mobility/MobilityHud';
import { uiIcon } from './ui/icons';
import type { PlayerController } from './PlayerController';

/**
 * Controls tàctils per a mòbil i tauleta (en horitzontal):
 *  - Joystick virtual a baix a l'esquerra per caminar.
 *  - Arrossegar el dit per la resta de la pantalla per girar la vista.
 *  - Botó de desplaçament al costat del joystick (obre la roda de càmera i vehicle).
 *  - Botons grans a la dreta: saltar, córrer (o impuls, en vehicle), ajupir-se, vista, Modo Foto i disparar.
 */
export interface TouchControlsCallbacks {
  onToggleCamera: () => void;
  onToggleView: () => void;
  onShutter: () => void;
  /** Botó de desplaçament: obre la roda de càmera i vehicle. Fals si ara no pot (tutorial): canvia de mode. */
  onGearWheel: () => boolean;
  /** Es pot canviar de mode ara? */
  canCycleMobility?: () => boolean;
}

const LOOK_SENSITIVITY = 0.0055;

export function isTouchDevice(): boolean {
  return (
    window.matchMedia?.('(pointer: coarse)').matches === true ||
    'ontouchstart' in window ||
    navigator.maxTouchPoints > 0
  );
}

export class TouchControls {
  private readonly root: HTMLDivElement;
  private readonly stick: HTMLDivElement;
  private readonly knob: HTMLDivElement;
  private readonly runBtn: HTMLButtonElement;
  private readonly crouchBtn: HTMLButtonElement;
  private readonly shutterBtn: HTMLButtonElement;
  private readonly mobilityBtn: HTMLButtonElement;

  private stickPointer: number | null = null;
  private stickCenter = { x: 0, y: 0 };
  private lookPointer: number | null = null;
  private lastLook = { x: 0, y: 0 };
  private running = false;
  private crouching = false;

  constructor(
    private readonly player: PlayerController,
    private readonly canvas: HTMLCanvasElement,
    callbacks: TouchControlsCallbacks
  ) {
    this.root = document.createElement('div');
    this.root.id = 'touch-controls';
    this.root.innerHTML = `
      <div class="tc-stick" aria-label="Joystick de moviment"><div class="tc-knob"></div></div>
      <div class="tc-buttons">
        <button type="button" class="tc-btn" data-act="view" aria-label="Canviar vista">${uiIcon('view')}<small>Vista</small></button>
        <button type="button" class="tc-btn" data-act="crouch" aria-label="Ajupir-se">${uiIcon('crouch')}<small>Ajupir</small></button>
        <button type="button" class="tc-btn" data-act="run" aria-label="Córrer">${uiIcon('run')}<small>Córrer</small></button>
        <button type="button" class="tc-btn" data-act="jump" aria-label="Saltar">${uiIcon('jump')}<small>Saltar</small></button>
        <button type="button" class="tc-btn tc-photo" data-act="photo" aria-label="Modo Foto">${uiIcon('photo')}<small>Foto</small></button>
      </div>
      <button type="button" class="tc-btn tc-mobility" data-act="mobility" aria-label="Triar càmera o vehicle"
        style="position:absolute; left:calc(max(18px, env(safe-area-inset-left)) + 146px); bottom:18px; pointer-events:auto;"></button>
      <button type="button" class="tc-shutter" data-act="shutter" aria-label="Disparar"></button>
    `;
    document.body.appendChild(this.root);

    this.stick = this.root.querySelector('.tc-stick') as HTMLDivElement;
    this.knob = this.root.querySelector('.tc-knob') as HTMLDivElement;
    this.runBtn = this.root.querySelector('[data-act="run"]') as HTMLButtonElement;
    this.crouchBtn = this.root.querySelector('[data-act="crouch"]') as HTMLButtonElement;
    this.shutterBtn = this.root.querySelector('[data-act="shutter"]') as HTMLButtonElement;
    this.mobilityBtn = this.root.querySelector('[data-act="mobility"]') as HTMLButtonElement;
    this.syncMobility();
    this.player.addMobilityListener(() => this.syncMobility());

    this.bindStick();
    this.bindLook();

    const on = (act: string, fn: () => void) => {
      const el = this.root.querySelector(`[data-act="${act}"]`);
      el?.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        fn();
      });
    };
    on('jump', () => this.player.triggerJump());
    on('run', () => {
      // Damunt d'un vehicle és l'impuls: dura mentre es manté premut, com Shift
      this.running = this.player.getMobilityConfig().isVehicle || !this.running;
      if (this.running) this.crouching = false;
      this.syncModifiers();
    });
    on('crouch', () => {
      this.crouching = !this.crouching;
      if (this.crouching) this.running = false;
      this.syncModifiers();
    });
    const endImpulse = () => {
      if (!this.running || !this.player.getMobilityConfig().isVehicle) return;
      this.running = false;
      this.syncModifiers();
    };
    for (const type of ['pointerup', 'pointercancel', 'pointerleave']) this.runBtn.addEventListener(type, endImpulse);
    on('mobility', () => {
      if (callbacks.onGearWheel()) return;
      if (callbacks.canCycleMobility?.() ?? true) this.player.cycleMobilityMode();
    });
    on('view', callbacks.onToggleView);
    on('photo', callbacks.onToggleCamera);
    on('shutter', callbacks.onShutter);
  }

  /** Mostra el disparador gran quan el visor està obert. */
  setViewfinderActive(active: boolean): void {
    this.root.classList.toggle('viewfinder-on', active);
    // Dins el visor no es pot pujar a cap vehicle
    this.mobilityBtn.style.display = active ? 'none' : '';
  }

  private syncMobility(): void {
    const m = this.player.getMobilityConfig();
    this.mobilityBtn.innerHTML = `${mobilityIcon(this.player)}<small>${m.label}</small>`;
    this.runBtn.innerHTML = m.isVehicle ? `${uiIcon('boost')}<small>Impuls</small>` : `${uiIcon('run')}<small>Córrer</small>`;
    this.runBtn.setAttribute('aria-label', m.isVehicle ? 'Impuls (mantén premut)' : 'Córrer');
    if (this.running) {
      this.running = false;
      this.syncModifiers();
    }
    // A la bici i al patinet no s'ajup ni se salta
    this.crouchBtn.disabled = m.isVehicle;
    this.crouchBtn.style.opacity = m.isVehicle ? '0.4' : '';
    this.root.classList.toggle('is-riding', m.isVehicle);
  }

  private syncModifiers(): void {
    this.player.setTouchModifiers(this.running, this.crouching);
    this.runBtn.classList.toggle('active', this.running);
    this.crouchBtn.classList.toggle('active', this.crouching);
  }

  private bindStick(): void {
    const radius = () => this.stick.clientWidth / 2;

    const move = (clientX: number, clientY: number) => {
      const r = radius();
      let dx = clientX - this.stickCenter.x;
      let dy = clientY - this.stickCenter.y;
      const len = Math.hypot(dx, dy);
      if (len > r) {
        dx = (dx / len) * r;
        dy = (dy / len) * r;
      }
      this.knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
      // Endavant = dit cap amunt (y negativa a la pantalla).
      this.player.setVirtualJoystick(dx / r, -dy / r);
    };

    const reset = () => {
      this.stickPointer = null;
      this.knob.style.transform = 'translate(-50%, -50%)';
      this.player.setVirtualJoystick(0, 0);
    };

    this.stick.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.stickPointer = e.pointerId;
      this.stick.setPointerCapture(e.pointerId);
      const rect = this.stick.getBoundingClientRect();
      this.stickCenter = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
      move(e.clientX, e.clientY);
    });
    this.stick.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.stickPointer) return;
      move(e.clientX, e.clientY);
    });
    this.stick.addEventListener('pointerup', (e) => {
      if (e.pointerId === this.stickPointer) reset();
    });
    this.stick.addEventListener('pointercancel', (e) => {
      if (e.pointerId === this.stickPointer) reset();
    });
  }

  private bindLook(): void {
    this.canvas.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' || this.lookPointer !== null) return;
      this.lookPointer = e.pointerId;
      this.lastLook = { x: e.clientX, y: e.clientY };
      this.canvas.setPointerCapture(e.pointerId);
    });
    this.canvas.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.lookPointer) return;
      const dx = e.clientX - this.lastLook.x;
      const dy = e.clientY - this.lastLook.y;
      this.lastLook = { x: e.clientX, y: e.clientY };
      this.player.addLookDelta(dx * LOOK_SENSITIVITY, dy * LOOK_SENSITIVITY);
    });
    const end = (e: PointerEvent) => {
      if (e.pointerId === this.lookPointer) this.lookPointer = null;
    };
    this.canvas.addEventListener('pointerup', end);
    this.canvas.addEventListener('pointercancel', end);
  }
}
