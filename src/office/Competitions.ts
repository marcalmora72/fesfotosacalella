/**
 * Concursos de l'Associació: tema de cada un i quines fotos el compleixen. Lògica pura.
 *
 * DECISIÓ DE L'USUARI (30-12-2026): l'extra de punts només es cobra si la foto és del tema. Els temes
 * concrets són proposta de Claude i fan servir només coses que el joc sap reconèixer.
 */
import type { CalellaLocation, CompetitionType, LensId, TimeOfDay } from '../types';

/** El que cal saber d'una foto, feta o a punt de fer, per dir si compta. */
export interface CompetitionFacts {
  location: CalellaLocation | null;
  /** L'Arxiu ja en té alguna foto, d'aquest lloc. */
  isArchivedPlace: boolean;
  ofPeople: boolean;
  isEdited: boolean;
  isSelfie: boolean;
  hasTree: boolean;
  timeOfDay: TimeOfDay;
  lens: LensId;
  /** Quan s'ha fet (ms): decideix el tema de la Lliga Social. */
  takenAt: number;
}

export interface CompetitionInfo {
  id: CompetitionType;
  name: string;
  membersOnly: boolean;
  /** Extra de punts: 0,45 = +45 %. */
  bonus: number;
  /** Quines fotos hi compten. */
  theme: string;
  /** Què passa a més dels punts. */
  extra?: string;
  fits: (f: CompetitionFacts) => boolean;
}

/** Llocs de mar i miradors: `litoral_natura` també porta el parc, el mas i la benzineria. */
const SEASIDE_PLACES: ReadonlySet<string> = new Set([
  'far_de_calella', 'les_torretes', 'mirador_lluis_companys', 'passeig_manuel_puigvert', 'platja_gran_caseta_barques',
  'platja_les_roques', 'roca_grossa', 'la_banda_del_mar',
]);

export interface LeagueTheme {
  title: string;
  rule: string;
  fits: (f: CompetitionFacts) => boolean;
}

/**
 * Temes de la Lliga Social, un per setmana. Dels nou del projecte hi ha els que es poden comprovar foto
 * a foto. Falten: La dotzena del forner, Imitant que és gerundi, Sopa de lletres i Pel·lícula virtual.
 */
export const LEAGUE_THEMES: readonly LeagueTheme[] = [
  { title: 'Accés restringit', rule: 'fotos fetes amb l’objectiu de 50 mm', fits: (f) => f.lens === '50mm' },
  { title: 'Deu estranys', rule: 'fotos fetes a persones', fits: (f) => f.ofPeople },
  { title: 'Deu per una', rule: 'una altra mirada a un lloc que ja tens a l’Arxiu', fits: (f) => f.location !== null && f.isArchivedPlace },
  { title: 'Autoinclou-te', rule: 'selfies: gira el mòbil dins del visor i surt a la foto', fits: (f) => f.isSelfie },
  { title: 'Fotopopurri: arbre', rule: 'fotos on es vegi bé un arbre', fits: (f) => f.hasTree },
];

const DAY_MS = 86_400_000;
/** Dies des de l'1-1-1970 en hora local. Aquell dia era dijous: +3 fa que la setmana comenci en dilluns. */
const mondayBasedDay = (at: number): number => Math.floor((at - new Date(at).getTimezoneOffset() * 60_000) / DAY_MS) + 3;

export const leagueThemeAt = (at: number): LeagueTheme => LEAGUE_THEMES[Math.floor(mondayBasedDay(at) / 7) % LEAGUE_THEMES.length];

/** Dies que queden del tema d'aquesta setmana, comptant avui. */
export const leagueDaysLeft = (at: number): number => 7 - (mondayBasedDay(at) % 7);

export const COMPETITIONS: readonly CompetitionInfo[] = [
  { id: 'arxiu_general', name: 'Sense concurs', membersOnly: false, bonus: 0, theme: 'les fotos van només a l’Arxiu, sense extra', fits: () => true },
  {
    id: 'lliga_forania', name: 'Lliga Forània', membersOnly: false, bonus: 0.35,
    theme: 'la primera foto d’un lloc que encara no tens a l’Arxiu',
    fits: (f) => f.location !== null && !f.isArchivedPlace,
  },
  {
    id: 'concurs_carpinell', name: 'Concurs Carpinell', membersOnly: false, bonus: 0.45,
    theme: 'edificis i patrimoni: Nucli Antic, modernisme i Espais de Memòria',
    fits: (f) => f.location !== null && f.location.circuit !== 'litoral_natura',
  },
  {
    id: 'concurs_torretes', name: 'Concurs Torretes', membersOnly: false, bonus: 0.45,
    theme: 'mar i miradors: passeig, platges, el Far i Les Torretes',
    fits: (f) => f.location !== null && SEASIDE_PLACES.has(f.location.id),
  },
  {
    id: 'la_fira', name: 'La Fira', membersOnly: false, bonus: 0.55,
    theme: 'la gent de Calella: fotos fetes a persones',
    extra: 'La foto es penja en un dels sis panells del Passeig Manuel Puigvert fins que tanques el joc.',
    fits: (f) => f.ofPeople,
  },
  {
    id: 'festimatge', name: 'El Festimatge', membersOnly: false, bonus: 0.7,
    theme: 'capvespre i nit, sense filtre de color',
    fits: (f) => f.timeOfDay !== 'dia' && !f.isEdited,
  },
  {
    id: 'lliga_social', name: 'Lliga Social', membersOnly: true, bonus: 0.8,
    theme: 'un tema nou cada setmana',
    fits: (f) => leagueThemeAt(f.takenAt).fits(f),
  },
];

export const competitionInfo = (id: CompetitionType): CompetitionInfo => COMPETITIONS.find((c) => c.id === id) ?? COMPETITIONS[0];

/** El concurs que compta de debò: la Lliga Social demana carnet. */
export const openCompetition = (id: CompetitionType, isMember: boolean): CompetitionInfo => {
  const c = competitionInfo(id);
  return c.membersOnly && !isMember ? COMPETITIONS[0] : c;
};

/** Tema tal com es llegeix ara mateix (el de la Lliga Social canvia cada setmana). */
export const themeText = (c: CompetitionInfo, at: number): string => {
  if (c.id !== 'lliga_social') return c.theme;
  const theme = leagueThemeAt(at);
  return `«${theme.title}», ${theme.rule}`;
};

export const bonusText = (c: CompetitionInfo): string => `+${Math.round(c.bonus * 100)} %`;

// ----------------------------------------------------------------------------- Concurs triat

const STORAGE_KEY = 'ffc_concurs_v1';

export function loadCompetition(): CompetitionType {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    return COMPETITIONS.find((c) => c.id === saved)?.id ?? 'arxiu_general';
  } catch {
    return 'arxiu_general'; // navegador sense emmagatzematge
  }
}

export function saveCompetition(id: CompetitionType): void {
  try {
    localStorage.setItem(STORAGE_KEY, id);
  } catch (err) {
    console.warn('[Competitions] No s’ha pogut desar el concurs triat.', err);
  }
}
