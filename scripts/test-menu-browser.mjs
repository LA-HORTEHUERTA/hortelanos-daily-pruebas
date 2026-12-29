// El menú en Chrome real (sin pantalla): el vídeo del fondo solo se ve cuando corre, y los cuatro botones
// de «Tu progreso» caben, están en su sitio y abren su vista, con ratón y con teclado, en los dos idiomas.
// Necesita puppeteer-core y Chrome:  npm i --no-save puppeteer-core ; CHROME_PATH=<chrome> npm run test:menu-browser
// Con MENU_SHOTS=<carpeta> guarda además una captura de cada tamaño, con el vídeo corriendo y bloqueado.
import puppeteer from 'puppeteer-core';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url)).replace(/[\\/]$/, '');
const CHROME = process.env.CHROME_PATH
  || ['C:/Program Files/Google/Chrome/Application/chrome.exe', '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium'].find((c) => existsSync(c));
if (!CHROME) { console.error('No encuentro Chrome: define CHROME_PATH.'); process.exit(2); }
const PORT = Number(process.env.MENU_TEST_PORT || 8794);
const BASE = `http://localhost:${PORT}`;
const SHOTS = process.env.MENU_SHOTS || null;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const SIZES = [
  { name: '360', width: 360, height: 740, touch: true },
  { name: '390', width: 390, height: 844, touch: true },
  { name: '430', width: 430, height: 932, touch: true },
  { name: 'horizontal', width: 844, height: 390, touch: true },
  { name: '1000', width: 1000, height: 800, touch: false },
  { name: '1440', width: 1440, height: 900, touch: false },
  { name: '1920', width: 1920, height: 1080, touch: false },
];

