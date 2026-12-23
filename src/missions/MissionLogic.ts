/**
 * Missions fotogràfiques i fotos per revelar: lògica pura (sense DOM, Three.js ni emmagatzematge).
 *
 * Una missió demana unes quantes fotos (`shots`), cadascuna amb condicions que es comproven
 * amb les dades que ja desa cada captura. Quantes fotos caben a cada càmera i quantes se'n
 * poden entregar d'un cop és a CameraStorage.ts.
 */
import { zoneOf, type ZoneId } from '../data/zones';
import { bestMedal, type Medal } from '../progression/Medal';
import { meetsNature, type NatureCondition, type SceneryId } from '../nature/NatureLogic';
import type { CameraTierId, LensId, PersonCategory, PhotoMetadata, PhotoQualityReading, TimeOfDay, WeatherType } from '../types';

/** Condicions d'una foto demanada: les que no hi són, no compten. */
export interface ShotConditions {
  locationId?: string;
  lenses?: LensId[];
  timeOfDay?: TimeOfDay[];
  weather?: WeatherType[];
  people?: PersonCategory[];
  originalOnly?: boolean;
  cameras?: CameraTierId[];
  /** Arbre o ocell que s'hi ha de veure. */
  nature?: NatureCondition;
  /** N'hi ha prou que hi surti una d'aquestes coses. */
  scenery?: SceneryId[];
  /** Enfocada. */
  sharp?: boolean;
  /** Obturació, en segons: aquesta o una de més ràpida. */
  maxShutterSec?: number;
}

export interface MissionShot {
  id: string;
  label: string;
  /** Text curt per a la targeta del carrer: «general 24 mm». */
  short?: string;
  /** On porta el mapa per fer aquesta foto, si la missió passa per més d'un lloc. */
  placeId?: string;
  conditions: ShotConditions;
}

export interface Mission {
  id: string;
  title: string;
  client: string;
  /** Missió principal: número de capítol. Cada capítol s'obre en acabar l'anterior. */
  chapter?: number;
  /** Rang de Fotògraf que cal per acceptar-la (posició a PHOTOGRAPHER_RANKS). */
  minRank?: number;
  brief: string;
  /** Lloc on porta el mapa. Sense cap, val qualsevol lloc del catàleg i el mapa segueix `route`. */
  locationId?: string;
  /**
   * Llocs on porta el mapa, per ordre, quan la missió deixa triar-los. Són una proposta: qualsevol altre
   * lloc del catàleg també val. Un ordre fix evita que el destí canviï mentre s'hi va.
   */
  route?: readonly string[];
  /** Cada foto ha de ser d'un lloc del catàleg diferent. */
  distinctPlaces?: boolean;
  shots: MissionShot[];
  /** Pista curta abans de sortir: llum, hora o angle. */
  hint: string;
  /** Zona del Quadern, si no és la del primer lloc on porta la missió. */
  zone?: ZoneId;
  /** Objectiu opcional: l'ha de complir almenys una de les fotos de la missió. */
  extra?: { label: string; conditions: ShotConditions; rewardPoints: number };
  rewardPoints: number;
  /** Càmera més senzilla amb què es pot completar. */
  minCamera: CameraTierId;
  /** Equip que cal, si el mòbil del principi no n'hi ha prou. */
  gearNote?: string;
  /** El mateix, en poques paraules: «un teleobjectiu». */
  gearName?: string;
}

export type MissionStatus = 'available' | 'accepted' | 'claimed';

export interface MissionProgress {
  status: MissionStatus;
  /** Fotos ja entregades per a la missió: shotId → dades mínimes per comprovar l'extra. */
  delivered: Record<string, DeliveredShot>;
  /** Ja s'havia completat i es repeteix per millorar la medalla: la millor fins ara. */
  best?: Medal;
  /** L'extra ja s'ha cobrat alguna vegada. */
  extraPaid?: boolean;
}

export interface DeliveredShot {
  photoId: string;
  placeId?: string;
  placeName?: string;
  extraMet: boolean;
  /** Nota de 0 a 10. Les entregades abans que hi hagués medalles no en tenen. */
  mark?: number;
}

/** Nota mitjana que dona la meitat bona de la medalla; l'altra meitat és l'extra. */
export const MEDAL_MARK = 7;

