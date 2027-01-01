import * as THREE from 'three';
import './shop.css';
import type { CalellaLoader } from '../CalellaLoader';
import type { CameraSystem } from '../CameraSystem';
import type { CustomizationManager } from '../CustomizationManager';
import type { FotofilmHQ } from '../FotofilmHQ';
import type { PlayerController } from '../PlayerController';
import { getAutoEquip } from '../rewards/AutoEquip';
import { newPiece, type NewGear } from '../rewards/GearReveal';
import type { PlayerProfile, TimeOfDay } from '../types';
import type { GameHud } from '../ui/hud/GameHud';
import type { ScreenFade } from '../ui/ScreenFade';
import {
  COMPLEMENT_GROUPS,
  EQUIPMENT_SHEETS,
  complementStatus,
  equipmentStatus,
  getEquipmentSheet,
  complementSlot,
  isComplementEquipped,
  statusLabel,
  type ComplementGroup,
  type ShopItemStatus,
} from './ShopData';
// L'interior 3D i el catàleg imprès són fitxers JS a part (import() dinàmic): no calen per
// arrencar el joc i es baixen en segon pla o, com a molt tard, durant el fos a negre d'entrar.
import { VEHICLE_MODELS, VEHICLE_WHEELS, vehicleModelLabel, vehiclePartKey } from '../mobility/VehicleCatalog';
import type { ShopActionResult, ShopCatalogView } from './ShopCatalogView';
import type { ShopFocus, ShopInterior, ShopTarget } from './ShopInterior';

export interface ShopControllerDeps {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  loader: CalellaLoader;
  player: PlayerController;
  cameraSystem: CameraSystem;
  hud: GameHud;
  fade: ScreenFade;
  hq: FotofilmHQ;
  customization: CustomizationManager;
  profile: PlayerProfile;
  /** Alçada del terra del carrer (relleu de Blender o LowPolyWorld). */
  groundAt: (x: number, z: number) => number;
  /** Torna a connectar el jugador al terreny i les col·lisions de Calella en sortir. */
  restoreWorld: () => void;
  /** Desa el perfil i avisa la resta de la UI (ProfileStore). */
  onProfileChanged: () => void;
  /** Peça acabada de comprar: s'ensenya al personatge en tancar el catàleg. */
  onNewGear: (gear: NewGear) => void;
  /** Es pot entrar ara? (el tutorial ho pot impedir). Per defecte, sempre. */
  canEnter?: () => boolean;
}

const EYE_HEIGHT = 1.7;
/** Mitja amplada de la porta: el pas entre els dos pals del rètol (m). */
const DOOR_HALF_WIDTH = 0.95;
/** Un salt més llarg que això en un fotograma és un viatge ràpid, no creuar la porta (m). */
const MAX_STEP = 3;

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** Etiquetes curtes de les vitrines, com a la maqueta. */
const SHORT_LABEL: Record<string, string> = {
  cam_compacta: 'Bridge',
  cam_reflex: 'Full Frame',
  cam_reflex_43: 'Micro 4/3',
  cam_reflex_medium: 'Mig format',
  lens_12: '12 mm',
  lens_18: '18 mm',
  lens_22: '22 mm',
  lens_45: '45 mm',
  lens_55: '55 mm',
  lens_85: '85 mm',
  lens_200: '200 mm',
  uv_protector: 'UV',
  polaritzador_cpl: 'CPL',
  nd_densitat_neutra: 'ND',
  difusor_cinematografic: 'Difusor',
  para_sol: 'Para-sol',
  flash_extern: 'Flaix',
  tripode_plegat: 'Trípode',
};

/**
 * Associació FFC a la Fàbrica Llobet-Guri: s'hi entra creuant la porta del rètol i se'n surt
 * trepitjant el llindar, sense cap tecla. En mirar una peça de les vitrines apareix el seu rètol
 * (nom, preu, estat). `L` obre el catàleg: a la peça que mires o, si no en mires cap, on era.
 * Les compres passen per FotofilmHQ.buyItem i CustomizationManager; després es crida
 * `onProfileChanged` perquè ProfileStore les desi.
 */
