import './gear-wheel.css';
import type { VehicleModelId } from '../../mobility/VehicleCatalog';
import type { CameraTierId } from '../../types';

/** Una tria de la roda: una càmera, anar a peu o un vehicle. */
export type WheelPick = { kind: 'camera'; id: CameraTierId } | { kind: 'ride'; id: 'a_peu' | VehicleModelId };

export interface WheelItem {
  pick: WheelPick;
  /** Nom curt, per al sector, i nom sencer, per al centre. */
  short: string;
  label: string;
  detail: string;
  art: string;
  /** És el que es porta ara. */
  active: boolean;
  /** Per què ara no es pot triar (p. ex. vehicles dins l'Associació). */
  blocked?: string;
}

export interface GearWheelOptions {
  /** Només el que el jugador té: càmeres a l'esquerra, desplaçament a la dreta. */
  getItems: () => { cameras: WheelItem[]; rides: WheelItem[] };
  canOpen: () => boolean;
  onPick: (pick: WheelPick) => void;
}

const SIZE = 500;
const C = SIZE / 2;
const R_OUT = 240;
const R_IN = 92;
const R_MID = 170;
/** Marge (graus) que separa les càmeres dels vehicles, a dalt i a baix. */
const HALF_GAP = 5;
/** Recorregut del ratolí (px) a partir del qual ja apunta a un sector. */
const DEAD_ZONE = 26;
const POINTER_MAX = 110;
/** Un toc més curt deixa la roda oberta; mantenir la tecla tria en deixar-la anar. */
const TAP_MS = 260;

interface Sector {
  item: WheelItem;
  /** Graus des de dalt, en sentit horari. */
  from: number;
  to: number;
}

const point = (deg: number, r: number): [number, number] => {
  const a = (deg * Math.PI) / 180;
  return [C + Math.sin(a) * r, C - Math.cos(a) * r];
};

function sectorPath(from: number, to: number): string {
  const p = (deg: number, r: number) => point(deg, r).map((v) => v.toFixed(1)).join(' ');
  const large = to - from > 180 ? 1 : 0;
  return `M${p(from, R_OUT)} A${R_OUT} ${R_OUT} 0 ${large} 1 ${p(to, R_OUT)} L${p(to, R_IN)} A${R_IN} ${R_IN} 0 ${large} 0 ${p(from, R_IN)} Z`;
}

/**
 * Roda ràpida: triar càmera o vehicle sense parar el joc ni obrir cap menú. Amb la tecla Tab
 * premuda s'apunta amb el ratolí i es tria en deixar-la anar; amb un toc curt queda oberta i es
 * tria amb un clic. Al mòbil s'obre amb el botó de desplaçament i es toca el sector.
 */
export class GearWheel {
  private readonly root = document.createElement('div');
  private open = false;
  private sectors: Sector[] = [];
  private hovered = -1;
  private aim = { x: 0, y: 0 };
  private keyHeld = false;
  /** Hora de la tecla, no del fotograma: en un equip lent, un toc curt continua sent curt. */
  private pressedAt = 0;
  /** El clic que obre la roda no ha de triar res: només compten els que comencen amb ella oberta. */
  private pressedInside = false;

  constructor(private readonly opts: GearWheelOptions) {
    this.root.id = 'ffc-gear-wheel';
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-label', 'Tria càmera o vehicle');
    document.body.appendChild(this.root);

    // Tot en captura: mentre és oberta, el ratolí apunta a la roda i no gira la vista
    const capture = { capture: true };
    window.addEventListener('keydown', (e) => this.onKeyDown(e), capture);
    window.addEventListener('keyup', (e) => {
      if (e.code !== 'Tab' || !this.keyHeld) return;
      this.keyHeld = false;
      if (this.open && (e.timeStamp - this.pressedAt > TAP_MS || this.hovered >= 0)) this.commit();
    }, capture);
    window.addEventListener('mousemove', (e) => this.onMouseMove(e), capture);
    window.addEventListener('pointerdown', () => (this.pressedInside = this.open), capture);
    window.addEventListener('click', (e) => {
      if (!this.open || !this.pressedInside) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (!document.pointerLockElement) this.aimAt(e.clientX, e.clientY);
      this.commit();
    }, capture);
    window.addEventListener('blur', () => this.close());
  }

  isOpen(): boolean {
    return this.open;
  }

  toggle(): void {
    if (this.open) this.close();
    else this.show();
  }

  close(): void {
    this.keyHeld = false;
    if (!this.open) return;
    this.open = false;
    this.root.classList.remove('is-open');
    this.root.innerHTML = '';
  }

  /** Cada fotograma: si s'obre un menú o el visor, la roda es tanca sense triar res. */
  update(): void {
    if (this.open && !this.opts.canOpen()) this.close();
  }

