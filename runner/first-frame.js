// «CARGANDO PARTIDA» sigue puesta hasta que el juego dibuja algo: arranca con la pantalla en blanco y deslumbra.
// Solo mira el lienzo: el juego, la lectura del equipo y la del rival van a su ritmo desde el primer momento.

export const FIRST_FRAME_MAX_MS = 5000;
const LOOK_MS = 80;
const WIDTH = 48;
const HEIGHT = 32;

/**
 * Qué hay en una muestra RGBA: 'none' (el juego no ha pintado en este instante y el lienzo se lee vacío),
 * 'plain' (un solo color) o 'drawn'.
 */
export function readFrame(data) {
  let different = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] === 0) return 'none';
    if (Math.abs(data[i] - data[0]) > 32 || Math.abs(data[i + 1] - data[1]) > 32 || Math.abs(data[i + 2] - data[2]) > 32) different++;
  }
  return different >= 8 ? 'drawn' : 'plain';
}

/** Lee el lienzo del juego en pequeño. Hay que llamarla dentro de requestAnimationFrame. */
function sampler(canvas) {
  const small = document.createElement('canvas');
  small.width = WIDTH;
  small.height = HEIGHT;
  const ctx = small.getContext('2d', { willReadFrequently: true });
  return () => {
    ctx.clearRect(0, 0, WIDTH, HEIGHT);
    ctx.drawImage(canvas, 0, 0, WIDTH, HEIGHT);
    return readFrame(ctx.getImageData(0, 0, WIDTH, HEIGHT).data);
  };
}

/**
 * Llama a `done` una vez, cuando el juego ha dibujado algo en dos lecturas seguidas (así no coge el final del
 * destello blanco) o al pasar `maxMs`. Devuelve una función para dejar de mirar. Si no se puede leer el
 * lienzo, espera al tope.
 */
export function onFirstFrame(canvas, done, { maxMs = FIRST_FRAME_MAX_MS, look = sampler(canvas), raf = requestAnimationFrame } = {}) {
  let over = false;
  let drawn = 0;
  let next = 0;
  const stop = () => {
    over = true;
    clearTimeout(cap);
    clearTimeout(next);
  };
  const finish = () => {
    if (over) return;
    stop();
    done();
  };
  const cap = setTimeout(finish, maxMs);
  // El temporizador deja la lectura detrás del fotograma del emulador, que es cuando el lienzo tiene imagen.
  const watch = () => raf(() => {
    if (over) return;
    try {
      const frame = look();
      if (frame === 'drawn') drawn++;
      else if (frame === 'plain') drawn = 0;
    } catch { return; } // queda el tope
    if (drawn >= 2) finish();
    else next = setTimeout(watch, LOOK_MS);
  });
  watch();
  return stop;
}
