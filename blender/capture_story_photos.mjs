/**
 * Fotos en blanc i negre de l'inici (càrrega i història) → public/images/historia/*.webp
 *
 * Són captures del mateix joc. Cal tornar-lo a executar quan canvia el model d'un d'aquests llocs,
 * o l'inici ensenyarà una Calella que ja no existeix:
 *
 *   npx vite --port 5199        (en una altra finestra)
 *   node blender/capture_story_photos.mjs [nom ...]
 *
 * Sense noms les refà totes. Necessita Playwright amb Chromium. Un nom nou també s'ha d'afegir a
 * PHOTOS, a src/story/StoryBackdrop.ts.
 */
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const { chromium } = createRequire(import.meta.url)('playwright');
const OUT = join(dirname(fileURLToPath(import.meta.url)), '../public/images/historia');
/** Al maig els arbres tenen fulla, com a les fotos de sempre. */
const URL = process.env.FFC_URL ?? 'http://localhost:5199/?mes=5';
const WIDTH = 1280;
const HEIGHT = 720;

/** Metres locals. `eye`: alçada dels ulls sobre el terra; `y`: alçada absoluta (vistes aèries). */
const SHOTS = {
  mercat: { x: 173, z: -305, eye: 1.7, look: [163, 13, -268], fov: 60 },
  'mercat-carrer': { x: 181, z: -265, eye: 1.7, look: [147.8, 13, -243.1], fov: 65 },
  esglesia: { x: -27, z: 13, eye: 1.7, look: [-8, 14, -8], fov: 65 },
  'nucli-antic': { x: -70, z: 70, y: 45, look: [15, 20, -10], fov: 60 },
  'fabrica-llobet-guri': { x: 300, z: -350, y: 48, look: [220, 22, -470], fov: 60 },
  'escola-pia': { x: 274, z: -317, eye: 1.7, look: [288, 13.5, -329], fov: 65 },
  orfeo: { x: 626, z: -245, eye: 1.7, look: [602, 10, -252.5], fov: 55 },
  passeig: { x: 420, z: 40, eye: 1.7, look: [300, 5, 110], fov: 60 },
  'platja-les-roques': { x: -1010, z: 735, y: 10, look: [-960, 17, 670], fov: 60 },
  far: { x: -1032, z: 658, y: 53, look: [-990, 47, 628], fov: 60 },
  torretes: { x: -1376, z: 695, eye: 1.7, look: [-1367, 93.5, 661], fov: 32 },
};
/** Coses del joc que no han de sortir a la foto. */
const HIDDEN = ['NomsCarrers', 'Calella_POI_Markers', 'Player_Photographer_Avatar', 'Player_Vehicle', 'Calella_Multiplayer_Bots', 'Calella_NPC_Crowd', 'Calella_NPC_Posers', 'Calella_Encounters', 'Calella_Encounter_Figures'];

/** Blanc i negre contrastat amb gra de pel·lícula (la vinyeta ja la posa el joc). */
async function develop(png, file) {
  const { data } = await sharp(png).greyscale().toColourspace('b-w').raw().toBuffer({ resolveWithObject: true });
  const sorted = Uint8Array.from(data).sort();
  const low = sorted[Math.floor(sorted.length * 0.01)];
  const high = sorted[Math.floor(sorted.length * 0.99)];
  let seed = 24;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < data.length; i += 1) {
    const t = Math.min(1, Math.max(0, (data[i] - low) / (high - low)));
    const contrast = t + 0.45 * (t * t * (3 - 2 * t) - t);
    const grain = (random() + random() + random() - 1.5) * 13;
    data[i] = Math.min(255, Math.max(0, 6 + contrast * 244 + grain));
  }
  await sharp(data, { raw: { width: WIDTH, height: HEIGHT, channels: 1 } }).webp({ quality: 40 }).toFile(file);
}

const names = process.argv.length > 2 ? process.argv.slice(2) : Object.keys(SHOTS);
const unknown = names.filter((name) => !SHOTS[name]);
if (unknown.length) throw new Error(`No hi ha cap foto que es digui: ${unknown.join(', ')}`);

const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  const page = await browser.newPage({ viewport: { width: WIDTH, height: HEIGHT }, deviceScaleFactor: 1 });
  await page.addInitScript(() => {
    localStorage.setItem('ffc_intro_v1', '1');
    localStorage.setItem('ffc_versio_mobil_v1', '3d');
    localStorage.setItem('ffc_color_ciutat_v1', 'whole');
  });
  await page.goto(URL);
  await page.waitForFunction(() => window.__ffc, null, { timeout: 300000 });
  await page.getByRole('button', { name: /^Jugar/ }).first().click({ timeout: 300000 });
  await page.waitForFunction(() => !window.__ffc.getTutorialStage(), null, { timeout: 300000 });
  await page.evaluate(async (hidden) => {
    const { cityZones, environment, engine } = window.__ffc;
    await cityZones.loadEverything();
    environment.setAutoCycle(false);
    environment.setTimeOfDay('dia', 0.1);
    environment.setWeather('assolellat');
    engine.stop();
    engine.applyQualityPreset('normal');
    for (const child of engine.scene.children) if (hidden.includes(child.name)) child.visible = false;
  }, HIDDEN);

  for (const name of names) {
    const dataUrl = await page.evaluate((shot) => {
      const { engine, loader, cityZones, parkedCars, environment, THREE } = window.__ffc;
      const camera = engine.camera;
      const ground = (x, z) => loader.getGroundHeight(x, z);
      camera.position.set(shot.x, shot.y ?? ground(shot.x, shot.z) + shot.eye, shot.z);
      camera.fov = shot.fov;
      camera.updateProjectionMatrix();
      camera.lookAt(...shot.look);
      camera.updateMatrixWorld();
      // Un parell de voltes perquè arribin el detall dels edificis, els cotxes i la llum d'aquest lloc
      for (let i = 0; i < 3; i += 1) {
        cityZones.update(1, camera);
        parkedCars.update(1, camera, cityZones.root, ground);
        environment.update(3, new THREE.Vector3(...shot.look), false);
      }
      engine.captureCanvasDataUrl();
      return engine.captureCanvasDataUrl();
    }, SHOTS[name]);
    await develop(Buffer.from(dataUrl.split(',')[1], 'base64'), join(OUT, `${name}.webp`));
    console.log(name);
  }
} finally {
  await browser.close();
}
