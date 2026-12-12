// Tarjeta para compartir (paso 10b/c): una victoria dibujada como imagen 9:16 de 1080×1920.
// Solo victorias. Estilo pixel art de GBA (Gen 3): se dibuja a 270×480 con una paleta corta,
// sin degradados ni brillos, y se amplía ×4 sin suavizado. El marco (ventana de diálogo de
// GBA) y el cartel «DÍA N» (amarillo con contorno azul) se dibujan aquí, en código.
//
// cardModel() es puro (se prueba en node); renderShareCard() necesita un documento con canvas.

import { spindaPixels } from './sprite-variant.js';
import { drawText, textWidth, GLYPH_H } from './pixel-font.js';

export const CARD_W = 270;
export const CARD_H = 480;
export const CARD_SCALE = 4; // 1080 × 1920

// Paleta corta (colores de 5 bits por canal, como la GBA: múltiplos de 8).
export const PAL = {
  bg: '#203050',
  bgDot: '#283860',
  ink: '#101820',
  frameDark: '#384870',
  frameMid: '#7888b8',
  frameLight: '#f8f8f8',
  paper: '#f8f8f0',
  text: '#383838',
  textShadow: '#d0d0c8',
  white: '#f8f8f8',
  whiteShadow: '#101820',
  yellow: '#f8d030',
  yellowDark: '#d8a010',
  blue: '#2858b8',
  blueDark: '#183070',
  muted: '#a8b8d8',
};

