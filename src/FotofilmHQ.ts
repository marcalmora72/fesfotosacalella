import type { BadgeId,
  CameraTierId,
  CompetitionType,
  CompositionGuide,
  LensId,
  OpticalFilterType,
  PhotoMetadata,
  PlayerProfile,
} from './types';
import { PHOTOGRAPHER_RANKS, RANK_FOR_ITEM } from './progression/ProgressionLogic';

/** Noms de les insígnies, tal com surten al resum de l'Oficina. */
export const BADGE_LABELS: Partial<Record<BadgeId, string>> = {
  emblema_bronze: 'Emblema de Bronze',
  emblema_plata: 'Emblema de Plata',
  emblema_or: "Emblema d'Or",
  mestre_fotograf: 'Mestre Fotògraf',
  ull_unic: 'Ull Únic',
  purista: 'Purista',
  mes_votat: 'Més Votat',
  cronista_nucli_antic: 'Cronista del Nucli Antic',
  especialista_modernisme: 'Especialista en Modernisme',
  vigilant_litoral_far: 'Vigilant del Litoral i del Far',
  cacador_r1: 'Caçador de l’R1',
  diploma_enquadrament: 'Diploma d’Enquadrament',
};


export interface ShopItem {
  id: string;
  kind: 'camera' | 'lens';
  targetId: CameraTierId | LensId;
  name: string;
  description: string;
  costTickets: number;
}

export interface CourseExercise {
  id: number;
  title: string;
  objective: string;
  rewardTickets: number;
  rewardSummary: string;
  unlockGuide?: CompositionGuide;
  unlockFilter?: OpticalFilterType;
  unlockCosmetic?: string;
}

export interface SocialLeagueTheme {
  id: number;
  title: string;
  rule: string;
}

export const SHOP_CATALOG: ShopItem[] = [
  {
    id: 'cam_compacta',
    kind: 'camera',
    targetId: 'compacta_bridge',
    name: 'Càmera Compacta / Bridge',
    description: 'Zoom òptic moderat i millor resposta al capvespre i dies ennuvolats.',
    costTickets: 60,
  },
  {
    id: 'cam_reflex',
    kind: 'camera',
    targetId: 'reflex_mirrorless',
    name: 'Càmera Rèflex Full Frame / Mirrorless',
    description: "Sensor full frame: triangle d'exposició complet, focus manual i millor control del desenfocament.",
    costTickets: 180,
  },
  {
    id: 'cam_reflex_43',
    kind: 'camera',
    targetId: 'reflex_4_3',
    name: 'Càmera Rèflex Micro Quatre Terços',
    description: 'Sensor 4/3: equip compacte, molta profunditat de camp i òptiques lleugeres.',
    costTickets: 210,
  },
  {
    id: 'cam_reflex_medium',
    kind: 'camera',
    targetId: 'reflex_medium_format',
    name: 'Càmera Rèflex Mig Format',
    description: 'Sensor de mig format: màxima separació de plans i detall per a arquitectura i retrat.',
    costTickets: 320,
  },
  {
    id: 'lens_12',
    kind: 'lens',
    targetId: '12mm',
    name: 'Ultra gran angular 12 mm',
    description: 'Arquitectura, interiors i carrers molt estrets.',
    costTickets: 55,
  },
  {
    id: 'lens_18',
    kind: 'lens',
    targetId: '18mm',
    name: 'Gran angular 18 mm',
    description: 'Paisatge urbà i escenes àmplies amb perspectiva natural.',
    costTickets: 65,
  },
  {
    id: 'lens_22',
    kind: 'lens',
    targetId: '22mm',
    name: 'Gran angular 22 mm',
    description: 'Una opció versàtil per a places, façanes i grups.',
    costTickets: 75,
  },
  {
    id: 'lens_45',
    kind: 'lens',
    targetId: '45mm',
    name: 'Objectiu normal 45 mm',
    description: 'Perspectiva equilibrada per a reportatge i carrer.',
    costTickets: 70,
  },
  {
    id: 'lens_55',
    kind: 'lens',
    targetId: '55mm',
    name: 'Objectiu normal 55 mm',
    description: 'Retrat ambiental i detalls amb compressió suau.',
    costTickets: 80,
  },
  {
    id: 'lens_85',
    kind: 'lens',
    targetId: '85mm',
    name: 'Objectiu Retrat 85 mm',
    description: 'Desenfocament de fons (bokeh) i nota màxima en retrats i models.',
    costTickets: 95,
  },
  {
    id: 'lens_200',
    kind: 'lens',
    targetId: '200mm',
    name: 'Teleobjectiu 200 mm',
    description: 'Detalls arquitectònics elevats i marcatge des de Les Torretes o el Far.',
    costTickets: 140,
  },
];

