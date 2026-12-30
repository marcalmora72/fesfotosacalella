/**
 * Arbres i roques del nivell que es poden reconèixer a les fotos → public/data/nature.json
 *
 * No es torna a llegir OpenStreetMap: les posicions surten de les malles que el joc dibuixa
 * (public/models/zones), perquè la foto reconegui exactament l'arbre que es veu. Cada capçada
 * és una bola de 20 cares separada de les altres. El material diu el grup d'espècies; per als
 * arbres del Catàleg d'Arbres d'Interès Local (src/data/landmarks.json) mana la fitxa.
 *
 * Cal tornar-lo a executar si es regenera el nivell:  node blender/build_nature_catalog.mjs
 */
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import draco3d from 'draco3dgltf';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const ZONES = join(ROOT, 'public/models/zones');
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  'draco3d.decoder': await draco3d.createDecoderModule(),
});

/** Parts separades d'una malla: vèrtexs units per posició. Retorna capses {min, max}. */
function islands(position, indices) {
  const ids = new Map();
  const parent = [];
  const pts = [];
  const find = (i) => {
    while (parent[i] !== i) i = parent[i] = parent[parent[i]];
    return i;
  };
  const vid = new Int32Array(position.length / 3);
  for (let i = 0; i < vid.length; i++) {
    const p = [position[i * 3], position[i * 3 + 1], position[i * 3 + 2]];
    const key = p.map((v) => Math.round(v * 20)).join();
    let id = ids.get(key);
    if (id === undefined) {
      id = parent.length;
      ids.set(key, id);
      parent.push(id);
      pts.push(p);
    }
    vid[i] = id;
  }
  for (let t = 0; t < indices.length; t += 3) {
    const a = find(vid[indices[t]]);
    parent[find(vid[indices[t + 1]])] = a;
    parent[find(vid[indices[t + 2]])] = a;
  }
  const boxes = new Map();
  pts.forEach((p, i) => {
    const r = find(i);
    const b = boxes.get(r) ?? { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity], n: 0, top: p };
    b.n++;
    if (p[1] > b.top[1]) b.top = p;
    for (let k = 0; k < 3; k++) {
      b.min[k] = Math.min(b.min[k], p[k]);
      b.max[k] = Math.max(b.max[k], p[k]);
    }
    boxes.set(r, b);
  });
  return [...boxes.values()];
}

const byMaterial = new Map();
for (const file of readdirSync(ZONES).filter((f) => /^zone_.*\.gltf$/.test(f) && !f.includes('edificis'))) {
  const doc = await io.read(join(ZONES, file));
  for (const node of doc.getRoot().listNodes()) {
    for (const prim of node.getMesh()?.listPrimitives() ?? []) {
      const name = prim.getMaterial()?.getName().replace('Calella_', '') ?? '';
      if (!/^(Fulla|Flor|Roca)/.test(name)) continue;
      const t = node.getWorldTranslation();
      const pos = prim.getAttribute('POSITION').getArray().slice();
      for (let i = 0; i < pos.length; i++) pos[i] += t[i % 3];
      const list = byMaterial.get(name) ?? [];
      list.push(...islands(pos, prim.getIndices().getArray()));
      byMaterial.set(name, list);
    }
  }
}

// ---------------------------------------------------------------- Espècies i llocs
const { origin } = JSON.parse(readFileSync(join(ROOT, 'public/models/calella_level.json'), 'utf8'));
const { trees: catalogTrees } = JSON.parse(readFileSync(join(ROOT, 'src/data/landmarks.json'), 'utf8'));
const { locations } = JSON.parse(readFileSync(join(ROOT, 'public/data/locations.json'), 'utf8'));
const RAD = Math.PI / 180;
const toLocal = (lat, lon) => [
  (lon - origin.lon) * RAD * 6378137 * Math.cos(origin.lat * RAD),
  -(lat - origin.lat) * RAD * 6378137,
];

/** Espècie de cada fitxa del Catàleg AIL 2018 (vegeu SINGULARS a tree_species.py). */
const AIL_SPECIES = {
  AIL01: 'alzina', AIL02: 'alzina', AIL03: 'alzina', AIL05: 'pi_pinyer', AIL06: 'alzina', AIL07: 'pi_pinyer',
  AIL08: 'olivera', AIL09: 'olivera', AIL10: 'margallo', AIL11: 'arbre_amor', AIL12: 'garrofer', AIL13: 'datilera',
  AIL14: 'palmera_canaries', AIL15: 'palmera_canaries', AIL16: 'ombu', AIL17: 'om', AIL18: 'pollancre', AIL19: 'alber',
  AIL20: 'platan', AIL21: 'magnolia', AIL22: 'alzina', AIL23: 'alzina', AIL25: 'suro',
};
/** Espècie quan l'arbre no té fitxa. La resta de fulles sense fitxa no se sap què són i no es compten. */
const MATERIAL_SPECIES = { Fulla_Pi: 'pi_pinyer', Fulla_Platan: 'platan' };
const SINGULAR_MAX_M = 16;