export class ShopController {
  private interior: ShopInterior | null = null;
  private catalog: ShopCatalogView | null = null;
  private modules: Promise<void> | null = null;
  private readonly hqCenter: THREE.Vector3;
  private timeOfDay: TimeOfDay | null = null;
  private readonly tip: HTMLDivElement;
  private readonly entrance: THREE.Vector3;
  private readonly entranceYaw: number;
  private readonly entranceMarker: THREE.Group;
  private inside = false;
  private busy = false;
  private focus: ShopFocus = null;
  /** Posició del fotograma anterior respecte a la porta, per saber quan es creua. */
  private lastAtDoor: { x: number; z: number } | null = null;
  private markerTime = 0;

  constructor(private readonly deps: ShopControllerDeps) {
    const hqCenter = this.findHqCenter();
    this.hqCenter = hqCenter;

    const ent = this.findEntrance(hqCenter);
    this.entrance = ent.pos;
    this.entranceYaw = ent.yaw;
    this.entranceMarker = this.buildEntranceMarker();
    deps.scene.add(this.entranceMarker);

    this.tip = document.createElement('div');
    this.tip.className = 'shop-tip';
    document.body.appendChild(this.tip);
  }

  /** Baixa i munta l'interior 3D i el catàleg (un sol cop). main.ts ho demana en segon pla. */
  loadModules(): Promise<void> {
    if (!this.modules) {
      this.modules = Promise.all([import('./ShopInterior'), import('./ShopCatalogView')]).then(
        ([{ ShopInterior }, { ShopCatalogView }]) => {
          const toTarget = (id: string): ShopTarget => ({ type: 'equipment', itemId: id, label: SHORT_LABEL[id] ?? id });
          // A les vitrines, només el que es ven: el mòbil ja el porta tothom
          const equipment = EQUIPMENT_SHEETS.filter((s) => s.item.costTickets > 0).map((s) => toTarget(s.item.id));
          const complements: ShopTarget[] = COMPLEMENT_GROUPS.flatMap((g) =>
            g.options.map((o): ShopTarget => ({ type: 'complement', group: g.group, optionId: o.id, label: SHORT_LABEL[o.id] ?? o.label }))
          );
          this.interior = new ShopInterior(this.deps.scene, this.hqCenter, { equipment, complements });
          if (this.timeOfDay) this.interior.setTimeOfDay(this.timeOfDay);
          this.catalog = new ShopCatalogView({
            getProfile: () => this.deps.profile,
            buyEquipment: (id) => this.buyEquipment(id),
            equipEquipment: (id) => this.equipEquipment(id),
            buyOrEquipComplement: (group, id) => this.buyOrEquipComplement(group, id),
            buyOrEquipVehiclePart: (id) => this.buyOrEquipVehiclePart(id),
            isEquipmentActive: (id) => this.isEquipmentActive(id),
            getActiveCamera: () => this.deps.cameraSystem.getState().activeCamera,
            onClose: () => this.updateHudActions(),
          });
          this.refreshTags();
        },
        (err: unknown) => {
          this.modules = null; // es podrà tornar a provar
          throw err;
        }
      );
    }
    return this.modules;
  }

  // ------------------------------------------------------------------ API per a main.ts

  isInside(): boolean {
    return this.inside;
  }

  /** Cert si el jugador mira una peça de les vitrines. */
  isLookingAtItem(): boolean {
    return this.inside && this.focus?.kind === 'product';
  }

  /** Punt del carrer davant de la porta, i orientació per mirar-la. */
  getDoorApproach(distM = 3): { pos: THREE.Vector3; yaw: number } {
    const pos = this.entrance.clone();
    pos.x += Math.sin(this.entranceYaw) * distM;
    pos.z += Math.cos(this.entranceYaw) * distM;
    pos.y = this.deps.groundAt(pos.x, pos.z) + EYE_HEIGHT;
    return { pos, yaw: this.entranceYaw };
  }

