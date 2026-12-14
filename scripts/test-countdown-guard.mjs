#!/usr/bin/env node
// El temporizador del título no repinta antes de que el arranque haya cargado stats y manifiesto.
import assert from 'node:assert/strict';
import { countdownReady } from '../runner/countdown-guard.js';

let passed = 0;
let failed = 0;
function test(name, fn) {
  try { fn(); passed += 1; } catch (err) { failed += 1; console.error(`  FAIL ${name}`); console.error(err); }
}

const stats = { lastPlayed: null, wins: 0, losses: 0 };
const manifest = { client: { bossLabel: 'RED' } };

test('arranque sin stats ni manifiesto: no repinta (antes lanzaba TypeError)', () => {
  assert.equal(countdownReady({ state: 'title', stats: null, manifest: null }), false);
});
test('con manifiesto pero sin stats: no repinta', () => {
  assert.equal(countdownReady({ state: 'title', stats: null, manifest }), false);
});
test('con stats pero sin manifiesto: no repinta', () => {
  assert.equal(countdownReady({ state: 'title', stats, manifest: null }), false);
});
test('jugador nuevo (stats vacías pero cargadas): repinta en el título', () => {
  assert.equal(countdownReady({ state: 'title', stats, manifest }), true);
});
test('fuera del título no repinta', () => {
  for (const state of ['loading', 'playing', 'error']) {
    assert.equal(countdownReady({ state, stats, manifest }), false);
  }
});

console.log(`countdown-guard: ${passed} ok, ${failed} fallos`);
process.exit(failed ? 1 : 0);
