import { APERTURE_STOPS, ISO_VALUES, SHUTTER_SPEEDS_SEC } from '../CameraSystem';
import { CAMERA_ACCESSORIES, CAMERA_SUPPORTS, LENS_HOODS, OPTICAL_FILTERS, type CosmeticOption } from '../CustomizationManager';
import { COURSE_EXERCISES, SHOP_CATALOG, type ShopItem } from '../FotofilmHQ';
import { storageSpec } from '../missions/CameraStorage';
import { PHOTOGRAPHER_RANKS, RANK_FOR_ITEM } from '../progression/ProgressionLogic';
import type { CameraTierId, PlayerProfile } from '../types';

/**
 * Dades de presentació de la botiga de la Fàbrica Llobet-Guri (dossier-botiga-seu-rdr2.md §4.2).
 * Lògica pura: no toca el DOM ni Three.js. La compra real la fan FotofilmHQ.buyItem i
 * CustomizationManager.unlockOrEquipOption.
 */

/** Estat d'una peça respecte al perfil: segell «Ja el tens», «Disponible» o «Et falten X punts». */
export type ShopItemStatus =
  | { kind: 'owned' }
  | { kind: 'available' }
  | { kind: 'missing'; missingTickets: number }
  /** Cal un Rang de Fotògraf més alt per comprar-la. */
  | { kind: 'locked'; rankName: string };

export type IllustrationId = 'mobil' | 'compacta' | 'reflex' | 'micro' | 'mig_format' | 'lens85' | 'tele200' | 'filtre' | 'accessori';

/** Fitxa d'equipament (càmera o objectiu) tal com surt al catàleg i a les vitrines. */
export interface EquipmentSheet {
  item: ShopItem;
  typeLabel: string;
  illustration: IllustrationId;
  /** Text curt per al rètol de la vitrina. */
  tagline: string;
  /** Què desbloqueja, en termes de joc (evita l'opacitat de RDR2). */
  unlocks: string[];
  /** Comparativa amb l'equip que el jugador ja té. */
  comparison: string;
}

function formatShutter(sec: number): string {
  return sec >= 1 ? `${sec} s` : `1/${Math.round(1 / sec)}`;
}

const FASTEST = formatShutter(SHUTTER_SPEEDS_SEC[0]);
const SLOWEST = formatShutter(SHUTTER_SPEEDS_SEC[SHUTTER_SPEEDS_SEC.length - 1]);
const F_MIN = `f/${APERTURE_STOPS[0]}`;
const F_MAX = `f/${APERTURE_STOPS[APERTURE_STOPS.length - 1]}`;
const ISO_RANGE = `ISO ${ISO_VALUES[0]}–${ISO_VALUES[ISO_VALUES.length - 1]}`;

