/**
 * TutorialController — Tutorial per capítols, un missatge cada vegada.
 *
 * - Cada pas demana una acció de debò: quan el jugador la fa, surt el missatge següent.
 * - Mentre dura, la resta del joc queda bloquejada (`allows()`); el menú, desar i sortir, mai.
 * - Es pot saltar un capítol o tot el tutorial en qualsevol moment.
 * - Es juga amb la mateixa partida: les fotos i els punts són els de debò, i repetir un capítol
 *   no dona cap premi propi (la missió només es cobra un cop i les fotos repetides paguen menys).
 * - El contingut és a TutorialSteps.ts i el missatge a TutorialCard.ts. Tot el que cal saber del joc
 *   passa per `TutorialHost`, que implementa main.ts.
 */
import type { TutorialProgress } from '../ProfileStore';
import type { HudObjective } from '../ui/hud/GameHud';
import { TutorialCard, type CardButton, type CardContent } from './TutorialCard';
import {
  TUTORIAL_CHAPTERS,
  findDetour,
  type Detour,
  type KeyText,
  type StepProgress,
  type TutorialChapter,
  type TutorialHost,
  type TutorialPlace,
  type TutorialStep,
} from './TutorialSteps';

export interface TutorialStorage {
  get(): TutorialProgress | null;
  set(progress: TutorialProgress): void;
}

export type ChapterStatus = 'pending' | 'done' | 'skipped';

const TUNING = {
  /** Estona que es veu cada missatge abans d'esvair-se (s). Decisió de l'usuari. */
  showSec: 5,
  /** Durada de l'esvaïment (s); la mateixa que a tutorial.css. */
  fadeSec: 0.4,
  /** Sense avançar durant aquesta estona, el missatge torna a sortir; cada cop s'espera el doble (s). */
  remindSec: 40,
  /** Pausa amb el «Fet!» abans del pas següent (s). */
  tickSec: 0.7,
  /** El mateix, quan el «Fet!» porta un resultat per llegir, com els punts guanyats (s). */
  resultSec: 3,
  /** Sense acostar-se al lloc durant aquesta estona, s'ofereix portar-hi el jugador (s). */
  stallSec: 40,
  /** Metres que cal acostar-se perquè compti com a avenç. */
  stallGainM: 4,
  /** Si s'allunya això més que al principi, es torna al jugador davant del lloc (m). */
  leashM: 180,
  /** Un salt més gran que això en un fotograma és un viatge, no caminar (m). */
  maxStepM: 4,
  /** Segons que queda armat el botó de saltar (cal prémer-lo dues vegades). */
  skipArmSec: 4,
  /** Aire entre el missatge i el cap (px). */
  headGapPx: 14,
  /** Aire de més que s'hi pot afegir per no tapar el carrer (px). */
  headMaxGapPx: 60,
};

/** Sempre disponibles: menú (Esc), so, i el que hi ha al peu del menú. */
const ALWAYS_ALLOWED = new Set(['menu', 'sound', 'view', 'streets', 'restart', 'exit']);

type Phase = 'intro' | 'step' | 'end';

export class TutorialController {
  private readonly card: TutorialCard;
  private phase: Phase | null = null;
  private chapterIdx = 0;
  private stepIdx = 0;
  private readonly seen = new Set<string>();
  private progress: StepProgress;
  private detour: Detour | null = null;
  /** Segons que falten per passar al pas següent, un cop fet; null si encara no s'ha fet. */
  private tick: number | null = null;
  /** Resultat que s'ensenya en lloc de «Fet!». */
  private result: string | null = null;
  private autoTried = false;
  private begun = false;
  private lastPos: { x: number; z: number } | null = null;
  private lastBearing: number | null = null;
  private goalTrack: { id: string; start: number; best: number; stalled: number } | null = null;
  private bringing = false;
  private skipArmed: { what: 'chapter' | 'all'; left: number } | null = null;
  private markAccum = 0;
  /** Quin missatge es veu, i quants segons fa. */
  private shown = { key: '', age: 0, idle: 0, remindAt: TUNING.remindSec };
  private lastScreen: string | null = null;
  private lastTime = 0;

  constructor(
    private readonly host: TutorialHost,
    private readonly storage: TutorialStorage
  ) {
    this.progress = this.freshProgress();
    this.card = new TutorialCard();
    this.bindInput();
  }

