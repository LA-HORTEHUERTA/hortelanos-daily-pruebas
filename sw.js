/* Hortelano's Daily · service worker (solo web táctil; el escritorio no lo registra).
 *
 * Objetivo: poder jugar sin conexión un daily ya descargado, sin quedarse nunca con una versión vieja.
 *
 *  · Páginas, JS, CSS, imágenes…  → «red primero»: con conexión siempre se baja lo último y la copia solo
 *    sirve cuando no hay red (o la red tarda más de NETWORK_TIMEOUT_MS).
 *  · ROM de cada daily            → «copia primero», en una caché propia por daily. Se compara la
 *    contentVersion de game.manifest.json (siempre por la red, sin caché HTTP) con la guardada: solo si
 *    cambia se sustituye ESA ROM. Un despliegue normal no toca las ROM.
 *  · Núcleo del emulador (js+wasm) → «copia primero»; en segundo plano se comprueba con HEAD si su archivo
 *    ha cambiado y solo entonces se vuelve a bajar (los dos a la vez, para que nunca queden mezclados).
 *  · Una versión nueva de este archivo NUNCA fuerza el cambio: no usa skipWaiting y la página no se
 *    recarga. Espera a que se cierre o se vuelva a abrir la app. Mientras se juega no se corta nada.
 *  · Todo lo que no es de este mismo sitio (ranking, GitHub…) ni las peticiones con Range o de vídeo
 *    pasan sin tocar.
 */

const SHELL_CACHE = 'hortelano-shell-v1'; // lo único que se puede tirar al cambiar de versión de este archivo
const CORE_CACHE = 'hortelano-core';
const ROM_CACHE_PREFIX = 'hortelano-rom-';
const META_CACHE = 'hortelano-meta';
const NETWORK_TIMEOUT_MS = 5000;
const MANIFEST_TIMEOUT_MS = 4000;
const META_BASE = 'https://sw.invalid/';
const SEEN_MARK = `${META_BASE}seen`;
const CORE_FILES = ['runner/vendor/mgba_libretro.js', 'runner/vendor/mgba_libretro.wasm'];

// Fondo y números de la pantalla de juego: se guardan al instalar, también los de los dailies que aún no se
// han abierto. Van en la caché de páginas y se renuevan como todo lo demás («red primero»).
const CAMP_FILES = [
  'runner/campamento.js', 'runner/first-frame.js', 'runner/order-tip.js', 'runner/vendor/jersey10-numeros.woff2',
  ...['escena', 'frente', 'atlas', 'espada', 'rival-cintia', 'rival-red', 'rival-gold', 'rival-steven'].map((n) => `runner/campamento/${n}.png`),
];

const scopeUrl = () => new URL(self.registration.scope);

/** Qué hacer con una petición: null = no tocarla. */
function classify(request) {
  if (request.method !== 'GET') return null;
  if (request.headers.get('range')) return null;
  let url;
  try { url = new URL(request.url); } catch { return null; }
  const scope = scopeUrl();
  if (url.origin !== scope.origin || !url.pathname.startsWith(scope.pathname)) return null;
  const rel = url.pathname.slice(scope.pathname.length);
  if (/\.(mp4|webm|ogv|ogg|mp3|m4a)$/i.test(rel)) return null;
  if (rel === 'sw.js') return null;
  const rom = /^games\/([^/]+)\/rom\/[^/]+\.gz$/.exec(rel);
  if (rom) return { type: 'rom', gameId: rom[1], rel };
  if (CORE_FILES.includes(rel)) return { type: 'core', rel };
  return { type: 'shell', rel };
}

const cacheable = (res) => Boolean(res && res.ok && res.status === 200 && res.type === 'basic');

/** Huella de un archivo según sus cabeceras: etag, o fecha, o tamaño. */
function fingerprint(headers) {
  return headers.get('etag') || headers.get('last-modified') || headers.get('content-length') || null;
}

/**
 * Decide qué hacer con una ROM. `manifestVersion` es null si no se pudo consultar (sin red).
 * Solo se sustituye si se conocen las dos versiones y son distintas.
 */
function decideRom({ hasCached, storedVersion, manifestVersion }) {
  if (!hasCached) return 'fetch-store';
  if (manifestVersion == null) return 'serve-cache';
  if (storedVersion === manifestVersion) return 'serve-cache';
  return 'refresh';
}

const withTimeout = (promise, ms) => new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error('timeout')), ms);
  promise.then((v) => { clearTimeout(timer); resolve(v); }, (e) => { clearTimeout(timer); reject(e); });
});

// --- Metadatos (versión guardada de cada ROM) en su propia caché, que nunca se borra sola ---
async function getVersion(gameId) {
  const meta = await caches.open(META_CACHE);
  const hit = await meta.match(`${META_BASE}rom-version/${gameId}`);
  if (!hit) return null;
  try { return (await hit.json()).version ?? null; } catch { return null; }
}
async function setVersion(gameId, version) {
  const meta = await caches.open(META_CACHE);
  await meta.put(`${META_BASE}rom-version/${gameId}`, new Response(JSON.stringify({ version })));
}

/** contentVersion actual del pack, SIEMPRE por la red (cache: 'no-store'); null si no se puede. */
async function fetchManifestVersion(gameId) {
  try {
    const url = new URL(`games/${gameId}/game.manifest.json`, scopeUrl()).href;
    const res = await withTimeout(fetch(url, { cache: 'no-store' }), MANIFEST_TIMEOUT_MS);
    if (!res.ok) return null;
    const data = await res.json();
    return typeof data?.contentVersion === 'string' ? data.contentVersion : null;
  } catch {
    return null;
  }
}

