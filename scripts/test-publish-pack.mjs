// Pruebas de scripts/publish-pack.mjs (comprobaciones puras, sin red).
import assert from 'node:assert/strict';
import { namesTableFor } from '../runner/names-es.js';
import { bumpCatalogText, checkPack, compareVersions, hashFromSums, parseVersion, pickRelease } from './publish-pack.mjs';

let ok = 0;
const test = (name, fn) => { fn(); ok += 1; console.log(`  ok  ${name}`); };

const SHA = 'a'.repeat(64);
const OLD = 'b'.repeat(64);
const catalogGame = { id: 'dailysteven', contentVersion: '0.1.11', protocolId: 'dailymax-conf-v1+status-v1' };
const launcher = { version: '3.0.1', minProtocolAdapters: ['dailymax-conf-v1+status-v1', 'dailyred-conf-v2+status-v1'] };
const manifest = (over = {}) => ({ id: 'dailysteven', contentVersion: '0.1.12', protocolId: 'dailymax-conf-v1+status-v1', compat: { minLauncherVersion: '2.2.2', runnerAdapters: ['dailymax-conf-v1+status-v1'] }, ...over });
const tables = (extra = {}) => ({ battle: { [SHA]: 1 }, rival: { [SHA]: [] }, names: [{ romSha256: SHA }], ...extra });
const run = (over = {}) => checkPack({ catalogGame, launcher, currentVersion: '0.1.11', tagVersion: '0.1.12', manifest: manifest(), symbols: { romSha256: SHA }, romSha: SHA, tables: tables(), ...over });
const has = (r, re) => r.errors.some((e) => re.test(e));