const EXTRA: Record<string, Omit<EquipmentSheet, 'item'>> = {
  cam_mobil: {
    typeLabel: 'Càmera de sèrie',
    illustration: 'mobil',
    tagline: 'La càmera amb què comences',
    unlocks: ['Zoom digital i exposició automàtica', 'És la càmera amb què es fan els selfies'],
    comparison: 'De nit i amb pluja fa soroll: és on més es nota passar a una altra càmera.',
  },
  cam_compacta: {
    typeLabel: 'Càmera',
    illustration: 'compacta',
    tagline: 'Zoom òptic · Compensació d’exposició',
    unlocks: [
      'Zoom òptic moderat (sense pèrdua de nitidesa)',
      'Compensació d’exposició i obturació esglaonada',
      'Millor resposta al capvespre i en dies ennuvolats',
    ],
    comparison: 'Respecte al mòbil bàsic: menys soroll i control de l’exposició.',
  },
  cam_reflex: {
    typeLabel: 'Rèflex · Full frame',
    illustration: 'reflex',
    tagline: 'Full frame · Triangle d’exposició complet',
    unlocks: [
      `Obturació de ${FASTEST} a ${SLOWEST}`,
      `Obertura ${F_MIN} – ${F_MAX} i ${ISO_RANGE}`,
      'Enfocament manual i desenfocament de camp realista',
    ],
    comparison: 'La rèflex de referència: sensor full frame i control complet.',
  },
  cam_reflex_43: {
    typeLabel: 'Rèflex · Micro quatre terços',
    illustration: 'micro',
    tagline: 'Sensor 4/3 · Lleugera · Gran profunditat de camp',
    unlocks: [
      `Obturació de ${FASTEST} a ${SLOWEST}`,
      `Obertura ${F_MIN} – ${F_MAX} i ${ISO_RANGE}`,
      'Factor de retall jugable: els objectius tanquen més l’angle',
    ],
    comparison: 'Més compacta que el full frame; ideal per a paisatge i arquitectura.',
  },
  cam_reflex_medium: {
    typeLabel: 'Rèflex · Mig format',
    illustration: 'mig_format',
    tagline: 'Mig format · Detall i separació de plans',
    unlocks: [
      `Obturació de ${FASTEST} a ${SLOWEST}`,
      `Obertura ${F_MIN} – ${F_MAX} i ${ISO_RANGE}`,
      'Sensor gran: més separació de plans i angle una mica més obert',
    ],
    comparison: 'La més exigent i espectacular per a retrat i arquitectura.',
  },
  lens_12: {
    typeLabel: 'Objectiu · Ultra gran angular',
    illustration: 'lens85',
    tagline: '12 mm · Arquitectura i interiors',
    unlocks: ['Angle molt ampli per a carrers estrets i interiors', 'Ideal per mostrar façanes completes'],
    comparison: 'Més obert que el 24 mm; cal vigilar la distorsió als marges.',
  },
  lens_18: {
    typeLabel: 'Objectiu · Gran angular',
    illustration: 'lens85',
    tagline: '18 mm · Paisatge urbà',
    unlocks: ['Escenes àmplies amb perspectiva marcada', 'Bona opció per a places i grups'],
    comparison: 'Més obert que el 24 mm i més natural que el 12 mm.',
  },
  lens_22: {
    typeLabel: 'Objectiu · Gran angular',
    illustration: 'lens85',
    tagline: '22 mm · Carrer i reportatge',
    unlocks: ['Perspectiva ampla però controlable', 'Equilibri entre arquitectura i persones'],
    comparison: 'Una passa més oberta que el 24 mm.',
  },
  lens_45: {
    typeLabel: 'Objectiu · Normal',
    illustration: 'lens85',
    tagline: '45 mm · Reportatge natural',
    unlocks: ['Perspectiva propera a la visió humana', 'Versàtil per a carrer i detalls'],
    comparison: 'Una alternativa una mica més oberta que el 50 mm.',
  },
  lens_55: {
    typeLabel: 'Objectiu · Normal',
    illustration: 'lens85',
    tagline: '55 mm · Retrat ambiental',
    unlocks: ['Més separació que el 50 mm', 'Detalls i retrats sense arribar al 85 mm'],
    comparison: 'Una mica més tancat que el 50 mm.',
  },
  lens_85: {
    typeLabel: 'Objectiu',
    illustration: 'lens85',
    tagline: 'Retrat · Desenfocament de fons',
    unlocks: [
      'Desenfocament de fons (bokeh) en retrats',
      'Nota màxima en retrats i models',
      'Canvi directe amb la tecla 3 al visor',
    ],
    comparison: 'Més tancat que el 50 mm: aïlla el subjecte del fons.',
  },
  lens_200: {
    typeLabel: 'Objectiu',
    illustration: 'tele200',
    tagline: 'Detalls llunyans · Marcatge des de miradors',
    unlocks: [
      'Detalls arquitectònics elevats (Portada dels Apòstols, torres d’aigua)',
      'Marcatge de llocs amb T des de Les Torretes o el Far',
      'Canvi directe amb la tecla 4 al visor',
    ],
    comparison: 'Quatre vegades més tancat que el 50 mm.',
  },
};

export const EQUIPMENT_SHEETS: EquipmentSheet[] = SHOP_CATALOG.map((item) => {
  const sheet: Omit<EquipmentSheet, 'item'> = EXTRA[item.id] ?? {
    typeLabel: item.kind === 'camera' ? 'Càmera' : 'Objectiu',
    illustration: item.kind === 'camera' ? 'reflex' : 'lens85',
    tagline: item.description,
    unlocks: [item.description],
    comparison: '',
  };
  const storage = item.kind === 'camera' ? storageSpec(item.targetId as CameraTierId) : null;
  return { item, ...sheet, unlocks: storage ? [...sheet.unlocks, storage] : sheet.unlocks };
});

