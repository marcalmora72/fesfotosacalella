/** Avisos de dalt a la dreta (es treuen sols) i bàner breu per a les fites grans. Mai no reben clics. */
import './notices.css';
import { uiIcon } from '../icons';
import { NoticeQueue, noticeDurationMs, type Notice, type NoticeKind } from './NoticeQueue';

export interface Milestone {
  kicker: string;
  title: string;
  detail?: string;
}

const KIND_ICON: Record<NoticeKind, string> = { hint: '', points: 'photo', mission: 'notebook', skill: 'view' };
const LEAVE_MS = 220;
const BANNER_MS = 3400;
/** Un detall llarg (per què s'ha guanyat una medalla) necessita més estona per llegir-se. */
const BANNER_MS_PER_CHAR = 55;
const BANNER_GAP_MS = 350;
/** Deixa acabar abans el comptador de punts (com a màxim 1,5 s) i els seus clics. */
const BANNER_DELAY_MS = 1500;

export class HudNotices {
  private readonly queue = new NoticeQueue();
  private readonly shown = new Map<Notice, { el: HTMLElement; timer: number }>();
  private readonly banners: Milestone[] = [];
  private bannerBusy = false;

  constructor(
    private readonly list: HTMLElement,
    private readonly banner: HTMLElement,
    /** So subtil quan surt una fita. */
    private readonly onMilestone: () => void
  ) {}

  notify(text: string, kind: NoticeKind = 'hint', strong = false): void {
    const notice: Notice = { text, kind, strong };
    const res = this.queue.push(notice);
    if (res.type === 'refresh') this.arm(res.notice);
    if (res.type !== 'show') return;
    if (res.evicted) this.remove(res.evicted);
    this.show(notice);
  }

  milestone(m: Milestone): void {
    this.banners.push(m);
    if (this.bannerBusy) return;
    this.bannerBusy = true;
    window.setTimeout(() => this.nextBanner(), BANNER_DELAY_MS);
  }

  isBannerVisible(): boolean {
    return this.bannerBusy;
  }

  private show(notice: Notice): void {
    const el = document.createElement('div');
    el.className = `hud-toast glass is-${notice.kind}${notice.strong ? ' is-strong' : ''}`;
    el.innerHTML = uiIcon(KIND_ICON[notice.kind]);
    const text = document.createElement('span');
    text.textContent = notice.text;
    el.appendChild(text);
    this.list.appendChild(el);
    this.shown.set(notice, { el, timer: 0 });
    this.arm(notice);
  }

  private arm(notice: Notice): void {
    const item = this.shown.get(notice);
    if (!item) return;
    window.clearTimeout(item.timer);
    item.timer = window.setTimeout(() => {
      this.remove(notice);
      const next = this.queue.release(notice);
      if (next) this.show(next);
    }, noticeDurationMs(notice.text));
  }

  private remove(notice: Notice): void {
    const item = this.shown.get(notice);
    if (!item) return;
    window.clearTimeout(item.timer);
    this.shown.delete(notice);
    item.el.classList.add('is-leaving');
    window.setTimeout(() => item.el.remove(), LEAVE_MS);
  }

  private nextBanner(): void {
    const m = this.banners.shift();
    this.bannerBusy = !!m;
    if (!m) return;
    const part = (tag: string, text: string) => {
      const el = document.createElement(tag);
      el.textContent = text;
      return el;
    };
    this.banner.replaceChildren(part('small', m.kicker), part('strong', m.title), ...(m.detail ? [part('span', m.detail)] : []));
    this.banner.classList.add('is-on');
    this.onMilestone();
    window.setTimeout(() => {
      this.banner.classList.remove('is-on');
      window.setTimeout(() => this.nextBanner(), BANNER_GAP_MS);
    }, Math.max(BANNER_MS, 1500 + (m.detail?.length ?? 0) * BANNER_MS_PER_CHAR));
  }
}
