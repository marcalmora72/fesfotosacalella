/**
 * Arbres i ocells que surten al visor: llegeix public/data/nature.json (blender/build_nature_catalog.mjs),
 * mou els ocells i diu quines espècies es veuen de debò, sense parets ni altres arbres al davant.
 */
import * as THREE from 'three';
import type { CalellaLoader } from '../CalellaLoader';
import type { CameraSystem } from '../CameraSystem';
import type { TimeOfDay } from '../types';
import { Flock, branchMesh } from './Birds';
import { minSizeOf, type NatureSighting, type SceneryId } from './NatureLogic';
import type { SpeciesId } from './species';

interface NatureFile {
  species: SpeciesId[];
  places: string[];
  names: string[];
  trees: [number, number, number, number, number, number, number, number][];
  perches: [number, number, number][];
  branches: [number, number, number, number, number][];
  paths: [number, number][];
  benches: [number, number][];
}

interface Tree {
  x: number;
  z: number;
  crownBase: number;
  top: number;
  radius: number;
  species: SpeciesId;
  placeId: string | null;
  name?: string;
}

export interface NatureView {
  sightings: NatureSighting[];
  scenery: SceneryId[];
}

const TREE_RANGE_M = 90;
const BIRD_RANGE_M = 160;
const SCENERY_RANGE_M = 35;
/** Raigs per espècie i lectura: prou per comptar una fila d'arbres sense notar-se. */
const MAX_CHECKS_PER_SPECIES = 6;
/** Punts de l'arbre que es miren, de baix (0) a dalt (1). */
const TREE_SPOTS = [0.08, 0.2, 0.32, 0.44, 0.56, 0.68, 0.8, 0.92];
const SCAN_MS = 350;
const NOTICE_GAP_SEC = 40;
const EMPTY: NatureView = { sightings: [], scenery: [] };

export class NatureSystem {
  private trees: Tree[] = [];
  private scenery: { id: SceneryId; x: number; z: number }[] = [];
  private flocks: Flock[] = [];
  private readonly root = new THREE.Group();
  private branches: THREE.Object3D | null = null;
  private last: NatureView = EMPTY;
  private lastAt = -Infinity;
  private prev: { x: number; z: number } | null = null;
  private speedMs = 0;
  private noticeSec = 0;
  /** S'ha espantat un ocell a prop del jugador. */
  onScared: (() => void) | null = null;

  constructor(
    scene: THREE.Scene,
    private readonly loader: CalellaLoader,
    private readonly camera: CameraSystem
  ) {
    this.root.name = 'Calella_Natura';
    scene.add(this.root);
  }