// --- Páginas y recursos del sitio: red primero ---
async function shellHandler(event) {
  const request = event.request;
  const cache = await caches.open(SHELL_CACHE);
  const store = async (res) => { if (cacheable(res)) await cache.put(request, res.clone()); };
  const network = fetch(request);
  try {
    const res = await withTimeout(network, NETWORK_TIMEOUT_MS);
    event.waitUntil(store(res).catch(() => {}));
    return res;
  } catch (err) {
    let hit = await cache.match(request);
    if (!hit && request.mode === 'navigate') hit = await cache.match(request, { ignoreSearch: true });
    if (hit) {
      event.waitUntil(network.then(store).catch(() => {})); // si la red acaba contestando, se actualiza la copia
      return hit;
    }
    return network; // sin copia: lo que diga la red (o su error)
  }
}

// --- ROM: copia primero, versión del pack ---
async function romHandler(event, gameId) {
  const request = event.request;
  const cache = await caches.open(ROM_CACHE_PREFIX + gameId);
  const cached = await cache.match(request.url);
  const storedVersion = cached ? await getVersion(gameId) : null;
  const manifestVersion = await fetchManifestVersion(gameId);
  const action = decideRom({ hasCached: Boolean(cached), storedVersion, manifestVersion });
  if (action === 'serve-cache') return cached;

  const res = await fetch(request); // si falla (sin red), el error llega a la página como siempre
  if (cacheable(res) && manifestVersion != null) {
    // Sin versión conocida no se guarda: no habría con qué comprobarla luego.
    const copy = res.clone();
    event.waitUntil((async () => {
      // put sobre la misma clave sustituye la ROM vieja; si la descarga se corta, la vieja se queda.
      await cache.put(request.url, copy);
      await setVersion(gameId, manifestVersion);
      for (const key of await cache.keys()) { // restos de un nombre de ROM anterior de ESTE daily
        if (key.url !== request.url) await cache.delete(key);
      }
    })().catch(() => {}));
  }
  return res;
}

// --- Núcleo del emulador: copia primero + revisión de su archivo en segundo plano ---
let coreCheck = null;
async function revalidateCore() {
  if (coreCheck) return coreCheck;
  coreCheck = (async () => {
    try {
      const cache = await caches.open(CORE_CACHE);
      const urls = CORE_FILES.map((rel) => new URL(rel, scopeUrl()).href);
      let changed = false;
      for (const url of urls) {
        const cached = await cache.match(url);
        if (!cached) continue;
        const head = await fetch(url, { method: 'HEAD', cache: 'no-store' });
        if (!head.ok) return; // sin red o error: se queda como está
        const remote = fingerprint(head.headers);
        if (remote && remote !== fingerprint(cached.headers)) changed = true;
      }
      if (!changed) return;
      const fresh = await Promise.all(urls.map((url) => fetch(url, { cache: 'no-store' })));
      if (!fresh.every(cacheable)) return;
      for (let i = 0; i < urls.length; i += 1) await cache.put(urls[i], fresh[i]); // los dos juntos: nunca mezclados
    } catch { /* sin red: nada que hacer */ } finally {
      coreCheck = null;
    }
  })();
  return coreCheck;
}

async function coreHandler(event) {
  const request = event.request;
  const cache = await caches.open(CORE_CACHE);
  const cached = await cache.match(request.url);
  if (cached) {
    event.waitUntil(revalidateCore());
    return cached;
  }
  const res = await fetch(request);
  if (cacheable(res)) event.waitUntil(cache.put(request.url, res.clone()).catch(() => {}));
  return res;
}

self.addEventListener('install', (event) => {
  // Sin skipWaiting a propósito: una versión nueva espera a que se cierre la app y nunca corta una partida.
  // Si algún archivo falla no pasa nada: se guardará al usarlo.
  event.waitUntil(caches.open(SHELL_CACHE).then((cache) => Promise.all(CAMP_FILES.map(async (rel) => {
    try {
      const url = new URL(rel, scopeUrl()).href;
      const res = await fetch(url);
      if (cacheable(res)) await cache.put(url, res);
    } catch { /* sin red */ }
  }))));
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    // Solo se tira la caché de páginas de versiones antiguas de este archivo; ROM, núcleo y metadatos no.
    for (const name of await caches.keys()) {
      if (name.startsWith('hortelano-shell-') && name !== SHELL_CACHE) await caches.delete(name);
    }
    // Primera vez en este dispositivo: se toma el control de la página abierta para que ya se guarde
    // lo que se descargue. (No recarga nada.) En las actualizaciones no se reclama nada.
    const meta = await caches.open(META_CACHE);
    const seen = await meta.match(SEEN_MARK);
    if (!seen) {
      await meta.put(SEEN_MARK, new Response('1'));
      await self.clients.claim();
    }
  })());
});

self.addEventListener('fetch', (event) => {
  const kind = classify(event.request);
  if (!kind) return;
  if (kind.type === 'rom') event.respondWith(romHandler(event, kind.gameId));
  else if (kind.type === 'core') event.respondWith(coreHandler(event));
  else event.respondWith(shellHandler(event));
});
