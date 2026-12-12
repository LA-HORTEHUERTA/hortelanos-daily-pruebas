#!/usr/bin/env node
/**
 * Unit tests for runner/history-team.js (equipo del historial leído de la RAM),
 * con memoria simulada para las dos estructuras y los cuatro dailies.
 * La comprobación con partidas reales está en docs/PLAN-HISTORIAL.md (sección 4).
 * Run: node scripts/test-history-team.mjs
 */

import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

const { teamReaderFor, toHistoryTeam, readTeamFromMemory, readTeamFromEmulator } = await import('../runner/history-team.js');
const { stevenArchiveIconId } = await import('../runner/steven-archive-sprites.js');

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

// Los packs de Steven y Cintia del repo están en «awaiting-content-pack»; los publicados
// declaran el formato de archivo así (comprobado en los packs instalados 0.1.11 y 0.1.3).
const withPack = (m) => ({ ...m, archive: { format: 'steven-expansion-v1', symbols: 'archive/symbols.json' } });

// Memoria simulada: { read(addr, len) } sobre trozos sueltos.
function fakeMemory(regions) {
  return {
    read(addr, len) {
      for (const [base, bytes] of regions) {
        if (addr >= base && addr + len <= base + bytes.length) return bytes.subarray(addr - base, addr - base + len);
      }
      throw new Error(`fuera de la memoria simulada: ${addr.toString(16)}`);
    },
  };
}

// --- pokefirered: struct Pokemon (100 bytes). personality == otId → clave 0, orden GAEM.
const GEN3 = { gPlayerParty: 0x02024284, gPlayerPartyCount: 0x02024029 };
function gen3Mon({ species, item = 0, moves = [], level = 100 }) {
  const b = new Uint8Array(100);
  const v = new DataView(b.buffer);
  v.setUint32(0, 24, true);
  v.setUint32(4, 24, true);
  v.setUint16(32, species, true);      // G: especie
  v.setUint16(34, item, true);         // G: objeto
  moves.forEach((id, i) => v.setUint16(44 + i * 2, id, true)); // A: movimientos
  b[84] = level;
  return b;
}
function gen3Memory(mons, count = mons.length) {
  const party = new Uint8Array(600);
  mons.forEach((m, i) => party.set(gen3Mon(m), i * 100));
  return fakeMemory([[GEN3.gPlayerParty, party], [GEN3.gPlayerPartyCount, Uint8Array.of(count)]]);
}
const gen3Team = [
  { species: 376, item: 187, moves: [13, 290, 216, 258] }, // Absol, Kings Rock…
  { species: 305, item: 0, moves: [98, 104, 218, 263] },    // sin objeto
  { species: 324, item: 179, moves: [90, 57, 92, 216] },
  { species: 125, item: 219, moves: [43, 104, 129, 231] },
  { species: 317, item: 133, moves: [263, 289, 20, 70] },
  { species: 289, item: 199, moves: [45, 231, 237, 216] },
];

// --- pokeemerald-expansion: bloque gDailyMaxArchive (semilla + 6 × 216 bytes).
const CHARMAP = Object.fromEntries('ABCDEFGHIJKLMNOPQRSTUVWXYZ '.split('').map((c, i) => [i + 1, c]));
const encode = (text) => [...text].map((c) => Number(Object.keys(CHARMAP).find((k) => CHARMAP[k] === c)));
const STEVEN = { gPlayerPartyCount: 0x02024029, gDailyMaxArchive: 0x0203C000, charmap: CHARMAP, romSha256: 'f'.repeat(64) };
function stevenMemory(seed, mons, { count = 6, archiveSeed = seed } = {}) {
  const bytes = new Uint8Array(4 + 6 * 216);
  const v = new DataView(bytes.buffer);
  v.setUint32(0, archiveSeed, true);
  mons.forEach((m, slot) => {
    const base = 4 + slot * 216;
    v.setUint16(base, m.species, true);
    v.setUint16(base + 4, m.item ?? 0, true);
    (m.moves ?? []).forEach((mv, i) => v.setUint16(base + 6 + i * 2, mv.id, true));
    bytes[base + 27] = m.level ?? 100;
    const texts = [m.name, 'HABILIDAD', m.itemName ?? '', ...(m.moves ?? []).map((mv) => mv.name)];
    texts.forEach((t, i) => {
      const start = base + 45 + i * 24;
      bytes.fill(255, start, start + 24);
      bytes.set(encode(t), start);
    });
  });
  return fakeMemory([[STEVEN.gDailyMaxArchive, bytes], [STEVEN.gPlayerPartyCount, Uint8Array.of(count)]]);
}
const stevenTeam = [
  { species: 213, name: 'SHUCKLE', item: 234, itemName: 'RESTOS', moves: [{ id: 360, name: 'GIRO BOLA' }, { id: 186, name: 'SEDUCCION' }] },
  { species: 471, name: 'GLACEON', item: 0, moves: [{ id: 63, name: 'HIPERRAYO' }] },
  { species: 101, name: 'ELECTRODE', item: 200, itemName: 'PANUELO SEDA', moves: [{ id: 113, name: 'PANTALLA LUZ' }] },
  { species: 71, name: 'VICTREEBEL', item: 201, itemName: 'BAYA', moves: [{ id: 447, name: 'HIERBA LAZO' }] },
  { species: 38, name: 'NINETALES', item: 287, itemName: 'GAFAS ELECCION', moves: [{ id: 290, name: 'DANO SECRETO' }] },
  { species: 254, name: 'SCEPTILE', item: 202, itemName: 'CINTA FUERTE', moves: [{ id: 337, name: 'GARRA DRAGON' }] },
];

