/**
 * Espècies del Patrimoni Natural que el joc reconeix a les fotos. Dades, sense lògica.
 * Arbres: Catàleg d'Arbres d'Interès Local de Calella (2018). Ocells: els que va demanar l'usuari (23-12-2026).
 */
export type SpeciesId =
  | 'platan' | 'pi_pinyer' | 'alzina' | 'suro' | 'garrofer' | 'olivera' | 'palmera_canaries' | 'datilera'
  | 'margallo' | 'arbre_amor' | 'ombu' | 'om' | 'pollancre' | 'alber' | 'magnolia'
  | 'gavina' | 'corb_mari' | 'mallerenga';

export interface Species {
  id: SpeciesId;
  name: string;
  scientific: string;
  kind: 'arbre' | 'ocell';
  /** On trobar-la, per a la fitxa que encara no s'ha desbloquejat. */
  hint: string;
  /** Text de la fitxa. */
  note: string;
}

/** Punts per la primera foto revelada de cada espècie. */
export const NEW_SPECIES_POINTS: Record<Species['kind'], number> = { arbre: 8, ocell: 15 };

export const SPECIES: readonly Species[] = [
  { id: 'gavina', name: 'Gavina', scientific: 'Larus michahellis', kind: 'ocell', hint: 'De dia, volant sobre Les Torretes i la Platja Gran.', note: 'La gavina gran de la costa, que també es diu gavià argentat. Plana en cercles aprofitant el vent, gairebé sense batre les ales.' },
  { id: 'corb_mari', name: 'Corb marí', scientific: 'Phalacrocorax carbo', kind: 'ocell', hint: 'De dia, a les roques sota el Far.', note: 'Pesca sota l’aigua. Després es queda a les roques amb les ales obertes per assecar-se les plomes.' },
  { id: 'mallerenga', name: 'Mallerenga carbonera', scientific: 'Parus major', kind: 'ocell', hint: 'De dia, als pins del Parc Dalmau, a la vora dels camins.', note: 'Petita i inquieta, amb el cap negre, les galtes blanques i el pit groc. Canvia de branca sovint.' },
  { id: 'platan', name: 'Plàtan', scientific: 'Platanus × acerifolia', kind: 'arbre', hint: 'Fa ombra a tot el Passeig de Mar.', note: 'L’arbre del Passeig Manuel Puigvert. L’escorça es desprèn a plaques i deixa el tronc tacat.' },
  { id: 'pi_pinyer', name: 'Pi pinyer', scientific: 'Pinus pinea', kind: 'arbre', hint: 'És l’arbre més abundant del Parc Dalmau.', note: 'Es coneix per la capçada en forma de para-sol. Les pinyes guarden els pinyons.' },
  { id: 'alzina', name: 'Alzina', scientific: 'Quercus ilex', kind: 'arbre', hint: 'N’hi ha una de molt gran al Parc Dalmau.', note: 'Arbre de fulla dura que no perd a l’hivern. La del Parc Dalmau consta al catàleg municipal amb gairebé 18 metres.' },
  { id: 'suro', name: 'Surera', scientific: 'Quercus suber', kind: 'arbre', hint: 'Al Torrent de Comas, al nord de la vila.', note: 'L’escorça gruixuda és el suro. La protegeix del foc i torna a créixer després de pelar-la.' },
  { id: 'garrofer', name: 'Garrofer', scientific: 'Ceratonia siliqua', kind: 'arbre', hint: 'A l’entrada nord del Parc Dalmau.', note: 'Arbre mediterrani de fulla perenne. El fruit és la garrofa.' },
  { id: 'olivera', name: 'Olivera', scientific: 'Olea europaea', kind: 'arbre', hint: 'Davant de l’església n’hi ha tres.', note: 'Les tres oliveres de la plaça de l’Església són al catàleg d’arbres d’interès local.' },
  { id: 'palmera_canaries', name: 'Palmera de Canàries', scientific: 'Phoenix canariensis', kind: 'arbre', hint: 'Al costat del Far.', note: 'Tronc gruixut i capçada molt espessa, més baixa i ampla que la datilera.' },
  { id: 'datilera', name: 'Palmera datilera', scientific: 'Phoenix dactylifera', kind: 'arbre', hint: 'Al Far: és la palmera més alta.', note: 'Tronc prim i alt. La del Far fa uns 17 metres, segons el catàleg municipal.' },
  { id: 'margallo', name: 'Margalló', scientific: 'Chamaerops humilis', kind: 'arbre', hint: 'A la plaça de l’Ajuntament.', note: 'La palmera petita del Mediterrani, amb diversos peus i fulles en forma de ventall.' },
  { id: 'arbre_amor', name: 'Arbre de l’amor', scientific: 'Cercis siliquastrum', kind: 'arbre', hint: 'Al Parc Dalmau. Al febrer es posa rosa.', note: 'A la primavera s’omple de flors roses abans de treure les fulles.' },
  { id: 'ombu', name: 'Ombú', scientific: 'Phytolacca dioica', kind: 'arbre', hint: 'Al final del Passeig, cap a llevant.', note: 'Ve de l’Amèrica del Sud. La soca és enorme i el tronc, tou, guarda aigua.' },
  { id: 'om', name: 'Om', scientific: 'Ulmus minor', kind: 'arbre', hint: 'A la Riera de Capaspre.', note: 'La grafiosi, una malaltia causada per un fong, ha matat molts oms a tot Europa.' },
  { id: 'pollancre', name: 'Pollancre', scientific: 'Populus nigra', kind: 'arbre', hint: 'A la Riera de Valldenguli.', note: 'Arbre de ribera, alt i estret. El de Valldenguli és el més alt del catàleg municipal, amb gairebé 27 metres.' },
  { id: 'alber', name: 'Àlber', scientific: 'Populus alba', kind: 'arbre', hint: 'A la plaça Conrad Prat.', note: 'Parent del pollancre. La fulla és blanca per sota i brilla quan fa vent.' },
  { id: 'magnolia', name: 'Magnòlia', scientific: 'Magnolia grandiflora', kind: 'arbre', hint: 'A prop de la Torre Macaya.', note: 'Fulles grans i lluents tot l’any, i flors blanques molt oloroses.' },
];

const BY_ID = new Map(SPECIES.map((s) => [s.id, s]));

export function getSpecies(id: SpeciesId): Species {
  return BY_ID.get(id)!;
}

export function isBird(id: SpeciesId): boolean {
  return getSpecies(id).kind === 'ocell';
}
