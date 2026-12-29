// Botón x2: la elección guardada, el interruptor de avance rápido y el vigilante de rendimiento.
// Lógica pura (sin DOM ni emulador), probada en scripts/test-game-speed.mjs.
export const SPEED_KEY = 'hortelano:speed';

// Opciones de RetroArch: el avance rápido va a x2 exactos, el sonido se remuestrea (sin eso se
// tira la mitad de las muestras y petardea) y no sale el icono de avance rápido sobre el juego.
export const SPEED_CONFIG = {
  fastforward_ratio: '2.000000',
  audio_fastforward_speedup: 'true',
  notification_show_fast_forward: 'false',
};

// Cada cuánto se sondea la partida: a x2, el mismo tiempo de juego es la mitad de tiempo real.
export const POLL_MS = { x1: 500, x2: 250 };

export function loadSpeed(storage) {
  try {
    return (storage ?? globalThis.localStorage).getItem(SPEED_KEY) === 'x2' ? 'x2' : 'x1';
  } catch {
    return 'x1';
  }
}

export function saveSpeed(speed, storage) {
  try {
    (storage ?? globalThis.localStorage).setItem(SPEED_KEY, speed === 'x2' ? 'x2' : 'x1');
  } catch { /* sin almacenamiento: vale solo mientras siga la página */ }
}

// A qué va de verdad el emulador: true en avance rápido (el bucle pasa a 'immediate'), false a
// velocidad normal y null si no se puede saber.
export function isFastForwarding(emu) {
  try {
    const method = emu.getEmscriptenModule().Browser?.mainLoop?.method;
    return method ? method === 'immediate' : null;
  } catch {
    return null;
  }
}

// FAST_FORWARD es un interruptor y la orden puede perderse (recién arrancado, RetroArch la
// ignora): se mira a qué va el emulador y se repite hasta que coincide. Entre dos órdenes se deja
// un hueco: RetroArch las lee una vez por fotograma y dos seguidas cuentan como una sola.
export function createSpeedControl({
  gapMs = 250, maxTries = 40, read = isFastForwarding,
  now = () => Date.now(), schedule = setTimeout, cancel = clearTimeout,
} = {}) {
  let emu = null;
  let wanted = false;
  let applied = false; // solo cuenta cuando no se puede leer del emulador
  let lastSent = -Infinity;
  let tries = 0;
  let timer = null;

  function later(ms) {
    timer = schedule(() => { timer = null; flush(); }, ms);
  }

  function flush() {
    if (timer != null || !emu) return; // con un envío pendiente, ya leerá el último valor pedido
    const real = read(emu);
    if (real !== null) applied = real;
    if (wanted === applied) return;
    // A x1 sin haber acelerado nunca no hay nada que deshacer: si el bucle ya era 'immediate' por
    // otra causa, enviar la orden lo aceleraría.
    if (!wanted && lastSent === -Infinity) return;
    if (emu.getStatus?.() === 'paused') { later(gapMs); return; }
    const left = lastSent + gapMs - now();
    if (left > 0) { later(left); return; }
    if (tries >= maxTries) return;
    tries += 1;
    try {
      emu.sendCommand('FAST_FORWARD');
    } catch (err) {
      console.warn('No se pudo cambiar la velocidad', err);
      return;
    }
    applied = wanted;
    lastSent = now();
    if (real !== null) later(gapMs); // comprobar que ha llegado
  }

  return {
    /** Cada emulador nuevo empieza en x1. */
    attach(next) {
      this.detach();
      emu = next;
    },
    detach() {
      if (timer != null) cancel(timer);
      timer = null;
      emu = null;
      wanted = false;
      applied = false;
      lastSent = -Infinity;
    },
    set(fast) {
      if (!emu) return;
      wanted = Boolean(fast);
      tries = 0;
      flush();
    },
    /** Velocidad pedida al emulador en marcha. */
    get fast() { return wanted; },
  };
}

// Decide que el dispositivo no llega a x2: menos de `minFps` fotogramas del juego por segundo
// durante varias ventanas seguidas. Recibe el contador de fotogramas y la hora (ms).
export function createSpeedWatchdog({
  minFps = 84, // 1,4x
  windowMs = 1000,
  slowWindows = 4,
  warmupMs = 2000, // se ignora lo que tarda en asentarse al activar
  maxWindowMs = 5000, // una ventana más larga es que el equipo se durmió: no cuenta
} = {}) {
  let start = null;
  let windowStart = null;
  let windowFrames = 0;
  let streak = 0;
  let fired = false;

  function reset() {
    start = null;
    windowStart = null;
    streak = 0;
    fired = false;
  }

  return {
    /** Devuelve true una sola vez (hasta el siguiente reset) cuando no llega. */
    sample(frames, now) {
      if (fired || !Number.isFinite(frames)) return false;
      if (start === null) start = now;
      if (now - start < warmupMs) return false;
      if (windowStart === null || frames < windowFrames) {
        windowStart = now;
        windowFrames = frames;
        return false;
      }
      const elapsed = now - windowStart;
      if (elapsed < windowMs) return false;
      const fps = ((frames - windowFrames) * 1000) / elapsed;
      windowStart = now;
      windowFrames = frames;
      if (elapsed > maxWindowMs) {
        streak = 0;
        return false;
      }
      streak = fps < minFps ? streak + 1 : 0;
      if (streak < slowWindows) return false;
      fired = true;
      return true;
    },
    /** Pestaña oculta, pausa, cambio de velocidad…: vuelve a empezar. */
    reset,
  };
}