/** Text del preu: el que es té des del començament no en té. */
export const priceText = (cost: number): string => (cost > 0 ? `${cost} punts` : 'De sèrie');

export function getEquipmentSheet(itemId: string): EquipmentSheet | undefined {
  return EQUIPMENT_SHEETS.find((s) => s.item.id === itemId);
}

export function isEquipmentOwned(item: ShopItem, profile: PlayerProfile): boolean {
  return item.kind === 'camera'
    ? profile.unlockedCameras.includes(item.targetId as PlayerProfile['unlockedCameras'][number])
    : profile.unlockedLenses.includes(item.targetId as PlayerProfile['unlockedLenses'][number]);
}

/** Estat d'una peça amb cost: ja comprada, assequible o quants punts falten. */
export function priceStatus(owned: boolean, costTickets: number, tickets: number): ShopItemStatus {
  if (owned) return { kind: 'owned' };
  if (tickets >= costTickets) return { kind: 'available' };
  return { kind: 'missing', missingTickets: costTickets - tickets };
}

export function equipmentStatus(item: ShopItem, profile: PlayerProfile): ShopItemStatus {
  const owned = isEquipmentOwned(item, profile);
  const rank = RANK_FOR_ITEM[item.id] ?? 0;
  if (!owned && profile.photographerRank < rank) return { kind: 'locked', rankName: PHOTOGRAPHER_RANKS[rank].name };
  return priceStatus(owned, item.costTickets, profile.tickets);
}

export function statusLabel(status: ShopItemStatus): string {
  switch (status.kind) {
    case 'owned':
      return 'Ja el tens';
    case 'available':
      return 'Disponible';
    case 'missing':
      return `Et falten ${status.missingTickets} punts`;
    case 'locked':
      return `Cal el rang ${status.rankName}`;
  }
}

// ----------------------------------------------------------------------------- Complements

export type ComplementGroup = 'opticalFilter' | 'accessory';

export interface ComplementEntry {
  group: ComplementGroup;
  option: CosmeticOption;
}

/** Complements de pagament (els gratuïts no surten al catàleg: ja els té tothom). */
export const COMPLEMENT_GROUPS: { group: ComplementGroup; title: string; illustration: IllustrationId; options: CosmeticOption[] }[] = [
  {
    group: 'opticalFilter',
    title: 'Filtres òptics',
    illustration: 'filtre',
    options: OPTICAL_FILTERS.filter((o) => o.costTickets > 0),
  },
  {
    group: 'accessory',
    title: 'Accessoris de càmera',
    illustration: 'accessori',
    options: [...LENS_HOODS, ...CAMERA_ACCESSORIES, ...CAMERA_SUPPORTS].filter((o) => o.costTickets > 0),
  },
];

export function complementStatus(option: CosmeticOption, profile: PlayerProfile): ShopItemStatus {
  return priceStatus(profile.unlockedCosmetics.includes(option.id), option.costTickets, profile.tickets);
}

/** Lloc de la càmera on va cada complement: els accessoris de la botiga no van tots al mateix. */
export function complementSlot(group: ComplementGroup, optionId: string): 'opticalFilter' | 'hood' | 'accessory' | 'support' {
  if (group === 'opticalFilter') return group;
  if (LENS_HOODS.some((o) => o.id === optionId)) return 'hood';
  return CAMERA_SUPPORTS.some((o) => o.id === optionId) ? 'support' : 'accessory';
}

export function isComplementEquipped(group: ComplementGroup, optionId: string, profile: PlayerProfile): boolean {
  return profile.gear[complementSlot(group, optionId)] === optionId;
}

// ----------------------------------------------------------------------------- Curs gratuït

/** Resum de la formació gratuïta (dossier §4.2: evitar la sensació de «grinding»). */
export function courseSummary(profile: PlayerProfile): { done: number; total: number; minReward: number; maxReward: number; pendingTickets: number } {
  const rewards = COURSE_EXERCISES.map((e) => e.rewardTickets);
  const pendingTickets = COURSE_EXERCISES.filter((e) => !profile.completedCourseExercises.includes(e.id)).reduce(
    (sum, e) => sum + e.rewardTickets,
    0
  );
  return {
    done: profile.completedCourseExercises.length,
    total: COURSE_EXERCISES.length,
    minReward: Math.min(...rewards),
    maxReward: Math.max(...rewards),
    pendingTickets,
  };
}
