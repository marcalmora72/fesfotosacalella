/** Pestanya «Progrés» del Quadern: Rang de Fotògraf i les quatre categories de desafiaments. */
import './progression.css';
import { CHALLENGES, CHALLENGE_POINTS, PHOTOGRAPHER_RANKS, RANK_TUNING, progressText, type Challenge } from './ProgressionLogic';
import type { ProgressionStore } from './ProgressionStore';

const bar = (ratio: number, label: string) =>
  `<span class="prog-bar" role="img" aria-label="${label}"><i style="width:${Math.round(Math.min(1, Math.max(0, ratio)) * 100)}%"></i></span>`;

const merits = (n: number) => (n === 1 ? '1 mèrit' : `${n} mèrits`);

function rankHtml(store: ProgressionStore): string {
  const rank = store.getRank();
  const have = store.getMerits();
  const next = PHOTOGRAPHER_RANKS[rank + 1];
  const steps = PHOTOGRAPHER_RANKS.map(
    (r, i) => `<li class="${i < rank ? 'is-done' : i === rank ? 'is-now' : ''}"><i>${i + 1}</i><span>${r.name}</span></li>`
  ).join('');
  const from = PHOTOGRAPHER_RANKS[rank].merits;
  const progress = next
    ? `${bar((have - from) / (next.merits - from), `${have} de ${next.merits} mèrits`)}
       <p>Et falten <b>${merits(Math.max(0, next.merits - have))}</b> per ser ${next.name}.${next.unlocks ? ` A la botiga s’obrirà: ${next.unlocks}.` : ''}</p>`
    : '<p>Has arribat al rang més alt.</p>';
  return `<section class="prog-rank">
    <small>Rang de Fotògraf</small>
    <h3>${PHOTOGRAPHER_RANKS[rank].name}</h3>
    <ol>${steps}</ol>
    ${progress}
    <p class="prog-how">Foto inèdita: +${RANK_TUNING.unseenPhoto} · Rang de desafiament: +${RANK_TUNING.challengeRank} · Missió completada: +${RANK_TUNING.mission}. Una foto és inèdita quan l’Arxiu encara no té aquell lloc o aquella espècie, o no el té amb aquella llum.</p>
  </section>`;
}

function challengeHtml(store: ProgressionStore, c: Challenge): string {
  const done = store.getDone(c.id);
  const rank = c.ranks[done];
  const pips = c.ranks.map((_, i) => `<i class="${i < done ? 'is-on' : ''}"></i>`).join('');
  const body = rank
    ? `<p>${rank.goal}</p>
       ${bar(store.getValue(c, done) / rank.target, progressText(rank, store.getValue(c, done)))}
       <footer><b>${progressText(rank, store.getValue(c, done))}</b><span>+${CHALLENGE_POINTS[done]} punts</span></footer>`
    : '<p>Tens els cinc rangs d’aquesta categoria.</p>';
  return `<article class="prog-card ${rank ? '' : 'is-complete'}">
    <header><strong>${c.title}</strong><small>${rank ? `Rang ${done + 1} de ${c.ranks.length}` : 'Complet'}</small></header>
    <span class="skill-pips" role="img" aria-label="${done} de ${c.ranks.length} rangs superats">${pips}</span>
    ${body}
  </article>`;
}

export function progressionHtml(store: ProgressionStore): string {
  return `${rankHtml(store)}<h3 class="prog-title">Desafiaments</h3>
    <div class="prog-grid">${CHALLENGES.map((c) => challengeHtml(store, c)).join('')}</div>
    <p class="prog-how">Les fotos compten quan les lliures a l’Associació FFC. Una repetició no compta.</p>`;
}