  // ------------------------------------------------------------------ API

  isActive(): boolean {
    return this.phase === 'intro' || this.phase === 'step';
  }

  getChapters(): readonly TutorialChapter[] {
    return TUTORIAL_CHAPTERS;
  }

  getStatus(chapterId: string): ChapterStatus {
    return this.storage.get()?.chapters?.[chapterId] ?? 'pending';
  }

  /** On es va quedar un tutorial a mig fer, o null. */
  getResume(): { chapter: TutorialChapter; number: number; step: number } | null {
    const saved = this.storage.get();
    if (!saved || saved.status === 'done') return null;
    const i = TUTORIAL_CHAPTERS.findIndex((c) => c.id === saved.chapter);
    if (i < 0) return null;
    const chapter = TUTORIAL_CHAPTERS[i];
    return { chapter, number: i + 1, step: Math.max(0, chapter.steps.findIndex((s) => s.id === saved.stepId)) };
  }

  /** Comença (o repeteix) un capítol des del principi. */
  start(chapterId: string): void {
    const i = TUTORIAL_CHAPTERS.findIndex((c) => c.id === chapterId);
    this.openChapter(Math.max(0, i));
  }

  /** Continua pel mateix pas on es va deixar. */
  resume(): void {
    const at = this.getResume();
    if (!at) return this.openChapter(0);
    this.chapterIdx = at.number - 1;
    const saved = this.storage.get();
    if (!saved?.stepId) return this.openChapter(this.chapterIdx);
    this.goToStep(at.step);
    // La posició no es desa: si el pas es fa davant d'un lloc, s'hi torna directament.
    const near = this.step?.near;
    if (near && this.detour?.goal === near) void this.bring(near, '');
  }

  /** Es pot fer servir ara aquesta pantalla o acció? Si no, ho recorda al missatge. */
  allows(id: string): boolean {
    if (this.isAllowed(id)) return true;
    this.card.nudge();
    return false;
  }

  /** Accions que el tutorial no pot veure tot sol (`waypoint`, `zoom`, `travel`, `mode`, `value`). */
  notify(action: string): void {
    if (this.phase === 'step') this.seen.add(action);
  }

  /** Destinació del GPS i del plànol mentre dura el tutorial. */
  getObjective(): HudObjective | null {
    const goal = this.currentGoal();
    return goal ? { id: `tutorial_${goal.id}`, label: goal.label, x: goal.x, z: goal.z, radiusM: goal.radiusM } : null;
  }

  /** Cridar a cada fotograma. */
  update(deltaSec: number): void {
    if (!this.phase) return;
    const screen = this.host.getScreen();
    if (document.body.classList.contains('start-open')) return;
    this.ageMessage(screen);
    const resting = this.isResting();
    const eye = this.host.isViewfinderActive();
    this.card.setRest(resting, !resting && this.shown.age >= TUNING.showSec);
    this.card.setLayout(screen ? 'bar' : resting ? (eye ? 'line-vf' : 'line') : eye ? 'side' : this.phase === 'step' && this.begun ? 'compact' : 'center');
    this.placeCard();
    if (this.skipArmed && (this.skipArmed.left -= deltaSec) <= 0) {
      this.skipArmed = null;
      this.render();
    }
    this.markAccum += deltaSec;
    if (this.markAccum > 0.2) {
      this.markAccum = 0;
      this.syncMarks();
    }
    if (this.phase !== 'step' || this.bringing) return;
    this.measure();

    if (this.tick !== null) {
      this.tick -= deltaSec;
      if (this.tick <= 0) this.nextStep();
      return;
    }
    const step = this.step!;
    const before = this.detour?.title;
    this.detour = findDetour(step, this.host, this.key);
    if (this.detour?.title !== before) this.begun = false;
    // El que es fa abans de complir els requisits del pas no compta. Excepció: els passos lligats a
    // un lloc, perquè el viatge amb Carrilet t'allunya de la parada just quan s'acompleix.
    if (this.detour && !step.near) this.seen.clear();
    if (!this.detour && step.done?.(this.host, this.progress)) {
      this.complete();
      return;
    }
    // Una acció automàtica es prova un sol cop; si falla, en queda el botó
    if (!this.detour && step.action?.auto && !this.autoTried && step.action.ready(this.host)) {
      this.autoTried = true;
      this.runAction(step.action.run);
      return;
    }
    if (!this.begun && (this.progress.moved > 4 || screen)) this.begun = true;
    this.trackGoal(deltaSec, screen !== null);
    this.render();
  }

