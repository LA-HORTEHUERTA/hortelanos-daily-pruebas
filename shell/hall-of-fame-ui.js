// Pantalla «Hall of Fame» del menú (paso 10a): una pestaña por daily del catálogo, con las
// victorias del historial (la más reciente primero), su equipo en sprites frontales y la
// primera victoria contra cada jefe marcada. Cada ficha se abre en grande y desde ahí se
// genera la tarjeta para compartir (runner/share-card.js). Solo victorias.

import { isDesktop, whenDesktopReady, loadPlayerStats, savePlayerStats, errorText } from './desktop.js';
import { loadInstagram } from '../shared/player-profile.js';
import { hallOfFame } from '../runner/hall-of-fame.js';
import { cardModel, renderShareCard, downloadCard, darkenColor, CARD_W, CARD_H } from '../runner/share-card.js';
import { hofRoomFor, ROOM_SCALE } from '../runner/hof-backgrounds.js';
import { trainerPicFor } from '../runner/trainer-pics.js';
import { spindaPixels } from '../runner/sprite-variant.js';
import { createProgressStore, gamesFromCatalog } from './progress-store.js';

const $ = (id) => document.getElementById(id);
const runnerBase = new URL('../runner/', import.meta.url);
const spriteUrl = (path) => new URL(path, runnerBase).href;

const ui = {
  open: $('hof-open'),
  modal: $('hof-modal'),
  close: $('hof-close'),
  tabs: $('hof-tabs'),
  note: $('hof-note'),
  list: $('hof-list'),
  detail: $('hof-detail'),
};

let getCatalog = () => [];
let state = { games: [], data: {}, tab: null, entry: null };

