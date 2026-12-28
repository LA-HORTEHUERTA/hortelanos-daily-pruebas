// Ventana del buzón («Escríbeme» en el aviso de beta): Fallo o Sugerencia, texto y copiar + Instagram.

import { isDesktop } from './desktop.js';
import { SUPPORT_DM_URL } from '../shared/ranking-client.js';
import { openExternalLink } from '../shared/player-modal.js';
import { feedbackMessage, browserLabel, copyText, FEEDBACK_MAX, COPIED_TEXT, EMPTY_TEXT, MANUAL_TEXT } from './feedback.js';

const $ = (id) => document.getElementById(id);
const ui = {
  open: $('feedback-open'),
  modal: $('feedback-modal'),
  close: $('feedback-close'),
  form: $('feedback-form'),
  text: $('feedback-text'),
  preview: $('feedback-preview'),
  status: $('feedback-status'),
  link: $('feedback-link'),
  copy: $('feedback-copy'),
};

export function feedbackOpen() {
  return Boolean(ui.modal?.open);
}

/** `version()`: la del launcher, o null si aún no se sabe. */
export function initFeedback({ version }) {
  if (!ui.open || !ui.modal) return;
  ui.text.maxLength = FEEDBACK_MAX;
  ui.link.href = SUPPORT_DM_URL;

  const paint = () => {
    ui.preview.value = feedbackMessage({
      kind: ui.form.elements['feedback-kind'].value,
      text: ui.text.value,
      version: version(),
      desktop: isDesktop(),
      browser: browserLabel(navigator.userAgent, { maxTouchPoints: navigator.maxTouchPoints }),
      date: new Date(),
    });
  };
  const clearStatus = () => {
    ui.status.textContent = '';
    ui.link.hidden = true;
  };
  const selectPreview = () => {
    ui.preview.focus();
    ui.preview.select();
    ui.preview.setSelectionRange(0, ui.preview.value.length); // iOS no hace caso a select()
  };

  ui.open.addEventListener('click', () => {
    clearStatus();
    paint();
    ui.modal.showModal();
    ui.text.focus();
  });
  // Enter sobre el botón es «abrir el buzón», no «jugar» (atajo del menú en shell/app.js).
  ui.open.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === ' ') event.stopPropagation();
  });
  ui.close.addEventListener('click', () => ui.modal.close());
  ui.modal.addEventListener('click', (event) => { if (event.target === ui.modal) ui.modal.close(); });
  // Que Esc cierre solo la ventana: en el menú, Esc recarga la página y se perdería el texto.
  ui.modal.addEventListener('keydown', (event) => event.stopPropagation());
  ui.form.addEventListener('input', () => { clearStatus(); paint(); });
  ui.link.addEventListener('click', (event) => {
    event.preventDefault();
    void openExternalLink(SUPPORT_DM_URL);
  });

  ui.form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!ui.text.value.trim()) {
      ui.status.textContent = EMPTY_TEXT;
      ui.text.focus();
      return;
    }
    // Se copia lo que se está viendo, sin volver a calcularlo.
    const copied = await copyText(ui.preview.value, {
      clipboard: navigator.clipboard,
      legacyCopy: () => { selectPreview(); return document.execCommand('copy'); },
    });
    // El enlace queda a mano también al copiar bien, por si el navegador bloquea la pestaña nueva.
    ui.link.hidden = false;
    ui.status.textContent = copied ? COPIED_TEXT : MANUAL_TEXT;
    if (copied) void openExternalLink(SUPPORT_DM_URL);
    else selectPreview();
  });
}
