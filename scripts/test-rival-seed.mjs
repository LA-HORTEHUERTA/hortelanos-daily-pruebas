#!/usr/bin/env node
/**
 * Compañero de STEVEN: lectura con los equipos ya fusionados (runner/rival-variant.js), símbolos
 * pedidos antes de jugar (runner/history-recorder.js) y días guardados sin él, que salen de la
 * semilla solo al leer (runner/rival-seed.js).
 * Run: node scripts/test-rival-seed.mjs
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => { store.set(k, String(v)); }, removeItem: (k) => { store.delete(k); },
};
const { readRivalFromMemory, rivalSpecies } = await import('../runner/rival-variant.js');
const { rivalFromSeed, withSeedRivals } = await import('../runner/rival-seed.js');
const { createHistoryRecorder } = await import('../runner/history-recorder.js');
const { hallOfFame } = await import('../runner/hall-of-fame.js');
const { buildContext } = await import('../runner/achievements.js');
const { RIVAL_VARIANTS_BY_ROM } = await import('../runner/legacy/rival-variants.js');

let ok = 0;
async function test(name, fn) { await fn(); ok += 1; console.log(`  ok  ${name}`); }

const PARTY = 0x0203257c;
const ROM = 'd61fae98';
const STEVEN_ROM = Object.keys(RIVAL_VARIANTS_BY_ROM).find((rom) => rom.startsWith(ROM));
const layout = { parties: [PARTY + 600, PARTY + 1800], variants: RIVAL_VARIANTS_BY_ROM[STEVEN_ROM] };
const TEAMS = { aura: [[227, 346, 376], [257, 277, 373]], blasco: [[227, 376, 306], [334, 282, 356]] };

// Con personality % 24 = 0 el orden es GAEM: la especie va en el primer u16 cifrado.
function mon(species, n) {
  const bytes = new Uint8Array(100); const v = new DataView(bytes.buffer);
  const personality = 24 * n; const otId = 0x89ABCDEF; const key = (personality ^ otId) >>> 0;
  v.setUint32(0, personality, true); v.setUint32(4, otId, true); v.setUint16(28, species, true);
  for (let i = 0; i < 48; i += 4) v.setUint32(32 + i, ((i === 0 ? species : 0) ^ key) >>> 0, true);
  return bytes;
}
const mons = (species, from) => species.map((s, i) => mon(s, from + i));
function memory(first, second) {
  const ram = new Uint8Array(2400);
  first.forEach((b, i) => ram.set(b, 600 + i * 100)); second.forEach((b, i) => ram.set(b, 1800 + i * 100));
  return { read: (addr, len) => ram.subarray(addr - PARTY, addr - PARTY + len) };
}

await test('equipos ya fusionados (6 + los 3 del compañero repetidos): se lee la variante', () => {
  for (const [id, [boss, partner]] of Object.entries(TEAMS)) {
    const a = mons(boss, 1); const b = mons(partner, 11);
    assert.deepEqual(readRivalFromMemory(memory(a, b), layout), { v: id }, `${id} antes de fusionar`);
    assert.deepEqual(readRivalFromMemory(memory([...a, ...b], b), layout), { v: id }, `${id} fusionado`);
    assert.deepEqual(readRivalFromMemory(memory([...a, ...b], []), layout), { v: id }, `${id} con los originales ya borrados`);
  }
});

await test('solo si los 3 últimos son los mismos Pokémon y en su orden: si no, no se adivina nada', () => {
  const [boss, partner] = TEAMS.aura; const a = mons(boss, 1); const b = mons(partner, 11);
  assert.equal(readRivalFromMemory(memory([...a, ...b], mons(partner, 21)), layout), null, 'mismas especies, otros Pokémon');
  assert.equal(readRivalFromMemory(memory([...a, ...b], [b[1], b[0], b[2]]), layout), null, 'otro orden');
  assert.equal(readRivalFromMemory(memory([...b, ...a], b), layout), null, 'repetidos al principio');
  assert.equal(readRivalFromMemory(memory([...a, b[0], b[1]], b), layout), null, 'a medio copiar');
  assert.equal(rivalSpecies(memory([...a, ...b], mons([1, 2, 3], 31)), layout).length, 9);
});

const { dias } = JSON.parse(readFileSync(new URL('../tests/fixtures/steven-partners.json', import.meta.url), 'utf8'));
await test(`la regla de la semilla da lo mismo que las ROM (${dias.length} días leídos de la RAM)`, () => {
  for (const [content, mode, date, v] of dias) assert.equal(rivalFromSeed('dailysteven', date, content), v, `${content} ${mode} ${date}`);
  for (const pack of ['0.1.11', '0.1.12', '0.1.13', '0.1.14']) {
    assert.deepEqual([...new Set(dias.filter((d) => d[0] === pack).map((d) => d[3]))].sort(), ['aura', 'blasco'], pack);
  }
  assert.deepEqual([...new Set(dias.map((d) => d[1]))].sort(), ['daily', 'lloron']);
});

await test('solo STEVEN y solo packs comprobados', () => {
  for (const game of ['dailycintia', 'dailyred', 'dailygold', 'otro', '__proto__', 'constructor', null, undefined]) {
    assert.equal(rivalFromSeed(game, '2026-12-20', '0.1.3'), null, String(game));
    const history = { days: { '2026-12-20': { result: 'won', content: '0.1.3' } } };
    assert.equal(withSeedRivals(history, game), history, `${game}: el mismo objeto, sin tocar`);
  }
  for (const content of ['0.1.0', '0.1.15', '0.2.1', '', null, undefined]) assert.equal(rivalFromSeed('dailysteven', '2026-12-20', content), null, String(content));
});

const team = [1, 2, 3, 4, 5, 6].map((id) => ({ id, level: 100, item: false, moves: [], personality: 1, otId: 1, shiny: false }));
const day = (extra = {}) => ({ result: 'won', end: 'battle', at: 1, content: '0.1.13', rom: STEVEN_ROM, team, teamSource: 'rom', dayNumber: 1, streak: 1, ...extra });
const freeze = (o) => { if (o && typeof o === 'object') { Object.values(o).forEach(freeze); Object.freeze(o); } return o; };

await test('se rellena solo lo que falta, en los dos modos, sin cambiar el historial', () => {
  const history = freeze({ v: 2, game: 'dailysteven', pending: null, days: {
    '2026-12-20': day(), // aura
    '2026-12-20#lloron': day({ mode: 'lloron' }),
    '2026-12-21': day({ rival: { v: 'aura' } }), // la semilla dice blasco: manda lo guardado
    '2026-12-22': day(), // blasco
    '2026-12-09': { result: 'won', end: 'migrated', at: 1, content: null, rom: null, team: null },
  } });
  const before = JSON.stringify(history);
  const seen = withSeedRivals(history, 'dailysteven');
  assert.deepEqual(Object.fromEntries(Object.entries(seen.days).map(([k, d]) => [k, d.rival?.v ?? null])), {
    '2026-12-20': 'aura', '2026-12-20#lloron': 'aura', '2026-12-21': 'aura', '2026-12-22': 'blasco', '2026-12-09': null,
  });
  assert.equal(JSON.stringify(history), before);
  assert.equal(withSeedRivals(seen, 'dailysteven'), seen, 'sin nada que rellenar, el mismo objeto');
  assert.equal(withSeedRivals(null, 'dailysteven'), null);
});

await test('Hall of Fame y logros lo ven; Cintia sin dato sigue sin él', () => {
  const manifest = { ...JSON.parse(readFileSync(new URL('../games/dailysteven/game.manifest.json', import.meta.url), 'utf8')), archive: { format: 'steven-expansion-v1' } };
  const history = freeze({ v: 2, game: 'dailysteven', pending: null, days: { '2026-12-20': day() } });
  const view = hallOfFame(history, manifest, { wins: 1 });
  assert.equal(view.entries[0].rival?.id, 'aura');
  const cintia = freeze({ v: 2, game: 'dailycintia', pending: null, days: { '2026-12-20': day() } });
  const ctx = buildContext([{ id: 'dailysteven', manifest }, { id: 'dailycintia' }], { dailysteven: history, dailycintia: cintia }, { today: '2026-12-29' });
  assert.deepEqual(ctx.byId.get('dailysteven').days['2026-12-20'].rival, { v: 'aura' });
  assert.equal(ctx.byId.get('dailycintia').days['2026-12-20'].rival, undefined);
});

await test('nada de lo que guarda, exporta o fusiona usa el dato calculado', () => {
  for (const f of ['history.js', 'history-store.js', 'history-recorder.js', 'progress-transfer.js', 'rom-coverage.js']) {
    assert.doesNotMatch(readFileSync(new URL(`../runner/${f}`, import.meta.url), 'utf8'), /rival-seed/, f);
  }
});

await test('los símbolos se piden antes de jugar: una vez, con tope, y si fallan se vuelven a pedir', async () => {
  const manifest = { id: 'dailysteven', protocolId: 'dailymax-conf-v1+status-v1', client: { statsKey: 'x' }, archive: { format: 'steven-expansion-v1' } };
  const warn = console.warn; console.warn = () => {};
  try {
    let calls = 0; let answer = async () => { throw new TypeError('sin red'); };
    const rec = createHistoryRecorder({ manifest, getEmulator: () => null, loadSymbols: () => { calls += 1; return answer(); } });
    await rec.prepare();
    assert.equal(calls, 0, 'sin historial no pide nada');
    await rec.ready({ wins: 0, losses: 0 });
    await rec.prepare(); // no lanza
    answer = async () => null; await rec.prepare();
    answer = async () => ({ gPlayerParty: PARTY, romSha256: STEVEN_ROM }); await rec.prepare();
    assert.equal(calls, 3);
    await rec.prepare();
    assert.equal(calls, 3, 'ya los tiene');
    const stuck = createHistoryRecorder({ manifest, getEmulator: () => null, loadSymbols: () => new Promise(() => {}) });
    await stuck.ready({ wins: 0, losses: 0 });
    const t = Date.now(); await stuck.prepare({ timeoutMs: 30 });
    assert.ok(Date.now() - t < 1000, 'colgados no impiden jugar');
  } finally { console.warn = warn; }
  const app = readFileSync(new URL('../runner/app.js', import.meta.url), 'utf8');
  assert.ok(app.indexOf('historyRecorder?.prepare()') < app.indexOf('await symbolsReady') && app.indexOf('await symbolsReady') < app.indexOf('emu = await Nostalgist.launch'));
});

console.log(`rival-seed: ${ok} ok, 0 fallos`);
