// Sonido en táctil: un toque silencia o reactiva; una pulsación larga abre el volumen.
export const DEFAULT_VOLUME = 25;
export const LONG_PRESS_MS = 450;

// Un toque en el icono: con sonido, lo silencia y recuerda el volumen; en silencio, lo recupera
// (el último que había, o el de por defecto si no hay ninguno).
export function toggleMute(volume, lastVolume) {
  if (volume > 0) return { volume: 0, lastVolume: volume };
  return { volume: lastVolume > 0 ? lastVolume : DEFAULT_VOLUME, lastVolume };
}

// Último volumen distinto de 0 (el del deslizador, para poder reactivar el sonido).
export function rememberVolume(volume, lastVolume) {
  return volume > 0 ? volume : lastVolume;
}

// Distingue pulsación larga de toque. `start` al apoyar el dedo; `end` al soltar o salirse antes
// de tiempo; `consume` dice si el toque que acaba de terminar fue largo (para ignorar su click).
export function createLongPress({ ms = LONG_PRESS_MS, onLong, schedule = setTimeout, cancel = clearTimeout }) {
  let timer = null;
  let fired = false;
  return {
    start() {
      fired = false;
      if (timer != null) cancel(timer);
      timer = schedule(() => { timer = null; fired = true; onLong(); }, ms);
    },
    end() {
      if (timer != null) { cancel(timer); timer = null; }
    },
    consume() {
      const was = fired;
      fired = false;
      return was;
    },
  };
}
