// Equipos posibles del rival: datos generados, textos y formato Showdown (sin navegador).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { RIVAL_TEAMS } from '../runner/rival-teams-data.js';
import {
  STATS, copiedText, evsText, hiddenPowerType, ivsText, mountRivalTeams, rivalTeamsFor, showdownPaste,
} from '../runner/rival-teams.js';

const ROOT = new URL('../', import.meta.url);
const read = (path) => readFileSync(fileURLToPath(new URL(path, ROOT)), 'utf8');
const json = (path) => JSON.parse(read(path));
const mons = (game) => game.teams.flatMap((t) => t.groups.flatMap((g) => g.pokemon));
const sorted = (list) => [...list].sort((a, b) => (a > b ? 1 : -1)).join();

// --- Cuántos hay ------------------------------------------------------------------------------
const COUNTS = { dailyred: [6], dailygold: [6], dailysteven: [6, 3, 3], dailycintia: [6, 6, 6] };
assert.deepEqual(Object.keys(RIVAL_TEAMS).sort(), Object.keys(COUNTS).sort());
for (const [id, sizes] of Object.entries(COUNTS)) {
  const game = rivalTeamsFor(id);
  assert.deepEqual(game.teams.map((t) => t.groups.flatMap((g) => g.pokemon).length), sizes, id);
  assert.equal(game.gen, json(`games/${id}/game.manifest.json`).engine.gen, id);
  assert.match(game.source, /^[0-9a-f]{40}$/);
}
assert.deepEqual(rivalTeamsFor('dailysteven').teams.map((t) => t.title), ['STEVEN', 'AURA', 'BLASCO']);

// --- Variantes: las visibles del manifiesto, ni una más ---------------------------------------
for (const [id, game] of Object.entries(RIVAL_TEAMS)) {
  const variants = json(`games/${id}/game.manifest.json`).rival?.variants ?? [];
  const visible = variants.filter((v) => !v.hideOnCard);
  const groups = game.teams.flatMap((t) => t.groups);
  const inData = [...new Set(groups.map((g) => g.variant).filter(Boolean))];
  assert.equal(sorted(inData), sorted(visible.map((v) => v.id)), `${id}: variantes`);
  for (const v of visible) {
    const species = groups.filter((g) => g.variant === v.id).flatMap((g) => g.pokemon.map((m) => m.species.id));
    assert.equal(sorted(species), sorted(v.species), `${id}: especies de ${v.id}`);
  }
}

// --- Solo se enseña lo que el manifiesto deja enseñar ----------------------------------------
const UI_FILES = ['runner/rival-teams-data.js', 'runner/rival-teams.js', 'runner/index.html', 'runner/app.js'];
const sources = UI_FILES.map((path) => [path, read(path)]);
const escaped = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
let reserved = 0;
for (const id of Object.keys(RIVAL_TEAMS)) {
  const variants = json(`games/${id}/game.manifest.json`).rival?.variants ?? [];
  const names = json(`games/${id}/archive/names-es.json`);
  const shown = new Set(variants.filter((v) => !v.hideOnCard).flatMap((v) => v.species));
  for (const v of variants.filter((x) => x.hideOnCard)) {
    reserved += 1;
    const exclusive = v.species.filter((s) => !shown.has(s));
    const patterns = [
      new RegExp(`(['"\`])${escaped(v.id)}\\1`),
      ...[v.label, v.achievement?.title, v.achievement?.desc].filter(Boolean).map((t) => new RegExp(escaped(t), 'i')),
      ...exclusive.map((s) => new RegExp(`(?<![\\w#.])${s}(?![\\w.])`)),
      ...exclusive.map((s) => names.species[s]).filter(Boolean).map((n) => new RegExp(`(?<![\\p{L}])${escaped(n)}(?![\\p{L}])`, 'iu')),
    ];
    for (const [path, text] of sources) {
      assert.ok(!patterns.some((p) => p.test(text)), `${path}: contiene algo que no debe enseñarse`);
    }
    assert.ok(!mons(RIVAL_TEAMS[id]).some((m) => exclusive.includes(m.species.id)), `${id}: especie que no debe enseñarse`);
  }
}
assert.ok(reserved > 0, "no se ha comprobado nada reservado");
const keys = (value) => (value && typeof value === 'object' ? Object.entries(value).flatMap(([k, v]) => [k, ...keys(v)]) : []);
assert.ok(!keys(RIVAL_TEAMS).some((k) => /hid|ocult|secre/i.test(k)), 'campo que no debe existir');

