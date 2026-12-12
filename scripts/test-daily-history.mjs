#!/usr/bin/env node
/**
 * Unit tests for runner/history.js (historial por día), sobre los cuatro dailies.
 * Run: node scripts/test-daily-history.mjs
 */

import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

const {
  HISTORY_VERSION,
  HistoryError,
  historyKeyFor,
  emptyHistory,
  normalizeHistory,
  normalizeTeam,
  addDay,
  completeTeam,
  mergeHistory,
  migrateFromStats,
  historySince,
  isValidDate,
} = await import('../runner/history.js');
const { previewTeamForSeed } = await import('../runner/team-preview.js');
const { configureDaily, dailySeed } = await import('../runner/daily.js');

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

// Los cuatro dailies salen de games/*, así un juego nuevo entra en los tests solo.
const gamesDir = new URL('../games/', import.meta.url);
const manifests = readdirSync(gamesDir, { withFileTypes: true })
  .filter((d) => d.isDirectory())
  .map((d) => JSON.parse(readFileSync(new URL(`${d.name}/game.manifest.json`, gamesDir), 'utf8')));
const EXPECTED_GAMES = ['dailycintia', 'dailygold', 'dailyred', 'dailysteven'];

// Equipo de ejemplo con la forma que guardará cada vía.
function sampleTeam(manifest, date) {
  if (manifest.protocolId === 'dailyred-conf-v2+status-v1') {
    configureDaily({ statsKey: manifest.client.statsKey, seedPrefix: manifest.client.seedPrefix });
    const team = previewTeamForSeed(dailySeed(date)).map((m) => ({ id: m.id, name: m.name, icon: m.id }));
    return { team, teamSource: 'preview' };
  }
  // Steven / Cintia: especies de pokeemerald-expansion (otra numeración) e icono propio.
  const team = [
    { id: 1003, name: 'Metagross', icon: 'a91' },
    { id: 1004, name: 'Skarmory', icon: 'a12' },
    { id: 1005, name: 'Aggron', icon: 'a40' },
    { id: 1006, name: 'Cradily', icon: 'a33' },
    { id: 1007, name: 'Armaldo', icon: 'a34' },
    { id: 1008, name: 'Claydol', icon: 'a29' },
  ];
  return { team, teamSource: 'rom' };
}

const day = (overrides = {}) => ({
  result: 'won', end: 'battle', at: 1_000, content: '0.1.0', team: null, teamSource: null, ...overrides,
});

await test('games/* contiene los cuatro dailies', () => {
  assert.deepEqual(manifests.map((m) => m.id).sort(), EXPECTED_GAMES);
});

await test('isValidDate rechaza fechas imposibles', () => {
  assert.equal(isValidDate('2026-12-12'), true);
  assert.equal(isValidDate('2026-02-30'), false);
  assert.equal(isValidDate('2026-1-01'), false);
  assert.equal(isValidDate(20261212), false);
});

await test('historyKeyFor: client.historyKey tiene prioridad', () => {
  assert.equal(
    historyKeyFor({ id: 'dailyx', client: { statsKey: 'hortelano:dailyx:stats', historyKey: 'h:x:hist' } }),
    'h:x:hist',
  );
});

await test('historyKeyFor: sin statsKey usa el id; clave inválida lanza', () => {
  assert.equal(historyKeyFor({ id: 'dailynuevo', client: {} }), 'hortelano:dailynuevo:history');
  assert.throws(() => historyKeyFor({ id: 'x', client: { historyKey: 'mal/clave' } }), HistoryError);
});

await test('normalizeTeam: rechaza equipos mal formados en vez de recortarlos', () => {
  assert.equal(normalizeTeam([]), null);
  assert.equal(normalizeTeam(new Array(7).fill({ id: 1, name: 'A' })), null);
  assert.equal(normalizeTeam([{ id: 1, name: 'A' }, { id: 0, name: 'B' }]), null);
  assert.deepEqual(normalizeTeam([{ id: 25 }]), [{ id: 25, name: '#25', icon: null }]);
});

await test('normalizeHistory: versión más nueva lanza (no se sobrescribe)', () => {
  assert.throws(
    () => normalizeHistory({ v: HISTORY_VERSION + 1, game: 'dailyred', days: {} }, 'dailyred'),
    (err) => err.code === 'newer-version',
  );
});

