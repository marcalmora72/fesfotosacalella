/**
 * Bitllets del Carrilet. Els paquets de 10, 20 i 50 viatges són de l'usuari; els preus i els
 * viatges de benvinguda són una proposta.
 */
export interface CarriletPack {
  trips: number;
  cost: number;
}

export const CARRILET_PACKS: readonly CarriletPack[] = [
  { trips: 10, cost: 20 },
  { trips: 20, cost: 35 },
  { trips: 50, cost: 75 },
];

/** Viatges que té tothom d'entrada, també les partides d'abans dels bitllets. */
export const CARRILET_WELCOME_TRIPS = 5;

export const tripsText = (n: number): string => `${n} ${n === 1 ? 'viatge' : 'viatges'}`;
export const tripsLeftText = (n: number): string => `${n === 1 ? 'Et queda' : 'Et queden'} ${tripsText(n)}`;
