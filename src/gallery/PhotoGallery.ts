/** Telèfon › Les meves fotos: graella amb tres mides, amb informació o sense, i foto ampliada. */
import './gallery.css';
import type { CommunityPhotoEntry } from '../CommunityGallery';
import type { TimeOfDay, WeatherType } from '../types';
import { uiIcon } from '../ui/icons';
import type { PhotoEditorOptions } from './PhotoEditor';
import type { RetouchStore } from './RetouchStore';
import { thumbHtml, type PhotoThumbs } from './PhotoThumbs';

const PREFS_KEY = 'ffc_galeria_v1';
/** Fotos per fila, de més petites a més grans. */
const SIZES = [
  { columns: 8, label: 'Petites' },
  { columns: 4, label: 'Mitjanes' },
  { columns: 2, label: 'Grans' },
] as const;
type Columns = (typeof SIZES)[number]['columns'];

const TIME: Record<TimeOfDay, string> = { dia: 'De dia', capvespre: 'Capvespre', nit: 'Nit' };
const WEATHER: Record<WeatherType, string> = { assolellat: 'sol', nuvol: 'núvols', plujos: 'pluja', temporal_llevant: 'temporal de llevant', boira_matinal: 'boira' };
/** Recorregut mínim del dit per passar a una altra foto. */
const SWIPE_PX = 50;

export interface PhotoGalleryDeps {
  thumbs: PhotoThumbs;
  getEntries: () => CommunityPhotoEntry[];
  showOnMap: (id: string) => void;
  /** La foto ampliada s'ha obert o tancat: el botó de tornar ha de canviar. */
  onStepChange: () => void;
  retouches: RetouchStore;
  /** Obre l'editor dins de `root` quan s'ha baixat. */
  openEditor: (root: HTMLElement, options: PhotoEditorOptions, isWanted: () => boolean) => void;
  notify: (text: string) => void;
}

export class PhotoGallery {
  private columns: Columns = 4;
  private showInfo = true;
  private openId: string | null = null;
  private isEditing = false;
  /** Hi ha retocs a mitges a l'editor. */
  private isDirty = false;
  /** A la foto ampliada, ensenya l'original encara que tingui retocs. */
  private showOriginal = false;
  private root: HTMLElement | null = null;
  /** On era la graella en ampliar una foto. */
  private gridScroll = 0;

  constructor(private readonly deps: PhotoGalleryDeps) {
    this.loadPrefs();
    window.addEventListener(
      'keydown',
      (e) => {
        if (!this.openId || this.isEditing || !this.root?.querySelector('.gal-view')?.getClientRects().length) return;
        if (e.code !== 'ArrowLeft' && e.code !== 'ArrowRight') return;
        if ((e.target as HTMLElement | null)?.matches?.('input')) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        this.step(e.code === 'ArrowRight' ? 1 : -1);
      },
      { capture: true }
    );
  }

  render(root: HTMLElement): void {
    this.root = root;
    if (this.isEditing && root.querySelector('.edit')) return; // l'editor es pinta sol: no perdre els retocs a mitges
    this.isEditing = this.isDirty = false;
    const entries = this.deps.getEntries();
    const open = entries.find((e) => e.id === this.openId);
    if (!open) this.openId = null;
    if (open) this.renderPhoto(root, entries, open);
    else this.renderGrid(root, entries);
    this.deps.thumbs.attach(root);
  }

  isPhotoOpen(): boolean {
    return this.openId !== null;
  }

  /** Un pas enrere: de l'editor a la foto, o de la foto a la graella (al mateix punt on era). */
  closePhoto(): void {
    if (this.isEditing) {
      if (this.isDirty) this.deps.notify('Has sortit sense desar els retocs');
      this.closeEditor();
      return;
    }
    this.openId = null;
    if (this.root) {
      this.render(this.root);
      this.root.scrollTop = this.gridScroll;
    }
    this.deps.onStepChange();
  }

  /** La pantalla s'ha tancat: el pròxim cop s'obre per la graella. */
  reset(): void {
    this.openId = null;
    this.isEditing = false;
    this.isDirty = false;
  }

  // ---------------------------------------------------------------- Graella

