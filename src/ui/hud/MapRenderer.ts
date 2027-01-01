import { isInsideOutline } from '../../world/TutorialStage';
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

/** Posició del protagonista al mapa. */
export interface MapPlayer {
  x: number;
  z: number;
  /** Rumb de la càmera (rad, 0 = nord, sentit horari): orienta el minimapa. */
  bearing: number;
  /** Rumb cap on es mou el protagonista: orienta la fletxa verda. Si falta, `bearing`. */
  heading?: number;
}

/** Destí actual: punt i radi d'arribada (m). */
export interface MapObjective extends MapMarker {
  radiusM?: number;
}

export interface MapRevealZone {
  x: number;
  z: number;
  radius: number;
  progress: number;
}

export interface DrawOptions {
  labels: boolean;
  /** Amb `labels`, treu només els noms dels carrers. */
  hideStreetLabels?: boolean;
  poiRadius: number;
  selectedPoiId?: string | null;
  objective?: MapObjective | null;
  player: MapPlayer;
  /** Cert si qui crida dibuixa la fletxa després (p. ex. per sobre del destí del minimapa). */
  skipPlayer?: boolean;
  /** Altres fotògrafs del grup o bots (punts petits). */
  companions?: MapMarker[];
  /** Zones fotografiades (color) i pendents (escala de grisos). */
  revealedZones?: MapRevealZone[];
  /** Camí fins al destí. */
  route?: readonly MapMarker[] | null;
  /** Quins llocs es veuen (filtres); sense això, tots. */
  isPoiVisible?: (p: MapPoi) => boolean;
  /** Punts que van i venen (trobades), per damunt dels fixos. */
  extraPois?: readonly MapPoi[];
  /** Llocs amb una anella perquè hi ha una missió pendent. */
  hasMission?: (p: MapPoi) => boolean;
  /** Llocs amb una foto feta: porten un ✓. */
  isDone?: (p: MapPoi) => boolean;
}

