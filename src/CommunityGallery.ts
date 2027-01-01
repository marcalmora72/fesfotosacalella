import { buildOpenStreetMapUrl } from './CalellaLoader';
import type {
  CameraTierId,
  GeoCoord,
  LensId,
  LivingSubjectType,
  LocalPosition,
  PhotoMetadata,
  PlayerProfile,
  TimeOfDay,
  WeatherType,
} from './types';

export interface CommunityPhotoEntry {
  id: string;
  authorAlias: string;
  isOwnPhoto: boolean;
  /** Només per a fotos pròpies: pendent d'entregar a la seu o ja entregada a l'arxiu. */
  ownStatus?: 'pendent' | 'entregada';
  /** Quan s'ha fet; les fotos de mostra no en tenen. */
  timestamp?: number;
  locationName: string;
  geoCoord: GeoCoord;
  osmUrl: string;
  subjectGeoCoord?: GeoCoord;
  subjectOsmUrl?: string;
  cameraPosition?: LocalPosition;
  lens: LensId;
  cameraTier: CameraTierId;
  timeOfDay: TimeOfDay;
  weather: WeatherType;
  shutterLabel: string;
  apertureLabel: string;
  iso: number;
  isEdited: boolean;
  livingSubjects?: LivingSubjectType[];
  dataUrl: string;
  /** Versió retocada a la galeria, només per mirar-la: el que es lliura i puntua és `dataUrl`. */
  retouchUrl?: string;
  starsAvg: number;
  votesCount: number;
  myVote?: 1 | 2 | 3 | 4 | 5;
}

const VOTES_STORAGE_KEY = 'fotofilm_calella_community_votes_v1';

/** Captures del mateix joc, amb l'objectiu, l'hora i el temps de cada fitxa (blender/capture_story_photos.mjs). */
const SAMPLE_PHOTOS: Record<string, string> = {
  comm_far_capvespre: 'far',
  comm_esglesia_pluja: 'esglesia',
  comm_passeig_fira: 'passeig',
  comm_fabrica_llobet: 'fabrica',
  comm_torretes_tele: 'torretes',
};

export class CommunityGallery {
  private entries: CommunityPhotoEntry[] = [];
  private savedVotes: Record<string, 1 | 2 | 3 | 4 | 5> = {};

  constructor() {
    this.loadVotes();
    this.seedOtherPlayersPhotos();
  }

  private loadVotes(): void {
    try {
      const raw = localStorage.getItem(VOTES_STORAGE_KEY);
      if (raw) {
        this.savedVotes = JSON.parse(raw) as Record<string, 1 | 2 | 3 | 4 | 5>;
      }
    } catch {
      this.savedVotes = {};
    }
  }

  private saveVotes(): void {
    try {
      localStorage.setItem(VOTES_STORAGE_KEY, JSON.stringify(this.savedVotes));
    } catch {
      // Ignora errors de quota
    }
  }

  /** Coordenades de les fotos de mostra: les mateixes que public/data/locations.json. */
  private seedOtherPlayersPhotos(): void {
    const seeds: Omit<CommunityPhotoEntry, 'dataUrl' | 'myVote' | 'osmUrl'>[] = [
      {
        id: 'comm_far_capvespre',
        authorAlias: 'Fotògraf/a Anònim #104',
        isOwnPhoto: false,
        locationName: 'Far de Calella (Capaspre)',
        geoCoord: { lat: 41.60807, lon: 2.64642 },
        lens: '85mm',
        cameraTier: 'reflex_mirrorless',
        timeOfDay: 'capvespre',
        weather: 'assolellat',
        shutterLabel: '1/125',
        apertureLabel: 'f/4',
        iso: 200,
        isEdited: false,
        starsAvg: 4.6,
        votesCount: 14,
      },
      {
        id: 'comm_esglesia_pluja',
        authorAlias: 'Fotògraf/a Anònim #087',
        isOwnPhoto: false,
        locationName: 'Església de Santa Maria i Sant Nicolau',
        geoCoord: { lat: 41.61375, lon: 2.65833 },
        lens: '24mm',
        cameraTier: 'reflex_mirrorless',
        timeOfDay: 'nit',
        weather: 'plujos',
        shutterLabel: '1/15',
        apertureLabel: 'f/2.8',
        iso: 1600,
        isEdited: false,
        starsAvg: 4.8,
        votesCount: 21,
      },
      {
        id: 'comm_passeig_fira',
        authorAlias: 'Fotògraf/a Anònim #219',
        isOwnPhoto: false,
        locationName: 'Passeig Manuel Puigvert (La Fira)',
        geoCoord: { lat: 41.61319, lon: 2.66256 },
        lens: '50mm',
        cameraTier: 'compacta_bridge',
        timeOfDay: 'dia',
        weather: 'nuvol',
        shutterLabel: '1/250',
        apertureLabel: 'f/5.6',
        iso: 400,
        isEdited: true,
        starsAvg: 4.1,
        votesCount: 9,
      },
      {
        id: 'comm_fabrica_llobet',
        authorAlias: 'Fotògraf/a Anònim #042',
        isOwnPhoto: false,
        locationName: 'Fàbrica Llobet-Guri (Pati Interior)',
        geoCoord: { lat: 41.61761, lon: 2.66137 },
        lens: '24mm',
        cameraTier: 'mobil_basic',
        timeOfDay: 'capvespre',
        weather: 'assolellat',
        shutterLabel: '1/500',
        apertureLabel: 'f/5.6',
        iso: 100,
        isEdited: false,
        starsAvg: 3.9,
        votesCount: 7,
      },
      {
        id: 'comm_torretes_tele',
        authorAlias: 'Fotògraf/a Anònim #311',
        isOwnPhoto: false,
        locationName: 'Les Torretes de Calella',
        geoCoord: { lat: 41.60783, lon: 2.64181 },
        lens: '200mm',
        cameraTier: 'reflex_mirrorless',
        timeOfDay: 'capvespre',
        weather: 'assolellat',
        shutterLabel: '1/500',
        apertureLabel: 'f/8',
        iso: 100,
        isEdited: false,
        starsAvg: 4.4,
        votesCount: 11,
      },
    ];

    this.entries = seeds.map((s) => ({
      ...s,
      osmUrl: buildOpenStreetMapUrl(s.geoCoord.lat, s.geoCoord.lon, 18),
      dataUrl: `${import.meta.env.BASE_URL}images/arxiu/${SAMPLE_PHOTOS[s.id]}.webp`,
      myVote: this.savedVotes[s.id],
    }));
  }

