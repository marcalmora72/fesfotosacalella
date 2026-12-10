import { CIRCUIT_COLORS, type MapData, type MapPoi, type StreetClass } from './MapData';

/**
 * Dibuix vectorial del mapa (minimapa i mapa gran) sobre un Canvas 2D.
 * Paleta «hora daurada mediterrània» de docs/guia_estil_blender_claude.md.
 */

export interface MapView {
  /** Centre de la vista a la pantalla (px CSS). */
  cx: number;
  cy: number;
  /** Punt del món (metres locals) que queda al centre. */
  x: number;
  z: number;
  /** Píxels CSS per metre. */
  scale: number;
  /** Rumb (rad, 0 = nord, sentit horari) que queda cap amunt. 0 = mapa orientat al nord. */
  rotation: number;
}

export interface MapMarker {
  x: number;
  z: number;
}

export interface DrawOptions {
  labels: boolean;
  poiRadius: number;
  selectedPoiId?: string | null;
  objective?: MapMarker | null;
  player: { x: number; z: number; bearing: number };
  /** Altres fotògrafs del grup o bots (punts petits). */
  companions?: MapMarker[];
}

export const MAP_COLORS = {
  land: '#2A211B',
  landLight: '#3A2D23',
  sea: '#0E5F78',
  seaEdge: '#58B9CF',
  major: '#FDBA74',
  street: '#EFE5D1',
  pedestrian: '#C9A472',
  path: '#9C8A73',
  rail: '#8E8A86',
  player: '#FB923C',
  objective: '#FCD34D',
  text: '#F4F1EA',
};

const STREET_WIDTH_M: Record<StreetClass, number> = { major: 9, street: 6, pedestrian: 5, path: 2.2 };
const STREET_ORDER: StreetClass[] = ['path', 'pedestrian', 'street', 'major'];

export function worldToScreen(view: MapView, x: number, z: number): { sx: number; sy: number } {
  const dx = (x - view.x) * view.scale;
  const dz = (z - view.z) * view.scale;
  const c = Math.cos(-view.rotation);
  const s = Math.sin(-view.rotation);
  return { sx: view.cx + dx * c - dz * s, sy: view.cy + dx * s + dz * c };
}

export function screenToWorld(view: MapView, sx: number, sy: number): { x: number; z: number } {
  const dx = sx - view.cx;
  const dy = sy - view.cy;
  const c = Math.cos(view.rotation);
  const s = Math.sin(view.rotation);
  return { x: view.x + (dx * c - dy * s) / view.scale, z: view.z + (dx * s + dy * c) / view.scale };
}

function tracePolyline(ctx: CanvasRenderingContext2D, arr: Float32Array): void {
  ctx.moveTo(arr[0], arr[1]);
  for (let i = 2; i < arr.length; i += 2) ctx.lineTo(arr[i], arr[i + 1]);
}

export class MapRenderer {
  private seaPath: Path2D | null = null;
  private readonly streetPaths = new Map<StreetClass, Path2D>();
  private railPath: Path2D | null = null;
  private builtVersion = -1;

  constructor(private readonly data: MapData) {}

  /** Torna a construir els camins si les dades s'han carregat després. */
  invalidate(): void {
    this.builtVersion = -1;
  }

  private build(): void {
    this.builtVersion = this.data.version;
    this.streetPaths.clear();
    for (const cls of STREET_ORDER) this.streetPaths.set(cls, new Path2D());
    for (const s of this.data.streets) {
      const p = this.streetPaths.get(s.cls)!;
      for (const arr of s.lines) {
        p.moveTo(arr[0], arr[1]);
        for (let i = 2; i < arr.length; i += 2) p.lineTo(arr[i], arr[i + 1]);
      }
    }
    if (this.data.coast) {
      // La costa va de sud-oest a nord-est i el mar queda a +z: tanquem el polígon pel sud-est.
      const c = this.data.coast;
      const sea = new Path2D();
      sea.moveTo(c[0], c[1]);
      for (let i = 2; i < c.length; i += 2) sea.lineTo(c[i], c[i + 1]);
      const lastX = c[c.length - 2];
      const lastZ = c[c.length - 1];
      sea.lineTo(lastX + 6000, lastZ - 2400);
      sea.lineTo(lastX + 6000, 8000);
      sea.lineTo(c[0] - 6000, 8000);
      sea.lineTo(c[0] - 6000, c[1] + 2400);
      sea.closePath();
      this.seaPath = sea;
    }
    if (this.data.rail) {
      const r = new Path2D();
      const arr = this.data.rail;
      r.moveTo(arr[0], arr[1]);
      for (let i = 2; i < arr.length; i += 2) r.lineTo(arr[i], arr[i + 1]);
      this.railPath = r;
    }
  }

