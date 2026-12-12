#!/usr/bin/env node
/**
 * Tests de runner/names-es.js y runner/names-es-data.js: nombres en español de España
 * calculados desde los ids guardados, en los cuatro dailies.
 * La comparación con el texto real de cada ROM está en scripts/verify-names-es.py
 * (necesita las ROM; no va en npm test). Ver docs/names-es.md.
 * Run: node scripts/test-names-es.mjs
 */

import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

const { namesTableFor, speciesNameEs, moveNameEs, itemNameEs, monNamesEs } = await import('../runner/names-es.js');
const { GEN3_NAMES_ES, EXPANSION_NAMES_ES } = await import('../runner/names-es-data.js');
const { teamReaderFor } = await import('../runner/history-team.js');
const { SPECIES_NAMES, MOVE_NAMES } = await import('../runner/archive-data.js');

let passed = 0;
let failed = 0;
async function test(name, fn) {
  try {
    await fn();
    passed += 1;
    console.log(`  ok  ${name}`);
  } catch (err) {
    failed += 1;
    console.error(`  FAIL ${name}`);
    console.error(err);
  }
}

const gamesDir = new URL('../games/', import.meta.url);
const manifests = Object.fromEntries(readdirSync(gamesDir, { withFileTypes: true })
  .filter((d) => d.isDirectory())
  .map((d) => [d.name, JSON.parse(readFileSync(new URL(`${d.name}/game.manifest.json`, gamesDir), 'utf8'))]));
// Packs publicados de Steven y Cintia (los del repo están en «awaiting-content-pack»).
const PUBLISHED = {
  dailysteven: { content: '0.1.11', romSha256: 'e17e37919fbd9b613b49e024ab4cac2aa62ac44ab2b6ca8bf3473c447d939ab5' },
  dailycintia: { content: '0.1.3', romSha256: '131961127d0a9963d831b9dd1fd6eb26056fecd7365548d2d8798d1a9799b929' },
};
const withPack = (m) => ({ ...m, contentVersion: PUBLISHED[m.id].content, archive: { format: 'steven-expansion-v1', symbols: 'archive/symbols.json' } });
const ctxFor = (manifest) => ({ reader: teamReaderFor(manifest), game: manifest.id, content: manifest.contentVersion });

const ALL = Object.keys(manifests).sort();
const tableOf = (game) => namesTableFor(ctxFor(PUBLISHED[game] ? withPack(manifests[game]) : manifests[game]));

await test('games/* contiene los cuatro dailies', () => {
  assert.deepEqual(ALL, ['dailycintia', 'dailygold', 'dailyred', 'dailysteven']);
});

// --- Selección de tabla

for (const game of ALL) {
  await test(`[${game}] hay tabla de nombres para su pack publicado`, () => {
    const table = tableOf(game);
    assert.ok(table, 'sin tabla');
    for (const kind of ['species', 'moves', 'items']) assert.ok(Object.keys(table[kind]).length > 100, kind);
  });
}

await test('Red y Gold comparten la tabla de Rojo Fuego (mismos ids); Steven y Cintia, cada uno la de su ROM', () => {
  assert.equal(tableOf('dailyred'), GEN3_NAMES_ES);
  assert.equal(tableOf('dailygold'), GEN3_NAMES_ES);
  assert.equal(tableOf('dailysteven').romSha256, PUBLISHED.dailysteven.romSha256);
  assert.equal(tableOf('dailycintia').romSha256, PUBLISHED.dailycintia.romSha256);
  assert.equal(namesTableFor({ reader: 'steven-archive', romSha256: PUBLISHED.dailycintia.romSha256 }).game, 'dailycintia');
});

await test('sin tabla para esa ROM o lector desconocido → null (se usará el nombre guardado)', () => {
  assert.equal(namesTableFor({ reader: 'steven-archive', game: 'dailycintia', content: '9.9.9' }), null);
  assert.equal(namesTableFor({ reader: 'steven-archive', romSha256: 'f'.repeat(64) }), null);
  assert.equal(namesTableFor({ reader: 'steven-archive' }), null);
  assert.equal(namesTableFor({ reader: 'otro' }), null);
  assert.equal(namesTableFor(), null);
  // Los manifests del repo de Steven/Cintia aún no tienen pack: sin lector, sin tabla.
  assert.equal(namesTableFor(ctxFor(manifests.dailysteven)), null);
});

