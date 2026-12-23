/**
 * Desa l'estat de les missions i de les fotos per revelar al navegador. És un desat a part del perfil:
 * les partides antigues no el tenen i comencen amb la càmera buida i la missió disponible.
 */
import {
  EMPTY_PROGRESS,
  reconcileRoll,
  type MissionProgress,
} from './MissionLogic';
import { MEDALS } from '../progression/Medal';
import { LEGACY_CHALLENGE_MISSION } from './missions';

const STORAGE_KEY = 'ffc_missions_v1';
const LEGACY_CLAIMED_KEY = 'fotofilm_calella_phase6_claimed_v1';

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function sanitizeProgress(raw: unknown): MissionProgress {
  if (!isRecord(raw)) return { ...EMPTY_PROGRESS, delivered: {} };
  const status = raw.status === 'accepted' || raw.status === 'claimed' ? raw.status : 'available';
  const delivered: MissionProgress['delivered'] = {};
  if (isRecord(raw.delivered)) {
    for (const [shotId, d] of Object.entries(raw.delivered)) {
      if (isRecord(d) && typeof d.photoId === 'string') {
        delivered[shotId] = {
          photoId: d.photoId,
          extraMet: d.extraMet === true,
          ...(typeof d.mark === 'number' ? { mark: d.mark } : {}),
          ...(typeof d.placeId === 'string' ? { placeId: d.placeId } : {}),
          ...(typeof d.placeName === 'string' ? { placeName: d.placeName } : {}),
        };
      }
    }
  }
  const best = MEDALS.find((m) => m === raw.best);
  return { status, delivered, ...(best ? { best } : {}), ...(raw.extraPaid === true ? { extraPaid: true } : {}) };
}

export class MissionStore {
  private progress: Record<string, MissionProgress> = {};
  private roll: string[] = [];
  /** Fotos que el jugador vol guardar: no es lliuren fins que ho desmarqui. */
  private kept: string[] = [];
  private readonly sessionIds = new Set<string>();

  constructor() {
    this.load();
    this.importLegacyClaims();
  }

  private load(): void {
    try {
      const raw: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null');
      if (!isRecord(raw)) return;
      if (isRecord(raw.missions)) {
        for (const [id, p] of Object.entries(raw.missions)) this.progress[id] = sanitizeProgress(p);
      }
      if (Array.isArray(raw.roll)) {
        this.roll = raw.roll.filter((id): id is string => typeof id === 'string');
      }
      if (Array.isArray(raw.kept)) this.kept = raw.kept.filter((id): id is string => typeof id === 'string');
    } catch (err) {
      console.warn('[MissionStore] No s’ha pogut llegir l’estat de les missions.', err);
    }
  }

  /** Els reptes ja cobrats abans que fossin missions consten com a cobrats. */
  private importLegacyClaims(): void {
    try {
      const raw: unknown = JSON.parse(localStorage.getItem(LEGACY_CLAIMED_KEY) ?? '[]');
      if (!Array.isArray(raw)) return;
      for (const id of raw) {
        const missionId = typeof id === 'string' ? LEGACY_CHALLENGE_MISSION[id] : undefined;
        if (missionId) this.progress[missionId] = { status: 'claimed', delivered: {} };
      }
    } catch (err) {
      console.warn('[MissionStore] No s’han pogut llegir els reptes cobrats.', err);
    }
  }

  getProgress(missionId: string): MissionProgress {
    return this.progress[missionId] ?? EMPTY_PROGRESS;
  }

  setProgress(missionId: string, progress: MissionProgress): void {
    this.progress[missionId] = progress;
    this.save();
  }

  getRoll(): readonly string[] {
    return this.roll;
  }

  isInRoll(photoId: string): boolean {
    return this.roll.includes(photoId);
  }

  addToRoll(photoId: string): void {
    this.roll.push(photoId);
    this.sessionIds.add(photoId);
    this.save();
  }

  removeFromRoll(photoId: string): void {
    this.roll = this.roll.filter((id) => id !== photoId);
    this.save();
  }

  isKept(photoId: string): boolean {
    return this.kept.includes(photoId);
  }

  setKept(photoId: string, keep: boolean): void {
    this.kept = this.kept.filter((id) => id !== photoId);
    if (keep) this.kept.push(photoId);
    this.save();
  }

  /** Revela les fotos de la càmera: queden a punt per triar i la càmera torna a ser buida. */
  developRoll(): number {
    const n = this.roll.length;
    this.roll = [];
    this.save();
    return n;
  }

  /**
   * Treu de la llista desada les fotos que el navegador ha perdut. Les fetes en aquesta sessió
   * (posteriors a la càrrega) no es toquen: potser encara s'estan desant.
   */
  reconcile(existingIds: ReadonlySet<string>): void {
    const known = new Set([...existingIds, ...this.sessionIds]);
    const next = reconcileRoll(this.roll, known);
    const kept = this.kept.filter((id) => known.has(id));
    if (next.length === this.roll.length && kept.length === this.kept.length) return;
    this.roll = next;
    this.kept = kept;
    this.save();
  }

  private save(): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ missions: this.progress, roll: this.roll, kept: this.kept }));
    } catch (err) {
      console.warn('[MissionStore] No s’ha pogut desar l’estat de les missions.', err);
    }
  }
}
