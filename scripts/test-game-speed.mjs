import assert from 'node:assert/strict';
import {
  SPEED_KEY, SPEED_CONFIG, POLL_MS, loadSpeed, saveSpeed, createSpeedControl, createSpeedWatchdog, isFastForwarding,
} from '../runner/game-speed.js';

let ok = 0;
function test(name, fn) { fn(); ok += 1; console.log(`  ok  ${name}`); }

function memory(initial = {}) {
  const data = { ...initial };
  return { data, getItem: (k) => data[k] ?? null, setItem: (k, v) => { data[k] = String(v); } };
}

test('sin nada guardado o con un valor roto es x1', () => {
  assert.equal(loadSpeed(memory()), 'x1');
  for (const bad of ['', 'x3', '2', 'true', 'X2']) assert.equal(loadSpeed(memory({ [SPEED_KEY]: bad })), 'x1');
});
test('guarda y recupera la elección en hortelano:speed', () => {
  const store = memory();
  saveSpeed('x2', store);
  assert.equal(store.data['hortelano:speed'], 'x2');
  assert.equal(loadSpeed(store), 'x2');
  saveSpeed('x1', store);
  assert.equal(loadSpeed(store), 'x1');
  saveSpeed('cualquier cosa', store);
  assert.equal(store.data['hortelano:speed'], 'x1');
});
test('sin almacenamiento no lanza y es x1', () => {
  const broken = { getItem() { throw new Error('no'); }, setItem() { throw new Error('no'); } };
  assert.equal(loadSpeed(broken), 'x1');
  assert.doesNotThrow(() => saveSpeed('x2', broken));
  assert.equal(loadSpeed(), 'x1'); // en Node no hay localStorage utilizable
  assert.doesNotThrow(() => saveSpeed('x2'));
});
test('opciones de RetroArch y sondeo al doble a x2', () => {
  assert.equal(SPEED_CONFIG.fastforward_ratio, '2.000000');
  assert.equal(SPEED_CONFIG.audio_fastforward_speedup, 'true');
  assert.equal(SPEED_CONFIG.notification_show_fast_forward, 'false');
  assert.equal(POLL_MS.x1, 500);
  assert.equal(POLL_MS.x2, 250);
});

// Reloj y emulador falsos para el interruptor
function rig({ read = () => null } = {}) {
  let now = 1000; let next = 1; const jobs = new Map();
  const control = createSpeedControl({
    gapMs: 250,
    read,
    now: () => now,
    schedule: (fn, ms) => { const id = next++; jobs.set(id, { at: now + ms, fn }); return id; },
    cancel: (id) => jobs.delete(id),
  });
  const emulator = () => ({ sent: [], fast: false, sendCommand(c) { this.sent.push(c); this.fast = !this.fast; } });
  const tick = (ms) => {
    now += ms;
    for (const [id, j] of [...jobs]) if (j.at <= now) { jobs.delete(id); j.fn(); }
  };
  return { control, emulator, tick };
}

test('cada emulador nuevo empieza en x1 y solo se envía al cambiar', () => {
  const { control, emulator, tick } = rig();
  const a = emulator();
  control.attach(a);
  control.set(false);
  assert.equal(a.sent.length, 0);
  control.set(true);
  control.set(true);
  assert.deepEqual(a.sent, ['FAST_FORWARD']);
  tick(1000);
  const b = emulator();
  control.attach(b);
  assert.equal(control.fast, false);
  control.set(true);
  assert.equal(b.fast, true);
  assert.equal(a.sent.length, 1);
});
test('a x1 sin haber acelerado no se envía nada, aunque el bucle ya sea rápido', () => {
  const { control, emulator, tick } = rig({ read: () => true });
  const a = emulator();
  control.attach(a);
  control.set(false);
  tick(5000);
  assert.deepEqual(a.sent, []);
});
test('sin emulador no hace nada', () => {
  const { control } = rig();
  assert.doesNotThrow(() => control.set(true));
  assert.equal(control.fast, false);
});
test('toques seguidos: no salen dos órdenes juntas y el estado final es el último pedido', () => {
  const { control, emulator, tick } = rig();
  const emu = emulator();
  control.attach(emu);
  control.set(true);
  control.set(false);
  control.set(true);
  control.set(false);
  assert.equal(emu.sent.length, 1);
  tick(249);
  assert.equal(emu.sent.length, 1);
  tick(1);
  assert.equal(emu.sent.length, 2);
  assert.equal(emu.fast, false);
  // ida y vuelta dentro del hueco: no se envía nada de más
  control.set(true);
  control.set(false);
  tick(1000);
  assert.equal(emu.sent.length, 2);
});
test('al cerrar el emulador no queda ningún envío pendiente', () => {
  const { control, emulator, tick } = rig();
  const emu = emulator();
  control.attach(emu);
  control.set(true);
  control.set(false);
  control.detach();
  tick(1000);
  assert.equal(emu.sent.length, 1);
});