// --- Selección del lector en los cuatro juegos

await test('Daily Red y Daily Gold usan el lector de pokefirered', () => {
  assert.equal(teamReaderFor(manifests.dailyred), 'gen3-party');
  assert.equal(teamReaderFor(manifests.dailygold), 'gen3-party');
});

await test('Daily Steven y Daily Cintia usan el bloque de archivo de expansion', () => {
  assert.equal(teamReaderFor(withPack(manifests.dailysteven)), 'steven-archive');
  assert.equal(teamReaderFor(withPack(manifests.dailycintia)), 'steven-archive');
});

await test('sin pack publicado (sin formato de archivo) no hay lector', () => {
  assert.equal(teamReaderFor(manifests.dailysteven), null);
  assert.equal(teamReaderFor(manifests.dailycintia), null);
});

await test('un daily nuevo con un formato conocido entra sin código; uno desconocido, no', () => {
  assert.equal(teamReaderFor({ id: 'dailynuevo', protocolId: 'dailymax-conf-v1+status-v1', archive: { format: 'steven-expansion-v1' } }), 'steven-archive');
  assert.equal(teamReaderFor({ id: 'dailyotro', protocolId: 'otro-v1', archive: { format: 'otro' } }), null);
  assert.equal(teamReaderFor({ id: 'dailyred2', protocolId: 'dailyred-conf-v2+status-v1', archive: { format: 'otro' } }), null);
  assert.equal(teamReaderFor(null), null);
});

// --- pokefirered (Red, Gold)

for (const game of ['dailyred', 'dailygold']) {
  await test(`[${game}] lee especie, nivel, objeto y movimientos`, () => {
    const team = readTeamFromMemory(gen3Memory(gen3Team), { reader: teamReaderFor(manifests[game]), symbols: GEN3, seed: 1 });
    assert.equal(team.length, 6);
    assert.equal(team[0].id, 376);
    assert.equal(team[0].icon, 376);
    assert.equal(team[0].level, 100);
    assert.equal(team[0].item.id, 187);
    assert.ok(team[0].item.name);
    assert.deepEqual(team[0].moves.map((m) => m.id), [13, 290, 216, 258]);
    assert.ok(team[0].moves.every((m) => typeof m.name === 'string' && m.name));
    assert.equal(team[1].item, false); // sin objeto, sabido
  });

  await test(`[${game}] equipo aún sin generar (menos de 6) → null`, () => {
    assert.equal(readTeamFromMemory(gen3Memory(gen3Team.slice(0, 3), 3), { reader: 'gen3-party', symbols: GEN3, seed: 1 }), null);
    assert.equal(readTeamFromMemory(gen3Memory([], 0), { reader: 'gen3-party', symbols: GEN3, seed: 1 }), null);
  });
}

// --- pokeemerald-expansion (Steven, Cintia)

for (const game of ['dailysteven', 'dailycintia']) {
  const seed = 0xC0FFEE;
  const opts = { reader: teamReaderFor(withPack(manifests[game])), symbols: STEVEN, seed };

  await test(`[${game}] lee especie, nombre, nivel, objeto y movimientos`, () => {
    const team = readTeamFromMemory(stevenMemory(seed, stevenTeam), opts);
    assert.equal(team.length, 6);
    assert.deepEqual(team.map((m) => m.name), stevenTeam.map((m) => m.name));
    assert.equal(team[0].level, 100);
    assert.deepEqual(team[0].item, { id: 234, name: 'RESTOS' });
    assert.deepEqual(team[0].moves, [{ id: 360, name: 'GIRO BOLA' }, { id: 186, name: 'SEDUCCION' }]);
    assert.equal(team[1].item, false);
    assert.equal(team[0].icon, stevenArchiveIconId(213, STEVEN.romSha256));
  });

  await test(`[${game}] bloque de otra semilla o equipo incompleto → null`, () => {
    assert.equal(readTeamFromMemory(stevenMemory(seed, stevenTeam, { archiveSeed: seed + 1 }), opts), null);
    assert.equal(readTeamFromMemory(stevenMemory(seed, stevenTeam, { count: 4 }), opts), null);
  });
}

// --- Conversión y casos límite

await test('toHistoryTeam no inventa: nivel u objeto ilegibles quedan en null', () => {
  const [mon] = toHistoryTeam([{ species: 6, name: 'Charizard', level: 0, heldItemId: undefined, moves: undefined }], 'gen3-party');
  assert.equal(mon.level, null);
  assert.equal(mon.item, null);
  assert.equal(mon.moves, null);
  assert.equal(toHistoryTeam([], 'gen3-party'), null);
  assert.equal(toHistoryTeam(null, 'gen3-party'), null);
});

await test('toHistoryTeam: Steven/Cintia sin icono conocido guarda icon null', () => {
  const [mon] = toHistoryTeam([{ species: 386, name: 'DEOXYS', archiveIconId: null, level: 100, heldItemId: 0, moves: [] }], 'steven-archive');
  assert.equal(mon.icon, null);
  assert.equal(mon.item, false);
});

await test('lector desconocido → null', () => {
  assert.equal(readTeamFromMemory(gen3Memory(gen3Team), { reader: 'otro', symbols: GEN3, seed: 1 }), null);
});

await test('readTeamFromEmulator sin emulador o sin símbolos → null', async () => {
  assert.equal(await readTeamFromEmulator(null, { reader: 'gen3-party', symbols: GEN3, seed: 1 }), null);
  assert.equal(await readTeamFromEmulator({}, { reader: 'gen3-party', symbols: null, seed: 1 }), null);
});

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
