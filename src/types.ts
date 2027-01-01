import type { PhotoFilterId } from './PhotoLabSettings';
import type { NatureSighting, SceneryId } from './nature/NatureLogic';
import type { SpeciesId } from './nature/species';

export type CircuitId = 'nucli_antic' | 'modernisme_cultura' | 'litoral_natura' | 'memoria_democratica';

export type LensId = '12mm' | '18mm' | '22mm' | '24mm' | '45mm' | '50mm' | '55mm' | '85mm' | '200mm';

export type CameraTierId = 'mobil_basic' | 'compacta_bridge' | 'reflex_mirrorless' | 'reflex_4_3' | 'reflex_medium_format';

export type CameraViewMode = 'third_person' | 'first_person';

export type SeasonType = 'primavera' | 'estiu' | 'tardor' | 'hivern';

export type TimeOfDay = 'dia' | 'capvespre' | 'nit';

export type WeatherType =
  | 'assolellat'
  | 'nuvol'
  | 'plujos'
  | 'temporal_llevant'
  | 'boira_matinal';

export type QualityPreset = 'normal' | 'low-poly';

export type PersonCategory = 'cap' | 'gent_fons' | 'grup' | 'model_retrat';

export type LivingSubjectType =
  | 'aus'
  | 'animals_marins'
  | 'cursa_ciclista'
  | 'triatlo'
  | 'esports_platja'
  | 'sardanes'
  | 'geganters'
  | 'rua_carnaval'
  | 'focs_artificials'
  | 'tirada_xarxa';

export type ExhibitionType = 'la_fira' | 'festimatge' | null;

export type CompositionGuide = 'none' | 'thirds' | 'golden' | 'dynamic_symmetry' | 'horizon';

export type HairStyle = 'curt' | 'llarg' | 'recollit' | 'rapat' | 'cua' | 'trena';

export type HatStyle =
  | 'cap'
  | 'gorra'
  | 'gorra_girada'
  | 'gorra_bicolor'
  | 'gorra_plana'
  | 'beanie'
  | 'barret_sol'
  | 'boina'
  | 'caputxa';

export type TopStyle = 'explorador' | 'armilla' | 'parca' | 'jaqueta' | 'dessuadora';

export type BagStyle = 'trekking' | 'bandolera' | 'sac' | 'cap';

export type PantsStyle = 'cargo' | 'curts' | 'llargs';

export type ShoeStyle = 'botes' | 'vambes';


export type GlassesStyle = 'cap' | 'ulleres_vista' | 'ulleres_sol';

export type AvatarPose = 'neutre' | 'somriure' | 'pensatiu' | 'salutacio' | 'camera_a_punt';

export type CharacterGender = 'masculi' | 'femeni' | 'neutre';

export type CameraFinish =
  | 'negre_classic'
  | 'plata_retro'
  | 'titani_pro'
  | 'edicio_festimatge';

/** Tres llocs diferents de la càmera: es poden portar alhora. */
export type LensHood = 'cap' | 'para_sol';
export type CameraAccessory = 'cap' | 'flash_extern';
export type CameraSupport = 'cap' | 'tripode_plegat';

export type OpticalFilterType =
  | 'cap'
  | 'uv_protector'
  | 'polaritzador_cpl'
  | 'nd_densitat_neutra'
  | 'difusor_cinematografic';

export type LensRingColor = 'negre_mate' | 'daurat' | 'vermell' | 'blau_mar';

export interface CharacterCustomization {
  photographerName: string;
  gender: CharacterGender;
  skinTone: string;
  hairStyle: HairStyle;
  hairColor: string;
  topStyle: TopStyle;
  jacketColor: string;
  shirtColor: string;
  pantsStyle: PantsStyle;
  pantsColor: string;
  shoes: ShoeStyle;
  shoeColor: string;
  hat: HatStyle;
  hatColor: string;
  glasses: GlassesStyle;
  bag: BagStyle;
  backpackColor: string;
  strapColor: string;
  pose: AvatarPose;
}

export interface GearCustomization {
  cameraFinish: CameraFinish;
  gripColor: string;
  /** Boca de l'objectiu. */
  hood: LensHood;
  /** Sabata superior. */
  accessory: CameraAccessory;
  /** Rosca de la base. */
  support: CameraSupport;
  opticalFilter: OpticalFilterType;
  lensRing: LensRingColor;
  reticleColor: string;
}

export type CompetitionType =
  | 'arxiu_general'
  | 'lliga_forania'
  | 'concurs_carpinell'
  | 'concurs_torretes'
  | 'la_fira'
  | 'festimatge'
  | 'lliga_social';

