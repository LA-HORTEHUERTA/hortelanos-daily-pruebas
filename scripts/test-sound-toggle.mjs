import assert from 'node:assert/strict';
import { toggleMute, rememberVolume, createLongPress, initialVolume, DEFAULT_VOLUME, LONG_PRESS_MS } from '../runner/sound-toggle.js';

let ok = 0;
function test(name, fn) { fn(); ok += 1; console.log(`  ok  ${name}`); }

test('con sonido, un toque lo silencia y recuerda el volumen', () => {
  assert.deepEqual(toggleMute(60, 25), { volume: 0, lastVolume: 60 });
});
test('en silencio, un toque devuelve el volumen de antes', () => {
  assert.deepEqual(toggleMute(0, 60), { volume: 60, lastVolume: 60 });
});
test('silenciar y reactivar dos veces deja el mismo volumen', () => {
  let s = { volume: 37, lastVolume: 37 };
  for (let i = 0; i < 2; i++) { s = toggleMute(s.volume, s.lastVolume); s = toggleMute(s.volume, s.lastVolume); }
  assert.equal(s.volume, 37);
});
test('si no hay volumen anterior (empezó en silencio) usa el de por defecto', () => {
  assert.equal(toggleMute(0, 0).volume, DEFAULT_VOLUME);
  assert.equal(toggleMute(0, undefined).volume, DEFAULT_VOLUME);
  assert.equal(DEFAULT_VOLUME, 25);
});
test('el deslizador a 0 no borra el último volumen; a otro valor lo actualiza', () => {
  assert.equal(rememberVolume(0, 40), 40);
  assert.equal(rememberVolume(70, 40), 70);
  assert.deepEqual(toggleMute(0, rememberVolume(0, 40)), { volume: 40, lastVolume: 40 });
});

test('arranque: sin nada guardado es 25 (no 0, como daba Number(null))', () => {
  assert.equal(initialVolume(null, null), 25);
  assert.equal(initialVolume(undefined, null), 25);
  assert.equal(initialVolume('', null), 25);
  assert.equal(initialVolume(null, '0'), 25);
});
test('arranque: silenciado marcado y sin volumen guardado es 0', () => {
  assert.equal(initialVolume(null, '1'), 0);
});
test('arranque: un volumen guardado es el que vale, incluido 0 elegido por el jugador', () => {
  assert.equal(initialVolume('60', null), 60);
  assert.equal(initialVolume('100', '0'), 100);
  assert.equal(initialVolume('0', null), 0);
  assert.equal(initialVolume('0', '0'), 0);
  assert.equal(initialVolume('37', '1'), 37);
});
test('arranque: un valor guardado roto o fuera de rango se ignora', () => {
  assert.equal(initialVolume('abc', null), 25);
  assert.equal(initialVolume('150', null), 25);
  assert.equal(initialVolume('-3', '1'), 0);
});
test('el jugador pone 0 con el deslizador o el icono: al recargar en la misma sesión sigue en 0', () => {
  // lo que guarda commitVolume: volumen y marca de silenciado
  const store = {};
  const commit = (v) => { store.vol = String(v); store.muted = v <= 0 ? '1' : '0'; };
  commit(0);
  assert.equal(initialVolume(store.vol, store.muted), 0);
  commit(toggleMute(0, 40).volume);
  assert.equal(initialVolume(store.vol, store.muted), 40);
});

// Reloj falso para la pulsación larga
function fakeClock() {
  let now = 0; let next = 1; const jobs = new Map();
  return {
    schedule(fn, ms) { const id = next++; jobs.set(id, { at: now + ms, fn }); return id; },
    cancel(id) { jobs.delete(id); },
    tick(ms) {
      now += ms;
      for (const [id, j] of [...jobs]) if (j.at <= now) { jobs.delete(id); j.fn(); }
    },
    pending: () => jobs.size,
  };
}

test('pulsación larga: avisa al pasar el tiempo y el click posterior se ignora una vez', () => {
  const c = fakeClock(); let longs = 0;
  const g = createLongPress({ onLong: () => { longs += 1; }, schedule: c.schedule, cancel: c.cancel });
  g.start();
  c.tick(LONG_PRESS_MS - 1);
  assert.equal(longs, 0);
  c.tick(1);
  assert.equal(longs, 1);
  g.end();
  assert.equal(g.consume(), true);
  assert.equal(g.consume(), false);
});
test('toque corto: no hay pulsación larga y el click cuenta', () => {
  const c = fakeClock(); let longs = 0;
  const g = createLongPress({ onLong: () => { longs += 1; }, schedule: c.schedule, cancel: c.cancel });
  g.start();
  c.tick(120);
  g.end();
  c.tick(2000);
  assert.equal(longs, 0);
  assert.equal(g.consume(), false);
  assert.equal(c.pending(), 0);
});
test('apoyar de nuevo reinicia: una larga no contagia al toque siguiente', () => {
  const c = fakeClock(); let longs = 0;
  const g = createLongPress({ onLong: () => { longs += 1; }, schedule: c.schedule, cancel: c.cancel });
  g.start(); c.tick(LONG_PRESS_MS); g.end();       // larga, y su click no se consume (p. ej. no llegó)
  g.start(); c.tick(100); g.end();                  // toque corto
  assert.equal(g.consume(), false);
  assert.equal(longs, 1);
});
console.log(`sound-toggle: ${ok} ok, 0 fallos`);
