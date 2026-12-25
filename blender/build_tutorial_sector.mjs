#!/usr/bin/env node
/**
 * Retalla l'espai del tutorial del nivell ja generat, perquè el joc no hagi de baixar tota la ciutat.
 *
 * Entrada: public/models/zones/ (split_level_zones.mjs) i public/models/calella_heroes.glb/.json.
 * Sortida: public/models/tutorial/
 *   - sector.gltf + .bin   terra i edificis retallats pel contorn, i els arbres, cotxes i mobles que hi
 *                          caben sencers. Les textures són les de zones/tex/.
 *   - heroes_inici.glb     edificis singulars de dins del contorn
 *   - heroes_resta.glb     la resta: es baixen en obrir tota la ciutat
 *   - sector.json          contorn (x, z), mides i empremta dels fitxers d'origen
 *
 * `npm run build` l'executa sempre; si l'origen no ha canviat, no fa res.
 * Ús: node blender/build_tutorial_sector.mjs [--force]
 */
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { cloneDocument, dedup, draco, mergeDocuments, prune, unpartition } from '@gltf-transform/functions';
import draco3d from 'draco3dgltf';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const MODELS = join(ROOT, 'public/models');
const ZONES = join(MODELS, 'zones');
const OUT = join(MODELS, 'tutorial');
const HEROES = join(MODELS, 'calella_heroes.glb');

/**
 * Contorn de l'espai del tutorial, en metres locals (x = est, z = sud). Ha de ser convex: el joc el fa
 * servir com a plans de retall. Hi entren la Llobet-Guri, la plaça de la Policia, El Carrilet, l'Escola
 * Pia, el Mercat, els carrers que els uneixen i dues parades del Carrilet (parada_fabrica i parada_mercat).
 */
const OUTLINE = [
  [62, -222], [120, -178], [215, -178], [396, -284], [412, -400],
  [384, -492], [318, -548], [212, -562], [138, -494], [62, -345],
];

/**
 * El terra i els edificis es retallen exactament pel contorn: si es traguessin els edificis que el
 * travessen, a la vora hi quedarien parets invisibles (la màscara de col·lisions és la de sempre).
 * La resta (arbres, cotxes, bancs…) hi va sencera o no hi va.
 */
const CLIPPED =
  /^Calella_(Facana_\w+|Terrat\w*|Teula\w*|Mur_\w+|Asfalt|Paviment|Cami_Terra|Balast|Terra_Urbana|Sorra|Gespa|Gespa_Artificial|Herba_Seca|Roca|Cautxu|Pati_Escola|Pintura_\w+|Pista_\w+|Vorada|Vorera)$/;
/** Vèrtexs a menys d'aquesta distància (m) són del mateix objecte. */
const WELD_M = 0.04;

for (let i = 0; i < OUTLINE.length; i++) {
  const [a, b, c] = [0, 1, 2].map((k) => OUTLINE[(i + k) % OUTLINE.length]);
  if ((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]) >= 0) throw new Error(`El contorn no és convex a ${b}`);
}
/** Distància (m) cap a dins de l'aresta i; negativa a fora. */
const edgeDist = (i, x, z) => {
  const [ax, az] = OUTLINE[i];
  const [bx, bz] = OUTLINE[(i + 1) % OUTLINE.length];
  return -((bx - ax) * (z - az) - (bz - az) * (x - ax)) / Math.hypot(bx - ax, bz - az);
};
const inside = (x, z) => OUTLINE.every((_, i) => edgeDist(i, x, z) >= 0);

const index = JSON.parse(readFileSync(join(ZONES, 'zones.json'), 'utf8'));
const xs = OUTLINE.map((p) => p[0]);
const zs = OUTLINE.map((p) => p[1]);
const box = { minX: Math.min(...xs), maxX: Math.max(...xs), minZ: Math.min(...zs), maxZ: Math.max(...zs) };
const zones = index.zones.filter(
  ({ rect: r }) => r && r.minX < box.maxX && r.maxX > box.minX && r.minZ < box.maxZ && r.maxZ > box.minZ
);
const inputs = zones.flatMap((z) => [z.base, z.detail].filter(Boolean).map((p) => join(ZONES, p.url)));

// Salts de línia normalitzats: a Windows, Git pot canviar els dels fitxers de text
const hash = createHash('sha256');
for (const f of [...inputs.flatMap((g) => [g, g.replace(/\.gltf$/, '.bin')]), HEROES]) hash.update(readFileSync(f));
hash.update(readFileSync(fileURLToPath(import.meta.url), 'utf8').replace(/\r\n/g, '\n'));
const source = hash.digest('hex').slice(0, 16);
const manifest = join(OUT, 'sector.json');
if (!process.argv.includes('--force') && existsSync(manifest) && JSON.parse(readFileSync(manifest, 'utf8')).source === source) {
  console.log('Espai del tutorial: ja està al dia.');
  process.exit(0);
}
mkdirSync(OUT, { recursive: true });

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  'draco3d.encoder': await draco3d.createEncoderModule(),
  'draco3d.decoder': await draco3d.createDecoderModule(),
});

