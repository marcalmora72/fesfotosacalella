import * as THREE from 'three';
import type { QualityPreset } from './types';
import { PostFX } from './style/PostFX';
import { StylizedSky } from './style/StylizedSky';
import { applyLowPolyStyle } from './style/LowPolyStyle';

export type FrameCallback = (deltaSec: number, elapsedSec: number) => void;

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
  private poorPerformanceSec = 0;
  private adaptiveQualityEvaluated = false;
  private readonly qualityChangeCallbacks = new Set<(preset: QualityPreset) => void>();

  constructor(container: HTMLElement, initialQuality: QualityPreset = 'normal') {
    this.quality = initialQuality;

    // preserveDrawingBuffer = true és imprescindible perquè les captures reals del Canvas funcionin sempre
    this.renderer = new THREE.WebGLRenderer({
      antialias: initialQuality === 'normal',
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.shadowMap.enabled = initialQuality === 'normal';
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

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
  }

  applyQualityPreset(preset: QualityPreset): void {
    this.quality = preset;
    const maxRatio = preset === 'normal' ? 2 : 1.25;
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
  }

  getQualityPreset(): QualityPreset {
    return this.quality;
  }

  /**
   * Observa dispositius modestos i redueix una sola vegada el cost de renderitzat
   * si el joc manté menys de ~22 FPS durant uns segons.
   */
  onQualityChange(cb: (preset: QualityPreset) => void): () => void {
    this.qualityChangeCallbacks.add(cb);
    return () => this.qualityChangeCallbacks.delete(cb);
  }

  private updateAdaptiveQuality(deltaSec: number): void {
    if (this.quality !== 'normal' || this.adaptiveQualityEvaluated) return;
    let shouldAdapt = false;
    try {
      shouldAdapt =
        matchMedia('(pointer: coarse)').matches ||
        (navigator.hardwareConcurrency > 0 && navigator.hardwareConcurrency <= 4);
    } catch {
      shouldAdapt = false;
    }
    if (!shouldAdapt) {
      this.adaptiveQualityEvaluated = true;
      return;
    }
    if (deltaSec > 0.045) this.poorPerformanceSec += deltaSec;
    else this.poorPerformanceSec = Math.max(0, this.poorPerformanceSec - deltaSec * 0.5);
    if (this.poorPerformanceSec < 2.5) return;
    this.adaptiveQualityEvaluated = true;
    this.applyQualityPreset('low-poly');
    for (const callback of this.qualityChangeCallbacks) callback('low-poly');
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
      this.updateAdaptiveQuality(delta);

      for (const cb of this.callbacks) {
        cb(delta, elapsed);
      }
      // Estilitza (flat shading) els objectes nous que s'hagin afegit a l'escena
      this.styleTimerSec -= delta;
      if (this.styleTimerSec <= 0) {
        this.styleTimerSec = 1.0;
        applyLowPolyStyle(this.scene);
      }
      this.sky.followCamera(this.camera);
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