/** Bronze: el que es demana. Plata: també l'extra o la nota. Or: totes dues coses. */
export function medalOf(delivered: MissionProgress['delivered']): Medal {
  const shots = Object.values(delivered);
  const goodMark = shots.length > 0 && shots.reduce((sum, d) => sum + (d.mark ?? 0), 0) / shots.length >= MEDAL_MARK;
  const extra = shots.some((d) => d.extraMet);
  return extra && goodMark ? 'or' : extra || goodMark ? 'plata' : 'bronze';
}

/** S'ha completat alguna vegada, encara que ara es repeteixi. */
export const isMissionDone = (p: MissionProgress): boolean => p.status === 'claimed' || !!p.best;

/** Millor medalla d'un encàrrec fet. Les missions principals no en tenen. */
export function missionMedal(mission: Mission, p: MissionProgress): Medal | null {
  if (mission.chapter || !isMissionDone(p)) return null;
  return bestMedal(p.best ?? null, p.status === 'claimed' ? medalOf(p.delivered) : null);
}

/** Torna a obrir un encàrrec fet per millorar-ne la medalla, sense perdre la que ja es té. */
export function restartForMedal(mission: Mission, p: MissionProgress): MissionProgress | null {
  const best = missionMedal(mission, p);
  if (p.status !== 'claimed' || !best || best === 'or') return null;
  return { status: 'accepted', delivered: {}, best, extraPaid: p.extraPaid || Object.values(p.delivered).some((d) => d.extraMet) };
}

export type PhotoFacts = Pick<
  PhotoMetadata,
  'id' | 'locationId' | 'locationName' | 'lens' | 'timeOfDay' | 'weather' | 'personCategory' | 'isEdited'
  | 'cameraTier' | 'nature' | 'scenery' | 'exposure'
> & { quality?: Pick<PhotoQualityReading, 'inFocus'> };

export const EMPTY_PROGRESS: MissionProgress = { status: 'available', delivered: {} };

export function meetsConditions(photo: PhotoFacts, c: ShotConditions): boolean {
  if (c.locationId && photo.locationId !== c.locationId) return false;
  if (c.lenses && !c.lenses.includes(photo.lens)) return false;
  if (c.timeOfDay && !c.timeOfDay.includes(photo.timeOfDay)) return false;
  if (c.weather && !c.weather.includes(photo.weather)) return false;
  if (c.people && !c.people.includes(photo.personCategory)) return false;
  if (c.originalOnly && photo.isEdited) return false;
  if (c.cameras && !c.cameras.includes(photo.cameraTier)) return false;
  if (c.nature && !meetsNature(photo.nature, c.nature)) return false;
  if (c.scenery && !c.scenery.some((s) => photo.scenery?.includes(s))) return false;
  if (c.sharp && !photo.quality?.inFocus) return false;
  if (c.maxShutterSec && photo.exposure.shutterSpeedSec > c.maxShutterSec * 1.01) return false;
  return true;
}

/** Fotos demanades que encara no s'han entregat. */
export function openShots(mission: Mission, progress: MissionProgress): MissionShot[] {
  return mission.shots.filter((s) => !progress.delivered[s.id]);
}

/** Llocs que la missió ja té entregats. */
export function deliveredPlaces(progress: MissionProgress): Set<string> {
  return new Set(Object.values(progress.delivered).flatMap((d) => d.placeId ?? []));
}

/** Compleix la foto una demanda, sabent quins llocs ja ha fet servir la missió? */
export function fitsShot(
  mission: Mission,
  shot: MissionShot,
  photo: PhotoFacts,
  usedPlaces: ReadonlySet<string>
): boolean {
  if (mission.distinctPlaces && (!photo.locationId || usedPlaces.has(photo.locationId))) return false;
  return meetsConditions(photo, shot.conditions);
}

/**
 * Tria una foto per a cada foto demanada que falta. Prefereix la que no faria servei per a cap altra
 * demanda; a igualtat, la que compleix l'extra; si no, la primera de la llista. Cap foto no serveix per a dues demandes.
 */
