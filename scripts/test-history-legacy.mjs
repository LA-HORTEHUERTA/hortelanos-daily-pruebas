#!/usr/bin/env node
// El historial antiguo se ve exactamente igual con el lector v2.
//
// `tests/fixtures/history-real/<juego>.json` son los historiales reales de los cuatro dailies
// (versión 3.1.x, packs v1), anonimizados: el id de entrenador del jugador y la hora exacta de cada
// combate están cambiados; todo lo demás (fechas, equipos, personalidades, rival, ROM) es el real.
//
// `expected-view.json` es lo que el launcher mostraba con ellos ANTES del lector v2 (se generó con
// el código de la 3.1.3 sin tocar): equipos con nombres y sprites, sellos del rival, Hall of Fame,
// Pokédex, logros y avisos. Este test calcula lo mismo con el código actual y exige igualdad.
//
// Si cambia a propósito algo de lo que se ve de un historial antiguo, se regenera con
//   node scripts/test-history-legacy.mjs --write
// y el cambio del archivo esperado se revisa en la PR. Un lector v2 nunca debería tocarlo.
// (3.2.1: en la Pokédex de Red y Gold, el Nº de los Pokémon de Hoenn pasa a ser el nacional, el
// mismo en las dos ROM; antes era el interno de Rojo Fuego: Blaziken, Nº 282 → Nº 257.)
//
// Se comprueba tres veces, porque lo que se ve de un día no depende del pack instalado: con los packs
// v1 de entonces, con los de games/ y con Red y Gold ya en su motor nuevo.

import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { expansionNames, MIXED_GAMES, NAMES_HASH, newPack } from './lib-mixed-roms.mjs';

const { normalizeHistory, dailyOnly } = await import('../runner/history.js');
const { teamView } = await import('../runner/history-view.js');
const { rivalStampView } = await import('../runner/rival-stamp.js');
const { variantInfo, visibleVariantIds } = await import('../runner/rival-variant.js');
const { hallOfFame, readWarnings } = await import('../runner/hall-of-fame.js');
const { dexFor } = await import('../runner/daily-dex.js');
const { stampsView, } = await import('../runner/achievement-view.js');
const { achievementsFor, ACHIEVEMENTS } = await import('../runner/achievements.js');
// El banco guarda los logros de la 3.1: se compara con esa parte de la tabla. Las familias de la
// 3.3.0 tienen sus pruebas en test-achievements-33.mjs (que comprueba que las claves viejas no cambian).
const ADDED_33 = new Set(['fullHouseStreak', 'untouched', 'dateNye', 'dateNewYear', 'shinyWin', 'noLossStreak', 'noLossAll', 'itemsWon', 'movesWon', 'monthWins', 'variantLoyal', 'everyWeekday', 'anniversary']);
ACHIEVEMENTS.splice(0, ACHIEVEMENTS.length, ...ACHIEVEMENTS.filter((d) => !ADDED_33.has(d.family)));
const { cardModel } = await import('../runner/share-card.js');
const { teamReaderFor } = await import('../runner/history-team.js');
const { trainerPicFor } = await import('../runner/trainer-pics.js');
const { hofRoomFor } = await import('../runner/hof-backgrounds.js');
const { registerPack } = await import('../runner/pack-v2.js');

const GAMES = ['dailyred', 'dailygold', 'dailysteven', 'dailycintia'];
const TODAY = '2026-12-21';
const root = new URL('../', import.meta.url);
const read = (path) => JSON.parse(readFileSync(new URL(path, root), 'utf8'));
const expectedUrl = new URL('tests/fixtures/history-real/expected-view.json', root);

const oldManifests = Object.fromEntries(GAMES.map((id) => [id, read(`tests/fixtures/pack-v1/${id}/game.manifest.json`)]));
const repoManifests = Object.fromEntries(GAMES.map((id) => [id, read(`games/${id}/game.manifest.json`)]));
const rawHistories = Object.fromEntries(GAMES.map((id) => [id, read(`tests/fixtures/history-real/${id}.json`)]));
const histories = Object.fromEntries(GAMES.map((id) => [id, normalizeHistory(rawHistories[id], id)]));

// Los historiales reales solo tienen derrotas. Para ejercitar también el Hall of Fame, las tarjetas
// y los logros se usa una versión DERIVADA de los mismos días: cada día con equipo pasa a victoria
// con unos turnos y PS inventados. No es un historial real; solo sirve para comparar antes y después.
function withWins(history) {
  const days = {};
  for (const [key, day] of Object.entries(history.days)) {
    if (!day.team) { days[key] = day; continue; }
    days[key] = {
      ...day,
      result: 'won',
      end: 'battle',
      final: { turns: 12 + day.team.length, hp: day.team.map((_, i) => ({ hp: 40 + i * 20, max: 300 })) },
    };
  }
  return normalizeHistory({ ...history, days }, history.game);
}
const winHistories = Object.fromEntries(GAMES.map((id) => [id, withWins(histories[id])]));

