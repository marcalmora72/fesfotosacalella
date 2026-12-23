/**
 * Uneix les fotos per revelar, les missions i les fotos pendents d'entregar.
 * No sap res de la pantalla: `MissionUi.ts` el dibuixa i `main.ts` el connecta amb el joc.
 */
import type { CameraTierId, PhotoMetadata } from '../types';
import type { Medal } from '../progression/Medal';
import { PHOTOGRAPHER_RANKS } from '../progression/ProgressionLogic';
import { CAMERA_STORAGE, DELIVERY_LIMIT, counterText } from './CameraStorage';
import {
  deliverToMission,
  deliveredPlaces,
  fitsShot,
  isMissionDone,
  meetsConditions,
  missionMedal,
  openShots,
  restartForMedal,
  suggestAssignment,
  type Mission,
  type MissionDeliveryResult,
  type MissionShot,
  type PhotoFacts,
} from './MissionLogic';
import { MISSIONS } from './missions';
import { MissionStore } from './MissionStore';

export interface MissionShotView {
  shot: MissionShot;
  delivered: boolean;
  /** Hi ha una foto feta (revelada o no) que ja compleix. */
  ready: boolean;
  /** Lloc de la foto que la cobreix, si la missió deixa triar-lo. */
  placeName: string | null;
}

export class MissionController {
  readonly store = new MissionStore();
  /** Fotos triades a mà per a cada demanda: «missió/foto demanada» → id de la foto. */
  private readonly chosen = new Map<string, string>();

  constructor(
    private readonly getPending: () => readonly PhotoMetadata[],
    /** Rang de Fotògraf del jugador. */
    private readonly getRank: () => number
  ) {}

  isDone(missionId: string): boolean {
    return isMissionDone(this.store.getProgress(missionId));
  }

  getMedal(mission: Mission): Medal | null {
    return missionMedal(mission, this.store.getProgress(mission.id));
  }

  /** Missions principals, per ordre. */
  getChapters(): Mission[] {
    return MISSIONS.filter((m) => m.chapter).sort((a, b) => a.chapter! - b.chapter!);
  }

  /** Què cal fer abans de poder-la acceptar, o null si ja és oberta. */
  getLock(mission: Mission): string | null {
    // Una de començada o feta no es torna a tancar
    const { status, delivered } = this.store.getProgress(mission.id);
    if (status === 'accepted' || this.isDone(mission.id) || Object.keys(delivered).length > 0) return null;
    const before = this.getChapters().find((m) => m.chapter === (mission.chapter ?? 0) - 1);
    if (before && !this.isDone(before.id)) return `Primer completa «${before.title}»`;
    if (this.getRank() < (mission.minRank ?? 0)) return `Cal el rang ${PHOTOGRAPHER_RANKS[mission.minRank!].name}`;
    return null;
  }

  /** Capítol que toca ara, si és obert i encara no està fet. */
  getNextChapter(): Mission | null {
    return this.getChapters().find((m) => !this.isDone(m.id) && !this.getLock(m)) ?? null;
  }

  getMissions(): readonly Mission[] {
    return MISSIONS;
  }

  /** Missió acceptada en curs, si n'hi ha cap. */
  getActive(): Mission | null {
    return MISSIONS.find((m) => this.store.getProgress(m.id).status === 'accepted') ?? null;
  }

  /** Accepta una missió. Només n'hi ha una en curs: l'anterior queda en pausa i conserva el que s'hi ha entregat. */
  accept(missionId: string): Mission | null {
    const mission = MISSIONS.find((m) => m.id === missionId);
    if (!mission || this.getLock(mission)) return null;
    const progress = this.store.getProgress(missionId);
    const next = progress.status === 'available' ? { ...progress, status: 'accepted' as const } : restartForMedal(mission, progress);
    if (!next) return null;
    const current = this.getActive();
    if (current) {
      this.store.setProgress(current.id, { ...this.store.getProgress(current.id), status: 'available' });
    }
    this.store.setProgress(missionId, next);
    return mission;
  }

