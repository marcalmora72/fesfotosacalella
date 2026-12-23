/**
 * ProfileStore — Desat i càrrega automàtica del perfil del jugador.
 *
 * El perfil (tiquets, equipament desbloquejat, medalles, curs, carnet de soci,
 * personalització) es desa a localStorage amb un format versionat i tolerant a dades
 * antigues o malmeses: qualsevol camp que falti o no sigui vàlid es completa amb el
 * valor per defecte, i el que ja ve desbloquejat d'inici no es perd mai.
 *
 * Molts mòduls antics muten `profile` directament (PhotoEvaluator, FotofilmHQ,
 * CustomizationManager, CommunityGallery). Per no haver de tocar-los tots, el magatzem:
 *   1. exposa `commit()` per desar i avisar a l'instant després d'una acció, i
 *   2. vigila el perfil periòdicament i en tancar/amagar la pestanya, de manera que cap
 *      canvi es perd encara que algú s'oblidi de cridar `commit()`.
 *
 * API per a la resta del joc (p. ex. la botiga de la Llobet-Guri):
 *   - `profile`                 → objecte viu (sempre el mateix, es pot passar als mòduls)
 *   - `getTickets()` / `canAfford(n)`
 *   - `addTickets(n)` / `spendTickets(n)`  → desen i avisen
 *   - `commit()`                → desa i avisa si hi ha hagut canvis
 *   - `onChange(cb)` / `onTicketsChange(cb)` → retornen una funció per donar-se de baixa
 */
import { SKILL_MAX_LEVEL } from './skills/SkillLogic';
import type {
  BadgeId,
  CameraTierId,
  CompositionGuide,
  GearCustomization,
  LensId,
  PlayerProfile,
  SkillId,
} from './types';
import { readCharacter } from './CustomizationManager';
import { readVehicles } from './mobility/VehicleCatalog';

/** Versió actual del format desat. Si canvia l'estructura, puja-la i afegeix una migració a `migrate()`. */
export const PROFILE_SAVE_VERSION = 1;
const STORAGE_KEY = 'ffc_perfil_jugador';
const WATCH_INTERVAL_MS = 1500;

const KNOWN_CAMERAS: readonly CameraTierId[] = ['mobil_basic', 'compacta_bridge', 'reflex_mirrorless', 'reflex_4_3', 'reflex_medium_format'];
const KNOWN_LENSES: readonly LensId[] = ['12mm', '18mm', '22mm', '24mm', '45mm', '50mm', '55mm', '85mm', '200mm'];
const KNOWN_GUIDES: readonly CompositionGuide[] = ['none', 'thirds', 'golden', 'dynamic_symmetry', 'horizon'];

/** Equip que el jugador portava muntat en desar (càmera i objectiu actius). */
export interface EquippedGear {
  camera: CameraTierId;
  lens: LensId;
}

/** Estat del tutorial per capítols. Si no n'hi ha, el tutorial no s'ha començat mai. */
export interface TutorialProgress {
  status: 'active' | 'done' | 'skipped';
  /** Pas del tutorial antic, d'un sol capítol. Es conserva perquè els desats vells es puguin llegir. */
  step: number;
  /** Capítol i pas on s'ha quedat, per continuar-hi. `stepId` buit = presentació del capítol. */
  chapter?: string;
  stepId?: string;
  /** Capítols ja fets o saltats. */
  chapters?: Record<string, 'done' | 'skipped'>;
}

interface SaveFileV1 {
  version: 1;
  savedAt: number;
  profile: PlayerProfile;
  equipped?: EquippedGear;
  /** Camp opcional afegit sense pujar de versió: els desats antics simplement no el tenen. */
  tutorial?: TutorialProgress;
}

export interface ProfileChangeEvent {
  profile: PlayerProfile;
  tickets: number;
  /** Diferència de tiquets respecte de l'últim desat (0 si només han canviat altres camps). */
  ticketsDelta: number;
}

