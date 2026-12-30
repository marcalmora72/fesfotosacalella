/** Telèfon › Fotos al mapa: el plànol amb les fotos on s'han fet, la tira de miniatures i la foto triada. */
import './gallery.css';
import type { CommunityPhotoEntry } from '../CommunityGallery';
import type { GeoCoord } from '../types';
import { worldToScreen, type MapView } from '../ui/hud/MapRenderer';
import { thumbHtml, type PhotoThumbs } from './PhotoThumbs';

interface Point {
  x: number;
  z: number;
}

export interface PhotoMapDeps {
  thumbs: PhotoThumbs;
  getEntries: () => CommunityPhotoEntry[];
  getPlayer: () => Point;
  toLocal: (geo: GeoCoord) => Point;
  toGeo: (p: Point) => GeoCoord;
  osmUrl: (geo: GeoCoord) => string;
  drawMap: (canvas: HTMLCanvasElement, x: number, z: number, scale: number) => MapView;
  nearestStopName: (geo: GeoCoord) => string;
  openCarrilet: () => void;
}

/** Píxels per metre: ni tan lluny que no es vegin els carrers ni tan a prop que es perdi el poble. */
const MIN_SCALE = 0.12;
const MAX_SCALE = 0.6;
/** Marge perquè cap foto quedi tallada a la vora, i distància on dues fotos es tapen. */
const EDGE_PX = 34;
const OVERLAP_PX = 34;

const coords = (g: GeoCoord): string => `${g.lat.toFixed(5)}, ${g.lon.toFixed(5)}`;

export class PhotoMapPage {
  /** Foto triada; si és nul·la o ja no hi és, la primera. */
  selectedId: string | null = null;
  private root: HTMLElement | null = null;
  private readonly resize = new ResizeObserver(() => this.layoutMap());

  constructor(private readonly deps: PhotoMapDeps) {}

  render(root: HTMLElement): void {
    this.root = root;
    const stripLeft = root.querySelector('.pmap-strip')?.scrollLeft ?? 0;
    const entries = this.deps.getEntries();
    const selected = entries.find((e) => e.id === this.selectedId) ?? entries[0];
    const here = this.deps.toGeo(this.deps.getPlayer());
    root.innerHTML = `
      <div class="pmap">
        <div class="pmap-main">
          <div class="pmap-map"><canvas></canvas><div class="pmap-pins"></div></div>
          <p class="pmap-legend">
            <span class="is-own">Les teves fotos</span><span class="is-other">D’altres jugadors</span>
            <a href="${this.deps.osmUrl(here)}" target="_blank" rel="noopener noreferrer">Ets a ${coords(here)}</a>
          </p>
          <div class="pmap-strip">${entries
            .map(
              (e) =>
                `<button type="button" class="${tileClass(e, e === selected)}" data-photo="${e.id}" title="${e.locationName}">${thumbHtml(e.id, e.locationName)}</button>`
            )
            .join('')}</div>
        </div>
        ${selected ? this.cardHtml(selected) : ''}
      </div>`;
    const strip = root.querySelector<HTMLElement>('.pmap-strip')!;
    strip.scrollLeft = stripLeft;
    strip.querySelector('.is-on')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    strip.addEventListener('click', (ev) => this.select((ev.target as HTMLElement).closest<HTMLElement>('[data-photo]')?.dataset.photo));
    root.querySelector('[data-act="carrilet"]')?.addEventListener('click', () => this.deps.openCarrilet());
    this.deps.thumbs.attach(root);
    this.resize.disconnect();
    this.resize.observe(root.querySelector('.pmap-map')!); // també fa el primer dibuix
  }

  private select(id: string | undefined): void {
    if (!id || !this.root) return;
    this.selectedId = id;
    this.render(this.root);
  }