  getShots(mission: Mission): MissionShotView[] {
    const progress = this.store.getProgress(mission.id);
    const pending = this.getPending();
    const assignment = this.assignmentFor(mission, pending);
    return mission.shots.map((shot) => {
      const delivered = progress.delivered[shot.id];
      const photo = pending.find((p) => p.id === assignment[shot.id]);
      return {
        shot,
        delivered: !!delivered || progress.status === 'claimed',
        ready: !!photo,
        placeName: mission.distinctPlaces ? (delivered?.placeName ?? photo?.locationName ?? null) : null,
      };
    });
  }

  /** Cert si, amb les fotos fetes, la missió ja es pot anar a cobrar. */
  isReady(mission: Mission): boolean {
    return this.getShots(mission).every((s) => s.delivered || s.ready);
  }

  isExtraMet(mission: Mission, photos: readonly PhotoMetadata[] = this.getPending()): boolean {
    const extra = mission.extra;
    if (!extra) return false;
    if (Object.values(this.store.getProgress(mission.id).delivered).some((d) => d.extraMet)) return true;
    const ids = Object.values(this.assignmentFor(mission, photos));
    return photos.some((p) => ids.includes(p.id) && meetsConditions(p, extra.conditions));
  }

  /** La missió en curs encara necessita fotos d'aquest lloc? */
  needsPhotoOf(locationId: string | null | undefined): boolean {
    const mission = this.getActive();
    if (!mission || !locationId) return false;
    if (mission.distinctPlaces) return !this.isReady(mission) && !this.getUsedPlaces(mission).has(locationId);
    return this.getShots(mission).some(
      (s) => !s.delivered && !s.ready && s.shot.conditions.locationId === locationId
    );
  }

  /** Lloc on toca anar ara, si la missió en té un de fix (o un per a cada foto). */
  getNextPlaceId(mission: Mission): string | null {
    const next = this.getShots(mission).find((s) => !s.delivered && !s.ready);
    return next?.shot.placeId ?? mission.locationId ?? mission.shots.at(-1)?.placeId ?? null;
  }

  /** Llocs on porta la missió i on encara falta una foto. */
  getOpenPlaceIds(mission: Mission): Set<string> {
    if (this.isReady(mission)) return new Set();
    if (mission.route) {
      const used = this.getUsedPlaces(mission);
      return new Set(mission.route.filter((id) => !used.has(id)));
    }
    const left = this.getShots(mission).filter((s) => !s.delivered && !s.ready);
    return new Set(left.flatMap((s) => s.shot.placeId ?? mission.locationId ?? []));
  }

  /** Llocs que la missió ja té coberts, amb fotos entregades o per entregar. */
  getUsedPlaces(mission: Mission): Set<string> {
    const places = deliveredPlaces(this.store.getProgress(mission.id));
    const ids = new Set(Object.values(this.assignmentFor(mission, this.getPending())));
    for (const p of this.getPending()) if (p.locationId && ids.has(p.id)) places.add(p.locationId);
    return places;
  }

  /** Foto demanada que aquesta captura acaba de cobrir. Una repetició que no aporta res no compta. */
  getShotCoveredBy(photoId: string): MissionShot | null {
    const mission = this.getActive();
    if (!mission) return null;
    const pending = this.getPending();
    const assignment = this.assignmentFor(mission, pending);
    const shot = mission.shots.find((s) => assignment[s.id] === photoId);
    if (!shot) return null;
    const before = pending.filter((p) => p.id !== photoId);
    const covers = Object.keys(assignment).length > Object.keys(this.assignmentFor(mission, before)).length;
    return covers || this.isExtraMet(mission) !== this.isExtraMet(mission, before) ? shot : null;
  }

  /** Compliria aquesta demanda una foto feta ara mateix? */
  isFramed(mission: Mission, shot: MissionShot, frame: PhotoFacts): boolean {
    return fitsShot(mission, shot, frame, this.getUsedPlaces(mission));
  }

  // --------------------------------------------------------------------------- Revelat i tria