await test('un daily nuevo de Rojo Fuego entra sin código', () => {
  const nuevo = { id: 'dailynuevo', protocolId: 'dailyred-conf-v2+status-v1', contentVersion: '0.0.1' };
  assert.equal(namesTableFor(ctxFor(nuevo)), GEN3_NAMES_ES);
});

// --- Contenido de las tablas

await test('todas las tablas: texto de juego en mayúsculas, sin huecos ni marcadores', () => {
  for (const table of [GEN3_NAMES_ES, ...EXPANSION_NAMES_ES]) {
    for (const kind of ['species', 'moves', 'items']) {
      for (const [id, name] of Object.entries(table[kind])) {
        assert.ok(Number(id) > 0, `${kind} ${id}`);
        assert.equal(typeof name, 'string');
        assert.ok(name.trim() === name && name, `${kind} ${id} «${name}»`);
        assert.ok(!/[a-z{}]/.test(name.replace(/é/g, '')), `${kind} ${id} «${name}» no es texto del juego en español`);
        assert.ok(!/^[?()\-$]+$/.test(name), `${kind} ${id} «${name}» es un marcador`);
      }
    }
  }
});

await test('Red y Gold: todas las especies jugables y todos los movimientos de Rojo Fuego tienen nombre', () => {
  for (let id = 1; id < SPECIES_NAMES.length; id++) {
    const hole = id >= 252 && id <= 276; // huecos de Rojo Fuego (OLD_UNOWN)
    assert.equal(Boolean(speciesNameEs(GEN3_NAMES_ES, id)), !hole, `especie ${id}`);
  }
  for (let id = 1; id < MOVE_NAMES.length; id++) assert.ok(moveNameEs(GEN3_NAMES_ES, id), `movimiento ${id}`);
});

await test('Red y Gold: lo que muestran las ROM en partidas reales (12/12/2026)', () => {
  // Fichas de Daily Red 0.2.2 y pantalla de combate de Daily Steven.
  assert.equal(itemNameEs(GEN3_NAMES_ES, 187), 'ROCA DEL REY');
  assert.equal(itemNameEs(GEN3_NAMES_ES, 179), 'POLVO BRILLO');
  assert.equal(itemNameEs(GEN3_NAMES_ES, 219), 'CAMP. CONCHA');
  assert.equal(itemNameEs(GEN3_NAMES_ES, 199), 'REV.METÁLICO');
  assert.equal(itemNameEs(GEN3_NAMES_ES, 200), 'RESTOS');
  assert.equal(speciesNameEs(GEN3_NAMES_ES, 376), 'ABSOL'); // id interno de Rojo Fuego
  assert.deepEqual([263, 16, 119, 18].map((id) => moveNameEs(GEN3_NAMES_ES, id)), ['IMAGEN', 'TORNADO', 'MOV. ESPEJO', 'REMOLINO']);
});

await test('Red y Gold: no queda ningún movimiento ni objeto con el nombre inglés salvo los oficiales iguales', () => {
  const english = (c) => c.replace(/_/g, ' ');
  const sameMoves = Object.entries(GEN3_NAMES_ES.moves).filter(([id, n]) => n === english(MOVE_NAMES[id])).map(([, n]) => n);
  // En España se llaman igual que en inglés.
  assert.deepEqual(sameMoves.sort(), ['AMNESIA', 'SURF', 'TRANSFORM']);
});

await test('Steven y Cintia: los nombres que da el bloque de archivo en partidas reales salen igual de la tabla', () => {
  const c = tableOf('dailycintia');
  assert.equal(speciesNameEs(c, 213), 'SHUCKLE');
  assert.equal(speciesNameEs(c, 471), 'GLACEON');
  assert.equal(itemNameEs(c, 472), 'RESTOS');
  assert.equal(itemNameEs(c, 425), 'PAÑUELO SEDA');
  assert.deepEqual([360, 445, 203, 263, 63, 39, 91, 33].map((id) => moveNameEs(c, id)),
    ['GIRO BOLA', 'SEDUCCIÓN', 'AGUANTE', 'IMAGEN', 'HIPERRAYO', 'LÁTIGO', 'EXCAVAR', 'PLACAJE']);
  const s = tableOf('dailysteven');
  assert.equal(speciesNameEs(s, 17), 'PIDGEOTTO');
  assert.equal(speciesNameEs(s, 386), 'DEOXYS');
  assert.equal(itemNameEs(s, 460), 'HIER. BLANCA');
  assert.deepEqual([263, 16, 119, 18].map((id) => moveNameEs(s, id)), ['IMAGEN', 'TORNADO', 'MOV. ESPEJO', 'REMOLINO']);
});