/** Triangles d'una primitiva: cada vèrtex és { semàntica: [valors] }. */
function readTriangles(prim) {
  const semantics = prim.listSemantics();
  const accessors = semantics.map((s) => prim.getAttribute(s));
  const indices = prim.getIndices();
  const count = indices ? indices.getCount() : accessors[0].getCount();
  const vertex = (i) => Object.fromEntries(semantics.map((s, k) => [s, accessors[k].getElement(i, [])]));
  const out = [];
  for (let i = 0; i < count; i += 3) out.push([0, 1, 2].map((k) => vertex(indices ? indices.getScalar(i + k) : i + k)));
  return out;
}

/** Retalla un triangle pel contorn (Sutherland-Hodgman) interpolant tots els atributs. */
function clipTriangle(tri) {
  let poly = tri;
  for (let e = 0; e < OUTLINE.length && poly.length; e++) {
    const d = poly.map((v) => edgeDist(e, v.POSITION[0], v.POSITION[2]));
    if (d.every((v) => v >= 0)) continue;
    const next = [];
    poly.forEach((a, i) => {
      const j = (i + 1) % poly.length;
      const b = poly[j];
      if (d[i] >= 0) next.push(a);
      if (d[i] >= 0 !== d[j] >= 0) {
        const t = d[i] / (d[i] - d[j]);
        next.push(Object.fromEntries(Object.keys(a).map((s) => [s, a[s].map((v, k) => v + (b[s][k] - v) * t)])));
      }
    });
    poly = next;
  }
  return poly.slice(2).map((_, i) => [poly[0], poly[i + 1], poly[i + 2]]);
}

function writeTriangles(doc, prim, tris) {
  const buffer = doc.getRoot().listBuffers()[0];
  const ids = new Map();
  const vertices = [];
  const idx = tris.flat().map((v) => {
    const key = Object.values(v).map((a) => a.map((n) => n.toFixed(4)).join()).join('|');
    if (!ids.has(key)) ids.set(key, vertices.push(v) - 1);
    return ids.get(key);
  });
  for (const s of prim.listSemantics()) {
    const old = prim.getAttribute(s);
    const acc = doc.createAccessor().setType(old.getType()).setBuffer(buffer);
    acc.setArray(new Float32Array(vertices.flatMap((v) => v[s])));
    prim.setAttribute(s, acc);
  }
  prim.setIndices(doc.createAccessor().setType('SCALAR').setBuffer(buffer).setArray(new Uint32Array(idx)));
}

/** Agrupa els triangles que es toquen (encara que siguin de materials diferents). */
class Objects {
  parent = [];
  grid = new Map();
  find(i) {
    while (this.parent[i] !== i) i = this.parent[i] = this.parent[this.parent[i]];
    return i;
  }
  /** Punt de la graella; l'uneix amb els punts veïns a menys de WELD_M. */
  point(p) {
    const c = p.map((v) => Math.floor(v / WELD_M));
    const own = c.join();
    let id = -1;
    for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) {
      for (const q of this.grid.get([c[0] + x, c[1] + y, c[2] + z].join()) ?? []) {
        if (Math.hypot(q.p[0] - p[0], q.p[1] - p[1], q.p[2] - p[2]) > WELD_M) continue;
        if (id < 0) id = this.find(q.id);
        else this.parent[this.find(q.id)] = id;
      }
    }
    if (id < 0) {
      id = this.parent.length;
      this.parent.push(id);
    }
    if (!this.grid.has(own)) this.grid.set(own, []);
    const cell = this.grid.get(own);
    if (!cell.some((q) => q.p[0] === p[0] && q.p[1] === p[1] && q.p[2] === p[2])) cell.push({ p, id });
    return id;
  }
  triangle(tri) {
    const [a, b, c] = tri.map((v) => this.point(v.POSITION));
    this.parent[this.find(b)] = this.find(a);
    this.parent[this.find(c)] = this.find(a);
    return a;
  }
}

const near = (tri) => tri.some((v) => v.POSITION[0] > box.minX - 200 && v.POSITION[0] < box.maxX + 200 && v.POSITION[2] > box.minZ - 200 && v.POSITION[2] < box.maxZ + 200);

/** Es queda el terra i els edificis retallats, i només els altres objectes que caben sencers dins del contorn. */
function cropDocument(doc) {
  const objects = new Objects();
  const volumes = [];
  for (const mesh of doc.getRoot().listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      const tris = readTriangles(prim).filter(near);
      if (CLIPPED.test(prim.getMaterial()?.getName() ?? '')) {
        const kept = tris.flatMap(clipTriangle);
        if (kept.length) writeTriangles(doc, prim, kept);
        else prim.dispose();
      } else volumes.push({ prim, tris: tris.map((t) => ({ t, id: objects.triangle(t) })) });
    }
  }
  const outside = new Set();
  for (const { tris } of volumes) {
    for (const { t, id } of tris) if (!t.every((v) => inside(v.POSITION[0], v.POSITION[2]))) outside.add(objects.find(id));
  }
  // Les unions posteriors poden haver canviat l'arrel d'un grup
  const out = new Set([...outside].map((id) => objects.find(id)));
  for (const { prim, tris } of volumes) {
    const kept = tris.filter(({ id }) => !out.has(objects.find(id))).map(({ t }) => t);
    if (kept.length) writeTriangles(doc, prim, kept);
    else prim.dispose();
  }
  for (const node of doc.getRoot().listNodes()) if (!node.getMesh()?.listPrimitives().length) node.dispose();
}

