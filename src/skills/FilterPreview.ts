/** Mostra el filtre triat al visor, abans de disparar, amb la mateixa matriu que després es revela a la foto. */
import { filterMatrix } from '../PhotoLabSettings';
import type { GoldenSetting } from './GoldenHour';

const SVG_NS = 'http://www.w3.org/2000/svg';
const FILTER_ID = 'ffc-photo-filter';

export class FilterPreview {
  private readonly matrix = document.createElementNS(SVG_NS, 'feColorMatrix');
  private shown = '';

  constructor(private readonly canvas: HTMLCanvasElement) {
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('aria-hidden', 'true');
    svg.style.cssText = 'position:absolute;width:0;height:0';
    const filter = document.createElementNS(SVG_NS, 'filter');
    filter.id = FILTER_ID;
    // Sense això, el navegador faria els càlculs en llum lineal i no sortiria com la foto
    filter.setAttribute('color-interpolation-filters', 'sRGB');
    filter.append(this.matrix);
    svg.append(filter);
    document.body.append(svg);
  }

  /** `setting` nul: visor tancat, sense filtre. */
  update(setting: GoldenSetting | null): void {
    const m = setting && setting.filter !== 'none' ? filterMatrix(setting.filter, setting.intensity) : null;
    const values = m ? [...m.map(([r, g, b, add]) => `${r} ${g} ${b} 0 ${add / 255}`), '0 0 0 1 0'].join(' ') : '';
    if (values === this.shown) return;
    this.shown = values;
    if (values) this.matrix.setAttribute('values', values);
    this.canvas.style.filter = values ? `url(#${FILTER_ID})` : '';
  }
}
