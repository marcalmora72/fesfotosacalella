/** Pàgines «Grup» i «Missatges» amb l'estil del Quadern. Els botons els escolta main.ts. */
import type { BotPhotographerState, GroupMeetupMessage } from '../MultiplayerBotsSystem';
import type { CameraTierId, LensId } from '../types';
import { buttonRow, esc, foldRow, linkRow, rowGroup, totalHtml } from '../ui/rows';

const MAX_MEMBERS = 4;
const CAMERA_LABELS: Partial<Record<CameraTierId, string>> = { mobil_basic: 'Mòbil', compacta_bridge: 'Compacta', reflex_mirrorless: 'Rèflex' };
/** «Laia_Maresme (85mm)» es llegeix «Laia Maresme (85 mm)». */
const tidy = (text: string): string => text.replace(/_/g, ' ').replace(/(\d)mm/g, '$1 mm');
const lensText = (lens: LensId): string => tidy(lens);
const kitText = (b: BotPhotographerState): string => `${CAMERA_LABELS[b.cameraTier] ?? 'Càmera'} amb ${lensText(b.originalLens)}`;
const nameOf = (alias: string): string => tidy(alias);
const noticeHtml = (notice: string): string => (notice ? `<div class="page-alert" role="status">${esc(tidy(notice))}</div>` : '');
const joinRow = (b: BotPhotographerState): string =>
  buttonRow(`data-group-join="${b.id}"`, { icon: 'group', title: nameOf(b.alias), sub: `${kitText(b)} · ${esc(b.specialty)}`, state: 'Anar junts' });

export interface GroupPageContext {
  bots: readonly BotPhotographerState[];
  /** Fotògrafs prou a prop per anar-hi junts (la distància la decideix MultiplayerBotsSystem). */
  joinable: ReadonlySet<string>;
  borrowedLens: LensId | null;
  notice: string;
}

export function groupHtml(ctx: GroupPageContext): string {
  const members = ctx.bots.filter((b) => b.inGroup);
  const others = ctx.bots.filter((b) => !b.inGroup);
  const near = others.filter((b) => ctx.joinable.has(b.id));

  const memberRows = members
    .map((m) =>
      foldRow(
        `grup-${m.id}`,
        { icon: 'group', tone: 'active', title: nameOf(m.alias), sub: m.lentOutToPlayer ? `T’ha deixat el seu ${lensText(m.originalLens)}` : `${kitText(m)} · ${esc(m.specialty)}`, state: m.lentOutToPlayer ? 'Objectiu deixat' : '' },
        `<p>${m.lentOutToPlayer ? 'Quan us separeu, l’objectiu torna sol amb qui te l’ha deixat.' : `Pots provar el seu ${lensText(m.originalLens)} mentre aneu junts.`}</p>
         <div class="page-actions">
           <button type="button" class="is-primary" data-swap-lens="${m.id}">${m.lentOutToPlayer ? `Tornar el ${lensText(m.originalLens)}` : `Provar el ${lensText(m.originalLens)}`}</button>
           <button type="button" data-group-leave="${m.id}">Separar-se</button>
         </div>`
      )
    )
    .join('');

  return `${totalHtml(`${members.length} de ${MAX_MEMBERS}`, 'companys al grup', members.length / MAX_MEMBERS)}
    ${noticeHtml(ctx.notice)}
    ${rowGroup(
      'grup-meu',
      'El teu grup',
      members.length,
      `${ctx.borrowedLens ? `<p class="mission-note">Portes un objectiu deixat: <b>${lensText(ctx.borrowedLens)}</b>.</p>` : ''}
       ${memberRows || '<p class="mission-note">Encara no vas amb ningú. Mira als Missatges on són els altres fotògrafs i vés-hi caminant o amb el Carrilet.</p>'}
       ${
         members.length
           ? `<div class="page-actions"><button type="button" class="is-primary" id="btn-pose-group">Posar-se per a la foto</button><button type="button" id="btn-leave-all-group">Desfer el grup</button></div>`
           : ''
       }
       <p class="mission-note">Cada company suma 12 punts a la foto, i una foto de grup, 30 més (42 amb el 24 mm o el 50 mm).</p>`
    )}
    ${near.length ? rowGroup('grup-a-prop', 'A prop teu', near.length, near.map(joinRow).join('')) : ''}
    ${others.length ? linkRow('messages', { icon: 'phone', title: 'Trobar altres fotògrafs', sub: 'Els seus missatges diuen on són.', state: `${others.length} ${others.length === 1 ? 'missatge' : 'missatges'}` }) : ''}`;
}

export interface MessagesPageContext {
  messages: readonly GroupMeetupMessage[];
  bots: readonly BotPhotographerState[];
  /** Parada del Carrilet més propera al punt de trobada. */
  stopNear: (lat: number, lon: number) => string;
  notice: string;
}

export function messagesHtml(ctx: MessagesPageContext): string {
  const byId = new Map(ctx.bots.map((b) => [b.id, b]));
  const row = (m: GroupMeetupMessage): string => {
    const bot = byId.get(m.botId);
    return foldRow(
      `missatge-${m.botId}`,
      {
        icon: 'phone',
        tone: m.inGroup ? 'done' : m.canJoinHere ? 'active' : 'todo',
        title: nameOf(m.senderAlias),
        sub: m.inGroup ? 'Ja aneu junts' : esc(m.meetingAreaName),
        state: m.inGroup ? 'Al grup' : m.canJoinHere ? 'És aquí' : `${m.distanceToPlayerM} m`,
      },
      m.inGroup
        ? '<p>Ja aneu junts. A la pàgina Grup podeu intercanviar objectius.</p>'
        : `<p>«${esc(tidy(m.text))}»</p>
           <p class="mission-from">${bot ? `${kitText(bot)} · ${esc(bot.specialty)}<br/>` : ''}Parada del Carrilet més propera: ${esc(ctx.stopNear(m.meetingLat, m.meetingLon))}</p>
           ${
             m.canJoinHere
               ? `<div class="page-actions"><button type="button" class="is-primary" data-msg-join="${m.botId}">Anar junts</button></div>`
               : '<p class="mission-hint">Acosta-t’hi a menys de 30 m per anar junts.</p>'
           }`
    );
  };
  const byDistance = [...ctx.messages].sort((a, b) => a.distanceToPlayerM - b.distanceToPlayerM);
  const waiting = byDistance.filter((m) => !m.inGroup);
  const together = byDistance.filter((m) => m.inGroup);
  return `${noticeHtml(ctx.notice)}
    ${waiting.length ? rowGroup('missatges-trobades', 'T’esperen', waiting.length, waiting.map(row).join('')) : ''}
    ${together.length ? rowGroup('missatges-grup', 'Van amb tu', together.length, together.map(row).join('')) : ''}
    ${linkRow('group', { icon: 'group', title: 'El teu grup', sub: 'Objectius per intercanviar i foto de grup.', state: `${together.length} de ${MAX_MEMBERS}` })}`;
}