const sizeOf = (name) => statSync(join(OUT, name)).size;
const DRACO = { quantizePosition: 16, quantizeNormal: 10, quantizeColor: 8, quantizeTexcoord: 12 };

// ------------------------------------------------------------------ Terra, edificis, arbres i mobles
let sector = null;
for (const file of inputs) {
  const doc = await io.read(file);
  const uris = doc.getRoot().listTextures().map((t) => t.getURI());
  // Les caixes de lluny sobren: tot l'espai es veu de prop
  for (const node of doc.getRoot().listNodes()) if (node.getExtras()?.ffc_lod === 'far') node.dispose();
  doc.getRoot().listTextures().forEach((t, i) => t.setURI(`../zones/${uris[i]}`));
  await doc.transform(prune());
  if (sector) mergeDocuments(sector, doc);
  else sector = doc;
}
const scenes = sector.getRoot().listScenes();
for (const extra of scenes.slice(1)) {
  for (const child of extra.listChildren()) scenes[0].addChild(child);
  extra.dispose();
}
cropDocument(sector);
for (const node of sector.getRoot().listNodes()) node.setExtras({});
await sector.transform(dedup({ keepUniqueNames: true }), prune(), unpartition(), draco(DRACO));
sector.getRoot().listBuffers()[0].setURI('sector.bin');
const { json, resources } = await io.writeJSON(sector, { basename: 'sector' });
writeFileSync(join(OUT, 'sector.gltf'), JSON.stringify(json));
// Només el .bin: les imatges ja són a zones/tex/
writeFileSync(join(OUT, 'sector.bin'), resources['sector.bin']);

// ------------------------------------------------------------------ Edificis singulars
const heroes = await io.read(HEROES);
/** Nom de l'edifici d'una peça: `Hero_Heroi_EscolaPia_recinte_m5` → `Heroi_EscolaPia`. */
const building = (name) => /^Hero_(Ajuntament_Vell|Heroi_[^_]+|[^_]+)/.exec(name)?.[1] ?? name;
const centers = new Map();
for (const node of heroes.getRoot().listNodes()) {
  const m = node.getWorldMatrix();
  for (const prim of node.getMesh()?.listPrimitives() ?? []) {
    const pos = prim.getAttribute('POSITION');
    const c = centers.get(building(node.getName())) ?? { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity };
    for (let i = 0; i < pos.getCount(); i++) {
      const [x, y, z] = pos.getElement(i, []);
      const wx = m[0] * x + m[4] * y + m[8] * z + m[12];
      const wz = m[2] * x + m[6] * y + m[10] * z + m[14];
      c.minX = Math.min(c.minX, wx);
      c.maxX = Math.max(c.maxX, wx);
      c.minZ = Math.min(c.minZ, wz);
      c.maxZ = Math.max(c.maxZ, wz);
    }
    centers.set(building(node.getName()), c);
  }
}
const first = new Set([...centers].filter(([, c]) => inside((c.minX + c.maxX) / 2, (c.minZ + c.maxZ) / 2)).map(([n]) => n));
for (const [name, wanted] of [['heroes_inici.glb', true], ['heroes_resta.glb', false]]) {
  const doc = cloneDocument(heroes);
  for (const node of doc.getRoot().listNodes()) if (node.getMesh() && first.has(building(node.getName())) !== wanted) node.dispose();
  await doc.transform(dedup({ keepUniqueNames: true }), prune(), unpartition(), draco(DRACO));
  await io.write(join(OUT, name), doc);
}

const part = (url, extra = 0) => ({ url, bytes: sizeOf(url) + extra });
writeFileSync(
  manifest,
  `${JSON.stringify({
    version: 1,
    source,
    outline: OUTLINE,
    zones: zones.map((z) => z.id),
    sector: part('sector.gltf', sizeOf('sector.bin')),
    heroes: { first: part('heroes_inici.glb'), rest: part('heroes_resta.glb') },
  })}\n`
);
const kb = (n) => `${Math.round(n / 1024)} kB`;
console.log(`Espai del tutorial (zones ${zones.map((z) => z.id).join(', ')}): ${kb(sizeOf('sector.gltf') + sizeOf('sector.bin'))}`);
console.log(`Edificis singulars: inici ${kb(sizeOf('heroes_inici.glb'))} (${[...first].join(', ')}), resta ${kb(sizeOf('heroes_resta.glb'))}`);