await test('normalizeHistory: basura o sin v = historial vacío', () => {
  for (const raw of [null, 'x', [], { days: { '2026-12-01': day() } }]) {
    assert.deepEqual(normalizeHistory(raw, 'dailyred'), emptyHistory('dailyred'));
  }
});

await test('mergeHistory: «at» desconocido pierde frente a uno conocido', () => {
  const a = { v: 1, game: 'dailyred', days: { '2026-12-01': day({ end: 'migrated', at: null, result: 'won' }) } };
  const b = { v: 1, game: 'dailyred', days: { '2026-12-01': day({ at: 9_999, result: 'lost' }) } };
  assert.equal(mergeHistory(a, b).days['2026-12-01'].result, 'lost');
  assert.equal(mergeHistory(b, a).days['2026-12-01'].result, 'lost');
});

await test('mergeHistory: no completa con un equipo de otra versión de contenido', () => {
  const team = [{ id: 1, name: 'Bulbasaur', icon: 1 }];
  const a = { v: 1, game: 'dailyred', days: { '2026-12-01': day({ at: 1, content: '0.2.0' }) } };
  const b = { v: 1, game: 'dailyred', days: { '2026-12-01': day({ at: 2, content: '0.2.1', team, teamSource: 'preview' }) } };
  assert.equal(mergeHistory(a, b).days['2026-12-01'].team, null);
});

