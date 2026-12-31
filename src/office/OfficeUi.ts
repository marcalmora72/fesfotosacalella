/** Pàgines de l'Associació FFC: Taulell, Laboratori de revelat i Arxiu patrimonial. */
import './office.css';
import type { ArchiveRecord } from '../ArchiveHistory';
import type { CommunityPhotoEntry } from '../CommunityGallery';
import { ZONES, zoneOf } from '../data/zones';
import { thumbHtml } from '../gallery/PhotoThumbs';
import { CAMERA_STORAGE, DELIVERY_LIMIT, storageSpec } from '../missions/CameraStorage';
import type { MissionController } from '../missions/MissionController';
import { EMBLEM_PHOTOS } from '../progression/Badges';
import type { CalellaLocation, CameraTierId, CompetitionType, LivingSubjectType, PhotoMetadata, PlayerProfile, TimeOfDay } from '../types';
import { uiIcon } from '../ui/icons';
import { COMPETITIONS, bonusText, leagueDaysLeft, themeText } from './Competitions';
import { buttonRow, esc, foldRow, linkRow, rowGroup, totalHtml } from '../ui/rows';

const TIMES: readonly TimeOfDay[] = ['dia', 'capvespre', 'nit'];
const TIME_NAME: Record<TimeOfDay, string> = { dia: 'dia', capvespre: 'capvespre', nit: 'nit' };
const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

export interface DarkroomContext {
  /** Pot revelar i entregar ara (és a l'Associació o té l'enviament per correu)? */
  atOffice: boolean;
  emailUnlocked: boolean;
  distanceM: number;
  camera: CameraTierId;
}

/** Foto que s'ha tocat un cop a «Descartar»: el segon toc l'esborra. */
let confirmDiscardId: string | null = null;

function photoCardHtml(p: PhotoMetadata, tag: string, actions: string, off = false): string {
  return `<figure class="roll-photo ${off ? 'is-off' : ''}">
    <img src="${p.dataUrl}" alt="${esc(p.locationName)}" loading="lazy" />
    ${tag ? `<b>${esc(tag)}</b>` : ''}
    <figcaption><strong>${esc(p.locationName)}</strong><small>${p.lens.replace('mm', ' mm')} · ${TIME_NAME[p.timeOfDay]}</small></figcaption>
    <div class="roll-photo-actions">${actions}</div>
  </figure>`;
}

const discardButton = (p: PhotoMetadata) =>
  `<button type="button" data-roll-discard="${p.id}" class="${confirmDiscardId === p.id ? 'is-confirm' : ''}">${
    confirmDiscardId === p.id ? 'Segur?' : 'Descartar'
  }</button>`;

function keepButton(ctl: MissionController, p: PhotoMetadata): string {
  const on = ctl.isSelected(p.id);
  return `<button type="button" data-roll-toggle="${p.id}" aria-pressed="${on}">${on ? '✓ Lliurar' : 'Guardada'}</button>`;
}

const inRoll = (ctl: MissionController, pending: readonly PhotoMetadata[]): PhotoMetadata[] => pending.filter((p) => ctl.store.isInRoll(p.id));

// ----------------------------------------------------------------------------- Laboratori de revelat

export function labHtml(ctl: MissionController, ctx: DarkroomContext, pending: readonly PhotoMetadata[]): string {
  const roll = inRoll(ctl, pending);
  const developed = ctl.getDeveloped().length;
  const { shots } = CAMERA_STORAGE[ctx.camera];
  const left = ctl.getShotsLeft(ctx.camera);
  const canWork = ctx.atOffice || ctx.emailUnlocked;
  const where = ctx.atOffice
    ? 'Ets a l’Associació FFC: ja les pots revelar.'
    : `Ets a ${ctx.distanceM} m de l’Associació FFC.${ctx.emailUnlocked ? ' Pots revelar i entregar per correu.' : ' Quan hi arribis, les fotos es revelaran i es lliuraran soles. Descarta les que no vulguis, o toca «✓ Lliurar» per guardar-ne alguna.'}`;
  const after = storageSpec(ctx.camera) ? `En revelar, tornes a tenir ${shots} disparos, sense cap cost.` : 'Revelar no costa res i fa lloc al mòbil.';

  return `${totalHtml(`${shots - left} de ${shots}`, storageSpec(ctx.camera) ? 'disparos fets amb aquesta càmera' : 'fotos al mòbil', (shots - left) / shots)}
    ${developed > 0 ? linkRow('hq', { icon: 'check', tone: 'done', title: plural(developed, 'foto ja revelada', 'fotos ja revelades'), sub: 'Tria quines entregues i cobra-les.', state: 'Anar al Taulell' }) : ''}
    ${rowGroup(
      'lab-revelar',
      'Per revelar',
      roll.length,
      roll.length
        ? `<p class="mission-note">${where} ${after}</p>
           <div class="roll-grid">${roll.map((p) => photoCardHtml(p, '', keepButton(ctl, p) + discardButton(p), !ctl.isSelected(p.id))).join('')}</div>
           <div class="page-actions"><button type="button" class="is-primary" data-roll-develop ${canWork ? '' : 'disabled'}>Revelar ${plural(roll.length, 'foto', 'fotos')}</button></div>`
        : '<p class="mission-note">No tens cap foto per revelar. Surt al carrer, fes-ne unes quantes i les trobaràs aquí.</p>'
    )}
    <h3 class="page-h">Retocs</h3>
    ${linkRow('mine', { icon: 'photos', title: 'Retocar una foto', sub: 'Llum, contrast, filtres i retall. L’original es conserva i és el que s’entrega.', state: 'Les meves fotos' })}`;
}

