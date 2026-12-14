// Tacto del mando táctil: vibración corta al pulsar, solo si el navegador la ofrece
// (en iPhone/Safari `navigator.vibrate` no existe y simplemente no se hace nada).
export const TAP_MS = 10;

export function createHaptics(nav = globalThis.navigator, ms = TAP_MS) {
  const supported = Boolean(nav) && typeof nav.vibrate === 'function';
  return {
    supported,
    tap() {
      if (!supported) return false;
      try {
        return nav.vibrate(ms) !== false;
      } catch {
        return false; // vibrar nunca debe romper el mando
      }
    },
  };
}

// ¿Toca vibrar al pasar de `prev` a `next` en la cruceta? Al llegar a una dirección nueva
// (también sin levantar el dedo), no al soltar ni al entrar en la zona muerta del centro.
export function directionPressed(prev, next) {
  return next != null && next !== prev;
}
