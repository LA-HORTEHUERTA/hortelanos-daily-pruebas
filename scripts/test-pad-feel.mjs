import assert from 'node:assert/strict';
import { createHaptics, directionPressed, TAP_MS } from '../runner/pad-feel.js';

let ok = 0;
function test(name, fn) { fn(); ok += 1; console.log(`  ok  ${name}`); }

test('vibra ~10 ms si el navegador tiene vibrate', () => {
  const calls = [];
  const h = createHaptics({ vibrate: (ms) => { calls.push(ms); return true; } });
  assert.equal(h.supported, true);
  assert.equal(h.tap(), true);
  assert.deepEqual(calls, [TAP_MS]);
  assert.equal(TAP_MS, 10);
});
test('sin navigator.vibrate (iPhone) no hace nada y no falla', () => {
  assert.equal(createHaptics({}).tap(), false);
  assert.equal(createHaptics({ vibrate: 'no' }).supported, false);
  assert.equal(createHaptics(null).tap(), false);
  assert.equal(createHaptics(undefined, 10).supported, typeof globalThis.navigator?.vibrate === 'function');
});
test('si vibrate lanza o devuelve false, el mando sigue funcionando', () => {
  assert.equal(createHaptics({ vibrate: () => { throw new Error('bloqueado'); } }).tap(), false);
  assert.equal(createHaptics({ vibrate: () => false }).tap(), false);
});
test('cruceta: vibra al pulsar una dirección y al cambiar sin soltar', () => {
  assert.equal(directionPressed(null, 'right'), true);
  assert.equal(directionPressed('right', 'up'), true);
  assert.equal(directionPressed('up', 'left'), true);
});
test('cruceta: no vibra al seguir en la misma, al soltar ni en la zona muerta', () => {
  assert.equal(directionPressed('right', 'right'), false);
  assert.equal(directionPressed('right', null), false);
  assert.equal(directionPressed(null, null), false);
  assert.equal(directionPressed(null, undefined), false);
});
test('arrastre de la cruceta: solo vibra en cada cambio de dirección', () => {
  const path = [null, 'right', 'right', 'down', 'down', null, 'left', 'left', null];
  let prev = null; let buzzes = 0;
  for (const next of path) { if (directionPressed(prev, next)) buzzes += 1; prev = next; }
  assert.equal(buzzes, 3); // right, down, left
});
console.log(`pad-feel: ${ok} ok, 0 fallos`);