  /** Fotos que encara caben a la càmera. Cada càmera té el seu espai. */
  getShotsLeft(camera: CameraTierId): number {
    const tiers = new Map(this.getPending().map((p) => [p.id, p.cameraTier]));
    // Una foto que encara s'està desant no és a la llista: compta per a la càmera que es porta
    const used = this.store.getRoll().filter((id) => (tiers.get(id) ?? camera) === camera).length;
    return Math.max(0, CAMERA_STORAGE[camera].shots - used);
  }

  getCounterText(camera: CameraTierId): string {
    return counterText(camera, this.getShotsLeft(camera), this.getPending().length);
  }

  /**
   * Fotos de la pròxima entrega: les que serveixen per a la missió en curs i, fins al màxim, les més
   * antigues. Les altres queden per a l'entrega següent.
   */
  getBatch(): PhotoMetadata[] {
    const selected = this.getSelected();
    const mission = this.getActive();
    const wanted = new Set(mission ? Object.values(this.getAssignment(mission)) : []);
    const oldestFirst = [...selected].reverse();
    const order = [...oldestFirst.filter((p) => wanted.has(p.id)), ...oldestFirst.filter((p) => !wanted.has(p.id))];
    const ids = new Set(order.slice(0, DELIVERY_LIMIT).map((p) => p.id));
    return selected.filter((p) => ids.has(p.id));
  }

  /** Hi ha fotos per lliurar que serveixen per a la missió en curs? */
  hasMissionPhotos(): boolean {
    const mission = this.getActive();
    return !!mission && Object.keys(this.assignmentFor(mission, this.getReadyToDeliver())).length > 0;
  }

  /** Fotos que es volen lliurar: totes, tret de les guardades. */
  getReadyToDeliver(): PhotoMetadata[] {
    return this.getPending().filter((p) => this.isSelected(p.id));
  }

  /** Fotos ja revelades: les úniques que es poden entregar. */
  getDeveloped(): PhotoMetadata[] {
    return this.getPending().filter((p) => !this.store.isInRoll(p.id));
  }

  isSelected(photoId: string): boolean {
    return !this.store.isKept(photoId);
  }

  toggleSelected(photoId: string): void {
    this.store.setKept(photoId, !this.store.isKept(photoId));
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
    const places = deliveredPlaces(this.store.getProgress(mission.id));
    for (const p of this.getSelected()) if (p.locationId && taken.includes(p.id)) places.add(p.locationId);
    return this.getSelected().filter((p) => !taken.includes(p.id) && fitsShot(mission, shot, p, places));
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
    photos: readonly PhotoMetadata[],
    marks: ReadonlyMap<string, number>
  ): (MissionDeliveryResult & { mission: Mission; medal: Medal | null; previousMedal: Medal | null }) | null {
    const mission = this.getActive();
    if (!mission) return null;
    const result = deliverToMission(mission, this.store.getProgress(mission.id), assignment, photos, marks);
    const previousMedal = this.getMedal(mission);
    if (result.acceptedShots.length > 0) this.store.setProgress(mission.id, result.progress);
    return { ...result, mission, previousMedal, medal: result.completed ? this.getMedal(mission) : null };
  }

  private assignmentFor(mission: Mission, photos: readonly PhotoMetadata[]): Record<string, string> {
    const progress = this.store.getProgress(mission.id);
    const manual: Record<string, string> = {};
    const places = deliveredPlaces(progress);
    if (progress.status === 'accepted') {
      for (const shot of openShots(mission, progress)) {
        const id = this.chosen.get(`${mission.id}/${shot.id}`);
        const photo = photos.find((p) => p.id === id);
        if (!photo || Object.values(manual).includes(photo.id) || !fitsShot(mission, shot, photo, places)) continue;
        manual[shot.id] = photo.id;
        if (photo.locationId) places.add(photo.locationId);
      }
    }
    const used = new Set(Object.values(manual));
    const rest = { ...mission, shots: mission.shots.filter((s) => !manual[s.id]) };
    return { ...suggestAssignment(rest, progress, photos.filter((p) => !used.has(p.id)), places), ...manual };
  }
}
