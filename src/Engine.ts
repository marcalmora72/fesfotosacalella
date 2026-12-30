import * as THREE from 'three';
import type { QualityPreset } from './types';
import { PostFX } from './style/PostFX';
import { StylizedSky } from './style/StylizedSky';
import { applyLowPolyStyle } from './style/LowPolyStyle';
import { QUALITY_LEVELS, QualityGovernor, nextQualityLevel } from './perf/QualityGovernor';

export type FrameCallback = (deltaSec: number, elapsedSec: number) => void;

/** Temps màxim (ms) que s'espera que la gràfica prepari els materials; després es dibuixa igualment. */
const PREWARM_TIMEOUT_MS = 6000;

const EMPTY_SCENE = new THREE.Scene();

export class Engine {
  public readonly renderer: THREE.WebGLRenderer;
  public readonly scene: THREE.Scene;
  public readonly camera: THREE.PerspectiveCamera;
  public readonly sunLight: THREE.DirectionalLight;
  public readonly ambientLight: THREE.HemisphereLight;
  public readonly sky: StylizedSky;
  public readonly postFx: PostFX;

  private readonly clock = new THREE.Clock();
  private readonly callbacks = new Set<FrameCallback>();
  private animationFrameId: number | null = null;
  private quality: QualityPreset = 'normal';
  private styleTimerSec = 0;
  private qualityLevel = 0;
  private readonly governor = new QualityGovernor();
  private isGovernorOn = false;
  private lastFrameAt = 0;
  private frameIndex = 0;
  private lastDrawAt = -Infinity;
  private drawIntervalMs: () => number = () => 0;
  /** Preparacions de tota l'escena en marxa: mentre n'hi hagi, es queda l'última imatge. */
  private holds = 0;
  private readonly contextCallbacks = new Set<(lost: boolean) => void>();
  private readonly qualityChangeCallbacks = new Set<(preset: QualityPreset) => void>();

  constructor(container: HTMLElement, initialQuality: QualityPreset = 'normal') {
    this.quality = initialQuality;

    // preserveDrawingBuffer = true és imprescindible perquè les captures reals del Canvas funcionin sempre
    this.renderer = new THREE.WebGLRenderer({
      // El suavitzat ja el fa el postprocessat (MSAA al render target); aquí només gastaria memòria
      antialias: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true,
    });
    // Comprovar els errors de cada shader obliga a esperar la gràfica; publicat no serveix de res
    this.renderer.debug.checkShaderErrors = import.meta.env.DEV;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.shadowMap.enabled = initialQuality === 'normal';
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.shadowMap.autoUpdate = false;

    this.renderer.setSize(container.clientWidth, container.clientHeight);
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xf4b27a);
    this.scene.fog = new THREE.FogExp2(0xf4b27a, 0.00045);

    // Cel amb degradat estil il·lustració low-poly
    this.sky = new StylizedSky();
    this.scene.add(this.sky.mesh);

    this.camera = new THREE.PerspectiveCamera(
      50,
      container.clientWidth / container.clientHeight,
      0.15,
      4500
    );

    this.ambientLight = new THREE.HemisphereLight(0xdbeafe, 0x334155, 0.85);
    this.scene.add(this.ambientLight);

    this.sunLight = new THREE.DirectionalLight(0xfffbeb, 2.0);
    this.sunLight.position.set(180, 260, 140);
    this.sunLight.castShadow = initialQuality === 'normal';
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 1200;
    const d = 320;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    // Postprocessat: bloom, gradació de color i vinyeta (MSAA al render target)
    this.postFx = new PostFX(this.renderer, this.scene, this.camera, initialQuality === 'normal' ? 4 : 0);

    this.applyQualityPreset(initialQuality);

