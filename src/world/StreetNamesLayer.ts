import * as THREE from 'three';
import type { CalellaLoader } from '../CalellaLoader';

/**
 * Rètols amb el nom dels carrers pintats sobre el paviment (tecla N).
 *
 * Els noms i traçats són reals: surten de public/data/street_names.json, generat amb
 * blender/build_street_names.py a partir de l'extracte d'OpenStreetMap (ODbL v1.0).
 * Cada rètol és una cinta corba que segueix l'eix del carrer i el relleu del terreny,
 * de manera que el text es llegeix com una marca pintada a l'asfalt.
 */

interface StreetNamesFile {
  attribution: string[];
  streets: { name: string; highway: string; lines: [number, number][][] }[];
}

/** Alçada de les lletres (m) segons el tipus de via d'OSM. */
const TEXT_HEIGHT: Record<string, number> = {
  primary: 3.4,
  secondary: 3.2,
  tertiary: 3.0,
  residential: 3.0,
  living_street: 2.6,
  pedestrian: 2.6,
  unclassified: 2.8,
  service: 2.0,
  footway: 1.5,
  cycleway: 1.5,
  path: 1.3,
  track: 1.6,
  steps: 1.3,
};

const LABEL_SPACING_M = 95; // distància entre rètols repetits d'un mateix carrer
const VISIBLE_RADIUS_M = 320; // només es mostren els rètols propers al jugador
const LIFT_M = 0.32; // per sobre de l'asfalt de Blender (0,10–0,16 m)
const CANVAS_H = 128;

export class StreetNamesLayer {
  readonly group = new THREE.Group();
  private labels: { mesh: THREE.Mesh; center: THREE.Vector2 }[] = [];
  /** Visibles per defecte (l'usuari els vol sempre a la vista); la tecla N els amaga. */
  private enabled = true;
  private suppressed = false;
  private refreshTimer = 0;
  private loaded = false;

  constructor(
    private readonly scene: THREE.Scene,
    private readonly loader: CalellaLoader
  ) {
    this.group.name = 'NomsCarrers';
    this.group.visible = false;
    this.scene.add(this.group);
  }

  async load(url = import.meta.env.BASE_URL + 'data/street_names.json'): Promise<void> {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`No s'ha pogut carregar ${url} (${res.status})`);
    const data = (await res.json()) as StreetNamesFile;
    for (const street of data.streets) {
      const textH = TEXT_HEIGHT[street.highway] ?? 2.4;
      const material = this.createMaterial(street.name);
      const aspect = (material.map as THREE.CanvasTexture).image.width / CANVAS_H;
      const labelLen = textH * aspect;
      for (const line of street.lines) {
        const pts = line.map(([lat, lon]) => {
          const p = this.loader.latLonToLocal(lat, lon);
          return new THREE.Vector2(p.x, p.z);
        });
        this.placeAlong(pts, labelLen, textH, material);
      }
    }
    this.loaded = true;
    this.applyVisibility();
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  toggle(): boolean {
    this.enabled = !this.enabled;
    this.refreshTimer = 0;
    this.applyVisibility();
    return this.enabled;
  }

  /** Amaga temporalment els rètols (p. ex. al Modo Foto, perquè no surtin a les captures). */
  setSuppressed(suppressed: boolean): void {
    if (this.suppressed === suppressed) return;
    this.suppressed = suppressed;
    this.applyVisibility();
  }

  update(deltaSec: number, playerPos: THREE.Vector3): void {
    if (!this.group.visible) return;
    this.refreshTimer -= deltaSec;
    if (this.refreshTimer > 0) return;
    this.refreshTimer = 0.4;
    const r2 = VISIBLE_RADIUS_M * VISIBLE_RADIUS_M;
    for (const label of this.labels) {
      const dx = label.center.x - playerPos.x;
      const dz = label.center.y - playerPos.z;
      label.mesh.visible = dx * dx + dz * dz < r2;
    }
  }

  private applyVisibility(): void {
    this.group.visible = this.loaded && this.enabled && !this.suppressed;
  }