const server = spawn(process.execPath, [fileURLToPath(new URL('./serve.mjs', import.meta.url)), String(PORT)], { stdio: 'ignore' });
const browser = await puppeteer.launch({ executablePath: CHROME, headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'] });
// Sin autoplay y con play() rechazado: lo que hace el iPhone en modo de bajo consumo.
const blockedHtml = readFileSync(`${ROOT}/shell/index.html`, 'utf8').replace(/^\s*autoplay\r?\n/m, '');
let ok = 0;
let failed = 0;

async function openMenu({ size, lang = 'es', blocked = false }) {
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewport({ width: size.width, height: size.height, isMobile: size.touch, hasTouch: size.touch, deviceScaleFactor: size.touch ? 2 : 1 });
  await page.setBypassServiceWorker(true);
  await page.setRequestInterception(true);
  page.on('request', (req) => {
    const url = new URL(req.url());
    if (/^http/.test(url.protocol) && url.origin !== BASE) req.abort(); // ni ranking ni nada de fuera
    else if (blocked && url.pathname === '/shell/') req.respond({ contentType: 'text/html; charset=utf-8', body: blockedHtml });
    else req.continue();
  });
  await page.evaluateOnNewDocument((l, block) => {
    localStorage.setItem('hortelano:lang', l);
    sessionStorage.setItem('hortelano:skip-boot', '1');
    if (!block) return;
    window.playCalls = 0;
    window.realPlay = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function play() {
      window.playCalls += 1;
      return Promise.reject(new DOMException('bloqueado', 'NotAllowedError'));
    };
  }, lang, blocked);
  await page.goto(`${BASE}/shell/`, { waitUntil: 'load' });
  await page.waitForSelector('.trainer-slot', { visible: true });
  await page.evaluate(() => document.fonts.ready);
  if (!blocked) await page.waitForSelector('.world-loop.is-playing');
  return { ctx, page, errors };
}

async function test(name, options, fn) {
  const t = await openMenu(options);
  try {
    await fn(t.page);
    assert.deepEqual(t.errors, [], 'errores en la página');
    ok += 1;
    console.log(`  ok  ${name}`);
  } catch (err) {
    failed += 1;
    console.error(`  FALLO ${name}\n`, err.message, t.errors);
  } finally {
    await t.ctx.close();
  }
}

const videoOpacity = (page) => page.$eval('.world-loop', (v) => getComputedStyle(v).opacity);
const layout = (page) => page.evaluate(() => {
  const rect = (el) => { const r = el.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width }; };
  const q = (s) => document.querySelector(s);
  return {
    tiles: [...document.querySelectorAll('.progress-tile')].map((b) => {
      const range = document.createRange();
      range.selectNodeContents(b.querySelector('.progress-tile-label'));
      const img = b.querySelector('img');
      return { ...rect(b), text: rect(range), label: b.innerText.trim(), icon: parseFloat(getComputedStyle(img).width) / img.naturalWidth };
    }),
    trainers: [...document.querySelectorAll('.trainer-slot')].map((s) => ({ ...rect(s), label: rect(s.querySelector('.slot-label')) })),
    rail: rect(q('.trainer-rail')),
    play: rect(q('.play-btn')),
    ranking: rect(q('#ranking-panel').hidden ? q('.rank-stage') : q('#ranking-panel')),
    stage: rect(q('.select-stage')),
    overflow: q('#shell').scrollWidth - q('#shell').clientWidth,
  };
});
const rowsOf = (items) => Object.values(Object.groupBy(items, (i) => Math.round(i.top / 10))).map((r) => r.length);

try {
  await wait(1200);
  const checkSize = async (size) => {
    for (const lang of ['es', 'en']) {
      await test(`${size.name} (${lang}): los cuatro botones caben y están en su sitio`, { size, lang }, async (page) => {
        const l = await layout(page);
        assert.deepEqual(l.tiles.map((b) => b.label.replace(/\s+/g, ' ')), lang === 'es'
          ? ['Hall of Fame', 'Pokédex', 'Logros', 'Estadísticas'] : ['Hall of Fame', 'Pokédex', 'Achievements', 'Statistics']);
        assert.ok(l.overflow <= 0, `se sale ${l.overflow} px a lo ancho`);
        assert.deepEqual(rowsOf(l.tiles), [4]);
        for (const b of l.tiles) {
          assert.ok(b.text.left >= b.left + 2 && b.text.right <= b.right - 2, `«${b.label}» no cabe`);
          assert.ok(Math.round(b.icon) >= 1 && Math.abs(b.icon - Math.round(b.icon)) < 0.001, /* Chrome da 31,997 por 32 */ `«${b.label}»: icono a ×${b.icon}`);
          assert.ok(b.left >= l.stage.left - 1 && b.right <= l.stage.right + 1, `«${b.label}» se sale de la columna`);
        }
        assert.ok(l.tiles[0].top >= l.rail.bottom, 'debajo de los entrenadores');
        if (size.touch) {
          assert.ok(l.tiles[0].top >= l.play.bottom, 'debajo de «Jugar»');
          assert.ok(l.tiles[0].bottom <= l.ranking.top, 'antes del ranking');
        }
        if (size.name !== 'horizontal') assert.deepEqual(new Set(l.trainers.map((s) => Math.round(s.bottom / 10))).size <= 2 && rowsOf(l.trainers.slice(1)), [3], 'cuatro entrenadores en una fila');
        if (SHOTS) await page.screenshot({ path: `${SHOTS}/${size.name}-${lang}-video.png` });
      });
    }
    await test(`${size.name}: vídeo bloqueado, se ve la imagen`, { size, blocked: true }, async (page) => {
      await wait(300);
      assert.equal(await videoOpacity(page), '0');
      const bg = await page.$eval('.world', (w) => getComputedStyle(w).backgroundImage);
      assert.match(bg, size.touch && size.height > size.width ? /menu-vertical\.png/ : /emerald-intro-poster\.jpg/);
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/${size.name}-es-bloqueado.png` });
      if (SHOTS && size.touch) {
        await page.evaluate(() => document.querySelector('.progress-nav').scrollIntoView({ block: 'center' }));
        await page.screenshot({ path: `${SHOTS}/${size.name}-es-bloqueado-progreso.png` });
      }
    });
    await test(`${size.name}: con seis entrenadores no se rompe`, { size }, async (page) => {
      await page.evaluate(() => {
        const rail = document.querySelector('.trainer-rail');
        for (const s of [...rail.children].slice(1, 3)) rail.append(s.cloneNode(true));
      });
      const l = await layout(page);
      assert.ok(l.overflow <= 0);
      for (const s of l.trainers) assert.ok(s.left >= l.stage.left - 1 && s.right <= l.stage.right + 1, 'un entrenador se sale');
      const sorted = [...l.trainers].sort((a, b) => a.left - b.left);
      for (const a of sorted) for (const b of sorted) {
        if (a !== b && Math.abs(a.top - b.top) < 10) assert.ok(a.right <= b.left + 1 || b.right <= a.left + 1, 'dos entrenadores se pisan');
      }
      assert.ok(l.tiles[0].top >= l.rail.bottom);
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/${size.name}-seis.png` });
    });
  };
  // Cuatro tamaños a la vez; las de teclado van después, de una en una (el foco es de una sola página).
  const queue = [...SIZES];
  await Promise.all([1, 2, 3, 4].map(async () => { while (queue.length) await checkSize(queue.shift()); }));

  const phone = SIZES[1];
  const desk = SIZES[5];
  await test('el vídeo se para: vuelve la imagen; al volver a la pestaña corre otra vez', { size: phone }, async (page) => {
    assert.equal(await videoOpacity(page), '1');
    await page.$eval('.world-loop', (v) => v.pause());
    await wait(100);
    assert.equal(await videoOpacity(page), '0');
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await page.waitForSelector('.world-loop.is-playing', { timeout: 3000 });
  });
  await test('bloqueado: se reintenta al volver a la pestaña y entonces se enseña', { size: phone, blocked: true }, async (page) => {
    const before = await page.evaluate(() => window.playCalls);
    assert.ok(before > 0, 'se intenta al cargar');
    await page.evaluate(() => {
      HTMLMediaElement.prototype.play = window.realPlay;
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await page.waitForSelector('.world-loop.is-playing', { timeout: 3000 });
    assert.equal(await videoOpacity(page), '1');
  });

  for (const [i, view] of ['hof', 'dex', 'ach', 'stats'].entries()) {
    await test(`teclado: Intro en el botón ${view} abre su vista y al cerrar vuelve el foco`, { size: desk }, async (page) => {
      await page.focus('#display-repo');
      for (let n = 0; n <= i; n += 1) await page.keyboard.press('Tab');
      assert.equal(await page.evaluate(() => document.activeElement.dataset.hofView), view);
      await page.keyboard.press(i % 2 ? 'Space' : 'Enter');
      await page.waitForSelector('#hof-modal[open]');
      assert.equal(await page.$eval('.hof-view[aria-selected="true"]', (b) => b.dataset.view), view);
      await page.keyboard.press('Escape');
      await page.waitForFunction(() => !document.querySelector('#hof-modal').open);
      assert.equal(await page.evaluate(() => document.activeElement.dataset.hofView), view);
      assert.match(page.url(), /\/shell\//, 'no ha entrado en el combate');
    });
  }
  await test('las flechas desde un botón vuelven al selector', { size: desk }, async (page) => {
    await page.focus('[data-hof-view="dex"]');
    await page.keyboard.press('ArrowRight');
    assert.equal(await page.evaluate(() => document.activeElement === document.body), true);
    assert.equal(await page.$$eval('.trainer-slot', (s) => s.findIndex((e) => e.classList.contains('is-selected'))), 1);
  });
  await test('lector de pantalla: grupo con título y botones con nombre', { size: desk, lang: 'en' }, async (page) => {
    const root = await page.$('.progress-nav');
    const tree = await page.accessibility.snapshot({ root, interestingOnly: false });
    const names = [];
    const walk = (n) => { if (n.role === 'button') names.push(n.name); n.children?.forEach(walk); };
    walk(tree);
    assert.equal(tree.name.toLowerCase(), 'your progress');
    assert.deepEqual(names, ['Hall of Fame', 'Pokédex', 'Achievements', 'Statistics']);
  });
} finally {
  await browser.close();
  server.kill();
}
console.log(`\n${ok} ok, ${failed} fallos`);
process.exit(failed ? 1 : 0);
