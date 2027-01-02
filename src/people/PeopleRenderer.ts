import * as THREE from 'three';
import { makeShadowOnly } from '../perf/shadowOnly';
import { bakeMotions, buildPersonGeometry, simplifyPerson, type BakedMotions, type PersonMotion } from './bakePeople';
import type { PersonColors, PersonModel } from './PeopleLooks';

/**
 * Dibuixa tota la gent de Calella amb el model del protagonista i molt poques crides: qui comparteix
 * model surt en una sola crida, i la gràfica mou els ossos llegint-los d'una textura (bakePeople.ts).
 * De lluny es fa servir el mateix model amb menys triangles; no hi ha cap forma de recanvi.
 */
const PEOPLE_TUNING = {
  /** Alçada en pantalla (píxels) on es passa al model senzill, i sota la qual ja no es dibuixa. */
  farPx: 130,
  minPx: 5,
  /** Fins on fan ombra (m). */
  shadowM: 90,
  heightM: 1.75,
  capacity: 32,
} as const;

const BODY_SCALE = { masculi: 1.02, femeni: 0.97, neutre: 1 } as const;
/** Capa que cap càmera no mira: els cossos on mesura l'enfocament no es dibuixen mai. */
const FOCUS_LAYER = 31;

const bodyGeometry = new THREE.CapsuleGeometry(0.22, 1.25, 2, 6).translate(0, 0.86, 0);
const bodyMaterial = new THREE.MeshBasicMaterial({ name: 'Cos_Enfocament' });

export class Person {
  readonly position = new THREE.Vector3();
  /** Cap on mira: 0 = +Z, com `atan2(dx, dz)` de cap on camina. */
  yaw = 0;
  motion: PersonMotion = 'idle';
  /** Velocitat real (m/s): marca la cadència de les cames. */
  speed = 0;
  scale = 1;
  visible = true;
  /** Cert mentre un personatge complet ocupa el seu lloc (posant de prop). */
  isReplaced = false;
  phase = Math.random();
  /** Cos amagat on mesura l'autofocus. */
  readonly body = new THREE.Mesh(bodyGeometry, bodyMaterial);
  readonly packed = new Float32Array(4);

  constructor(readonly model: PersonModel, public colors: PersonColors) {
    this.body.layers.set(FOCUS_LAYER);
    this.setColors(colors);
  }

  setColors(colors: PersonColors): void {
    this.colors = colors;
    [colors.skin, colors.hair, colors.top, colors.pants].forEach((hex, i) => {
      this.packed[i] = Number.parseInt(hex.slice(1), 16);
    });
  }
}

const NATURAL_SPEED: Partial<Record<PersonMotion, number>> = { walk: 3.0, run: 6.5 };

const PARS = /* glsl */ `
uniform highp sampler2D uMotion;
attribute vec4 aBones;
attribute vec4 aWeights;
attribute float iRow;
mat4 personBone( const in float bone ) {
  int x = int( bone + 0.5 ) * 3;
  int y = int( iRow + 0.5 );
  vec4 a = texelFetch( uMotion, ivec2( x, y ), 0 );
  vec4 b = texelFetch( uMotion, ivec2( x + 1, y ), 0 );
  vec4 c = texelFetch( uMotion, ivec2( x + 2, y ), 0 );
  return mat4( a.x, b.x, c.x, 0., a.y, b.y, c.y, 0., a.z, b.z, c.z, 0., a.w, b.w, c.w, 1. );
}
mat4 personSkin() {
  mat4 m = personBone( aBones.x ) * aWeights.x;
  if ( aWeights.y > 0. ) m += personBone( aBones.y ) * aWeights.y;
  if ( aWeights.z > 0. ) m += personBone( aBones.z ) * aWeights.z;
  if ( aWeights.w > 0. ) m += personBone( aBones.w ) * aWeights.w;
  return m / max( m[ 3 ][ 3 ], 0.001 );
}`;

const COLOR_PARS = /* glsl */ `
attribute vec3 aColor;
attribute float aSlot;
attribute vec4 iPalette;
flat out vec3 vPerson;
vec3 personTint( const in float packed ) {
  vec3 c = vec3( floor( packed / 65536. ), mod( floor( packed / 256. ), 256. ), mod( packed, 256. ) ) / 255.;
  return mix( c / 12.92, pow( ( c + 0.055 ) / 1.055, vec3( 2.4 ) ), step( 0.04045, c ) );
}`;