  // ------------------------------------------------------------------ Capítols i passos

  private get chapter(): TutorialChapter {
    return TUTORIAL_CHAPTERS[this.chapterIdx];
  }

  private get step(): TutorialStep | null {
    return this.phase === 'step' ? this.chapter.steps[this.stepIdx] : null;
  }

  private openChapter(index: number): void {
    this.chapterIdx = index;
    this.phase = 'intro';
    this.reset();
    this.save('');
    this.host.clearScreen();
    this.render();
  }

  private goToStep(index: number): void {
    this.phase = 'step';
    this.stepIdx = index;
    this.reset();
    const step = this.step!;
    this.save(step.id);
    // Lliurar sense cap foto (p. ex. si el navegador l'ha esborrada): cal tornar-ne a fer.
    if (step.id === 'lliurar' && !this.host.hasTargetPhoto()) return this.goToId('foto');
    this.detour = findDetour(step, this.host, this.key);
    if (step.info) {
      this.host.closeViewfinderOptions();
      this.host.releasePointer();
    }
    this.render();
  }

  private goToId(id: string): void {
    this.goToStep(Math.max(0, this.chapter.steps.findIndex((s) => s.id === id)));
  }

  private complete(): void {
    this.tick = this.result ? TUNING.resultSec : TUNING.tickSec;
    if (this.result) this.showMessage();
    else this.render();
  }

  private nextStep(): void {
    let i = this.stepIdx + 1;
    const steps = this.chapter.steps;
    // El que ja és fet (p. ex. la missió ja acceptada) no es torna a demanar.
    // (sense les accions del pas que s'acaba de fer: cada pas demana la seva)
    const fresh = { ...this.freshProgress(), seen: new Set<string>() };
    while (i < steps.length && !steps[i].info && steps[i].done?.(this.host, fresh)) i++;
    if (i < steps.length) this.goToStep(i);
    else this.finishChapter('done');
  }

  private finishChapter(status: 'done' | 'skipped'): void {
    const saved = this.storage.get();
    const id = this.chapter.id;
    // Saltar un capítol que ja s'havia fet no li treu el «fet»
    const value = status === 'skipped' && saved?.chapters?.[id] === 'done' ? 'done' : status;
    this.storage.set({ status: 'active', step: 0, chapter: id, stepId: '', chapters: { ...saved?.chapters, [id]: value } });
    const next = TUTORIAL_CHAPTERS.findIndex((c, i) => i > this.chapterIdx && this.getStatus(c.id) === 'pending');
    if (next >= 0) this.openChapter(next);
    else this.finishAll('done');
  }

  private finishAll(status: 'done' | 'skipped'): void {
    const saved = this.storage.get();
    if (status === 'skipped') {
      this.storage.set({ status, step: 0, chapters: {}, ...pick(saved) });
      this.close();
      return;
    }
    this.storage.set({ status, step: 0, chapters: saved?.chapters ?? {} });
    this.phase = 'end';
    this.reset();
    this.host.clearScreen();
    this.render();
  }

  private close(): void {
    this.phase = null;
    this.reset();
    this.syncMarks();
    this.card.hide();
  }

  private save(stepId: string): void {
    this.storage.set({ status: 'active', step: 0, chapter: this.chapter.id, stepId, chapters: { ...this.storage.get()?.chapters } });
  }

  private reset(): void {
    this.seen.clear();
    this.progress = this.freshProgress();
    this.detour = null;
    this.tick = null;
    this.result = null;
    this.autoTried = false;
    this.begun = false;
    this.lastPos = null;
    this.lastBearing = null;
    this.goalTrack = null;
    this.skipArmed = null;
    this.markAccum = 1;
  }

  private freshProgress(): StepProgress {
    const h = this.host;
    return {
      moved: 0,
      turned: 0,
      seen: this.seen,
      base: {
        delivered: h.getDeliveredCount(),
        look: h.getLookKey(),
        weather: h.getWeatherKey(),
        guide: h.getGuide(),
        view: h.getView(),
      },
    };
  }

  // ------------------------------------------------------------------ Bloqueig

