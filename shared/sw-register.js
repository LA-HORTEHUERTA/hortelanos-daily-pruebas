// Registro del service worker (sw.js). Solo web táctil: ni el escritorio (Tauri) ni la web con ratón lo usan.
// No escucha «controllerchange» ni recarga nada: una versión nueva espera a la siguiente vez que se abra.

/** ¿Hay que registrarlo? */
export function shouldRegisterServiceWorker({ touch, hasServiceWorker, protocol, tauri }) {
  if (!touch || !hasServiceWorker || tauri) return false;
  return protocol === 'https:' || protocol === 'http:';
}

export function registerServiceWorker({ touch, win = globalThis.window, nav = globalThis.navigator } = {}) {
  const ok = shouldRegisterServiceWorker({
    touch,
    hasServiceWorker: Boolean(nav && 'serviceWorker' in nav),
    protocol: win?.location?.protocol,
    tauri: Boolean(win && ('__TAURI__' in win || '__TAURI_INTERNALS__' in win)),
  });
  if (!ok) return false;
  const start = () => {
    nav.serviceWorker.register(new URL('../sw.js', import.meta.url).href).catch((err) => {
      console.warn('service worker', err); // sin él todo sigue funcionando, solo que sin copia para jugar sin conexión
    });
  };
  if (win.document?.readyState === 'complete') start();
  else win.addEventListener('load', start, { once: true });
  return true;
}
