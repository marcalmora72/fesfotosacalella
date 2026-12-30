/** Retocar una foto de la galeria: ajustos, filtres i retall, amb vista prèvia, com al mòbil. */
import { DEFAULT_LAB_SETTINGS, PhotoLab, type CropAspectRatio, type PhotoLabSettings } from '../PhotoLab';
import { GOLDEN_FILTERS } from '../skills/GoldenHour';
import { uiIcon } from '../ui/icons';
import type { RetouchResult } from './RetouchStore';

export interface PhotoEditorOptions {
  /** La captura original: els retocs sempre s'apliquen sobre ella, no l'un damunt de l'altre. */
  dataUrl: string;
  name: string;
  /** Retocs que ja tenia, per continuar-los. */
  settings?: PhotoLabSettings;
  /** Torna a la foto sense desar. */
  onBack: () => void;
  onChange: (isDirty: boolean) => void;
  /** `null`: s'han tret tots els retocs. */
  onSave: (result: RetouchResult | null) => Promise<void>;
}

type SliderKey = 'exposureEv' | 'contrast' | 'saturation' | 'temperature' | 'sharpness' | 'filterIntensity';
interface Slider {
  key: SliderKey;
  label: string;
  min: number;
  max: number;
  step: number;
  /** Valor que es llegeix al costat, per unitat interna. */
  shown: number;
}
const ADJUSTMENTS: readonly Slider[] = [
  { key: 'exposureEv', label: 'Llum', min: -1, max: 1, step: 0.02, shown: 100 },
  { key: 'contrast', label: 'Contrast', min: -50, max: 50, step: 1, shown: 2 },
  { key: 'saturation', label: 'Color', min: -100, max: 100, step: 1, shown: 1 },
  { key: 'temperature', label: 'Calidesa', min: -50, max: 50, step: 1, shown: 2 },
  { key: 'sharpness', label: 'Nitidesa', min: 0, max: 100, step: 1, shown: 1 },
];
const INTENSITY: Slider = { key: 'filterIntensity', label: 'Intensitat', min: 0.05, max: 1, step: 0.05, shown: 100 };
const CROPS: readonly { id: CropAspectRatio; label: string }[] = [
  { id: 'original', label: 'Sencera' },
  { id: '1:1', label: 'Quadrada 1:1' },
  { id: '3:2', label: 'Horitzontal 3:2' },
  { id: '2:3', label: 'Vertical 2:3' },
  { id: '16:9', label: 'Panoràmica 16:9' },
];
const TABS = [
  { id: 'adjust', label: 'Ajustos' },
  { id: 'filter', label: 'Filtres' },
  { id: 'crop', label: 'Retall' },
] as const;
type TabId = (typeof TABS)[number]['id'];

/** Costat llarg de la vista prèvia: prou per veure-la bé i lleuger per a un mòbil. */
const PREVIEW_PX = 900;
const FILTER_THUMB_PX = 150;
const JPEG_QUALITY = 0.92;

export class PhotoEditor {
  private readonly lab = new PhotoLab();
  private readonly settings: PhotoLabSettings;
  private readonly initial: string;
  private tab: TabId = 'adjust';
  private frame = 0;
  private isComparing = false;
  private isSaving = false;

  private constructor(
    private readonly root: HTMLElement,
    private readonly img: HTMLImageElement,
    private readonly options: PhotoEditorOptions
  ) {
    this.settings = { ...DEFAULT_LAB_SETTINGS, ...options.settings };
    this.initial = JSON.stringify(this.settings);
    this.renderShell();
  }

  /** `isWanted`: el jugador encara és a la foto quan ha acabat de baixar. */
  static async open(root: HTMLElement, options: PhotoEditorOptions, isWanted: () => boolean): Promise<PhotoEditor | null> {
    const img = await new PhotoLab().loadImage(options.dataUrl);
    return isWanted() ? new PhotoEditor(root, img, options) : null;
  }

