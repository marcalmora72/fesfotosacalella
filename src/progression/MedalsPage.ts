/** Pàgina «Medalles» del Quadern: què s'ha guanyat, per què, i què falta. */
import './medals.css';
import type { PlayerProfile } from '../types';
import type { MissionController } from '../missions/MissionController';
import { MEDAL_MARK, medalOf, type Mission } from '../missions/MissionLogic';
import { uiIcon } from '../ui/icons';
import { BADGES, EMBLEM_PHOTOS, type BadgeInfo } from './Badges';
import { BIKE_RACES, formatTime } from './BikeRace';
import { medalTitle, type Medal } from './Medal';
import { PORTRAIT_MEDAL_PHOTOS } from './Popularity';
import type { RaceStore } from './RaceStore';

export interface MedalSources {
  profile: PlayerProfile;
  missions: MissionController;
  races: RaceStore;
  /** Fotos fetes a persones, lliurades. */
  people: number;
}

const missionsWithMedal = (missions: MissionController): Mission[] => missions.getMissions().filter((m) => missions.getMedal(m));

/** Emblemes, medalles d'encàrrecs i medalles de curses: el número del marcador. */
export function countMedals({ profile, missions, races }: MedalSources): number {
  const badges = BADGES.filter((b) => profile.badges.includes(b.id)).length;
  return badges + missionsWithMedal(missions).length + BIKE_RACES.filter((r) => races.getMedal(r)).length;
}

const mark = (n: number): string => n.toLocaleString('ca-ES', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/** Per què un encàrrec val la medalla que té, en poques paraules. */
export function missionMedalWhy(missions: MissionController, mission: Mission): string {
  const medal = missions.getMedal(mission);
  if (!medal) return '';
  const { status, delivered } = missions.store.getProgress(mission.id);
  const shots = Object.values(delivered);
  // Les fotos desades només expliquen la medalla si són les que la van guanyar
  if (status === 'claimed' && shots.length > 0 && medalOf(delivered) === medal) {
    const average = shots.reduce((sum, d) => sum + (d.mark ?? 0), 0) / shots.length;
    const extra = shots.some((d) => d.extraMet);
    const has = [average >= MEDAL_MARK ? `nota mitjana de ${mark(average)}` : '', extra ? 'l’extra complert' : ''].filter(Boolean);
    return `per les fotos demanades${has.length ? `, amb ${has.join(' i ')}` : ''}`;
  }
  if (medal === 'or') return `per les fotos demanades, amb l’extra complert i una nota mitjana de ${MEDAL_MARK} o més`;
  if (medal === 'plata') return `per les fotos demanades, amb l’extra complert o una nota mitjana de ${MEDAL_MARK} o més`;
  return 'per les fotos demanades';
}

const capital = (s: string): string => s[0].toUpperCase() + s.slice(1);

const item = (kind: Medal | 'badge' | 'off', title: string, text: string, progress = ''): string =>
  `<li class="is-${kind}"><i>${uiIcon(kind === 'off' ? 'lock' : 'medal')}</i><span><strong>${title}</strong><small>${text}</small>${progress}</span></li>`;

const EMBLEM_METAL: Partial<Record<string, Medal>> = { emblema_bronze: 'bronze', emblema_plata: 'plata', emblema_or: 'or' };

function missingBadge(b: BadgeInfo, delivered: number, people: number): string {
  const isPortrait = b.id === 'retratista';
  const target = isPortrait ? PORTRAIT_MEDAL_PHOTOS : (EMBLEM_PHOTOS as Partial<Record<string, number>>)[b.id];
  // Sense carnet de soci el recompte pot haver passat el llindar: el que falta és el carnet
  const progress = target ? `<em>${Math.min(isPortrait ? people : delivered, target)} de ${target} fotos</em>` : '';
  return item('off', b.name, capital(b.why), progress);
}

export function medalsHtml({ profile, missions, races, people }: MedalSources): string {
  const won = BADGES.filter((b) => profile.badges.includes(b.id));
  const left = BADGES.filter((b) => !profile.badges.includes(b.id));
  const earned = [
    ...won.map((b) => item(EMBLEM_METAL[b.id] ?? 'badge', b.name, `Per ${b.why}`)),
    ...missionsWithMedal(missions).map((m) => {
      const medal = missions.getMedal(m)!;
      return item(medal, `${medalTitle(medal)} · ${m.title}`, capital(missionMedalWhy(missions, m)));
    }),
    ...BIKE_RACES.flatMap((r) => {
      const medal = races.getMedal(r);
      return medal ? [item(medal, `${medalTitle(medal)} · ${r.title}`, `Per arribar en ${formatTime(races.getBest(r)!)}`)] : [];
    }),
  ];
  const member = profile.isMember
    ? ''
    : '<p class="medals-note"><b>Cal el carnet de soci.</b> Els emblemes i les insígnies només es guanyen sent soci o sòcia de l’Associació FFC (menys el Diploma d’Enquadrament). Un cop el tinguis, compten també les fotos que ja has entregat.</p>';
  return `<section class="medals"><h3>Les que tens <b>${earned.length}</b></h3>
      ${earned.length ? `<ul>${earned.join('')}</ul>` : '<p class="medals-note">Encara cap. Acaba un encàrrec del Quadern i tindràs la primera.</p>'}
    </section>
    ${left.length ? `<section class="medals"><h3>Et falten <b>${left.length}</b></h3>${member}<ul>${left.map((b) => missingBadge(b, profile.deliveredPhotosCount, people)).join('')}</ul></section>` : ''}
    <p class="medals-note">Cada encàrrec i cada cursa de bici també té medalla de Bronze, Plata o Or: les trobaràs a Encàrrecs i a Progrés.</p>`;
}