  private isAllowed(id: string): boolean {
    if (!this.isActive() || ALWAYS_ALLOWED.has(id)) return true;
    if (this.phase === 'intro') return false;
    if (this.detour) return this.detour.allow?.includes(id) ?? false;
    return this.step?.allow?.includes(id) ?? false;
  }

  /** Botons i pestanyes que ara no toquen. */
  private isLocked(el: Element): boolean {
    const d = (el as HTMLElement).dataset;
    const target =
      d.screen ?? d.menu ?? d.screenTab ??
      (d.hqCatalog !== undefined || el.id === 'btn-open-catalog' ? 'catalog' : undefined) ??
      (d.card === 'travel' || d.carriletDest !== undefined ? 'travel' : undefined) ??
      (d.card === 'carrilet' ? 'carrilet' : undefined);
    if (target) return !this.isAllowed(target);
    const panel = el.closest<HTMLElement>('.ffc-panel');
    if (!panel || panel.dataset.panel === 'sound') return false;
    const free = this.detour ? this.detour.free : this.step?.free;
    return free !== undefined && !el.matches(free);
  }

  private static readonly LOCKABLE =
    '#ffc-nav [data-screen], #ffc-menu [data-menu], #ffc-map [data-card], .ffc-panel button, .ffc-panel [role="button"], .ffc-panel [data-screen-tab], #ffc-guide [data-screen-tab]';

  private syncMarks(): void {
    const active = this.isActive();
    const wanted = new Set<Element>();
    const own = this.step?.mark;
    const mark = !active ? undefined : this.detour ? this.detour.mark : typeof own === 'function' ? own(this.host) : own;
    if (mark && this.tick === null) document.querySelectorAll(mark).forEach((el) => wanted.add(el));
    document.querySelectorAll('.tut-target').forEach((el) => !wanted.has(el) && el.classList.remove('tut-target'));
    const fresh = [...wanted].filter((el) => !el.classList.contains('tut-target'));
    fresh.forEach((el) => el.classList.add('tut-target'));
    // El botó pot quedar més avall del que es veu (sobretot al mòbil)
    if (fresh.length === wanted.size) fresh.find((el) => el.closest('.ffc-panel'))?.scrollIntoView({ block: 'center' });
    document.querySelectorAll('.tut-locked').forEach((el) => (!active || !this.isLocked(el)) && el.classList.remove('tut-locked'));
    if (active && this.host.getScreen()) {
      document.querySelectorAll(TutorialController.LOCKABLE).forEach((el) => el.classList.toggle('tut-locked', this.isLocked(el)));
    }
  }

  private bindInput(): void {
    window.addEventListener(
      'click',
      (e) => {
        if (!this.isActive()) return;
        const el = e.target instanceof Element ? e.target : null;
        const lockable = el?.closest(TutorialController.LOCKABLE);
        if (lockable && this.isLocked(lockable)) {
          e.preventDefault();
          e.stopImmediatePropagation();
          this.card.nudge();
          return;
        }
        if (this.step?.click && el?.closest(this.step.click)) this.seen.add('click');
      },
      { capture: true }
    );
    window.addEventListener(
      'keydown',
      (e) => {
        if (!this.phase || document.body.classList.contains('start-open')) return;
        const typing = e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement;
        if (typing || e.repeat || e.ctrlKey && e.code !== 'ControlLeft' && e.code !== 'ControlRight') return;
        const act = { Enter: 'primary', NumpadEnter: 'primary', Backspace: 'skip-chapter', KeyY: 'bring', KeyI: 'show' }[e.code];
        // Un botó amb el focus ja fa el seu clic amb Enter
        if (!act || (act === 'primary' && (e.target as HTMLElement).closest?.('#ffc-tutorial'))) return;
        if (!this.card.has(act)) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        this.card.press(act);
      },
      { capture: true }
    );
  }

  // ------------------------------------------------------------------ Objectiu i ajudes

  private currentGoal(): TutorialPlace | null {
    if (this.phase !== 'step') return null;
    const id = this.detour ? this.detour.goal : (this.step?.goal ?? this.step?.near);
    return id ? this.host.getPlace(id) : null;
  }