type ChangeListener = (e: ProfileChangeEvent) => void;
type TicketsListener = (balance: number, delta: number) => void;

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function pickList<T extends string>(raw: unknown, allowed: readonly T[] | null, base: readonly T[]): T[] {
  const out = new Set<T>(base);
  if (Array.isArray(raw)) {
    for (const v of raw) {
      if (typeof v !== 'string') continue;
      if (allowed && !allowed.includes(v as T)) continue;
      out.add(v as T);
    }
  }
  return [...out];
}

function pickNonNegativeInt(raw: unknown, fallback: number): number {
  return typeof raw === 'number' && Number.isFinite(raw) && raw >= 0 ? Math.floor(raw) : fallback;
}

/** Fusiona camps de text desats sobre els valors per defecte (ignora tipus incorrectes). */
function mergeStrings<T extends object>(defaults: T, raw: unknown): T {
  const out = { ...defaults } as Record<string, unknown>;
  if (isRecord(raw)) {
    for (const [k, v] of Object.entries(raw)) {
      if (!(k in out)) continue;
      if (typeof v === typeof out[k]) out[k] = v;
    }
  }
  return out as T;
}

/** Els desats d'abans de les habilitats no en tenen: comencen al nivell 0. */
function readSkills(raw: unknown, defaults: PlayerProfile['skills']): PlayerProfile['skills'] {
  const r = isRecord(raw) ? raw : {};
  const level = (id: SkillId) => Math.min(SKILL_MAX_LEVEL, pickNonNegativeInt(r[id], defaults[id]));
  return { ull_fotograf: level('ull_fotograf'), arxiver: level('arxiver'), ciclista: level('ciclista') };
}

/** Construeix un perfil vàlid a partir de dades desconegudes, partint dels valors per defecte. */
function sanitizeProfile(raw: unknown, defaults: PlayerProfile): PlayerProfile {
  const r = isRecord(raw) ? raw : {};
  return {
    isMember: typeof r.isMember === 'boolean' ? r.isMember : defaults.isMember,
    tickets: pickNonNegativeInt(r.tickets, defaults.tickets),
    deliveredPhotosCount: pickNonNegativeInt(r.deliveredPhotosCount, defaults.deliveredPhotosCount),
    unlockedCameras: pickList(r.unlockedCameras, KNOWN_CAMERAS, defaults.unlockedCameras),
    unlockedLenses: pickList(r.unlockedLenses, KNOWN_LENSES, defaults.unlockedLenses),
    unlockedGuides: pickList(r.unlockedGuides, KNOWN_GUIDES, defaults.unlockedGuides),
    unlockedCosmetics: pickList(r.unlockedCosmetics, null, defaults.unlockedCosmetics),
    badges: pickList<BadgeId>(r.badges, null, defaults.badges),
    completedCourseExercises: Array.isArray(r.completedCourseExercises)
      ? [
          ...new Set(
            r.completedCourseExercises.filter(
              (n): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= 16
            )
          ),
        ]
      : [...defaults.completedCourseExercises],
    skills: readSkills(r.skills, defaults.skills),
    godModeUnlocked: typeof r.godModeUnlocked === 'boolean' ? r.godModeUnlocked : defaults.godModeUnlocked,
    character: readCharacter(r.character, defaults.character),
    gear: mergeStrings<GearCustomization>(defaults.gear, r.gear),
    vehicles: readVehicles(r.vehicles, pickList(r.unlockedCosmetics, null, defaults.unlockedCosmetics)),
  };
}

/** Converteix qualsevol versió antiga del fitxer desat al format actual (o null si no és llegible). */
function migrate(raw: unknown): { profile: unknown; equipped?: unknown; tutorial?: unknown } | null {
  if (!isRecord(raw)) return null;
  const version = typeof raw.version === 'number' ? raw.version : 0;
  if (version > PROFILE_SAVE_VERSION) {
    // Desat per una versió més nova del joc: llegim el que entenem sense esborrar res.
    return { profile: raw.profile, equipped: raw.equipped, tutorial: raw.tutorial };
  }
  switch (version) {
    case 1:
      return { profile: raw.profile, equipped: raw.equipped, tutorial: raw.tutorial };
    default:
      // Versió 0 (hipotètica): el perfil sense embolcall.
      return { profile: raw };
  }
}

