/** Pantalles de les missions: llista del Quadern i requadre del visor. */
import './missions.css';
import type { CameraTierId } from '../types';
import type { MissionController } from './MissionController';
import { MEDAL_NAMES, medalTitle, type Medal } from '../progression/Medal';
import { ZONES, type ZoneId } from '../data/zones';
import { uiIcon } from '../ui/icons';
import { esc, foldAttr, rowGroup, totalHtml } from '../ui/rows';
import { MEDAL_MARK, meetsConditions, missionZone, type Mission, type PhotoFacts } from './MissionLogic';

/** `frame`: el que es veu ara pel visor, per marcar què compliria si es disparés. */
function shotListHtml(ctl: MissionController, mission: Mission, frame: PhotoFacts | null = null): string {
  let anyFramed = false;
  const items = ctl.getShots(mission).map(({ shot, delivered, ready, placeName }) => {
    const framed = !delivered && !ready && !!frame && ctl.isFramed(mission, shot, frame);
    anyFramed ||= framed;
    const state = delivered ? 'is-done' : ready ? 'is-ready' : framed ? 'is-framed' : '';
    const note = delivered ? 'entregada' : ready ? 'feta' : framed ? 'dispara!' : '';
    return `<li class="${state}"><i>${delivered || ready ? '✓' : ''}</i><span>${esc(placeName ?? shot.label)}</span>${note ? `<em>${note}</em>` : ''}</li>`;
  });
  if (mission.extra) {
    const met = ctl.isExtraMet(mission);
    const framed = !met && anyFramed && !!frame && meetsConditions(frame, mission.extra.conditions);
    items.push(`<li class="is-extra ${met ? 'is-ready' : framed ? 'is-framed' : ''}"><i>${met ? '✓' : ''}</i><span>${esc(mission.extra.label)}</span></li>`);
  }
  return `<ul class="mission-shots">${items.join('')}</ul>`;
}

// ----------------------------------------------------------------------------- Quadern

/** Encàrrecs que falten i encàrrecs fets. Un de fet és un de cobrat. */
export function splitMissions(ctl: MissionController): { open: Mission[]; done: Mission[] } {
  const isDone = (m: Mission) => ctl.isDone(m.id);
  const all = [...ctl.getMissions()];
  return { open: all.filter((m) => !isDone(m)), done: all.filter(isDone) };
}

const medalDot = (medal: Medal): string => `<i class="medal-dot is-${medal}" role="img" aria-label="${medalTitle(medal)}"></i>`;

/** «Missió principal 2 de 3», o res si és un encàrrec solt. */
const chapterText = (ctl: MissionController, m: Mission): string => (m.chapter ? `Missió principal ${m.chapter} de ${ctl.getChapters().length}` : '');

type RowKind = 'active' | 'todo' | 'locked' | 'done';

function rowKind(ctl: MissionController, m: Mission): RowKind {
  if (ctl.store.getProgress(m.id).status === 'accepted') return 'active';
  if (ctl.isDone(m.id)) return 'done';
  return ctl.getLock(m) ? 'locked' : 'todo';
}

/** El color no va mai sol: cada estat té també la seva icona i el seu text. */
const ROW_ICON: Record<RowKind, string> = { active: 'photo', todo: 'notebook', locked: 'lock', done: 'check' };

function stateText(ctl: MissionController, m: Mission): string {
  const kind = rowKind(ctl, m);
  if (kind === 'active') return ctl.isReady(m) ? 'A punt per lliurar' : 'En curs';
  if (kind === 'locked') return 'Tancat';
  if (kind === 'done') return 'Fet';
  return Object.keys(ctl.store.getProgress(m.id).delivered).length > 0 ? 'En pausa' : 'Per fer';
}

export interface MissionListContext {
  /** Té el jugador l'equip que demana la missió? */
  hasGear: (mission: Mission) => boolean;
  placeName: (locationId: string) => string;
  /** Llocs de cada zona i quants ja tenen foto. */
  zonePlaces: (zone: ZoneId) => { done: number; total: number };
  /** Per què un encàrrec fet val la seva medalla. */
  medalWhy: (mission: Mission) => string;
}