  draw(ctx: CanvasRenderingContext2D, view: MapView, w: number, h: number, opts: DrawOptions): void {
    if (this.builtVersion !== this.data.version) this.build();
    ctx.save();
    // Fons: terra càlid amb un lleuger degradat
    const grad = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, Math.max(w, h) * 0.75);
    grad.addColorStop(0, MAP_COLORS.landLight);
    grad.addColorStop(1, MAP_COLORS.land);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Transformació món → pantalla
    ctx.translate(view.cx, view.cy);
    ctx.rotate(-view.rotation);
    ctx.scale(view.scale, view.scale);
    ctx.translate(-view.x, -view.z);
    const px = 1 / view.scale; // 1 píxel en metres

    if (this.seaPath) {
      ctx.fillStyle = MAP_COLORS.sea;
      ctx.fill(this.seaPath);
    }
    if (this.data.coast) {
      ctx.beginPath();
      tracePolyline(ctx, this.data.coast);
      ctx.strokeStyle = MAP_COLORS.seaEdge;
      ctx.globalAlpha = 0.55;
      ctx.lineWidth = 2.2 * px;
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    // Vora fosca dels carrers (dóna relleu) i després el traç clar
    for (const cls of STREET_ORDER) {
      const path = this.streetPaths.get(cls);
      if (!path || cls === 'path') continue;
      ctx.strokeStyle = 'rgba(12,8,6,0.55)';
      ctx.lineWidth = Math.max(STREET_WIDTH_M[cls], 2.4 * px) + 2.2 * px;
      ctx.stroke(path);
    }
    for (const cls of STREET_ORDER) {
      const path = this.streetPaths.get(cls);
      if (!path) continue;
      ctx.strokeStyle = MAP_COLORS[cls];
      ctx.globalAlpha = cls === 'path' ? 0.6 : cls === 'street' ? 0.82 : 0.95;
      ctx.lineWidth = Math.max(STREET_WIDTH_M[cls], (cls === 'path' ? 1 : 2) * px);
      if (cls === 'path') ctx.setLineDash([3 * px, 3 * px]);
      ctx.stroke(path);
      ctx.setLineDash([]);
    }
    ctx.globalAlpha = 1;

    if (this.railPath) {
      ctx.strokeStyle = MAP_COLORS.rail;
      ctx.lineWidth = 3 * px;
      ctx.stroke(this.railPath);
      ctx.strokeStyle = '#1b1511';
      ctx.lineWidth = 1.4 * px;
      ctx.setLineDash([5 * px, 5 * px]);
      ctx.stroke(this.railPath);
      ctx.setLineDash([]);
    }

    ctx.restore();

    if (opts.labels) this.drawStreetLabels(ctx, view, w, h);
    this.drawPois(ctx, view, w, h, opts);
    for (const c of opts.companions ?? []) {
      const { sx, sy } = worldToScreen(view, c.x, c.z);
      ctx.beginPath();
      ctx.arc(sx, sy, 3.5, 0, Math.PI * 2);
      ctx.fillStyle = '#34D399';
      ctx.fill();
      ctx.lineWidth = 1.2;
      ctx.strokeStyle = '#0b0806';
      ctx.stroke();
    }
    this.drawPlayer(ctx, view, opts.player);
  }

