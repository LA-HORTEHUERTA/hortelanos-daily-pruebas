// Nombres en inglés: cada id de los names-es.json tiene el suyo, cuadra con los equipos del rival y
// en español no cambia nada.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { NAMES_EN } from '../runner/names-en-data.js';
import { EXPANSION_NAMES_ES, GEN3_NAMES_ES } from '../runner/legacy/names-es-data.js';
import { RIVAL_TEAMS } from '../runner/rival-teams-data.js';
import { itemKey } from '../runner/item-id.js';
import { speciesKey } from '../runner/species-id.js';
import { NATURES as NATURES_ES } from '../runner/steven-archive.js';
import { NATURES as NATURES_EN } from '../runner/party-decode.js';

const json = (path) => JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url), 'utf8'));
const games = json('catalog/catalog.json').games;
const tableOf = (g) => json(`${g.packPath}/archive/names-es.json`);
const KINDS = ['species', 'moves', 'items'];

// Todos los ids de las tablas españolas (las de los packs y las legadas de la expansión).
for (const table of [...games.map(tableOf), ...EXPANSION_NAMES_ES]) {
  for (const kind of KINDS) {
    const missing = Object.keys(table[kind]).filter((id) => !NAMES_EN[kind][id]);
    assert.deepEqual(missing, [], `${kind} sin nombre inglés`);
  }
}

// Rojo Fuego: todo tiene pareja salvo las llaves del barco, que la expansión no tiene.
const NO_PAIR = ['281', '282', '283', '284'];
assert.deepEqual(Object.keys(GEN3_NAMES_ES.items).filter((id) => !NAMES_EN.items[itemKey('gen3-party', Number(id))]), NO_PAIR);
for (const id of Object.keys(GEN3_NAMES_ES.species)) assert.ok(NAMES_EN.species[speciesKey('gen3-party', Number(id))], `especie ${id}`);
for (const id of Object.keys(GEN3_NAMES_ES.moves)) assert.ok(NAMES_EN.moves[id], `movimiento ${id}`);

// Los equipos del rival ya traen su inglés (el del paste): tiene que ser el mismo.
for (const game of Object.values(RIVAL_TEAMS)) {
  for (const mon of game.teams.flatMap((t) => t.groups.flatMap((g) => g.pokemon))) {
    assert.equal(NAMES_EN.species[mon.species.id], mon.species.en);
    if (mon.item) assert.equal(NAMES_EN.items[mon.item.id], mon.item.en);
    for (const m of mon.moves) assert.equal(NAMES_EN.moves[m.id], m.en);
    assert.equal(NAMES_EN.abilities[mon.ability.es] ?? mon.ability.es, mon.ability.en);
  }
}
assert.equal(NATURES_ES.length, NATURES_EN.length);

// --- Las tablas que se usan para pintar, en cada idioma --------------------------------------
// El idioma se lee al cargar: un proceso por idioma.
function namesIn(language) {
  const script = `
    globalThis.localStorage = { getItem: () => ${JSON.stringify(language)}, setItem() {} };
    const n = await import('./runner/names-es.js');
    const red = n.namesTableFor({ reader: 'gen3-party' });
    const mon = { id: 277, item: 68, moves: [85] };
    const summary = { species: 25, name: 'PIKACHU', nature: 'Huraña', ability: 'ELEC. ESTÁT.', heldItem: 'X', heldItemId: 0, statLabels: ['PS'], moves: [{ id: 85, name: 'RAYO', pp: 1 }] };
    console.log(JSON.stringify({ mon: n.monNamesEs(mon, red), summary: n.summaryInLang(summary) }));`;
  return JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', script], { cwd: new URL('..', import.meta.url), encoding: 'utf8' }));
}
const es = namesIn('es');
const en = namesIn('en');
assert.deepEqual(es.mon, {
  species: GEN3_NAMES_ES.species[277], item: GEN3_NAMES_ES.items[68], moves: [GEN3_NAMES_ES.moves[85]],
});
assert.deepEqual(en.mon, { species: 'Treecko', item: 'Rare Candy', moves: ['Thunderbolt'] });
assert.equal(es.summary.name, 'PIKACHU');
assert.deepEqual(
  [en.summary.name, en.summary.nature, en.summary.ability, en.summary.heldItem, en.summary.statLabels[0], en.summary.moves[0].name],
  ['Pikachu', 'Lonely', 'Static', 'X', 'HP', 'Thunderbolt'],
);

console.log(`names-en: ${KINDS.map((k) => `${Object.keys(NAMES_EN[k]).length} ${k}`).join(', ')}; en español, lo de siempre.`);
