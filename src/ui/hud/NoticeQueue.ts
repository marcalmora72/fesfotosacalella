/** Cua d'avisos: lògica pura (sense DOM ni rellotge). Decideix què es veu, què espera i què sobra. */

/** `hint`: resposta immediata a una tecla o un lloc. La resta són progrés i no s'han de perdre. */
export type NoticeKind = 'hint' | 'points' | 'mission' | 'skill';

export interface Notice {
  text: string;
  kind: NoticeKind;
  strong?: boolean;
}

export const NOTICE_TUNING = {
  maxVisible: 3,
  /** Pistes que poden esperar torn; les més antigues ja no venen al cas. */
  maxWaitingHints: 2,
  /** Temps a la pantalla (ms): de 3 a 4 s segons la llargada del text. */
  baseMs: 3000,
  perCharMs: 14,
  maxMs: 4000,
} as const;

export function noticeDurationMs(text: string): number {
  return Math.min(NOTICE_TUNING.maxMs, NOTICE_TUNING.baseMs + text.length * NOTICE_TUNING.perCharMs);
}

export type PushResult =
  /** Es veu ara; si n'hi ha cap a `evicted`, li deixa el lloc. */
  | { type: 'show'; evicted: Notice | null }
  /** Ja es veia el mateix text: només cal allargar-lo. */
  | { type: 'refresh'; notice: Notice }
  | { type: 'wait' };

export class NoticeQueue {
  private visible: Notice[] = [];
  private waiting: Notice[] = [];

  push(notice: Notice): PushResult {
    const same = this.visible.find((n) => n.text === notice.text);
    if (same) return { type: 'refresh', notice: same };
    if (this.waiting.some((n) => n.text === notice.text)) return { type: 'wait' };
    if (this.visible.length < NOTICE_TUNING.maxVisible) {
      this.visible.push(notice);
      return { type: 'show', evicted: null };
    }
    // Ple: la pista més antiga deixa el lloc. El progrés no se'n va mai abans d'hora.
    const oldHint = this.visible.find((n) => n.kind === 'hint');
    if (oldHint) {
      this.visible = [...this.visible.filter((n) => n !== oldHint), notice];
      return { type: 'show', evicted: oldHint };
    }
    this.waiting.push(notice);
    const hints = this.waiting.filter((n) => n.kind === 'hint');
    if (hints.length > NOTICE_TUNING.maxWaitingHints) this.waiting = this.waiting.filter((n) => n !== hints[0]);
    return { type: 'wait' };
  }

  /** Un avís ha acabat: retorna el que ocupa el seu lloc, si n'hi ha cap que esperi. */
  release(notice: Notice): Notice | null {
    if (!this.visible.includes(notice)) return null;
    this.visible = this.visible.filter((n) => n !== notice);
    const next = this.waiting.shift() ?? null;
    if (next) this.visible.push(next);
    return next;
  }
}