for (const manifest of manifests) {
  const game = manifest.id;
  const date = '2026-12-12';
  const { team, teamSource } = sampleTeam(manifest, date);

  await test(`[${game}] clave del historial derivada del manifest y válida para stats.rs`, () => {
    const key = historyKeyFor(manifest);
    assert.equal(key, `hortelano:${game}:history`);
    assert.match(key, /^[A-Za-z0-9:\-_.]{1,128}$/);
    assert.notEqual(key, manifest.client.statsKey);
  });

  await test(`[${game}] addDay guarda el día con equipo y vía`, () => {
    const { history, added } = addDay(emptyHistory(game), date, day({ content: manifest.contentVersion, team, teamSource }));
    assert.equal(added, true);
    assert.equal(history.days[date].team.length, 6);
    assert.equal(history.days[date].teamSource, teamSource);
    assert.equal(history.days[date].content, manifest.contentVersion);
  });

  await test(`[${game}] addDay es idempotente: un solo intento por día`, () => {
    let h = emptyHistory(game);
    h = addDay(h, date, day({ result: 'lost', end: 'left', at: 5 })).history;
    // watchGame vuelve a llamar cada 500 ms; un segundo resultado no cambia nada.
    for (let i = 0; i < 3; i++) {
      const again = addDay(h, date, day({ result: 'won', at: 6 + i }));
      assert.equal(again.added, false);
      assert.equal(again.history, h);
    }
    assert.equal(h.days[date].result, 'lost');
    assert.equal(h.days[date].end, 'left');
  });

  await test(`[${game}] addDay no modifica el historial de entrada`, () => {
    const h = emptyHistory(game);
    addDay(h, date, day());
    assert.deepEqual(h.days, {});
  });

  await test(`[${game}] completeTeam rellena un equipo que faltaba y no sustituye uno guardado`, () => {
    let h = addDay(emptyHistory(game), date, day({ end: 'abandoned' })).history;
    const filled = completeTeam(h, date, team, teamSource);
    assert.equal(filled.changed, true);
    assert.equal(filled.history.days[date].teamSource, teamSource);
    h = filled.history;
    const other = [{ id: 7, name: 'Squirtle', icon: 7 }];
    assert.equal(completeTeam(h, date, other, teamSource).changed, false);
    assert.equal(completeTeam(h, '2026-12-13', team, teamSource).changed, false);
    assert.equal(completeTeam(emptyHistory(game), date, team, 'inventado').changed, false);
  });

  await test(`[${game}] normalizeHistory: ida y vuelta por JSON`, () => {
    const h = addDay(emptyHistory(game), date, day({ team, teamSource })).history;
    assert.deepEqual(normalizeHistory(JSON.parse(JSON.stringify(h)), game), h);
  });

  await test(`[${game}] normalizeHistory descarta días inválidos y conserva los buenos`, () => {
    const raw = {
      v: 1,
      game,
      days: {
        [date]: day({ team, teamSource }),
        '2026-02-30': day(),
        'ayer': day(),
        '2026-12-10': { result: 'empate', at: 1 },
        '2026-12-09': day({ at: -1 }),
        '2026-12-08': day({ end: 'raro', team: [{ id: 'x' }], teamSource: 'rom' }),
      },
    };
    const h = normalizeHistory(raw, game);
    assert.deepEqual(Object.keys(h.days), ['2026-12-08', date]);
    assert.equal(h.days['2026-12-08'].end, null);
    assert.equal(h.days['2026-12-08'].team, null);
    assert.equal(h.days['2026-12-08'].teamSource, null);
  });

  await test(`[${game}] normalizeHistory rechaza el historial de otro juego`, () => {
    const otherGame = EXPECTED_GAMES.find((g) => g !== game);
    assert.throws(
      () => normalizeHistory({ v: 1, game: otherGame, days: {} }, game),
      (err) => err instanceof HistoryError && err.code === 'wrong-game',
    );
  });

  await test(`[${game}] mergeHistory: unión por fecha, ordenada`, () => {
    const a = addDay(emptyHistory(game), '2026-12-10', day({ at: 1 })).history;
    const b = addDay(emptyHistory(game), '2026-12-09', day({ at: 2, result: 'lost' })).history;
    const merged = mergeHistory(a, b);
    assert.deepEqual(Object.keys(merged.days), ['2026-12-09', '2026-12-10']);
    assert.equal(merged.game, game);
    assert.equal(merged.v, HISTORY_VERSION);
  });

  await test(`[${game}] mergeHistory: mismo día en dos PCs cuenta el primer intento`, () => {
    const first = addDay(emptyHistory(game), date, day({ result: 'lost', at: 100 })).history;
    const second = addDay(emptyHistory(game), date, day({ result: 'won', at: 200, team, teamSource })).history;
    for (const merged of [mergeHistory(first, second), mergeHistory(second, first)]) {
      assert.equal(merged.days[date].result, 'lost');
      assert.equal(merged.days[date].at, 100);
      // Resultado distinto: no se toma prestado el equipo del segundo intento.
      assert.equal(merged.days[date].team, null);
    }
  });

  await test(`[${game}] mergeHistory: mismo resultado completa el equipo que faltaba`, () => {
    const a = addDay(emptyHistory(game), date, day({ at: 100 })).history;
    const b = addDay(emptyHistory(game), date, day({ at: 200, team, teamSource })).history;
    const merged = mergeHistory(a, b);
    assert.equal(merged.days[date].at, 100);
    assert.deepEqual(merged.days[date].team, team);
    assert.equal(merged.days[date].teamSource, teamSource);
  });

  await test(`[${game}] mergeHistory es idempotente`, () => {
    const a = addDay(emptyHistory(game), date, day({ team, teamSource })).history;
    assert.deepEqual(mergeHistory(a, a), a);
    assert.deepEqual(mergeHistory(mergeHistory(a, emptyHistory(game)), a), a);
  });

  await test(`[${game}] mergeHistory rechaza juegos distintos`, () => {
    const otherGame = EXPECTED_GAMES.find((g) => g !== game);
    assert.throws(() => mergeHistory(emptyHistory(game), emptyHistory(otherGame)), HistoryError);
  });

  await test(`[${game}] migrateFromStats crea solo el último día, sin hora`, () => {
    const stats = { wins: 40, losses: 12, lastPlayed: '2026-12-11', lastResult: 'won', pending: null };
    const { history, added } = migrateFromStats(emptyHistory(game), stats, { content: manifest.contentVersion });
    assert.equal(added, true);
    assert.deepEqual(Object.keys(history.days), ['2026-12-11']);
    assert.equal(history.days['2026-12-11'].end, 'migrated');
    assert.equal(history.days['2026-12-11'].at, null);
    // Los contadores no se convierten en días inventados.
    assert.equal(Object.keys(history.days).length, 1);
  });

  await test(`[${game}] migrateFromStats no hace nada si ya hay historial o no se ha jugado`, () => {
    const h = addDay(emptyHistory(game), date, day()).history;
    assert.equal(migrateFromStats(h, { lastPlayed: '2026-12-11', lastResult: 'won' }).added, false);
    assert.equal(migrateFromStats(emptyHistory(game), { lastPlayed: null, lastResult: null }).added, false);
    assert.equal(migrateFromStats(emptyHistory(game), null).added, false);
  });

  await test(`[${game}] historySince da el primer día`, () => {
    let h = emptyHistory(game);
    assert.equal(historySince(h), null);
    h = addDay(h, '2026-12-12', day()).history;
    h = addDay(h, '2026-12-03', day()).history;
    assert.equal(historySince(h), '2026-12-03');
  });
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
