import { EMBLEM_PHOTOS } from './progression/Badges';
import type {
  BadgeId,
  CalellaLocation,
  LivingSubjectType,
  PhotoMetadata,
  PlayerProfile,
} from './types';
import type { ArchiveHistory, ArchiveRecord } from './ArchiveHistory';
import { ARCHIVIST_BONUS, skillLevel } from './skills/SkillLogic';
import { getSpecies, isBird } from './nature/species';
import { bonusText, openCompetition, themeText } from './office/Competitions';
import { albumSpecies } from './nature/NatureLogic';
import { framingFactor, lightFactor, qualityMark } from './PhotoQuality';

export interface OpportunityContext {
  isTrainPassing: boolean;
  isLighthouseActive?: boolean;
  isLighthouseBeamVisible?: boolean;
}

export interface PhotoEvaluationBreakdown {
  baseTickets: number;
  noveltyMultiplier: number;
  difficultyBonus: number;
  /** Enquadrament i llum: de 0,6 a 1,3 cadascun (PhotoQuality.ts). */
  framingMultiplier: number;
  lightMultiplier: number;
  /** Nota de la foto, de 0 a 10. Es guanya, però no es gasta. */
  techniqueScore: number;
  opportunityBonus: number;
  peopleBonus: number;
  livingWorldBonus: number;
  groupBonus: number;
  /** Suma de foto original, concurs i Arxiver (0,35 = +35 %). */
  bonusRate: number;
  totalTickets: number;
  ticketsEarned: number;
  summaryNotes: string[];
  newlyUnlockedBadges: BadgeId[];
  photoId: string;
  /** Mateix enquadrament i mateixa llum que una d'arxivada. */
  isRepeat: boolean;
  /** És del tema del concurs que tenia triat. */
  countsForCompetition: boolean;
  /** L'Arxiu encara no tenia aquell lloc o espècie, o no amb aquella llum. */
  isUnseen: boolean;
}

export type EvaluationResult = PhotoEvaluationBreakdown;

const LIVING_SUBJECT_LABELS: Record<LivingSubjectType, string> = {
  aus: 'Ocells en llibertat',
  animals_marins: 'Animals marins / Dofins',
  cursa_ciclista: 'Cursa ciclista',
  triatlo: 'Triatló de Calella',
  esports_platja: 'Esports de platja',
  sardanes: 'Ballada de Sardanes',
  geganters: 'Geganters de Calella',
  rua_carnaval: 'Rua de Carnaval',
  focs_artificials: 'Castell de Focs artificials',
  tirada_xarxa: 'Tirada de xarxa (Pesca)',
};

const ORIGINAL_BONUS = 0.35;
/** A partir d'aquesta novetat, la foto és inèdita: lloc, espècie o llum que l'Arxiu no tenia. */
const UNSEEN_NOVELTY = 1.6;

/** Què paga la 2a, la 3a i la 4a foto (o més) amb el mateix enquadrament, respecte de la primera. */
const REPEAT_CURVE = [0.3, 0.1, 0] as const;
/** Mateix enquadrament: a menys d'aquests metres, amb un gir i un zoom semblants i la mateixa llum. */
const SAME_FRAMING = { distanceM: 10, turnRad: 0.35, lensRatio: 1.5 } as const;

function isSameFraming(a: ArchiveRecord, b: ArchiveRecord): boolean {
  if (a.locationId !== b.locationId || a.natureSubject !== b.natureSubject) return false;
  if (a.timeOfDay !== b.timeOfDay || a.weather !== b.weather || a.season !== b.season) return false;
  const dist = Math.hypot(a.cameraPosition.x - b.cameraPosition.x, a.cameraPosition.z - b.cameraPosition.z);
  if (dist >= SAME_FRAMING.distanceM) return false;
  // La rotació fa la volta a ±π: es compara l'angle més curt.
  const turn = a.cameraRotationY - b.cameraRotationY;
  if (Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn))) >= SAME_FRAMING.turnRad) return false;
  // Una vista general (24 mm) i un detall (50 mm) des del mateix lloc són fotos diferents.
  const [short, long] = [parseInt(a.lens, 10), parseInt(b.lens, 10)].sort((x, y) => x - y);
  return long / short < SAME_FRAMING.lensRatio;
}

/**
 * Una sola fórmula de punts:
 *   (20 + dificultat + moment únic) × novetat × enquadrament × llum × (1 + bonificacions)
 */