// Lo que se ve de un historial, en una forma que se pueda comparar y guardar.
function viewOf(histories, manifests) {
  const out = {};
  for (const id of GAMES) {
    const manifest = manifests[id];
    const history = histories[id];
    const days = {};
    for (const [key, day] of Object.entries(history.days)) {
      days[key] = {
        team: teamView(day, manifest),
        stamp: rivalStampView(day, manifest),
        variant: day.rival?.v ? variantInfo(day.rom ?? null, day.rival.v) : null,
        visibleVariants: visibleVariantIds(day.rom),
      };
    }
    const stats = null;
    out[id] = {
      reader: teamReaderFor(manifest),
      trainerPic: trainerPicFor(id),
      hofRoom: hofRoomFor(id),
      history,
      days,
      hallOfFame: hallOfFame(history, manifest, stats),
      dex: dexFor(history, manifest),
      warnings: readWarnings([{ name: manifest.name, history: dailyOnly(history) }]),
      cards: hallOfFame(history, manifest, stats).entries.map((entry) => cardModel(entry, {
        game: { id, name: manifest.name, boss: manifest.client.bossLabel },
        instagram: null,
      })),
    };
  }
  const games = GAMES.map((id) => ({ id, name: manifests[id].name, boss: manifests[id].client.bossLabel, manifest: manifests[id] }));
  out.achievements = {
    stamps: stampsView(games, histories, { today: TODAY }),
    summary: achievementsFor(games, histories),
  };
  return out;
}

// JSON estable: sin undefined, con el mismo orden de claves siempre.
const plain = (value) => JSON.parse(JSON.stringify(value));

const allViews = (manifests) => plain({ real: viewOf(histories, manifests), wins: viewOf(winHistories, manifests) });
const actual = allViews(oldManifests);

if (process.argv.includes('--write')) {
  writeFileSync(expectedUrl, `${JSON.stringify(actual, null, 1)}\n`);
  console.log(`escrito ${expectedUrl.pathname}`);
  process.exit(0);
}

let passed = 0;
let failed = 0;
function test(name, fn) {
  try { fn(); passed += 1; console.log(`ok - ${name}`); } catch (err) {
    failed += 1;
    console.error(`FAIL - ${name}`);
    console.error(err);
  }
}

const expected = JSON.parse(readFileSync(expectedUrl, 'utf8'));

test('el historial antiguo no trae el campo pack (es de packs v1) y el lector no se lo añade', () => {
  for (const id of GAMES) {
    for (const day of Object.values(histories[id].days)) assert.equal('pack' in day, false, id);
    for (const day of Object.values(winHistories[id].days)) assert.equal('pack' in day, false, id);
  }
});

for (const scenario of ['real', 'wins']) {
  for (const id of GAMES) {
    test(`[${scenario}/${id}] los días se ven igual que antes del lector v2`, () => {
      assert.deepEqual(actual[scenario][id].days, expected[scenario][id].days);
    });
    test(`[${scenario}/${id}] historial, Hall of Fame, Pokédex, tarjetas y avisos igual que antes`, () => {
      for (const key of ['reader', 'trainerPic', 'hofRoom', 'history', 'hallOfFame', 'dex', 'warnings', 'cards']) {
        assert.deepEqual(actual[scenario][id][key], expected[scenario][id][key], `${id}.${key}`);
      }
    });
  }
  test(`[${scenario}] logros e iconos igual que antes`, () => {
    assert.deepEqual(actual[scenario].achievements, expected[scenario].achievements);
  });
}

// Lo mismo con otros packs instalados. `reader` es el del pack instalado, no el de los días.
function sameWith(label, manifests) {
  test(`${label}: lo que se ve del historial antiguo no cambia`, () => {
    const views = allViews(manifests);
    for (const scenario of ['real', 'wins']) {
      for (const id of GAMES) views[scenario][id].reader = expected[scenario][id].reader;
      assert.deepEqual(views[scenario], expected[scenario], scenario);
    }
  });
}
sameWith('packs de games/', repoManifests);
for (const id of MIXED_GAMES) registerPack({ ...newPack(id), names: expansionNames(), namesHash: NAMES_HASH });
sameWith('Red y Gold en el motor nuevo', { ...oldManifests, ...Object.fromEntries(MIXED_GAMES.map((id) => [id, newPack(id).manifest])) });

test('los casos de prueba no son triviales: hay equipos con nombre y sprite, sellos y victorias', () => {
  const days = GAMES.flatMap((id) => Object.values(actual.real[id].days));
  const teams = days.map((d) => d.team).filter(Boolean);
  assert.ok(teams.length >= 8, 'equipos con datos');
  assert.ok(teams.every((t) => t.every((m) => m.species && !/^#\d+$/.test(m.species) && m.sprite)), 'sin #id ni huecos');
  assert.ok(days.some((d) => d.stamp), 'algún sello del rival');
  assert.ok(days.some((d) => d.variant), 'alguna variante conocida');
  const wins = GAMES.reduce((n, id) => n + actual.wins[id].hallOfFame.entries.length, 0);
  assert.ok(wins >= 8, 'victorias del escenario derivado');
  assert.ok(actual.wins.achievements.stamps.doneKeys.length > 0, 'algún logro conseguido');
});

console.log(`\n${passed} pruebas bien${failed ? `, ${failed} fallan` : ''}.`);
process.exit(failed ? 1 : 0);
