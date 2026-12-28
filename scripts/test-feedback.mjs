// Buzón: texto exacto de fallos y sugerencias, sin identificadores, y copia con sus alternativas.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { feedbackMessage, browserLabel, copyText, FEEDBACK_MAX, COPIED_TEXT } from '../shell/feedback.js';

let ok = 0;
async function test(name, fn) { await fn(); ok += 1; console.log(`  ok  ${name}`); }

const ANDROID = 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36';
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.1 Safari/605.1.15';
const EDGE = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36 Edg/120.0.0.0';
const base = { text: '  Se corta el sonido  ', version: '3.2.0', desktop: false, browser: browserLabel(ANDROID), date: new Date(2026, 11, 8, 9, 5) };

await test('fallo: texto, versión, web, navegador y fecha', () => {
  assert.equal(feedbackMessage({ ...base, kind: 'bug' }), [
    "[FALLO] Hortelano's Daily", 'Se corta el sonido', '',
    'Versión: 3.2.0', 'Desde: web', 'Navegador: Chrome 120 · Android', 'Fecha: 08/12/2026 09:05',
  ].join('\n'));
});
await test('fallo en escritorio, y sin versión conocida', () => {
  const msg = feedbackMessage({ ...base, kind: 'bug', desktop: true, version: null });
  assert.match(msg, /^Desde: escritorio$/m);
  assert.match(msg, /^Versión: desconocida$/m);
});
await test('sugerencia: solo el texto, sin datos técnicos', () => {
  assert.equal(feedbackMessage({ ...base, kind: 'idea' }), "[SUGERENCIA] Hortelano's Daily\nSe corta el sonido");
});
await test('navegador: nombre y versión, sin el modelo del móvil', () => {
  assert.equal(browserLabel(IPHONE), 'Safari 17 · iOS');
  assert.equal(browserLabel(MAC), 'Safari 17 · macOS');
  assert.equal(browserLabel(MAC, { maxTouchPoints: 5 }), 'Safari 17 · iOS');
  assert.equal(browserLabel(EDGE), 'Edge 120 · Windows');
  assert.equal(browserLabel(`${ANDROID} Instagram 300.0`), 'Navegador de Instagram · Android');
  assert.equal(browserLabel(''), 'desconocido');
  assert.ok(!browserLabel(ANDROID).includes('Pixel'));
});
await test('el mensaje más largo cabe en un mensaje de Instagram (1000)', () => {
  const msg = feedbackMessage({ ...base, kind: 'bug', text: 'x'.repeat(5000) });
  assert.ok(msg.length <= 1000 && msg.includes('x'.repeat(FEEDBACK_MAX)), String(msg.length));
});
await test('el buzón no lee el identificador del dispositivo, el @ ni el almacenamiento', () => {
  for (const file of ['shell/feedback.js', 'shell/feedback-ui.js']) {
    const src = readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
    assert.ok(!/localStorage|sessionStorage|deviceId|loadInstagram|playerId/.test(src), file);
  }
});
await test('copiar: portapapeles, método antiguo si falla y false si no hay manera', async () => {
  const copied = [];
  assert.equal(await copyText('a', { clipboard: { writeText: async (t) => { copied.push(t); } }, legacyCopy: () => assert.fail('no hace falta') }), true);
  assert.deepEqual(copied, ['a']);
  const denied = { writeText: async () => { throw new Error('NotAllowedError'); } };
  assert.equal(await copyText('a', { clipboard: denied, legacyCopy: () => true }), true);
  assert.equal(await copyText('a', { clipboard: denied, legacyCopy: () => false }), false);
  assert.equal(await copyText('a', { legacyCopy: () => { throw new Error(); } }), false);
  assert.equal(await copyText('a'), false);
});
await test('aviso tras copiar, tal cual', () => assert.equal(COPIED_TEXT, 'Mensaje copiado. Pégalo en el chat'));

console.log(`feedback: ${ok} ok`);