  /** Surt de la botiga al carrer (p. ex. abans de «Tornar a començar»). No fa res si ja ets fora. */
  async leaveIfInside(): Promise<void> {
    if (!this.inside || this.busy) return;
    await this.exit();
  }

  isCatalogOpen(): boolean {
    return this.catalog?.isOpen() ?? false;
  }

  /** El catàleg ja s'ha baixat i es pot obrir a l'instant. */
  isCatalogReady(): boolean {
    return this.catalog !== null;
  }

  closeCatalog(): void {
    this.catalog?.close();
  }

  /** On és el jugador «a efectes del carrer» (pluja, fanals): a la porta quan és a dins. */
  getOutdoorAnchor(playerPos: THREE.Vector3): THREE.Vector3 {
    return this.inside ? this.entrance : playerPos;
  }

  /** Obre el catàleg imprès (des del taulell o des del panell de l'Associació FFC). */
  openCatalog(target?: { itemId?: string; complementGroup?: ComplementGroup; optionId?: string }): void {
    if (this.deps.cameraSystem.getState().isMounted) this.deps.cameraSystem.toggleCamera();
    this.hideTip();
    this.deps.hud.setContextActions(null);
    if (this.catalog) {
      this.catalog.openAt(target);
      return;
    }
    this.loadModules().then(
      () => this.catalog?.openAt(target),
      (err: unknown) => {
        console.warn("No s'ha pogut carregar el catàleg:", err);
        this.deps.hud.toast('⚠️ No s’ha pogut obrir el catàleg. Torna-ho a provar.');
        this.updateHudActions();
      }
    );
  }

  /** Tecla L: el catàleg, obert a la peça o a la vitrina que es té davant. */
  openCatalogAtFocus(): void {
    if (this.busy || !this.inside) return;
    const f = this.focus;
    if (f?.kind === 'product') {
      this.openCatalog(f.target.type === 'equipment' ? { itemId: f.target.itemId } : { optionId: f.target.optionId });
    } else if (f?.kind === 'vitrine' && f.vitrine === 'complements') this.openCatalog({ complementGroup: 'opticalFilter' });
    else this.openCatalog();
  }

  /** Quan el saldo o l'equip canvien des de fora (entregues, curs, Full del personatge). */
  onProfileUpdated(): void {
    this.refreshTags();
    this.catalog?.refresh();
    this.lastTipKey = '';
  }

  setTimeOfDay(tod: TimeOfDay): void {
    this.timeOfDay = tod;
    this.interior?.setTimeOfDay(tod);
  }

  /** Cridat cada fotograma. */
  update(deltaSec: number): void {
    this.markerTime += deltaSec;
    const ring = this.entranceMarker.getObjectByName('ring');
    if (ring) ring.scale.setScalar(1 + Math.sin(this.markerTime * 2.4) * 0.06);
    if (this.busy || this.isCatalogOpen()) return;

    const { player, cameraSystem } = this.deps;
    const photoMode = cameraSystem.getState().isMounted;
    if (!this.inside) {
      if (this.crossedDoor(player.position) && !photoMode && (this.deps.canEnter?.() ?? true)) void this.enter();
      return;
    }

    const prev = this.focus;
    this.focus = photoMode || !this.interior ? null : this.interior.getFocus(player.position, this.deps.camera);
    if (this.focus?.kind === 'exit') {
      void this.exit();
      return;
    }
    if (!sameFocus(prev, this.focus)) this.updateHudActions();
    this.updateTip();
  }

  // ------------------------------------------------------------------ Entrar i sortir

  /**
   * Cert si en aquest fotograma s'ha passat del carrer cap a la fàbrica entre els dos pals del
   * rètol. En sortir s'apareix a la banda del carrer: només s'hi torna a entrar creuant-la de nou.
   */
  private crossedDoor(pos: THREE.Vector3): boolean {
    const dx = pos.x - this.entrance.x;
    const dz = pos.z - this.entrance.z;
    const cos = Math.cos(this.entranceYaw);
    const sin = Math.sin(this.entranceYaw);
    // Eixos de la porta: z cap al carrer, x al llarg del rètol
    const now = { x: dx * cos - dz * sin, z: dx * sin + dz * cos };
    const prev = this.lastAtDoor;
    this.lastAtDoor = now;
    if (!prev || prev.z <= 0 || now.z > 0) return false;
    if (Math.hypot(now.x - prev.x, now.z - prev.z) > MAX_STEP) return false;
    const x = prev.x + ((now.x - prev.x) * prev.z) / (prev.z - now.z);
    return Math.abs(x) < DOOR_HALF_WIDTH;
  }