const MONTHS = ['ENE', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN', 'JUL', 'AGO', 'SEP', 'OCT', 'NOV', 'DIC'];

/** «12 DIC 2026» desde «2026-12-12». */
export function cardDate(date) {
  const [y, m, d] = date.split('-').map(Number);
  return `${d} ${MONTHS[m - 1]} ${y}`;
}

/** Nombre del archivo PNG. */
export function cardFileName(gameId, date) {
  return `hortelanos-daily-${gameId}-${date}.png`;
}

/**
 * Lo que va en la tarjeta. `entry`: una entrada de hallOfFame(); `game`: { id, name, boss };
 * `instagram`: el @ de este PC o null. Devuelve null si no es una victoria con equipo.
 */
export function cardModel(entry, { game, instagram = null }) {
  if (!entry?.team?.length) return null;
  return {
    gameId: game.id,
    title: (game.name || game.id).toUpperCase(),
    boss: (game.boss || '').toUpperCase(),
    banner: Number.isInteger(entry.dayNumber) && entry.dayNumber > 0 ? `DÍA ${entry.dayNumber}` : 'VICTORIA',
    date: cardDate(entry.date),
    instagram: instagram ? `@${instagram}` : null,
    streak: Number.isInteger(entry.streak) && entry.streak > 0
      ? `RACHA: ${entry.streak} ${entry.streak === 1 ? 'DÍA' : 'DÍAS'}`
      : null,
    firstWin: Boolean(entry.firstWin),
    team: entry.team.slice(0, 6).map((m) => ({
      name: m.species,
      level: Number.isInteger(m.level) ? `NV. ${m.level}` : '',
      sprite: m.sprite,
      spinda: m.spinda,
      reader: m.reader,
    })),
    filename: cardFileName(game.id, entry.date),
  };
}

// --- Dibujo (navegador)

function canvasOf(doc, w, h) {
  const c = doc.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function rect(ctx, x, y, w, h, color) {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
}

/** Ventana de diálogo estilo GBA: borde oscuro, banda media, filete claro, esquinas en escalón. */
function gbaWindow(ctx, x, y, w, h) {
  // contorno exterior con esquinas recortadas
  rect(ctx, x + 2, y, w - 4, h, PAL.ink);
  rect(ctx, x, y + 2, w, h - 4, PAL.ink);
  rect(ctx, x + 1, y + 1, w - 2, h - 2, PAL.ink);
  // banda media
  rect(ctx, x + 2, y + 1, w - 4, h - 2, PAL.frameMid);
  rect(ctx, x + 1, y + 2, w - 2, h - 4, PAL.frameMid);
  // filete oscuro interior y claro
  rect(ctx, x + 4, y + 4, w - 8, h - 8, PAL.frameDark);
  rect(ctx, x + 5, y + 5, w - 10, h - 10, PAL.frameLight);
  // papel
  rect(ctx, x + 6, y + 6, w - 12, h - 12, PAL.paper);
  // remaches de las esquinas
  for (const [cx, cy] of [[x + 2, y + 2], [x + w - 4, y + 2], [x + 2, y + h - 4], [x + w - 4, y + h - 4]]) {
    rect(ctx, cx, cy, 2, 2, PAL.frameLight);
  }
}

/** Cartel «DÍA N»: placa azul con borde, y el texto amarillo con contorno azul oscuro. */
function banner(ctx, text, cx, y) {
  const scale = 3;
  const tw = textWidth(text) * scale;
  const th = (GLYPH_H - 2) * scale; // sin la zona de acentos
  const w = tw + 24;
  const h = th + 2 * scale + 16; // sitio para el acento de «DÍA»
  const x = Math.round(cx - w / 2);
  rect(ctx, x + 2, y, w - 4, h, PAL.ink);
  rect(ctx, x, y + 2, w, h - 4, PAL.ink);
  rect(ctx, x + 1, y + 1, w - 2, h - 2, PAL.ink);
  rect(ctx, x + 2, y + 2, w - 4, h - 4, PAL.blue);
  rect(ctx, x + 2, y + h - 5, w - 4, 3, PAL.blueDark); // sombra inferior plana
  const ty = y + 6;
  drawText(ctx, text, cx, ty + 1, { scale, color: PAL.yellowDark, outline: [PAL.blueDark, 2], align: 'center' });
  drawText(ctx, text, cx, ty, { scale, color: PAL.yellow, align: 'center' });
  return h;
}

function loadImage(doc, url) {
  return new Promise((resolve) => {
    const img = new (doc.defaultView.Image)();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

async function monImage(doc, mon, resolveUrl) {
  if (mon.spinda && mon.reader) {
    const px = spindaPixels(mon.reader, mon.spinda.personality, mon.spinda.shiny);
    if (px) {
      const c = canvasOf(doc, 64, 64);
      const ctx = c.getContext('2d');
      const img = ctx.createImageData(64, 64);
      img.data.set(px);
      ctx.putImageData(img, 0, 0);
      return c;
    }
  }
  return mon.sprite ? loadImage(doc, resolveUrl(mon.sprite)) : null;
}

/**
 * Dibuja la tarjeta y devuelve un canvas de 1080×1920. `resolveUrl(path)` convierte las rutas
 * de sprite (relativas a runner/) en URL.
 */
export async function renderShareCard(model, { doc = globalThis.document, resolveUrl }) {
  const images = await Promise.all(model.team.map((m) => monImage(doc, m, resolveUrl)));

  const low = canvasOf(doc, CARD_W, CARD_H);
  const ctx = low.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  const W = CARD_W;
  const text = (t, x, y, opts) => drawText(ctx, t, x, y, opts);

  // Fondo liso con una trama de puntos de 2 colores (sin degradado).
  rect(ctx, 0, 0, W, CARD_H, PAL.bg);
  for (let y = 2; y < CARD_H; y += 8) for (let x = (y / 8) % 2 ? 6 : 2; x < W; x += 8) rect(ctx, x, y, 1, 1, PAL.bgDot);

  // Cabecera: cartel, juego, contra quién y fecha.
  let y = 12;
  y += banner(ctx, model.banner, W / 2, y) + 6;
  text(model.title, W / 2, y, { scale: 2, color: PAL.white, shadow: PAL.whiteShadow, align: 'center' });
  y += GLYPH_H * 2 + 4;
  text(model.boss ? `VICTORIA CONTRA ${model.boss}` : 'VICTORIA', W / 2, y, { color: PAL.yellow, shadow: PAL.whiteShadow, align: 'center' });
  y += GLYPH_H + 2;
  text(model.date, W / 2, y, { color: PAL.muted, shadow: PAL.whiteShadow, align: 'center' });
  y += GLYPH_H + 8;

  // Ventana con el equipo en rejilla 2×3.
  const winX = 9;
  const winW = W - 18;
  const cellW = Math.floor((winW - 16) / 2);
  const cellH = 98;
  const winH = 16 + cellH * 3;
  gbaWindow(ctx, winX, y, winW, winH);
  model.team.forEach((mon, i) => {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const cx = winX + 8 + col * cellW + Math.floor(cellW / 2);
    const top = y + 8 + row * cellH;
    const img = images[i];
    if (img) ctx.drawImage(img, cx - 32, top + 4, 64, 64);
    text(mon.name, cx, top + 68, { color: PAL.text, shadow: PAL.textShadow, align: 'center' });
    if (mon.level) text(mon.level.toUpperCase(), cx, top + 80, { color: PAL.frameDark, align: 'center' });
  });
  // separadores de la rejilla (1 px)
  rect(ctx, winX + 8 + cellW, y + 10, 1, winH - 20, PAL.textShadow);
  for (let r = 1; r < 3; r += 1) rect(ctx, winX + 10, y + 8 + r * cellH, winW - 20, 1, PAL.textShadow);
  y += winH + 10;

  // Pie: @, racha y la marca.
  if (model.instagram) {
    text(model.instagram, W / 2, y, { scale: 2, color: PAL.white, shadow: PAL.whiteShadow, align: 'center' });
    y += GLYPH_H * 2 + 2;
  }
  if (model.streak) text(model.streak, W / 2, y, { color: PAL.yellow, shadow: PAL.whiteShadow, align: 'center' });
  text("HORTELANO'S DAILY", W / 2, CARD_H - 14, { color: PAL.muted, align: 'center' });

  const out = canvasOf(doc, W * CARD_SCALE, CARD_H * CARD_SCALE);
  const octx = out.getContext('2d');
  octx.imageSmoothingEnabled = false;
  octx.drawImage(low, 0, 0, out.width, out.height);
  return out;
}

/** Guarda el canvas como PNG (en escritorio va a Descargas, como la exportación). */
export function downloadCard(canvas, filename, doc = globalThis.document) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) { reject(new Error('No se pudo crear la imagen')); return; }
      const url = URL.createObjectURL(blob);
      const a = doc.createElement('a');
      a.href = url;
      a.download = filename;
      doc.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      resolve();
    }, 'image/png');
  });
}
