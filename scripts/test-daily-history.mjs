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
  setPending,
  completePendingTeam,
  recordDay,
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
    // Datos parciales a propósito: nivel y "sin objeto" conocidos, movimientos no leídos.
    const team = previewTeamForSeed(dailySeed(date)).map((m) => ({
      id: m.id, name: m.name, icon: m.id, level: 100, item: false, moves: null,
      personality: null, otId: null,
    }));
    return { team, teamSource: 'preview' };
  }
  // Steven / Cintia: especies de pokeemerald-expansion (otra numeración) e icono propio.
  const mon = (id, name, icon, item) => ({
    id, name, icon, level: 100,
    item: item ? { id: 200 + id, name: item } : false,
    moves: [{ id: 89, name: 'Terremoto' }, { id: 94, name: 'Psíquico' }],
    personality: 0xDEADBEEF - id, otId: 0x0000D41D,
  });
  const team = [
    mon(1003, 'Metagross', 'a91', 'Restos'),
    mon(1004, 'Skarmory', 'a12', null),
    mon(1005, 'Aggron', 'a40', 'Cinta Elegida'),
    mon(1006, 'Cradily', 'a33', null),
    mon(1007, 'Armaldo', 'a34', 'Baya Zidra'),
    mon(1008, 'Claydol', 'a29', null),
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
  assert.deepEqual(normalizeTeam([{ id: 25 }]), [{
    id: 25, name: '#25', icon: null, level: null, item: null, moves: null, personality: null, otId: null,
  }]);
});

await test('normalizeTeam: personalidad e id de entrenador solo si son u32 válidos (0 vale; no se inventan)', () => {
  const [ok] = normalizeTeam([{ id: 1, personality: 0, otId: 0xFFFFFFFF }]);
  assert.equal(ok.personality, 0);
  assert.equal(ok.otId, 0xFFFFFFFF);
  for (const bad of [-1, 0x100000000, 1.5, '123', NaN, null, undefined, {}]) {
    const [mon] = normalizeTeam([{ id: 1, personality: bad, otId: bad }]);
    assert.equal(mon.personality, null, `personality ${String(bad)}`);
    assert.equal(mon.otId, null, `otId ${String(bad)}`);
  }
});

await test('normalizeHistory: los días guardados antes de 6b (sin personalidad) se leen con null', () => {
  const old = { v: 1, game: 'x', days: { '2026-12-01': { result: 'won', end: 'battle', at: 1, content: null,
    team: [{ id: 6, name: 'Charizard', icon: 6, level: 100, item: false, moves: null }], teamSource: 'rom' } } };
  const [mon] = normalizeHistory(old, 'x').days['2026-12-01'].team;
  assert.equal(mon.personality, null);
  assert.equal(mon.otId, null);
  assert.equal(mon.name, 'Charizard');
});