  private async enter(): Promise<void> {
    const { player, fade } = this.deps;
    this.busy = true;
    this.deps.hud.setContextActions(null);
    fade.setLabel('Associació FFC · Fàbrica Llobet-Guri');
    await fade.fadeOut();
    // Normalment ja s'ha baixat en segon pla; si no, s'acaba de baixar amb la pantalla en negre
    try {
      await this.loadModules();
    } catch (err) {
      console.warn("No s'ha pogut carregar l'interior de la botiga:", err);
      await fade.fadeIn();
      this.busy = false;
      this.deps.hud.toast('⚠️ No s’ha pogut obrir l’Associació FFC. Torna-ho a provar.');
      this.updateHudActions();
      return;
    }
    const interior = this.interior!;
    interior.setVisible(true);
    // A la botiga s'hi entra a peu (la bici o el patinet es queden a fora)
    if (player.getMobilityMode() !== 'a_peu') player.setMobilityMode('a_peu');
    const entry = interior.getEntryPosition(EYE_HEIGHT);
    player.teleportTo(entry.pos, entry.yaw);
    player.setWorldQuery(interior.query);
    this.inside = true;
    this.lastAtDoor = null;
    this.focus = null;
    await fade.fadeIn();
    this.busy = false;
    this.updateHudActions();
    this.deps.hud.toast('🏛️ Associació FFC: mira les vitrines o obre el catàleg. Per sortir, torna a creuar la porta');
  }

  private async exit(): Promise<void> {
    const { player, fade } = this.deps;
    this.busy = true;
    this.hideTip();
    this.deps.hud.setContextActions(null);
    fade.setLabel('Carrer de Sant Jaume');
    await fade.fadeOut();
    // Al carrer, un pas enllà de la porta i d'esquena a la fàbrica
    const out = this.entrance.clone();
    out.x += Math.sin(this.entranceYaw) * 1.5;
    out.z += Math.cos(this.entranceYaw) * 1.5;
    out.y = this.deps.groundAt(out.x, out.z) + EYE_HEIGHT;
    player.teleportTo(out, this.entranceYaw + Math.PI);
    this.deps.restoreWorld();
    this.interior?.setVisible(false);
    this.inside = false;
    this.focus = null;
    await fade.fadeIn();
    this.busy = false;
    this.updateHudActions();
  }

  // ------------------------------------------------------------------ Compres

  private buyEquipment(itemId: string): ShopActionResult {
    const res = this.deps.hq.buyItem(itemId, this.deps.profile);
    if (res.ok) {
      const sheet = getEquipmentSheet(itemId);
      const isLens = sheet?.item.kind === 'lens';
      const needsReflex = isLens && !this.hasReflex();
      const equipped = getAutoEquip() && !needsReflex && this.equipEquipment(itemId).ok;
      const next = needsReflex ? 'Per muntar-lo et cal una rèflex.' : isLens ? 'Ja el pots muntar.' : 'Ja la pots equipar.';
      res.message = `${res.message} ${equipped ? (isLens ? 'Ja el portes muntat.' : 'Ja la portes a sobre.') : next}`;
      this.deps.onNewGear({
        name: sheet?.item.name ?? 'Article',
        anchor: 'camera',
        equipped,
        note: equipped ? undefined : needsReflex ? 'et cal una rèflex per muntar-lo' : 's’equipa des del catàleg',
      });
      this.afterPurchase(`🛒 ${sheet?.item.name ?? 'Article'} comprat`);
    }
    return res;
  }

