#!/usr/bin/env node
// Salir con combate en marcha (runner/exit-guard.js): cuándo avisa y cómo reacciona el botón atrás.
import assert from 'node:assert/strict';
import { battleInProgress, createExitGuard } from '../runner/exit-guard.js';

let passed = 0;
let failed = 0;
function test(name, fn) {
  try { fn(); passed += 1; } catch (err) { failed += 1; console.error(`  FAIL ${name}`); console.error(err); }
}

const base = { touch: true, state: 'playing', practice: null, battleSeen: true, hasResult: null };

test('combate diario en marcha en táctil: sí', () => {
  assert.equal(battleInProgress(base), true);
});
test('en escritorio (sin táctil) nunca avisa', () => {
  assert.equal(battleInProgress({ ...base, touch: false }), false);
});
test('sin combate empezado (menús del juego): no avisa', () => {
  assert.equal(battleInProgress({ ...base, battleSeen: false }), false);
});
test('práctica o archivo (hay semilla de práctica): no avisa', () => {
  assert.equal(battleInProgress({ ...base, practice: 12345 }), false);
});
test('combate ya resuelto: no avisa', () => {
  assert.equal(battleInProgress({ ...base, hasResult: 'won' }), false);
});
test('fuera de «playing»: no avisa', () => {
  for (const state of ['title', 'loading', 'error']) assert.equal(battleInProgress({ ...base, state }), false);
});

function setup(initial = true) {
  const env = { inProgress: initial, pushes: 0, backs: 0, dialogs: 0 };
  env.guard = createExitGuard({
    history: { pushState: () => { env.pushes += 1; }, back: () => { env.backs += 1; } },
    isInProgress: () => env.inProgress,
    openDialog: () => { env.dialogs += 1; },
  });
  return env;
}

test('arm apila una sola entrada aunque se llame varias veces', () => {
  const e = setup();
  e.guard.arm(); e.guard.arm(); e.guard.arm();
  assert.equal(e.pushes, 1);
});
test('arm con force (al pulsar Jugar) apila aunque aún no haya combate', () => {
  const e = setup(false);
  assert.equal(e.guard.arm({ force: true }), true);
  assert.equal(e.guard.arm({ force: true }), false);
  assert.equal(e.pushes, 1);
  // sin combate, atrás deja seguir hacia atrás sin diálogo
  assert.equal(e.guard.onPopState(), 'leave');
  assert.equal(e.backs, 1);
  assert.equal(e.dialogs, 0);
});
test('arm no hace nada si no hay combate en marcha', () => {
  const e = setup(false);
  assert.equal(e.guard.arm(), false);
  assert.equal(e.pushes, 0);
});
test('atrás con combate en marcha: se queda, vuelve a apilar y abre el diálogo', () => {
  const e = setup();
  e.guard.arm();
  assert.equal(e.guard.onPopState(), 'stay');
  assert.equal(e.dialogs, 1);
  assert.equal(e.pushes, 2);
  assert.equal(e.backs, 0);
  // y vuelve a proteger en el siguiente atrás
  assert.equal(e.guard.onPopState(), 'stay');
  assert.equal(e.dialogs, 2);
});
test('atrás tras acabar el combate: deja seguir hacia atrás sin diálogo', () => {
  const e = setup();
  e.guard.arm();
  e.inProgress = false;
  assert.equal(e.guard.onPopState(), 'leave');
  assert.equal(e.backs, 1);
  assert.equal(e.dialogs, 0);
});
test('popstate sin entrada apilada por nosotros se ignora', () => {
  const e = setup();
  assert.equal(e.guard.onPopState(), 'ignore');
  assert.equal(e.backs, 0);
  assert.equal(e.dialogs, 0);
});
test('enlace del menú: con combate abre el diálogo; sin combate deja navegar', () => {
  const e = setup();
  assert.equal(e.guard.interceptLink(), true);
  assert.equal(e.dialogs, 1);
  e.inProgress = false;
  assert.equal(e.guard.interceptLink(), false);
  assert.equal(e.dialogs, 1);
});

console.log(`exit-guard: ${passed} ok, ${failed} fallos`);
process.exit(failed ? 1 : 0);