  private renderShell(): void {
    this.root.innerHTML = `
      <div class="edit">
        <div class="edit-stage"><div class="edit-photo"><canvas aria-label="${this.options.name}"></canvas><div class="edit-crop"></div></div><button type="button" class="gal-back" data-act="back">${uiIcon('prev')}Tornar a la foto</button></div>
        <div class="edit-side">
          <div class="gal-seg edit-tabs">${TABS.map((t) => `<button type="button" data-tab="${t.id}">${t.label}</button>`).join('')}</div>
          <div class="edit-body"></div>
          <div class="edit-foot">
            <button type="button" data-act="compare">Veure l’original</button>
            <button type="button" data-act="reset">Treure retocs</button>
            <button type="button" class="is-primary" data-act="save">Desar a Favorites</button>
            <small>A Favorites hi va una còpia. L’original es conserva i és el que es lliura: els retocs no canvien els punts ni els encàrrecs.</small>
          </div>
        </div>
      </div>`;
    this.root.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach((btn) =>
      btn.addEventListener('click', () => {
        this.tab = btn.dataset.tab as TabId;
        this.renderTab();
      })
    );
    this.find('[data-act="reset"]').addEventListener('click', () => {
      Object.assign(this.settings, DEFAULT_LAB_SETTINGS);
      this.renderTab();
      this.changed();
    });
    this.find('[data-act="back"]').addEventListener('click', () => this.options.onBack());
    this.find('[data-act="save"]').addEventListener('click', () => void this.save());
    this.find('[data-act="compare"]').addEventListener('click', () => this.setComparing(!this.isComparing));
    this.bindCropDrag(this.find('.edit-photo'));
    this.renderTab();
  }

  private renderTab(): void {
    this.root.querySelectorAll<HTMLElement>('[data-tab]').forEach((b) => b.classList.toggle('is-active', b.dataset.tab === this.tab));
    const body = this.find('.edit-body');
    if (this.tab === 'adjust') this.renderSliders(body, ADJUSTMENTS);
    else if (this.tab === 'filter') this.renderFilters(body);
    else this.renderCrops(body);
    this.find('.edit').classList.toggle('is-cropping', this.tab === 'crop' && this.settings.cropAspect !== 'original');
    if (this.isComparing) this.setComparing(false);
    this.schedule();
  }

  private renderSliders(body: HTMLElement, sliders: readonly Slider[]): void {
    body.innerHTML = sliders
      .map(
        (s) =>
          `<label class="edit-slider"><span>${s.label}</span><output></output><input type="range" data-key="${s.key}" min="${s.min}" max="${s.max}" step="${s.step}" /></label>`
      )
      .join('');
    for (const s of sliders) {
      const input = body.querySelector<HTMLInputElement>(`[data-key="${s.key}"]`)!;
      const output = input.parentElement!.querySelector('output')!;
      const show = (): void => {
        const v = Math.round(this.settings[s.key] * s.shown);
        output.textContent = v > 0 && s.min < 0 ? `+${v}` : `${v}`;
      };
      input.value = String(this.settings[s.key]);
      show();
      input.addEventListener('input', () => {
        this.settings[s.key] = Number(input.value);
        show();
        this.changed();
      });
    }
  }

  private renderFilters(body: HTMLElement): void {
    body.innerHTML = `<div class="edit-filters">${GOLDEN_FILTERS.map(
      (f) => `<button type="button" data-filter="${f.id}" class="${f.id === this.settings.filter ? 'is-active' : ''}"><span>${f.label}</span></button>`
    ).join('')}</div><div class="edit-intensity"></div>`;
    body.querySelectorAll<HTMLButtonElement>('[data-filter]').forEach((btn) => {
      const filter = btn.dataset.filter as PhotoLabSettings['filter'];
      btn.prepend(this.lab.render(this.img, { ...this.settings, filter, sharpness: 0, cropAspect: '1:1' }, FILTER_THUMB_PX));
      btn.addEventListener('click', () => {
        this.settings.filter = filter;
        body.querySelectorAll('[data-filter]').forEach((b) => b.classList.toggle('is-active', b === btn));
        this.renderIntensity();
        this.changed();
      });
    });
    this.renderIntensity();
  }

  private renderIntensity(): void {
    this.renderSliders(this.find('.edit-intensity'), this.settings.filter === 'none' ? [] : [INTENSITY]);
  }