export const COURSE_EXERCISES: CourseExercise[] = [
  {
    id: 1,
    title: 'Director/a de Cine',
    objective: 'Explica una història visual amb metàfores en un màxim de 15 fotos.',
    rewardTickets: 20,
    rewardSummary: '+20 punts i Filtre UV Protector',
    unlockFilter: 'uv_protector',
  },
  {
    id: 2,
    title: 'Horitzontal 0 – Vertical 1',
    objective: 'Compara un mateix motiu en format horitzontal i vertical.',
    rewardTickets: 20,
    rewardSummary: '+20 punts i Gorra Foto-Film',
    unlockCosmetic: 'gorra',
  },
  {
    id: 3,
    title: 'Fotògraf/a Inclòs/a',
    objective: 'Incorpora el teu personatge dins l’escena deixant aire de mirada.',
    rewardTickets: 25,
    rewardSummary: '+25 punts i Anell Vermell Pro',
    unlockCosmetic: 'vermell',
  },
  {
    id: 4,
    title: 'Dia de Neteja',
    objective: 'Elimina elements secundaris fins a deixar només el subjecte.',
    rewardTickets: 25,
    rewardSummary: '+25 punts i Acabat Plata Retro',
    unlockCosmetic: 'plata_retro',
  },
  {
    id: 5,
    title: 'Per Damunt i Per Sota',
    objective: 'Fes preses picades i contrapicades trencant l’altura dels ulls.',
    rewardTickets: 30,
    rewardSummary: '+30 punts i Guia d’Horitzó al visor',
    unlockGuide: 'horizon',
  },
  {
    id: 6,
    title: 'Sessió amb 3 Objectes',
    objective: 'Aplica la regla dels imparells amb 3 elements similars.',
    rewardTickets: 25,
    rewardSummary: '+25 punts i Ulleres de Sol',
    unlockCosmetic: 'ulleres_sol',
  },
  {
    id: 7,
    title: 'Equilibrant l’Escena',
    objective: 'Equilibra un subjecte principal amb un element secundari llunyà.',
    rewardTickets: 30,
    rewardSummary: '+30 punts i Para-sol de pètals',
    unlockCosmetic: 'para_sol',
  },
  {
    id: 8,
    title: 'Cropping (Re-enquadrament)',
    objective: 'Prova diferents relacions d’aspecte (1:1, 3:2, 16:9) al laboratori.',
    rewardTickets: 30,
    rewardSummary: '+30 punts i Filtre Polaritzador (CPL)',
    unlockFilter: 'polaritzador_cpl',
  },
  {
    id: 9,
    title: 'Punts d’Interès Enfrontats',
    objective: 'Aplica regla dels terços, simetria dinàmica o proporció àuria.',
    rewardTickets: 35,
    rewardSummary: '+35 punts i Guia Proporció Àuria',
    unlockGuide: 'golden',
  },
  {
    id: 10,
    title: 'Emmarca Escenes',
    objective: 'Fes servir arcs, portes o branques del Parc Dalmau com a marc natural.',
    rewardTickets: 30,
    rewardSummary: '+30 punts i Boina Clàssica',
    unlockCosmetic: 'boina',
  },
  {
    id: 11,
    title: 'Omple l’Enquadrament',
    objective: 'Apropa’t o fes zoom per omplir tot el marc amb textures o detalls.',
    rewardTickets: 30,
    rewardSummary: '+30 punts i Anell Daurat',
    unlockCosmetic: 'daurat',
  },
  {
    id: 12,
    title: 'Afegeix Profunditat',
    objective: 'Inclou un primer terme davant del fons per donar volum 3D.',
    rewardTickets: 35,
    rewardSummary: '+35 punts i Filtre ND (Densitat Neutra)',
    unlockFilter: 'nd_densitat_neutra',
  },
  {
    id: 13,
    title: 'A la Recerca de l’Horitzó',
    objective: 'Situa l’horitzó del mar al centre, terç inferior i terç superior.',
    rewardTickets: 35,
    rewardSummary: '+35 punts i Anell Blau Mar',
    unlockCosmetic: 'blau_mar',
  },
  {
    id: 14,
    title: 'Línies Principals',
    objective: 'Guia la mirada amb baranes, voreres o carrers cap a un punt fort.',
    rewardTickets: 35,
    rewardSummary: '+35 punts i Trípode plegat',
    unlockCosmetic: 'tripode_plegat',
  },
  {
    id: 15,
    title: 'El Repte Minimalista',
    objective: 'Fotografia un motiu deixant almenys un 70% d’espai negatiu.',
    rewardTickets: 40,
    rewardSummary: '+40 punts i Filtre Difusor Cinematogràfic',
    unlockFilter: 'difusor_cinematografic',
  },
  {
    id: 16,
    title: 'Tensió Dinàmica',
    objective: 'Cerca diagonals i triangles estructurals per transmetre moviment.',
    rewardTickets: 50,
    rewardSummary: '+50 punts, Simetria Dinàmica i Diploma d’Enquadrament',
    unlockGuide: 'dynamic_symmetry',
  },
];