  private renderGrid(root: HTMLElement, entries: CommunityPhotoEntry[]): void {
    if (entries.length === 0) {
      root.innerHTML = '<p class="page-note">Encara no hi ha cap foto. Fes-ne una amb el Modo Foto i sortirà aquí.</p>';
      return;
    }
    const waiting = entries.filter((e) => e.ownStatus === 'pendent').length;
    const size = this.columns === 2 ? 'large' : 'small';
    root.innerHTML = `
      <div class="gal-bar">
        <p class="gal-count"><strong>${entries.length}</strong> ${entries.length === 1 ? 'foto' : 'fotos'}<small>${waiting} per lliurar · ${entries.length - waiting} ${entries.length - waiting === 1 ? 'lliurada' : 'lliurades'}</small></p>
        <div class="gal-seg" role="group" aria-label="Mida de les fotos">${SIZES.map(
          (s) =>
            `<button type="button" data-columns="${s.columns}" class="${s.columns === this.columns ? 'is-active' : ''}" aria-pressed="${s.columns === this.columns}" title="${s.columns} per fila">${s.label}</button>`
        ).join('')}</div>
        ${this.infoButton()}
      </div>
      <div class="gal-grid" style="--gal-cols:${this.columns}">${entries
        .map(
          (e) => `<button type="button" class="gal-tile" data-photo="${e.id}" title="${e.locationName}">
            ${thumbHtml(e.id, e.locationName, size)}
            ${this.showInfo ? `<span class="gal-cap"><b>${e.locationName}</b><small>${settingsText(e)}</small><small>${statusText(e)}</small></span>` : ''}
          </button>`
        )
        .join('')}</div>`;
    root.querySelectorAll<HTMLButtonElement>('[data-columns]').forEach((btn) =>
      btn.addEventListener('click', () => {
        this.columns = Number(btn.dataset.columns) as Columns;
        this.savePrefs();
        this.render(root);
      })
    );
    this.bindInfo(root);
    root.querySelector('.gal-grid')!.addEventListener('click', (ev) => {
      const id = (ev.target as HTMLElement).closest<HTMLElement>('[data-photo]')?.dataset.photo;
      if (!id) return;
      this.gridScroll = root.scrollTop;
      this.show(id);
    });
  }

  // ---------------------------------------------------------------- Foto ampliada

  private show(id: string): void {
    this.openId = id;
    this.showOriginal = false;
    if (!this.root) return;
    this.render(this.root);
    this.root.scrollTop = 0;
    this.deps.onStepChange();
  }

  private step(dir: 1 | -1): void {
    const entries = this.deps.getEntries();
    const next = entries[entries.findIndex((e) => e.id === this.openId) + dir];
    if (next) this.show(next.id);
  }

  private renderPhoto(root: HTMLElement, entries: CommunityPhotoEntry[], e: CommunityPhotoEntry): void {
    const index = entries.indexOf(e);
    const link = (url: string, label: string) => `<a class="pmap-btn" href="${url}" target="_blank" rel="noopener noreferrer">${label}</a>`;
    root.innerHTML = `
      <div class="gal-view ${this.showInfo ? '' : 'is-bare'}">
        <div class="gal-stage">
          <img src="${(!this.showOriginal && e.retouchUrl) || e.dataUrl}" alt="${e.locationName}" draggable="false" />
          <button type="button" class="gal-step is-prev" data-step="-1" aria-label="Foto anterior" ${index === 0 ? 'disabled' : ''}>${uiIcon('prev')}</button>
          <button type="button" class="gal-step is-next" data-step="1" aria-label="Foto següent" ${index === entries.length - 1 ? 'disabled' : ''}>${uiIcon('next')}</button>
        </div>
        <div class="gal-side">
          <div class="gal-tools"><span>${index + 1} / ${entries.length}</span><button type="button" class="is-primary" data-act="edit">Retocar</button>${this.infoButton()}</div>
          ${
            this.showInfo
              ? `<div class="gal-info">
            <strong>${e.locationName}</strong>
            ${e.timestamp ? `<p>${new Date(e.timestamp).toLocaleString('ca-ES', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' })}</p>` : ''}
            <p>${TIME[e.timeOfDay]}, ${WEATHER[e.weather]}</p>
            <p>${settingsText(e)}</p>
            <p>${statusText(e)}${e.votesCount > 0 ? ` · ${e.starsAvg.toFixed(1)} estrelles (${e.votesCount})` : ''}</p>
            <div class="pmap-actions">
              ${e.retouchUrl ? `<button type="button" class="pmap-btn" data-act="original">${this.showOriginal ? 'Veure la retocada' : 'Veure l’original'}</button>` : ''}
              <button type="button" class="pmap-btn" data-act="map">Veure-la al mapa</button>
              ${link(e.osmUrl, 'Lloc a OpenStreetMap')}
              ${e.subjectOsmUrl ? link(e.subjectOsmUrl, 'Motiu a OpenStreetMap') : ''}
            </div>
          </div>`
              : ''
          }
        </div>
      </div>`;
    root.querySelectorAll<HTMLButtonElement>('[data-step]').forEach((btn) =>
      btn.addEventListener('click', () => this.step(Number(btn.dataset.step) as 1 | -1))
    );
    root.querySelector('[data-act="edit"]')?.addEventListener('click', () => this.openEditor(root, e));
    root.querySelector('[data-act="original"]')?.addEventListener('click', () => {
      this.showOriginal = !this.showOriginal;
      this.render(root);
    });
    root.querySelector('[data-act="map"]')?.addEventListener('click', () => this.deps.showOnMap(e.id));
    this.bindInfo(root);
    this.bindSwipe(root.querySelector('.gal-stage')!);
  }

