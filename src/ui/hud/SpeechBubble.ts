/** Frase d'un vianant, damunt del seu cap. És del HUD, no de l'escena: així no surt mai a les fotos. */
import * as THREE from 'three';
import './speechBubble.css';

/** Alçada de la bafarada sobre els peus de qui parla (m). */
const ABOVE_FEET_M = 2;

export class SpeechBubble {
  private readonly el = document.createElement('div');
  private readonly text = document.createElement('span');
  private readonly point = new THREE.Vector3();
  private at: THREE.Vector3 | null = null;
  private leftSec = 0;

  constructor(parent: HTMLElement) {
    this.el.className = 'hud-speech';
    this.el.hidden = true;
    this.el.append(this.text);
    parent.prepend(this.el); // darrere de la resta del HUD
  }

  /** `at`: els peus de qui parla; se segueixen mentre dura la frase. */
  say(text: string, at: THREE.Vector3, sec: number): void {
    this.text.textContent = text;
    this.at = at;
    this.leftSec = sec;
  }

  /** Cada fotograma. `quiet`: hi ha alguna cosa més important a la pantalla. */
  update(deltaSec: number, camera: THREE.PerspectiveCamera, quiet: boolean): void {
    if (!this.at) return;
    this.leftSec -= deltaSec;
    if (quiet || this.leftSec <= 0) {
      this.at = null;
      this.el.hidden = true;
      return;
    }
    camera.updateMatrixWorld(); // si no, aniria un fotograma endarrerit en girar
    this.point.copy(this.at).setY(this.at.y + ABOVE_FEET_M).project(camera);
    this.el.hidden = this.point.z > 1 || Math.abs(this.point.x) > 0.95 || Math.abs(this.point.y) > 0.95;
    const x = ((this.point.x + 1) / 2) * window.innerWidth;
    const y = ((1 - this.point.y) / 2) * window.innerHeight;
    this.el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
  }
}