/** Al vestit, un matís diferent a cada cara, com el protagonista (PhotographerModel.ts); a la pell, gairebé gens. */
const COLOR_MAIN = /* glsl */ `
vec3 tint = aSlot < 0.5 ? vec3( 1. ) : personTint( aSlot < 1.5 ? iPalette.x : aSlot < 2.5 ? iPalette.y : aSlot < 3.5 ? iPalette.z : iPalette.w );
float facet = fract( sin( float( gl_VertexID % 4096 ) * 12.9898 ) * 43758.5453 ) - 0.5;
vPerson = aColor * tint * ( 1. + facet * ( abs( aSlot - 1. ) < 0.5 ? 0.036 : 0.14 ) );`;

function patchVertex(shader: { vertexShader: string; uniforms: Record<string, THREE.IUniform> }, motion: THREE.IUniform, hasColor: boolean): void {
  shader.uniforms.uMotion = motion;
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', `#include <common>\n${PARS}${hasColor ? COLOR_PARS : ''}`)
    .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nobjectNormal = mat3( personSkin() ) * objectNormal;')
    .replace('#include <begin_vertex>', `vec3 transformed = ( personSkin() * vec4( position, 1. ) ).xyz;${hasColor ? COLOR_MAIN : ''}`);
}

/** Un model carregat: malla de prop i de lluny, amb les dades de cada persona. */
class Batch {
  private readonly rows: THREE.InstancedBufferAttribute;
  private readonly palettes: THREE.InstancedBufferAttribute | null;
  readonly mesh: THREE.InstancedMesh;
  private count = 0;

  constructor(geometry: THREE.BufferGeometry, material: THREE.Material, name: string, hasColor = true, capacity: number = PEOPLE_TUNING.capacity) {
    this.rows = new THREE.InstancedBufferAttribute(new Float32Array(capacity), 1).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute;
    this.palettes = hasColor ? (new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute) : null;
    geometry.setAttribute('iRow', this.rows);
    if (this.palettes) geometry.setAttribute('iPalette', this.palettes);
    this.mesh = new THREE.InstancedMesh(geometry, material, capacity);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.name = name;
    this.mesh.frustumCulled = false;
    this.mesh.raycast = () => {}; // l'enfocament mesura sobre els cossos
    this.mesh.receiveShadow = hasColor;
    this.mesh.count = 0;
    this.mesh.visible = false;
  }

  begin(): void {
    this.count = 0;
  }

  add(matrix: THREE.Matrix4, row: number, packed: Float32Array): void {
    if (this.count >= this.rows.count) return;
    this.mesh.setMatrixAt(this.count, matrix);
    this.rows.setX(this.count, row);
    this.palettes?.set(packed, this.count * 4);
    this.count++;
  }

  end(): void {
    this.mesh.count = this.count;
    this.mesh.visible = this.count > 0;
    if (!this.count) return;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.rows.needsUpdate = true;
    if (this.palettes) this.palettes.needsUpdate = true;
  }
}

export class PeopleRenderer {
  readonly group = new THREE.Group();
  private readonly bodies = new THREE.Group();
  private readonly people = new Set<Person>();
  private readonly models = new Map<string, PersonModel>();
  private readonly batches = new Map<string, { near: Batch; far: Batch }>();
  private shadow: Batch | null = null;
  private motions: BakedMotions | null = null;
  private readonly motionUniform: THREE.IUniform = { value: null };
  private readonly material: THREE.MeshStandardMaterial;
  private readonly depthMaterial: THREE.MeshDepthMaterial;
  private readonly frustum = new THREE.Frustum();
  private readonly tmpMatrix = new THREE.Matrix4();
  private readonly tmpSphere = new THREE.Sphere();
  private readonly tmpQuat = new THREE.Quaternion();
  private readonly tmpScale = new THREE.Vector3();
  private readonly tmpEuler = new THREE.Euler();

  /** `prewarm`: prepara els materials a la gràfica abans que es vegin, perquè no s'encalli. */
  constructor(scene: THREE.Scene, private readonly prewarm: (root: THREE.Object3D) => Promise<void>) {
    this.group.name = 'Calella_People';
    this.bodies.name = 'Calella_People_Bodies';
    scene.add(this.group, this.bodies);

    this.material = new THREE.MeshStandardMaterial({ name: 'Gent', roughness: 0.8, flatShading: true });
    this.material.onBeforeCompile = (shader) => {
      patchVertex(shader, this.motionUniform, true);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nflat in vec3 vPerson;')
        .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= vPerson;');
    };
    this.material.customProgramCacheKey = () => 'ffc_people';
    this.depthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
    this.depthMaterial.onBeforeCompile = (shader) => patchVertex(shader, this.motionUniform, false);
    this.depthMaterial.customProgramCacheKey = () => 'ffc_people_depth';

    bakeMotions()
      .then((motions) => {
        this.motions = motions;
        this.motionUniform.value = motions.texture;
      })
      .catch((err) => console.warn('No s\'ha pogut preparar la gent del carrer:', err));
  }