export function suggestAssignment(
  mission: Mission,
  progress: MissionProgress,
  photos: readonly PhotoFacts[],
  /** Llocs ocupats per fotos triades a mà. */
  takenPlaces: Iterable<string> = []
): Record<string, string> {
  const out: Record<string, string> = {};
  if (progress.status !== 'accepted') return out;
  const used = new Set<string>();
  const places = new Set([...deliveredPlaces(progress), ...takenPlaces]);
  for (const shot of openShots(mission, progress)) {
    const valid = photos.filter((p) => !used.has(p.id) && fitsShot(mission, shot, p, places));
    const later = openShots(mission, progress).filter((s) => s.id !== shot.id && !out[s.id]);
    const cost = (p: PhotoFacts) =>
      later.filter((s) => fitsShot(mission, s, p, places)).length * 2 +
      (mission.extra && meetsConditions(p, mission.extra.conditions) ? 0 : 1);
    const pick = valid.reduce<PhotoFacts | null>((a, b) => (a && cost(a) <= cost(b) ? a : b), null);
    if (!pick) continue;
    out[shot.id] = pick.id;
    used.add(pick.id);
    if (pick.locationId) places.add(pick.locationId);
  }
  return out;
}

export interface MissionDeliveryResult {
  progress: MissionProgress;
  acceptedShots: string[];
  completed: boolean;
  extraMet: boolean;
  /** Punts que s'han de cobrar ara (0 si la missió encara no és completa). */
  points: number;
}

/** Aplica les fotos entregades a la missió. El premi només es paga un cop, en completar-la. */
export function deliverToMission(
  mission: Mission,
  progress: MissionProgress,
  assignment: Readonly<Record<string, string>>,
  photos: readonly PhotoFacts[],
  /** Nota de cada foto, per identificador. */
  marks: ReadonlyMap<string, number> = new Map()
): MissionDeliveryResult {
  const none = { progress, acceptedShots: [], completed: false, extraMet: false, points: 0 };
  if (progress.status !== 'accepted') return none;

  const delivered = { ...progress.delivered };
  const used = new Set(Object.values(delivered).map((d) => d.photoId));
  const places = deliveredPlaces(progress);
  const acceptedShots: string[] = [];
  for (const shot of openShots(mission, progress)) {
    const photo = photos.find((p) => p.id === assignment[shot.id]);
    if (!photo || used.has(photo.id) || !fitsShot(mission, shot, photo, places)) continue;
    delivered[shot.id] = {
      photoId: photo.id,
      ...(photo.locationId ? { placeId: photo.locationId, placeName: photo.locationName } : {}),
      extraMet: !!mission.extra && meetsConditions(photo, mission.extra.conditions),
      ...(marks.has(photo.id) ? { mark: marks.get(photo.id) } : {}),
    };
    used.add(photo.id);
    if (photo.locationId) places.add(photo.locationId);
    acceptedShots.push(shot.id);
  }
  const completed = mission.shots.every((s) => delivered[s.id]);
  const extraMet = Object.values(delivered).some((d) => d.extraMet);
  return {
    progress: {
      ...progress,
      status: completed ? 'claimed' : 'accepted',
      delivered,
      ...(completed && !mission.chapter ? { best: bestMedal(progress.best ?? null, medalOf(delivered))! } : {}),
      ...(completed ? { extraPaid: progress.extraPaid || extraMet } : {}),
    },
    acceptedShots,
    completed,
    extraMet,
    // En repetir-la només es paga l'extra, si no s'havia cobrat mai
    points: completed ? (progress.best ? 0 : mission.rewardPoints) + (extraMet && !progress.extraPaid ? (mission.extra?.rewardPoints ?? 0) : 0) : 0,
  };
}

// ----------------------------------------------------------------------------- Fotos per revelar

/** Identificadors de les fotos que encara són a la càmera, per revelar. */
export type FilmRoll = readonly string[];

/** Treu de la llista les fotos que ja no existeixen (p. ex. si el navegador n'ha esborrat el magatzem). */
export function reconcileRoll(roll: FilmRoll, existingIds: ReadonlySet<string>): string[] {
  return roll.filter((id) => existingIds.has(id));
}

/** Zona del Quadern on surt la missió. */
export function missionZone(m: Mission): ZoneId {
  const first = m.locationId ?? m.shots.find((s) => s.placeId)?.placeId ?? m.route?.[0];
  return m.zone ?? zoneOf(first ?? '');
}
