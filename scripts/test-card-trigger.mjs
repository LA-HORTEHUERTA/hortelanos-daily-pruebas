#!/usr/bin/env node
// Cuándo se abre sola la tarjeta y cuándo se repinta su botón (runner/card-trigger.js).
import assert from 'node:assert/strict';
import { createCardTrigger } from '../runner/card-trigger.js';

let passed = 0;
let failed = 0;
function test(name, fn) {
  try { fn(); passed += 1; } catch (err) { failed += 1; console.error(`  FAIL ${name}`); console.error(err); }
}

function setup({ entry = true, title = true } = {}) {
  const env = { entry, title, opened: [], refreshed: 0 };
  env.trigger = createCardTrigger({
    open: (d) => env.opened.push(d),
    hasEntry: () => env.entry,
    isTitle: () => env.title,
    refresh: () => { env.refreshed += 1; },
  });
  return env;
}
const D = '2026-12-13';

test('victoria del daily con equipo: se abre una vez al volver al título', () => {
  const env = setup();
  env.trigger.dailyWon(D);
  assert.equal(env.trigger.titleShown(D), true);
  assert.equal(env.trigger.titleShown(D), false, 'no dos veces');
  assert.deepEqual(env.opened, [D]);
});

test('sin victoria en esta sesión (recarga con la victoria ya guardada) no se abre', () => {
  const env = setup();
  assert.equal(env.trigger.titleShown(D), false);
  assert.deepEqual(env.opened, []);
});

test('fin de una práctica (Steven o Cintia) no abre la tarjeta, aunque la victoria de hoy siga sin abrir', () => {
  const env = setup({ entry: false });
  env.trigger.dailyWon(D);
  env.trigger.titleShown(D); // aún sin equipo: no se abre
  env.entry = true;
  env.trigger.practiceEnded();
  assert.equal(env.trigger.titleShown(D), false);
  assert.deepEqual(env.opened, []);
});

test('equipo que llega tarde: repinta el título (botón) y abre entonces la tarjeta', () => {
  const env = setup({ entry: false });
  env.trigger.dailyWon(D);
  assert.equal(env.trigger.titleShown(D), false, 'sin equipo aún');
  env.entry = true;
  assert.equal(env.trigger.teamSaved(D), true);
  assert.equal(env.refreshed, 1, 'el botón aparece sin recargar');
  assert.deepEqual(env.opened, [D]);
  // Otro aviso de equipo (otra lectura) repinta pero no vuelve a abrir.
  assert.equal(env.trigger.teamSaved(D), false);
  assert.equal(env.refreshed, 2);
});

test('equipo guardado en pleno combate: ni repinta ni abre hasta volver al título', () => {
  const env = setup({ title: false });
  env.trigger.dailyWon(D);
  assert.equal(env.trigger.teamSaved(D), false);
  assert.equal(env.refreshed, 0);
  env.title = true;
  assert.equal(env.trigger.titleShown(D), true);
});

test('otra fecha no abre la de hoy', () => {
  const env = setup();
  env.trigger.dailyWon('2026-12-12');
  assert.equal(env.trigger.titleShown(D), false);
});

console.log(`\n${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