export const SOCIAL_LEAGUE_THEMES: SocialLeagueTheme[] = [
  { id: 1, title: 'Accés restringit', rule: 'Només mode manual o un únic objectiu fix (50 mm) en un sol carrer.' },
  { id: 2, title: 'La dotzena del forner', rule: '13 fotografies diferents des d’un punt fix sense moure els peus.' },
  { id: 3, title: 'Deu estranys', rule: '10 retrats de vianants desconeguts en espais concorreguts.' },
  { id: 4, title: 'Deu per una', rule: '10 composicions completament diferents d’un mateix monument.' },
  { id: 5, title: 'Imitant que és gerundi', rule: 'Recrea una postal històrica de l’arxiu amb la mateixa llum i angle.' },
  { id: 6, title: 'Autoinclou-te', rule: 'Integra el teu personatge mitjançant reflexos, ombres o temporitzador.' },
  { id: 7, title: 'Sopa de lletres', rule: 'Captura formes arquitectòniques o rètols que dibuixin lletres.' },
  { id: 8, title: 'Fotopopurri', rule: 'Tema a l’atzar: reflex, ombra, tren R1, desenfocament o arbre.' },
  { id: 9, title: 'Pel·lícula virtual', rule: 'Sortida amb carret limitat de 24 o 36 disparos sense esborrar captures.' },
];

export interface CompetitionInfo {
  id: CompetitionType;
  name: string;
  membersOnly: boolean;
  venue: string;
}

export const COMPETITIONS: CompetitionInfo[] = [
  { id: 'arxiu_general', name: 'Arxiu General', membersOnly: false, venue: 'Fàbrica Llobet-Guri (Seu Foto-Film)' },
  { id: 'lliga_forania', name: 'Lliga Forània', membersOnly: false, venue: 'Oberta (Socis i No Socis)' },
  { id: 'concurs_carpinell', name: 'Concurs Carpinell', membersOnly: false, venue: 'Patrimoni i detall urbà' },
  { id: 'concurs_torretes', name: 'Concurs Torretes', membersOnly: false, venue: 'Litoral, Far i miradors' },
  { id: 'la_fira', name: 'La Fira (Exposició al carrer)', membersOnly: false, venue: 'Passeig Manuel Puigvert' },
  { id: 'festimatge', name: 'El Festimatge (Mega Exposició)', membersOnly: false, venue: 'Interior Fàbrica Llobet-Guri' },
  { id: 'lliga_social', name: 'Lliga Social', membersOnly: true, venue: 'Exclusiva Socis (9 temes obligats)' },
];

export class FotofilmHQ {
  toggleMembership(profile: PlayerProfile): boolean {
    profile.isMember = !profile.isMember;
    return profile.isMember;
  }

