import type { CircuitId } from '../../types';
import { CIRCUIT_COLORS, CIRCUIT_LABELS, type MapPoi } from './MapData';
import { MAP_COLORS, type PoiFilter } from './MapRenderer';

/** Què es veu al plànol i al minimapa: cada opció de la llegenda s'encén i s'apaga, i la tria es desa. */
export type MapLayerId = 'mission' | 'pending' | 'done' | CircuitId | 'encounters' | 'carrilet' | 'companions' | 'streets' | 'grey';

interface MapLayer {
  id: MapLayerId;
  label: string;
  /** Mostra de la marca, igual que al plànol. */
  swatch: string;
  note?: string;
}

const dot = (color: string, extra = ''): string => `<i style="background:${color}${extra}"></i>`;

const circuit = (id: CircuitId): MapLayer => ({ id, label: CIRCUIT_LABELS[id], swatch: dot(CIRCUIT_COLORS[id]) });

export const MAP_LAYER_GROUPS: readonly { title: string; layers: readonly MapLayer[] }[] = [
  {
    title: 'Llocs',
    layers: [
      { id: 'mission', label: 'Missió en curs', swatch: '<i class="ring"></i>' },
      { id: 'pending', label: 'Llocs pendents', swatch: dot(CIRCUIT_COLORS.nucli_antic) },
      { id: 'done', label: 'Llocs fets', swatch: `<i class="done" style="background:${CIRCUIT_COLORS.nucli_antic}"></i>` },
    ],
  },
  {
    title: 'Circuits',
    layers: [circuit('nucli_antic'), circuit('modernisme_cultura'), circuit('litoral_natura'), circuit('memoria_democratica')],
  },
  {
    title: 'Al carrer',
    layers: [
      { id: 'carrilet', label: 'Parades del Carrilet', note: 'En gris, per activar', swatch: '<i class="sq" style="background:#F59E0B"></i>' },
      { id: 'encounters', label: 'Trobades', swatch: `<i class="enc" style="background:${MAP_COLORS.encounter}">?</i>` },
      { id: 'companions', label: 'Altres fotògrafs', swatch: dot(MAP_COLORS.companion) },
      { id: 'streets', label: 'Noms dels carrers', swatch: '<i class="txt">Aa</i>' },
      { id: 'grey', label: 'Zones sense color', note: 'Falta fotografiar-les', swatch: dot('#57534E') },
    ],
  },
];

const LAYER_IDS: readonly MapLayerId[] = MAP_LAYER_GROUPS.flatMap((g) => g.layers.map((l) => l.id));
const CIRCUITS = Object.keys(CIRCUIT_LABELS) as CircuitId[];

/** Dreceres de dalt: quines marques de lloc deixen. Fotògrafs, noms i color no els toquen. */
const PRESET_MARKS: Record<Exclude<PoiFilter, 'all'>, readonly MapLayerId[]> = {
  mission: ['mission', ...CIRCUITS],
  pending: ['mission', 'pending', ...CIRCUITS],
};
const PRESET_SCOPE: readonly MapLayerId[] = ['mission', 'pending', 'done', ...CIRCUITS, 'encounters', 'carrilet'];

const STORAGE_KEY = 'ffc_mapa_v1';

export class MapLayers {
  private readonly hidden = new Set<MapLayerId>();
  /** Si el quadre d'opcions és obert; `null` si el jugador encara no l'ha obert ni tancat mai. */
  private open: boolean | null = null;

  constructor(private readonly hasMission: () => boolean) {
    try {
      const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') as { hidden?: unknown; open?: unknown } | null;
      if (Array.isArray(raw?.hidden)) LAYER_IDS.filter((id) => (raw.hidden as unknown[]).includes(id)).forEach((id) => this.hidden.add(id));
      if (typeof raw?.open === 'boolean') this.open = raw.open;
    } catch {
      /* dades malmeses o sense LocalStorage: es veu tot */
    }
  }

  isOn(id: MapLayerId): boolean {
    // Amb «Missió» triada i cap missió en curs, el plànol quedaria buit: mentrestant es veu tot.
    return !this.hidden.has(id) || (PRESET_SCOPE.includes(id) && !this.hasMission() && this.matches('mission'));
  }

  toggle(id: MapLayerId): void {
    const hide = this.isOn(id);
    // Es parteix del que es veu, no del que hi ha desat
    const shown = LAYER_IDS.filter((l) => this.isOn(l));
    this.setShown(hide ? shown.filter((l) => l !== id) : [...shown, id]);
  }

  apply(filter: PoiFilter): void {
    if (filter === 'all') this.setShown(LAYER_IDS);
    else this.setShown(LAYER_IDS.filter((id) => (PRESET_SCOPE.includes(id) ? PRESET_MARKS[filter].includes(id) : this.isOn(id))));
  }

  /** Drecera que coincideix amb el que es veu ara, o null si és una tria pròpia. */
  current(): PoiFilter | null {
    if (LAYER_IDS.every((id) => this.isOn(id))) return 'all';
    if (this.matches('mission')) return 'mission';
    return this.matches('pending') ? 'pending' : null;
  }

  isPoiVisible(p: MapPoi, inMission: boolean, photographed: boolean): boolean {
    if (p.kind === 'carrilet') return this.isOn('carrilet');
    if (p.kind === 'encounter') return this.isOn('encounters');
    if (p.kind !== 'location') return true;
    if (inMission && this.isOn('mission')) return true;
    return this.isOn(photographed ? 'done' : 'pending') && (!p.circuit || this.isOn(p.circuit));
  }

  isPanelOpen(byDefault: boolean): boolean {
    return this.open ?? byDefault;
  }

  setPanelOpen(open: boolean): void {
    this.open = open;
    this.save();
  }

  private matches(filter: Exclude<PoiFilter, 'all'>): boolean {
    return PRESET_SCOPE.every((id) => PRESET_MARKS[filter].includes(id) !== this.hidden.has(id));
  }

  private setShown(ids: readonly MapLayerId[]): void {
    this.hidden.clear();
    LAYER_IDS.filter((id) => !ids.includes(id)).forEach((id) => this.hidden.add(id));
    this.save();
  }

  private save(): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ hidden: [...this.hidden], open: this.open }));
    } catch {
      /* sense LocalStorage: la tria només dura la sessió */
    }
  }
}