  private equipEquipment(itemId: string): ShopActionResult {
    const sheet = getEquipmentSheet(itemId);
    if (!sheet) return { ok: false, message: 'Article no trobat.' };
    const { cameraSystem, profile } = this.deps;
    const ok =
      sheet.item.kind === 'camera'
        ? cameraSystem.selectCameraTier(sheet.item.targetId as PlayerProfile['unlockedCameras'][number], profile)
        : cameraSystem.selectLens(sheet.item.targetId as PlayerProfile['unlockedLenses'][number], profile);
    if (!ok) return { ok: false, message: 'Encara no el tens.' };
    this.deps.onProfileChanged();
    return { ok: true, message: sheet.item.kind === 'camera' && sheet.item.targetId !== 'mobil_basic' ? `${sheet.item.name}: equipada.` : `${sheet.item.name}: ${sheet.item.kind === 'camera' ? 'equipat' : 'muntat'}.` };
  }

  private hasReflex(): boolean {
    return this.deps.cameraSystem.getState().activeCamera.startsWith('reflex');
  }

  private isEquipmentActive(itemId: string): boolean {
    const sheet = getEquipmentSheet(itemId);
    if (!sheet) return false;
    const st = this.deps.cameraSystem.getState();
    return sheet.item.kind === 'camera' ? st.activeCamera === sheet.item.targetId : st.activeLens === sheet.item.targetId;
  }

  private buyOrEquipComplement(group: ComplementGroup, optionId: string): ShopActionResult {
    const { profile, customization, cameraSystem } = this.deps;
    const def = COMPLEMENT_GROUPS.find((g) => g.group === group);
    const opt = def?.options.find((o) => o.id === optionId);
    if (!opt) return { ok: false, message: 'Article no trobat.' };
    const wasOwned = profile.unlockedCosmetics.includes(opt.id);
    const equip = wasOwned || getAutoEquip();
    const res = customization.unlockOrEquipOption(opt.id, opt.costTickets, profile, () => {
      if (equip) (profile.gear as unknown as Record<string, string>)[complementSlot(group, opt.id)] = opt.id;
    });
    if (res.ok) {
      cameraSystem.setGearCustomization(profile.gear);
      res.message = wasOwned ? `${opt.label} equipat.` : `${opt.label}: comprat${equip ? ' i equipat' : ''} (-${opt.costTickets} punts).`;
      const piece = wasOwned ? null : newPiece(opt.id, profile, cameraSystem.getState().activeCamera !== 'mobil_basic', equip);
      if (piece) this.deps.onNewGear(piece);
      this.afterPurchase(wasOwned ? '' : `🛒 ${opt.label} comprat`);
    }
    return res;
  }

  private buyOrEquipVehiclePart(id: string): ShopActionResult {
    const { profile, customization } = this.deps;
    const model = VEHICLE_MODELS.find((m) => m.id === id);
    const wheels = VEHICLE_WHEELS.find((w) => w.id === id);
    const part = model ?? wheels;
    if (!part) return { ok: false, message: 'Article no trobat.' };
    const name = model ? vehicleModelLabel(model.id) : `Rodes ${wheels!.label.toLowerCase()}`;
    const wasOwned = profile.unlockedCosmetics.includes(vehiclePartKey(part.id));
    const equip = wasOwned || getAutoEquip();
    const res = customization.unlockOrEquipOption(vehiclePartKey(part.id), part.cost, profile, () => {
      if (!equip) return;
      if (model) profile.vehicles[model.family].model = model.id;
      else for (const setup of Object.values(profile.vehicles)) setup.wheels = wheels!.id;
    });
    if (res.ok) {
      res.message = wasOwned ? `${name}: a punt.` : `${name}: ${equip ? 'a punt per sortir' : 'ja és teu'} (-${part.cost} punts).`;
      // No va al personatge sinó al vehicle: només s'avisa, sense la llum de l'estrena
      if (!wasOwned) this.deps.onNewGear({ name, anchor: 'back', equipped: false, note: equip ? 'a punt a Mobilitat (B)' : 'es tria a Mobilitat (B)' });
      this.afterPurchase('');
    }
    return res;
  }

