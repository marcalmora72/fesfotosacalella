import * as THREE from 'three';
import type { CalellaLoader } from './CalellaLoader';
import { badgeInfo } from './progression/Badges';
import type { BadgeId, CalellaLocation, PhotoMetadata, PlayerProfile } from './types';
import type { PhotoEvaluator, EvaluationResult } from './PhotoEvaluator';
import type { NpcCrowdSystem } from './NpcCrowdSystem';
import type { ExhibitionsManager } from './ExhibitionsManager';
import type { AlbumView } from './AlbumView';
import type { ArchiveHistory } from './ArchiveHistory';

export const OFFICE_INTERACTION_RADIUS_M = 45;

export interface OfficeStatus {
  hqLocation: CalellaLocation | null;
  distanceToOfficeM: number;
  isAtOffice: boolean;
  emailUnlocked: boolean;
  pendingCount: number;
  canDeliverNow: boolean;
}

export interface DeliveryBatchResult {
  ok: boolean;
  method: 'presencial' | 'email';
  message: string;
  deliveredCount: number;
  totalTicketsEarned: number;
  newlyUnlockedBadges: BadgeId[];
  results: EvaluationResult[];
}

/**
 * Gestiona l'Associació FFC (Foto-Film Calella) (Fàbrica Llobet-Guri):
 * - Les fotos capturades s'acumulen a la safata pendent fins que s'entreguen.
 * - Sense emblemes (0 medalles): cal anar físicament a l'entitat per entregar-les.
 * - Amb 1 o més emblemes desbloquejats: s'activa l'enviament directe per Email des de qualsevol punt de Calella.
 */
export class FotofilmOffice {
  private readonly loader: CalellaLoader;
  private readonly pendingPhotos: PhotoMetadata[] = [];
  private hqPosition: THREE.Vector3 | null = null;
  private hqLocation: CalellaLocation | null = null;

  constructor(loader: CalellaLoader) {
    this.loader = loader;
    this.resolveHqLocation();
  }

  private resolveHqLocation(): void {
    const locations = this.loader.getLocations();
    const hq = locations.find((l) => l.isHQ) ?? locations.find((l) => l.id === 'fabrica_llobet_guri') ?? null;
    this.hqLocation = hq;
    if (hq) {
      const local = this.loader.latLonToLocal(hq.lat, hq.lon, hq.elevationM);
      this.hqPosition = new THREE.Vector3(local.x, local.y, local.z);
    }
  }

  addPendingPhoto(photo: PhotoMetadata): void {
    this.pendingPhotos.unshift(photo);
  }

  getPendingPhotos(): PhotoMetadata[] {
    return this.pendingPhotos;
  }

  removePendingPhoto(photoId: string): boolean {
    const idx = this.pendingPhotos.findIndex((p) => p.id === photoId);
    if (idx === -1) return false;
    this.pendingPhotos.splice(idx, 1);
    return true;
  }

  isEmailDeliveryUnlocked(profile: PlayerProfile): boolean {
    return profile.badges.length >= 1;
  }

  getStatus(playerPos: THREE.Vector3, profile: PlayerProfile): OfficeStatus {
    if (!this.hqPosition) {
      this.resolveHqLocation();
    }

    let distanceToOfficeM = 0;
    if (this.hqPosition) {
      const dx = playerPos.x - this.hqPosition.x;
      const dz = playerPos.z - this.hqPosition.z;
      distanceToOfficeM = Math.round(Math.hypot(dx, dz));
    }

    const isAtOffice = distanceToOfficeM <= OFFICE_INTERACTION_RADIUS_M;
    const emailUnlocked = this.isEmailDeliveryUnlocked(profile);
    const pendingCount = this.pendingPhotos.length;

    return {
      hqLocation: this.hqLocation,
      distanceToOfficeM,
      isAtOffice,
      emailUnlocked,
      pendingCount,
      canDeliverNow: pendingCount > 0 && (isAtOffice || emailUnlocked),
    };
  }

  /**
   * Entrega les fotos triades al taulell de l'Associació FFC (presencial) o per Email (si té >= 1 emblema).
   */
  deliverPendingPhotos(
    method: 'presencial' | 'email',
    playerPos: THREE.Vector3,
    profile: PlayerProfile,
    archive: ArchiveHistory,
    evaluator: PhotoEvaluator,
    npcCrowd: NpcCrowdSystem,
    exhibitions: ExhibitionsManager,
    album: AlbumView,
    envContext: { isTrainPassing: boolean; isLighthouseBeamVisible: boolean },
    /** Fotos triades per entregar; la resta continuen pendents. */
    selectedIds: ReadonlySet<string>
  ): DeliveryBatchResult {
    const batch = this.pendingPhotos.filter((p) => selectedIds.has(p.id)).reverse();
    if (batch.length === 0) {
      return {
        ok: false,
        method,
        message: 'No has triat cap fotografia per entregar.',
        deliveredCount: 0,
        totalTicketsEarned: 0,
        newlyUnlockedBadges: [],
        results: [],
      };
    }

    const status = this.getStatus(playerPos, profile);

    if (method === 'presencial' && !status.isAtOffice) {
      return {
        ok: false,
        method,
        message: `Has d’anar a l’Associació FFC (Fàbrica Llobet-Guri, a ${status.distanceToOfficeM} m) per entregar les fotos presencialment.`,
        deliveredCount: 0,
        totalTicketsEarned: 0,
        newlyUnlockedBadges: [],
        results: [],
      };
    }

    if (method === 'email' && !status.emailUnlocked) {
      return {
        ok: false,
        method,
        message: 'Necessites almenys 1 emblema desbloquejat per enviar les fotografies per Email.',
        deliveredCount: 0,
        totalTicketsEarned: 0,
        newlyUnlockedBadges: [],
        results: [],
      };
    }

    const locations = this.loader.getLocations();
    for (const p of batch) this.removePendingPhoto(p.id);

    let totalTicketsEarned = 0;
    const newlyUnlockedBadges: BadgeId[] = [];
    const results: EvaluationResult[] = [];

    for (const photo of batch) {
      const loc = locations.find((l) => l.id === photo.locationId) ?? null;
      const evalResult = evaluator.evaluateAndArchive(photo, loc, archive, profile, photo.moment ?? envContext);
      photo.ticketValue = evalResult.ticketsEarned;
      // Fora de tema: va a l'Arxiu com qualsevol altra, sense exposar-se enlloc
      if (!evalResult.countsForCompetition) photo.competition = 'arxiu_general';
      totalTicketsEarned += evalResult.ticketsEarned;

      for (const b of evalResult.newlyUnlockedBadges) {
        if (!newlyUnlockedBadges.includes(b)) {
          newlyUnlockedBadges.push(b);
        }
      }

      album.addPhoto(photo);
      npcCrowd.reactToPublishedPhoto(photo);
      exhibitions.publishToExhibition(photo);
      results.push(evalResult);
    }

    const methodLabel = method === 'email' ? 'per Email' : 'al taulell de l’Associació FFC';
    const badgeNotice =
      newlyUnlockedBadges.length > 0
        ? ` 🏅 Medalla nova: ${newlyUnlockedBadges.flatMap((b) => badgeInfo(b)?.name ?? []).join(', ')}!`
        : '';

    return {
      ok: true,
      method,
      message: `${batch.length === 1 ? 'Entregada 1 foto' : `Entregades ${batch.length} fotos`} ${methodLabel}: +${totalTicketsEarned} punts!${badgeNotice}`,
      deliveredCount: batch.length,
      totalTicketsEarned,
      newlyUnlockedBadges,
      results,
    };
  }
}