test('versiones', () => {
  assert.deepEqual(parseVersion('0.1.12'), [0, 1, 12]);
  assert.equal(parseVersion('0.1'), null);
  assert.ok(compareVersions('0.1.12', '0.1.11') > 0);
  assert.ok(compareVersions('0.1.9', '0.1.10') < 0, 'numerica, no de texto');
  assert.equal(compareVersions('1.0.0', '1.0.0'), 0);
});
test('un pack correcto pasa sin errores', () => assert.deepEqual(run().errors, []));
test('contentVersion que no sube se rechaza (igual y menor)', () => {
  assert.ok(has(run({ manifest: manifest({ contentVersion: '0.1.11' }), tagVersion: '0.1.11' }), /no sube/));
  assert.ok(has(run({ manifest: manifest({ contentVersion: '0.1.10' }), tagVersion: '0.1.10' }), /no sube/));
});
test('contentVersion distinta de la etiqueta se rechaza', () => assert.ok(has(run({ tagVersion: '0.1.13' }), /no coincide con la etiqueta/)));
test('pack que exige un lanzador mas nuevo que la web se rechaza', () => {
  const r = run({ manifest: manifest({ compat: { minLauncherVersion: '3.1.0', runnerAdapters: [] } }) });
  assert.ok(has(r, /exige el lanzador 3\.1\.0 y la web es la 3\.0\.1/));
  assert.deepEqual(run({ manifest: manifest({ compat: { minLauncherVersion: '3.0.1', runnerAdapters: [] } }) }).errors, []);
});
test('protocolo o adapter que la web no tiene se rechaza', () => {
  assert.ok(has(run({ manifest: manifest({ protocolId: 'otro-v9' }) }), /protocolId/));
  assert.ok(has(run({ manifest: manifest({ compat: { minLauncherVersion: '2.2.2', runnerAdapters: ['nuevo-v2'] } }) }), /adapter "nuevo-v2"/));
});
test('la ROM tiene que estar en las tres tablas y lo dice', () => {
  const r = run({ tables: { battle: {}, rival: {}, names: [] } });
  assert.ok(has(r, /BATTLE_RESULTS_BY_ROM/) && has(r, /RIVAL_VARIANTS_BY_ROM/) && has(r, /names-es-data/));
  assert.equal(r.errors.length, 3);
});
test('el pack puede traer gBattleResults y rivalVariants en sus simbolos', () => {
  const r = run({ symbols: { romSha256: SHA, gBattleResults: 0x03005500, rivalVariants: [] }, tables: { battle: {}, rival: {}, names: [{ romSha256: SHA }] } });
  assert.deepEqual(r.errors, []);
});
test('el SHA declarado tiene que ser el de la ROM', () => {
  assert.ok(has(run({ symbols: { romSha256: OLD } }), /no es el de la ROM/));
  assert.ok(has(run({ romSha: null }), /No se pudo leer la ROM/));
});
test('familia pokefirered: solo se exige BATTLE_RESULTS_BY_ROM', () => {
  const g = { id: 'dailyred', contentVersion: '0.2.1', protocolId: 'dailyred-conf-v2+status-v1' };
  const m = manifest({ id: 'dailyred', contentVersion: '0.2.3', protocolId: g.protocolId, compat: { minLauncherVersion: '0.1.0', runnerAdapters: [g.protocolId] } });
  const base = { catalogGame: g, launcher, currentVersion: '0.2.1', tagVersion: '0.2.3', manifest: m, symbols: { romSha256: SHA }, romSha: SHA };
  assert.deepEqual(checkPack({ ...base, tables: { battle: { [SHA]: 1 }, rival: {}, names: [] } }).errors, []);
  const r = checkPack({ ...base, tables: { battle: {}, rival: {}, names: [] } });
  assert.equal(r.errors.length, 1);
  assert.match(r.errors[0], /BATTLE_RESULTS_BY_ROM/);
});
test('SHA256SUMS: formatos con espacios, asterisco y ruta', () => {
  const t = `${'c'.repeat(64)}  otro.zip\n${'D'.repeat(64)} *dailysteven-content.zip\n`;
  assert.equal(hashFromSums(t, 'dailysteven-content.zip'), 'd'.repeat(64));
  assert.equal(hashFromSums(`${'e'.repeat(64)}  dist/content/x.zip`, 'x.zip'), 'e'.repeat(64));
  assert.equal(hashFromSums(t, 'no-esta.zip'), null);
});
test('release: ignora borradores y etiquetas ajenas, elige la version mas alta', () => {
  const rel = [
    { tag_name: 'content-v0.1.10', draft: true }, { tag_name: 'content-v0.1.12', draft: false },
    { tag_name: 'content-v0.1.9', draft: false }, { tag_name: 'launcher-v9.0.0', draft: false }, { tag_name: 'content-vX', draft: false },
  ];
  assert.equal(pickRelease(rel, 'content-v').version, '0.1.12');
  assert.equal(pickRelease([{ tag_name: 'content-v1.0.0', draft: true }], 'content-v'), null);
});
test('catalogo: solo cambia la version del juego pedido y deja el resto igual', () => {
  const text = '{\n "games": [\n  {\n   "id": "dailygold",\n   "contentVersion": "0.1.17",\n   "blurb": "a\\u00f1o"\n  },\n  {\n   "id": "dailyred",\n   "contentVersion": "0.2.1"\n  }\n ]\n}\n';
  const out = bumpCatalogText(text, 'dailyred', '0.2.3');
  assert.equal(out, text.replace('"0.2.1"', '"0.2.3"'));
  assert.ok(out.includes('"0.1.17"') && out.includes('a\\u00f1o'));
  assert.throws(() => bumpCatalogText(text, 'noexiste', '1.0.0'));
});
test('nombres: vale un alias SAME_TEXT_AS (hasNames), igual que el lanzador', () => {
  const hasNames = (romSha256) => Boolean(namesTableFor({ reader: 'steven-archive', romSha256 }));
  // Steven 0.1.12 y Cintia 0.1.4: sin tabla propia, pero con el texto de la version anterior.
  for (const rom of ['d408efbfa90fd68a34fdfec50340f053c80b4b6b028e59baecb3e7149b6dfde8', '27cc28a775eefd7ead2a8d6b0611f461051aeb00edb4df9d40536e16b4ba78c3']) {
    assert.ok(hasNames(rom), rom);
    const r = run({ romSha: rom, symbols: { romSha256: rom }, tables: { battle: { [rom]: 1 }, rival: { [rom]: [] }, names: [], hasNames } });
    assert.ok(!has(r, /tabla de nombres/), 'no debe pedir tabla de nombres');
  }
  assert.ok(!hasNames('0'.repeat(64)));
  const r = run({ tables: { battle: { [SHA]: 1 }, rival: { [SHA]: [] }, names: [], hasNames } });
  assert.ok(has(r, /tabla de nombres/), 'una ROM desconocida sigue pidiendo la tabla');
});
console.log(`\n${ok} pruebas ok`);
