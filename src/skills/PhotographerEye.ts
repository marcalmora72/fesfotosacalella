/** Ull de Fotògraf al visor: marca discreta sobre els llocs a l'abast i punt central taronja. */
import './skills.css';
import type { CameraSystem, ViewfinderRect } from '../CameraSystem';
import { shortName } from '../ui/hud/MapRenderer';

const REFRESH_MS = 250;

export class PhotographerEye {
  private readonly root = document.createElement('div');
  private readonly marks = new Map<string, HTMLDivElement>();
  private visibleIds: string[] = [];
  private lastScanAt = 0;

  constructor(
    private readonly camera: CameraSystem,
    private readonly getRect: () => ViewfinderRect,
    private readonly getRangeM: () => number
  ) {
    this.root.id = 'ffc-eye';
    this.root.setAttribute('aria-hidden', 'true');
    document.body.appendChild(this.root);
  }

  /** Cada fotograma: les marques segueixen el lloc. Quins llocs es veuen es mira 4 cops per segon. */
  update(nowMs: number): void {
    const range = this.getRangeM();
    if (range <= 0 || !this.camera.isViewfinderActive()) {
      this.root.classList.remove('is-on');
      document.body.classList.remove('ffc-eye-lock');
      return;
    }
    this.root.classList.add('is-on');
    const r = this.getRect();
    this.root.style.left = `${r.x * 100}%`;
    this.root.style.top = `${r.y * 100}%`;
    this.root.style.width = `${r.w * 100}%`;
    this.root.style.height = `${r.h * 100}%`;

    if (nowMs - this.lastScanAt >= REFRESH_MS) {
      this.lastScanAt = nowMs;
      this.visibleIds = this.camera.findVisiblePlaces(range).map((l) => l.id);
      for (const [id, el] of this.marks) {
        if (this.visibleIds.includes(id)) continue;
        el.remove();
        this.marks.delete(id);
      }
      const target = this.camera.getState().targetedLocation;
      const locked = !!target && this.visibleIds.includes(target.id) && this.camera.getFocusReadout().subjectInFocus;
      document.body.classList.toggle('ffc-eye-lock', locked);
    }
    for (const id of this.visibleIds) {
      const pos = this.camera.getPlaceInFrame(id);
      let el = this.marks.get(id);
      if (!pos || Math.abs(pos.x) > 1 || Math.abs(pos.y) > 1) {
        if (el) el.style.display = 'none';
        continue;
      }
      if (!el) {
        el = document.createElement('div');
        el.className = 'eye-mark';
        const name = document.createElement('span');
        name.textContent = shortName(this.camera.getPlaceName(id));
        el.append(name, document.createElement('i'));
        this.root.appendChild(el);
        this.marks.set(id, el);
      }
      el.style.display = '';
      el.classList.toggle('is-centered', Math.abs(pos.x) < 0.25 && Math.abs(pos.y) < 0.3);
      el.style.left = `${(pos.x + 1) * 50}%`;
      el.style.top = `${(1 - pos.y) * 50}%`;
    }
  }
}
