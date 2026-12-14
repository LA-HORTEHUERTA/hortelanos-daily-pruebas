#!/usr/bin/env node
// Aviso de lentitud: cuándo se dispara y cuándo no (runner/slow-monitor.js).
import assert from 'node:assert/strict';
import { createSlowMonitor } from '../runner/slow-monitor.js';

let passed = 0;
let failed = 0;
function test(name, fn) {
  try { fn(); passed += 1; } catch (err) { failed += 1; console.error(`  FAIL ${name}`); console.error(err); }
}

/** Simula `seconds` segundos a `fps` fotogramas/s a partir de t0; devuelve [disparos, tFinal]. */
function run(monitor, t0, seconds, fps) {
  let fires = 0;
  let t = t0;
  const step = 1000 / fps;
  const end = t0 + seconds * 1000;
  while (t < end) {
    if (monitor.tick(t)) fires += 1;
    t += step;
  }
  return [fires, t];
}

test('a 60 fps nunca avisa', () => {
  const [fires] = run(createSlowMonitor(), 0, 60, 60);
  assert.equal(fires, 0);
});

test('a 30 fps (ahorro de batería) avisa una sola vez', () => {
  const [fires] = run(createSlowMonitor(), 0, 60, 30);
  assert.equal(fires, 1);
});

test('no avisa durante el arranque (warmup)', () => {
  const [fires] = run(createSlowMonitor(), 0, 5, 20);
  assert.equal(fires, 0);
});

test('una caída corta no avisa', () => {
  const m = createSlowMonitor();
  let [fires, t] = run(m, 0, 10, 60);
  let f2;
  [f2, t] = run(m, t, 3, 20);
  fires += f2;
  [f2, t] = run(m, t, 10, 60);
  fires += f2;
  assert.equal(fires, 0);
});

test('tras avisar no vuelve a avisar', () => {
  const m = createSlowMonitor();
  const [first, t] = run(m, 0, 30, 25);
  const [second] = run(m, t, 60, 25);
  assert.equal(first, 1);
  assert.equal(second, 0);
});

test('reset reinicia la medición (pestaña oculta)', () => {
  const m = createSlowMonitor();
  let [fires, t] = run(m, 0, 9, 25); // casi: 4 ventanas lentas tras el warmup
  m.reset();
  let f2;
  [f2, t] = run(m, t + 60000, 9, 25); // otra vez sin llegar al límite
  fires += f2;
  assert.equal(fires, 0);
});

console.log(`slow-monitor: ${passed} ok, ${failed} fallos`);
process.exit(failed ? 1 : 0);
