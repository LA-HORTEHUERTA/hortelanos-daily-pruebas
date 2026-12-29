// Compartir la tarjeta con el menú del sistema (navigator.share) o copiarla al portapapeles. Aquí
// no se dibuja nada. Para compartir, el PNG se prepara ANTES de la pulsación, porque el navegador solo
// abre el menú si se le llama al momento.
// El texto usa siempre el nombre base del rival y del daily (nunca la variante del día).

import { MODE_LLORON } from './game-mode.js';
import { bossName } from './rival-variant.js';
import { t } from '../shared/i18n.js';

export const SHARE_URL = 'https://elhortelanoo.github.io/hortelanos-daily/';
export const SHARE_FAILED = t('tarjeta.shareFailed');

/** «RED» → «Red». */
function properName(name) {
  return String(name || '').toLowerCase().replace(/(^|[\s-])(\p{L})/gu, (_, sep, c) => sep + c.toUpperCase());
}

/** Mensaje con el enlace dentro: con archivo adjunto, muchas apps ignoran el campo `url`. */
export function shareText({ boss, name, mode }) {
  const where = mode === MODE_LLORON ? t('tarjeta.shareCrybaby', { name }) : name;
  return `${t('tarjeta.shareText', { boss: properName(bossName(boss)), where })}\n${SHARE_URL}`;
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

export const COPY_DONE = t('tarjeta.copyDone');
export const COPY_FAILED = t('tarjeta.copyFailed');

/** ¿Se puede copiar un PNG al portapapeles aquí? Solo en contexto seguro. */
export function canCopyImage(env = globalThis) {
  const Item = env.ClipboardItem;
  if (env.isSecureContext !== true || typeof env.navigator?.clipboard?.write !== 'function' || typeof Item !== 'function') return false;
  try {
    return typeof Item.supports !== 'function' || Item.supports('image/png');
  } catch {
    return false;
  }
}

/**
 * Copia el canvas como PNG. Hay que llamarla directamente desde la pulsación: Safari exige que el
 * ClipboardItem se cree en ella, con la imagen como promesa. → 'copied' | 'failed'
 */
export async function copyCard(canvas, env = globalThis) {
  try {
    const blob = new Promise((resolve, reject) => {
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error(t('tarjeta.imageError')))), 'image/png');
    });
    blob.catch(() => {}); // si falla antes de que nadie la lea, no queda como error suelto
    await env.navigator.clipboard.write([new env.ClipboardItem({ 'image/png': blob })]);
    return 'copied';
  } catch {
    return 'failed';
  }
}

/** Pulsación de COPIAR IMAGEN: avisa del resultado y, si falla, lleva el foco a GUARDAR PNG. */
export async function pressCopy({ canvas, button, saveButton, status }, env = globalThis) {
  if (!canvas || button.disabled) return null;
  const doc = button.ownerDocument;
  const focused = Boolean(doc) && doc.activeElement === button;
  button.disabled = true;
  status.textContent = '';
  const result = await copyCard(canvas, env);
  button.disabled = false;
  if (result === 'copied') {
    status.textContent = COPY_DONE;
    // Al desactivarlo perdió el foco: se le devuelve si nadie lo ha movido.
    if (focused && doc.activeElement === doc.body) button.focus();
  }
  else {
    status.textContent = COPY_FAILED;
    saveButton.focus();
  }
  return result;
}
