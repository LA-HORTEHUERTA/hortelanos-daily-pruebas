// Vídeo del fondo del menú. Nace invisible (style.css) y solo se enseña mientras corre de verdad, con el
// evento «playing»: si el navegador bloquea el autoplay (ahorro de batería del iPhone, ahorro de datos…)
// o el vídeo se para, queda la imagen de .world y nunca se ve el botón de play del navegador.

const STOPPED = ['pause', 'ended', 'error', 'emptied', 'abort'];

/**
 * @param {HTMLVideoElement|null} video
 * @param {{doc?: Document, win?: Window}} [env] para los tests
 */
export function initWorldVideo(video, { doc = document, win = window } = {}) {
  if (!video) return;
  const show = (on) => video.classList.toggle('is-playing', on);
  const retry = () => {
    if (doc.visibilityState === 'hidden' || !video.paused) return;
    // Con «reducir movimiento» el vídeo no se enseña: tampoco se arranca.
    if (win.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    try {
      video.play()?.catch(() => show(false)); // bloqueado: se queda la imagen
    } catch { show(false); }
  };

  // «pause» llega en diferido: si entre medias ha vuelto a arrancar, manda el estado real.
  video.addEventListener('playing', () => show(!video.paused));
  for (const type of STOPPED) video.addEventListener(type, () => show(false));
  doc.addEventListener('visibilitychange', retry);
  win.addEventListener('pageshow', retry); // «atrás» desde el juego puede devolver la página congelada

  // El autoplay pudo arrancar antes de cargar este módulo: ese «playing» ya no se repite.
  if (!video.paused && video.readyState > 2) show(true);
  else retry();
}
