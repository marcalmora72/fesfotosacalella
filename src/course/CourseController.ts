/**
 * Uneix el Curs d'Enquadrament amb les fotos del jugador i recorda quines ja s'han fet servir,
 * perquè una mateixa foto no validi dues pràctiques.
 */
import { COURSE_EXERCISES, type CourseExercise } from '../FotofilmHQ';
import type { PhotoMetadata, PlayerProfile } from '../types';
import { COURSE_TASKS, evaluateTask, type CourseEvaluation, type CourseTask } from './CourseLogic';

const STORAGE_KEY = 'ffc_course_v1';

export interface CourseView {
  exercise: CourseExercise;
  task: CourseTask;
  evaluation: CourseEvaluation;
}

export class CourseController {
  private readonly used: Set<string>;

  constructor(
    private readonly profile: PlayerProfile,
    private readonly getPhotos: () => readonly PhotoMetadata[]
  ) {
    this.used = new Set(CourseController.load());
  }

  /** Pràctica que toca fer ara, o null si el curs és complet. */
  getCurrent(): CourseView | null {
    const exercise = COURSE_EXERCISES.find((e) => !this.profile.completedCourseExercises.includes(e.id));
    if (!exercise) return null;
    const task = COURSE_TASKS[exercise.id];
    return { exercise, task, evaluation: evaluateTask(task, this.getPhotos(), this.used) };
  }

  /** Fotos que validen la pràctica actual, o null si encara en falta alguna. */
  getProof(exerciseId: number): string[] | null {
    const view = this.getCurrent();
    if (!view || view.exercise.id !== exerciseId || !view.evaluation.complete) return null;
    return view.evaluation.photoIds.filter((id): id is string => id !== null);
  }

  markUsed(photoIds: readonly string[]): void {
    for (const id of photoIds) this.used.add(id);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ used: [...this.used] }));
    } catch (err) {
      console.warn('[CourseController] No s’ha pogut desar el curs.', err);
    }
  }

  private static load(): string[] {
    try {
      const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as { used?: unknown } | null;
      return Array.isArray(raw?.used) ? raw.used.filter((id): id is string => typeof id === 'string') : [];
    } catch {
      return [];
    }
  }
}
