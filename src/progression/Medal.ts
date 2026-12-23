/** Medalles de les curses de bici i dels encàrrecs. */
export type Medal = 'bronze' | 'plata' | 'or';

/** De la més baixa a la més alta. */
export const MEDALS: readonly Medal[] = ['bronze', 'plata', 'or'];
export const MEDAL_NAMES: Record<Medal, string> = { bronze: 'Bronze', plata: 'Plata', or: 'Or' };

export const medalTitle = (m: Medal): string => (m === 'or' ? 'Medalla d’Or' : `Medalla de ${MEDAL_NAMES[m]}`);

export function bestMedal(a: Medal | null, b: Medal | null): Medal | null {
  const rank = (m: Medal | null) => (m ? MEDALS.indexOf(m) : -1);
  return rank(a) >= rank(b) ? a : b;
}