  private renderCrops(body: HTMLElement): void {
    body.innerHTML = `<div class="edit-crops">${CROPS.map(
      (c) => `<button type="button" data-crop="${c.id}" class="${c.id === this.settings.cropAspect ? 'is-active' : ''}">${c.label}</button>`
    ).join('')}</div>${this.settings.cropAspect === 'original' ? '' : '<p>Arrossega la foto per triar quina part es queda.</p>'}`;
    body.querySelectorAll<HTMLButtonElement>('[data-crop]').forEach((btn) =>
      btn.addEventListener('click', () => {
        Object.assign(this.settings, { cropAspect: btn.dataset.crop, cropX: 0.5, cropY: 0.5 });
        this.renderTab();
        this.changed();
      })
    );
  }

  // ---------------------------------------------------------------- Vista prèvia

  private changed(): void {
    if (this.isComparing) this.setComparing(false);
    this.options.onChange(JSON.stringify(this.settings) !== this.initial);
    this.schedule();
  }

  /** Un sol dibuix per fotograma, encara que la barra enviï molts valors. */
  private schedule(): void {
    if (this.frame) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      if (this.root.querySelector('.edit-photo')) this.draw();
    });
  }

  private draw(): void {
    // En retallar es veu la foto sencera, amb el marc a sobre
    const whole = this.tab === 'crop';
    const settings = this.isComparing ? DEFAULT_LAB_SETTINGS : whole ? { ...this.settings, cropAspect: 'original' as const } : this.settings;
    const out = this.lab.render(this.img, settings, PREVIEW_PX);
    const canvas = this.find('canvas') as HTMLCanvasElement;
    canvas.width = out.width;
    canvas.height = out.height;
    canvas.getContext('2d')?.drawImage(out, 0, 0);
    this.find('.edit-photo').style.setProperty('--ratio', String(out.width / out.height));
    this.placeCropFrame();
  }

  private placeCropFrame(): void {
    const { naturalWidth: w, naturalHeight: h } = this.img;
    const c = this.lab.computeCropRect(w, h, this.settings);
    const frame = this.find('.edit-crop');
    frame.style.cssText = `left:${(c.x / w) * 100}%;top:${(c.y / h) * 100}%;width:${(c.w / w) * 100}%;height:${(c.h / h) * 100}%`;
  }

  private bindCropDrag(photo: HTMLElement): void {
    photo.addEventListener('pointerdown', (e) => {
      if (this.tab !== 'crop' || this.settings.cropAspect === 'original' || !e.isPrimary) return;
      e.preventDefault();
      photo.setPointerCapture(e.pointerId);
      const box = photo.getBoundingClientRect();
      const { naturalWidth: w, naturalHeight: h } = this.img;
      const c = this.lab.computeCropRect(w, h, this.settings);
      const start = { x: e.clientX, y: e.clientY, cropX: this.settings.cropX, cropY: this.settings.cropY };
      const along = (from: number, moved: number, side: number, free: number): number =>
        free <= 0 ? from : Math.min(1, Math.max(0, from + (moved / side) / free));
      const onMove = (ev: PointerEvent): void => {
        this.settings.cropX = along(start.cropX, ev.clientX - start.x, box.width, (w - c.w) / w);
        this.settings.cropY = along(start.cropY, ev.clientY - start.y, box.height, (h - c.h) / h);
        this.placeCropFrame();
      };
      const onEnd = (): void => {
        photo.removeEventListener('pointermove', onMove);
        photo.removeEventListener('pointerup', onEnd);
        photo.removeEventListener('pointercancel', onEnd);
        this.changed();
      };
      photo.addEventListener('pointermove', onMove);
      photo.addEventListener('pointerup', onEnd);
      photo.addEventListener('pointercancel', onEnd);
    });
  }

  /** Ensenya l'original per comparar; en tocar qualsevol ajust, torna als retocs. */
  private setComparing(on: boolean): void {
    this.isComparing = on;
    const btn = this.find('[data-act="compare"]');
    btn.classList.toggle('is-active', on);
    btn.setAttribute('aria-pressed', String(on));
    this.schedule();
  }

  private async save(): Promise<void> {
    if (this.isSaving) return;
    this.isSaving = true;
    await this.options.onSave(
      PhotoLab.hasEdits(this.settings)
        ? { settings: { ...this.settings }, dataUrl: this.lab.render(this.img, this.settings).toDataURL('image/jpeg', JPEG_QUALITY) }
        : null
    );
  }

  private find(selector: string): HTMLElement {
    return this.root.querySelector<HTMLElement>(selector)!;
  }
}