  private show(): void {
    if (!this.opts.canOpen()) return;
    const { cameras, rides } = this.opts.getItems();
    const spread = (items: WheelItem[], start: number, dir: 1 | -1): Sector[] => {
      const step = (180 - HALF_GAP * 2) / items.length;
      return items.map((item, i) => {
        const a = start + dir * (HALF_GAP + step * i);
        const b = a + dir * step;
        return { item, from: Math.min(a, b), to: Math.max(a, b) };
      });
    };
    // Totes dues llistes van de dalt a baix: les càmeres per l'esquerra i els vehicles per la dreta
    this.sectors = [...spread(cameras, 360, -1), ...spread(rides, 0, 1)];
    this.hovered = -1;
    this.aim = { x: 0, y: 0 };
    this.pressedInside = false;
    this.open = true;
    this.render();
    this.root.classList.add('is-open');
  }

  private commit(): void {
    const item = this.sectors[this.hovered]?.item;
    if (item?.blocked) return;
    this.close();
    if (item && !item.active) this.opts.onPick(item.pick);
  }

  private onKeyDown(e: KeyboardEvent): void {
    if (e.code !== 'Tab' || e.altKey || e.ctrlKey || e.metaKey) return;
    const t = e.target as HTMLElement | null;
    if (!this.open && (!this.opts.canOpen() || (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)))) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (e.repeat) return;
    if (this.open) return this.close();
    this.show();
    this.keyHeld = this.open;
    this.pressedAt = e.timeStamp;
  }

  private onMouseMove(e: MouseEvent): void {
    if (!this.open) return;
    e.stopImmediatePropagation();
    if (!document.pointerLockElement) return this.aimAt(e.clientX, e.clientY);
    this.aim.x += e.movementX;
    this.aim.y += e.movementY;
    const len = Math.hypot(this.aim.x, this.aim.y);
    if (len > POINTER_MAX) {
      this.aim.x *= POINTER_MAX / len;
      this.aim.y *= POINTER_MAX / len;
    }
    this.hover(len < DEAD_ZONE ? -1 : this.sectorAt(this.aim.x, this.aim.y));
  }

  /** Amb el ratolí lliure o el dit, compta la posició real damunt de la roda. */
  private aimAt(clientX: number, clientY: number): void {
    const rect = this.root.querySelector('svg')?.getBoundingClientRect();
    if (!rect) return;
    const x = clientX - (rect.left + rect.width / 2);
    const y = clientY - (rect.top + rect.height / 2);
    const r = Math.hypot(x, y) * (SIZE / rect.width);
    this.hover(r < R_IN || r > R_OUT + 12 ? -1 : this.sectorAt(x, y));
  }

  private sectorAt(x: number, y: number): number {
    const deg = ((Math.atan2(x, -y) * 180) / Math.PI + 360) % 360;
    return this.sectors.findIndex((s) => deg >= s.from && deg <= s.to);
  }

  private hover(index: number): void {
    if (index === this.hovered) return;
    this.hovered = index;
    this.root.querySelectorAll('[data-sector]').forEach((el) => el.classList.toggle('is-hover', Number((el as HTMLElement).dataset.sector) === index));
    this.renderCenter();
  }

  private renderCenter(): void {
    const el = this.root.querySelector('.gw-center');
    if (!el) return;
    const item = this.sectors[this.hovered]?.item;
    if (item) {
      el.innerHTML = `<strong>${item.label}</strong><span>${item.blocked ?? (item.active ? 'És el que portes ara' : item.detail)}</span>`;
      return;
    }
    const now = this.sectors.filter((s) => s.item.active).map((s) => s.item.short);
    el.innerHTML = `<strong>${now.join(' · ')}</strong><span>Tria càmera o vehicle</span>`;
  }

  private render(): void {
    const paths = this.sectors
      .map((s, i) => `<path data-sector="${i}" class="gw-sector${s.item.active ? ' is-active' : ''}${s.item.blocked ? ' is-blocked' : ''}" d="${sectorPath(s.from + 0.6, s.to - 0.6)}"/>`)
      .join('');
    const items = this.sectors
      .map((s, i) => {
        const [x, y] = point((s.from + s.to) / 2, R_MID);
        return `<div data-sector="${i}" class="gw-item${s.item.active ? ' is-active' : ''}${s.item.blocked ? ' is-blocked' : ''}" style="left:${((x / SIZE) * 100).toFixed(2)}%;top:${((y / SIZE) * 100).toFixed(2)}%">
          <span class="gw-art">${s.item.art}</span><b>${s.item.short}</b></div>`;
      })
      .join('');
    this.root.innerHTML = `<div class="gw-dial">
        <svg viewBox="0 0 ${SIZE} ${SIZE}" aria-hidden="true">${paths}</svg>${items}
        <div class="gw-center" role="status" aria-live="polite"></div>
        <span class="gw-side is-left">Càmera</span><span class="gw-side is-right">Vehicle</span>
      </div>`;
    this.renderCenter();
  }
}
