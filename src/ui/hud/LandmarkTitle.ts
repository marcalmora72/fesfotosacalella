/**
 * Nom sobreimprès (3 s) quan el jugador s'acosta a un arbre singular del Catàleg AIL, a un
 * edifici singular (hero asset), a un aparcament, a una instal·lació esportiva, a l'estació,
 * a un pas soterrat o a una parada del Carrilet (dades: blender/build_landmarks.py). Un sol rètol alhora; cada lloc torna a sortir només després
 * d'haver-se'n allunyat i d'un temps d'espera, perquè passejar pel voltant no l'encadeni.
 */
import landmarks from '../../data/landmarks.json';
import { CARRILET_KERB_PLACEMENTS } from '../../data/carriletStops.generated';

export interface LandmarkTitleDeps {
  latLonToLocal(lat: number, lon: number): { x: number; z: number };
  heroFootprints(): readonly { name: string; polygon: [number, number][] }[];
  /** Línia de visió en planta des del jugador fins al punt (x, z). */
  canSee(x: number, z: number): boolean;
}

interface Landmark {
  key: string;
  name: string;
  kind: LandmarkKind;
  x: number;
  z: number;
  /** Distància (m) des del centre per mostrar el nom. */
  radius: number;
}

type LandmarkKind = 'arbre' | 'edifici' | 'aparcament' | 'esport' | 'estacio' | 'soterrat' | 'carrilet' | 'monument';

const TAGS: Record<LandmarkKind, string> = {
  arbre: 'Arbre d’interès local',
  edifici: 'Edifici singular',
  aparcament: 'Aparcament',
  esport: 'Instal·lació esportiva',
  estacio: 'Estació de tren',
  soterrat: 'Pas sota la via',
  carrilet: 'Parada del Carrilet',
  monument: 'Monument',
};

const SHOW_MS = 3000;
const STOP_RADIUS_M = 10;
const TREE_RADIUS_M = 14;
const HERO_MARGIN_M = 16;
const LEAVE_FACTOR = 1.6;
const COOLDOWN_MS = 90_000;

export class LandmarkTitle {
  private readonly el: HTMLDivElement;
  private items: Landmark[] | null = null;
  private heroCount = -1;
  /** Llocs dins el radi ara mateix (no es tornen a anunciar fins que en sortim). */
  private readonly inside = new Set<string>();
  private readonly lastShown = new Map<string, number>();
  private hideTimer = 0;

  constructor(
    parent: HTMLElement,
    private readonly deps: LandmarkTitleDeps
  ) {
    this.el = document.createElement('div');
    this.el.className = 'hud-landmark';
    this.el.setAttribute('aria-live', 'polite');
    parent.appendChild(this.el);
  }

  private build(): Landmark[] {
    const out: Landmark[] = [];
    for (const t of landmarks.trees) {
      const p = this.deps.latLonToLocal(t.lat, t.lon);
      out.push({ key: t.id, name: t.name, kind: 'arbre', x: p.x, z: p.z, radius: TREE_RADIUS_M });
    }
    for (const p of landmarks.places) {
      const q = this.deps.latLonToLocal(p.lat, p.lon);
      out.push({ key: p.id, name: p.name, kind: p.kind as LandmarkKind, x: q.x, z: q.z, radius: p.radius });
    }
    for (const s of CARRILET_KERB_PLACEMENTS) {
      const q = this.deps.latLonToLocal(s.kerbLat, s.kerbLon);
      out.push({ key: `carrilet:${s.id}`, name: s.name, kind: 'carrilet', x: q.x, z: q.z, radius: STOP_RADIUS_M });
    }
    // Les dues Torretes comparteixen nom: s'agrupen en un sol rètol
    const groups = new Map<string, { pts: [number, number][] }>();
    for (const f of this.deps.heroFootprints()) {
      const name = (landmarks.heroes as Record<string, string>)[f.name];
      if (!name || f.polygon.length < 3) continue;
      const g = groups.get(name) ?? { pts: [] };
      g.pts.push(...f.polygon);
      groups.set(name, g);
    }
    for (const [name, g] of groups) {
      const x = g.pts.reduce((a, p) => a + p[0], 0) / g.pts.length;
      const z = g.pts.reduce((a, p) => a + p[1], 0) / g.pts.length;
      const half = Math.max(...g.pts.map((p) => Math.hypot(p[0] - x, p[1] - z)));
      out.push({ key: `hero:${name}`, name, kind: 'edifici', x, z, radius: half + HERO_MARGIN_M });
    }
    return out;
  }

  /** Crida-ho uns quants cops per segon. `suppressed`: visor, botiga, tutorial… */
  update(px: number, pz: number, suppressed: boolean): void {
    const heroes = this.deps.heroFootprints().length;
    if (!this.items || heroes !== this.heroCount) {
      this.heroCount = heroes;
      this.items = this.build();
    }
    const now = performance.now();
    let best: Landmark | null = null;
    let bestD = Infinity;
    for (const l of this.items) {
      const d = Math.hypot(l.x - px, l.z - pz);
      if (d > l.radius * LEAVE_FACTOR) {
        this.inside.delete(l.key);
        continue;
      }
      if (d > l.radius || this.inside.has(l.key)) continue;
      if (!this.deps.canSee(l.x, l.z)) continue;
      // Hi som: encara que estigui suprimit, no l'anunciarem en sortir del visor
      this.inside.add(l.key);
      if (suppressed || now - (this.lastShown.get(l.key) ?? -Infinity) < COOLDOWN_MS) continue;
      if (d < bestD) {
        bestD = d;
        best = l;
      }
    }
    if (best) this.show(best, now);
  }

  private show(l: Landmark, now: number): void {
    this.lastShown.set(l.key, now);
    this.el.innerHTML = '';
    const tag = document.createElement('span');
    tag.className = 'hud-landmark-tag';
    tag.textContent = TAGS[l.kind];
    this.el.dataset.kind = l.kind;
    const name = document.createElement('span');
    name.className = 'hud-landmark-name';
    name.textContent = l.name;
    this.el.append(tag, name);
    this.el.classList.remove('is-on');
    void this.el.offsetWidth; // reinicia l'animació si ja n'hi havia un
    this.el.classList.add('is-on');
    window.clearTimeout(this.hideTimer);
    this.hideTimer = window.setTimeout(() => this.el.classList.remove('is-on'), SHOW_MS);
  }

  hide(): void {
    window.clearTimeout(this.hideTimer);
    this.el.classList.remove('is-on');
  }
}
