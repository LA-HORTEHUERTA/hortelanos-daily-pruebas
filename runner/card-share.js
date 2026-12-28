// Compartir la tarjeta con el menú del sistema (navigator.share). Aquí no se dibuja nada: el PNG se
// prepara ANTES de la pulsación, porque el navegador solo abre el menú si se le llama al momento.
// El texto usa siempre el nombre base del rival y del daily (nunca la variante del día).

import { MODE_LLORON } from './game-mode.js';

export const SHARE_URL = 'https://elhortelanoo.github.io/hortelanos-daily/';
export const SHARE_FAILED = 'No se pudo compartir. Puedes guardarla con GUARDAR PNG.';

/** «RED» → «Red». */
function properName(name) {
  return String(name || '').toLowerCase().replace(/(^|[\s-])(\p{L})/gu, (_, sep, c) => sep + c.toUpperCase());
}

/** Mensaje con el enlace dentro: con archivo adjunto, muchas apps ignoran el campo `url`. */
export function shareText({ boss, name, mode }) {
  const where = mode === MODE_LLORON ? `modo llorón del ${name}` : name;
  return `He ganado a ${properName(boss)} en el ${where}. ¿Puedes tú?\n${SHARE_URL}`;
}

/** Lo que se pasará a navigator.share, o null si este navegador no comparte ese archivo. */
export function shareDataFor(blob, { filename, text }, nav = globalThis.navigator) {
  if (!blob || typeof nav?.share !== 'function' || typeof nav?.canShare !== 'function') return null;
  try {
    const data = { files: [new File([blob], filename, { type: 'image/png' })], text };
    return nav.canShare(data) ? data : null;
  } catch {
    return null;
  }
}

/** Convierte el canvas ya dibujado en datos listos para compartir. Nunca lanza: null = sin botón. */
export async function prepareShare(canvas, details, nav = globalThis.navigator) {
  if (typeof nav?.share !== 'function' || typeof nav?.canShare !== 'function') return null;
  try {
    const blob = await new Promise((resolve) => { canvas.toBlob(resolve, 'image/png'); });
    return shareDataFor(blob, details, nav);
  } catch {
    return null;
  }
}

/** Abre el menú. Hay que llamarla directamente desde la pulsación. → 'shared' | 'cancelled' | 'failed' */
export async function shareCard(data, nav = globalThis.navigator) {
  try {
    await nav.share(data);
    return 'shared';
  } catch (err) {
    return err?.name === 'AbortError' ? 'cancelled' : 'failed';
  }
}

/**
 * Pulsación del botón COMPARTIR: lo bloquea mientras el menú está abierto y, solo si falla, avisa y
 * lleva el foco a GUARDAR PNG.
 */
export async function pressShare({ data, button, saveButton, status }, nav = globalThis.navigator) {
  if (!data || button.disabled) return null;
  button.disabled = true;
  status.textContent = '';
  const result = await shareCard(data, nav);
  button.disabled = false;
  if (result === 'failed') {
    status.textContent = SHARE_FAILED;
    saveButton.focus();
  }
  return result;
}