/** El que diu la fila sense obrir-la: què falta, per què és tancat o què s'hi ha guanyat. */
function rowSummary(ctl: MissionController, m: Mission, kind: RowKind, ctx: MissionListContext): string {
  if (kind === 'locked') return ctl.getLock(m)!;
  if (kind === 'done') return ctl.getMedal(m) ? `Medalla ${ctx.medalWhy(m)}` : 'Has lliurat totes les fotos que demanava';
  const shots = ctl.getShots(m);
  const left = shots.filter((s) => !s.delivered && !s.ready);
  if (left.length === 0) return 'Ja tens totes les fotos: porta-les a l’Associació FFC';
  if (left.length === shots.length) return `${shots.length} fotos per fer · +${m.rewardPoints} punts`;
  return `${shots.length - left.length} de ${shots.length} fotos · Et falta: ${left.map((s) => s.shot.label).join(', ')}`;
}

function rowHtml(ctl: MissionController, m: Mission, ctx: MissionListContext, isOpen: boolean): string {
  const kind = rowKind(ctl, m);
  const { status, delivered, best, extraPaid } = ctl.store.getProgress(m.id);
  const lock = ctl.getLock(m);
  const medal = ctl.getMedal(m);
  const extra = m.extra ? ` <small>+${m.extra.rewardPoints} amb l’extra</small>` : '';
  const reward =
    best && status !== 'claimed'
      ? `<small>${extraPaid ? 'Repetició: només per la medalla' : `+${m.extra?.rewardPoints ?? 0} punts amb l’extra`}</small>`
      : status === 'claimed'
        ? '<small>Ja has cobrat els punts</small>'
        : `+${m.rewardPoints} punts${extra}`;
  const actions = lock
    ? ''
    : status === 'available'
      ? `<button type="button" class="mission-btn is-primary" data-mission-accept="${m.id}">${kind === 'done' || Object.keys(delivered).length > 0 ? 'Reprendre' : 'Acceptar'}</button>`
      : status === 'claimed' && medal && medal !== 'or'
        ? `<button type="button" class="mission-btn" data-mission-accept="${m.id}">Millorar la medalla</button>`
        : status === 'accepted'
          ? `<button type="button" class="mission-btn" data-mission-map="${m.id}">Marcar al mapa</button>`
          : '';
  const tag = medal ? `${medalDot(medal)}${MEDAL_NAMES[medal]}` : stateText(ctl, m);
  return `<details class="mission-row is-${kind}" data-mission-card="${m.id}" ${foldAttr(m.id, isOpen)}>
    <summary><i>${uiIcon(ROW_ICON[kind])}</i><span><strong>${esc(m.title)}</strong><small>${esc(rowSummary(ctl, m, kind, ctx))}</small></span><b>${kind === 'active' ? stateText(ctl, m) : tag}</b></summary>
    <div class="mission-body">
      <p class="mission-from">${chapterText(ctl, m) || 'Encàrrec'} · ${esc(m.client)}</p>
      <p>${esc(m.brief)}</p>
      ${status !== 'claimed' ? `<p class="mission-hint">💡 ${esc(m.hint)}</p>` : ''}
      ${shotListHtml(ctl, m)}
      ${medal && medal !== 'or' ? `<p class="mission-medal">Per a l’Or, compleix l’extra amb una nota mitjana de ${MEDAL_MARK} o més, tot en una sola tanda.</p>` : ''}
      ${m.route && status !== 'claimed' ? `<p class="mission-route">Et portem a: ${m.route.map((id) => esc(ctx.placeName(id))).join(', ')}.</p>` : ''}
      ${m.gearNote && status !== 'claimed' && !ctx.hasGear(m) ? `<p class="mission-gear">🔒 ${esc(m.gearNote)} La trobaràs al catàleg de l’Associació FFC.</p>` : ''}
      <footer><span>${reward}</span>${actions}</footer>
    </div>
  </details>`;
}

/**
 * Pàgina «Encàrrecs»: el que està en marxa a dalt i dos desplegables, «Et falten» (per zones) i «Fets».
 * Cada encàrrec és una fila que s'obre allà mateix amb tota la fitxa.
 */