test('una orden perdida se repite hasta que el emulador va a lo pedido', () => {
  const { control, emulator, tick } = rig({ read: (e) => e.fast });
  const emu = emulator();
  let lost = 2;
  emu.sendCommand = function send(c) { this.sent.push(c); if (lost > 0) lost -= 1; else this.fast = !this.fast; };
  control.attach(emu);
  control.set(true);
  for (let i = 0; i < 20; i++) tick(250);
  assert.equal(emu.fast, true);
  assert.equal(emu.sent.length, 3);
});
test('si nunca llega, deja de insistir', () => {
  const { control, emulator, tick } = rig({ read: (e) => e.fast });
  const emu = emulator();
  emu.sendCommand = function send(c) { this.sent.push(c); };
  control.attach(emu);
  control.set(true);
  for (let i = 0; i < 200; i++) tick(250);
  assert.equal(emu.sent.length, 40);
});
test('en pausa no se envían órdenes; al reanudar, sí', () => {
  const { control, emulator, tick } = rig({ read: (e) => e.fast });
  const emu = emulator();
  let status = 'paused';
  emu.getStatus = () => status;
  control.attach(emu);
  control.set(true);
  tick(1000);
  assert.equal(emu.sent.length, 0);
  status = 'running';
  tick(250);
  assert.equal(emu.fast, true);
  assert.equal(emu.sent.length, 1);
});
test('la velocidad real sale del bucle del emulador', () => {
  const emu = (method) => ({ getEmscriptenModule: () => ({ Browser: { mainLoop: { method } } }) });
  assert.equal(isFastForwarding(emu('immediate')), true);
  assert.equal(isFastForwarding(emu('rAF')), false);
  assert.equal(isFastForwarding(emu('timeout')), false);
  assert.equal(isFastForwarding(emu('')), null);
  assert.equal(isFastForwarding({}), null);
});

// Alimenta el vigilante con muestras cada 250 ms a `fps` fotogramas/s durante `ms`
function feed(dog, state, fps, ms) {
  let fired = 0;
  for (let t = 0; t < ms; t += 250) {
    state.now += 250;
    state.frames += fps / 4;
    if (dog.sample(Math.round(state.frames), state.now)) fired += 1;
  }
  return fired;
}
const fresh = () => ({ now: 0, frames: 0 });

test('a 120 fotogramas/s nunca salta', () => {
  assert.equal(feed(createSpeedWatchdog(), fresh(), 120, 60000), 0);
});
test('justo por encima de 84 no salta; por debajo salta una sola vez', () => {
  assert.equal(feed(createSpeedWatchdog(), fresh(), 88, 30000), 0);
  assert.equal(feed(createSpeedWatchdog(), fresh(), 76, 30000), 1);
});
test('salta tras 2 s de arranque y 4 ventanas lentas de 1 s', () => {
  const dog = createSpeedWatchdog();
  const s = fresh();
  assert.equal(feed(dog, s, 31, 6000), 0);
  assert.equal(feed(dog, s, 31, 500), 1);
});
test('una ventana buena rompe la racha', () => {
  const dog = createSpeedWatchdog();
  const s = fresh();
  feed(dog, s, 120, 2250);
  for (let i = 0; i < 5; i++) {
    assert.equal(feed(dog, s, 50, 3000), 0);
    assert.equal(feed(dog, s, 120, 1000), 0);
  }
});
test('reset (pausa, pestaña oculta) vuelve a contar desde cero', () => {
  const dog = createSpeedWatchdog();
  const s = fresh();
  feed(dog, s, 31, 5000);
  dog.reset();
  assert.equal(feed(dog, s, 31, 6000), 0);
  assert.equal(feed(dog, s, 31, 500), 1);
  dog.reset();
  assert.equal(feed(dog, s, 31, 7000), 1);
});
test('un parón largo (equipo dormido) o un contador roto no cuentan', () => {
  const dog = createSpeedWatchdog({ slowWindows: 1 });
  assert.equal(dog.sample(0, 0), false);
  assert.equal(dog.sample(100, 2000), false);
  assert.equal(dog.sample(101, 60000), false);
  assert.equal(dog.sample(undefined, 61000), false);
});

console.log(`game-speed: ${ok} ok, 0 fallos`);