await test('normalizeTeam: guarda lo que se pudo leer y deja en null lo demás, sin rellenar', () => {
  const [mon] = normalizeTeam([{
    id: 6, name: 'Charizard', icon: 6, level: 100,
    item: { id: 0, name: 'Nada' },               // id 0 no es un objeto: no se sabe
    moves: [{ id: 53, name: 'Lanzallamas' }, { id: 0 }], // un movimiento roto: no se guardan a medias
  }]);
  assert.equal(mon.level, 100);
  assert.equal(mon.item, null);
  assert.equal(mon.moves, null);
  const [other] = normalizeTeam([{ id: 6, level: 0, item: false, moves: new Array(5).fill({ id: 1, name: 'x' }) }]);
  assert.equal(other.level, null);
  assert.equal(other.item, false);
  assert.equal(other.moves, null);
  const [full] = normalizeTeam([{ id: 6, item: { id: 168, name: 'Restos' }, moves: [{ id: 53 }] }]);
  assert.deepEqual(full.item, { id: 168, name: 'Restos' });
  assert.deepEqual(full.moves, [{ id: 53, name: '#53' }]);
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
        '2026-12-07': day({ at: 'ayer' }),
        '2026-12-08': day({ end: 'raro', team: [{ id: 'x' }], teamSource: 'rom' }),
      },
    };
    const h = normalizeHistory(raw, game);
    // Hora mal formada: se conserva el día con at null (no se descarta ni se inventa).
    assert.deepEqual(Object.keys(h.days), ['2026-12-07', '2026-12-08', '2026-12-09', date]);
    assert.equal(h.days['2026-12-09'].at, null);
    assert.equal(h.days['2026-12-07'].at, null);
    assert.equal(h.days['2026-12-09'].result, 'won');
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

  await test(`[${game}] setPending guarda el equipo leído al empezar el combate`, () => {
    const { history, changed } = setPending(emptyHistory(game), date, { at: 50, content: manifest.contentVersion, team, teamSource });
    assert.equal(changed, true);
    assert.equal(history.pending.date, date);
    assert.equal(history.pending.team.length, 6);
    assert.deepEqual(history.days, {});
  });

  await test(`[${game}] setPending es idempotente y solo completa el equipo que faltaba`, () => {
    let h = setPending(emptyHistory(game), date, { at: 50 }).history;
    assert.equal(h.pending.team, null);
    // markBattleStarted se repite cada tick: un segundo aviso sin equipo no cambia nada.
    assert.equal(setPending(h, date, { at: 60 }).changed, false);
    h = setPending(h, date, { at: 70, team, teamSource }).history;
    assert.equal(h.pending.at, 50);
    assert.deepEqual(h.pending.team, team);
    const other = [{ id: 7, name: 'Squirtle', icon: 7 }];
    assert.equal(setPending(h, date, { team: other, teamSource }).changed, false);
  });

  await test(`[${game}] completePendingTeam rellena la lectura que llega tarde`, () => {
    const h = setPending(emptyHistory(game), date, { at: 50 }).history;
    assert.equal(completePendingTeam(h, '2026-12-11', team, teamSource).changed, false);
    const filled = completePendingTeam(h, date, team, teamSource);
    assert.equal(filled.changed, true);
    assert.equal(filled.history.pending.teamSource, teamSource);
  });

  await test(`[${game}] setPending no se crea si la fecha ya tiene resultado o es anterior`, () => {
    const h = addDay(emptyHistory(game), date, day()).history;
    assert.equal(setPending(h, date, { team, teamSource }).changed, false);
    assert.equal(setPending(h, '2026-12-01', { team, teamSource }).changed, false);
    const p = setPending(emptyHistory(game), date, {}).history;
    assert.equal(setPending(p, '2026-12-11', {}).changed, false);
  });

  for (const end of ['battle', 'left', 'abandoned']) {
    await test(`[${game}] recordDay (${end}) usa el equipo del pendiente y lo borra`, () => {
      let h = setPending(emptyHistory(game), date, { at: 50, content: manifest.contentVersion, team, teamSource }).history;
      const res = recordDay(h, date, { result: 'lost', end, at: 90, content: 'otra', team: null, teamSource: null });
      assert.equal(res.added, true);
      h = res.history;
      assert.equal(h.pending, null);
      assert.deepEqual(h.days[date].team, team);
      assert.equal(h.days[date].teamSource, teamSource);
      assert.equal(h.days[date].content, manifest.contentVersion);
      assert.equal(h.days[date].end, end);
      assert.equal(h.days[date].at, 50); // hora de empezar el combate, no la del resultado
    });
  }

  await test(`[${game}] recordDay usa la lectura al final si el pendiente no tiene equipo`, () => {
    const h = setPending(emptyHistory(game), date, { at: 50 }).history;
    const { history } = recordDay(h, date, day({ at: 90, team, teamSource }));
    assert.deepEqual(history.days[date].team, team);
    assert.equal(history.pending, null);
  });

  await test(`[${game}] recordDay sin pendiente y repetido no cambia nada`, () => {
    let h = recordDay(emptyHistory(game), date, day({ at: 90 })).history;
    const again = recordDay(h, date, day({ result: 'lost', at: 91 }));
    assert.equal(again.added, false);
    assert.equal(again.changed, false);
    assert.equal(again.history, h);
  });

  await test(`[${game}] recordDay de otra fecha descarta un pendiente más antiguo`, () => {
    const h = setPending(emptyHistory(game), '2026-12-10', { team, teamSource }).history;
    const { history } = recordDay(h, date, day());
    assert.equal(history.pending, null);
    assert.equal(history.days['2026-12-10'], undefined);
  });

  await test(`[${game}] normalizeHistory conserva el pendiente válido y descarta el caducado`, () => {
    const h = setPending(emptyHistory(game), date, { at: 5, team, teamSource }).history;
    assert.deepEqual(normalizeHistory(JSON.parse(JSON.stringify(h)), game), h);
    const stale = { v: 1, game, days: { [date]: day() }, pending: { date: '2026-12-11', at: 1 } };
    assert.equal(normalizeHistory(stale, game).pending, null);
    assert.equal(normalizeHistory({ v: 1, game, days: {}, pending: { date: 'mal' } }, game).pending, null);
  });

  await test(`[${game}] mergeHistory: pendiente propio al importar, el más reciente entre disco y local`, () => {
    const ours = setPending(emptyHistory(game), '2026-12-11', { at: 1 }).history;
    const theirs = setPending(emptyHistory(game), date, { at: 2, team, teamSource }).history;
    assert.equal(mergeHistory(ours, theirs).pending.date, '2026-12-11');
    assert.equal(mergeHistory(ours, theirs, { pending: 'newest' }).pending.date, date);
    assert.equal(mergeHistory(theirs, ours, { pending: 'newest' }).pending.date, date);
    const noTeam = setPending(emptyHistory(game), date, { at: 3 }).history;
    assert.deepEqual(mergeHistory(noTeam, theirs, { pending: 'newest' }).pending.team, team);
  });

  await test(`[${game}] mergeHistory descarta un pendiente que el otro ya resolvió`, () => {
    const ours = setPending(emptyHistory(game), date, { at: 1, team, teamSource }).history;
    const theirs = addDay(emptyHistory(game), date, day({ at: 2 })).history;
    const merged = mergeHistory(ours, theirs, { pending: 'newest' });
    assert.equal(merged.pending, null);
    assert.equal(merged.days[date].result, 'won');
  });

  await test(`[${game}] dos PCs: gana quien EMPEZÓ antes aunque acabara después`, () => {
    // PC A empieza a las 10:00 y acaba a las 10:40; PC B empieza a las 10:10 y acaba a las 10:20.
    let a = setPending(emptyHistory(game), date, { at: 1000 }).history;
    a = recordDay(a, date, day({ result: 'lost', at: 1040 })).history;
    let b = setPending(emptyHistory(game), date, { at: 1010 }).history;
    b = recordDay(b, date, day({ result: 'won', at: 1020 })).history;
    for (const merged of [mergeHistory(a, b), mergeHistory(b, a)]) {
      assert.equal(merged.days[date].result, 'lost');
      assert.equal(merged.days[date].at, 1000);
    }
  });

  await test(`[${game}] partida abandonada registrada días después conserva la hora de empezar`, () => {
    let a = setPending(emptyHistory(game), '2026-12-10', { at: 1000 }).history;
    a = recordDay(a, '2026-12-10', day({ result: 'lost', end: 'abandoned', at: 999_999 })).history;
    const b = recordDay(emptyHistory(game), '2026-12-10', day({ result: 'won', at: 5000 })).history;
    assert.equal(a.days['2026-12-10'].at, 1000);
    assert.equal(mergeHistory(b, a).days['2026-12-10'].result, 'lost');
  });

  await test(`[${game}] fusión: al completar el equipo de un día sin versión, se copia la versión del equipo`, () => {
    // Gana el primer intento (at 1), que no sabe su versión ni tiene equipo; el otro sí.
    const first = recordDay(emptyHistory(game), date, day({ at: 1, content: null })).history;
    const other = recordDay(emptyHistory(game), date, day({ at: 5, content: '0.9.0', team, teamSource })).history;
    for (const merged of [mergeHistory(first, other), mergeHistory(other, first)]) {
      assert.equal(merged.days[date].at, 1);
      assert.deepEqual(merged.days[date].team, team);
      assert.equal(merged.days[date].content, '0.9.0');
    }
  });

  await test(`[${game}] pendiente con hora mal formada se conserva con at null`, () => {
    const h = normalizeHistory({ v: 1, game, days: {}, pending: { date, at: 'x', team, teamSource } }, game);
    assert.equal(h.pending.at, null);
    assert.deepEqual(h.pending.team, team);
  });
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
