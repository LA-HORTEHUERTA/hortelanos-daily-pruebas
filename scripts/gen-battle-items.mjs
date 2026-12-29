#!/usr/bin/env node
/**
 * Genera tests/fixtures/battle-items.json: los objetos que puede llevar un Pokémon del equipo en cada
 * daily, según las reglas de su room (rooms/<id>/room.json), leídas con `git show` (solo lectura).
 * Los usa scripts/test-achievements-33.mjs para que ningún nivel de `itemsWon` sea imposible.
 *
 *   node scripts/gen-battle-items.mjs <ruta hortelanos-rooms> [--ref origin/main]
 *
 * Repítelo cuando entre un daily nuevo o cambien los objetos de una room.
 */
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';

const ROOT = new URL('../', import.meta.url);
const OUT = new URL('tests/fixtures/battle-items.json', ROOT);
const args = process.argv.slice(2);
const refFlag = args.indexOf('--ref');
const ref = refFlag >= 0 ? args.splice(refFlag, 2)[1] : 'origin/main';
const rooms = args[0];
if (!rooms) {
  console.error('Uso: node scripts/gen-battle-items.mjs <ruta hortelanos-rooms> [--ref origin/main]');
  process.exit(2);
}
const git = (...a) => execFileSync('git', ['-C', rooms, ...a], { encoding: 'utf8', maxBuffer: 32 << 20 });
const commit = git('rev-parse', `${ref}^{commit}`).trim();
const show = (path) => JSON.parse(git('show', `${commit}:${path}`));

// ITEM_* → id, por su nombre en español en la ROM (games/<id>/archive/names-es.json). Todas las ROM de la
// expansión numeran igual, pero alguna cambia la traducción (CIN. ELEGIDA / CINTA ELECCIÓN): se mira en todas.
const ids = readdirSync(new URL('games/', ROOT), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);
const names = ids.flatMap((id) => Object.entries(JSON.parse(readFileSync(new URL(`games/${id}/archive/names-es.json`, ROOT), 'utf8')).items));
const plain = (s) => s.normalize('NFD').replace(/[^A-Za-z0-9]/g, '').toUpperCase();
const spanish = Object.fromEntries(show('engine/locale/es/src/data/items.json').items.map((i) => [i.itemId, i.english]));
const gen4 = Object.values(show('engine/locale/es/gen4/textos.json').items);
const itemId = (constant) => {
  const english = gen4.find((i) => i.en && plain(i.en) === plain(constant.replace(/^ITEM_/, '')));
  for (const name of [spanish[constant], english?.name].filter(Boolean)) {
    const hit = names.find(([, es]) => plain(es) === plain(name));
    if (hit) return Number(hit[0]);
  }
  throw new Error(`${constant}: sin id en names-es.json`);
};

const games = {};
for (const id of ids) {
  const { team } = show(`rooms/${id.replace(/^daily/, '')}/room.json`);
  const constants = new Set([
    ...team.battleItems,
    ...Object.values(team.typeBoostItems),
    // AssignRandomItem (engine/overlay/src/daily_team.c) añade estos dos si la room lo pide.
    ...(team.bandAndGlassesItems ? ['ITEM_MUSCLE_BAND', 'ITEM_WISE_GLASSES'] : []),
  ]);
  constants.delete('ITEM_NONE');
  games[id] = [...new Set([...constants].map((c) => itemId(c)))].sort((a, b) => a - b);
  if (games[id].length !== constants.size) throw new Error(`${id}: dos objetos con el mismo id`);
}
writeFileSync(OUT, `${JSON.stringify({ source: commit, games }, null, 1).replace(/\[[^\]]*\]/g, (l) => l.replace(/\s+/g, ' '))}\n`);
console.log(Object.entries(games).map(([id, l]) => `${id} ${l.length}`).join(', '), '· distintos:', new Set(Object.values(games).flat()).size);