  add(model: PersonModel, colors: PersonColors): Person {
    const person = new Person(model, colors);
    this.models.set(model.id, model);
    this.people.add(person);
    this.bodies.add(person.body);
    return person;
  }

  remove(person: Person): void {
    this.people.delete(person);
    person.body.removeFromParent();
  }

  /** Cert quan ja es poden veure persones. */
  get isReady(): boolean {
    return this.batches.size > 0;
  }

  /** Es crida cada fotograma, després de moure tothom. */
  update(deltaSec: number, camera: THREE.PerspectiveCamera, isPaused = false): void {
    if (!this.motions) return;
    this.buildNext();
    const T = PEOPLE_TUNING;
    camera.updateMatrixWorld();
    this.frustum.setFromProjectionMatrix(this.tmpMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const pxPerM = window.innerHeight / 2 / Math.tan(THREE.MathUtils.degToRad(camera.getEffectiveFOV()) / 2);
    this.shadow?.begin();
    for (const { near, far } of this.batches.values()) {
      near.begin();
      far.begin();
    }
    for (const p of this.people) {
      p.body.visible = p.visible;
      if (!p.visible) continue;
      p.body.position.copy(p.position);
      p.body.scale.setScalar(p.scale);
      const rows = this.motions.rows[p.motion];
      if (!isPaused) p.phase = (p.phase + (deltaSec * this.cadence(p)) / rows.durationSec) % 1;
      const batch = this.batches.get(p.model.id);
      if (!batch || p.isReplaced) continue;

      const distance = Math.max(0.5, camera.position.distanceTo(p.position));
      const heightPx = (T.heightM * p.scale * pxPerM) / distance;
      const hasShadow = distance < T.shadowM;
      if (heightPx < T.minPx) continue;
      this.tmpSphere.center.copy(p.position).setY(p.position.y + 0.9 * p.scale);
      this.tmpSphere.radius = 1.3 * p.scale;
      const isInView = this.frustum.intersectsSphere(this.tmpSphere);
      if (!isInView && !hasShadow) continue;

      const row = rows.first + Math.min(rows.count - 1, Math.floor(p.phase * rows.count));
      this.tmpQuat.setFromEuler(this.tmpEuler.set(0, p.yaw + Math.PI, 0)); // el model mira cap a -Z
      this.tmpScale.setScalar(p.scale * BODY_SCALE[p.model.character.gender]);
      this.tmpMatrix.compose(p.position, this.tmpQuat, this.tmpScale);
      if (hasShadow) this.shadow?.add(this.tmpMatrix, row, p.packed);
      if (isInView) (heightPx < T.farPx ? batch.far : batch.near).add(this.tmpMatrix, row, p.packed);
    }
    this.shadow?.end();
    for (const { near, far } of this.batches.values()) {
      near.end();
      far.end();
    }
  }

  private cadence(p: Person): number {
    const natural = NATURAL_SPEED[p.motion];
    return natural ? THREE.MathUtils.clamp(p.speed / natural, 0.6, 1.8) : 1;
  }

  /** Un model per fotograma: fer-los tots de cop encallaria la imatge. */
  private buildNext(): void {
    for (const model of this.models.values()) {
      if (this.batches.has(model.id)) continue;
      const near = buildPersonGeometry(model);
      const far = simplifyPerson(near);
      if (!this.shadow) {
        this.shadow = new Batch(far.clone(), this.depthMaterial, 'Gent_Ombra', false, 128);
        const { mesh } = this.shadow;
        mesh.material = new THREE.MeshBasicMaterial({ name: 'Gent_Ombra', colorWrite: false, depthWrite: false, fog: false });
        mesh.customDepthMaterial = this.depthMaterial;
        makeShadowOnly(mesh);
        this.group.add(mesh);
      }
      const batch = {
        near: new Batch(near, this.material, `Gent_${model.id}`),
        far: new Batch(far, this.material, `Gent_${model.id}_lluny`),
      };
      const isFirst = this.batches.size === 0;
      this.batches.set(model.id, batch);
      this.group.add(batch.near.mesh, batch.far.mesh);
      if (isFirst) {
        // Tots comparteixen el material: n'hi ha prou de preparar-lo un cop, amb el grup amagat
        this.group.visible = false;
        batch.near.mesh.visible = true;
        void this.prewarm(this.group).finally(() => (this.group.visible = true));
      }
      return;
    }
  }
}