  private createMaterial(name: string): THREE.MeshStandardMaterial {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    const font = `700 ${Math.round(CANVAS_H * 0.62)}px "Trebuchet MS", "Segoe UI", system-ui, sans-serif`;
    let width = 512;
    if (ctx) {
      ctx.font = font;
      width = Math.min(2048, Math.ceil(ctx.measureText(name).width + CANVAS_H * 0.6));
    }
    canvas.width = width;
    canvas.height = CANVAS_H;
    if (ctx) {
      ctx.font = font;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      // Contorn fosc suau perquè es llegeixi tant sobre l'asfalt com sobre el paviment clar
      ctx.lineWidth = CANVAS_H * 0.1;
      ctx.strokeStyle = 'rgba(40, 28, 22, 0.55)';
      ctx.strokeText(name, width / 2, CANVAS_H / 2 + 4, width - 8);
      ctx.fillStyle = '#fff1cf'; // pintura viària crema, càlida (hora daurada)
      ctx.fillText(name, width / 2, CANVAS_H / 2 + 4, width - 8);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    return new THREE.MeshStandardMaterial({
      map: tex,
      emissiveMap: tex,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 0.28, // es pot llegir també de nit
      roughness: 0.85,
      metalness: 0,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
      side: THREE.DoubleSide,
    });
  }

  private placeAlong(pts: THREE.Vector2[], labelLen: number, textH: number, material: THREE.Material): void {
    const cum = [0];
    for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + pts[i].distanceTo(pts[i - 1]));
    const total = cum[cum.length - 1];
    if (total < labelLen + 4) return; // tram massa curt per escriure-hi el nom
    const count = Math.max(1, Math.floor(total / LABEL_SPACING_M));
    const step = total / count;
    for (let k = 0; k < count; k++) {
      const mid = step * (k + 0.5);
      // Busca prop del punt ideal un tram prou recte perquè el text no quedi doblegat
      let start = -1;
      for (const off of [0, 8, -8, 16, -16, 26, -26, 38, -38]) {
        const s0 = mid - labelLen / 2 + off;
        if (s0 < 0 || s0 > total - labelLen) continue;
        if (this.maxTurn(pts, cum, s0, labelLen) < 0.45) {
          start = s0;
          break;
        }
      }
      if (start >= 0) this.buildLabel(pts, cum, start, labelLen, textH, material);
    }
  }

  /** Gir màxim (rad) de l'eix del carrer dins el tram [start, start + len]. */
  private maxTurn(pts: THREE.Vector2[], cum: number[], start: number, len: number): number {
    const n = Math.max(3, Math.ceil(len / 2));
    let prevAngle: number | null = null;
    let first = 0;
    let worst = 0;
    for (let s = 0; s < n; s++) {
      const a = this.sample(pts, cum, start + (len * s) / n);
      const b = this.sample(pts, cum, start + (len * (s + 1)) / n);
      const ang = Math.atan2(b.y - a.y, b.x - a.x);
      if (prevAngle === null) first = ang;
      prevAngle = ang;
      const d = Math.abs(Math.atan2(Math.sin(ang - first), Math.cos(ang - first)));
      worst = Math.max(worst, d);
    }
    return worst;
  }

  private sample(pts: THREE.Vector2[], cum: number[], d: number): THREE.Vector2 {
    let i = 1;
    while (i < cum.length - 1 && cum[i] < d) i++;
    const seg = cum[i] - cum[i - 1] || 1;
    return pts[i - 1].clone().lerp(pts[i], THREE.MathUtils.clamp((d - cum[i - 1]) / seg, 0, 1));
  }

  private buildLabel(
    pts: THREE.Vector2[],
    cum: number[],
    start: number,
    len: number,
    textH: number,
    material: THREE.Material
  ): void {
    const segs = Math.max(4, Math.ceil(len / 1.5));
    const samples: THREE.Vector2[] = [];
    for (let s = 0; s <= segs; s++) samples.push(this.sample(pts, cum, start + (len * s) / segs));
    // El text es llegeix d'oest a est (com en un mapa amb el nord amunt)
    if (samples[samples.length - 1].x < samples[0].x) samples.reverse();

    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    const half = textH / 2;
    for (let s = 0; s <= segs; s++) {
      const prev = samples[Math.max(0, s - 1)];
      const next = samples[Math.min(segs, s + 1)];
      const dir = next.clone().sub(prev).normalize();
      // Esquerra del sentit de lectura vist des de dalt (nord = -Z): (dz, -dx)
      const lx = dir.y;
      const lz = -dir.x;
      const p = samples[s];
      for (const side of [1, -1]) {
        const x = p.x + lx * half * side;
        const z = p.y + lz * half * side;
        positions.push(x, this.loader.getGroundHeight(x, z) + LIFT_M, z);
        uvs.push(s / segs, side > 0 ? 1 : 0);
      }
      if (s < segs) {
        const a = s * 2;
        indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); // normal cap amunt
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    const mesh = new THREE.Mesh(geo, material);
    mesh.renderOrder = 2;
    mesh.receiveShadow = true;
    this.group.add(mesh);
    this.labels.push({ mesh, center: samples[Math.floor(segs / 2)].clone() });
  }
}
