/** Emblemes i insígnies: nom i per què es guanyen. PhotoEvaluator i el curs diuen quan. */
import type { BadgeId } from '../types';
import { PORTRAIT_MEDAL_PHOTOS } from './Popularity';

/** Fotos entregades que calen per a cada emblema de volum. */
export const EMBLEM_PHOTOS = { emblema_bronze: 50, emblema_plata: 100, emblema_or: 200 } as const;

export interface BadgeInfo {
  id: BadgeId;
  name: string;
  /** Què cal fer. Va darrere de «Per» quan ja es té i sol quan encara falta. */
  why: string;
}

/** Només les que es poden guanyar ara mateix, en l'ordre en què surten a la pàgina de medalles. */
export const BADGES: readonly BadgeInfo[] = [
  { id: 'emblema_bronze', name: 'Emblema de Bronze', why: `entregar ${EMBLEM_PHOTOS.emblema_bronze} fotos` },
  { id: 'emblema_plata', name: 'Emblema de Plata', why: `entregar ${EMBLEM_PHOTOS.emblema_plata} fotos` },
  { id: 'emblema_or', name: 'Emblema d’Or', why: `entregar ${EMBLEM_PHOTOS.emblema_or} fotos` },
  { id: 'ull_unic', name: 'Ull Únic', why: 'entregar una foto d’un lloc que l’Arxiu encara no tenia' },
  { id: 'purista', name: 'Purista', why: 'entregar una foto sense retocar quan ja en tens 10 d’entregades' },
  { id: 'cacador_r1', name: 'Caçador de l’R1', why: 'fotografiar el Passeig Manuel Puigvert mentre passa el tren' },
  { id: 'observador_natura', name: 'Observador de la Natura', why: 'fotografiar ocells o animals del mar' },
  { id: 'cronista_esportiu', name: 'Cronista Esportiu', why: 'fotografiar una cursa ciclista, un triatló o esport a la platja' },
  { id: 'cultura_popular', name: 'Cultura Popular', why: 'fotografiar sardanes, geganters, la rua de Carnaval o la tirada de la xarxa' },
  { id: 'mestre_focs', name: 'Mestre dels Focs', why: 'fotografiar els focs artificials amb un segon d’exposició o més' },
  { id: 'sortida_en_grup', name: 'Sortida en Grup', why: 'fer una foto anant amb altres fotògrafs' },
  { id: 'foto_de_grup', name: 'Foto de Grup', why: 'fer una foto de grup amb altres fotògrafs' },
  { id: 'retratista', name: 'Retratista de Calella', why: `entregar ${PORTRAIT_MEDAL_PHOTOS} fotos fetes a persones` },
  { id: 'diploma_enquadrament', name: 'Diploma d’Enquadrament', why: 'completar les 16 pràctiques del curs' },
];

export const badgeInfo = (id: BadgeId): BadgeInfo | undefined => BADGES.find((b) => b.id === id);