export class PhotoEvaluator {
  evaluatePhoto(
    photo: PhotoMetadata,
    location: CalellaLocation | null,
    archivedPhotos: readonly ArchiveRecord[],
    profile: PlayerProfile,
    opportunity: OpportunityContext = { isTrainPassing: false, isLighthouseActive: false }
  ): PhotoEvaluationBreakdown {
    const notes: string[] = [];
    const baseTickets = 20;

    const noveltyMultiplier = this.computeNoveltyMultiplier(photo, archivedPhotos, notes);
    const difficulty = location?.difficulty ?? 1;
    const difficultyBonus = (difficulty - 1) * 8;
    if (difficulty >= 4) {
      notes.push(`Bonus d'accés difícil (${location?.name ?? 'Mirador'}): +${difficultyBonus}`);
    }

    // Si el motiu és un arbre o un ocell, l'enquadrament i l'hora no es jutgen amb el monument del costat
    const subjectPlace = photo.natureSubject ? null : location;
    const framing = framingFactor(photo, subjectPlace);
    const light = lightFactor(photo, subjectPlace);
    const techniqueScore = qualityMark(framing.multiplier, light.multiplier);
    notes.unshift(
      `Nota ${techniqueScore.toFixed(1).replace('.', ',')} de 10`,
      ...[...framing.notes, ...light.notes]
    );

    let opportunityBonus = 0;
    if (
      opportunity.isTrainPassing &&
      (location?.id === 'passeig_manuel_puigvert' || location?.id === 'platja_gran_caseta_barques')
    ) {
      opportunityBonus += 22;
      notes.push('Moment únic: pas del tren Rodalies R1 (+22)');
    }
    const beamOn = opportunity.isLighthouseActive ?? opportunity.isLighthouseBeamVisible ?? false;
    if (beamOn && location?.id === 'far_de_calella') {
      opportunityBonus += 18;
      notes.push('Feix del Far de Calella encès (+18)');
    }
    if (
      (photo.weather === 'plujos' || photo.weather === 'temporal_llevant') &&
      (photo.timeOfDay === 'capvespre' || photo.timeOfDay === 'nit')
    ) {
      opportunityBonus += 12;
      notes.push('Reflexos sobre paviment mullat (+12)');
    }
    if (photo.weather === 'temporal_llevant') {
      opportunityBonus += 18;
      notes.push('Fenomen estacional: Temporal de Llevant i onatge (+18)');
    } else if (photo.weather === 'boira_matinal') {
      opportunityBonus += 14;
      notes.push('Fenomen estacional: Boira matinal atmosfèrica (+14)');
    }

    const peopleBonus = this.computePeopleBonus(photo, notes);
    const livingWorldBonus = this.computeLivingWorldBonus(photo, notes);
    const groupBonus = this.computeGroupBonus(photo, notes);

    const originalBonus = photo.isEdited ? 0 : ORIGINAL_BONUS;
    notes.push(photo.isEdited ? 'Foto retocada' : 'Foto original sense retocar (+35 %)');

    const competition = openCompetition(photo.competition ?? 'arxiu_general', profile.isMember);
    const countsForCompetition = competition.fits({
      location,
      isArchivedPlace: archivedPhotos.some((a) => a.locationId !== null && a.locationId === photo.locationId),
      ofPeople: !!photo.ofPeople,
      isEdited: photo.isEdited,
      isSelfie: !!photo.selfie,
      hasTree: albumSpecies(photo.nature).some((s) => !isBird(s)),
      timeOfDay: photo.timeOfDay,
      lens: photo.lens,
      takenAt: photo.timestamp,
    });
    const competitionBonus = countsForCompetition ? competition.bonus : 0;
    if (competition.bonus > 0) {
      notes.push(
        countsForCompetition
          ? `${competition.name}: hi compta (${bonusText(competition)})`
          : `${competition.name}: no hi compta. El tema és ${themeText(competition, photo.timestamp)}`
      );
    }
    const archivistBonus = ARCHIVIST_BONUS[skillLevel(profile, 'arxiver')];
    if (archivistBonus > 0) notes.push(`Arxiver de Calella (+${Math.round(archivistBonus * 100)} %)`);
    const bonusRate = originalBonus + competitionBonus + archivistBonus;

    const rawSubtotal =
      (baseTickets + difficultyBonus + opportunityBonus + peopleBonus + livingWorldBonus + groupBonus) *
      noveltyMultiplier *
      framing.multiplier *
      light.multiplier *
      (1 + bonusRate);

    // Mínim de 5, tret de les repeticions: a partir de la quarta no paguen res.
    const isRepeat = archivedPhotos.some((a) => isSameFraming(a, photo));
    const totalTickets = Math.max(isRepeat ? 0 : 5, Math.round(rawSubtotal));
    const newlyUnlockedBadges = this.checkNewBadges(
      photo,
      location,
      noveltyMultiplier,
      opportunity,
      profile
    );

    return {
      baseTickets,
      noveltyMultiplier,
      difficultyBonus,
      framingMultiplier: framing.multiplier,
      lightMultiplier: light.multiplier,
      techniqueScore,
      opportunityBonus,
      peopleBonus,
      livingWorldBonus,
      groupBonus,
      bonusRate,
      totalTickets,
      ticketsEarned: totalTickets,
      summaryNotes: notes,
      newlyUnlockedBadges,
      photoId: photo.id,
      isRepeat,
      countsForCompetition,
      isUnseen: !isRepeat && noveltyMultiplier >= UNSEEN_NOVELTY,
    };
  }