export type BadgeId =
  | 'emblema_bronze'
  | 'emblema_plata'
  | 'emblema_or'
  | 'mestre_fotograf'
  | 'ull_unic'
  | 'purista'
  | 'mes_votat'
  | 'cronista_nucli_antic'
  | 'especialista_modernisme'
  | 'vigilant_litoral_far'
  | 'cacador_r1'
  | 'diploma_enquadrament'
  | 'observador_natura'
  | 'cronista_esportiu'
  | 'cultura_popular'
  | 'mestre_focs'
  | 'sortida_en_grup'
  | 'foto_de_grup'
  | 'retratista';

export interface GeoCoord {
  lat: number;
  lon: number;
}

export interface LocalPosition {
  x: number;
  y: number;
  z: number;
}

export interface PlayableBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface CalellaLocation {
  id: string;
  name: string;
  circuit: CircuitId;
  address: string;
  lat: number;
  lon: number;
  /** Punt interior de l'edifici (p. ex. sales del Festimatge) quan lat/lon marquen l'entrada exterior. */
  interiorLat?: number;
  interiorLon?: number;
  /**
   * Punt d'inici de la partida (només la seu): on apareix el jugador i cap a on mira.
   * Coordenades WGS84 tretes d'OSM; vegeu `source`.
   */
  spawn?: {
    lat: number;
    lon: number;
    faceLat?: number;
    faceLon?: number;
    /** Gir extra (graus) de la vista inicial respecte de la bisectriu Policia–entrada. */
    faceYawOffsetDeg?: number;
    source?: string;
  };
  elevationM: number;
  /**
   * Radi d'arribada (m) al voltant del punt: les localitzacions són edificis, així que cal
   * comptar que hi has arribat quan ets al carrer o la plaça de davant la façana.
   * És un paràmetre de joc (no una dada geogràfica). Si falta, vegeu world/ArrivalZones.ts.
   */
  arrivalRadiusM?: number;
  /**
   * Radi (m) que recupera el color amb una foto del lloc. Si falta, surt del radi d'arribada.
   * Cal quan hi ha molts llocs junts, com al Parc Dalmau: cadascun ha de tornar el color al seu racó.
   */
  revealRadiusM?: number;
  style: string;
  era: string;
  difficulty: 1 | 2 | 3 | 4 | 5;
  isHeroAsset: boolean;
  /**
   * Plantes de calella_heroes.json que són el lloc mateix. Cal quan el punt queda a l'aire lliure
   * entre dues construccions (Les Torretes) o a la vorera de davant (Orfeó): així el mateix edifici
   * no compta com a obstacle.
   */
  ownFootprints?: string[];
  /** Altres punts del mateix lloc que també compten a la foto, si és massa gran per a un de sol. */
  photoPoints?: { lat: number; lon: number }[];
  isHQ: boolean;
  exhibitionType: ExhibitionType;
  recommendedLenses: LensId[];
  recommendedLight: TimeOfDay[];
  recommendedWeather: WeatherType[];
  specialEvents: string[];
  photoTips: string;
  /** Fitxa històrica del Quadern: s'obre amb una foto del lloc o, amb `missionId`, en completar la missió. */
  history?: { facts: string[]; missionId?: string };
  /** Fonts de la localització i de les coordenades (notícia oficial, fitxa DIBA, node OSM...). */
  sources?: string[];
}

export interface LocationsCatalog {
  metadata: {
    project: string;
    version: string;
    origin: {
      name: string;
      lat: number;
      lon: number;
    };
    playableBoundsMeters: PlayableBounds;
    attribution: string[];
  };
  circuits: {
    id: CircuitId;
    name: string;
    badge: string;
  }[];
  locations: CalellaLocation[];
}

export interface ExposureSettings {
  shutterSpeedSec: number; // e.g. 1/2000 = 0.0005 up to 6.0
  aperture: number; // e.g. 2.8, 5.6, 11
  iso: number; // e.g. 100, 400, 1600, 3200
  focusDistanceM: number;
}

/** Mesures preses en disparar, per valorar l'enquadrament i la llum de la foto. */
export interface PhotoQualityReading {
  /** Passos (EV) de més o de menys respecte de l'exposició correcta. */
  meterEv: number;
  /** Posició del motiu dins del quadre: 0 = centre, ±1 = vora. Null si no hi ha cap lloc conegut. */
  subjectX: number | null;
  subjectY: number | null;
  inFocus: boolean;
}

/** Mesures de composició preses en disparar: les fan servir les pràctiques del curs. */
export interface CompositionReading {
  /** Inclinació de la càmera: positiva mirant amunt. */
  pitchDeg: number;
  /** Alçada dels ulls sobre el terra. */
  eyeHeightM: number;
  /** Alçada de l'horitzó dins del quadre (-1 a baix, 1 a dalt). Null si no hi surt. */
  horizonY: number | null;
  /**
   * Graella de 5×5 distàncies (m) dins del quadre, de dalt a baix i d'esquerra a dreta.
   * Positiva = objecte, negativa = terra, 0 = cel o fora d'abast.
   */
  cells: number[];
}

