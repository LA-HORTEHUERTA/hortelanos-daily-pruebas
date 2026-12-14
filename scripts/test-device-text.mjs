import assert from 'node:assert/strict';
import { deviceText } from '../shell/device-text.js';

let ok = 0;
function test(name, fn) { fn(); ok += 1; console.log(`  ok  ${name}`); }

test('en escritorio el texto queda idéntico', () => {
  const t = 'Guardado en este PC. Pásalo a otro PC; el otro PC lo verá.';
  assert.equal(deviceText(t, false), t);
});
test('en táctil «PC» pasa a «dispositivo» con su artículo masculino intacto', () => {
  assert.equal(deviceText('Guardado en este PC', true), 'Guardado en este dispositivo');
  assert.equal(deviceText('Pásalo a otro PC con un archivo', true), 'Pásalo a otro dispositivo con un archivo');
  assert.equal(deviceText('en el otro PC contaría como derrota', true), 'en el otro dispositivo contaría como derrota');
  assert.equal(deviceText('Este PC: Victoria · se queda el de este PC', true), 'Este dispositivo: Victoria · se queda el de este dispositivo');
});
test('solo cambia la palabra entera «PC»', () => {
  assert.equal(deviceText('PCs, OPC y PCB no cambian', true), 'PCs, OPC y PCB no cambian');
  assert.equal(deviceText('Instagram @pc_user', true), 'Instagram @pc_user');
});
test('textos sin PC y valores raros no se rompen', () => {
  assert.equal(deviceText('Nada cambia en este juego.', true), 'Nada cambia en este juego.');
  assert.equal(deviceText('', true), '');
  assert.equal(deviceText(undefined, false), undefined);
});
console.log(`device-text: ${ok} ok, 0 fallos`);