const dateFmt = new Intl.DateTimeFormat('es-ES', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
const shortFmt = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short', year: 'numeric' });
const prettyDate = (date, fmt = dateFmt) => fmt.format(new Date(`${date}T12:00:00`)).toUpperCase();

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

async function store() {
  await whenDesktopReady(800);
  return createProgressStore({ disk: isDesktop() ? { load: loadPlayerStats, save: savePlayerStats } : null });
}

/** Imagen del sprite (Spinda con sus manchas se dibuja en un canvas). */
function spriteNode(mon, scale = 1) {
  const size = 64 * scale;
  if (mon.spinda && mon.reader) {
    const px = spindaPixels(mon.reader, mon.spinda.personality, mon.spinda.shiny);
    if (px) {
      const c = el('canvas', 'hof-sprite');
      c.width = 64; c.height = 64;
      c.style.width = `${size}px`; c.style.height = `${size}px`;
      const ctx = c.getContext('2d');
      const img = ctx.createImageData(64, 64);
      img.data.set(px);
      ctx.putImageData(img, 0, 0);
      c.setAttribute('role', 'img');
      c.setAttribute('aria-label', mon.species);
      return c;
    }
  }
  if (!mon.sprite) return el('span', 'hof-sprite hof-sprite-missing', '?');
  const img = el('img', 'hof-sprite');
  img.src = spriteUrl(mon.sprite);
  img.width = size; img.height = size;
  img.alt = mon.species;
  img.loading = 'lazy';
  return img;
}

function boss(game) {
  return (game.boss || game.manifest?.client?.bossLabel || '').toUpperCase();
}

function renderTabs() {
  ui.tabs.replaceChildren();
  for (const g of state.games) {
    const b = el('button', 'hof-tab', g.name);
    b.type = 'button';
    b.setAttribute('role', 'tab');
    b.setAttribute('aria-selected', String(g.id === state.tab));
    b.addEventListener('click', () => { state.tab = g.id; state.entry = null; render(); });
    ui.tabs.append(b);
  }
}

function renderNote(hof) {
  const parts = [];
  parts.push(hof.since
    ? `Solo cuentan las victorias desde el ${prettyDate(hof.since, shortFmt).toLowerCase()}, cuando el launcher empezó a guardar el equipo de cada día.`
    : 'Solo cuentan las victorias desde que el launcher guarda el equipo de cada día.');
  if (hof.withoutTeam > 0) {
    parts.push(`Tus contadores suman ${hof.countedWins} ${hof.countedWins === 1 ? 'victoria' : 'victorias'}: ${hof.withoutTeam === 1 ? 'la que no sale aquí no tiene' : `las ${hof.withoutTeam} que no salen aquí no tienen`} equipo registrado.`);
  }
  ui.note.textContent = parts.join(' ');
}

function renderList(game, hof) {
  ui.list.replaceChildren();
  ui.list.hidden = false;
  ui.detail.hidden = true;
  if (!hof.entries.length) {
    ui.list.append(el('p', 'hof-empty', `Aún no hay victorias contra ${boss(game) || game.name} con equipo guardado.`));
    return;
  }
  for (const entry of hof.entries) {
    const row = el('button', 'hof-entry');
    row.type = 'button';
    const head = el('div', 'hof-entry-head');
    head.append(el('span', 'hof-entry-date', prettyDate(entry.date)));
    if (entry.firstWin) head.append(el('span', 'hof-badge', `1.ª VICTORIA CONTRA ${boss(game)}`));
    row.append(head);
    const team = el('div', 'hof-entry-team');
    if (entry.team) for (const mon of entry.team) team.append(spriteNode(mon, 1));
    else team.append(el('span', 'hof-empty', 'Sin equipo registrado'));
    row.append(team);
    row.addEventListener('click', () => { state.entry = entry; render(); });
    ui.list.append(row);
  }
}

function renderDetail(game, entry) {
  ui.list.hidden = true;
  ui.detail.hidden = false;
  ui.detail.replaceChildren();
  const bar = el('div', 'hof-detail-bar');
  const back = el('button', 'hof-button', '◀ VOLVER');
  back.type = 'button';
  back.addEventListener('click', () => { state.entry = null; render(); });
  bar.append(back);
  const title = el('div', 'hof-detail-title');
  const pic = trainerPicFor(game.id);
  if (pic) {
    const img = el('img', 'hof-trainer');
    img.src = spriteUrl(pic);
    img.alt = boss(game);
    img.width = 64;
    img.height = 64;
    title.append(img);
  }
  title.append(el('span', 'hof-entry-date', prettyDate(entry.date)));
  if (entry.firstWin) title.append(el('span', 'hof-badge', `1.ª VICTORIA CONTRA ${boss(game)}`));
  bar.append(title);
  ui.detail.append(bar);

  const grid = el('div', 'hof-team');
  for (const mon of entry.team || []) {
    const card = el('section', 'hof-mon');
    card.append(spriteNode(mon, 2));
    const info = el('div', 'hof-mon-info');
    const name = el('h3', 'hof-mon-name', mon.species);
    info.append(name);
    info.append(el('p', 'hof-mon-level', Number.isInteger(mon.level) ? `Nv. ${mon.level}` : 'Nv. ?'));
    info.append(el('p', 'hof-mon-item', mon.item === false ? 'Sin objeto' : (mon.item || 'Objeto desconocido')));
    const moves = el('ul', 'hof-mon-moves');
    const list = mon.moves || [];
    for (let i = 0; i < 4; i += 1) moves.append(el('li', null, list[i] || '—'));
    info.append(moves);
    card.append(info);
    grid.append(card);
  }
  ui.detail.append(grid);

  const share = el('div', 'hof-share');
  const make = el('button', 'hof-button hof-button-primary', 'TARJETA PARA COMPARTIR');
  make.type = 'button';
  const status = el('p', 'hof-share-status');
  status.setAttribute('role', 'status');
  const preview = el('div', 'hof-share-preview');
  make.addEventListener('click', () => void showCard(game, entry, preview, status, make));
  share.append(make, status, preview);
  ui.detail.append(share);
}

async function showCard(game, entry, preview, status, button) {
  const model = cardModel(entry, { game: { id: game.id, name: game.name, boss: boss(game) }, instagram: loadInstagram() });
  if (!model) { status.textContent = 'Esta victoria no tiene equipo guardado.'; return; }
  button.disabled = true;
  status.textContent = 'Dibujando…';
  try {
    const canvas = await renderShareCard(model, { doc: document, resolveUrl: spriteUrl });
    canvas.className = 'hof-card-canvas';
    canvas.style.width = `${CARD_W}px`;
    canvas.style.height = `${CARD_H}px`;
    const save = el('button', 'hof-button hof-button-primary', 'GUARDAR PNG');
    save.type = 'button';
    save.addEventListener('click', async () => {
      try {
        await downloadCard(canvas, model.filename);
        status.textContent = `Guardada: ${model.filename}${isDesktop() ? ' (en Descargas)' : ''}.`;
      } catch (err) {
        status.textContent = `No se pudo guardar: ${errorText(err)}`;
      }
    });
    preview.replaceChildren(canvas, save);
    status.textContent = '';
  } catch (err) {
    status.textContent = `No se pudo dibujar la tarjeta: ${errorText(err)}`;
  } finally {
    button.disabled = false;
  }
}

// Sala del Hall of Fame del juego, oscurecida igual que en la tarjeta (colores de 5 bits).
const roomUrls = new Map();
function roomUrl(room) {
  if (!roomUrls.has(room.key)) {
    roomUrls.set(room.key, new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        const c = document.createElement('canvas');
        c.width = img.width;
        c.height = img.height;
        const ctx = c.getContext('2d');
        ctx.drawImage(img, 0, 0);
        const data = ctx.getImageData(0, 0, c.width, c.height);
        for (let i = 0; i < data.data.length; i += 4) {
          const [r, g, b] = darkenColor([data.data[i], data.data[i + 1], data.data[i + 2]]);
          data.data[i] = r; data.data[i + 1] = g; data.data[i + 2] = b;
        }
        ctx.putImageData(data, 0, 0);
        resolve(c.toDataURL('image/png'));
      };
      img.onerror = () => resolve(null);
      img.src = spriteUrl(room.path);
    }));
  }
  return roomUrls.get(room.key);
}

