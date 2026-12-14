// Detecta que la página va claramente por debajo de su cadencia normal (≈60 fotogramas/s)
// durante varios segundos seguidos. El emulador avanza al ritmo de requestAnimationFrame,
// así que con el ahorro de batería (Chrome lo limita a 30) o con poca CPU también va lento.
// Solo mide: no toca el emulador ni el estado del juego.

export function createSlowMonitor({
  slowFps = 45, // por debajo de esto, la ventana de 1 s cuenta como lenta
  sampleMs = 1000,
  slowSeconds = 6, // ventanas lentas seguidas antes de avisar
  warmupMs = 5000, // se ignora el arranque
} = {}) {
  let start = null;
  let windowStart = 0;
  let frames = 0;
  let streak = 0;
  let fired = false;

  return {
    /** Llamar en cada fotograma con la hora (ms). Devuelve true una sola vez, al detectar lentitud. */
    tick(now) {
      if (fired) return false;
      if (start === null) {
        start = now;
        windowStart = now;
        frames = 0;
        return false;
      }
      frames += 1;
      const elapsed = now - windowStart;
      if (elapsed < sampleMs) return false;
      const fps = (frames * 1000) / elapsed;
      windowStart = now;
      frames = 0;
      if (now - start < warmupMs) {
        streak = 0;
        return false;
      }
      streak = fps < slowFps ? streak + 1 : 0;
      if (streak >= slowSeconds) {
        fired = true;
        return true;
      }
      return false;
    },
    /** Pestaña oculta, pantalla completa, pausa…: vuelve a empezar la medición. */
    reset() {
      start = null;
      streak = 0;
    },
  };
}
