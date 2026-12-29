#!/usr/bin/env node
/**
 * Contrasta runner/rival-teams-data.js con las ROM: arranca cada daily en práctica (?seed=N, no
 * guarda nada), entra en combate y lee de la RAM los equipos rivales. Necesita Chrome y
 * puppeteer-core (npm i --no-save puppeteer-core); no forma parte de `npm test`.
 *
 *   node scripts/verify-rival-teams.mjs [juego ...] [--times N] [--write]
 *
 * `--write` apunta en scripts/rival-teams-rom.json la versión de pack y el SHA de la ROM (solo de
 * los juegos sin diferencias); después hay que repetir gen-rival-teams.
 * El sexo solo se compara si el .party lo dice: si no, la ROM lo sortea en cada partida.
 * Los combates que no son de ningún equipo de los datos se saltan.
 */

import puppeteer from 'puppeteer-core';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { RIVAL_TEAMS } from '../runner/rival-teams-data.js';

const args = process.argv.slice(2);
const flag = (name) => { const i = args.indexOf(name); if (i < 0) return false; args.splice(i, 1); return true; };
const write = flag('--write');
const timesAt = args.indexOf('--times');
const times = timesAt >= 0 ? Number(args.splice(timesAt, 2)[1]) : 2;
const games = args.length ? args : Object.keys(RIVAL_TEAMS);
const PORT = Number(process.env.VERIFY_PORT || 8871);
const MAX_SEEDS = 60;

const ROOT = new URL('../', import.meta.url);
const RECORD = new URL('scripts/rival-teams-rom.json', ROOT);
const CHROME = process.env.CHROME_PATH
  || ['C:/Program Files/Google/Chrome/Application/chrome.exe', '/usr/bin/google-chrome', '/usr/bin/chromium'].find((c) => existsSync(c));
if (!CHROME) { console.error('No encuentro Chrome: define CHROME_PATH.'); process.exit(2); }
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const json = (path) => JSON.parse(readFileSync(new URL(path, ROOT), 'utf8'));

// --- struct Pokemon de pokeemerald-expansion 8fb02c6 ----------------------------------------

const MON = 100;
const ORDERS = ['GAEM', 'GAME', 'GEAM', 'GEMA', 'GMAE', 'GMEA', 'AGEM', 'AGME', 'AEGM', 'AEMG', 'AMGE', 'AMEG',
  'EGAM', 'EGMA', 'EAGM', 'EAMG', 'EMGA', 'EMAG', 'MGAE', 'MGEA', 'MAGE', 'MAEG', 'MEGA', 'MEAG'];
// Orden de la ROM: PS, Ataque, Defensa, Velocidad, At. Esp., Def. Esp.
const STATS = ['hp', 'atk', 'def', 'spe', 'spa', 'spd'];
const NATURES = ['Hardy', 'Lonely', 'Brave', 'Adamant', 'Naughty', 'Bold', 'Docile', 'Relaxed', 'Impish', 'Lax',
  'Timid', 'Hasty', 'Serious', 'Jolly', 'Naive', 'Modest', 'Mild', 'Quiet', 'Bashful', 'Rash', 'Calm', 'Gentle',
  'Sassy', 'Careful', 'Quirky'];