  evaluateAndArchive(
    photo: PhotoMetadata,
    location: CalellaLocation | null,
    archive: ArchiveHistory,
    profile: PlayerProfile,
    opportunity: OpportunityContext = { isTrainPassing: false, isLighthouseActive: false }
  ): EvaluationResult {
    const result = this.evaluatePhoto(photo, location, archive.getRecords(), profile, opportunity);
    archive.add([photo]);
    profile.tickets += result.ticketsEarned;
    profile.deliveredPhotosCount += 1;

    for (const badge of result.newlyUnlockedBadges) {
      if (!profile.badges.includes(badge)) {
        profile.badges.push(badge);
      }
    }
    if (profile.badges.includes('emblema_or')) {
      profile.godModeUnlocked = true;
    }
    return result;
  }

  private computeNoveltyMultiplier(photo: ArchiveRecord, archived: readonly ArchiveRecord[], notes: string[]): number {
    const firstIdx = archived.findIndex((a) => isSameFraming(a, photo));
    if (firstIdx === -1) {
      const novelty = this.placeNovelty(photo, archived);
      notes.push(novelty.note);
      return novelty.multiplier;
    }
    // Repetida: una part del que va valer la primera d'aquest enquadrament.
    const previous = archived.filter((a) => isSameFraming(a, photo)).length;
    const share = REPEAT_CURVE[Math.min(previous, REPEAT_CURVE.length) - 1];
    const pays = share > 0 ? `paga el ${Math.round(share * 100)} %` : 'ja no paga';
    notes.push(`${previous + 1}a foto amb el mateix enquadrament i la mateixa llum: ${pays}`);
    return this.placeNovelty(archived[firstIdx], archived.slice(0, firstIdx)).multiplier * share;
  }

  /** Repassa l'Arxiu, de la més antiga a la més nova: quines fotos eren repetides i quines inèdites. */
  replayArchive(records: readonly ArchiveRecord[]): { photo: ArchiveRecord; isRepeat: boolean; isUnseen: boolean }[] {
    return records.map((photo, i) => {
      const before = records.slice(0, i);
      const isRepeat = before.some((a) => isSameFraming(a, photo));
      return { photo, isRepeat, isUnseen: !isRepeat && this.placeNovelty(photo, before).multiplier >= UNSEEN_NOVELTY };
    });
  }

  /** Novetat d'un enquadrament que l'Arxiu encara no té. */
  private placeNovelty(photo: ArchiveRecord, archived: readonly ArchiveRecord[]): { multiplier: number; note: string } {
    if (photo.natureSubject) {
      const name = getSpecies(photo.natureSubject).name;
      return archived.some((a) => a.natureSubject === photo.natureSubject)
        ? { multiplier: 1.15, note: `Una altra mirada a aquesta espècie: ${name} (x1.15)` }
        : { multiplier: 1.6, note: `Primera foto d’aquesta espècie a l’Arxiu: ${name} (x1.60)` };
    }
    if (!photo.locationId) return { multiplier: 1, note: 'Escena urbana lliure: novetat estàndard' };
    const sameLocation = archived.filter((a) => a.locationId === photo.locationId);
    if (sameLocation.length === 0) {
      return { multiplier: 1.85, note: 'Primera fotografia d’aquesta localització a l’arxiu! (x1.85)' };
    }
    const knownLight = sameLocation.some(
      (a) => a.timeOfDay === photo.timeOfDay && a.weather === photo.weather && a.season === photo.season
    );
    return knownLight
      ? { multiplier: 1.15, note: 'Nou punt de vista o lent diferent (x1.15)' }
      : { multiplier: 1.6, note: 'Estació, llum o clima inèdits per a aquest lloc! (x1.60)' };
  }

