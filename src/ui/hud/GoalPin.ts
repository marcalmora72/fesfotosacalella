/**
 * Senyal groc del destí, al carrer. És del HUD, no de l'escena: així no surt mai a les fotos.
 * Es veu quan mires cap al destí; amb el recordatori, si queda fora de la vista, una fletxa a la
 * vora diu cap a on cal girar-se.
 */
import * as THREE from 'three';
import './goalPin.css';

export interface PinTarget {
  x: number;
  z: number;
  /** Terra al destí (m). */
  groundY: number;
  distanceM: number;
}

export interface PinPlace {
  /** Fracció de l'amplada i de l'alçada de la pantalla. */
  x: number;
  y: number;
  /** Cap a on cal girar-se, si el destí no es veu. */
  turn: 'left' | 'right' | null;
}

export const PIN_TUNING = {
  /** Alçada del punt assenyalat sobre el terra del destí (m): per damunt dels vianants. */
  heightM: 6,
  /** Franja de la pantalla on pot sortir, perquè no tapi el HUD de dalt ni el protagonista. */
  minY: 0.3,
  maxY: 0.46,
  /** A partir d'aquesta fracció de l'amplada, compta com a fora de la vista. */
  edgeX: 0.08,
} as const;

/** On va el senyal. `view` és el destí vist des de la càmera (x dreta, z endavant negatiu); `ndc`, projectat. */
export function placePin(view: { x: number; z: number }, ndc: { x: number; y: number }): PinPlace {
  const { minY, maxY, edgeX } = PIN_TUNING;
  const x = (ndc.x + 1) / 2;
  if (view.z >= 0 || x < edgeX || x > 1 - edgeX) return { x: 0, y: maxY, turn: view.x < 0 ? 'left' : 'right' };
  return { x, y: Math.min(maxY, Math.max(minY, (1 - ndc.y) / 2)), turn: null };
}

export function formatMeters(m: number): string {
  return m >= 1000 ? `${(m / 1000).toFixed(1).replace('.', ',')} km` : `${Math.round(m)} m`;
}

export class GoalPin {
  private readonly el = document.createElement('div');
  private readonly label = document.createElement('span');
  private readonly point = new THREE.Vector3();
  private readonly view = new THREE.Vector3();
  private classes = '';

  constructor(parent: HTMLElement) {
    // La distància ja la diu la targeta: per a un lector de pantalla, el senyal seria soroll
    this.el.setAttribute('aria-hidden', 'true');
    this.el.append(this.label, document.createElement('i'));
    this.setClasses('');
    parent.prepend(this.el); // darrere de la resta del HUD
  }

  /** Cada fotograma. Sense `target` no es veu; `remind` el ressalta i ensenya la fletxa de girar-se. */
  update(camera: THREE.PerspectiveCamera, target: PinTarget | null, remind: boolean): void {
    if (!target) return this.setClasses('');
    camera.updateMatrixWorld(); // si no, aniria un fotograma endarrerit en girar
    this.point.set(target.x, target.groundY + PIN_TUNING.heightM, target.z);
    this.view.copy(this.point).applyMatrix4(camera.matrixWorldInverse);
    const { x: vx, z: vz } = this.view;
    const at = placePin({ x: vx, z: vz }, this.view.applyMatrix4(camera.projectionMatrix));
    if (at.turn && !remind) return this.setClasses('');
    this.setClasses(`is-on${remind ? ' is-remind' : ''}${at.turn ? ` is-turn is-${at.turn}` : ''}`);
    const text = formatMeters(target.distanceM);
    if (this.label.textContent !== text) this.label.textContent = text;
    this.el.style.transform = at.turn
      ? `translateY(${(at.y * window.innerHeight).toFixed(1)}px)`
      : `translate(${(at.x * window.innerWidth).toFixed(1)}px, ${(at.y * window.innerHeight).toFixed(1)}px)`;
  }

  private setClasses(state: string): void {
    const next = `hud-goal-pin ${state}`.trim();
    if (next === this.classes) return;
    this.classes = next;
    this.el.className = next;
  }
}