  // ---------------------------------------------------------------- Editor

  private openEditor(root: HTMLElement, e: CommunityPhotoEntry): void {
    const { retouches, thumbs, notify } = this.deps;
    this.deps.openEditor(
      root,
      {
        dataUrl: e.dataUrl,
        name: e.locationName,
        settings: retouches.get(e.id)?.settings,
        onChange: (isDirty) => (this.isDirty = isDirty),
        onSave: async (result) => {
          const isSaved = await retouches.set(e.id, result);
          thumbs.forget(e.id);
          this.showOriginal = false;
          this.closeEditor();
          if (!isSaved) notify('El navegador no deixa desar els retocs: es perdran en tancar el joc');
          else notify(result ? 'Retocs desats. L’original també es conserva' : 'La foto torna a ser l’original');
        },
      },
      () => this.openId === e.id && root.querySelector('.gal-view') !== null
    );
  }

  /** L'editor ja és a la pantalla. */
  editorOpened(): void {
    this.isEditing = true;
    this.isDirty = false;
    this.deps.onStepChange();
  }

  private closeEditor(): void {
    this.isEditing = false;
    this.isDirty = false;
    // Si mentre es desava s'ha tancat la pantalla, ja es pintarà en tornar-hi
    if (this.root?.querySelector('.edit')) {
      this.root.innerHTML = '';
      this.render(this.root);
    }
    this.deps.onStepChange();
  }

  private bindSwipe(stage: HTMLElement): void {
    let startX: number | null = null;
    stage.addEventListener('pointerdown', (ev) => (startX = ev.isPrimary ? ev.clientX : null));
    stage.addEventListener('pointerup', (ev) => {
      const dx = startX === null ? 0 : ev.clientX - startX;
      startX = null;
      if (Math.abs(dx) > SWIPE_PX) this.step(dx < 0 ? 1 : -1);
    });
  }

  // ---------------------------------------------------------------- Informació i preferències

  private infoButton(): string {
    return `<button type="button" class="gal-info-btn ${this.showInfo ? 'is-active' : ''}" data-act="info" aria-pressed="${this.showInfo}">Informació</button>`;
  }

  private bindInfo(root: HTMLElement): void {
    root.querySelector('[data-act="info"]')?.addEventListener('click', () => {
      this.showInfo = !this.showInfo;
      this.savePrefs();
      this.render(root);
    });
  }

  private loadPrefs(): void {
    try {
      const saved = JSON.parse(localStorage.getItem(PREFS_KEY) ?? '{}') as { columns?: number; showInfo?: boolean } | null;
      this.columns = SIZES.find((s) => s.columns === saved?.columns)?.columns ?? this.columns;
      this.showInfo = saved?.showInfo ?? this.showInfo;
    } catch {
      /* preferències il·legibles: les de sèrie */
    }
  }

  private savePrefs(): void {
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify({ columns: this.columns, showInfo: this.showInfo }));
    } catch {
      /* sense LocalStorage */
    }
  }
}

const settingsText = (e: CommunityPhotoEntry): string =>
  `${e.lens.replace('mm', ' mm')} · ${e.shutterLabel} · ${e.apertureLabel} · ISO ${e.iso}`;
const statusText = (e: CommunityPhotoEntry): string =>
  `${e.ownStatus === 'pendent' ? 'Per lliurar' : 'Lliurada'} · ${e.isEdited || e.retouchUrl ? 'Retocada' : 'Original'}`;