  async load(url = import.meta.env.BASE_URL + 'data/nature.json'): Promise<void> {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`nature.json: ${res.status}`);
    const d = (await res.json()) as NatureFile;
    // El catàleg surt del nivell original: s'hi apliquen el relleu corregit i els arbres trets dels camins
    this.trees = d.trees.filter(([x, z]) => !this.loader.isTreeCleared(x, z)).map(([x, z, crownBase, top, radius, sp, pl, nm]) => {
      const lift = this.loader.reliefShift(x, z);
      return {
        x, z, crownBase: crownBase + lift, top: top + lift, radius, species: d.species[sp], placeId: d.places[pl] || null, name: d.names[nm] || undefined,
      };
    });
    this.scenery = [
      ...d.paths.map(([x, z]) => ({ id: 'cami' as const, x, z })),
      ...d.benches.map(([x, z]) => ({ id: 'banc' as const, x, z })),
    ];
    const above = (lat: number, lon: number, h: number): THREE.Vector3 => {
      const p = this.loader.latLonToGround(lat, lon);
      return new THREE.Vector3(p.x, p.y + h, p.z);
    };
    const at = ([x, y, z]: readonly number[]) => new THREE.Vector3(x, y, z);
    this.flocks = [
      new Flock('gavina', 'les_torretes', 6, [above(41.60783, 2.64181, 17)]),
      new Flock('gavina', 'platja_gran_caseta_barques', 6, [above(41.6129, 2.6635, 14)]),
      new Flock('corb_mari', 'platja_les_roques', 6, d.perches.map(at)),
      new Flock('mallerenga', 'parc_dalmau', 14, d.branches.map(at)),
    ];
    for (const f of this.flocks) this.root.add(f.group);
    this.branches = branchMesh(d.branches);
    this.root.add(this.branches);
  }

  update(dt: number, player: THREE.Vector3, crouched: boolean, time: TimeOfDay, gullsOn: boolean, paused: boolean): void {
    if (this.flocks.length === 0 || paused || dt <= 0) return;
    const moved = this.prev ? Math.hypot(player.x - this.prev.x, player.z - this.prev.z) / dt : 0;
    this.prev = { x: player.x, z: player.z };
    // Un salt de lloc (Carrilet, viatge ràpid) no és córrer
    if (moved < 40) this.speedMs += (moved - this.speedMs) * Math.min(1, dt * 6);
    this.noticeSec -= dt;
    let scared = false;
    const p = { x: player.x, z: player.z, speedMs: this.speedMs, crouched };
    for (const f of this.flocks) scared = f.update(dt, p, time, f.species !== 'gavina' || gullsOn) || scared;
    if (this.branches) this.branches.visible = this.flocks.some((f) => f.species === 'mallerenga' && f.group.visible);
    if (scared && this.noticeSec <= 0) {
      this.noticeSec = NOTICE_GAP_SEC;
      this.onScared?.();
    }
  }

  /** Què surt ara al visor. `fresh` ho torna a mirar encara que la lectura sigui recent. */
  scan(fresh = false): NatureView {
    const now = performance.now();
    if (!fresh && now - this.lastAt < SCAN_MS) return this.last;
    this.lastAt = now;
    this.last = this.camera.isViewfinderActive() ? this.look() : EMPTY;
    return this.last;
  }

  /** Distància a l'ocell que hi ha al centre del visor, perquè l'autofocus l'agafi encara que sigui prim. */
  focusDistance(): number | null {
    let best: number | null = null;
    for (const b of this.flocks.flatMap((f) => f.getViews())) {
      const p = this.camera.projectToFrame(b.position);
      if (!p || Math.hypot(p.x, p.y) > Math.max(0.12, p.sizeOf(b.sizeM) * 0.8)) continue;
      if (p.distanceM < BIRD_RANGE_M && (best === null || p.distanceM < best)) best = p.distanceM;
    }
    return best;
  }

  private look(): NatureView {
    const eye = this.camera.getEyePosition();
    const found = new Map<string, NatureSighting>();
    const add = (s: Omit<NatureSighting, 'count'>): void => {
      const key = `${s.species}/${s.placeId}`;
      const old = found.get(key);
      const count = (old?.count ?? 0) + 1;
      // Mana el més gran; a igualtat de mida, el més centrat
      const better = !old || s.size - Math.hypot(s.x, s.y) * 0.3 > old.size - Math.hypot(old.x, old.y) * 0.3;
      found.set(key, better ? { ...s, count } : { ...old, count });
    };
    const r3 = (v: number) => Number(v.toFixed(3));

    for (const b of this.flocks.flatMap((f) => f.getViews())) {
      const p = this.camera.projectToFrame(b.position);
      if (!p || p.distanceM > BIRD_RANGE_M || Math.abs(p.x) > 1 || Math.abs(p.y) > 1) continue;
      const size = p.sizeOf(b.sizeM);
      if (size < minSizeOf(b.species) || !this.camera.isPointVisible(b.position, 0.8)) continue;
      add({ species: b.species, placeId: b.placeId, size: r3(size), x: r3(p.x), y: r3(p.y) });
    }

    const near = this.trees
      .map((t) => ({ t, d: Math.hypot(t.x - eye.x, t.z - eye.z) }))
      .filter(({ d }) => d < TREE_RANGE_M && d > 0.5)
      .sort((a, b) => a.d - b.d);
    const checks = new Map<SpeciesId, number>();
    for (const { t } of near) {
      const n = checks.get(t.species) ?? 0;
      if (n >= MAX_CHECKS_PER_SPECIES) continue;
      const ground = this.loader.getGroundHeight(t.x, t.z);
      // El tros de l'arbre més ben enquadrat: de prop pot ser només un tros de tronc o de capçada
      const spots = TREE_SPOTS.map((k) => new THREE.Vector3(t.x, ground + (t.top - ground) * k, t.z))
        .flatMap((v) => {
          const p = this.camera.projectToFrame(v);
          return p && Math.abs(p.x) <= 1 && Math.abs(p.y) <= 1 ? [{ v, p }] : [];
        })
        .sort((a, b) => Math.hypot(a.p.x, a.p.y) - Math.hypot(b.p.x, b.p.y));
      if (spots.length === 0) continue;
      const { v, p } = spots[0];
      const size = p.sizeOf(t.top - ground);
      if (size < minSizeOf(t.species)) continue;
      checks.set(t.species, n + 1);
      if (!this.camera.isPointVisible(v, t.radius + 1)) continue;
      add({ species: t.species, placeId: t.placeId, ...(t.name ? { name: t.name } : {}), size: r3(size), x: r3(p.x), y: r3(p.y) });
    }
    return { sightings: [...found.values()], scenery: this.lookAround(eye) };
  }

  private lookAround(eye: THREE.Vector3): SceneryId[] {
    const seen = new Set<SceneryId>();
    let checks = 0;
    for (const s of this.scenery) {
      if (seen.has(s.id) || checks >= 6 || Math.hypot(s.x - eye.x, s.z - eye.z) > SCENERY_RANGE_M) continue;
      const v = new THREE.Vector3(s.x, this.loader.getGroundHeight(s.x, s.z) + 0.25, s.z);
      const p = this.camera.projectToFrame(v);
      if (!p || Math.abs(p.x) > 0.95 || Math.abs(p.y) > 0.95) continue;
      checks++;
      if (this.camera.isPointVisible(v, 1.5)) seen.add(s.id);
    }
    return [...seen];
  }
}