// ----------------------------------------------------------------------------- Taulell

/** Fotos ja revelades: s'hi tria què s'entrega. */
function deliveryHtml(ctl: MissionController, ctx: DarkroomContext, pending: readonly PhotoMetadata[]): string {
  const roll = inRoll(ctl, pending).length;
  const developed = ctl.getDeveloped();
  const toLab = roll
    ? `<p class="mission-note">Tens ${plural(roll, 'foto', 'fotos')} per revelar: passa primer pel laboratori.${ctx.atOffice ? '' : ` O vine a l’Associació FFC, a ${ctx.distanceM} m, i es revelaran i lliuraran soles.`}</p>`
    : '';
  if (!developed.length) return toLab || '<p class="mission-note">Ara no tens cap foto per entregar.</p>';

  const selected = ctl.getSelected();
  const mission = ctl.getActive();
  const assignment = mission ? ctl.getAssignment(mission) : {};
  const shotOf = (id: string) => mission?.shots.find((s) => assignment[s.id] === id);
  const batch = new Set(ctl.getBatch().map((p) => p.id));
  const waiting = selected.length - batch.size;
  const missionBox = mission
    ? `<div class="roll-mission"><strong>${esc(mission.title)}</strong>${mission.shots
        .map((s) => {
          const delivered = !!ctl.store.getProgress(mission.id).delivered[s.id];
          const photo = developed.find((p) => p.id === assignment[s.id]);
          const more = ctl.getCandidates(mission, s.id).length;
          return `<div class="roll-slot ${delivered || photo ? 'is-ready' : ''}">
            ${photo ? `<img src="${photo.dataUrl}" alt="" />` : `<i>${delivered ? '✓' : '?'}</i>`}
            <span>${esc((mission.distinctPlaces && photo?.locationName) || s.label)}<small>${delivered ? 'Ja entregada' : photo ? 'Compleix' : 'Encara falta'}</small></span>
            ${!delivered && more > 1 ? `<button type="button" data-roll-cycle="${s.id}">Canviar (${more})</button>` : ''}
          </div>`;
        })
        .join('')}</div>`
    : '';

  return `${toLab}
    <p class="mission-note">L’Associació accepta, de moment, ${DELIVERY_LIMIT} fotos cada vegada.${
      waiting > 0
        ? ` Primer van les de la missió i les més antigues. ${waiting === 1 ? 'L’altra queda' : `Les altres ${waiting} queden`} per a la pròxima entrega. Per fer-hi lloc, toca «✓ Lliurar» en una que no vulguis entregar encara.`
        : ''
    }${ctx.atOffice ? '' : ` Ets a ${ctx.distanceM} m de l’Associació FFC: quan hi arribis, es lliuraran soles.`}</p>
    ${missionBox}
    <div class="roll-grid">${developed
         .map((p) => {
           const on = ctl.isSelected(p.id);
           return photoCardHtml(
             p,
             shotOf(p.id) ? 'Missió' : on && !batch.has(p.id) ? 'Pròxima entrega' : '',
             keepButton(ctl, p) + discardButton(p),
             !batch.has(p.id)
           );
         })
         .join('')}</div>
    <div class="page-actions">
      <button type="button" id="btn-deliver-office" class="is-primary" ${selected.length && ctx.atOffice ? '' : 'disabled'}>Entregar ${plural(batch.size, 'foto', 'fotos')}</button>
      ${ctx.emailUnlocked ? `<button type="button" id="btn-deliver-email" ${selected.length ? '' : 'disabled'}>Enviar per correu</button>` : ''}
    </div>`;
}

