/** Pàgina «Estadístiques» del menú: tot el que s'ha fet a la partida, amb números. */
import './stats.css';
import type { ArchiveRecord } from '../ArchiveHistory';
import { formatKm } from '../mobility/MobilityModes';
import type { MissionController } from '../missions/MissionController';
import type { NatureAlbum } from '../nature/NatureAlbum';
import { SPECIES } from '../nature/species';
import { BIKE_RACES, formatTime } from '../progression/BikeRace';
import { countMedals } from '../progression/MedalsPage';
import { CHALLENGES, PHOTOGRAPHER_RANKS } from '../progression/ProgressionLogic';
import type { ProgressionStore } from '../progression/ProgressionStore';
import type { RaceStore } from '../progression/RaceStore';
import type { PlayerProfile } from '../types';
import { uiIcon } from '../ui/icons';
import type { PlayLog } from './PlayLog';

const COURSE_PRACTICES = 16;

export interface StatsSources {
  profile: PlayerProfile;
  log: PlayLog;
  progression: ProgressionStore;
  missions: MissionController;
  races: RaceStore;
  nature: NatureAlbum;
  /** Totes les fotos lliurades, sense imatge. */
  archive: readonly ArchiveRecord[];
  pendingPhotos: number;
  /** Llocs del catàleg: id i nom. */
  places: ReadonlyMap<string, string>;
  stopCount: number;
}

interface Row {
  label: string;
  value: string;
  /** Comptat des que hi ha estadístiques, no des del principi de la partida. */
  isRecent?: boolean;
  note?: string;
  /** Part del total, de 0 a 1: es dibuixa com una barra. */
  share?: number;
}

const num = (n: number): string => Math.floor(n).toLocaleString('ca-ES');
const of = (n: number, total: number): string => `${num(n)} de ${num(total)}`;

export function formatPlayTime(sec: number): string {
  const min = Math.floor(sec / 60);
  return min < 60 ? `${min} min` : `${num(min / 60)} h ${min % 60} min`;
}

function rowHtml(r: Row, since: string): string {
  const notes = [r.note, r.isRecent && since].filter(Boolean).join(' · ');
  const bar = r.share === undefined ? '' : `<i class="stats-bar"><i style="width:${Math.round(r.share * 100)}%"></i></i>`;
  return `<li><span>${r.label}${notes ? `<small>${notes}</small>` : ''}</span><b>${r.value}</b>${bar}</li>`;
}

/** El lloc amb més fotos lliurades, si n'hi ha cap de repetit. */
function favouritePlace(s: StatsSources): Row[] {
  const counts = new Map<string, number>();
  for (const { locationId } of s.archive) if (locationId && s.places.has(locationId)) counts.set(locationId, (counts.get(locationId) ?? 0) + 1);
  const [id, n] = [...counts].reduce<[string, number]>((a, b) => (b[1] > a[1] ? b : a), ['', 1]);
  return id ? [{ label: 'El lloc que més has fotografiat', value: `${num(n)} fotos`, note: s.places.get(id) }] : [];
}