// Objetos que puede dar el generador de equipos de Cintia (team.c), con sus ids de la expansión 8fb02c6.
const CINTIA_ITEMS = [431, 440, 459, 426, 515, 442, 444, 443, 576, 439, 477, 469, 481, 437, 465, 472, 567, 479, 522,
  428, 464, 441, 429, 475, 427, 430, 570, 432, 462, 492, 569, 471, 434, 473, 425, 436, 523, 433, 438, 435, 460, 474, 476];
// De ellos, los de cuarta generación: Steven (equipos de 3.ª gen) no los tiene traducidos ni los da.
const GEN4_ITEMS = [444, 443, 576, 477, 481, 479, 475, 492, 474, 476];

await test('Cintia: todos los objetos que puede dar su generador tienen nombre en español', () => {
  const c = tableOf('dailycintia');
  assert.deepEqual(CINTIA_ITEMS.filter((id) => !itemNameEs(c, id)), []);
});

await test('Steven: los mismos objetos de 3.ª generación también tienen nombre', () => {
  const s = tableOf('dailysteven');
  assert.deepEqual(CINTIA_ITEMS.filter((id) => !GEN4_ITEMS.includes(id) && !itemNameEs(s, id)), []);
});

await test('cruce entre familias: movimientos 1–354 iguales por id en Rojo Fuego, Steven y Cintia', () => {
  for (const b of EXPANSION_NAMES_ES) {
    for (let id = 1; id <= 354; id++) assert.equal(b.moves[id], GEN3_NAMES_ES.moves[id], `${b.game} movimiento ${id}`);
  }
});

await test('cruce entre familias: especies 1–251 iguales salvo el apóstrofo de FARFETCH\'D', () => {
  for (const b of EXPANSION_NAMES_ES) {
    for (let id = 1; id <= 251; id++) {
      if (id === 83) continue;
      assert.equal(b.species[id], GEN3_NAMES_ES.species[id], `${b.game} especie ${id}`);
    }
    assert.equal(b.species[83], 'FARFETCH’D');
    assert.equal(GEN3_NAMES_ES.species[83], "FARFETCH'D");
  }
});

// --- monNamesEs

await test('monNamesEs traduce por id un día de Red guardado con nombres en inglés', () => {
  const mon = { id: 376, name: 'Absol', item: { id: 187, name: 'Kings Rock' }, moves: [{ id: 263, name: 'Facade' }, { id: 16, name: 'Gust' }] };
  assert.deepEqual(monNamesEs(mon, tableOf('dailyred')), { species: 'ABSOL', item: 'ROCA DEL REY', moves: ['IMAGEN', 'TORNADO'] });
});

await test('monNamesEs: sin objeto, objeto desconocido, movimientos sin leer', () => {
  const t = tableOf('dailygold');
  assert.equal(monNamesEs({ id: 6, item: false, moves: null }, t).item, false);
  assert.equal(monNamesEs({ id: 6, item: null, moves: null }, t).item, null);
  assert.equal(monNamesEs({ id: 6, item: false, moves: null }, t).moves, null);
});

await test('monNamesEs: si la tabla no tiene el id, el nombre guardado; si tampoco hay, null (no se inventa)', () => {
  const t = tableOf('dailycintia');
  // 234 (Prism Scale) no está traducido en la ROM: queda fuera de la tabla.
  assert.equal(itemNameEs(t, 234), null);
  assert.equal(monNamesEs({ id: 1, item: { id: 234, name: 'Prism Scale' }, moves: null }, t).item, 'Prism Scale');
  assert.equal(monNamesEs({ id: 1, item: { id: 234, name: '#234' }, moves: null }, t).item, null);
  assert.deepEqual(monNamesEs({ id: 9999, name: 'NUEVO', item: false, moves: [{ id: 9999, name: '#9999' }] }, t), { species: 'NUEVO', item: false, moves: [null] });
  // Sin tabla (pack desconocido): todo sale de lo guardado.
  assert.deepEqual(monNamesEs({ id: 213, name: 'SHUCKLE', item: { id: 472, name: 'RESTOS' }, moves: [{ id: 360, name: 'GIRO BOLA' }] }, null),
    { species: 'SHUCKLE', item: 'RESTOS', moves: ['GIRO BOLA'] });
  assert.equal(monNamesEs(null, t), null);
});

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