/** Un Pokémon de la RAM, o null si el hueco está vacío o la suma de control no cuadra. */
function decode(b) {
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const u16 = (o) => view.getUint16(o, true);
  const personality = view.getUint32(0, true);
  const otId = view.getUint32(4, true);
  if (!personality && !otId) return null;
  const secure = new DataView(new ArrayBuffer(48));
  let sum = 0;
  for (let i = 0; i < 48; i += 4) {
    const w = (view.getUint32(32 + i, true) ^ personality ^ otId) >>> 0;
    secure.setUint32(i, w, true);
    sum = (sum + (w & 0xffff) + (w >>> 16)) & 0xffff;
  }
  if (sum !== u16(28)) return null;
  const at = (type) => ORDERS[personality % 24].indexOf(type) * 12;
  const g = at('G'); const a = at('A'); const e = at('E'); const m = at('M');
  const head = secure.getUint32(g, true);
  const species = head & 0x7ff;
  if (!species) return null;
  const iv = secure.getUint32(m + 4, true);
  // Entrenamiento extremo (cambia el IV que cuenta): un bit por estadística en la subestructura A.
  const hyper = secure.getUint16(a + 6, true) >>> 14 || [8, 9, 10, 11].some((o) => secure.getUint8(a + o) >>> 7);
  const shinyValue = (otId >>> 16) ^ (otId & 0xffff) ^ (personality >>> 16) ^ (personality & 0xffff);
  return {
    species,
    personality,
    item: (head >>> 16) & 0x3ff,
    moves: [0, 1, 2, 3].map((i) => secure.getUint16(a + i * 2, true) & 0x7ff).filter(Boolean),
    evs: Object.fromEntries(STATS.map((k, i) => [k, secure.getUint8(e + i)])),
    ivs: Object.fromEntries(STATS.map((k, i) => [k, (iv >>> (i * 5)) & 31])),
    hyper: Boolean(hyper),
    abilityNum: (secure.getUint32(m + 8, true) >>> 29) & 3,
    nature: (personality % 25) ^ (b[18] >>> 3),
    shiny: (shinyValue < 8) !== Boolean(u16(30) >>> 14 & 1),
    level: b[84],
    stats: Object.fromEntries(STATS.map((k, i) => [k, u16(88 + i * 2)])),
  };
}

// --- Datos de especies y habilidades, sacados de la propia ROM --------------------------------

function romTables(rom, charmap) {
  const codes = new Map(Object.entries(charmap).map(([code, ch]) => [ch, Number(code)]));
  const encode = (text) => Buffer.from([...text].map((c) => codes.get(c) ?? 0xfe).concat(0xff));
  const decodeText = (o) => { let s = ''; for (let i = o; i < o + 32 && rom[i] !== 0xff; i++) s += charmap[rom[i]] ?? '?'; return s; };
  const positions = (needle) => { const out = []; for (let i = rom.indexOf(needle); i >= 0; i = rom.indexOf(needle, i + 1)) out.push(i); return out; };
  /** Base y tamaño de una tabla a partir de dos entradas seguidas conocidas (ids `first` y `first + 1`). */
  const table = (a, b, first, ok) => {
    for (const at of positions(a)) {
      for (let stride = 16; stride <= 512; stride += 4) {
        const base = at - first * stride;
        if (rom.subarray(at + stride, at + stride + b.length).equals(b) && ok(base, stride)) return { base, stride };
      }
    }
    throw new Error('No encuentro una tabla de la ROM.');
  };
  // struct SpeciesInfo: stats en 0-5, genderRatio en 18 y abilities[3] en 24. Comprobado con Bulbasaur.
  const species = table(Buffer.from([45, 49, 49, 45, 65, 65]), Buffer.from([60, 62, 63, 60, 80, 80]), 1,
    (base, s) => rom[base + s + 18] === 31 && rom.readUInt16LE(base + s + 24) === 65);
  const abilities = table(encode('HEDOR'), encode('LLOVIZNA'), 1,
    (base, s) => decodeText(base + 22 * s) === 'INTIMIDACIÓN' || decodeText(base + 9 * s).startsWith('ELEC'));
  return {
    species(id) {
      const o = species.base + id * species.stride;
      return {
        base: Object.fromEntries(STATS.map((k, i) => [k, rom[o + i]])),
        genderRatio: rom[o + 18],
        abilities: [0, 1, 2].map((i) => rom.readUInt16LE(o + 24 + i * 2)),
      };
    },
    abilityName: (id) => decodeText(abilities.base + id * abilities.stride),
  };
}

function gender(info, personality) {
  const r = info.genderRatio;
  if (r === 255) return null;
  if (r === 254) return 'F';
  if (r === 0) return 'M';
  return r > (personality & 0xff) ? 'F' : 'M';
}

