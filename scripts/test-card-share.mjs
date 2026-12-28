// Compartir la tarjeta: disponible, no disponible, cancelado y con error; y el texto sin variantes.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { shareText, prepareShare, pressShare, SHARE_FAILED, SHARE_URL } from '../runner/card-share.js';

let ok = 0;
async function test(name, fn) { await fn(); ok += 1; console.log(`  ok  ${name}`); }

const canvas = { toBlob: (cb, type) => cb(new Blob(['png'], { type })) };
const details = { filename: 'hortelanos-daily-dailyred-2026-12-12.png', text: shareText({ boss: 'RED', name: 'Daily Red' }) };
const named = (name) => Object.assign(new Error(name), { name });
function ui() {
  const calls = { focus: 0 };
  return { calls, button: { disabled: false }, saveButton: { focus: () => { calls.focus += 1; } }, status: { textContent: 'antes' } };
}

await test('texto: rival y daily con su nombre base, y el enlace', () => {
  assert.equal(details.text, `He ganado a Red en el Daily Red. ¿Puedes tú?\n${SHARE_URL}`);
  assert.equal(SHARE_URL, 'https://elhortelanoo.github.io/hortelanos-daily/');
});
await test('texto: en modo llorón lo dice; en daily no cambia', () => {
  const win = { boss: 'STEVEN', name: 'Daily Steven' };
  assert.equal(shareText({ ...win, mode: 'lloron' }), `He ganado a Steven en el modo llorón del Daily Steven. ¿Puedes tú?\n${SHARE_URL}`);
  assert.equal(shareText({ ...win, mode: 'daily' }), `He ganado a Steven en el Daily Steven. ¿Puedes tú?\n${SHARE_URL}`);
  assert.equal(shareText(win), shareText({ ...win, mode: 'daily' }));
  // La tarjeta del combate pasa el modo de la victoria (el Hall of Fame solo tiene victorias de daily).
  assert.match(readFileSync(new URL('../runner/app.js', import.meta.url), 'utf8'), /shareText\(\{[^}]*mode: entry\.mode \}\)/);
});
await test('texto: ninguna pantalla le pasa la variante del día', () => {
  for (const file of ['runner/app.js', 'shell/hall-of-fame-ui.js']) {
    const src = readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
    const args = /text: shareText\(\{([^}]*)\}\)/.exec(src)?.[1];
    assert.ok(args, file);
    assert.ok(!/rival|variant|entry/i.test(args.replace('mode: entry.mode', '')), `${file}: ${args}`);
  }
});
await test('disponible: el PNG va como archivo y el menú se abre en la misma pulsación', async () => {
  const shared = [];
  const nav = { canShare: (d) => d.files?.length === 1, share: async (d) => { shared.push(d); } };
  const data = await prepareShare(canvas, details, nav);
  assert.equal(data.files[0].name, details.filename);
  assert.equal(data.files[0].type, 'image/png');
  assert.equal(data.text, details.text);
  const u = ui();
  const pressed = pressShare({ data, ...u }, nav);
  assert.equal(shared.length, 1, 'share() se llama sin esperar a nada');
  assert.equal(u.button.disabled, true);
  assert.equal(await pressShare({ data, ...u }, nav), null, 'una segunda pulsación no abre otro menú');
  assert.equal(await pressed, 'shared');
  assert.equal(shared.length, 1);
  assert.equal(u.button.disabled, false);
  assert.equal(u.status.textContent, '');
});
await test('no disponible: sin API, sin archivos o si canShare o el PNG fallan, no hay botón', async () => {
  const share = async () => {};
  assert.equal(await prepareShare(canvas, details, {}), null);
  assert.equal(await prepareShare(canvas, details, { share }), null);
  assert.equal(await prepareShare(canvas, details, { share, canShare: () => false }), null);
  assert.equal(await prepareShare(canvas, details, { share, canShare: () => { throw new TypeError(); } }), null);
  assert.equal(await prepareShare({ toBlob: (cb) => cb(null) }, details, { share, canShare: () => true }), null);
});
await test('cancelado: ni aviso ni cambio de foco', async () => {
  const u = ui();
  assert.equal(await pressShare({ data: {}, ...u }, { share: async () => { throw named('AbortError'); } }), 'cancelled');
  assert.equal(u.status.textContent, '');
  assert.equal(u.calls.focus, 0);
  assert.equal(u.button.disabled, false);
});
await test('error: ofrece guardar y lleva el foco a GUARDAR PNG', async () => {
  for (const share of [async () => { throw named('NotAllowedError'); }, () => { throw named('TypeError'); }]) {
    const u = ui();
    assert.equal(await pressShare({ data: {}, ...u }, { share }), 'failed');
    assert.equal(u.status.textContent, SHARE_FAILED);
    assert.match(SHARE_FAILED, /GUARDAR PNG/);
    assert.equal(u.calls.focus, 1);
    assert.equal(u.button.disabled, false);
  }
});

console.log(`card-share: ${ok} ok`);
