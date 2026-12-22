/**
 * Uneix el carret, les missions i les fotos pendents d'entregar.
 * No sap res de la pantalla: `MissionUi.ts` el dibuixa i `main.ts` el connecta amb el joc.
 */
import type { PhotoMetadata } from '../types';
import {
  deliverToMission,
  meetsConditions,
  openShots,
  suggestAssignment,
  type Mission,
  type MissionDeliveryResult,
  type MissionShot,
} from './MissionLogic';
import { MISSIONS } from './missions';
import { MissionStore } from './MissionStore';

export interface MissionShotView {
  shot: MissionShot;
  delivered: boolean;
  /** Hi ha una foto feta (revelada o no) que ja compleix. */
  ready: boolean;
}

export class MissionController {
  readonly store = new MissionStore();
  private readonly skipped = new Set<string>();
  /** Fotos triades a mà per a cada demanda: «missió/foto demanada» → id de la foto. */
  private readonly chosen = new Map<string, string>();

  constructor(private readonly getPending: () => readonly PhotoMetadata[]) {}

  getMissions(): readonly Mission[] {
    return MISSIONS;
  }

  /** Missió acceptada en curs, si n'hi ha cap. */
  getActive(): Mission | null {
    return MISSIONS.find((m) => this.store.getProgress(m.id).status === 'accepted') ?? null;
  }

  accept(missionId: string): Mission | null {
    const mission = MISSIONS.find((m) => m.id === missionId);
    if (!mission || this.store.getProgress(missionId).status !== 'available') return null;
    this.store.setProgress(missionId, { status: 'accepted', delivered: {} });
    return mission;
  }

  getShots(mission: Mission): MissionShotView[] {
    const progress = this.store.getProgress(mission.id);
    const assignment = this.assignmentFor(mission, this.getPending());
    return mission.shots.map((shot) => ({
      shot,
      delivered: !!progress.delivered[shot.id],
      ready: !!assignment[shot.id],
    }));
  }

  /** Cert si, amb les fotos fetes, la missió ja es pot anar a cobrar. */
  isReady(mission: Mission): boolean {
    return this.getShots(mission).every((s) => s.delivered || s.ready);
  }

  isExtraMet(mission: Mission): boolean {
    const extra = mission.extra;
    if (!extra) return false;
    if (Object.values(this.store.getProgress(mission.id).delivered).some((d) => d.extraMet)) return true;
    const ids = Object.values(this.assignmentFor(mission, this.getPending()));
    return this.getPending().some((p) => ids.includes(p.id) && meetsConditions(p, extra.conditions));
  }

  /** La missió en curs encara necessita fotos d'aquest lloc? */
  needsPhotoOf(locationId: string | null | undefined): boolean {
    const mission = this.getActive();
    if (!mission || !locationId) return false;
    return this.getShots(mission).some(
      (s) => !s.delivered && !s.ready && s.shot.conditions.locationId === locationId
    );
  }

  /** Foto demanada per la missió que ha quedat coberta amb aquesta captura. */
  getShotCoveredBy(photoId: string): MissionShot | null {
    const mission = this.getActive();
    if (!mission) return null;
    const assignment = this.assignmentFor(mission, this.getPending());
    return mission.shots.find((s) => assignment[s.id] === photoId) ?? null;
  }

  // --------------------------------------------------------------------------- Revelat i tria

  /** Fotos ja revelades: les úniques que es poden entregar. */
  getDeveloped(): PhotoMetadata[] {
    return this.getPending().filter((p) => !this.store.isInRoll(p.id));
  }

  isSelected(photoId: string): boolean {
    return !this.skipped.has(photoId);
  }

  toggleSelected(photoId: string): void {
    if (!this.skipped.delete(photoId)) this.skipped.add(photoId);
  }

  getSelected(): PhotoMetadata[] {
    return this.getDeveloped().filter((p) => this.isSelected(p.id));
  }

  /** Foto que anirà a cada demanda: la que s'ha triat a mà o, si no, la que proposa el joc. */
  getAssignment(mission: Mission): Record<string, string> {
    return this.assignmentFor(mission, this.getSelected());
  }

  /** Fotos triades que servirien per a una demanda i no van a cap altra. */
  getCandidates(mission: Mission, shotId: string): PhotoMetadata[] {
    const shot = mission.shots.find((s) => s.id === shotId);
    if (!shot) return [];
    const taken = Object.entries(this.getAssignment(mission)).filter(([id]) => id !== shotId).map(([, p]) => p);
    return this.getSelected().filter((p) => !taken.includes(p.id) && meetsConditions(p, shot.conditions));
  }

  /** Passa a la candidata següent d'una demanda. */
  cycleCandidate(mission: Mission, shotId: string): void {
    const list = this.getCandidates(mission, shotId);
    if (list.length < 2) return;
    const current = this.getAssignment(mission)[shotId];
    const next = list[(list.findIndex((p) => p.id === current) + 1) % list.length];
    this.chosen.set(`${mission.id}/${shotId}`, next.id);
  }

  /** Aplica les fotos que s'acaben d'entregar a la missió en curs i diu quants punts es cobren. */
  deliver(
    assignment: Readonly<Record<string, string>>,
    photos: readonly PhotoMetadata[]
  ): (MissionDeliveryResult & { mission: Mission }) | null {
    const mission = this.getActive();
    if (!mission) return null;
    const result = deliverToMission(mission, this.store.getProgress(mission.id), assignment, photos);
    if (result.acceptedShots.length > 0) this.store.setProgress(mission.id, result.progress);
    return { ...result, mission };
  }

  private assignmentFor(mission: Mission, photos: readonly PhotoMetadata[]): Record<string, string> {
    const progress = this.store.getProgress(mission.id);
    const manual: Record<string, string> = {};
    if (progress.status === 'accepted') {
      for (const shot of openShots(mission, progress)) {
        const id = this.chosen.get(`${mission.id}/${shot.id}`);
        const photo = photos.find((p) => p.id === id);
        if (photo && meetsConditions(photo, shot.conditions)) manual[shot.id] = photo.id;
      }
    }
    const used = new Set(Object.values(manual));
    const rest = { ...mission, shots: mission.shots.filter((s) => !manual[s.id]) };
    return { ...suggestAssignment(rest, progress, photos.filter((p) => !used.has(p.id))), ...manual };
  }
}