function sanitizeEquipped(raw: unknown, profile: PlayerProfile): EquippedGear | null {
  if (!isRecord(raw)) return null;
  const camera = raw.camera as CameraTierId;
  const lens = raw.lens as LensId;
  if (!profile.unlockedCameras.includes(camera) || !profile.unlockedLenses.includes(lens)) return null;
  return { camera, lens };
}

function sanitizeTutorial(raw: unknown): TutorialProgress | null {
  if (!isRecord(raw)) return null;
  const status = raw.status;
  if (status !== 'active' && status !== 'done' && status !== 'skipped') return null;
  const chapters: Record<string, 'done' | 'skipped'> = {};
  if (isRecord(raw.chapters)) {
    for (const [id, st] of Object.entries(raw.chapters)) if (st === 'done' || st === 'skipped') chapters[id] = st;
  }
  return {
    status,
    step: pickNonNegativeInt(raw.step, 0),
    ...(typeof raw.chapter === 'string' ? { chapter: raw.chapter } : {}),
    ...(typeof raw.stepId === 'string' ? { stepId: raw.stepId } : {}),
    chapters,
  };
}

export class ProfileStore {
  /** Perfil viu: sempre el mateix objecte, es pot passar per referència als altres mòduls. */
  readonly profile: PlayerProfile;
  private readonly defaults: PlayerProfile;
  private equipped: EquippedGear | null;
  private tutorial: TutorialProgress | null = null;
  private lastSnapshot = '';
  private lastPersistOk = true;
  private lastTickets: number;
  private readonly listeners = new Set<ChangeListener>();
  private readonly ticketListeners = new Set<TicketsListener>();
  private watchTimer: number | null = null;
  private emitting = false;

  private constructor(defaults: PlayerProfile, profile: PlayerProfile, equipped: EquippedGear | null) {
    this.defaults = structuredClone(defaults);
    this.profile = profile;
    this.equipped = equipped;
    this.lastTickets = profile.tickets;
  }