export interface CounterContext extends DarkroomContext {
  /** Què acaba de passar (HTML ja escapat). */
  notice: string;
  /** Desglossament de l'última entrega (HTML ja escapat). */
  detailHtml: string;
  profile: PlayerProfile;
  competition: CompetitionType;
  archived: number;
  places: number;
  missionsLeft: number;
  missionsDone: number;
  skillsHtml: string;
}

export function counterHtml(ctl: MissionController, ctx: CounterContext, pending: readonly PhotoMetadata[]): string {
  const { profile } = ctx;
  const delivered = profile.deliveredPhotosCount;
  const goals = [EMBLEM_PHOTOS.emblema_bronze, EMBLEM_PHOTOS.emblema_plata, EMBLEM_PHOTOS.emblema_or];
  const goal = goals.find((n) => delivered < n) ?? goals[goals.length - 1];
  const roll = inRoll(ctl, pending).length;

  const now = Date.now();
  const daysLeft = leagueDaysLeft(now);
  const chosen = COMPETITIONS.find((c) => c.id === ctx.competition && c.bonus > 0);
  const competitions = COMPETITIONS.map((c) => {
    const isOn = c.id === ctx.competition;
    const isShut = c.membersOnly && !profile.isMember;
    return buttonRow(`data-comp="${c.id}" aria-pressed="${isOn}" ${isShut ? 'disabled' : ''}`, {
      icon: isShut ? 'lock' : 'trophy',
      tone: isOn ? 'active' : isShut ? 'locked' : 'todo',
      title: c.name,
      sub: [
        c.bonus > 0 ? `Tema: ${esc(themeText(c, now))}.` : 'Les fotos van només a l’Arxiu, sense extra.',
        c.id === 'lliga_social' ? (daysLeft === 1 ? 'Demà canvia.' : `Canvia d’aquí a ${daysLeft} dies.`) : '',
        esc(c.extra ?? ''),
      ].filter(Boolean).join(' '),
      state: `${c.bonus > 0 ? `${bonusText(c)} punts<br/>` : ''}${isOn ? (c.bonus > 0 ? 'Hi participes' : 'Triat') : isShut ? 'Cal el carnet' : 'Triar'}`,
    });
  }).join('');

  return `${totalHtml(plural(delivered, 'foto', 'fotos'), `${delivered === 1 ? 'entregada' : 'entregades'} a l’Arxiu`, delivered / goal)}
    ${ctx.notice ? `<div class="page-alert" role="status">${ctx.notice}</div>` : ''}${ctx.detailHtml}
    <section class="mission-now"><h3>Per entregar</h3>${deliveryHtml(ctl, ctx, pending)}</section>
    <h3 class="page-h">Departaments</h3>
    ${linkRow('lab', { icon: 'lab', tone: roll ? 'active' : 'todo', title: 'Laboratori de revelat', sub: 'Revela les fotos i descarta les que no vulguis.', state: roll ? `${roll} per revelar` : '' })}
    ${linkRow('archive', { icon: 'archive', title: 'Arxiu patrimonial', sub: 'Els llocs de Calella que ja tenen foto teva i els que falten.', state: `${ctx.archived} de ${ctx.places}` })}
    ${linkRow('notebook', { icon: 'notebook', title: 'Encàrrecs', sub: 'La llista és al Quadern.', state: `${ctx.missionsLeft} per fer, ${plural(ctx.missionsDone, 'fet', 'fets')}` })}
    ${foldRow(
      'carnet',
      { icon: 'card', tone: profile.isMember ? 'done' : 'todo', title: 'Carnet de soci', sub: 'Obre la Lliga Social, els emblemes i les insígnies.', state: profile.isMember ? 'Actiu' : 'No en tens' },
      profile.isMember
        ? '<p>Ja formes part de l’Associació FFC. El carnet és per sempre: no caduca ni s’ha de renovar.</p>'
        : `<p>És gratuït i per sempre. Sense carnet pots fer fotos, entregar-les i comprar equip igualment.</p>
       <div class="page-actions"><button type="button" id="btn-join-member" class="is-primary">Fer-me soci/a</button></div>`
    )}
    ${rowGroup('habilitats', 'Habilitats', '', ctx.skillsHtml)}
    ${rowGroup(
      'concursos',
      'Concursos',
      chosen ? esc(chosen.name) : '',
      `<p class="mission-note">Tria un concurs i surt a fer fotos del seu tema: les que facis a partir d’ara hi participen soles. En entregar-les, les que són del tema valen més punts; les altres cobren els de sempre. Dins del visor, la copa 🏆 et diu si la foto hi compta.</p>${competitions}`
    )}`;
}