  private afterPurchase(toast: string): void {
    this.deps.onProfileChanged();
    this.refreshTags();
    this.lastTipKey = '';
    // Amb el catàleg obert, la fitxa ja ho diu
    if (toast && !this.isCatalogOpen()) this.deps.hud.toast(toast);
  }

  private refreshTags(): void {
    this.interior?.refreshTags((t) => this.targetStatus(t).kind === 'owned');
  }

  private targetStatus(t: ShopTarget): ShopItemStatus {
    const { profile } = this.deps;
    if (t.type === 'equipment') {
      const sheet = getEquipmentSheet(t.itemId);
      return sheet ? equipmentStatus(sheet.item, profile) : { kind: 'available' };
    }
    const opt = COMPLEMENT_GROUPS.find((g) => g.group === t.group)?.options.find((o) => o.id === t.optionId);
    return opt ? complementStatus(opt, profile) : { kind: 'available' };
  }

  // ------------------------------------------------------------------ HUD

  private updateHudActions(): void {
    const { hud } = this.deps;
    if (this.isCatalogOpen() || this.busy) return hud.setContextActions(null);
    if (!this.inside) return hud.setContextActions(null);
    const label = this.focus?.kind === 'product' ? 'Veure al catàleg' : 'Catàleg d’articles';
    hud.setContextActions([{ key: 'L', label, onClick: () => this.openCatalogAtFocus() }]);
  }

  private lastTipKey = '';

  private updateTip(): void {
    const f = this.focus;
    if (!f || f.kind !== 'product') return this.hideTip();
    const p = f.anchor.clone().project(this.deps.camera);
    if (p.z > 1) return this.hideTip();
    const x = (p.x * 0.5 + 0.5) * window.innerWidth;
    const y = (-p.y * 0.5 + 0.5) * window.innerHeight;
    const key = `${f.target.type}:${f.target.type === 'equipment' ? f.target.itemId : f.target.optionId}`;
    if (key !== this.lastTipKey) {
      this.lastTipKey = key;
      this.tip.innerHTML = this.tipHtml(f.target);
    }
    const w = this.tip.offsetWidth || 320;
    const left = Math.min(window.innerWidth - w - 12, x + 56);
    this.tip.style.left = `${Math.max(12, left)}px`;
    this.tip.style.top = `${Math.max(12, Math.min(window.innerHeight - 200, y - 50))}px`;
    this.tip.classList.add('is-on');
  }

  private tipHtml(t: ShopTarget): string {
    const status = this.targetStatus(t);
    let name = t.label;
    let price = 0;
    let line = '';
    if (t.type === 'equipment') {
      const sheet = getEquipmentSheet(t.itemId);
      if (sheet) {
        name = sheet.item.name;
        price = sheet.item.costTickets;
        line = sheet.tagline;
      }
    } else {
      const opt = COMPLEMENT_GROUPS.find((g) => g.group === t.group)?.options.find((o) => o.id === t.optionId);
      if (opt) {
        name = opt.label;
        price = opt.costTickets;
        line = opt.description ?? '';
        if (isComplementEquipped(t.group, opt.id, this.deps.profile)) line += ' · Equipat';
      }
    }
    return `
      <div class="shop-tip-body">
        <h3>${esc(name)}</h3>
        <div class="price">${price} punts</div>
        <p>${esc(line)}</p>
        <div class="state is-${status.kind}">${esc(statusLabel(status))}</div>
      </div>
      <div class="shop-tip-foot"><span class="hud-key">L</span>Veure al catàleg</div>
    `;
  }

  private hideTip(): void {
    this.tip.classList.remove('is-on');
  }

  // ------------------------------------------------------------------ Situació de la porta

  private findHqCenter(): THREE.Vector3 {
    const { loader } = this.deps;
    const locs = loader.getLocations();
    const hq = locs.find((l) => l.isHQ) ?? locs.find((l) => l.id === 'fabrica_llobet_guri');
    if (!hq) return new THREE.Vector3();
    const p = loader.latLonToLocal(hq.lat, hq.lon, 0);
    return new THREE.Vector3(p.x, this.deps.groundAt(p.x, p.z), p.z);
  }

