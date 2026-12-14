// Panel «Tu progreso» del menú: exportar, importar (con resumen y confirmación) y deshacer
// la última importación. La lógica está en runner/progress-transfer.js y el guardado en
// ./progress-store.js.

import { isDesktop, whenDesktopReady, loadPlayerStats, savePlayerStats, errorText } from './desktop.js';
import { loadInstagram } from '../shared/player-profile.js';
import { today } from '../runner/daily.js';
import {
  MAX_PROGRESS_BYTES,
  buildProgressFile,
  parseProgressFile,
  planImport,
  progressFileName,
} from '../runner/progress-transfer.js';
import { createProgressStore, gamesFromCatalog } from './progress-store.js';
import { deviceText } from './device-text.js';

const $ = (id) => document.getElementById(id);

const ui = {
  exportBtn: $('progress-export'),
  importBtn: $('progress-import'),
  undoBtn: $('progress-undo'),
  status: $('progress-status'),
  fileInput: $('progress-file'),
  modal: $('progress-modal'),
  modalTitle: $('progress-modal-title'),
  modalFrom: $('progress-modal-from'),
  instagram: $('progress-instagram'),
  summary: $('progress-summary'),
  warnings: $('progress-warnings'),
  modalNote: $('progress-modal-note'),
  modalStatus: $('progress-modal-status'),
  confirm: $('progress-confirm'),
  cancel: $('progress-cancel'),
  close: $('progress-modal-close'),
};

let getCatalog = () => [];
let getLauncherVersion = () => null;
let pending = null; // { plan, games } mientras el resumen está abierto
let modalMode = 'import'; // 'import' | 'undo'

async function progressStore() {
  await whenDesktopReady(800);
  const disk = isDesktop() ? { load: loadPlayerStats, save: savePlayerStats } : null;
  return createProgressStore({ disk });
}

// En táctil el menú habla de «dispositivo», no de «PC» (solo texto visible).
const touchQuery = window.matchMedia('(pointer: coarse)');
const dev = (text) => deviceText(text, touchQuery.matches);

function currentGames() {
  return gamesFromCatalog(getCatalog());
}

function gameName(games, id) {
  return games.find((g) => g.id === id)?.name || id;
}

function setStatus(text, tone = '') {
  ui.status.textContent = text;
  ui.status.dataset.tone = tone;
}

function busy(on) {
  for (const btn of [ui.exportBtn, ui.importBtn, ui.undoBtn, ui.confirm]) if (btn) btn.disabled = on;
}

const dateFmt = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short', year: 'numeric' });
const timeFmt = new Intl.DateTimeFormat('es-ES', { hour: '2-digit', minute: '2-digit' });
const fullFmt = new Intl.DateTimeFormat('es-ES', { dateStyle: 'medium', timeStyle: 'short' });

function prettyDate(date) {
  return dateFmt.format(new Date(`${date}T12:00:00`));
}

function prettyTime(at) {
  return at == null ? 'hora desconocida' : timeFmt.format(new Date(at));
}

function plural(n, one, many) {
  return `${n} ${n === 1 ? one : many}`;
}

function resultText(entry) {
  if (!entry) return '';
  if ('date' in entry && !('result' in entry)) return 'combate a medias';
  if (entry.end === 'abandoned') return 'derrota por abandono';
  return entry.result === 'won' ? 'victoria' : 'derrota';
}

function statsText(s) {
  if (!s) return 'sin estadísticas';
  return `${s.wins} V · ${s.losses} D`;
}

// --- Exportar

