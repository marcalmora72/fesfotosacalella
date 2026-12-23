import * as THREE from 'three';

/** Part del cos on apareix la peça nova. */
export type RevealAnchor = 'camera' | 'head' | 'back';

export const REVEAL_TUNING = {
  /** Durada de la llum (s) i moment en què el personatge es torna a girar. */
  durationSec: 2,
  turnBackSec: 1.45,
  /** Gir del cos per ensenyar la peça a la càmera, que és darrere (rad). */
  turnRad: 2.5,
  /** La càmera nova creix de zero a la mida real en aquest temps (s). */
  popSec: 0.45,
  sparks: 22,
};

const GOLD = 0xffc94d;

function glowTexture(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.35, 'rgba(255,255,255,0.45)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

/**
 * Esclat breu de llum daurada al voltant de l'equip nou. No fa servir cap llum de l'escena
 * (afegir-ne una recompilaria tots els materials) ni mescla additiva, que de dia no es veuria.
 */
export class RevealGlow {
  readonly group = new THREE.Group();
  private readonly halo: THREE.Sprite;
  private readonly sparks: THREE.Points;
  private readonly seeds: { angle: number; radius: number; rise: number }[] = [];

  constructor() {
    this.group.name = 'Gear_Reveal_Glow';
    const map = glowTexture();
    const base = { map, color: GOLD, transparent: true, depthWrite: false, fog: false, toneMapped: false };
    this.halo = new THREE.Sprite(new THREE.SpriteMaterial({ ...base, depthTest: false }));
    this.halo.renderOrder = 5;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(REVEAL_TUNING.sparks * 3), 3));
    this.sparks = new THREE.Points(geo, new THREE.PointsMaterial({ ...base, color: 0xffe08a, size: 0.1 }));
    this.sparks.frustumCulled = false;
    for (let i = 0; i < REVEAL_TUNING.sparks; i++) {
      this.seeds.push({ angle: i * 2.4, radius: 0.12 + ((i * 7) % 10) * 0.022, rise: 0.25 + ((i * 3) % 10) * 0.05 });
    }
    this.group.add(this.halo, this.sparks);
    this.group.visible = false;
  }

  /** `k` va de 0 a 1 durant l'efecte. */
  set(k: number, size: number): void {
    this.group.visible = k < 1;
    if (k >= 1) return;
    const fade = Math.min(1, k / 0.12) * (1 - k) ** 1.2;
    this.halo.material.opacity = 0.62 * fade;
    this.halo.scale.setScalar(size * (0.7 + 0.5 * k));
    const pos = this.sparks.geometry.getAttribute('position') as THREE.BufferAttribute;
    this.seeds.forEach((s, i) => {
      const a = s.angle + k * 2.2;
      const r = s.radius * (0.6 + 1.5 * Math.sqrt(k)) * size;
      pos.setXYZ(i, Math.cos(a) * r, (s.rise * k * 1.5 - 0.12) * size, Math.sin(a) * r);
    });
    pos.needsUpdate = true;
    (this.sparks.material as THREE.PointsMaterial).opacity = Math.min(1, fade * 1.5);
  }

  hide(): void {
    this.group.visible = false;
  }
}