// ----------------------------------------------------------------------------- Arxiu patrimonial

export interface ArchiveContext {
  locations: readonly CalellaLocation[];
  isPhotographed: (locationId: string) => boolean;
  /** Fotos del jugador que encara es conserven, de la més nova a la més antiga. */
  photos: readonly PhotoMetadata[];
  /** Tot el que s'ha entregat, encara que la imatge ja no es conservi. */
  records: readonly ArchiveRecord[];
}

/** Miniatures que s'ensenyen de cada lloc; la resta són a «Les meves fotos». */
const MAX_THUMBS = 8;

function lightHtml(seen: ReadonlySet<TimeOfDay>): string {
  return `<ul class="arch-light">${TIMES.map((t) => `<li class="${seen.has(t) ? 'is-on' : ''}">${seen.has(t) ? uiIcon('check') : ''}${seen.has(t) ? '' : 'Falta: '}${TIME_NAME[t]}</li>`).join('')}</ul>`;
}

const joinAnd = (list: string[]): string => (list.length < 2 ? list.join('') : `${list.slice(0, -1).join(', ')} i ${list[list.length - 1]}`);

function placeRow(l: CalellaLocation, ctx: ArchiveContext, photosOf: Map<string, PhotoMetadata[]>, recordsOf: Map<string, ArchiveRecord[]>): string {
  const isDone = ctx.isPhotographed(l.id);
  const photos = photosOf.get(l.id) ?? [];
  const records = recordsOf.get(l.id) ?? [];
  const seen = new Set<TimeOfDay>([...photos, ...records].map((p) => p.timeOfDay));
  const total = new Set([...photos, ...records].map((p) => p.id)).size;
  const actions = `<div class="page-actions">
      <button type="button" class="${isDone ? '' : 'is-primary'}" data-archive-mark="${l.id}">Marcar al mapa</button>
      <button type="button" data-archive-guide="${l.id}">Com arribar-hi</button>
    </div>`;
  const facts = `<p class="mission-from">${esc(l.address)} · ${esc(l.style)} · ${esc(l.era)}</p>`;
  if (!isDone) {
    return foldRow(`arxiu-${l.id}`, { icon: 'photo', title: l.name, sub: `${esc(l.style)} · ${esc(l.era)}`, state: 'Falta' }, `${facts}<p class="mission-hint">💡 ${esc(l.photoTips)}</p>${actions}`);
  }
  return foldRow(
    `arxiu-${l.id}`,
    {
      icon: 'check',
      tone: 'done',
      title: l.name,
      thumb: photos[0] && thumbHtml(photos[0].id, ''),
      sub: `${plural(total, 'foto', 'fotos')} · ${joinAnd(TIMES.filter((t) => seen.has(t)).map((t) => TIME_NAME[t]))}`,
      state: 'Fotografiat',
    },
    `${facts}
     <div class="arch-photos">${photos.slice(0, MAX_THUMBS).map((p) => thumbHtml(p.id, esc(l.name))).join('')}</div>
     ${lightHtml(seen)}
     <p class="mission-note">Una foto nova amb una altra llum, un altre temps o una altra estació val més punts que repetir la mateixa.</p>
     ${actions}`
  );
}

function groupByPlace<T extends { locationId?: string | null }>(items: readonly T[]): Map<string, T[]> {
  const map = new Map<string, T[]>();
  for (const item of items) {
    if (!item.locationId) continue;
    const list = map.get(item.locationId);
    if (list) list.push(item);
    else map.set(item.locationId, [item]);
  }
  return map;
}

