import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { BokehPass } from 'three/examples/jsm/postprocessing/BokehPass.js';

export interface GradeSettings {
  bloomStrength: number;
  bloomThreshold: number;
  saturation: number;
  contrast: number;
  shadowTint: THREE.ColorRepresentation; // tint de les ombres (lila)
  highlightTint: THREE.ColorRepresentation; // tint de les llums (taronja daurat)
  splitStrength: number;
  vignette: number;
}

/**
 * Gradació de color en espai de pantalla: saturació, contrast, split-toning
 * (ombres lila / llums daurades), vinyeta suau i un gra de pel·lícula molt lleu.
 */
const GradeShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    saturation: { value: 1.1 },
    contrast: { value: 1.05 },
    shadowTint: { value: new THREE.Color(0x5b4a8a) },
    highlightTint: { value: new THREE.Color(0xffb15c) },
    splitStrength: { value: 0.12 },
    vignette: { value: 0.35 },
    time: { value: 0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float saturation;
    uniform float contrast;
    uniform vec3 shadowTint;
    uniform vec3 highlightTint;
    uniform float splitStrength;
    uniform float vignette;
    uniform float time;
    varying vec2 vUv;

    float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }

    void main() {
      vec4 c = texture2D(tDiffuse, vUv);
      vec3 col = c.rgb;
      float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(l), col, saturation);
      col = (col - 0.5) * contrast + 0.5;

      // Split toning: ombres cap al lila, llums cap al daurat
      float hl = smoothstep(0.15, 0.85, l);
      vec3 tint = mix(shadowTint, highlightTint, hl);
      col = mix(col, col * (tint * 1.6 + 0.2), splitStrength);

      // Vinyeta suau
      vec2 d = vUv - 0.5;
      float v = smoothstep(0.85, 0.2, length(d * vec2(1.15, 1.0)));
      col *= mix(1.0 - vignette, 1.0, v);

      // Gra molt lleu per trencar el banding dels degradats
      col += (hash(vUv * 1024.0 + time) - 0.5) * 0.012;

      gl_FragColor = vec4(clamp(col, 0.0, 1.0), c.a);
    }
  `,
};

export class PostFX {
  readonly composer: EffectComposer;
  private readonly bloomPass: UnrealBloomPass;
  private readonly gradePass: ShaderPass;
  /** Profunditat de camp del visor (enfocament i obertura de la càmera rèflex). */
  private readonly bokehPass: BokehPass;
  private bloomAllowed = true;
  private dofMaxBlur = 0.02;

  constructor(
    private readonly renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.Camera,
    msaaSamples: number
  ) {
    const size = renderer.getDrawingBufferSize(new THREE.Vector2());
    const target = new THREE.WebGLRenderTarget(size.x, size.y, {
      type: THREE.HalfFloatType,
      samples: msaaSamples,
    });
    this.composer = new EffectComposer(renderer, target);
    // Només el buffer on es dibuixa la ciutat (renderTarget2) necessita MSAA i profunditat. L'altre
    // rep passos de pantalla completa: sense això gastaria més de quatre vegades la memòria que li cal.
    this.composer.renderTarget1.samples = 0;
    this.composer.renderTarget1.depthBuffer = false;
    this.composer.addPass(new RenderPass(scene, camera));

    // Desactivat per defecte: renderitza la profunditat un altre cop i només cal al visor.
    this.bokehPass = new BokehPass(scene, camera, { focus: 12, aperture: 0, maxblur: 0.012 });
    this.bokehPass.enabled = false;
    // El BokehShader original desenfoca en proporció lineal a |d − focus| (el fons llunyà
    // sempre acaba al màxim). Una lent real té un cercle de confusió ∝ |d − s| / d: el fons
    // tendeix a un desenfocament finit i el primer pla es desfà de pressa.
    const mat = this.bokehPass.materialBokeh;
    mat.fragmentShader = mat.fragmentShader.replace(
      'float factor = ( focus + viewZ );',
      'float dist = max( -viewZ, 0.05 ); float factor = ( dist - focus ) / dist;'
    );
    mat.needsUpdate = true;
    this.composer.addPass(this.bokehPass);

    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(size.x / 2, size.y / 2), 0.5, 0.55, 0.9);
    this.composer.addPass(this.bloomPass);

    this.composer.addPass(new OutputPass());

    this.gradePass = new ShaderPass(GradeShader);
    this.composer.addPass(this.gradePass);
  }

  setSize(width: number, height: number, pixelRatio: number): void {
    this.composer.setPixelRatio(pixelRatio);
    this.composer.setSize(width, height);
  }

  /** En qualitat Low-Poly/baixa es desactiva el bloom (el pas més costós). */
  setBloomAllowed(allowed: boolean): void {
    this.bloomAllowed = allowed;
    this.bloomPass.enabled = allowed && this.bloomPass.strength > 0.01;
  }

  setGrade(s: GradeSettings): void {
    this.bloomPass.strength = s.bloomStrength;
    this.bloomPass.threshold = s.bloomThreshold;
    this.bloomPass.enabled = this.bloomAllowed && s.bloomStrength > 0.01;
    const u = this.gradePass.uniforms;
    u.saturation.value = s.saturation;
    u.contrast.value = s.contrast;
    (u.shadowTint.value as THREE.Color).set(s.shadowTint);
    (u.highlightTint.value as THREE.Color).set(s.highlightTint);
    u.splitStrength.value = s.splitStrength;
    u.vignette.value = s.vignette;
  }

  /** Equips modestos: límit més baix del radi de desenfocament (menys mostres disperses). */
  setLowPower(low: boolean): void {
    this.dofMaxBlur = low ? 0.012 : 0.02;
  }

  /**
   * Profunditat de camp: `focusM` és la distància enfocada (m) i `cocFraction` el diàmetre
   * del cercle de confusió d'un punt a l'infinit, en fracció de l'alçada de la pantalla.
   * El shader el multiplica per |d − s| / d. Si no hi ha cap desenfocament visible,
   * el pas s'apaga (estalvia el segon render de profunditat).
   */
  setDepthOfField(enabled: boolean, focusM: number, cocFraction: number): void {
    const u = this.bokehPass.uniforms as Record<string, THREE.IUniform>;
    const aspect = (u.aspect?.value as number) || 1;
    // El nucli del shader arriba a 0,4·dofblur (en UV d'amplada) i el radi és la meitat del diàmetre.
    const aperture = cocFraction / (0.8 * aspect);
    // Pitjor cas visible: el fons (factor 1) o un primer pla a ~1 m (factor (1 − s)/1).
    const worst = aperture * Math.max(1, focusM - 1);
    this.bokehPass.enabled = enabled && worst > 0.0006;
    u.focus.value = focusM;
    u.aperture.value = aperture;
    u.maxblur.value = this.dofMaxBlur;
  }

  isDepthOfFieldActive(): boolean {
    return this.bokehPass.enabled;
  }

  render(deltaSec: number, elapsedSec: number): void {
    this.gradePass.uniforms.time.value = elapsedSec % 100;
    // Amb un nombre senar de passos (visor amb desenfocament) els buffers quedarien intercanviats
    // d'un fotograma a l'altre, i la ciutat es dibuixaria al que no té MSAA.
    this.composer.writeBuffer = this.composer.renderTarget1;
    this.composer.readBuffer = this.composer.renderTarget2;
    this.composer.render(deltaSec);
  }

  dispose(): void {
    this.composer.dispose();
    void this.renderer;
  }
}