  /**
   * Porta de la botiga: el punt de carrer lliure més proper al centre de la Llobet-Guri
   * (davant la façana), amb prou espai per caminar. Mira cap a l'edifici.
   */
  private findEntrance(center: THREE.Vector3): { pos: THREE.Vector3; yaw: number } {
    const { loader } = this.deps;
    let best: { x: number; z: number; d: number } | null = null;
    for (let r = 2; r <= 70 && !best; r += 1) {
      for (let k = 0; k < 48; k++) {
        const a = (k / 48) * Math.PI * 2;
        const x = center.x + Math.cos(a) * r;
        const z = center.z + Math.sin(a) * r;
        if (loader.isBlocked(x, z) || loader.getClearance(x, z, 3) < 2) continue;
        // Que es pugui sortir cap al carrer (no un pati tancat)
        if (loader.getClearance(x, z, 6) < 2) continue;
        const d = Math.hypot(x - center.x, z - center.z);
        if (!best || d < best.d) best = { x, z, d };
      }
    }
    const x = best?.x ?? center.x;
    const z = best?.z ?? center.z + 18;
    const y = this.deps.groundAt(x, z);
    // yaw que mira cap al centre de la fàbrica (forward = (-sin yaw, 0, -cos yaw))
    const yaw = Math.atan2(-(center.x - x), -(center.z - z));
    return { pos: new THREE.Vector3(x, y, z), yaw };
  }

  /** Rètol penjat «Associació» i anell daurat a terra per trobar la porta. */
  private buildEntranceMarker(): THREE.Group {
    const g = new THREE.Group();
    g.name = 'Porta_Botiga_FotoFilm';
    g.position.copy(this.entrance);
    g.rotation.y = this.entranceYaw;
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(1.0, 1.25, 40),
      new THREE.MeshBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 0.75, depthWrite: false, side: THREE.DoubleSide })
    );
    ring.name = 'ring';
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.06;
    g.add(ring);

    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 192;
    const ctx = c.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#3b2a1a';
      ctx.fillRect(0, 0, 512, 192);
      ctx.strokeStyle = '#c9a77a';
      ctx.lineWidth = 8;
      ctx.strokeRect(10, 10, 492, 172);
      ctx.fillStyle = '#fdf6e3';
      ctx.textAlign = 'center';
      ctx.font = '700 62px Georgia, serif';
      ctx.fillText('ASSOCIACIÓ', 256, 96, 450);
      ctx.font = 'italic 34px Georgia, serif';
      ctx.fillStyle = '#fbbf24';
      ctx.fillText('Foto-Film Calella', 256, 148);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    // Taulell gruixut: el rètol només a la cara del carrer (+z), fusta llisa a la resta
    const board = new THREE.MeshStandardMaterial({ color: 0x3b2a1a, roughness: 0.85 });
    const face = new THREE.MeshStandardMaterial({ map: tex, emissive: 0x3b2a1a, emissiveIntensity: 0.2 });
    const sign = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.68, 0.06), [board, board, board, board, face, board]);
    // La cara del pla (+z local) mira cap al carrer, d'esquena a la fàbrica
    sign.position.set(0, 2.9, 0);
    g.add(sign);
    const postMat = new THREE.MeshStandardMaterial({ color: 0x3a2818, roughness: 0.8 });
    for (const x of [-0.95, 0.95]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 3.3, 6), postMat);
      post.position.set(x, 1.65, 0);
      g.add(post);
    }
    return g;
  }
}

function sameFocus(a: ShopFocus, b: ShopFocus): boolean {
  if (a === b) return true;
  if (!a || !b || a.kind !== b.kind) return false;
  if (a.kind === 'product' && b.kind === 'product') return a.target === b.target;
  if (a.kind === 'vitrine' && b.kind === 'vitrine') return a.vitrine === b.vitrine;
  return true;
}
