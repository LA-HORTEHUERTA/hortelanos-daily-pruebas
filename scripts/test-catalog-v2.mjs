#!/usr/bin/env node
// Catálogo v2 (bloque 6.3): activable juego a juego. Vale con cualquier combinación de juegos activados. Run: node scripts/test-catalog-v2.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { catalogText, NEW_PROTOCOL, PREVIEW_PATH, ROOMS_REPO, toCatalogV2, V2_GAMES } from './gen-catalog-v2.mjs';
import { pickRelease } from './publish-pack.mjs';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const real = JSON.parse(readFileSync(join(ROOT, 'catalog', 'catalog.json'), 'utf8'));
const preview = JSON.parse(readFileSync(PREVIEW_PATH, 'utf8'));
let ok = 0;
const test = (name, fn) => { fn(); ok += 1; console.log(`  ok  ${name}`); };

// Dónde está cada pack mientras su juego no se activa.
const ORIGINAL = Object.fromEntries(['dailygold', 'dailyred', 'dailysteven', 'dailycintia'].map((id) => [id, {
  repo: id === 'dailycintia' ? 'elhortelanoo/dailycintia-content' : `elhortelanoo/${id}`, asset: `${id}-content.zip`, tagPrefix: 'content-v',
}]));
const inRooms = (id) => ({ repo: ROOMS_REPO, asset: `${id}-content.zip`, tagPrefix: `${id}-v` });
const OLD_PROTOCOL = { dailygold: 'dailyred-conf-v2+status-v1', dailyred: 'dailyred-conf-v2+status-v1' };
const SINCE = '2027-01-02'; // fecha de prueba, no la real
const activated = (catalog) => catalog.games.filter((g) => g.content.repo === ROOMS_REPO).map((g) => g.id);

/** Un catálogo válido, sea cual sea la combinación de juegos activados. */
function checkCatalog(catalog) {
  const on = activated(catalog);
  assert.equal(catalog.schemaVersion, on.length ? 2 : 1, `schemaVersion con ${on.join(', ') || 'ningún juego activado'}`);
  assert.deepEqual(catalog.games.map((g) => g.id), Object.keys(ORIGINAL));
  for (const id of on) assert.ok(V2_GAMES.includes(id), `${id} no puede estar en rooms`);
  for (const g of catalog.games) assert.deepEqual({ ...g.content }, on.includes(g.id) ? inRooms(g.id) : ORIGINAL[g.id], g.id);
  // Red y Gold cambian de repo y de protocolo a la vez: nunca uno sin el otro.
  for (const g of catalog.games) {
    const isOn = on.includes(g.id);
    assert.equal(g.protocolId, isOn || !OLD_PROTOCOL[g.id] ? 'dailymax-conf-v1+status-v1' : OLD_PROTOCOL[g.id], `${g.id}: protocolo`);
    if (g.archiveSince !== undefined) assert.ok(isOn && NEW_PROTOCOL[g.id] && /^\d{4}-\d{2}-\d{2}$/.test(g.archiveSince), `${g.id}: archiveSince`);
  }
  assert.equal(JSON.stringify(catalog).split(ROOMS_REPO).length - 1, on.length, 'nada más apunta a rooms');
}

// El catálogo real sin ninguna activación, para probar todas las combinaciones.
const base = JSON.parse(JSON.stringify(real));
base.schemaVersion = 1;
for (const g of base.games) {
  g.content = { ...ORIGINAL[g.id] };
  g.protocolId = OLD_PROTOCOL[g.id] ?? g.protocolId;
  delete g.archiveSince;
}
const COMBOS = Array.from({ length: 2 ** V2_GAMES.length }, (_, n) => V2_GAMES.filter((_id, i) => n & (1 << i)));