  private drawStreetLabels(ctx: CanvasRenderingContext2D, view: MapView, w: number, h: number): void {
    if (view.scale < 0.55) return;
    ctx.save();
    ctx.lineJoin = 'round';
    ctx.font = `600 ${view.scale > 2 ? 12 : view.scale > 1 ? 10.5 : 9.5}px system-ui, -apple-system, "Segoe UI", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const s of this.data.streets) {
      if (!s.label || s.cls === 'path') continue;
      const { sx, sy } = worldToScreen(view, s.label.x, s.label.z);
      if (sx < -80 || sy < -20 || sx > w + 80 || sy > h + 20) continue;
      const width = ctx.measureText(s.name).width;
      if (width > s.label.length * view.scale * 2.2) continue;
      let angle = s.label.angle - view.rotation;
      if (angle > Math.PI / 2) angle -= Math.PI;
      if (angle < -Math.PI / 2) angle += Math.PI;
      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(angle);
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(20,14,10,0.85)';
      ctx.strokeText(s.name, 0, 0);
      ctx.fillStyle = 'rgba(244,241,234,0.92)';
      ctx.fillText(s.name, 0, 0);
      ctx.restore();
    }
    ctx.restore();
  }

  private drawPois(ctx: CanvasRenderingContext2D, view: MapView, w: number, h: number, opts: DrawOptions): void {
    const r = opts.poiRadius;
    ctx.save();
    ctx.lineJoin = 'round';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const p of this.data.pois) {
      const { sx, sy } = worldToScreen(view, p.x, p.z);
      if (sx < -20 || sy < -20 || sx > w + 20 || sy > h + 20) continue;
      const selected = opts.selectedPoiId === p.id;
      drawPoiIcon(ctx, p, sx, sy, selected ? r * 1.35 : r);
      if (opts.labels && (selected || p.isHero || p.kind === 'hq' || view.scale > 1.6) && p.kind !== 'carrilet') {
        ctx.font = `700 ${selected ? 13 : 11}px system-ui, -apple-system, "Segoe UI", sans-serif`;
        const label = shortName(p.name);
        ctx.lineWidth = 3.5;
        ctx.strokeStyle = 'rgba(20,14,10,0.9)';
        ctx.strokeText(label, sx, sy - r - 9);
        ctx.fillStyle = selected ? MAP_COLORS.objective : MAP_COLORS.text;
        ctx.fillText(label, sx, sy - r - 9);
      }
    }
    ctx.restore();

    if (opts.objective) {
      const { sx, sy } = worldToScreen(view, opts.objective.x, opts.objective.z);
      if (sx >= 0 && sy >= 0 && sx <= w && sy <= h) drawObjectiveDiamond(ctx, sx, sy, r + 2);
    }
  }

  private drawPlayer(ctx: CanvasRenderingContext2D, view: MapView, player: DrawOptions['player']): void {
    const { sx, sy } = worldToScreen(view, player.x, player.z);
    const angle = player.bearing - view.rotation;
    ctx.save();
    ctx.translate(sx, sy);
    // Con de visió
    ctx.rotate(angle);
    const cone = ctx.createRadialGradient(0, 0, 0, 0, 0, 46);
    cone.addColorStop(0, 'rgba(253,186,116,0.42)');
    cone.addColorStop(1, 'rgba(253,186,116,0)');
    ctx.fillStyle = cone;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, 46, -Math.PI / 2 - 0.55, -Math.PI / 2 + 0.55);
    ctx.closePath();
    ctx.fill();
    // Fletxa
    ctx.beginPath();
    ctx.moveTo(0, -10);
    ctx.lineTo(7.5, 8);
    ctx.lineTo(0, 4);
    ctx.lineTo(-7.5, 8);
    ctx.closePath();
    ctx.shadowColor = 'rgba(0,0,0,0.6)';
    ctx.shadowBlur = 4;
    ctx.fillStyle = MAP_COLORS.player;
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#FFF7ED';
    ctx.stroke();
    ctx.restore();
  }
}

export function shortName(name: string): string {
  const cut = name.split(/ \(| i (?=[A-ZÀ-Ú])| — /)[0];
  return cut.length > 30 ? `${cut.slice(0, 28)}…` : cut;
}

export function drawPoiIcon(ctx: CanvasRenderingContext2D, p: MapPoi, sx: number, sy: number, r: number): void {
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.55)';
  ctx.shadowBlur = 3;
  if (p.kind === 'carrilet') {
    const s = r * 0.85;
    // Parada pendent d'activar: gris apagat; activada: ambre
    ctx.fillStyle = p.activated === false ? '#8a8178' : '#F59E0B';
    roundRect(ctx, sx - s, sy - s, s * 2, s * 2, s * 0.45);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.lineWidth = 1.4;
    ctx.strokeStyle = '#1b1511';
    ctx.stroke();
    ctx.fillStyle = '#1b1511';
    ctx.fillRect(sx - s * 0.5, sy - s * 0.35, s, s * 0.5);
  } else if (p.kind === 'hq') {
    ctx.beginPath();
    ctx.arc(sx, sy, r * 1.25, 0, Math.PI * 2);
    ctx.fillStyle = '#B85A3A';
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#FFF7ED';
    ctx.stroke();
    // Petita càmera
    ctx.fillStyle = '#FFF7ED';
    const s = r * 0.62;
    roundRect(ctx, sx - s, sy - s * 0.6, s * 2, s * 1.3, 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(sx, sy + s * 0.05, s * 0.42, 0, Math.PI * 2);
    ctx.fillStyle = '#B85A3A';
    ctx.fill();
  } else {
    const color = p.circuit ? CIRCUIT_COLORS[p.circuit] : '#EFE5D1';
    ctx.beginPath();
    ctx.arc(sx, sy, r, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = '#1b1511';
    ctx.stroke();
    if (p.isHero) {
      ctx.beginPath();
      ctx.arc(sx, sy, r * 0.38, 0, Math.PI * 2);
      ctx.fillStyle = '#1b1511';
      ctx.fill();
    }
  }
  ctx.restore();
}

export function drawObjectiveDiamond(ctx: CanvasRenderingContext2D, sx: number, sy: number, r: number): void {
  ctx.save();
  ctx.translate(sx, sy);
  ctx.rotate(Math.PI / 4);
  ctx.shadowColor = 'rgba(252,211,77,0.8)';
  ctx.shadowBlur = 8;
  ctx.fillStyle = MAP_COLORS.objective;
  ctx.fillRect(-r * 0.75, -r * 0.75, r * 1.5, r * 1.5);
  ctx.shadowBlur = 0;
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#1b1511';
  ctx.strokeRect(-r * 0.75, -r * 0.75, r * 1.5, r * 1.5);
  ctx.restore();
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