  /** Carrega el perfil desat (o el per defecte si no n'hi ha o està malmès). */
  static load(defaults: PlayerProfile): ProfileStore {
    let profile = structuredClone(defaults);
    let equipped: EquippedGear | null = null;
    let tutorial: TutorialProgress | null = null;
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const migrated = migrate(JSON.parse(raw));
        if (migrated) {
          profile = sanitizeProfile(migrated.profile, defaults);
          equipped = sanitizeEquipped(migrated.equipped, profile);
          tutorial = sanitizeTutorial(migrated.tutorial);
        }
      }
    } catch (err) {
      console.warn('[ProfileStore] No s’ha pogut llegir el perfil desat; es comença de nou.', err);
    }
    const store = new ProfileStore(defaults, profile, equipped);
    store.tutorial = tutorial;
    store.lastSnapshot = store.serialize();
    return store;
  }

  /** Comença a vigilar canvis fets directament sobre `profile` i desa en tancar la pestanya. */
  startAutoSave(): void {
    if (this.watchTimer !== null) return;
    this.watchTimer = window.setInterval(() => this.commit(), WATCH_INTERVAL_MS);
    const flush = () => this.commit();
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') flush();
    });
  }

  getTickets(): number {
    return this.profile.tickets;
  }

  canAfford(cost: number): boolean {
    return this.profile.tickets >= Math.max(0, cost);
  }

  /** Suma tiquets (valors negatius s'ignoren). Retorna el nou saldo. */
  addTickets(amount: number): number {
    if (Number.isFinite(amount) && amount > 0) {
      this.profile.tickets += Math.floor(amount);
      this.commit();
    }
    return this.profile.tickets;
  }

  /** Resta tiquets si n'hi ha prou. Retorna false (sense canviar res) si el saldo no arriba. */
  spendTickets(cost: number): boolean {
    if (!Number.isFinite(cost) || cost < 0) return false;
    const n = Math.floor(cost);
    if (this.profile.tickets < n) return false;
    this.profile.tickets -= n;
    this.commit();
    return true;
  }

  /** Recorda la càmera i l'objectiu muntats perquè es tornin a equipar en recarregar. */
  setEquipped(camera: CameraTierId, lens: LensId): void {
    if (!this.profile.unlockedCameras.includes(camera) || !this.profile.unlockedLenses.includes(lens)) return;
    if (this.equipped?.camera === camera && this.equipped.lens === lens) return;
    this.equipped = { camera, lens };
    this.commit();
  }

  getEquipped(): EquippedGear | null {
    return this.equipped ? { ...this.equipped } : null;
  }

  /** Estat del tutorial inicial, o null si encara no s'ha començat mai. */
  getTutorial(): TutorialProgress | null {
    return this.tutorial ? { ...this.tutorial } : null;
  }

  /** Desa l'estat del tutorial (pas en curs, acabat o saltat). */
  setTutorial(progress: TutorialProgress): void {
    this.tutorial = { ...progress };
    this.commit();
  }

  /** Desa si el perfil ha canviat des de l'últim desat i avisa els oients. Segur de cridar sovint. */
  commit(): boolean {
    const snapshot = this.serialize();
    if (snapshot === this.lastSnapshot) return false;
    this.lastSnapshot = snapshot;
    this.persist(snapshot);
    this.emit();
    return true;
  }

  /** Desa ara mateix, encara que no hi hagi canvis. Retorna fals si el navegador no ho ha permès. */
  saveNow(): boolean {
    if (!this.commit()) this.persist(this.lastSnapshot);
    return this.lastPersistOk;
  }

  /** S'avisa després de qualsevol canvi del perfil. Retorna la funció per donar-se de baixa. */
  onChange(cb: ChangeListener): () => void {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  /** S'avisa només quan canvia el saldo de tiquets. Retorna la funció per donar-se de baixa. */
  onTicketsChange(cb: TicketsListener): () => void {
    this.ticketListeners.add(cb);
    return () => this.ticketListeners.delete(cb);
  }

  /** Esborra el progrés i torna al perfil inicial (per a proves o un botó de «Nova partida»). */
  reset(): void {
    const fresh = structuredClone(this.defaults);
    Object.assign(this.profile, fresh);
    this.equipped = null;
    this.tutorial = null;
    this.commit();
  }

  private serialize(): string {
    const file: SaveFileV1 = {
      version: PROFILE_SAVE_VERSION,
      savedAt: 0, // fora de la comparació; s'omple en desar
      profile: this.profile,
      ...(this.equipped ? { equipped: this.equipped } : {}),
      ...(this.tutorial ? { tutorial: this.tutorial } : {}),
    };
    return JSON.stringify(file);
  }

  private persist(snapshot: string): void {
    try {
      const file = JSON.parse(snapshot) as SaveFileV1;
      file.savedAt = Date.now();
      localStorage.setItem(STORAGE_KEY, JSON.stringify(file));
      this.lastPersistOk = true;
    } catch (err) {
      this.lastPersistOk = false;
      console.warn('[ProfileStore] No s’ha pogut desar el perfil.', err);
    }
  }

  private emit(): void {
    if (this.emitting) return; // evita bucles si un oient torna a cridar commit()
    this.emitting = true;
    try {
      const tickets = this.profile.tickets;
      const ticketsDelta = tickets - this.lastTickets;
      this.lastTickets = tickets;
      const event: ProfileChangeEvent = { profile: this.profile, tickets, ticketsDelta };
      for (const cb of this.listeners) cb(event);
      if (ticketsDelta !== 0) for (const cb of this.ticketListeners) cb(tickets, ticketsDelta);
    } finally {
      this.emitting = false;
    }
  }
}