function stats(info, mon) {
  const nature = mon.nature;
  return Object.fromEntries(STATS.map((k, i) => {
    const core = Math.floor((2 * info.base[k] + mon.ivs[k] + Math.floor(mon.evs[k] / 4)) * mon.level / 100);
    if (k === 'hp') return [k, core + mon.level + 10];
    // La naturaleza n sube la estadística n/5 y baja la n%5 (en el orden de la ROM, sin PS).
    const up = Math.floor(nature / 5); const down = nature % 5;
    const percent = up === down ? 100 : up === i - 1 ? 110 : down === i - 1 ? 90 : 100;
    return [k, Math.floor((core + 5) * percent / 100)];
  }));
}

/** Diferencias entre el Pokémon de los datos y el leído. */
function differences(want, got, rom) {
  const info = rom.species(got.species);
  const out = [];
  const check = (what, expected, actual) => {
    if (JSON.stringify(expected) !== JSON.stringify(actual)) out.push(`${what}: datos ${JSON.stringify(expected)}, ROM ${JSON.stringify(actual)}`);
  };
  const pick = (o) => STATS.map((k) => o[k]);
  check('objeto', want.item?.id ?? 0, got.item);
  check('movimientos', want.moves.map((m) => m.id), got.moves);
  check('IVs', pick(want.ivs), pick(got.ivs));
  check('entrenamiento extremo', false, got.hyper);
  check('EVs', pick(want.evs), pick(got.evs));
  check('nivel', want.level, got.level);
  check('variocolor', want.shiny, got.shiny);
  if (want.gender) check('sexo', want.gender, gender(info, got.personality));
  check('naturaleza', want.nature.en, NATURES[got.nature]);
  check('estadísticas', pick(stats(info, got)), pick(got.stats));
  check('habilidad', want.ability.es, rom.abilityName(info.abilities[got.abilityNum]));
  return out;
}

// --- Navegador --------------------------------------------------------------------------------

const server = spawn(process.execPath, [fileURLToPath(new URL('serve.mjs', import.meta.url)), String(PORT)], { stdio: 'ignore' });
const browser = await puppeteer.launch({ executablePath: CHROME, headless: 'new', args: ['--no-sandbox', '--mute-audio', '--autoplay-policy=no-user-gesture-required'] });
await wait(700);

/** Los dos equipos rivales de la práctica con esta semilla (bytes), o null si no se llega a combatir. */
async function fight(game, seed, party, size, sides) {
  const context = await browser.createBrowserContext();
  try {
    const page = await context.newPage();
    await page.setBypassServiceWorker(true);
    await page.setRequestInterception(true);
    page.on('request', (r) => {
      const url = new URL(r.url());
      if (url.protocol.startsWith('http') && url.hostname !== 'localhost') r.abort(); else r.continue();
    });
    await page.goto(`http://localhost:${PORT}/runner/?game=${game}&seed=${seed}`, { waitUntil: 'load' });
    await page.waitForFunction(() => window.hortelano && !document.querySelector('#play').hidden, { timeout: 15000 });
    await page.waitForFunction(() => !/Generando/.test(document.querySelector('#archive-status').textContent), { timeout: 30000 });
    await page.evaluate(() => document.querySelector('#play').click());
    await page.waitForFunction(() => document.querySelector('.app').dataset.state === 'playing', { timeout: 15000 });
    await wait(1500);
    await page.evaluate(() => window.hortelano.emulator.sendCommand('FAST_FORWARD'));
    let before = '';
    const end = Date.now() + 45000;
    for (let n = 0; Date.now() < end; n += 1) {
      await page.evaluate((b) => window.hortelano.emulator.press(b, 1, 60), n % 4 < 2 ? 'up' : 'a');
      await wait(150);
      if (n % 4) continue;
      const read = await page.evaluate(async (at) => {
        const { unwrapSaveState } = await import('/runner/archive-party.js');
        const { state } = await window.hortelano.emulator.saveState();
        const mem = unwrapSaveState(new Uint8Array(await state.arrayBuffer()));
        return [600, 1800].map((o) => Array.from(mem.read(at + o, 600)));
      }, party).catch(() => null);
      if (!read) continue;
      const parties = read.map((bytes) => Array.from({ length: 6 }, (_, i) => decode(Uint8Array.from(bytes.slice(i * MON, (i + 1) * MON)))).filter(Boolean));
      // Dos lecturas iguales y completas: el equipo ya está creado del todo.
      const now = JSON.stringify(parties);
      if (parties.flat().length >= size && parties.filter((p) => p.length).length >= sides && now === before) return parties;
      before = now;
    }
    return null;
  } finally {
    await context.close();
  }
}