// --- Valores legales y nombres en español -----------------------------------------------------
for (const [id, game] of Object.entries(RIVAL_TEAMS)) {
  const names = json(`games/${id}/archive/names-es.json`);
  for (const mon of mons(game)) {
    const what = `${id} ${mon.species.en}`;
    assert.equal(mon.species.es, names.species[mon.species.id], what);
    if (mon.item) assert.equal(mon.item.es, names.items[mon.item.id], `${what} objeto`);
    for (const m of mon.moves) assert.equal(m.es, names.moves[m.id], `${what} ${m.en}`);
    assert.equal(mon.moves.length, 4, what);
    assert.ok(mon.ability.es && mon.nature.es, what);
    assert.ok([null, 'M', 'F'].includes(mon.gender), what);
    assert.ok(STATS.every((k) => mon.evs[k] >= 0 && mon.evs[k] <= 255 && mon.ivs[k] >= 0 && mon.ivs[k] <= 31), what);
    assert.ok(STATS.reduce((sum, k) => sum + mon.evs[k], 0) <= 510, `${what}: EVs`);
  }
}

// --- Poder Oculto y textos --------------------------------------------------------------------
const ivs = (over = {}) => ({ hp: 31, atk: 31, def: 31, spa: 31, spd: 31, spe: 31, ...over });
assert.deepEqual(hiddenPowerType(ivs()), { en: 'Dark', es: 'SINIESTRO' });
assert.equal(hiddenPowerType(ivs({ atk: 30, def: 30 })).en, 'Ice');
assert.equal(hiddenPowerType(ivs({ atk: 30, spa: 30, spe: 30 })).en, 'Fire');
assert.equal(hiddenPowerType(ivs({ atk: 30, spa: 30 })).en, 'Grass');
assert.equal(ivsText(ivs()), '31 en todo');
assert.equal(ivsText(ivs({ atk: 0 })), 'Ataque 0 (el resto, 31)');
assert.equal(evsText({ hp: 252, atk: 0, def: 4, spa: 0, spd: 0, spe: 252 }), '252 PS · 4 Defensa · 252 Velocidad');
assert.equal(copiedText(3), 'Copiado. En Showdown, elige un formato de 3.ª generación.');

// --- Formato Showdown exacto ------------------------------------------------------------------
const expected = (path) => read(`tests/fixtures/rival-teams/${path}`).replace(/\r\n/g, '\n');
assert.equal(showdownPaste(rivalTeamsFor('dailygold').teams[0]), expected('gen3.txt'));
assert.equal(showdownPaste(rivalTeamsFor('dailycintia').teams[0]), expected('gen4.txt'));
for (const group of rivalTeamsFor('dailysteven').teams[0].groups) {
  assert.equal(showdownPaste({ groups: [group] }).trim().split('\n\n').length, 3);
}
for (const game of Object.values(RIVAL_TEAMS)) {
  for (const team of game.teams) assert.ok(!showdownPaste(team).includes('==='), team.id);
}

// --- El variocolor no sale: ni en los datos, ni en el paste, ni en pantalla ---------------------
assert.ok(!keys(RIVAL_TEAMS).includes('shiny'), 'los datos no llevan shiny');
for (const team of Object.values(RIVAL_TEAMS).flatMap((g) => g.teams)) assert.doesNotMatch(showdownPaste(team), /shiny/i, team.id);
assert.doesNotMatch(read('runner/rival-teams.js'), /shiny|variocolor/i);

// --- Juego sin datos: no se enseña nada -------------------------------------------------------
for (const id of ['otro', 'constructor', '__proto__', null]) {
  assert.equal(rivalTeamsFor(id), null);
  mountRivalTeams(new Proxy({}, { get: () => assert.fail('no debe tocar la página') }), id);
}
const details = /<details class="rival-teams"[^>]*>/.exec(read('runner/index.html'))[0];
assert.ok(details.includes('hidden') && !/\bopen\b/.test(details), 'cerrado y oculto de entrada');

// --- Teclado: con la partida abierta, las teclas del desplegable no llegan al emulador ---------
assert.match(read('runner/rival-teams.js'), /'keydown', 'keypress', 'keyup'\]\) root\.addEventListener\(type, \(e\) => e\.stopPropagation\(\)\)/);

// --- Pack nuevo: avisa (sin fallar) de que hay que repetir el contraste con la ROM -------------
for (const [id, game] of Object.entries(RIVAL_TEAMS)) {
  const { contentVersion } = json(`games/${id}/game.manifest.json`);
  if (game.verified !== contentVersion) console.warn(`AVISO ${id}: equipos contrastados con ${game.verified} y el pack es ${contentVersion}; repite gen-rival-teams y verify-rival-teams.`);
}

console.log('rival-teams: equipos, variantes, formato Showdown y textos, bien.');