  buyItem(itemId: string, profile: PlayerProfile): { ok: boolean; message: string } {
    const item = SHOP_CATALOG.find((i) => i.id === itemId);
    if (!item) return { ok: false, message: 'Article no trobat.' };
    const neededRank = RANK_FOR_ITEM[item.id] ?? 0;
    const owned = item.kind === 'camera' ? profile.unlockedCameras.includes(item.targetId as CameraTierId) : profile.unlockedLenses.includes(item.targetId as LensId);
    if (!owned && profile.photographerRank < neededRank) {
      return { ok: false, message: `Cal el rang ${PHOTOGRAPHER_RANKS[neededRank].name}.` };
    }

    if (item.kind === 'camera') {
      const camId = item.targetId as CameraTierId;
      if (profile.unlockedCameras.includes(camId)) {
        return { ok: false, message: 'Ja tens aquesta càmera.' };
      }
      if (profile.tickets < item.costTickets) {
        return { ok: false, message: `Et falten ${item.costTickets - profile.tickets} punts.` };
      }
      profile.tickets -= item.costTickets;
      profile.unlockedCameras.push(camId);
      return { ok: true, message: `Has desbloquejat: ${item.name}!` };
    }

    const lensId = item.targetId as LensId;
    if (profile.unlockedLenses.includes(lensId)) {
      return { ok: false, message: 'Ja tens aquest objectiu.' };
    }
    if (profile.tickets < item.costTickets) {
      return { ok: false, message: `Et falten ${item.costTickets - profile.tickets} punts.` };
    }
    profile.tickets -= item.costTickets;
    profile.unlockedLenses.push(lensId);
    return { ok: true, message: `Has desbloquejat: ${item.name}!` };
  }

  completeCourseExercise(
    exerciseId: number,
    profile: PlayerProfile,
    /** Fotos reals que validen la pràctica: sense cap, no es cobra. */
    proofPhotoIds: readonly string[] | null
  ): { ok: boolean; message: string } {
    const ex = COURSE_EXERCISES.find((e) => e.id === exerciseId);
    if (!ex) return { ok: false, message: 'Pràctica no trobada.' };
    if (profile.completedCourseExercises.includes(exerciseId)) {
      return { ok: false, message: 'Aquesta pràctica ja està completada.' };
    }
    if (!proofPhotoIds?.length) {
      return { ok: false, message: 'Encara falta alguna foto per validar aquesta pràctica.' };
    }

    profile.completedCourseExercises.push(exerciseId);
    profile.tickets += ex.rewardTickets;

    if (ex.unlockGuide && !profile.unlockedGuides.includes(ex.unlockGuide)) {
      profile.unlockedGuides.push(ex.unlockGuide);
    }
    if (ex.unlockFilter && !profile.unlockedCosmetics.includes(ex.unlockFilter)) {
      profile.unlockedCosmetics.push(ex.unlockFilter);
    }
    if (ex.unlockCosmetic && !profile.unlockedCosmetics.includes(ex.unlockCosmetic)) {
      profile.unlockedCosmetics.push(ex.unlockCosmetic);
    }
    if (
      profile.completedCourseExercises.length === COURSE_EXERCISES.length &&
      !profile.badges.includes('diploma_enquadrament')
    ) {
      profile.badges.push('diploma_enquadrament');
    }

    return {
      ok: true,
      message: `🏆 Repte #${ex.id} (${ex.title}) premiat! Has obtingut ${ex.rewardSummary}.`,
    };
  }

  /**
   * Votació anònima de la comunitat (1 a 5 estrelles) que revaloritza els punts de la foto.
   */
  voteAnonymousPhoto(photo: PhotoMetadata, stars: 1 | 2 | 3 | 4 | 5): number {
    const prevCount = photo.communityVotesCount ?? 0;
    const prevAvg = photo.communityStarsAvg ?? 0;
    const nextCount = prevCount + 1;
    const nextAvg = (prevAvg * prevCount + stars) / nextCount;

    photo.communityVotesCount = nextCount;
    photo.communityStarsAvg = Number(nextAvg.toFixed(2));

    return stars >= 4 ? Math.round(stars * 2) : 0;
  }
}
