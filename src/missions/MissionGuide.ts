/**
 * Pas següent de la missió en curs: lògica pura. La targeta de dalt a l'esquerra n'ensenya
 * només un, amb la distància, i el GPS porta al mateix lloc.
 */
import type { TimeOfDay } from '../types';
import type { Mission, MissionShot } from './MissionLogic';

export interface GuideContext {
  mission: Mission;
  /** Fotos demanades que encara no s'han fet. */
  openShots: readonly MissionShot[];
  /** Nom curt del lloc on toca anar ara. */
  placeName: string;
  /** És al lloc i el veu. */
  atPlace: boolean;
  hasGear: boolean;
  /** «Targeta plena», «Mòbil ple»… si no hi cap cap més foto. */
  storageFull: string | null;
  timeOfDay: TimeOfDay;
  /** El que falta per lliurar està marcat com a «Guardada»: no es lliurarà sol. */
  onlyKept: boolean;
}

export interface GuideStep {
  text: string;
  /** On porta el GPS. */
  goal: 'place' | 'hq';
  /** Ja hi és: no cal dir la distància. */
  arrived: boolean;
}

const TIME_NAME: Record<TimeOfDay, string> = { dia: 'el dia', capvespre: 'el capvespre', nit: 'la nit' };

/** «al Mercat Municipal», «a l'Església», «a la Fàbrica», «a Can Basart»… */
export function toPlace(name: string): string {
  const article = /^(Els|Les|El|La) (.+)$/.exec(name);
  if (article) return { El: 'al', Els: 'als', La: 'a la', Les: 'a les' }[article[1]]! + ` ${article[2]}`;
  if (/^(Església|Antiga|Escola|Estació|Associació|Hostal|Escorxador)/.test(name)) return `a l’${name}`;
  if (/^[Aa]vinguda/.test(name)) return `a l’${name}`;
  if (/^(Riera|Rambla|Ronda|Carretera|Travessera|Baixada|Pujada|Fàbrica|Capella|Capelleta|Casa|Torre|Piscina|Platja|Benzinera|[Pp]laça|Sortida|Biblioteca)\b/.test(name)) return `a la ${name}`;
  if (/^Piscines/.test(name)) return `a les ${name}`;
  if (/^([Cc]arrer|Camí|[Pp]assatge|Torrent|Pont|[Pp]unt|Mercat|Far|Teatre|Passeig|Museu|Parc|Refugi|Convent|Mas|Monòlit|Mirador|Memorial|Finestral|Jaciment)/.test(name)) return `al ${name}`;
  return `a ${name}`;
}

export function missionStep(c: GuideContext): GuideStep {
  const toHq = (text: string): GuideStep => ({ text, goal: 'hq', arrived: false });
  if (c.openShots.length === 0) return toHq(c.onlyKept ? 'Tens fotos guardades: marca-les per lliurar a l’Associació FFC' : 'Torna a l’Associació FFC');
  if (!c.hasGear) return toHq(`Aconsegueix ${c.mission.gearName ?? 'l’equip que falta'} a l’Associació FFC`);
  if (c.storageFull) return toHq(`${c.storageFull}: torna a l’Associació FFC`);
  if (!c.atPlace) return { text: `Ves ${toPlace(c.placeName)}`, goal: 'place', arrived: false };

  // En una missió de diversos llocs, aquí només se'n fa una
  const here = c.openShots.filter((s) => s.placeId === c.openShots[0].placeId);
  const shots = c.mission.distinctPlaces ? here.slice(0, 1) : here;
  const what =
    shots.length === 1
      ? `1 foto${shots[0].short ? `: ${shots[0].short}` : ' del lloc'}`
      : `${shots.length} fotos (${shots.map((s) => s.short ?? s.label).join(' + ')})`;
  const times = shots[0].conditions.timeOfDay;
  const wait = times && !times.includes(c.timeOfDay) && shots.every((s) => s.conditions.timeOfDay);
  return { text: wait ? `Espera ${TIME_NAME[times[0]]} i fes ${what}` : `Fes ${what}`, goal: 'place', arrived: true };
}