async function renderBackground(game) {
  const body = ui.list.closest('.hof-body');
  if (!body) return;
  const room = game ? hofRoomFor(game.id) : null;
  const url = room ? await roomUrl(room) : null;
  if (state.tab !== game?.id) return; // cambió de pestaña mientras cargaba
  body.classList.toggle('hof-body-room', Boolean(url));
  body.style.backgroundImage = url ? `url("${url}")` : '';
  body.style.backgroundSize = room ? `${room.width * ROOM_SCALE * 2}px ${room.height * ROOM_SCALE * 2}px` : '';
}

function render() {
  renderTabs();
  const game = state.games.find((g) => g.id === state.tab);
  renderBackground(game);
  if (!game) { ui.list.replaceChildren(el('p', 'hof-empty', 'No hay dailies en el catálogo.')); return; }
  const data = state.data[game.id];
  const hof = hallOfFame(data.history, game.manifest, data.stats);
  renderNote(hof);
  const entry = state.entry && hof.entries.find((e) => e.date === state.entry.date);
  if (entry) renderDetail(game, entry);
  else renderList(game, hof);
}

async function open() {
  const catalog = getCatalog();
  const keys = gamesFromCatalog(catalog);
  state.games = catalog.filter((g) => g.manifest && keys.some((k) => k.id === g.manifest.id))
    .map((g) => ({ id: g.manifest.id, name: g.name || g.manifest.name, boss: g.boss, manifest: g.manifest }));
  ui.list.replaceChildren(el('p', 'hof-empty', 'Cargando…'));
  if (!ui.modal.open) ui.modal.showModal();
  try {
    const progress = await store();
    const all = await progress.readAll(keys);
    state.data = Object.fromEntries(state.games.map((g) => [g.id, { stats: all[g.id]?.stats ?? null, history: all[g.id]?.history ?? { days: {} } }]));
  } catch (err) {
    ui.list.replaceChildren(el('p', 'hof-empty', `No se pudo leer el historial: ${errorText(err)}`));
    return;
  }
  if (!state.games.some((g) => g.id === state.tab)) state.tab = state.games[0]?.id ?? null;
  state.entry = null;
  render();
}

/** ¿Está abierta la pantalla? (el menú no debe reaccionar a las teclas mientras tanto) */
export function hallOfFameOpen() {
  return Boolean(ui.modal?.open);
}

export function initHallOfFame({ catalog }) {
  if (!ui.open || !ui.modal) return;
  getCatalog = catalog;
  ui.open.addEventListener('click', () => void open());
  ui.close.addEventListener('click', () => ui.modal.close());
}
