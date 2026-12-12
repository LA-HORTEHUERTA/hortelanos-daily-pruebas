#!/usr/bin/env node
// Hall of Fame y tarjeta (paso 10): solo victorias, la más reciente primero, primera victoria
// marcada, racha y «DÍA N», y lo que va en la tarjeta. Los cuatro dailies salen de games/*.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

const { hallOfFame, historyStreakAt } = await import('../runner/hall-of-fame.js');
const { cardModel, cardDate, cardFileName, CARD_W, CARD_H, CARD_SCALE, PAL } = await import('../runner/share-card.js');
const { teamReaderFor } = await import('../runner/history-team.js');
const { HISTORY_VERSION } = await import('../runner/history.js');

let passed = 0;
let failed = 0;
async function test(name, fn) {
  try {
    await fn();
    passed += 1;
  } catch (err) {
    failed += 1;
    console.error(`  FAIL ${name}`);
    console.error(err);
  }
}

const games = readdirSync(new URL('../games/', import.meta.url), { withFileTypes: true })
  .filter((d) => d.isDirectory())
  .map((d) => JSON.parse(readFileSync(new URL(`../games/${d.name}/game.manifest.json`, import.meta.url), 'utf8')))
  .map((m) => (teamReaderFor(m) ? m : { ...m, archive: { format: 'steven-expansion-v1', symbols: 'archive/symbols.json' } }));

const mon = (id, extra = {}) => ({ id, level: 100, item: false, moves: [1, 2, 3, 4], personality: 0x88888888, otId: 0x12345678, shiny: null, ...extra });
const team = (ids = [6, 9, 3, 25, 130, 149]) => ids.map((id) => mon(id));
const at = (date) => Date.parse(`${date}T10:00:00Z`);
const day = (result, date, t = team(), extra = {}) => ({ result, end: 'battle', at: at(date), content: null, rom: null, team: t, teamSource: 'rom', ...extra });
const hist = (game, days) => ({ v: HISTORY_VERSION, game, days, pending: null });

for (const manifest of games) {
  const g = manifest.id;
  await test(`[${g}] solo victorias, la más reciente primero, y la primera marcada`, () => {
    const h = hist(g, {
      '2026-12-08': day('lost', '2026-12-08'),
      '2026-12-09': day('won', '2026-12-09'),
      '2026-12-10': day('lost', '2026-12-10', team(), { end: 'abandoned' }),
      '2026-12-11': day('won', '2026-12-11'),
      '2026-12-12': day('won', '2026-12-12'),
    });
    const stats = { wins: 7, losses: 4, winStreak: 2, dayStreak: 9, lastPlayed: '2026-12-12', lastResult: 'won', pending: null };
    const hof = hallOfFame(h, manifest, stats);
    assert.deepEqual(hof.entries.map((e) => e.date), ['2026-12-12', '2026-12-11', '2026-12-09']);
    assert.deepEqual(hof.entries.map((e) => e.firstWin), [false, false, true]);
    assert.equal(hof.since, '2026-12-08');
    assert.equal(hof.countedWins, 7);
    assert.equal(hof.withoutTeam, 4, 'victorias de los contadores sin equipo registrado');
    // Racha: historial (5 días seguidos el 12) o las stats si son mayores (último día jugado).
    assert.equal(hof.entries[0].streak, 9);
    assert.equal(hof.entries[1].streak, 4);
    assert.equal(hof.entries[2].streak, 2);
    // DÍA N: combate número N (11 en total; el 11 tiene un día después, el 9 tres).
    assert.deepEqual(hof.entries.map((e) => e.dayNumber), [11, 10, 8]);
    // Equipo listo para mostrar, con sprite.
    const view = hof.entries[0].team;
    assert.equal(view.length, 6);
    assert.ok(view.every((m) => m.sprite && m.species && m.reader === teamReaderFor(manifest)));
  });

  await test(`[${g}] tarjeta: juego, fecha, equipo 2×3, @ y racha; nunca una derrota`, () => {
    const h = hist(g, { '2026-12-11': day('lost', '2026-12-11'), '2026-12-12': day('won', '2026-12-12') });
    const hof = hallOfFame(h, manifest, { wins: 1, losses: 1, dayStreak: 2, lastPlayed: '2026-12-12' });
    const model = cardModel(hof.entries[0], { game: { id: g, name: manifest.name, boss: manifest.client.bossLabel }, instagram: 'hortelano.fan' });
    assert.equal(model.title, manifest.name.toUpperCase());
    assert.equal(model.boss, manifest.client.bossLabel.toUpperCase());
    assert.equal(model.banner, 'DÍA 2');
    assert.equal(model.date, '12 DIC 2026');
    assert.equal(model.instagram, '@hortelano.fan');
    assert.equal(model.streak, 'RACHA: 2 DÍAS');
    assert.equal(model.team.length, 6);
    assert.ok(model.team.every((m) => m.name && m.sprite && m.level === 'NV. 100'));
    assert.equal(model.filename, `hortelanos-daily-${g}-2026-12-12.png`);
    assert.equal(hof.entries.length, 1, 'la derrota no tiene tarjeta');
  });
}

