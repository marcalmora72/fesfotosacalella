/** Targeta de la pràctica actual del curs: la fan servir el Quadern i l'Associació FFC. */
import { COURSE_EXERCISES } from '../FotofilmHQ';
import type { CourseController, CourseView } from './CourseController';

export function courseStepsHtml(view: CourseView): string {
  return `<ul class="mission-shots">${view.task.steps
    .map((s, i) => {
      const ready = view.evaluation.photoIds[i] !== null;
      return `<li class="${ready ? 'is-ready' : ''}"><i>${ready ? '✓' : ''}</i><span>${s.label}</span></li>`;
    })
    .join('')}</ul>`;
}

export function courseCardHtml(course: CourseController): string {
  const view = course.getCurrent();
  const total = COURSE_EXERCISES.length;
  if (!view) {
    return `<article class="mission-card course-card is-claimed"><header><div><small>Curs d’Enquadrament · ${total}/${total}</small><strong>Diploma d’Enquadrament obtingut</strong></div><b>Complet</b></header></article>`;
  }
  const { exercise: ex, task, evaluation } = view;
  return `<article class="mission-card course-card">
    <header><div><small>Curs d’Enquadrament · pràctica ${ex.id} de ${total}</small><strong>${ex.title}</strong></div><b>${evaluation.complete ? 'A punt per cobrar' : 'Falten fotos'}</b></header>
    <p>${ex.objective}</p>
    ${courseStepsHtml(view)}
    ${task.note ? `<small class="course-note">${task.note}</small>` : ''}
    <footer><span>${ex.rewardSummary}</span><button type="button" class="mission-btn is-primary" data-course-claim="${ex.id}" ${evaluation.complete ? '' : 'disabled'}>Validar i cobrar</button></footer>
  </article>`;
}