  private measure(): void {
    const p = this.host.getPlayerXZ();
    if (this.lastPos) {
      const d = Math.hypot(p.x - this.lastPos.x, p.z - this.lastPos.z);
      if (d < TUNING.maxStepM) {
        this.progress.moved += d;
      }
    }
    this.lastPos = p;
    const b = this.host.getBearing();
    if (this.lastBearing !== null) {
      const turn = Math.abs(Math.atan2(Math.sin(b - this.lastBearing), Math.cos(b - this.lastBearing)));
      if (turn < 1) this.progress.turned += turn;
    }
    this.lastBearing = b;
  }

  /** Si no s'hi acosta, ofereix portar-l'hi; si s'allunya massa, l'hi torna. */
  private trackGoal(deltaSec: number, paused: boolean): void {
    const goal = this.currentGoal();
    if (!goal) {
      this.goalTrack = null;
      return;
    }
    const d = this.distanceTo(goal);
    if (this.goalTrack?.id !== goal.id) this.goalTrack = { id: goal.id, start: d, best: d, stalled: 0 };
    const t = this.goalTrack;
    if (paused) return;
    if (d < t.best - TUNING.stallGainM) {
      t.best = d;
      t.stalled = 0;
    } else if (this.step?.goal || this.detour?.goal) t.stalled += deltaSec;
    if (d > Math.max(t.start, goal.radiusM) + TUNING.leashM) void this.bring(goal.id, 'T’allunyaves massa: hi tornem.');
  }

  private distanceTo(p: { x: number; z: number }): number {
    const me = this.host.getPlayerXZ();
    return Math.hypot(p.x - me.x, p.z - me.z);
  }

  private async bring(id: TutorialPlace['id'], why: string): Promise<void> {
    if (this.bringing) return;
    this.bringing = true;
    if (why) this.card.nudge(why);
    try {
      await this.host.bringTo(id);
    } finally {
      this.bringing = false;
      this.lastPos = null;
      this.goalTrack = null;
    }
  }

  /**
   * El missatge va centrat, just damunt del cap del protagonista (decisió de l'usuari). Mentre es
   * camina es posa a sobre de l'horitzó, perquè el carrer que hi ha davant sempre es vegi.
   */
  private placeCard(): void {
    const { headY, horizonY } = this.host.getScreenAnchor();
    const walking = this.phase === 'step' && this.begun;
    const head = headY ?? horizonY;
    // Mirant avall, l'horitzó surt de la pantalla: el missatge no se separa mai gaire del cap
    const y = walking ? Math.min(head, Math.max(horizonY, head - TUNING.headMaxGapPx)) : head;
    this.card.setBottom(y - TUNING.headGapPx);
  }

  // ------------------------------------------------------------------ Missatge

  /** El missatge sencer ja s'ha esvaït i només en queda la línia. */
  private isResting(): boolean {
    return this.shown.age >= TUNING.showSec + TUNING.fadeSec;
  }

  private showMessage(): void {
    this.shown.age = 0;
    this.shown.idle = 0;
    this.render();
  }

  /** Compta els segons del missatge; el torna a ensenyar en obrir un menú o si el jugador no avança. */
  private ageMessage(screen: string | null): void {
    // Temps de rellotge: el del joc va més a poc a poc quan un dispositiu perd fotogrames
    const now = performance.now();
    const deltaSec = Math.min(1, (now - this.lastTime) / 1000);
    this.lastTime = now;
    const opened = screen !== null && this.lastScreen === null;
    this.lastScreen = screen;
    const s = this.shown;
    const was = this.isResting();
    s.age += deltaSec;
    if (opened) return this.showMessage();
    if (!this.isResting()) return;
    if (!was) this.render();
    if (this.phase !== 'step' || this.tick !== null) return;
    // Mentre s'acosta al lloc ja sap què ha de fer
    s.idle = this.goalTrack?.stalled === 0 ? 0 : s.idle + deltaSec;
    if (s.idle < s.remindAt) return;
    s.remindAt *= 2;
    this.showMessage();
  }

  /** Dibuixa el missatge; si és un de nou, torna a comptar des de zero. */
  private draw(content: CardContent): void {
    const key = `${content.kicker}|${content.title}|${content.body}`;
    if (key !== this.shown.key) this.shown = { key, age: 0, idle: 0, remindAt: TUNING.remindSec };
    const show: CardButton | undefined = this.isResting() && this.tick === null ? { act: 'show', label: 'Veure', key: 'I', onClick: () => this.showMessage() } : undefined;
    this.card.render({ ...content, show });
  }