test(`el catalogo real es valido (activados: ${activated(real).join(', ') || 'ninguno'})`, () => checkCatalog(real));
test('todas las combinaciones de activacion dan un catalogo valido y la misma vista previa', () => {
  for (const ids of COMBOS) {
    const catalog = ids.length ? toCatalogV2(base, ids) : base;
    checkCatalog(catalog);
    assert.deepEqual(activated(catalog), ids);
    assert.equal(catalogText(toCatalogV2(catalog)), catalogText(toCatalogV2(base)), ids.join(',') || 'ninguno');
  }
});
test('la vista previa v2 es la que sale del catalogo real (no se desincroniza)', () => {
  assert.equal(readFileSync(PREVIEW_PATH, 'utf8').replace(/\r\n/g, '\n'), catalogText(toCatalogV2(real)));
});
test('el catalogo real activa un juego que cambia de motor solo con la fecha del cambio (archiveSince)', () => {
  for (const g of real.games) if (NEW_PROTOCOL[g.id]) assert.equal(g.content.repo === ROOMS_REPO, g.archiveSince !== undefined, g.id);
});
test('v2: schemaVersion 2; los cuatro juegos pueden ir a hortelanos-rooms', () => {
  assert.equal(ROOMS_REPO, 'elhortelanoo/hortelanos-rooms');
  assert.deepEqual(V2_GAMES, ['dailygold', 'dailyred', 'dailysteven', 'dailycintia']);
  checkCatalog(preview);
  assert.deepEqual(activated(preview), V2_GAMES);
});
test('v2: activar Red y Gold cambia repo, protocolo y fecha, y no toca a Steven ni a Cintia', () => {
  const next = toCatalogV2(real, ['dailyred', 'dailygold'], { since: SINCE });
  checkCatalog(next);
  for (const id of ['dailyred', 'dailygold']) {
    const [was, now] = [real, next].map((c) => c.games.find((g) => g.id === id));
    assert.deepEqual(now, { ...was, protocolId: NEW_PROTOCOL[id], archiveSince: SINCE, content: inRooms(id) });
  }
  for (const id of ['dailysteven', 'dailycintia']) assert.deepEqual(next.games.find((g) => g.id === id), real.games.find((g) => g.id === id), id);
});
test('v2: se activa juego a juego y las activaciones se suman', () => {
  const one = toCatalogV2(base, ['dailycintia']);
  assert.deepEqual(activated(one), ['dailycintia']);
  const both = toCatalogV2(one, ['dailysteven']);
  assert.deepEqual(activated(both), ['dailysteven', 'dailycintia']);
  assert.equal(catalogText(toCatalogV2(both, ['dailygold', 'dailyred'])), catalogText(toCatalogV2(base)));
});
test('v2: un juego desconocido no se puede activar', () => {
  for (const id of ['dailyx']) assert.throws(() => toCatalogV2(real, [id]), /no se puede activar/, id);
});
test('v2: lo demas del catalogo no cambia (versiones, menu, lanzador)', () => {
  const strip = (c) => JSON.stringify({ ...c, schemaVersion: 0, games: c.games.map((g) => ({ ...g, content: null, protocolId: null, archiveSince: null })) });
  assert.equal(strip(preview), strip(real));
});
test('v2: no toca el catalogo original', () => {
  const before = JSON.stringify(real);
  toCatalogV2(real);
  assert.equal(JSON.stringify(real), before);
});
test('v2: con las releases mezcladas de todas las rooms, cada juego activado elige la suya', () => {
  const rel = V2_GAMES.flatMap((id, i) => [{ tag_name: `${id}-v0.${i}.3` }, { tag_name: `${id}-v0.${i}.12` }, { tag_name: `${id}-v9.0.0`, draft: true }]);
  rel.push({ tag_name: 'content-v5.0.0' }, { tag_name: 'dailycintia-v7.0.0-rc1' });
  V2_GAMES.forEach((id, i) => assert.equal(pickRelease(rel, preview.games.find((g) => g.id === id).content.tagPrefix).release.tag_name, `${id}-v0.${i}.12`, id));
});
console.log(`\n${ok} pruebas ok`);
