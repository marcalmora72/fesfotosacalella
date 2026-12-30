/**
 * Arbre del menú general, com el d'una càmera rèflex: seccions a la columna de l'esquerra i, dins de
 * cada una, les seves pàgines a la fila de dalt. És l'únic lloc on es diu on viu cada pantalla i
 * com es diu: ScreenManager, el tutorial i el botó «Tornar» ho llegeixen d'aquí.
 */
export interface MenuPage {
  /** La mateixa id que a `screens.register()`. */
  id: string;
  label: string;
  key?: string;
}

export interface MenuSection {
  id: string;
  label: string;
  /** Nom curt per a la columna, si `label` no hi cap. */
  short?: string;
  /** Tecla que obre la primera pàgina. */
  key?: string;
  icon: string;
  pages: readonly MenuPage[];
}

export const MENU_SECTIONS: readonly MenuSection[] = [
  {
    id: 'game', label: 'Partida', key: 'M', icon: 'menu',
    pages: [
      { id: 'menu', label: 'Resum' },
      { id: 'stats', label: 'Estadístiques' },
      { id: 'tutorial', label: 'Tutorial' },
    ],
  },
  {
    id: 'explore', label: 'Explorar', key: 'P', icon: 'map',
    pages: [
      { id: 'map', label: 'Plànol' },
      { id: 'guide', label: 'Rutes i llocs' },
      { id: 'mobility', label: 'Mobilitat', key: 'B' },
      { id: 'carrilet', label: 'Carrilet', key: 'C' },
    ],
  },
  {
    id: 'notebook', label: 'Quadern', key: 'Q', icon: 'notebook',
    pages: [
      { id: 'notebook', label: 'Encàrrecs' },
      { id: 'course', label: 'Curs d’enquadrament' },
      { id: 'progress', label: 'Progrés' },
      { id: 'medals', label: 'Medalles' },
      { id: 'nature', label: 'Natura' },
    ],
  },
  {
    id: 'avatar', label: 'Avatar', key: 'A', icon: 'character',
    pages: [
      { id: 'character', label: 'Aparença' },
      { id: 'gear', label: 'Equip fotogràfic' },
      { id: 'skills', label: 'Habilitats' },
      { id: 'workshop', label: 'Taller de càmeres' },
    ],
  },
  {
    id: 'hq', label: 'Associació FFC', short: 'Associació', key: 'H', icon: 'hq',
    pages: [
      { id: 'hq', label: 'Taulell' },
      { id: 'lab', label: 'Laboratori de revelat' },
      { id: 'archive', label: 'Arxiu patrimonial' },
      { id: 'catalog', label: 'Catàleg', key: 'L' },
      { id: 'community', label: 'Fotos de la comunitat' },
    ],
  },
  {
    id: 'phone', label: 'Telèfon', key: 'T', icon: 'phone',
    pages: [
      { id: 'phone', label: 'Fotos al mapa' },
      { id: 'mine', label: 'Les meves fotos' },
      { id: 'messages', label: 'Missatges' },
      { id: 'group', label: 'Grup', key: 'G' },
      { id: 'music', label: 'Música' },
    ],
  },
  {
    id: 'settings', label: 'Configuració', key: 'X', icon: 'settings',
    pages: [
      { id: 'settings', label: 'Estacions i clima' },
      { id: 'sound', label: 'So i música', key: 'U' },
    ],
  },
];

/** Totes les pàgines, en l'ordre en què es recorren amb Re Pàg i Av Pàg. */
export const MENU_PAGE_IDS: readonly string[] = MENU_SECTIONS.flatMap((s) => s.pages.map((p) => p.id));

export const sectionOf = (screenId: string): MenuSection | undefined =>
  MENU_SECTIONS.find((s) => s.pages.some((p) => p.id === screenId));

export const pageLabel = (screenId: string): string =>
  sectionOf(screenId)?.pages.find((p) => p.id === screenId)?.label ?? '';

/** «Explorar › Mobilitat», o només la secció si és la seva primera pàgina. */
export const menuPath = (screenId: string): string => {
  const section = sectionOf(screenId);
  if (!section) return '';
  return section.pages[0].id === screenId ? section.label : `${section.label} › ${pageLabel(screenId)}`;
};
