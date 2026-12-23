/**
 * Curses de bici de punt a punt: lògica pura (sense DOM ni Three.js).
 *
 * De l'usuari (23-12-2026): circuits cronometrats del Passeig al Far i pujada a Les Torretes, amb
 * medalles, i «cal fer foto». Els temps i els punts són una proposta: els temps surten de recórrer el
 * traçat amb la bici de passeig sense errors (72 i 50 s amb esprint, 85 i 62 s sense).
 */
export type Medal = 'bronze' | 'plata' | 'or';

export interface BikeRace {
  id: string;
  title: string;
  /** Lloc de sortida (el punt del carrer més proper) i d'arribada, amb el seu `id` de locations.json. */
  from: string;
  to: string;
  /** Com es diu el punt de sortida. */
  startName: string;
  hint: string;
  /** Temps màxim (s) de cada medalla. */
  limits: Record<Medal, number>;
}

export const BIKE_RACES: readonly BikeRace[] = [
  {
    id: 'passeig_far',
    title: 'Del Passeig al Far',
    from: 'passeig_manuel_puigvert',
    to: 'far_de_calella',
    startName: 'Passeig de Manuel Puigvert',
    hint: '1,5 km, pla fins a la pujada final',
    limits: { or: 90, plata: 120, bronze: 165 },
  },
  {
    id: 'pujada_torretes',
    title: 'Pujada a Les Torretes',
    from: 'far_de_calella',
    to: 'les_torretes',
    startName: 'Passeig de Garbí, sota el Far',
    hint: 'Curta i costeruda: busca el pas entre les cases',
    limits: { or: 65, plata: 85, bronze: 120 },
  },
];

export const RACE_TUNING = {
  startRadiusM: 14,
  finishRadiusM: 30,
  /** Fins on val la foto de l'arribada; més enllà, la cursa es perd. */
  photoRadiusM: 90,
  /** Un salt més llarg entre dos fotogrames és un viatge ràpid. */
  jumpM: 25,
  /** El jugador no avança més que això per fotograma: el rellotge tampoc. */
  maxStepSec: 0.1,
} as const;

export const MEDALS: readonly Medal[] = ['bronze', 'plata', 'or'];
export const MEDAL_NAMES: Record<Medal, string> = { bronze: 'Bronze', plata: 'Plata', or: 'Or' };
/** Punts totals de cada medalla. En millorar-la només es paga la diferència. */
export const MEDAL_POINTS: Record<Medal, number> = { bronze: 15, plata: 30, or: 50 };

/** Millor medalla que encara permet aquest temps, o null. Compta el segon que es veu al rellotge. */
export function medalFor(race: BikeRace, timeSec: number): Medal | null {
  return [...MEDALS].reverse().find((m) => Math.floor(timeSec) <= race.limits[m]) ?? null;
}

export function pointsFor(medal: Medal | null, previous: Medal | null): number {
  const total = (m: Medal | null) => (m ? MEDAL_POINTS[m] : 0);
  return Math.max(0, total(medal) - total(previous));
}

export function formatTime(sec: number): string {
  const s = Math.floor(sec);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** toStart: anar a la sortida · ready: esperant que arrenqui · running: en cursa · photo: falta la foto. */
export type RacePhase = 'toStart' | 'ready' | 'running' | 'photo';
export type RaceEvent = 'started' | 'arrived' | 'cancelled' | 'left';

interface Point {
  x: number;
  z: number;
}

export class RaceRun {
  phase: RacePhase = 'toStart';
  timeSec = 0;
  private last: Point | null = null;

  constructor(
    readonly race: BikeRace,
    readonly start: Point,
    readonly finish: Point
  ) {}

  /** On s'ha d'anar ara, o null si ja s'hi és. */
  getGoal(): Point | null {
    if (this.phase === 'toStart') return this.start;
    return this.phase === 'running' ? this.finish : null;
  }

  private reset(event: RaceEvent): RaceEvent {
    this.phase = 'toStart';
    this.timeSec = 0;
    return event;
  }

  update(dt: number, me: Point, mode: string): RaceEvent | null {
    const far = (p: Point) => Math.hypot(p.x - me.x, p.z - me.z);
    const jumped = !!this.last && far(this.last) > RACE_TUNING.jumpM;
    this.last = { x: me.x, z: me.z };
    const onBike = mode === 'bici';
    if (this.phase === 'running') {
      if (jumped || mode === 'patinet') return this.reset('cancelled');
      this.timeSec += Math.min(dt, RACE_TUNING.maxStepSec);
      if (!onBike || far(this.finish) > RACE_TUNING.finishRadiusM) return null;
      this.phase = 'photo';
      return 'arrived';
    }
    if (this.phase === 'photo') return this.canPhotoCount(me) ? null : this.reset('left');
    const atStart = far(this.start) <= RACE_TUNING.startRadiusM;
    if (this.phase === 'ready' && !atStart && onBike && !jumped) {
      this.phase = 'running';
      this.timeSec = 0;
      return 'started';
    }
    this.phase = atStart && onBike ? 'ready' : 'toStart';
    return null;
  }

  canPhotoCount(me: Point): boolean {
    return this.phase === 'photo' && Math.hypot(this.finish.x - me.x, this.finish.z - me.z) <= RACE_TUNING.photoRadiusM;
  }
}

/** Què diu la targeta de dalt a l'esquerra. El rellotge va al títol, que canvia sense animació. */
export function raceCardText(run: RaceRun, mode: string): { title: string; step: string } {
  const { race } = run;
  const medal = medalFor(race, run.timeSec);
  if (run.phase === 'running') {
    return {
      title: `${race.title} · ${formatTime(run.timeSec)}`,
      step: medal ? `${MEDAL_NAMES[medal]} fins a ${formatTime(race.limits[medal])}` : 'Fora de temps: arriba igualment o torna-hi',
    };
  }
  if (run.phase === 'photo') {
    return {
      title: `Arribada · ${formatTime(run.timeSec)}${medal ? ` · ${MEDAL_NAMES[medal]}` : ''}`,
      step: medal ? 'Fes una foto aquí perquè compti' : 'Fora de temps: torna a la sortida per repetir-la',
    };
  }
  const title = `Cursa: ${race.title}`;
  if (run.phase === 'ready') return { title, step: 'A punt: el temps comença quan arrenquis' };
  return { title, step: mode === 'bici' ? 'Ves a la sortida' : 'Ves a la sortida i puja a la bici' };
}