  /**
   * Converteix una captura pròpia en una fitxa de galeria (conservant la geolocalització real).
   */
  ownEntryFromPhoto(photo: PhotoMetadata, ownStatus: 'pendent' | 'entregada'): CommunityPhotoEntry {
    const shutterLabel =
      photo.exposure.shutterSpeedSec >= 1
        ? `${photo.exposure.shutterSpeedSec.toFixed(0)}s`
        : `1/${Math.round(1 / photo.exposure.shutterSpeedSec)}`;

    return {
      id: photo.id,
      authorAlias: ownStatus === 'pendent' ? 'Tu' : 'Tu (Anònim a l’Arxiu)',
      isOwnPhoto: true,
      ownStatus,
      timestamp: photo.timestamp,
      locationName: photo.locationName,
      geoCoord: photo.geoCoord,
      osmUrl: photo.osmUrl,
      subjectGeoCoord: photo.subjectGeoCoord,
      subjectOsmUrl: photo.subjectOsmUrl,
      cameraPosition: photo.cameraPosition,
      lens: photo.lens,
      cameraTier: photo.cameraTier,
      timeOfDay: photo.timeOfDay,
      weather: photo.weather,
      shutterLabel,
      apertureLabel: `f/${photo.exposure.aperture}`,
      iso: photo.exposure.iso,
      isEdited: photo.isEdited && !photo.hasCleanOriginal,
      livingSubjects: photo.livingSubjects,
      dataUrl: photo.dataUrl,
      starsAvg: photo.communityStarsAvg ?? 0,
      votesCount: photo.communityVotesCount ?? 0,
      myVote: this.savedVotes[photo.id],
    };
  }

  /**
   * Publica una foto pròpia a l'arxiu anònim comunitari conservant la geolocalització real.
   */
  publishOwnPhoto(photo: PhotoMetadata): void {
    if (this.entries.some((e) => e.id === photo.id)) return;
    this.entries.unshift(this.ownEntryFromPhoto(photo, 'entregada'));
  }

  getAllEntries(): CommunityPhotoEntry[] {
    return this.entries;
  }

  getOtherPlayersEntries(): CommunityPhotoEntry[] {
    return this.entries.filter((e) => !e.isOwnPhoto);
  }

  /**
   * Puntua la fotografia d'un altre jugador (1 a 5 estrelles).
   * Atorga +2 punts de participació cívica la primera vegada que es vota cada foto.
   */
  ratePhoto(
    photoId: string,
    stars: 1 | 2 | 3 | 4 | 5,
    profile: PlayerProfile
  ): { ok: boolean; message: string; ticketsEarned: number } {
    const entry = this.entries.find((e) => e.id === photoId);
    if (!entry) return { ok: false, message: 'Fotografia no trobada.', ticketsEarned: 0 };
    if (entry.isOwnPhoto) {
      return { ok: false, message: 'No pots votar la teva pròpia fotografia.', ticketsEarned: 0 };
    }

    const alreadyVoted = entry.myVote !== undefined;
    if (alreadyVoted) {
      return { ok: false, message: 'Ja has votat aquesta fotografia.', ticketsEarned: 0 };
    }

    const nextCount = entry.votesCount + 1;
    entry.starsAvg = Number(((entry.starsAvg * entry.votesCount + stars) / nextCount).toFixed(2));
    entry.votesCount = nextCount;
    entry.myVote = stars;
    this.savedVotes[photoId] = stars;
    this.saveVotes();

    const ticketsEarned = 2;
    profile.tickets += ticketsEarned;

    return {
      ok: true,
      message: `Has puntuat "${entry.locationName}" amb ${stars}★ (+${ticketsEarned} punts de participació).`,
      ticketsEarned,
    };
  }
}
