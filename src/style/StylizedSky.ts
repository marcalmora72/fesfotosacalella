import * as THREE from 'three';

export interface SkyPalette {
  top: THREE.ColorRepresentation;
  horizon: THREE.ColorRepresentation;
  bottom: THREE.ColorRepresentation;
  sunGlow: THREE.ColorRepresentation;
}

/**
 * Cúpula de cel amb degradat (lila a dalt, daurat a l'horitzó) i halo del sol,
 * a l'estil de les il·lustracions low-poly de referència. No usa textures.
 */
export class StylizedSky {
  readonly mesh: THREE.Mesh;
  private readonly material: THREE.ShaderMaterial;

  constructor(radius = 3800) {
    this.material = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        topColor: { value: new THREE.Color(0x7c6fb0) },
        horizonColor: { value: new THREE.Color(0xf4b27a) },
        bottomColor: { value: new THREE.Color(0x6b5a7a) },
        sunGlowColor: { value: new THREE.Color(0xffd29a) },
        sunDir: { value: new THREE.Vector3(0, 0.2, 1).normalize() },
        sunGlowStrength: { value: 0.6 },
      },
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vec4 worldPos = modelMatrix * vec4(position, 1.0);
          vDir = worldPos.xyz - cameraPosition;
          gl_Position = projectionMatrix * viewMatrix * worldPos;
          gl_Position.z = gl_Position.w; // sempre al fons
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 topColor;
        uniform vec3 horizonColor;
        uniform vec3 bottomColor;
        uniform vec3 sunGlowColor;
        uniform vec3 sunDir;
        uniform float sunGlowStrength;
        varying vec3 vDir;
        void main() {
          vec3 dir = normalize(vDir);
          float h = dir.y;
          vec3 col = h > 0.0
            ? mix(horizonColor, topColor, pow(smoothstep(0.0, 0.75, h), 0.7))
            : mix(horizonColor, bottomColor, smoothstep(0.0, 0.25, -h));
          float sunAmount = max(dot(dir, normalize(sunDir)), 0.0);
          col += sunGlowColor * (pow(sunAmount, 8.0) * 0.35 + pow(sunAmount, 120.0) * 0.9) * sunGlowStrength;
          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    });

    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 32, 16), this.material);
    this.mesh.name = 'Stylized_Sky';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -1000;
    this.mesh.userData.keepSmooth = true;
  }

  setPalette(p: SkyPalette, glowStrength: number): void {
    this.material.uniforms.topColor.value.set(p.top);
    this.material.uniforms.horizonColor.value.set(p.horizon);
    this.material.uniforms.bottomColor.value.set(p.bottom);
    this.material.uniforms.sunGlowColor.value.set(p.sunGlow);
    this.material.uniforms.sunGlowStrength.value = glowStrength;
  }

  setSunDirection(dir: THREE.Vector3): void {
    this.material.uniforms.sunDir.value.copy(dir).normalize();
  }

  getHorizonColor(): THREE.Color {
    return this.material.uniforms.horizonColor.value as THREE.Color;
  }

  followCamera(camera: THREE.Camera): void {
    this.mesh.position.copy(camera.position);
  }
}