const record = existsSync(RECORD) ? JSON.parse(readFileSync(RECORD, 'utf8')) : {};
let bad = 0;
try {
  for (const game of games) {
    const data = RIVAL_TEAMS[game];
    if (!data) throw new Error(`Sin datos de ${game}`);
    const manifest = json(`games/${game}/game.manifest.json`);
    const symbols = json(`games/${game}/archive/symbols.json`);
    const bytes = gunzipSync(readFileSync(new URL(`games/${game}/${manifest.rom.path}`, ROOT)));
    const sha = createHash('sha256').update(bytes).digest('hex');
    if (sha !== symbols.romSha256) throw new Error(`${game}: los símbolos no son de esta ROM`);
    const rom = romTables(bytes, symbols.charmap);

    // Cada combate posible: los grupos de los datos que comparten variante (o todos, si no hay).
    const groups = data.teams.flatMap((t) => t.groups.map((g, i) => ({ ...g, key: `${t.id}:${i}`, name: g.title ? `${t.title} ${g.title}` : t.title })));
    const combos = [...new Set(groups.map((g) => g.variant ?? ''))].map((v) => ({ groups: groups.filter((g) => (g.variant ?? '') === v), seen: 0 }));
    const size = Math.min(...combos.map((c) => c.groups.reduce((n, g) => n + g.pokemon.length, 0)));
    // En el combate doble hay que esperar a que estén los dos equipos.
    const sides = Math.min(...combos.map((c) => c.groups.length));
    let failed = 0;

    for (let seed = 1; seed <= MAX_SEEDS && combos.some((c) => c.seen < times); seed += 1) {
      const parties = await fight(game, seed, symbols.gPlayerParty, size, sides);
      if (!parties) { console.log(`${game} semilla ${seed}: no se ha llegado al combate`); continue; }
      // En los combates dobles el primer hueco puede tener ya los dos equipos: cada Pokémon, una vez.
      const read = [...new Map(parties.flat().map((m) => [m.personality, m])).values()];
      const ids = (list) => list.map(Number).sort((a, b) => a - b).join();
      const combo = combos.find((c) => ids(c.groups.flatMap((g) => g.pokemon.map((m) => m.species.id))) === ids(read.map((m) => m.species)));
      if (!combo || combo.seen >= times) continue;
      combo.seen += 1;
      for (const group of combo.groups) {
        const problems = [];
        const sexes = [];
        for (const want of group.pokemon) {
          const got = read.find((m) => m.species === want.species.id);
          problems.push(...differences(want, got, rom).map((d) => `${want.species.en} ${d}`));
          sexes.push(gender(rom.species(got.species), got.personality));
        }
        failed += problems.length;
        console.log(`${game} semilla ${seed} ${group.name}: ${problems.length ? `DISTINTO · ${problems.join(' | ')}` : `coincide (${group.pokemon.length} Pokémon, sexo ${sexes.map((s) => s ?? '-').join('')})`}`);
      }
    }

    const missing = combos.filter((c) => !c.seen).flatMap((c) => c.groups.map((g) => g.name));
    if (missing.length) { failed += 1; console.log(`${game}: sin ver ${missing.join(', ')}`); }
    bad += failed;
    if (write && !failed) {
      record[game] = { contentVersion: manifest.contentVersion, romSha256: sha };
      writeFileSync(RECORD, `${JSON.stringify(record, null, 1)}\n`);
    }
  }
} finally {
  await browser.close();
  server.kill();
}
console.log(bad ? `${bad} diferencias` : 'Sin diferencias.');
process.exit(bad ? 1 : 0);