  private readonly key: KeyText = (key, touch) =>
    this.host.isTouch() ? touch : key.split(' ').every((k) => k.length === 1) ? key.split(' ').map(kbd).join('') : kbd(key);

  private skip(what: 'chapter' | 'all'): void {
    if (this.skipArmed?.what !== what) {
      this.skipArmed = { what, left: TUNING.skipArmSec };
      this.render();
      return;
    }
    if (what === 'all') this.finishAll('skipped');
    else this.finishChapter('skipped');
  }

  private render(): void {
    if (!this.phase) return;
    const armed = this.skipArmed?.what;
    const skips: CardButton[] =
      this.phase === 'end' || this.tick !== null
        ? []
        : [
            { act: 'skip-chapter', label: armed === 'chapter' ? 'Segur? Prem un altre cop' : 'Saltar capítol', key: '⌫', onClick: () => this.skip('chapter') },
            this.phase === 'intro' && this.chapterIdx > 0
              ? { act: 'skip-all', label: 'Anar a jugar', onClick: () => this.finishAll('skipped') }
              : { act: 'skip-all', label: armed === 'all' ? 'Segur? Prem un altre cop' : 'Saltar-ho tot', onClick: () => this.skip('all') },
          ];

    if (this.phase === 'intro') {
      const c = this.chapter;
      this.draw({
        kicker: `Capítol ${this.chapterIdx + 1} de ${TUTORIAL_CHAPTERS.length}`,
        title: c.title,
        body: c.summary,
        intro: true,
        buttons: [{ act: 'primary', label: 'Començar', key: 'Enter', primary: true, onClick: () => this.beginChapter() }],
        skips,
      });
      return;
    }
    if (this.phase === 'end') {
      this.draw({
        kicker: 'Tutorial acabat',
        title: 'Calella és teva',
        body: 'Ja ho tens tot obert. Pots repetir qualsevol capítol des del <strong>Quadern → 🎓 Tutorial</strong>.',
        buttons: [{ act: 'primary', label: 'Jugar', key: 'Enter', primary: true, onClick: () => this.close() }],
        skips,
      });
      return;
    }

    const step = this.step!;
    const show = this.detour ?? { title: typeof step.title === 'function' ? step.title(this.host) : step.title, text: step.text(this.host, this.key) };
    const goal = this.currentGoal();
    const buttons: CardButton[] = [];
    if (step.info && !this.detour) buttons.push({ act: 'primary', label: 'Entesos', key: 'Enter', primary: true, onClick: () => this.nextStep() });
    const action = this.detour ? undefined : step.action;
    if (action?.ready(this.host)) {
      buttons.push({ act: 'primary', label: action.label, key: 'Enter', primary: true, onClick: () => this.runAction(action.run) });
    } else if (goal && this.goalTrack && this.goalTrack.stalled > TUNING.stallSec) {
      buttons.push({ act: 'bring', label: 'Porta-m’hi', key: 'Y', onClick: () => void this.bring(goal.id, '') });
    }
    this.draw({
      kicker: `${this.chapterIdx + 1}. ${this.chapter.title} · pas ${this.stepIdx + 1} de ${this.chapter.steps.length}`,
      title: show.title,
      body: show.text,
      progress: this.stepIdx / this.chapter.steps.length,
      done: this.tick === null ? undefined : (this.result ?? 'Fet!'),
      buttons: this.tick === null ? buttons : [],
      skips,
    });
  }

  private runAction(run: (h: TutorialHost) => string | null): void {
    if (this.tick !== null) return;
    this.result = run(this.host);
    if (this.result === null) this.card.nudge('No s’ha pogut fer. Torna-ho a provar.');
  }

  private beginChapter(): void {
    // El primer capítol no passa per cap menú: la missió s'accepta sola
    if (this.chapter.id === 'punts') this.host.acceptMission();
    this.stepIdx = -1;
    this.phase = 'step';
    this.nextStep();
  }
}

const kbd = (k: string): string => `<kbd>${k}</kbd>`;

/** El que es conserva del desat en saltar-ho tot, per poder-hi tornar. */
function pick(p: TutorialProgress | null): Partial<TutorialProgress> {
  return p ? { chapter: p.chapter, stepId: p.stepId, chapters: p.chapters } : {};
}
