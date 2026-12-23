import type { CameraTierId, PlayerProfile } from '../types';
import { VEHICLE_MODELS, VEHICLE_WHEELS, ownsVehiclePart, vehicleArt, vehicleColorHex, vehicleModelLabel, wheelArt } from '../mobility/VehicleCatalog';
import { getAutoEquip, setAutoEquip } from '../rewards/AutoEquip';
import { complementArt, lensArt } from './ItemArt';
import {
  COMPLEMENT_GROUPS,
  EQUIPMENT_SHEETS,
  complementStatus,
  courseSummary,
  equipmentStatus,
  isComplementEquipped,
  priceStatus,
  statusLabel,
  type ComplementGroup,
  type ShopItemStatus,
} from './ShopData';
import { illustrationSvg } from './ShopIllustrations';

export interface ShopActionResult {
  ok: boolean;
  message: string;
}

export interface ShopCatalogDeps {
  getProfile: () => PlayerProfile;
  buyEquipment: (itemId: string) => ShopActionResult;
  /** Equipa una càmera o un objectiu que ja és teu. */
  equipEquipment: (itemId: string) => ShopActionResult;
  /** Compra (si cal) i equipa un complement (filtre o accessori). */
  buyOrEquipComplement: (group: ComplementGroup, optionId: string) => ShopActionResult;
  /** Compra (si cal) i posa un model de vehicle o unes rodes. */
  buyOrEquipVehiclePart: (id: string) => ShopActionResult;
  isEquipmentActive: (itemId: string) => boolean;
  /** Càmera muntada ara mateix: els objectius intercanviables només funcionen amb una rèflex. */
  getActiveCamera: () => CameraTierId;
  onClose: () => void;
}

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

type Section = 'cameres' | 'objectius' | 'filtres' | 'accessoris' | 'vehicles';

const SECTIONS: { id: Section; label: string }[] = [
  { id: 'cameres', label: 'Càmeres' },
  { id: 'objectius', label: 'Objectius' },
  { id: 'filtres', label: 'Filtres' },
  { id: 'accessoris', label: 'Accessoris' },
  { id: 'vehicles', label: 'Vehicles' },
];
const GROUP_SECTION: Record<ComplementGroup, Section> = { opticalFilter: 'filtres', accessory: 'accessoris' };

/** Un article del catàleg, sigui equip (càmera o objectiu) o complement. */
interface Entry {
  key: string;
  section: Section;
  name: string;
  kicker: string;
  price: number;
  tagline: string;
  description: string;
  points: string[];
  comparison: string;
  art: string;
  status: (p: PlayerProfile) => ShopItemStatus;
  isActive: (p: PlayerProfile) => boolean;
  buy: () => ShopActionResult;
  equip: () => ShopActionResult;
}

/**
 * Catàleg d'articles de Foto-Film Calella: seccions a l'esquerra, articles al mig i la fitxa de
 * l'article triat a la dreta, amb un sol botó per comprar o equipar. El saldo és a la barra comuna.
 */
export class ShopCatalogView {
  private readonly root: HTMLDivElement;
  private readonly entries: Entry[];
  private section: Section = 'cameres';
  private selected: string;
  private notice: { text: string; ok: boolean } | null = null;
  private open = false;

  constructor(private readonly deps: ShopCatalogDeps) {
    this.entries = this.buildEntries();
    this.selected = this.entries[0].key;
    this.root = document.createElement('div');
    this.root.id = 'ffc-catalog';
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-label', "Catàleg d'articles de Foto-Film Calella");
    this.root.innerHTML = `
      <div class="cat-window">
        <aside class="cat-side"></aside>
        <div class="cat-grid" role="listbox" aria-label="Articles"></div>
        <article class="cat-detail" aria-live="polite"></article>
      </div>`;
    document.body.appendChild(this.root);
    this.root.addEventListener('click', (e) => this.onClick(e));
    this.root.addEventListener('change', (e) => {
      const box = e.target as HTMLInputElement;
      if (box.matches('[data-auto]')) setAutoEquip(box.checked);
    });
    // Captura: el catàleg té prioritat sobre les tecles del joc mentre és obert.
    window.addEventListener('keydown', (e) => this.onKey(e), true);
  }