export function archiveHtml(ctx: ArchiveContext): string {
  const photosOf = groupByPlace(ctx.photos);
  const recordsOf = groupByPlace(ctx.records);
  const done = ctx.locations.filter((l) => ctx.isPhotographed(l.id));
  const left = ctx.locations.filter((l) => !ctx.isPhotographed(l.id));
  const byZone = (list: readonly CalellaLocation[]): string =>
    ZONES.flatMap((zone) => {
      const places = list.filter((l) => zoneOf(l.id) === zone.id);
      return places.length ? [`<h4>${esc(zone.title)} <small>${plural(places.length, 'lloc', 'llocs')}</small></h4>${places.map((l) => placeRow(l, ctx, photosOf, recordsOf)).join('')}`] : [];
    }).join('');
  return `${totalHtml(`${done.length} de ${ctx.locations.length}`, 'llocs fotografiats', done.length / ctx.locations.length)}
    ${rowGroup('arxiu-fets', 'A l’Arxiu', done.length, byZone(done) || '<p class="mission-note">Encara cap. Fotografia un lloc de la llista de sota i el trobaràs aquí amb les teves fotos.</p>')}
    ${rowGroup('arxiu-falten', 'Encara hi falten', left.length, byZone(left) || '<p class="mission-note">Cap: tens tota la col·lecció.</p>')}`;
}

// ----------------------------------------------------------------------------- Fotos de la comunitat

const STARS = [1, 2, 3, 4, 5] as const;

export function communityHtml(entries: readonly CommunityPhotoEntry[], subjectName: (id: LivingSubjectType) => string): string {
  if (!entries.length) return '<p class="page-note">Encara no hi ha cap foto. Fes-ne una amb el Modo Foto i sortirà aquí.</p>';
  return entries
    .map((e) => {
      const vote = e.isOwnPhoto
        ? `<p>${e.ownStatus === 'pendent' ? 'Teva, encara per entregar' : 'Teva, ja entregada'}</p>`
        : `<div class="com-vote" role="group" aria-label="Posa-hi nota">${STARS.map(
            (n) =>
              `<button type="button" data-photo-id="${e.id}" data-stars="${n}" class="${e.myVote === n ? 'is-active' : ''}" aria-label="${plural(n, 'estrella', 'estrelles')}" ${e.myVote !== undefined ? 'disabled' : ''}>${n} ★</button>`
          ).join('')}</div>`;
      return `<article class="com-card">
        <img src="${e.dataUrl}" alt="${esc(e.locationName)}" loading="lazy" />
        <header><strong>${esc(e.locationName)}</strong><b>★ ${e.starsAvg.toFixed(1).replace('.', ',')} <small>(${e.votesCount})</small></b></header>
        <p>${esc(e.authorAlias)} · ${e.lens.replace('mm', ' mm')} · ${e.shutterLabel} · ${e.apertureLabel} · ISO ${e.iso}</p>
        ${e.livingSubjects?.length ? `<p>S’hi veu: ${e.livingSubjects.map((id) => esc(subjectName(id))).join(', ')}</p>` : ''}
        ${vote}
        <footer><button type="button" data-focus-osm="${e.id}">Veure-la al mapa</button><a href="${e.osmUrl}" target="_blank" rel="noopener noreferrer">Des d’on s’ha fet</a>${e.subjectOsmUrl ? `<a href="${e.subjectOsmUrl}" target="_blank" rel="noopener noreferrer">El motiu</a>` : ''}</footer>
      </article>`;
    })
    .join('');
}

// ----------------------------------------------------------------------------- Accions

export interface DarkroomActions {
  onDevelop: () => void;
  onDiscard: (photoId: string) => void;
  onDeliver: (method: 'presencial' | 'email') => void;
  refresh: () => void;
}

export function bindDarkroom(root: HTMLElement, ctl: MissionController, a: DarkroomActions): void {
  root.querySelector('[data-roll-develop]')?.addEventListener('click', () => a.onDevelop());
  root.querySelector('#btn-deliver-office')?.addEventListener('click', () => a.onDeliver('presencial'));
  root.querySelector('#btn-deliver-email')?.addEventListener('click', () => a.onDeliver('email'));
  root.querySelectorAll<HTMLButtonElement>('[data-roll-toggle]').forEach((b) =>
    b.addEventListener('click', () => {
      ctl.toggleSelected(b.dataset.rollToggle!);
      a.refresh();
    })
  );
  root.querySelectorAll<HTMLButtonElement>('[data-roll-cycle]').forEach((b) =>
    b.addEventListener('click', () => {
      const mission = ctl.getActive();
      if (mission) ctl.cycleCandidate(mission, b.dataset.rollCycle!);
      a.refresh();
    })
  );
  root.querySelectorAll<HTMLButtonElement>('[data-roll-discard]').forEach((b) =>
    b.addEventListener('click', () => {
      const id = b.dataset.rollDiscard!;
      if (confirmDiscardId === id) {
        confirmDiscardId = null;
        a.onDiscard(id);
      } else confirmDiscardId = id;
      a.refresh();
    })
  );
}