// Contorn del Parc Dalmau i eix del passeig, d'OpenStreetMap (ODbL)
const osm = readFileSync(join(ROOT, 'blender/data/calella_osm.osm'), 'utf8');
const nodeAt = new Map([...osm.matchAll(/<node id="(\d+)"[^>]*? lat="([\d.-]+)" lon="([\d.-]+)"/g)].map((m) => [m[1], toLocal(+m[2], +m[3])]));
const ways = new Map([...osm.matchAll(/<way id="(\d+)"[\s\S]*?<\/way>/g)].map((m) => [m[1], m[0]]));
const wayNodes = (id) => [...(ways.get(id) ?? '').matchAll(/<nd ref="(\d+)"/g)].map((m) => nodeAt.get(m[1])).filter(Boolean);
const dalmauRel = osm.match(/<relation id="17709868"[\s\S]*?<\/relation>/)[0];
const dalmauEdges = [...dalmauRel.matchAll(/type="way" ref="(\d+)" role="outer"/g)].flatMap((m) => {
  const pts = wayNodes(m[1]);
  return pts.slice(1).map((p, i) => [pts[i], p]);
});
const inDalmau = (x, z) =>
  dalmauEdges.reduce((c, [[ax, az], [bx, bz]]) => (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax ? !c : c), false);
const passeig = [...ways].filter(([, t]) => t.includes('v="Passeig de Manuel Puigvert"')).flatMap(([id]) => wayNodes(id));
const inPasseig = (x, z) => passeig.some(([px, pz]) => Math.hypot(px - x, pz - z) < 45);

const singulars = catalogTrees
  .filter((t) => AIL_SPECIES[t.id])
  .map((t) => ({ ...t, xz: toLocal(t.lat, t.lon), species: AIL_SPECIES[t.id] }));
/** Material de cada espècie: una fitxa només pot donar nom a una capçada del seu color. */
const SPECIES_MATERIAL = {
  pi_pinyer: 'Fulla_Pi', platan: 'Fulla_Platan', om: 'Fulla_Platan', olivera: 'Fulla_Grisa', arbre_amor: 'Flor_Rosa',
  pollancre: 'Fulla_Generica', alber: 'Fulla_Generica', margallo: 'Fulla_Palmera', datilera: 'Fulla_Palmera', palmera_canaries: 'Fulla_Palmera',
};

const species = [];
const places = ['', 'passeig_manuel_puigvert', 'parc_dalmau'];
const names = [''];
const idx = (list, v) => (list.includes(v) ? list.indexOf(v) : list.push(v) - 1);
const round = (v) => Math.round(v * 10) / 10;
const trees = [];
/** El Parc Dalmau es dibuixa a part (blender/build_parc_dalmau.py): els arbres del nivell que hi cauen no es veuen. */
const dalmau = JSON.parse(readFileSync(join(ROOT, 'public/data/parc_dalmau.json'), 'utf8'));
const inPatch = (x, z) => {
  let hit = false;
  dalmau.ring.forEach(([bx, by], i) => {
    const [ax, ay] = dalmau.ring.at(i - 1);
    if (ay > -z !== by > -z && x < ((bx - ax) * (-z - ay)) / (by - ay) + ax) hit = !hit;
  });
  return hit;
};
const PATCH_SPECIES = { pi: 'pi_pinyer', platan: 'platan', alzina: 'alzina', olivera: 'olivera', arbre_amor: 'arbre_amor' };
for (const [material, boxes] of byMaterial) {
  if (material === 'Roca') continue;
  // Trossos solts d'una capçada tallada entre dues zones: no són un arbre
  for (const b of boxes.filter((c) => c.n >= 10)) {
    const x = (b.min[0] + b.max[0]) / 2;
    const z = (b.min[2] + b.max[2]) / 2;
    if (inPatch(x, z)) continue;
    const near = singulars
      .filter((s) => (SPECIES_MATERIAL[s.species] ?? 'Fulla_Fosca') === material)
      .map((s) => ({ s, d: Math.hypot(s.xz[0] - x, s.xz[1] - z) }))
      .sort((p, q) => p.d - q.d)[0];
    // Pins i plàtans n'hi ha molts: la fitxa només és del que hi cau a sobre
    const reach = MATERIAL_SPECIES[material] ? 4 : SINGULAR_MAX_M;
    const singular = near && near.d < reach ? near.s : null;
    const kind = singular?.species ?? MATERIAL_SPECIES[material];
    if (!kind) continue;
    const place = inPasseig(x, z) ? places[1] : inDalmau(x, z) ? places[2] : '';
    trees.push([
      round(x), round(z), round(b.min[1]), round(b.max[1]),
      round(Math.max(b.max[0] - b.min[0], b.max[2] - b.min[2]) / 2),
      idx(species, kind), idx(places, place), idx(names, singular?.name ?? ''),
    ]);
  }
}