  private cardHtml(e: CommunityPhotoEntry): string {
    const link = (url: string, label: string) => `<a class="pmap-btn" href="${url}" target="_blank" rel="noopener noreferrer">${label}</a>`;
    return `
      <article class="pmap-card">
        ${thumbHtml(e.id, e.locationName, 'large')}
        <div>
          <strong>${e.locationName}</strong>
          <p>${e.authorAlias} · ${e.lens} · ${e.shutterLabel} · ${e.apertureLabel} · ISO ${e.iso}</p>
          <p>Feta des de ${coords(e.geoCoord)}</p>
          ${e.subjectGeoCoord ? `<p>Motiu a ${coords(e.subjectGeoCoord)}</p>` : ''}
          <div class="pmap-actions">
            ${link(e.osmUrl, 'Lloc a OpenStreetMap')}
            ${e.subjectOsmUrl ? link(e.subjectOsmUrl, 'Motiu a OpenStreetMap') : ''}
            <button type="button" class="pmap-btn" data-act="carrilet">Carrilet: ${this.deps.nearestStopName(e.geoCoord)}</button>
          </div>
        </div>
      </article>`;
  }

  /** Dibuixa el plànol perquè hi càpiguen el jugador i totes les fotos, i hi posa les miniatures. */
  private layoutMap(): void {
    const box = this.root?.querySelector<HTMLElement>('.pmap-map');
    const canvas = box?.querySelector('canvas');
    if (!box || !canvas || box.clientWidth === 0) return;
    const entries = this.deps.getEntries();
    const at = entries.map((e) => this.deps.toLocal(e.geoCoord));
    const all = [this.deps.getPlayer(), ...at];
    const xs = all.map((p) => p.x);
    const zs = all.map((p) => p.z);
    const [minX, maxX, minZ, maxZ] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
    const fit = Math.min(
      (box.clientWidth - EDGE_PX * 2) / Math.max(1, maxX - minX),
      (box.clientHeight - EDGE_PX * 2) / Math.max(1, maxZ - minZ)
    );
    const scale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, fit));
    const view = this.deps.drawMap(canvas, (minX + maxX) / 2, (minZ + maxZ) / 2, scale);

    // Les fotos que es taparien es junten en una sola miniatura amb el nombre
    const groups: { sx: number; sy: number; items: CommunityPhotoEntry[] }[] = [];
    entries.forEach((entry, i) => {
      const { sx, sy } = worldToScreen(view, at[i].x, at[i].z);
      const near = groups.find((g) => Math.max(Math.abs(g.sx - sx), Math.abs(g.sy - sy)) < OVERLAP_PX);
      if (near) near.items.push(entry);
      else groups.push({ sx, sy, items: [entry] });
    });
    const selectedId = entries.find((e) => e.id === this.selectedId)?.id ?? entries[0]?.id;
    const pins = box.querySelector<HTMLElement>('.pmap-pins')!;
    pins.replaceChildren(
      ...groups.map((g) => {
        const current = g.items.findIndex((e) => e.id === selectedId);
        const shown = g.items[Math.max(0, current)];
        const pin = document.createElement('button');
        pin.type = 'button';
        pin.className = `pmap-pin ${tileClass(shown, current >= 0)}`;
        pin.title = shown.locationName;
        pin.style.left = `${g.sx}px`;
        pin.style.top = `${g.sy}px`;
        pin.innerHTML = thumbHtml(shown.id, shown.locationName) + (g.items.length > 1 ? `<b>${g.items.length}</b>` : '');
        // Tornar-hi a clicar passa a la foto següent del mateix lloc
        pin.addEventListener('click', () => this.select(g.items[(current + 1) % g.items.length].id));
        return pin;
      })
    );
    this.deps.thumbs.attach(pins);
  }
}

const tileClass = (e: CommunityPhotoEntry, isOn: boolean): string =>
  `pmap-tile ${e.isOwnPhoto ? 'is-own' : 'is-other'}${isOn ? ' is-on' : ''}`;