async function exportProgress() {
  busy(true);
  setStatus('Preparando el archivo…');
  try {
    const games = currentGames();
    const progress = await progressStore();
    const local = await progress.readAll(games);
    const notes = [];
    for (const g of games) {
      if (local[g.id].blocked) notes.push(`${g.name}: historial de una versión más nueva, no se exporta`);
      if (local[g.id].diskError) notes.push(`${g.name}: no se pudo leer la copia en disco`);
    }
    const file = buildProgressFile({
      games: games.map((g) => ({ id: g.id, stats: local[g.id].stats, history: local[g.id].history })),
      instagram: loadInstagram(),
      launcher: getLauncherVersion(),
    });
    const count = Object.keys(file.games).length;
    if (!count) {
      setStatus('Todavía no hay progreso que exportar.', 'warn');
      return;
    }
    const blob = new Blob([JSON.stringify(file)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = progressFileName(today());
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    const size = blob.size < 1024 ? `${blob.size} B` : `${Math.ceil(blob.size / 1024)} KB`;
    setStatus(
      `Exportado ${a.download} (${plural(count, 'juego', 'juegos')}, ${size}).${notes.length ? ` Ojo: ${notes.join('; ')}.` : ''}`,
      notes.length ? 'warn' : 'ok',
    );
  } catch (err) {
    setStatus(`No se pudo exportar: ${errorText(err)}`, 'error');
  } finally {
    busy(false);
  }
}

// --- Importar

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = dev(text);
  return node;
}

function conflictLine(c) {
  const mine = `Este PC: ${resultText(c.local)}, ${prettyTime(c.local.at)}`;
  const theirs = `Archivo: ${resultText(c.file)}, ${prettyTime(c.file.at)}`;
  const who = c.winner === 'local' ? 'se queda el de este PC' : 'se queda el del archivo';
  const why = (c.winner === 'local' ? c.file.at : c.local.at) == null ? 'el otro no tiene hora' : 'empezó antes';
  const team = c.teamFromOther ? ', con el equipo del otro intento, que le faltaba' : '';
  return `${prettyDate(c.date)} — ${who} (${why}${team}). ${mine} · ${theirs}.`;
}

function renderPlan(plan, games) {
  ui.summary.replaceChildren();
  ui.warnings.replaceChildren();
  ui.modalFrom.textContent = [
    plan.exportedAt ? `Exportado el ${fullFmt.format(new Date(plan.exportedAt))}` : 'Archivo sin fecha',
    plan.instagram.file ? `de @${plan.instagram.file}` : null,
  ].filter(Boolean).join(' ');

  for (const g of plan.games) {
    const card = el('section', 'progress-game');
    card.append(el('h3', 'progress-game-name', gameName(games, g.id)));
    if (!g.ok) {
      card.append(el('p', 'progress-game-line progress-game-skip', `No se importa: ${g.reason}`));
      ui.summary.append(card);
      continue;
    }
    const h = g.history;
    const lines = [];
    if (!g.changed) lines.push('Nada cambia en este juego.');
    else {
      if (h.added.length) lines.push(`${plural(h.added.length, 'día nuevo', 'días nuevos')} (${prettyDate(h.added[0])}${h.added.length > 1 ? ` … ${prettyDate(h.added[h.added.length - 1])}` : ''}).`);
      if (h.conflicts.length) lines.push(`${plural(h.conflicts.length, 'día', 'días')} en las dos copias: gana el intento que empezó antes.`);
      const abandoned = h.abandoned.filter((a) => h.after.days[a.date]);
      if (abandoned.length) lines.push(`${plural(abandoned.length, 'combate a medias cuenta', 'combates a medias cuentan')} como derrota por abandono.`);
      const stats = g.stats.chosen === 'file'
        ? `Estadísticas: las del archivo (${statsText(g.stats.after)}; en este PC ${statsText(g.stats.before)}).`
        : `Estadísticas: se quedan las de este PC (${statsText(g.stats.after)}).`;
      lines.push(stats);
    }
    for (const line of lines) card.append(el('p', 'progress-game-line', line));
    if (h.conflicts.length) {
      const list = el('ul', 'progress-conflicts');
      for (const c of h.conflicts) list.append(el('li', null, conflictLine(c)));
      card.append(list);
    }
    for (const w of g.warnings) ui.warnings.append(el('li', null, `${gameName(games, g.id)}: ${w}`));
    ui.summary.append(card);
  }
  ui.instagram.textContent = dev(plan.instagram.notice || '');
  ui.instagram.hidden = !plan.instagram.notice;
  for (const w of plan.warnings) ui.warnings.append(el('li', null, w));
  if (plan.hasChanges) {
    ui.warnings.append(el('li', null, 'Los contadores no se recalculan: el Hall of Fame y la Pokédex cuentan desde el primer día del historial, no el total.'));
  }
  ui.warnings.hidden = !ui.warnings.children.length;
}

function openModal(mode) {
  modalMode = mode;
  ui.modalStatus.textContent = '';
  const importing = mode === 'import';
  if (!importing) ui.instagram.hidden = true;
  ui.modalTitle.textContent = importing ? 'Importar progreso' : 'Deshacer la importación';
  ui.modalNote.textContent = dev(importing
    ? 'Antes de importar se guarda una copia de lo que hay en este PC, para poder deshacerlo.'
    : 'Vuelve a dejar el progreso de este PC como estaba antes de importar.');
  ui.confirm.textContent = importing ? 'Importar' : 'Deshacer';
  if (!ui.modal.open) ui.modal.showModal();
}

function closeModal() {
  pending = null;
  if (ui.modal.open) ui.modal.close();
}

async function readFileText(file) {
  if (file.size > MAX_PROGRESS_BYTES) throw new Error('El archivo es demasiado grande para ser un progreso.');
  return file.text();
}

async function prepareImport(file) {
  busy(true);
  setStatus('Leyendo el archivo…');
  try {
    const parsed = parseProgressFile(await readFileText(file));
    const games = currentGames();
    const progress = await progressStore();
    const local = await progress.readAll(games);
    const unreadable = games.filter((g) => local[g.id].diskError).map((g) => g.name);
    if (unreadable.length) {
      // Escribir sin haber leído el disco podría pisar días que solo están allí.
      setStatus(`No se pudo leer la copia en disco de ${unreadable.join(', ')}. Vuelve a intentarlo; no se ha cambiado nada.`, 'error');
      return;
    }
    const plan = planImport({ file: parsed, local, catalog: games, today: today(), localInstagram: loadInstagram() });
    pending = { plan, games, file: parsed };
    renderPlan(plan, games);
    openModal('import');
    ui.confirm.disabled = !plan.hasChanges;
    if (!plan.hasChanges) ui.modalStatus.textContent = 'No hay nada nuevo que importar.';
    setStatus('');
  } catch (err) {
    setStatus(`No se puede importar: ${errorText(err)}`, 'error');
  } finally {
    busy(false);
    if (pending && !pending.plan.hasChanges) ui.confirm.disabled = true;
  }
}

// Lo que se va a escribir: si cambia entre el resumen y la confirmación, se vuelve a enseñar.
function planKey(plan) {
  return JSON.stringify(plan.games.map((g) => [g.id, g.ok, g.changed, g.history?.after ?? null, g.stats.after]));
}

async function confirmImport() {
  if (!pending) return;
  busy(true);
  ui.modalStatus.textContent = 'Importando…';
  try {
    const progress = await progressStore();
    // Se vuelve a leer y a planificar justo antes de escribir, por si algo cambió mientras el
    // resumen estaba abierto (p. ej. una partida en otra ventana).
    const local = await progress.readAll(pending.games);
    if (pending.games.some((g) => local[g.id].diskError)) throw new Error('no se pudo leer la copia en disco; no se ha cambiado nada');
    const fresh = planImport({
      file: pending.file,
      local,
      catalog: pending.games,
      today: today(),
      localInstagram: loadInstagram(),
    });
    if (planKey(fresh) !== planKey(pending.plan)) {
      pending = { ...pending, plan: fresh };
      renderPlan(fresh, pending.games);
      ui.modalStatus.textContent = dev('Algo ha cambiado en este PC mientras tanto: revisa el resumen y vuelve a confirmar.');
      return;
    }
    const { applied, diskErrors } = await progress.applyImport(fresh, pending.games);
    const names = applied.map((id) => gameName(pending.games, id)).join(', ');
    closeModal();
    setStatus(
      `Importado: ${names || 'nada'}.${diskErrors.length ? ' No se pudo escribir la copia en disco de algún juego; se copiará al abrirlo.' : ''}`,
      diskErrors.length ? 'warn' : 'ok',
    );
    await refreshUndo();
  } catch (err) {
    ui.modalStatus.textContent = `No se pudo importar: ${errorText(err)}`;
  } finally {
    busy(false);
  }
}

// --- Deshacer

async function refreshUndo() {
  try {
    const progress = await progressStore();
    const backup = await progress.loadBackup();
    ui.undoBtn.hidden = !backup;
    if (backup) ui.undoBtn.title = `Importación del ${fullFmt.format(new Date(backup.createdAt))}`;
  } catch {
    ui.undoBtn.hidden = true;
  }
}

async function prepareUndo() {
  busy(true);
  try {
    const games = currentGames();
    const progress = await progressStore();
    const check = await progress.checkUndo(games);
    ui.summary.replaceChildren();
    ui.warnings.replaceChildren();
    if (!check.backup) {
      setStatus('No hay ninguna importación que deshacer.', 'warn');
      await refreshUndo();
      return;
    }
    ui.modalFrom.textContent = `Importación del ${fullFmt.format(new Date(check.backup.createdAt))}.`;
    for (const id of Object.keys(check.backup.games)) {
      const card = el('section', 'progress-game');
      card.append(el('h3', 'progress-game-name', gameName(games, id)));
      const before = check.backup.games[id].before;
      card.append(el('p', 'progress-game-line', `Vuelve a ${plural(Object.keys(before.history?.days ?? {}).length, 'día', 'días')} y ${statsText(before.stats)}.`));
      ui.summary.append(card);
    }
    if (!check.ok) {
      const names = check.changed.map((id) => gameName(games, id)).join(', ');
      ui.warnings.append(el('li', null, `Ya no se puede deshacer: ${names} ha cambiado desde la importación (has jugado después) y deshacer borraría esas partidas.`));
    }
    ui.warnings.hidden = !ui.warnings.children.length;
    openModal('undo');
    ui.confirm.disabled = !check.ok;
  } catch (err) {
    setStatus(`No se pudo comprobar la copia: ${errorText(err)}`, 'error');
  } finally {
    busy(false);
    if (modalMode === 'undo' && ui.warnings.children.length) ui.confirm.disabled = true;
  }
}

async function confirmUndo() {
  busy(true);
  ui.modalStatus.textContent = 'Deshaciendo…';
  try {
    const progress = await progressStore();
    const res = await progress.undoImport(currentGames());
    if (res.incomplete) {
      ui.modalStatus.textContent = 'No se pudo escribir la copia en disco de algún juego: lo importado volvería al abrir el launcher. Vuelve a intentarlo.';
      return;
    }
    if (!res.ok) {
      ui.modalStatus.textContent = 'Ya no se puede deshacer: algo ha cambiado desde la importación.';
      return;
    }
    closeModal();
    setStatus('Importación deshecha.', 'ok');
    await refreshUndo();
  } catch (err) {
    ui.modalStatus.textContent = `No se pudo deshacer: ${errorText(err)}`;
  } finally {
    busy(false);
  }
}

/** ¿Está abierto el diálogo? (el menú no debe reaccionar a las teclas mientras tanto) */
export function progressModalOpen() {
  return Boolean(ui.modal?.open);
}

export function initProgressPanel({ catalog, launcherVersion }) {
  if (!ui.exportBtn || !ui.modal) return;
  // Táctil: el texto fijo del panel también habla de «dispositivo» (en escritorio no se toca nada).
  for (const node of document.querySelectorAll('[data-device-text]')) node.textContent = dev(node.textContent);
  getCatalog = catalog;
  getLauncherVersion = launcherVersion;
  ui.exportBtn.addEventListener('click', () => void exportProgress());
  ui.importBtn.addEventListener('click', () => {
    ui.fileInput.value = '';
    ui.fileInput.click();
  });
  ui.fileInput.addEventListener('change', () => {
    const file = ui.fileInput.files?.[0];
    if (file) void prepareImport(file);
  });
  ui.undoBtn.addEventListener('click', () => void prepareUndo());
  ui.confirm.addEventListener('click', () => void (modalMode === 'import' ? confirmImport() : confirmUndo()));
  ui.cancel.addEventListener('click', () => closeModal());
  ui.close.addEventListener('click', () => closeModal());
  ui.modal.addEventListener('close', () => { pending = null; });
  void refreshUndo();
}