  isOpen(): boolean {
    return this.open;
  }

  /** Obre el catàleg on era, a la fitxa d'un article o a una secció de complements. */
  openAt(target?: { itemId?: string; complementGroup?: ComplementGroup; optionId?: string }): void {
    const wanted = target?.itemId ?? target?.optionId;
    const entry = wanted ? this.entries.find((e) => e.key === wanted) : undefined;
    if (entry) this.select(entry.key);
    else if (target?.complementGroup) this.goToSection(GROUP_SECTION[target.complementGroup]);
    this.notice = null;
    this.open = true;
    document.exitPointerLock?.();
    this.root.classList.add('is-open');
    this.render();
  }

  close(): void {
    if (!this.open) return;
    this.open = false;
    this.root.classList.remove('is-open');
    this.deps.onClose();
  }

  /** Torna a pintar (p. ex. si el saldo canvia des d'un altre lloc). */
  refresh(): void {
    if (this.open) this.render();
  }

  // ------------------------------------------------------------------ Articles

  private buildEntries(): Entry[] {
    const equipment = EQUIPMENT_SHEETS.map(
      (s): Entry => ({
        key: s.item.id,
        section: s.item.kind === 'camera' ? 'cameres' : 'objectius',
        name: s.item.name,
        kicker: s.typeLabel,
        price: s.item.costTickets,
        tagline: s.tagline,
        description: s.item.description,
        points: s.unlocks,
        comparison: s.comparison,
        art: s.item.kind === 'camera' ? illustrationSvg(s.illustration) : lensArt(parseInt(s.item.targetId, 10)),
        status: (p) => equipmentStatus(s.item, p),
        isActive: () => this.deps.isEquipmentActive(s.item.id),
        buy: () => this.deps.buyEquipment(s.item.id),
        equip: () => this.deps.equipEquipment(s.item.id),
      })
    );
    const complements = COMPLEMENT_GROUPS.flatMap((g) =>
      g.options.map(
        (o): Entry => ({
          key: o.id,
          section: GROUP_SECTION[g.group],
          name: o.label,
          kicker: g.group === 'opticalFilter' ? 'Filtre òptic' : 'Accessori',
          price: o.costTickets,
          tagline: '',
          description: o.description ?? '',
          points: [
            g.group === 'opticalFilter'
              ? 'Es munta davant de l’objectiu. Alguns filtres també es guanyen amb el curs.'
              : 'S’acobla a la càmera i es veu al teu avatar.',
          ],
          comparison: '',
          art: complementArt(g.group, o.id),
          status: (p) => complementStatus(o, p),
          isActive: (p) => isComplementEquipped(g.group, o.id, p),
          buy: () => this.deps.buyOrEquipComplement(g.group, o.id),
          equip: () => this.deps.buyOrEquipComplement(g.group, o.id),
        })
      )
    );
    const buyPart = (id: string) => () => this.deps.buyOrEquipVehiclePart(id);
    const models = VEHICLE_MODELS.filter((m) => m.cost > 0).map(
      (m): Entry => ({
        key: m.id,
        section: 'vehicles',
        name: vehicleModelLabel(m.id),
        kicker: 'Vehicle',
        price: m.cost,
        tagline: '',
        description: `${m.tagline}.`,
        points: [...m.points, 'El color i les rodes es trien a Mobilitat (B).'],
        comparison: '',
        art: vehicleArt(m.id, vehicleColorHex('taronja')),
        status: (p) => priceStatus(ownsVehiclePart(p, m), m.cost, p.tickets),
        isActive: (p) => p.vehicles[m.family].model === m.id,
        buy: buyPart(m.id),
        equip: buyPart(m.id),
      })
    );
    const wheels = VEHICLE_WHEELS.filter((w) => w.cost > 0).map(
      (w): Entry => ({
        key: w.id,
        section: 'vehicles',
        name: `Rodes ${w.label.toLowerCase()}`,
        kicker: 'Rodes',
        price: w.cost,
        tagline: '',
        description: `${w.tagline}.`,
        points: ['Serveixen per a tots els teus vehicles.', 'A Mobilitat (B) pots posar-ne unes de diferents a cadascun.'],
        comparison: '',
        art: wheelArt(w.id),
        status: (p) => priceStatus(ownsVehiclePart(p, w), w.cost, p.tickets),
        isActive: (p) => p.vehicles.patinet.wheels === w.id && p.vehicles.bici.wheels === w.id,
        buy: buyPart(w.id),
        equip: buyPart(w.id),
      })
    );
    return [...equipment, ...complements, ...models, ...wheels];
  }