await test('días sin equipo: salen en el Hall of Fame pero no tienen tarjeta; sin @ ni racha no se inventan', () => {
  const manifest = games[0];
  const h = hist(manifest.id, { '2026-12-12': day('won', '2026-12-12', null, { teamSource: null }) });
  const hof = hallOfFame(h, manifest, null);
  assert.equal(hof.entries.length, 1);
  assert.equal(hof.entries[0].team, null);
  assert.equal(hof.entries[0].dayNumber, null, 'sin stats no se sabe el número de combate');
  assert.equal(cardModel(hof.entries[0], { game: { id: manifest.id, name: manifest.name } }), null);
  const withTeam = hallOfFame(hist(manifest.id, { '2026-12-12': day('won', '2026-12-12') }), manifest, null);
  const model = cardModel(withTeam.entries[0], { game: { id: manifest.id, name: manifest.name } });
  assert.equal(model.banner, 'VICTORIA');
  assert.equal(model.instagram, null);
  assert.equal(model.streak, 'RACHA: 1 DÍA');
});

await test('historial vacío o sin victorias: lista vacía y todas las victorias de los contadores sin equipo', () => {
  const manifest = games[0];
  const hof = hallOfFame(hist(manifest.id, { '2026-12-12': day('lost', '2026-12-12') }), manifest, { wins: 3, losses: 1 });
  assert.deepEqual(hof.entries, []);
  assert.equal(hof.withoutTeam, 3);
});

await test('racha en el historial: días seguidos que acaban en la fecha', () => {
  const h = hist('x', { '2026-11-30': {}, '2026-12-01': {}, '2026-12-03': {} });
  assert.equal(historyStreakAt(h, '2026-12-01'), 2); // cruza el cambio de mes
  assert.equal(historyStreakAt(h, '2026-12-03'), 1);
  assert.equal(historyStreakAt(h, '2026-12-02'), 0);
});

await test('formato: 1080×1920 (9:16) por escala entera, paleta de colores GBA (múltiplos de 8), fecha y archivo', () => {
  assert.equal(CARD_W * CARD_SCALE, 1080);
  assert.equal(CARD_H * CARD_SCALE, 1920);
  assert.ok(Number.isInteger(CARD_SCALE));
  for (const [name, hex] of Object.entries(PAL)) {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
    for (const c of [r, g, b]) assert.ok(c % 8 === 0 || c === 0xf8, `${name} ${hex}: no es un color de 5 bits`);
  }
  assert.ok(Object.keys(PAL).length <= 16, 'paleta corta');
  assert.equal(cardDate('2026-01-05'), '5 ENE 2026');
  assert.equal(cardFileName('dailyred', '2026-12-12'), 'hortelanos-daily-dailyred-2026-12-12.png');
});

const font = await import('../runner/pixel-font.js');
const namesData = await import('../runner/names-es-data.js');

await test('fuente de píxeles: glifos de 9 filas del mismo ancho, y todos los nombres de especie de los cuatro juegos se pueden escribir', () => {
  for (const ch of ' ABCDEFGHIJKLMNÑOPQRSTUVWXYZÁÉÍÓÚÜ0123456789.,:\'!?¡¿-/_()+@#♀♂▸') {
    assert.ok(font.hasGlyph(ch), `sin glifo: ${ch}`);
  }
  const species = [];
  const walk = (o) => {
    if (!o || typeof o !== 'object') return;
    for (const [k, v] of Object.entries(o)) {
      if (k === 'species' && v && typeof v === 'object') species.push(...Object.values(v));
      else walk(v);
    }
  };
  walk(namesData);
  assert.ok(species.length > 800, `pocas especies: ${species.length}`);
  for (const name of species) for (const ch of name) assert.ok(font.hasGlyph(ch), `${name}: sin glifo para «${ch}»`);
  assert.deepEqual(font.glyphProblems(), []);
  assert.equal(font.textWidth('A'), 5);
  assert.equal(font.textWidth('AB'), 11); // 1 píxel entre letras
  assert.equal(font.textWidth('@elhortelanoo'), font.textWidth('@ELHORTELANOO'));
  // El nombre más largo cabe en su celda de la rejilla (121 px).
  const longest = Math.max(...species.map((n) => font.textWidth(n)));
  assert.ok(longest <= 116, `nombre demasiado ancho: ${longest}`);
});

console.log(`\n${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