for (const [kind, x, y, , base, tip, radius] of dalmau.trees) {
  const known = PATCH_SPECIES[kind];
  if (!known) continue;
  const near = singulars
    .filter((s) => s.species === known)
    .map((s) => ({ s, d: Math.hypot(s.xz[0] - x, s.xz[1] + y) }))
    .sort((p, q) => p.d - q.d)[0];
  const name = near && near.d < 4 ? near.s.name : '';
  trees.push([round(x), round(-y), round(base), round(tip), round(radius), idx(species, known), idx(places, places[2]), idx(names, name)]);
}

// Roques a tocar del mar on es poden posar els corbs marins
const cove = locations.find((l) => l.id === 'platja_les_roques');
const [cx, cz] = toLocal(cove.lat, cove.lon);
const perches = byMaterial
  .get('Roca')
  .filter((b) => b.n === 12 && b.top[1] > 0.8 && b.top[1] < 6 && Math.hypot(b.top[0] - cx, b.top[2] - cz) < 140)
  .map((b) => [round(b.top[0]), Math.round(b.top[1] * 100) / 100, round(b.top[2])]);

// Camins i bancs del Parc Dalmau: per saber si surten a la foto
const paths = [];
for (const [id, t] of ways) {
  if (!/k="highway" v="(footway|path|track|steps|pedestrian)"/.test(t)) continue;
  const pts = wayNodes(id);
  for (let i = 1; i < pts.length; i++) {
    const [[ax, az], [bx, bz]] = [pts[i - 1], pts[i]];
    const n = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az) / 5));
    for (let k = 0; k < n; k++) {
      const [x, z] = [ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n];
      if (inDalmau(x, z)) paths.push([round(x), round(z)]);
    }
  }
}
const { props } = JSON.parse(readFileSync(join(ROOT, 'public/data/street_props.json'), 'utf8'));
const benches = props.filter((p) => p.k === 'bench').map((p) => toLocal(p.lat, p.lon)).filter(([x, z]) => inDalmau(x, z)).map((p) => p.map(round));

// Branques on es posen les mallerengues: pins del parc a tocar d'un camí, a la cara que hi dona
const park = locations.find((l) => l.id === 'parc_dalmau');
const [dx, dz] = toLocal(park.lat, park.lon);
const branches = trees
  .filter((t) => places[t[6]] === 'parc_dalmau' && species[t[5]] === 'pi_pinyer' && Math.hypot(t[0] - dx, t[1] - dz) < 130)
  .map((t) => {
    const near = paths.map((p) => ({ p, d: Math.hypot(p[0] - t[0], p[1] - t[1]) })).sort((a, b) => a.d - b.d)[0];
    return { t, ...near };
  })
  .filter((b) => b.d > b.t[4] + 1 && b.d < 13)
  .map(({ t, p, d }) => {
    const [ux, uz] = [(p[0] - t[0]) / d, (p[1] - t[1]) / d];
    const r = t[4] + 0.25;
    return [round(t[0] + ux * r), round((t[2] + t[3]) / 2), round(t[1] + uz * r), t[0], t[1]];
  });

const out = {
  _font: 'Generat per blender/build_nature_catalog.mjs (malles del nivell; Catàleg AIL 2018; © OpenStreetMap contributors, ODbL). No editar a mà.',
  species, places, names,
  _trees: '[x, z, base de la capçada, punta, radi, espècie, lloc, nom del catàleg]',
  trees,
  _branches: '[x, y, z de l’ocell, x, z del tronc]',
  perches, branches, paths, benches,
};
const file = join(ROOT, 'public/data/nature.json');
writeFileSync(file, JSON.stringify(out));
const count = (i) => trees.reduce((m, t) => ({ ...m, [i(t)]: (m[i(t)] ?? 0) + 1 }), {});
console.log(count((t) => `${places[t[6]] || 'altres'}/${species[t[5]]}`));
console.log(names.slice(1).join(' · '), `\n${trees.length} arbres, ${perches.length} roques, ${branches.length} branques, ${paths.length} punts de camí, ${benches.length} bancs, ${(JSON.stringify(out).length / 1024).toFixed(0)} kB`);