export function missionListHtml(ctl: MissionController, ctx: MissionListContext): string {
  const { open, done } = splitMissions(ctl);
  const total = open.length + done.length;
  const active = ctl.getActive();
  const next = active ? null : ctl.getNextChapter();
  const isActive = (m: Mission) => m.id === active?.id;
  const row = (m: Mission) => rowHtml(ctl, m, ctx, isActive(m) || m.id === next?.id);
  const pending = open.filter((m) => !isActive(m));
  const finished = done.filter((m) => !isActive(m));

  // Dins de cada zona, primer les principals i al final el que encara és tancat
  const order = (m: Mission) => (ctl.getLock(m) ? 2 : m.chapter ? 0 : 1);
  const zones = ZONES.flatMap((zone) => {
    const list = pending.filter((m) => missionZone(m) === zone.id).sort((a, b) => order(a) - order(b));
    if (!list.length) return [];
    const all = ctl.getMissions().filter((m) => missionZone(m) === zone.id);
    const places = ctx.zonePlaces(zone.id);
    return [
      `<h4>${esc(zone.title)} <small>${all.filter((m) => ctl.isDone(m.id)).length} de ${all.length} encàrrecs fets · ${places.done} de ${places.total} llocs fotografiats</small></h4>${list.map(row).join('')}`,
    ];
  }).join('');

  const now = active
    ? `<section class="mission-now"><h3>En curs</h3>${row(active)}<p class="mission-note">Només es pot fer un encàrrec alhora. Si n’acceptes un altre, aquest queda en pausa i no perds res del que hagis lliurat.</p></section>`
    : `<p class="mission-note">Ara no tens cap encàrrec en marxa. Obre’n un i toca «Acceptar»: et marcarem al mapa on has d’anar.</p>`;
  return `${totalHtml(`${done.length} de ${total}`, 'encàrrecs fets', done.length / total)}
    ${now}
    ${rowGroup('falten', 'Et falten', pending.length, zones || '<p class="mission-note">Cap: els has fet tots.</p>', true)}
    ${rowGroup('fets', 'Fets', finished.length, finished.map(row).join('') || '<p class="mission-note">Encara cap. Quan lliuris totes les fotos d’un encàrrec, el trobaràs aquí amb la seva medalla.</p>', pending.length === 0)}
    <p class="mission-note">Medalla dels encàrrecs: Bronze pel que es demana; Plata si, a més, compleixes l’extra o tens una nota mitjana de ${MEDAL_MARK} o més; Or per totes dues coses. Les missions principals s’obren una darrere l’altra.</p>`;
}

// ----------------------------------------------------------------------------- Visor

/** Requadre del visor amb el comptador de la càmera i les fotos que demana la missió. */
export class MissionViewfinderPanel {
  private readonly el = document.createElement('div');
  private lastHtml = '';

  constructor(
    private readonly ctl: MissionController,
    /** Què s'hi ensenya quan no hi ha cap missió en curs. */
    private readonly getFallback: () => { title: string; stepsHtml: string } | null = () => null
  ) {
    this.el.id = 'ffc-mission-vf';
    document.body.appendChild(this.el);
  }

  update(visible: boolean, camera: CameraTierId, frame: PhotoFacts | null = null): void {
    this.el.classList.toggle('is-on', visible);
    if (!visible) return;
    const left = this.ctl.getShotsLeft(camera);
    const mission = this.ctl.getActive();
    const fallback = mission ? null : this.getFallback();
    const html = `<div class="mission-roll ${left === 0 ? 'is-empty' : left <= 3 ? 'is-low' : ''}">${this.ctl.getCounterText(camera)}</div>${
      mission ? `<strong>${esc(mission.title)}</strong>${shotListHtml(this.ctl, mission, frame)}` : fallback ? `<strong>${esc(fallback.title)}</strong>${fallback.stepsHtml}` : ''
    }`;
    if (html === this.lastHtml) return;
    this.lastHtml = html;
    this.el.innerHTML = html;
    // Els avisos del visor van a sota
    document.documentElement.style.setProperty('--mission-vf-bottom', `${this.el.offsetTop + this.el.offsetHeight}px`);
  }
}
