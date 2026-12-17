import * as THREE from 'three';
import type { CalellaLoader } from './CalellaLoader';
import type { PhotoMetadata } from './types';

export class ExhibitionsManager {
  private readonly scene: THREE.Scene;
  private readonly loader: CalellaLoader;
  private readonly firaGroup = new THREE.Group();
  private readonly festimatgeGroup = new THREE.Group();
  private readonly textureLoader = new THREE.TextureLoader();

  private firaPhotos: PhotoMetadata[] = [];
  private festimatgePhotos: PhotoMetadata[] = [];

  constructor(scene: THREE.Scene, loader: CalellaLoader) {
    this.scene = scene;
    this.loader = loader;
    this.firaGroup.name = 'La_Fira_Passeig_Panels';
    this.festimatgeGroup.name = 'Festimatge_Llobet_Guri_Hall';
    this.scene.add(this.firaGroup, this.festimatgeGroup);

    this.buildFiraStands();
    this.buildFestimatgeGallery();
  }

  /**
   * Construeix els panells expositius al Passeig Manuel Puigvert (La Fira).
   */
  private buildFiraStands(): void {
    const passeig = this.loader.getLocations().find((l) => l.id === 'passeig_manuel_puigvert');
    const base = passeig
      ? this.loader.latLonToGround(passeig.lat, passeig.lon, passeig.elevationM)
      : { x: 352, y: 2, z: 62 };

    const standMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.5, metalness: 0.4 });
    const frameMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.4 });

    for (let i = 0; i < 6; i++) {
      const stand = new THREE.Group();
      const postL = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.5, 8), standMat);
      postL.position.set(-1.3, 1.25, 0);
      const postR = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.5, 8), standMat);
      postR.position.set(1.3, 1.25, 0);
      const board = new THREE.Mesh(new THREE.BoxGeometry(2.5, 1.6, 0.12), frameMat);
      board.position.set(0, 1.65, 0);
      board.name = `fira_panel_${i}`;

      stand.add(postL, postR, board);
      stand.position.set(base.x - 25 + i * 10, base.y, base.z + 6);
      this.firaGroup.add(stand);
    }
  }

  /**
   * Construeix les parets i bastidors de la mega exposició interior del Festimatge dins la Fàbrica Llobet-Guri.
   */
  private buildFestimatgeGallery(): void {
    const fabrica = this.loader.getLocations().find((l) => l.id === 'fabrica_llobet_guri');
    const base = fabrica
      ? this.loader.latLonToGround(fabrica.interiorLat ?? fabrica.lat, fabrica.interiorLon ?? fabrica.lon, fabrica.elevationM)
      : { x: 253, y: 14, z: -430 };

    const wallMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.85 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.6 });

    for (let i = 0; i < 6; i++) {
      const wall = new THREE.Group();
      const panel = new THREE.Mesh(new THREE.BoxGeometry(3.4, 2.4, 0.2), wallMat);
      panel.position.set(0, 1.4, 0);
      panel.name = `festimatge_panel_${i}`;

      const plinth = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.25, 0.35), trimMat);
      plinth.position.set(0, 0.125, 0);

      wall.add(panel, plinth);
      const row = Math.floor(i / 3);
      const col = i % 3;
      wall.position.set(base.x - 8 + col * 8, base.y, base.z - 10 + row * 12);
      this.festimatgeGroup.add(wall);
    }
  }

  /**
   * Penja una fotografia real del jugador als panells de La Fira o del Festimatge.
   */
  publishToExhibition(photo: PhotoMetadata): void {
    if (photo.competition === 'la_fira') {
      const idx = this.firaPhotos.length % 6;
      this.firaPhotos.push(photo);
      this.applyPhotoTexture(this.firaGroup, `fira_panel_${idx}`, photo.dataUrl, 2.3, 1.45);
    } else if (photo.competition === 'festimatge') {
      const idx = this.festimatgePhotos.length % 6;
      this.festimatgePhotos.push(photo);
      this.applyPhotoTexture(this.festimatgeGroup, `festimatge_panel_${idx}`, photo.dataUrl, 3.0, 2.0);
    }
  }

  private applyPhotoTexture(
    group: THREE.Group,
    panelName: string,
    dataUrl: string,
    width: number,
    height: number
  ): void {
    const panel = group.getObjectByName(panelName);
    if (!panel) return;

    this.textureLoader.load(dataUrl, (texture) => {
      texture.colorSpace = THREE.SRGBColorSpace;
      const artMesh = new THREE.Mesh(
        new THREE.PlaneGeometry(width, height),
        new THREE.MeshBasicMaterial({ map: texture })
      );
      artMesh.position.set(0, 0, 0.12);
      panel.add(artMesh);

      const artMeshBack = artMesh.clone();
      artMeshBack.rotation.y = Math.PI;
      artMeshBack.position.set(0, 0, -0.12);
      panel.add(artMeshBack);
    });
  }
}