export const MAP_COLORS = {
  /** Fora de l'espai obert (tutorial). */
  empty: '#CFC4B2',
  land: '#2A211B',
  landLight: '#3A2D23',
  sea: '#0E5F78',
  seaEdge: '#58B9CF',
  major: '#FDBA74',
  street: '#EFE5D1',
  pedestrian: '#C9A472',
  path: '#9C8A73',
  rail: '#8E8A86',
  player: '#22C55E',
  playerEdge: '#F0FDF4',
  objective: '#FACC15',
  companion: '#7DD3FC',
  mission: '#A3E635',
  encounter: '#2563EB',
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
  private colorCopy: HTMLCanvasElement | null = null;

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

    if (opts.revealedZones) this.drawRevealState(ctx, view, w, h, opts.revealedZones);
    if (this.data.area) this.drawOutsideArea(ctx, view, w, h, this.data.area);
    // Els noms, sempre per damunt de la ruta
    if (opts.route) drawRoute(ctx, view, opts.route);
    if (opts.labels && !opts.hideStreetLabels) this.drawStreetLabels(ctx, view, w, h);
    this.drawPois(ctx, view, w, h, opts);
    for (const c of opts.companions ?? []) {
      const { sx, sy } = worldToScreen(view, c.x, c.z);
      ctx.beginPath();
      ctx.arc(sx, sy, 3.5, 0, Math.PI * 2);
      ctx.fillStyle = MAP_COLORS.companion;
      ctx.fill();
      ctx.lineWidth = 1.2;
      ctx.strokeStyle = '#0b0806';
      ctx.stroke();
    }
    if (!opts.skipPlayer) this.drawPlayer(ctx, view, opts.player);
  }

  /** Tapa el que encara no hi és: paper en blanc fora del contorn, com la maqueta del tutorial. */
  private drawOutsideArea(ctx: CanvasRenderingContext2D, view: MapView, w: number, h: number, outline: NonNullable<MapData['area']>): void {
    const points = outline.map(([x, z]) => worldToScreen(view, x, z));
    const trace = () => {
      points.forEach(({ sx, sy }, i) => (i ? ctx.lineTo(sx, sy) : ctx.moveTo(sx, sy)));
      ctx.closePath();
    };
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, w, h);
    trace();
    ctx.fillStyle = MAP_COLORS.empty;
    ctx.fill('evenodd');
    ctx.beginPath();
    trace();
    ctx.setLineDash([7, 5]);
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(107,90,70,0.85)';
    ctx.stroke();
    ctx.restore();
  }

  private drawRevealState(
    ctx: CanvasRenderingContext2D,
    view: MapView,
    w: number,
    h: number,
    zones: MapRevealZone[]
  ): void {
    // Còpia en color a resolució real: el context pot anar escalat (pantalles de mòbil i HiDPI)
    const copy = (this.colorCopy ??= document.createElement('canvas'));
    if (copy.width !== ctx.canvas.width || copy.height !== ctx.canvas.height) {
      copy.width = ctx.canvas.width;
      copy.height = ctx.canvas.height;
    }
    const copyCtx = copy.getContext('2d');
    if (!copyCtx) return;
    copyCtx.drawImage(ctx.canvas, 0, 0);

    // Tot el plànol en gris i una mica apagat
    ctx.save();
    ctx.globalCompositeOperation = 'saturation';
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = 'rgba(63,63,63,0.38)';
    ctx.fillRect(0, 0, w, h);
    ctx.restore();

    for (const zone of zones) {
      if (zone.progress <= 0) continue;
      const { sx, sy } = worldToScreen(view, zone.x, zone.z);
      const radius = Math.max(0, zone.radius * zone.progress * view.scale);
      if (radius <= 0) continue;
      ctx.save();
      ctx.beginPath();
      ctx.arc(sx, sy, radius, 0, Math.PI * 2);
      ctx.clip();
      // putImageData ignoraria el retall i pintaria tot el plànol; drawImage el respecta
      ctx.drawImage(copy, 0, 0, w, h);
      ctx.restore();
      if (zone.progress < 1) {
        ctx.beginPath();
        ctx.arc(sx, sy, radius, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(251,146,60,0.9)';
        ctx.lineWidth = 2;
        ctx.setLineDash([5, 4]);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }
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
      if (this.data.area && !isInsideOutline(this.data.area, s.label.x, s.label.z)) continue;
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
    const o = opts.objective;
    const destinationR = Math.max(8, r * 1.4);
    const labels: { text: string; sx: number; sy: number; selected: boolean }[] = [];
    for (const p of [...this.data.pois, ...(opts.extraPois ?? [])]) {
      const { sx, sy } = worldToScreen(view, p.x, p.z);
      if (sx < -20 || sy < -20 || sx > w + 20 || sy > h + 20) continue;
      const selected = opts.selectedPoiId === p.id;
      if (!selected && opts.isPoiVisible && !opts.isPoiVisible(p)) continue;
      if (opts.hasMission?.(p)) {
        ctx.beginPath();
        ctx.arc(sx, sy, r * 1.75, 0, Math.PI * 2);
        ctx.lineWidth = 2.5;
        ctx.strokeStyle = MAP_COLORS.mission;
        ctx.stroke();
      }
      drawPoiIcon(ctx, p, sx, sy, selected ? r * 1.35 : r, p.kind === 'location' && opts.isDone?.(p));
      const isMemorial = p.circuit === 'memoria_democratica';
      if (opts.labels && (selected || p.isHero || isMemorial || p.kind === 'hq' || p.kind === 'encounter' || view.scale > 1.6) && p.kind !== 'carrilet') {
        // El punt de destinació és més gros que la marca del lloc: el nom puja per no trepitjar-lo
        const isDestination = !!o && Math.hypot(o.x - p.x, o.z - p.z) < 1;
        labels.push({ text: shortName(p.name), sx, sy: sy - (isDestination ? destinationR * 1.35 + 10 : r + 9), selected });
      }
    }

    if (o) {
      const { sx, sy } = worldToScreen(view, o.x, o.z);
      if (o.radiusM) drawArrivalZone(ctx, sx, sy, o.radiusM * view.scale);
      drawDestination(ctx, sx, sy, w, h, destinationR);
    }

    // Els noms, al final: ni les marques ni la destinació els tapen
    ctx.save();
    ctx.lineJoin = 'round';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = 'rgba(20,14,10,0.9)';
    for (const l of labels) {
      ctx.font = `700 ${l.selected ? 13 : 11}px system-ui, -apple-system, "Segoe UI", sans-serif`;
      ctx.strokeText(l.text, l.sx, l.sy);
      ctx.fillStyle = l.selected ? MAP_COLORS.objective : MAP_COLORS.text;
      ctx.fillText(l.text, l.sx, l.sy);
    }
    ctx.restore();
  }

  /** Dibuixa només la fletxa del protagonista (amb `skipPlayer`, per pintar-la al final). */
  drawPlayerOnTop(ctx: CanvasRenderingContext2D, view: MapView, player: MapPlayer): void {
    this.drawPlayer(ctx, view, player);
  }

  private drawPlayer(ctx: CanvasRenderingContext2D, view: MapView, player: MapPlayer): void {
    const { sx, sy } = worldToScreen(view, player.x, player.z);
    drawPlayerArrow(ctx, sx, sy, (player.heading ?? player.bearing) - view.rotation, player.bearing - view.rotation);
  }
}

export function shortName(name: string): string {
  const cut = name.split(/ \(| i (?=[A-ZÀ-Ú])| — /)[0];
  return cut.length > 30 ? `${cut.slice(0, 28)}…` : cut;
}

export function drawPoiIcon(ctx: CanvasRenderingContext2D, p: MapPoi, sx: number, sy: number, r: number, done = false): void {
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
  } else if (p.kind === 'encounter') {
    const s = r * 1.45;
    ctx.beginPath();
    ctx.arc(sx, sy, s, 0, Math.PI * 2);
    ctx.fillStyle = MAP_COLORS.encounter;
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = '#FFFFFF';
    ctx.stroke();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `800 ${Math.round(s * 1.6)}px system-ui, -apple-system, "Segoe UI", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('?', sx, sy + s * 0.08);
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
    if (done) {
      ctx.beginPath();
      ctx.moveTo(sx - r * 0.5, sy + r * 0.05);
      ctx.lineTo(sx - r * 0.12, sy + r * 0.45);
      ctx.lineTo(sx + r * 0.52, sy - r * 0.4);
      ctx.lineWidth = Math.max(1.4, r * 0.32);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.stroke();
    } else if (p.isHero) {
      ctx.beginPath();
      ctx.arc(sx, sy, r * 0.38, 0, Math.PI * 2);
      ctx.fillStyle = '#1b1511';
      ctx.fill();
    }
  }
  ctx.restore();
}

/**
 * Protagonista: fletxa verda gran que apunta cap on es mou (`angle`), amb un con suau
 * de visió cap on mira la càmera (`viewAngle`). Angles en rad, 0 = amunt a la pantalla.
 */
export function drawPlayerArrow(ctx: CanvasRenderingContext2D, sx: number, sy: number, angle: number, viewAngle: number): void {
  ctx.save();
  ctx.translate(sx, sy);
  // Con de visió (cap on mira)
  ctx.save();
  ctx.rotate(viewAngle);
  const cone = ctx.createRadialGradient(0, 0, 0, 0, 0, 46);
  cone.addColorStop(0, 'rgba(134,239,172,0.38)');
  cone.addColorStop(1, 'rgba(134,239,172,0)');
  ctx.fillStyle = cone;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.arc(0, 0, 46, -Math.PI / 2 - 0.55, -Math.PI / 2 + 0.55);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  // Fletxa (cap on va)
  ctx.rotate(angle);
  ctx.beginPath();
  ctx.moveTo(0, -13);
  ctx.lineTo(9.5, 10);
  ctx.lineTo(0, 5);
  ctx.lineTo(-9.5, 10);
  ctx.closePath();
  ctx.shadowColor = 'rgba(0,0,0,0.65)';
  ctx.shadowBlur = 5;
  ctx.fillStyle = MAP_COLORS.player;
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.lineWidth = 2.2;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = MAP_COLORS.playerEdge;
  ctx.stroke();
  ctx.restore();
}

/** Dreceres del plànol gran (vegeu MapLayers.ts). */
export type PoiFilter = 'all' | 'mission' | 'pending';

/** Anella groga amb un punt: on aniria la destinació si es marqués. */
export function drawMarkPreview(ctx: CanvasRenderingContext2D, sx: number, sy: number): void {
  ctx.save();
  for (const [style, width] of [['rgba(27,21,17,0.85)', 6], [MAP_COLORS.objective, 3]] as const) {
    ctx.beginPath();
    ctx.arc(sx, sy, 10, 0, Math.PI * 2);
    ctx.lineWidth = width;
    ctx.strokeStyle = style;
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.arc(sx, sy, 3, 0, Math.PI * 2);
  ctx.fillStyle = MAP_COLORS.objective;
  ctx.fill();
  ctx.restore();
}

/** Fins al primer carrer o des de l'últim, a partir d'això (m) el tros es pinta amb punts: no hi ha carrer al plànol. */
const ROUTE_HOP_M = 20;

/** Ruta groga pels carrers, amb vora fosca perquè es llegeixi sobre els clars. */
function drawRoute(ctx: CanvasRenderingContext2D, view: MapView, route: readonly MapMarker[]): void {
  const last = route.length - 1;
  if (last < 1) return;
  const isHop = (i: number) => (i === 0 || i === last - 1) && Math.hypot(route[i + 1].x - route[i].x, route[i + 1].z - route[i].z) > ROUTE_HOP_M;
  const stroke = (hops: boolean, width: number, style: string) => {
    ctx.beginPath();
    for (let i = 0; i < last; i++) {
      if (isHop(i) !== hops) continue;
      const a = worldToScreen(view, route[i].x, route[i].z);
      const b = worldToScreen(view, route[i + 1].x, route[i + 1].z);
      // Trams seguits, en un sol traç: les cantonades queden rodones
      if (i === 0 || isHop(i - 1) !== hops) ctx.moveTo(a.sx, a.sy);
      ctx.lineTo(b.sx, b.sy);
    }
    ctx.setLineDash(hops ? [1, 9] : []);
    ctx.lineWidth = width;
    ctx.strokeStyle = style;
    ctx.stroke();
  };
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const hops of [false, true]) {
    stroke(hops, 7, 'rgba(27,21,17,0.8)');
    stroke(hops, 4, MAP_COLORS.objective);
  }
  ctx.restore();
}

/** Zona d'arribada del destí: cercle groc translúcid amb vora discontínua (radi en px). */
export function drawArrivalZone(ctx: CanvasRenderingContext2D, sx: number, sy: number, rPx: number): void {
  if (rPx < 6) return;
  ctx.save();
  ctx.beginPath();
  ctx.arc(sx, sy, rPx, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(252,211,77,0.14)';
  ctx.fill();
  ctx.setLineDash([6, 5]);
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(252,211,77,0.85)';
  ctx.stroke();
  ctx.restore();
}

/**
 * Destinació: punt groc amb una anella que batega (`pulse` 0..1). Si cau fora del requadre,
 * s'enganxa a la vora amb una punta que diu cap on és. `r` = radi en px.
 */
export function drawDestination(
  ctx: CanvasRenderingContext2D,
  sx: number,
  sy: number,
  w: number,
  h: number,
  r: number,
  pulse = 0
): void {
  const margin = r + 7;
  const dx = sx - w / 2;
  const dy = sy - h / 2;
  const k = Math.min(1, (w / 2 - margin) / Math.max(1e-6, Math.abs(dx)), (h / 2 - margin) / Math.max(1e-6, Math.abs(dy)));
  ctx.save();
  ctx.translate(w / 2 + dx * k, h / 2 + dy * k);
  ctx.beginPath();
  ctx.arc(0, 0, r * (1.35 + pulse * 0.5), 0, Math.PI * 2);
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = `rgba(250,204,21,${(0.9 - pulse * 0.7).toFixed(3)})`;
  ctx.stroke();
  ctx.fillStyle = MAP_COLORS.objective;
  ctx.strokeStyle = '#1b1511';
  ctx.lineWidth = 2;
  if (k < 1) {
    ctx.save();
    ctx.rotate(Math.atan2(dy, dx));
    ctx.beginPath();
    ctx.moveTo(r + 6, 0);
    ctx.lineTo(r * 0.5, -r * 0.85);
    ctx.lineTo(r * 0.5, r * 0.85);
    ctx.closePath();
    ctx.stroke();
    ctx.fill();
    ctx.restore();
  }
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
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