    window.addEventListener('resize', () => this.onResize(container));
    // Three.js ja demana la recuperació del context i torna a pujar geometries i textures
    this.renderer.domElement.addEventListener('webglcontextlost', () => {
      this.stop();
      for (const cb of this.contextCallbacks) cb(true);
    });
    this.renderer.domElement.addEventListener('webglcontextrestored', () => {
      for (const cb of this.contextCallbacks) cb(false);
      this.requestDraw();
      this.start();
    });
  }

  /** Avisa quan el sistema es queda la memòria gràfica (cert) i quan la torna (fals). */
  onContextChange(cb: (lost: boolean) => void): () => void {
    this.contextCallbacks.add(cb);
    return () => this.contextCallbacks.delete(cb);
  }

  /**
   * Diu cada quants ms cal redibuixar la ciutat: 0 = a cada fotograma, Infinity = es queda l'última
   * imatge (un menú la tapa). La lògica del joc continua sempre.
   */
  setDrawInterval(intervalMs: () => number): void {
    this.drawIntervalMs = intervalMs;
  }

  /** Força un dibuix encara que la ciutat estigui aturada darrere d'un menú. */
  requestDraw(): void {
    this.lastDrawAt = -Infinity;
  }

  /**
   * Fa preparar a la gràfica els materials de `root` sense aturar el joc. Si no, cada material es
   * compila de cop el primer cop que es veu, i la partida s'encalla. Es pot cridar amb `root` amagat.
   */
  async prewarm(root: THREE.Object3D = this.scene): Promise<void> {
    applyLowPolyStyle(root);
    // El material depèn d'on es dibuixa: ha de ser el mateix tipus de buffer que fa servir el postprocessat
    const previous = this.renderer.getRenderTarget();
    this.renderer.setRenderTarget(this.postFx.composer.renderTarget2);
    let pending: THREE.Material[] = [];
    try {
      // Dibuix buit: posa al dia els plans de retall, que també canvien els programes
      this.renderer.render(EMPTY_SCENE, this.camera);
      pending = [...this.renderer.compile(root, this.camera, this.scene)];
    } catch (err) {
      console.warn('No s\'han pogut preparar els materials abans d\'hora:', err);
    } finally {
      this.renderer.setRenderTarget(previous);
    }
    // `compileAsync` de Three.js no acaba mai si mentrestant s'allibera algun material
    const isPending = (material: THREE.Material): boolean =>
      (this.renderer.properties.get(material) as { currentProgram?: { isReady(): boolean } }).currentProgram?.isReady() === false;
    const deadline = performance.now() + PREWARM_TIMEOUT_MS;
    while ((pending = pending.filter(isPending)).length > 0 && performance.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 16));
    }
  }

  /** Com `prewarm`, per a tota l'escena i amb la imatge quieta fins que tot és a punt. */
  async prewarmScene(): Promise<void> {
    this.holds++;
    try {
      await this.prewarm();
    } finally {
      this.holds--;
      this.requestDraw();
    }
  }

  applyQualityPreset(preset: QualityPreset): void {
    this.quality = preset;
    if (QUALITY_LEVELS[this.qualityLevel].preset !== preset) {
      this.qualityLevel = QUALITY_LEVELS.findIndex((level) => level.preset === preset);
    }
    const maxRatio = QUALITY_LEVELS[this.qualityLevel].maxPixelRatio;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxRatio));
    this.renderer.shadowMap.enabled = preset === 'normal';
    this.sunLight.castShadow = preset === 'normal';
    this.postFx?.setBloomAllowed(preset === 'normal');
    this.postFx?.setLowPower(preset !== 'normal' || matchMedia('(pointer: coarse)').matches);
    this.postFx?.setSize(
      this.renderer.domElement.clientWidth || window.innerWidth,
      this.renderer.domElement.clientHeight || window.innerHeight,
      this.renderer.getPixelRatio()
    );
    this.requestDraw();
  }

  getQualityPreset(): QualityPreset {
    return this.quality;
  }

  onQualityChange(cb: (preset: QualityPreset) => void): () => void {
    this.qualityChangeCallbacks.add(cb);
    return () => this.qualityChangeCallbacks.delete(cb);
  }

  /** Comença a mesurar la màquina. Es crida quan ja es veu la ciutat, no mentre es carrega. */
  startQualityProbe(): void {
    this.isGovernorOn = true;
  }

  /** Si els fotogrames triguen massa, baixa un graó de qualitat (vegeu QualityGovernor.ts). */
  private updateAdaptiveQuality(nowMs: number): void {
    const frameMs = nowMs - this.lastFrameAt;
    const isFirst = this.lastFrameAt === 0;
    this.lastFrameAt = nowMs;
    if (!this.isGovernorOn) return;
    if (isFirst) return this.governor.reset();
    if (!this.governor.sample(frameMs)) return;
    const next = nextQualityLevel(this.qualityLevel, window.devicePixelRatio || 1);
    if (next === null) {
      this.isGovernorOn = false;
      return;
    }
    const before = this.quality;
    this.qualityLevel = next;
    this.applyQualityPreset(QUALITY_LEVELS[next].preset);
    if (this.quality === before) return;
    for (const callback of this.qualityChangeCallbacks) callback(this.quality);
    // Treure les ombres canvia el programa de tots els materials
    void this.prewarmScene();
  }

  onUpdate(cb: FrameCallback): () => void {
    this.callbacks.add(cb);
    return () => this.callbacks.delete(cb);
  }

  start(): void {
    if (this.animationFrameId !== null) return;
    this.clock.start();

    const tick = () => {
      this.animationFrameId = requestAnimationFrame(tick);
      const delta = Math.min(this.clock.getDelta(), 0.1);
      const elapsed = this.clock.elapsedTime;
      for (const cb of this.callbacks) {
        cb(delta, elapsed);
      }
      const now = performance.now();
      if (this.holds > 0 || now - this.lastDrawAt < this.drawIntervalMs()) {
        this.lastFrameAt = 0;
        return;
      }
      this.lastDrawAt = now;
      this.updateAdaptiveQuality(now);
      // Estilitza (flat shading) els objectes nous que s'hagin afegit a l'escena
      this.styleTimerSec -= delta;
      if (this.styleTimerSec <= 0) {
        this.styleTimerSec = 1.0;
        applyLowPolyStyle(this.scene);
      }
      this.sky.followCamera(this.camera);
      if (this.frameIndex++ % QUALITY_LEVELS[this.qualityLevel].shadowEvery === 0) this.renderer.shadowMap.needsUpdate = true;
      this.postFx.render(delta, elapsed);
    };
    tick();
  }

  stop(): void {
    if (this.animationFrameId !== null) {
      cancelAnimationFrame(this.animationFrameId);
      this.animationFrameId = null;
    }
  }

  /**
   * Captura la imatge exacta renderitzada al llenç WebGL per a l'àlbum i el full de contactes.
   */
  captureCanvasDataUrl(mimeType: 'image/png' | 'image/jpeg' = 'image/png', quality = 0.92): string {
    this.sky.followCamera(this.camera);
    this.renderer.shadowMap.needsUpdate = true;
    this.postFx.render(0, this.clock.elapsedTime);
    return this.renderer.domElement.toDataURL(mimeType, quality);
  }

  /**
   * Captura només una zona del llenç (el quadre del visor). `rect` en fraccions 0–1.
   * Es fa just després de renderitzar, dins la mateixa tasca, perquè el buffer WebGL sigui vàlid.
   */
  captureCanvasRegionDataUrl(
    rect: { x: number; y: number; w: number; h: number },
    mimeType: 'image/png' | 'image/jpeg' = 'image/png',
    quality = 0.92
  ): string {
    this.sky.followCamera(this.camera);
    this.renderer.shadowMap.needsUpdate = true;
    this.postFx.render(0, this.clock.elapsedTime);
    const src = this.renderer.domElement;
    const sx = Math.round(rect.x * src.width);
    const sy = Math.round(rect.y * src.height);
    const sw = Math.max(1, Math.round(rect.w * src.width));
    const sh = Math.max(1, Math.round(rect.h * src.height));
    if (sx === 0 && sy === 0 && sw === src.width && sh === src.height) {
      return src.toDataURL(mimeType, quality);
    }
    const out = document.createElement('canvas');
    out.width = sw;
    out.height = sh;
    const ctx = out.getContext('2d');
    if (!ctx) return src.toDataURL(mimeType, quality);
    ctx.drawImage(src, sx, sy, sw, sh, 0, 0, sw, sh);
    return out.toDataURL(mimeType, quality);
  }

  private onResize(container: HTMLElement): void {
    this.requestDraw();
    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
    this.postFx.setSize(width, height, this.renderer.getPixelRatio());
  }

  dispose(): void {
    this.stop();
    this.postFx.dispose();
    this.renderer.dispose();
  }
}