export function statsHtml(s: StatsSources): string {
  const { profile, progression, missions, races, archive } = s;
  const { stats } = progression;
  const c = s.log.counts;
  const km = progression.getDistances();
  const totalM = km.a_peu + km.patinet + km.bici;
  const share = (m: number) => (totalM > 0 ? m / totalM : 0);
  const inLight = (t: ArchiveRecord['timeOfDay']) => num(archive.filter((p) => p.timeOfDay === t).length);
  const photographed = new Set(archive.map((p) => p.locationId).filter((id) => id && s.places.has(id)));
  const allMissions = missions.getMissions();
  // El compta el fil de la popularitat; les partides d'abans no el tenen
  const people = (stats as { people?: number }).people;
  const since = s.log.since === null ? '' : `des del ${new Date(s.log.since).toLocaleDateString('ca-ES', { day: 'numeric', month: 'long' })}`;

  const tile = (icon: string, value: string, label: string) =>
    `<li><i>${uiIcon(icon)}</i><span><strong>${value}</strong><small>${label}</small></span></li>`;
  const card = (title: string, rows: Row[]) =>
    `<section><h3>${title}</h3><ul>${rows.map((r) => rowHtml(r, since)).join('')}</ul></section>`;

  return `<ul class="stats-top">
      ${tile('distance', formatKm(totalM), 'recorreguts')}
      ${tile('photos', num(profile.deliveredPhotosCount), profile.deliveredPhotosCount === 1 ? 'foto lliurada' : 'fotos lliurades')}
      ${tile('medal', num(countMedals(s)), 'medalles i insígnies')}
      ${tile('points', num(profile.tickets), 'punts ara mateix')}
    </ul>
    <div class="stats-grid">
      ${card('Recorregut', [
        { label: 'A peu', value: formatKm(km.a_peu), share: share(km.a_peu) },
        { label: 'En bici', value: formatKm(km.bici), share: share(km.bici) },
        { label: 'En patinet i monopatí', value: formatKm(km.patinet), share: share(km.patinet) },
        { label: 'Millor tram en patinet sense xocar', value: stats.scooterBestM < 1000 ? `${num(stats.scooterBestM)} m` : formatKm(stats.scooterBestM) },
        { label: 'Viatges en Carrilet', value: num(c.carriletTrips), isRecent: true },
        { label: 'Km en Carrilet', value: formatKm(c.carriletM), note: 'en línia recta', isRecent: true },
      ])}
      ${card('Fotos', [
        { label: 'Fetes', value: num(c.shots), isRecent: true },
        { label: 'Lliurades a l’Associació FFC', value: num(profile.deliveredPhotosCount) },
        { label: 'Per lliurar', value: num(s.pendingPhotos) },
        { label: 'Inèdites', value: num(stats.unseen), note: 'l’Arxiu encara no les tenia' },
        ...(people === undefined ? [] : [{ label: 'A persones', value: num(people) }]),
        { label: 'Selfies', value: num(c.selfies), isRecent: true },
        { label: 'Amb nota de 8,5 o més', value: num(stats.top) },
      ])}
      ${card('Llum i tècnica', [
        { label: 'Fotos de dia', value: inLight('dia') },
        { label: 'Fotos al capvespre', value: inLight('capvespre') },
        { label: 'Fotos de nit', value: inLight('nit') },
        { label: 'Fotos amb pluja', value: num(archive.filter((p) => p.weather === 'plujos' || p.weather === 'temporal_llevant').length) },
        { label: 'Amb teleobjectiu', value: num(archive.filter((p) => parseInt(p.lens, 10) >= 85).length), note: '85 mm o més' },
        { label: 'En blanc i negre', value: num(stats.bw) },
      ])}
      ${card('Descobertes', [
        { label: 'Llocs descoberts', value: of(stats.landmarks.filter((id) => s.places.has(id)).length, s.places.size) },
        { label: 'Llocs fotografiats', value: of(photographed.size, s.places.size) },
        { label: 'Parades del Carrilet visitades', value: of(stats.stops.length, s.stopCount) },
        { label: 'Ocells i arbres a l’àlbum', value: of(s.nature.getCount(), SPECIES.length) },
        ...favouritePlace(s),
      ])}
      ${card('Fites', [
        { label: 'Rang de Fotògraf', value: PHOTOGRAPHER_RANKS[progression.getRank()].name },
        { label: 'Encàrrecs fets', value: of(allMissions.filter((m) => missions.isDone(m.id)).length, allMissions.length) },
        {
          label: 'Rangs de desafiament',
          value: of(CHALLENGES.reduce((n, ch) => n + progression.getDone(ch.id), 0), CHALLENGES.reduce((n, ch) => n + ch.ranks.length, 0)),
        },
        { label: 'Pràctiques del curs', value: of(profile.completedCourseExercises.length, COURSE_PRACTICES) },
        ...BIKE_RACES.map((r) => {
          const best = races.getBest(r);
          return { label: `Cursa «${r.title}»`, value: best === null ? 'sense temps' : formatTime(best) };
        }),
      ])}
      ${card('Punts i temps', [
        { label: 'Punts guanyats', value: num(c.earned), isRecent: true },
        { label: 'Punts gastats', value: num(c.spent), isRecent: true },
        { label: 'Temps de joc', value: formatPlayTime(c.playSec), isRecent: true },
        { label: 'Dies que has jugat', value: num(c.days), isRecent: true },
      ])}
    </div>
    ${since ? `<p class="stats-note">El que diu «${since}» no es comptava abans d’aquell dia: el que havies fet fins llavors no hi surt.</p>` : ''}`;
}
