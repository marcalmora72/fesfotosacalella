/**
 * StoryBackdrop — Fotos de Calella en blanc i negre darrere de la història i de la càrrega.
 *
 * Surten en ordre aleatori i sense repetir-se fins que han passat totes. Es baixa només la que
 * toca, amb prioritat baixa perquè no freni la ciutat. Si una falla, es prova la següent; si
 * fallen totes, queda el fons fosc de sempre.
 *
 * Són captures del mateix joc: si canvia el model d'un d'aquests llocs, cal refer-les amb
 * blender/capture_story_photos.mjs. Per afegir-ne: un .webp de 1280×720 a public/images/historia/ i
 * el nom aquí. El repositori és públic: només fotos pròpies o amb llicència lliure i crèdit.
 */
const PHOTOS: readonly string[] = [
  'mercat', 'mercat-carrer', 'esglesia', 'nucli-antic', 'fabrica-llobet-guri', 'escola-pia',
  'orfeo', 'passeig', 'platja-les-roques', 'far', 'torretes',
];
/** Temps que es veu cada foto (ms), a part de la transició de story.css. */
const PHOTO_MS = 7000;
const FADE_MS = 1600;

function shuffled(last: string | undefined): string[] {
  const list = [...PHOTOS];
  for (let i = list.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  // Que la primera de la tanda nova no sigui l'última de l'anterior
  if (list[0] === last) list.push(list.shift()!);
  return list;
}

export class StoryBackdrop {
  private readonly el = document.createElement('div');
  private queue: string[] = [];
  private last: string | undefined;
  private failures = 0;
  private timer = 0;
  private running = false;

  constructor(root: HTMLElement) {
    this.el.className = 'story-backdrop';
    this.el.setAttribute('aria-hidden', 'true');
    root.prepend(this.el);
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.failures = 0;
    this.showNext();
  }

  stop(): void {
    this.running = false;
    window.clearTimeout(this.timer);
  }

  private showNext(): void {
    if (this.queue.length === 0) this.queue = shuffled(this.last);
    const name = this.queue.shift()!;
    const img = new Image();
    img.alt = '';
    img.fetchPriority = 'low';
    img.onload = () => {
      if (!this.running) return;
      this.last = name;
      this.failures = 0;
      this.el.appendChild(img);
      // Força l'estat inicial perquè la transició d'opacitat es vegi
      void img.offsetWidth;
      img.classList.add('is-on');
      window.setTimeout(() => {
        while (this.el.firstChild && this.el.firstChild !== img && img.parentNode === this.el) this.el.firstChild.remove();
      }, FADE_MS + 100);
      // Amb la reducció de moviment activada es queda la primera foto
      if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) this.schedule(PHOTO_MS);
    };
    img.onerror = () => {
      this.failures += 1;
      if (this.failures < PHOTOS.length) this.schedule(300);
    };
    img.src = `${import.meta.env.BASE_URL}images/historia/${name}.webp`;
  }

  private schedule(ms: number): void {
    window.clearTimeout(this.timer);
    if (this.running) this.timer = window.setTimeout(() => this.showNext(), ms);
  }
}
