// «CARGANDO PARTIDA» hasta el primer dibujo del juego (runner/first-frame.js).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { onFirstFrame, readFrame } from '../runner/first-frame.js';

const frame = (r, g, b, a = 255) => { const d = new Uint8ClampedArray(48 * 32 * 4); for (let i = 0; i < d.length; i += 4) d.set([r, g, b, a], i); return d; };
assert.equal(readFrame(frame(255, 255, 255)), 'plain');
assert.equal(readFrame(frame(0, 0, 0)), 'plain');
assert.equal(readFrame(frame(0, 0, 0, 0)), 'none');
const text = frame(0, 0, 0); for (let i = 0; i < 12; i++) text.set([250, 250, 250, 255], 4000 + i * 8);
assert.equal(readFrame(text), 'drawn');
const noise = frame(250, 250, 250); noise.set([235, 240, 238, 255], 400);
assert.equal(readFrame(noise), 'plain', 'un degradado mínimo sigue siendo liso');

const run = (frames, opts = {}) => new Promise((ok) => {
  let i = 0; let calls = 0; const t0 = Date.now();
  onFirstFrame(null, () => { calls++; setTimeout(() => ok({ looks: i, calls, ms: Date.now() - t0 }), 120); },
    { look: () => { const f = frames[Math.min(i++, frames.length - 1)]; if (f === 'throw') throw new Error('x'); return f; }, raf: (fn) => setTimeout(fn, 0), ...opts });
});
const [normal, flash, capped, broken] = await Promise.all([
  run(['plain', 'none', 'plain', 'drawn', 'none', 'drawn', 'drawn']),
  run(['drawn', 'plain', 'none', 'drawn', 'drawn']),
  run(['plain'], { maxMs: 300 }),
  run(['throw'], { maxMs: 200 }),
]);
assert.deepEqual([normal.looks, normal.calls], [6, 1], 'las lecturas vacías ni suman ni restan');
assert.equal(flash.looks, 5, 'un fotograma suelto no basta');
assert.ok(capped.ms >= 300 && capped.calls === 1, 'tope');
assert.ok(broken.ms >= 200 && broken.looks === 1, 'si no se puede leer, el tope');
{
  let called = false;
  const stop = onFirstFrame(null, () => { called = true; }, { look: () => 'drawn', raf: (fn) => setTimeout(fn, 0), maxMs: 50 });
  stop(); await new Promise((r) => setTimeout(r, 200)); assert.equal(called, false, 'parado no avisa');
}
// El sondeo del juego y «playing» van antes: tapar la pantalla no retrasa nada.
const app = readFileSync(new URL('../runner/app.js', import.meta.url), 'utf8').replace(/\r/g, '');
const launch = app.slice(app.indexOf('emu = await Nostalgist.launch('));
const at = (s) => { const i = launch.indexOf(s); assert.ok(i > 0, s); return i; };
assert.ok(at('startPoll();') < at("setState('playing');") && at("setState('playing');") < at('coverUntilDrawn('));
assert.ok(!/await\s+(coverUntilDrawn|onFirstFrame)/.test(app));
console.log('first-frame: ok');
