import type {
  BadgeId,
  CalellaLocation,
  CompetitionType,
  LivingSubjectType,
  PhotoMetadata,
  PlayerProfile,
} from './types';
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
  /** Suma de foto original i certamen (0,35 = +35 %). */
  bonusRate: number;
  totalTickets: number;
  ticketsEarned: number;
  summaryNotes: string[];
  newlyUnlockedBadges: BadgeId[];
}

export type EvaluationResult = PhotoEvaluationBreakdown;

const COMPETITION_MULTIPLIER: Record<CompetitionType, number> = {
  arxiu_general: 1.0,
  lliga_forania: 1.35,
  concurs_carpinell: 1.45,
  concurs_torretes: 1.45,
  la_fira: 1.55,
  festimatge: 1.7,
  lliga_social: 1.8,
};

const LIVING_SUBJECT_LABELS: Record<LivingSubjectType, string> = {
  aus: 'Aus / Gavines litorals',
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

/**
 * Una sola fórmula de punts:
 *   (20 + dificultat + moment únic) × novetat × enquadrament × llum × (1 + bonificacions)
 */
export class PhotoEvaluator {
  evaluatePhoto(
    photo: PhotoMetadata,
    location: CalellaLocation | null,
    archivedPhotos: PhotoMetadata[],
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

    const framing = framingFactor(photo, location);
    const light = lightFactor(photo, location);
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

    const requestedComp = photo.competition ?? 'arxiu_general';
    const effectiveComp: CompetitionType =
      requestedComp === 'lliga_social' && !profile.isMember ? 'arxiu_general' : requestedComp;
    const competitionBonus = COMPETITION_MULTIPLIER[effectiveComp] - 1;
    if (competitionBonus > 0) notes.push(`Certamen (+${Math.round(competitionBonus * 100)} %)`);
    const bonusRate = originalBonus + competitionBonus;

    const rawSubtotal =
      (baseTickets + difficultyBonus + opportunityBonus + peopleBonus + livingWorldBonus + groupBonus) *
      noveltyMultiplier *
      framing.multiplier *
      light.multiplier *
      (1 + bonusRate);

    const totalTickets = Math.max(5, Math.round(rawSubtotal));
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
    };
  }

  evaluateAndArchive(
    photo: PhotoMetadata,
    location: CalellaLocation | null,
    archivedPhotos: PhotoMetadata[],
    profile: PlayerProfile,
    opportunity: OpportunityContext = { isTrainPassing: false, isLighthouseActive: false }
  ): EvaluationResult {
    const result = this.evaluatePhoto(photo, location, archivedPhotos, profile, opportunity);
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

  private computeNoveltyMultiplier(
    photo: PhotoMetadata,
    archived: PhotoMetadata[],
    notes: string[]
  ): number {
    if (!photo.locationId) {
      notes.push('Escena urbana lliure: novetat estàndard');
      return 1.0;
    }

    const sameLocation = archived.filter((a) => a.locationId === photo.locationId);
    if (sameLocation.length === 0) {
      notes.push('Primera fotografia d’aquesta localització a l’arxiu! (x1.85)');
      return 1.85;
    }

    const nearDuplicate = sameLocation.some((a) => {
      const dx = a.cameraPosition.x - photo.cameraPosition.x;
      const dz = a.cameraPosition.z - photo.cameraPosition.z;
      const dist = Math.hypot(dx, dz);
      // La rotació fa la volta a ±π: es compara l'angle més curt.
      const turn = a.cameraRotationY - photo.cameraRotationY;
      const angleDiff = Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn)));
      return (
        dist < 10 &&
        angleDiff < 0.35 &&
        a.timeOfDay === photo.timeOfDay &&
        a.weather === photo.weather &&
        a.season === photo.season
      );
    });

    if (nearDuplicate) {
      notes.push('Enquadrament i llum molt similars a una foto ja arxivada (x0.30)');
      return 0.3;
    }

    const sameSeasonLight = sameLocation.some(
      (a) =>
        a.timeOfDay === photo.timeOfDay &&
        a.weather === photo.weather &&
        a.season === photo.season
    );
    if (!sameSeasonLight) {
      notes.push('Estació, llum o clima inèdits per a aquest lloc! (x1.60)');
      return 1.6;
    }

    notes.push('Nou punt de vista o lent diferent (x1.15)');
    return 1.15;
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

    if (nextDeliveredCount >= 50) grant('emblema_bronze');
    if (nextDeliveredCount >= 100) grant('emblema_plata');
    if (nextDeliveredCount >= 200) grant('emblema_or');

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