  private visible(): Entry[] {
    return this.entries.filter((e) => e.section === this.section);
  }

  private current(): Entry {
    return this.entries.find((e) => e.key === this.selected) ?? this.entries[0];
  }

  private select(key: string): void {
    const entry = this.entries.find((e) => e.key === key);
    if (!entry) return;
    this.selected = entry.key;
    this.section = entry.section;
    this.notice = null;
  }

  private goToSection(section: Section): void {
    if (this.section === section && this.current().section === section) return;
    this.section = section;
    this.select(this.visible()[0].key);
  }

  // ------------------------------------------------------------------ Entrada

  private onKey(e: KeyboardEvent): void {
    if (!this.open) return;
    // Cap tecla arriba al joc (moviment) mentre el catàleg és obert
    e.stopPropagation();
    if (/^Arrow/.test(e.code)) {
      e.preventDefault();
      const list = this.visible();
      const cols = getComputedStyle(this.root.querySelector('.cat-grid') as HTMLElement).gridTemplateColumns.split(' ').length;
      const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -cols, ArrowDown: cols }[e.code] ?? 0;
      const next = list[list.findIndex((x) => x.key === this.selected) + step];
      if (next) {
        this.select(next.key);
        this.render();
      }
      return;
    }
    if (e.repeat) return;
    if (e.code === 'Tab') {
      e.preventDefault();
      const i = SECTIONS.findIndex((s) => s.id === this.section) + (e.shiftKey ? -1 : 1);
      this.goToSection(SECTIONS[(i + SECTIONS.length) % SECTIONS.length].id);
      this.render();
    } else if (e.code === 'Enter' || e.code === 'NumpadEnter') {
      e.preventDefault();
      this.act();
    }
  }

  private onClick(e: Event): void {
    const t = (e.target as HTMLElement).closest<HTMLElement>('[data-section],[data-entry],[data-act]');
    if (!t) return;
    if (t.dataset.act) return this.act();
    if (t.dataset.section) this.goToSection(t.dataset.section as Section);
    else if (t.dataset.entry) this.select(t.dataset.entry);
    this.render();
  }

  /** Botó de la fitxa i Enter: compra l'article o, si ja és teu, l'equipa. */
  private act(): void {
    const entry = this.current();
    const { enabled, owned } = this.actionFor(entry);
    if (!enabled) return;
    const res = owned ? entry.equip() : entry.buy();
    this.notice = { text: res.message, ok: res.ok };
    this.render();
  }

  private actionFor(entry: Entry): { label: string; enabled: boolean; owned: boolean } {
    const profile = this.deps.getProfile();
    const status = entry.status(profile);
    if (status.kind === 'locked') return { label: `Cal el rang ${status.rankName}`, enabled: false, owned: false };
    if (status.kind === 'missing') return { label: `Et falten ${status.missingTickets} punts`, enabled: false, owned: false };
    if (status.kind === 'available') return { label: `Comprar per ${entry.price} punts`, enabled: true, owned: false };
    if (entry.isActive(profile)) return { label: 'Equipat', enabled: false, owned: true };
    if (this.needsReflex(entry)) return { label: 'Primer equipa una rèflex', enabled: false, owned: true };
    return { label: 'Equipar', enabled: true, owned: true };
  }

  private needsReflex(entry: Entry): boolean {
    return entry.section === 'objectius' && !this.deps.getActiveCamera().startsWith('reflex');
  }

  // ------------------------------------------------------------------ Pintat

  private render(): void {
    const profile = this.deps.getProfile();
    const q = (sel: string) => this.root.querySelector(sel) as HTMLElement;

    const course = courseSummary(profile);
    q('.cat-side').innerHTML = `
      <header><small>Foto-Film Calella</small><h1>Catàleg</h1></header>
      <nav aria-label="Seccions del catàleg">${SECTIONS.map((s) => {
        const items = this.entries.filter((e) => e.section === s.id);
        const owned = items.filter((e) => e.status(profile).kind === 'owned').length;
        return `<button type="button" data-section="${s.id}" class="${s.id === this.section ? 'is-on' : ''}"${s.id === this.section ? ' aria-current="true"' : ''}>${s.label}<span>${owned}/${items.length}</span></button>`;
      }).join('')}</nav>
      ${
        course.pendingTickets > 0
          ? `<p class="cat-course"><b>Et falten punts?</b> El curs d’enquadrament és gratuït i encara en pots guanyar ${course.pendingTickets}.</p>`
          : ''
      }
      <p class="cat-keys"><span class="hud-key">←</span><span class="hud-key">→</span> Article <span class="hud-key">Tab</span> Secció</p>`;

    const grid = q('.cat-grid');
    grid.innerHTML = this.visible()
      .map((e) => {
        const status = e.status(profile);
        const active = e.isActive(profile);
        const on = e.key === this.selected;
        return `<button type="button" role="option" aria-selected="${on}" class="cat-card is-${status.kind}${on ? ' is-on' : ''}" data-entry="${e.key}">
          <span class="cat-art">${e.art}</span>
          <strong>${esc(e.name)}</strong>
          <span class="cat-card-foot"><b>${e.price} punts</b>${status.kind === 'owned' ? `<i>${active ? 'Equipat' : 'El tens'}</i>` : ''}</span>
        </button>`;
      })
      .join('');
    grid.querySelector('.is-on')?.scrollIntoView({ block: 'nearest' });

    const entry = this.current();
    const status = entry.status(profile);
    const action = this.actionFor(entry);
    q('.cat-detail').innerHTML = `
      <div class="cat-detail-body">
        <div class="cat-art">${entry.art}</div>
        <small class="cat-kicker">${esc(entry.kicker)}</small>
        <h2>${esc(entry.name)}</h2>
        <p class="cat-price"><b>${entry.price} punts</b><span class="is-${status.kind}">${esc(statusLabel(status))}</span></p>
        <p>${esc(entry.description)}</p>
        <ul>${entry.points.map((u) => `<li>${esc(u)}</li>`).join('')}</ul>
        ${entry.comparison ? `<p class="cat-compare">${esc(entry.comparison)}</p>` : ''}
        ${this.needsReflex(entry) ? '<p class="cat-warn">Per muntar-lo et cal una càmera rèflex equipada.</p>' : ''}
      </div>
      <footer>
        ${this.notice ? `<p class="cat-notice ${this.notice.ok ? 'is-ok' : 'is-ko'}">${esc(this.notice.text)}</p>` : ''}
        ${status.kind === 'available' ? `<label class="cat-auto"><input type="checkbox" data-auto ${getAutoEquip() ? 'checked' : ''}/>Posar-m’ho en comprar-ho</label>` : ''}
        <button type="button" class="cat-buy" data-act="1" ${action.enabled ? '' : 'disabled'}>${esc(action.label)}${action.enabled ? '<span class="hud-key">Enter</span>' : ''}</button>
      </footer>`;
  }
}
