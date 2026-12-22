/**
 * Pantalla de desar i sortir: només surt amb Esc quan no hi ha cap menú obert, o des del menú.
 * Un navegador no sempre deixa tancar la pestanya; en aquest cas ho diem quan ja és tot desat.
 */
export interface ExitScreenOptions {
  /** Desa el perfil i les fotos; retorna fals si alguna cosa no s'ha pogut desar. */
  save: () => Promise<boolean>;
  onOpenMenu: () => void;
}

const INTRO = 'Es desaran el perfil, l’equip i les fotografies pendents en aquest navegador.';

export class ExitScreen {
  private readonly root: HTMLDivElement;
  private readonly note: HTMLElement;

  constructor(private readonly opts: ExitScreenOptions) {
    this.root = document.createElement('div');
    this.root.id = 'ffc-exit-screen';
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-modal', 'true');
    this.root.setAttribute('aria-label', 'Desar o sortir del joc');
    this.root.innerHTML = `
      <div class="ffc-exit-card">
        <h2>Vols desar o sortir?</h2>
        <p>${INTRO}</p>
        <div class="ffc-exit-time" role="status"></div>
        <div class="ffc-exit-actions">
          <button type="button" class="is-primary" data-exit="save">Desar i continuar</button>
          <button type="button" data-exit="quit">Desar i sortir</button>
          <button type="button" data-exit="menu">Menú principal</button>
          <button type="button" data-exit="resume"><span class="hud-key">Esc</span> Tornar al joc</button>
        </div>
      </div>`;
    this.note = this.root.querySelector('.ffc-exit-time') as HTMLElement;
    const on = (id: string, fn: () => void) => this.root.querySelector(`[data-exit="${id}"]`)?.addEventListener('click', fn);
    on('resume', () => this.close());
    on('menu', () => {
      this.close();
      opts.onOpenMenu();
    });
    on('save', () => void this.save(false));
    on('quit', () => void this.save(true));
    document.body.appendChild(this.root);
  }

  isOpen(): boolean {
    return this.root.classList.contains('is-open');
  }

  open(): void {
    this.note.textContent = '';
    if (document.pointerLockElement) document.exitPointerLock?.();
    this.root.classList.add('is-open');
    this.root.querySelector<HTMLButtonElement>('[data-exit="save"]')?.focus({ preventScroll: true });
  }

  close(): void {
    this.root.classList.remove('is-open');
  }

  private async save(quit: boolean): Promise<void> {
    this.note.textContent = 'Desant…';
    const ok = await this.opts.save().catch(() => false);
    if (!ok) {
      this.note.textContent = '⚠️ No s’ha pogut desar tot. Comprova l’espai del navegador i torna-ho a provar.';
      return;
    }
    if (!quit) {
      this.note.textContent = '✓ Partida desada';
      window.setTimeout(() => this.close(), 700);
      return;
    }
    window.close();
    this.note.textContent = '✓ Partida desada. Ja pots tancar aquesta pestanya.';
  }
}
