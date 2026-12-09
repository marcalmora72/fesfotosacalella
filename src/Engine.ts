import * as THREE from 'three';
import type { QualityPreset } from './types';

export type FrameCallback = (deltaSec: number, elapsedSec: number) => void;

export class Engine {
  public readonly renderer: THREE.WebGLRenderer;
  public readonly scene: THREE.Scene;
  public readonly camera: THREE.PerspectiveCamera;
  public readonly sunLight: THREE.DirectionalLight;
  public readonly ambientLight: THREE.HemisphereLight;

  private readonly clock = new THREE.Clock();
  private readonly callbacks = new Set<FrameCallback>();
  private animationFrameId: number | null = null;
  private quality: QualityPreset = 'normal';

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
    this.scene.background = new THREE.Color(0x9ec5e8);
    this.scene.fog = new THREE.FogExp2(0x9ec5e8, 0.00045);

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

    this.applyQualityPreset(initialQuality);

    window.addEventListener('resize', () => this.onResize(container));
  }

  applyQualityPreset(preset: QualityPreset): void {
    this.quality = preset;
    const maxRatio = preset === 'normal' ? 2 : 1.25;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxRatio));
    this.renderer.shadowMap.enabled = preset === 'normal';
    this.sunLight.castShadow = preset === 'normal';
  }

  getQualityPreset(): QualityPreset {
    return this.quality;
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
      this.renderer.render(this.scene, this.camera);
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
    this.renderer.render(this.scene, this.camera);
    return this.renderer.domElement.toDataURL(mimeType, quality);
  }

  private onResize(container: HTMLElement): void {
    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  }

  dispose(): void {
    this.stop();
    this.renderer.dispose();
  }
}
