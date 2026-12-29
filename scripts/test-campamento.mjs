// Fondo «Campamento» (runner/campamento.js) con un DOM de mentira: se para del todo al jugar, respeta
// «reducir movimiento», y un daily sin entrenador o un archivo que falta no lo rompen.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const timers = new Set();
let nextTimer = 1;
let reduced = false;
let missing = () => false;
const drawn = [];
const context = () => new Proxy({}, {
  get: (o, k) => o[k] ?? (/Gradient$/.test(String(k)) ? () => ({ addColorStop() {} }) : (...args) => { if (k === 'drawImage') drawn.push(args[0]?.src); }),
  set: (o, k, v) => { o[k] = v; return true; },
});
const canvas = () => ({ style: {}, width: 0, height: 0, getContext: context, parentNode: { offsetWidth: 1440, offsetHeight: 900 } });
const listeners = {};
Object.assign(globalThis, {
  window: globalThis,
  document: { hidden: false, createElement: canvas, addEventListener: (n, f) => { listeners[n] = f; }, removeEventListener: (n) => { delete listeners[n]; } },
  localStorage: { getItem: () => null, setItem() {} },
  matchMedia: () => ({ get matches() { return reduced; }, addEventListener() {} }),
  ResizeObserver: undefined,
  Image: class { set src(v) { this._src = v; this.width = this.height = 64; queueMicrotask(() => (missing(v) ? this.onerror() : this.onload())); } get src() { return this._src; } },
  setInterval: (fn) => { const id = nextTimer++; timers.add(id); setInterval.last = fn; return id; },
  clearInterval: (id) => timers.delete(id),
});

const { CAMP_LAYERS, campRival, crearCampamento } = await import('../runner/campamento.js');
const settle = () => new Promise((r) => setTimeout(r, 5));
const open = async (game) => { timers.clear(); drawn.length = 0; const c = crearCampamento(canvas(), { ...CAMP_LAYERS, rival: campRival(game), ritmo: 25 }); await settle(); return c; };

for (const id of ['dailycintia', 'dailyred', 'dailygold', 'dailysteven']) assert.ok(existsSync(fileURLToPath(campRival(id))), id);
for (const url of Object.values(CAMP_LAYERS)) assert.ok(existsSync(fileURLToPath(url)), url);

{ // jugando no queda ningún temporizador; al volver, uno solo
  const camp = await open('dailycintia');
  assert.equal(timers.size, 1);
  for (let i = 0; i < 2000; i++) setInterval.last();
  camp.pausa(true); camp.pausa(true);
  assert.equal(timers.size, 0, 'parado del todo');
  document.hidden = true; listeners.visibilitychange(); document.hidden = false; listeners.visibilitychange();
  assert.equal(timers.size, 0, 'volver a la pestaña no lo reanuda jugando');
  camp.pausa(false); camp.pausa(false);
  assert.equal(timers.size, 1);
  document.hidden = true; listeners.visibilitychange();
  assert.equal(timers.size, 0, 'pestaña oculta');
  document.hidden = false; camp.parar();
  assert.equal(timers.size, 0);
}
{ // si se pulsa «Jugar» antes de que carguen las imágenes, tampoco arranca
  timers.clear();
  const camp = crearCampamento(canvas(), { ...CAMP_LAYERS, rival: campRival('dailyred'), ritmo: 25 });
  camp.pausa(true); await settle();
  assert.equal(timers.size, 0);
}
{ // reducir movimiento: se pinta, quieto
  reduced = true; await open('dailygold');
  assert.equal(timers.size, 0); assert.ok(drawn.length); reduced = false;
}
{ // daily nuevo sin entrenador, y archivos que no llegan
  assert.equal(campRival('dailynuevo'), null); assert.equal(campRival('constructor'), null); assert.equal(campRival(null), null);
  await open('dailynuevo'); assert.equal(timers.size, 1); assert.ok(!drawn.some((s) => /rival/.test(s ?? '')));
  missing = () => true; await open('dailyred'); setInterval.last(); missing = () => false;
}
{ // la app lo trata como un adorno, y lo pausa con cada cambio de estado
  const app = readFileSync(new URL('../runner/app.js', import.meta.url), 'utf8');
  assert.match(app, /try \{\s*camp = crearCampamento\(/);
  assert.match(app, /const still = gameRunning\(\) \|\| landscapeQuery\.matches;/);
  assert.match(app, /function setState\(state\) \{[^}]*updateCamp\(\);/);
}
console.log('campamento: ok');
