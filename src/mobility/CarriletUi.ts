/** Pàgina «Carrilet» amb l'estil del Quadern: on ets, bitllets i parades. Els botons els escolta main.ts. */
import type { CarriletMapStop, CarriletStatus } from '../CarriletSystem';
import { buttonRow, controlRow, esc, rowGroup } from '../ui/rows';
import { CARRILET_PACKS, tripsLeftText, tripsText } from './CarriletTickets';

export interface CarriletPageContext {
  status: CarriletStatus;
  stops: readonly CarriletMapStop[];
  trips: number;
  points: number;
  /** Durant el tutorial no es gasta bitllet. */
  isFree: boolean;
  notice: string;
}

export function carriletHtml(ctx: CarriletPageContext): string {
  const { status, stops, trips } = ctx;
  const canRide = !!status.atStop && !status.isTraveling && (trips > 0 || ctx.isFree);

  const here = status.atStop
    ? controlRow({ icon: 'carrilet', tone: 'active', title: `Ets a la parada ${status.atStop.name}`, sub: canRide ? 'Tria una parada i el Carrilet t’hi porta a l’instant.' : 'No et queden viatges: compra un bitllet per viatjar.' }, '')
    : controlRow(
        { icon: 'distance', title: 'No ets a cap parada', sub: `La més propera és <b>${esc(status.nearestStop.name)}</b>. Vés-hi caminant per agafar el Carrilet.`, state: `${status.distanceToNearestM} m` },
        ''
      );

  const packs = CARRILET_PACKS.map((p) => {
    const missing = p.cost - ctx.points;
    return buttonRow(`data-carrilet-pack="${p.trips}" ${missing > 0 ? 'disabled' : ''}`, {
      icon: 'card',
      tone: missing > 0 ? 'locked' : 'todo',
      title: tripsText(p.trips),
      sub: missing > 0 ? `Te’n falten ${missing} punts.` : 'Toca per comprar-lo.',
      state: `${p.cost} punts`,
    });
  }).join('');

  // Totes les parades són obertes des del principi: només cal ser en una i tenir viatges
  const stopRows = stops
    .map(({ stop, isCurrent }) => {
      const head = { icon: 'carrilet', title: stop.name, sub: esc(stop.description) };
      if (isCurrent) return controlRow({ ...head, tone: 'active', state: 'Ets aquí' }, '');
      return canRide ? buttonRow(`data-carrilet-dest="${esc(stop.id)}"`, { ...head, state: 'Viatjar' }) : controlRow(head, '');
    })
    .join('');

  const tickets = ctx.isFree ? 'Ara no gastes bitllet' : trips > 0 ? tripsLeftText(trips) : 'No et queden viatges';

  return `${ctx.notice ? `<div class="page-alert" role="status">${esc(ctx.notice)}</div>` : ''}
    ${here}
    ${rowGroup('carrilet-bitllets', 'Bitllets', tickets, packs, trips < 1 && !ctx.isFree)}
    ${rowGroup('carrilet-parades', 'Parades', stops.length, stopRows)}`;
}