  private computePeopleBonus(photo: PhotoMetadata, notes: string[]): number {
    switch (photo.personCategory) {
      case 'cap':
        return 0;
      case 'gent_fons':
        notes.push('Ambient urbà amb vianants de fons (+6)');
        return 6;
      case 'grup': {
        const wideBonus = photo.lens === '24mm' || photo.lens === '50mm' ? 16 : 10;
        notes.push(`Escena social / foto de grup (+${wideBonus})`);
        return wideBonus;
      }
      case 'model_retrat': {
        let portrait = 18;
        if (photo.lens === '85mm') portrait += 12;
        if (photo.timeOfDay === 'capvespre' || photo.timeOfDay === 'nit') portrait += 6;
        notes.push(`Retrat de model (${photo.lens}) (+${portrait})`);
        return portrait;
      }
    }
  }

  private computeLivingWorldBonus(photo: PhotoMetadata, notes: string[]): number {
    const subjects = photo.livingSubjects ?? [];
    if (subjects.length === 0) return 0;

    let bonus = 0;
    for (const s of subjects) {
      const label = LIVING_SUBJECT_LABELS[s];
      if (s === 'aus' || s === 'animals_marins') {
        const teleBonus = photo.lens === '85mm' || photo.lens === '200mm' ? 24 : 14;
        bonus += teleBonus;
        notes.push(`${label} (+${teleBonus})`);
      } else if (s === 'cursa_ciclista' || s === 'triatlo' || s === 'esports_platja') {
        const fastShutterBonus = photo.exposure.shutterSpeedSec <= 1 / 500 ? 26 : 16;
        bonus += fastShutterBonus;
        notes.push(`${label} (+${fastShutterBonus})`);
      } else if (s === 'focs_artificials') {
        const longExpBonus = photo.exposure.shutterSpeedSec >= 1 ? 35 : 18;
        bonus += longExpBonus;
        notes.push(`${label} (+${longExpBonus})`);
      } else {
        bonus += 22;
        notes.push(`${label} (+22)`);
      }
    }
    return bonus;
  }

  private computeGroupBonus(photo: PhotoMetadata, notes: string[]): number {
    let bonus = 0;
    const count = photo.groupMemberCount ?? 0;

    if (count > 0) {
      const outingBonus = Math.min(48, count * 12);
      bonus += outingBonus;
      notes.push(`Sortida fotogràfica en grup (${count} companys, +${outingBonus})`);
    }

    if (photo.isGroupPhoto) {
      const wideGroupBonus = photo.lens === '24mm' || photo.lens === '50mm' ? 42 : 30;
      bonus += wideGroupBonus;
      notes.push(`Foto de grup amb altres fotògrafs (+${wideGroupBonus})`);
    }

    return bonus;
  }

  private checkNewBadges(
    photo: PhotoMetadata,
    location: CalellaLocation | null,
    noveltyMultiplier: number,
    opportunity: OpportunityContext,
    profile: PlayerProfile
  ): BadgeId[] {
    if (!profile.isMember) return [];

    const unlocked: BadgeId[] = [];
    const nextDeliveredCount = profile.deliveredPhotosCount + 1;
    const subjects = photo.livingSubjects ?? [];

    const grant = (badge: BadgeId) => {
      if (!profile.badges.includes(badge) && !unlocked.includes(badge)) {
        unlocked.push(badge);
      }
    };

    for (const [badge, photos] of Object.entries(EMBLEM_PHOTOS)) if (nextDeliveredCount >= photos) grant(badge as BadgeId);

    if (noveltyMultiplier >= 1.8) grant('ull_unic');
    if (!photo.isEdited && nextDeliveredCount >= 10) grant('purista');
    if (opportunity.isTrainPassing && location?.id === 'passeig_manuel_puigvert') {
      grant('cacador_r1');
    }

    if (subjects.includes('aus') || subjects.includes('animals_marins')) {
      grant('observador_natura');
    }
    if (
      subjects.includes('cursa_ciclista') ||
      subjects.includes('triatlo') ||
      subjects.includes('esports_platja')
    ) {
      grant('cronista_esportiu');
    }
    if (
      subjects.includes('sardanes') ||
      subjects.includes('geganters') ||
      subjects.includes('rua_carnaval') ||
      subjects.includes('tirada_xarxa')
    ) {
      grant('cultura_popular');
    }
    if (subjects.includes('focs_artificials') && photo.exposure.shutterSpeedSec >= 1) {
      grant('mestre_focs');
    }
    if ((photo.groupMemberCount ?? 0) > 0) {
      grant('sortida_en_grup');
    }
    if (photo.isGroupPhoto) {
      grant('foto_de_grup');
    }

    return unlocked;
  }
}