/** Habilitats que ja tenen efecte al joc. */
export type SkillId = 'ull_fotograf' | 'pols_ferm' | 'hora_daurada' | 'arxiver' | 'ciclista';

/** Poses del protagonista al selfie (src/selfie/SelfieMode.ts). */
export type SelfiePoseId = 'somriure' | 'saludar' | 'aplaudir' | 'assenyalar';

export interface PhotoMetadata {
  id: string;
  dataUrl: string;
  timestamp: number;
  locationId: string | null;
  locationName: string;
  /** Posició real WGS84 des d'on s'ha fet la foto (com el GPS de l'EXIF). */
  geoCoord: GeoCoord;
  /** Enllaç d'OpenStreetMap a la posició des d'on s'ha fet la foto. */
  osmUrl: string;
  /** Posició real WGS84 del motiu fotografiat (monument apuntat o punt on mira el visor). */
  subjectGeoCoord?: GeoCoord;
  /** Enllaç d'OpenStreetMap al motiu fotografiat. */
  subjectOsmUrl?: string;
  cameraPosition: LocalPosition;
  cameraRotationY: number;
  cameraTier: CameraTierId;
  lens: LensId;
  exposure: ExposureSettings;
  season: SeasonType;
  timeOfDay: TimeOfDay;
  weather: WeatherType;
  isEdited: boolean; // false = Original (higher ticket value), true = Retocada
  /** Filtre de color amb què s'ha fet, si en porta. */
  labFilter?: PhotoFilterId;
  /** `dataUrl` no porta el filtre de color: la versió filtrada és una còpia a Favorites (RetouchStore). */
  hasCleanOriginal?: boolean;
  personCategory: PersonCategory;
  /** Feta a algú: compta per a la popularitat (progression/Popularity.ts). */
  ofPeople?: boolean;
  /** Autoretrat: la posa i on surt la cara dins del quadre (0 = centre, ±1 = vora). */
  selfie?: { pose: SelfiePoseId; faceX: number };
  livingSubjects?: LivingSubjectType[];
  /** Arbres i ocells que s'hi veuen. */
  nature?: NatureSighting[];
  scenery?: SceneryId[];
  /** Espècie que és el motiu de la foto, quan no ho és cap monument. */
  natureSubject?: SpeciesId;
  groupMemberCount?: number;
  isGroupPhoto?: boolean;
  groupCompanionAliases?: string[];
  opticalFilter?: OpticalFilterType;
  cameraFinish?: CameraFinish;
  competition?: CompetitionType;
  /** Què passava en disparar: el tren i el feix del Far compten pel moment de la foto, no de l'entrega. */
  moment?: { isTrainPassing: boolean; isLighthouseBeamVisible: boolean };
  courseExerciseId?: number;
  /** Les fotos antigues no en tenen. */
  quality?: PhotoQualityReading;
  composition?: CompositionReading;
  ticketValue: number;
  communityStarsAvg?: number;
  communityVotesCount?: number;
}

/** Lloc que ocupa un vehicle: patinet i monopatí comparteixen mode, i les dues bicis també. */
export type VehicleFamily = 'patinet' | 'bici';
export type VehicleWheels = 'estandard' | 'urbanes' | 'lleugeres';

/** Personalització d'un vehicle: model, rodes i color. */
export interface VehicleSetup {
  model: 'monopati' | 'patinet_urba' | 'bici_passeig' | 'bici_carretera';
  wheels: VehicleWheels;
  color: string;
}

export interface PlayerProfile {
  isMember: boolean; // Carnet de soci de Fotofilm Calella
  tickets: number;
  deliveredPhotosCount: number;
  unlockedCameras: CameraTierId[];
  unlockedLenses: LensId[];
  unlockedGuides: CompositionGuide[];
  unlockedCosmetics: string[];
  badges: BadgeId[];
  completedCourseExercises: number[];
  /** Nivell de cada habilitat (0 a 5). */
  skills: Record<SkillId, number>;
  godModeUnlocked: boolean;
  character: CharacterCustomization;
  gear: GearCustomization;
  /** Rang de Fotògraf assolit (0 = Aprenent … 4 = Mestre de Calella). No baixa mai. */
  photographerRank: number;
  /** Vehicle que es porta a cada mode. */
  vehicles: Record<VehicleFamily, VehicleSetup>;
  /** Viatges del Carrilet que queden al bitllet. */
  carriletTrips: number;
}
