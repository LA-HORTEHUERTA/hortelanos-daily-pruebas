// Equipos posibles del rival: la lista plegada bajo la consola y su copia en formato Showdown.
// Todo sale de rival-teams-data.js (scripts/gen-rival-teams.mjs): un daily sin datos no enseña nada.
// Nunca se dice ni se marca cuál toca un día: aquí no se sabe la fecha ni la semilla.

import { RIVAL_TEAMS } from './rival-teams-data.js';
import { frontSpritePath } from './front-sprites.js';
import { copyText } from '../shell/feedback.js';
import { lang } from '../shared/i18n.js';

export const STATS = ['hp', 'atk', 'def', 'spa', 'spd', 'spe']; // orden de Showdown
const STAT_EN = { hp: 'HP', atk: 'Atk', def: 'Def', spa: 'SpA', spd: 'SpD', spe: 'Spe' };
const STAT_ES = { hp: 'PS', atk: 'Ataque', def: 'Defensa', spa: 'At. Esp.', spd: 'Def. Esp.', spe: 'Velocidad' };
// Orden de tipos de la fórmula de Poder Oculto (3.ª y 4.ª generación).
const HP_TYPES = [
  ['Fighting', 'LUCHA'], ['Flying', 'VOLADOR'], ['Poison', 'VENENO'], ['Ground', 'TIERRA'], ['Rock', 'ROCA'],
  ['Bug', 'BICHO'], ['Ghost', 'FANTASMA'], ['Steel', 'ACERO'], ['Fire', 'FUEGO'], ['Water', 'AGUA'],
  ['Grass', 'PLANTA'], ['Electric', 'ELÉCTRICO'], ['Psychic', 'PSÍQUICO'], ['Ice', 'HIELO'], ['Dragon', 'DRAGÓN'],
  ['Dark', 'SINIESTRO'],
];
const HIDDEN_POWER = 'Hidden Power';

export const rivalTeamsFor = (gameId) => (Object.hasOwn(RIVAL_TEAMS, gameId) ? RIVAL_TEAMS[gameId] : null);

/** { en, es } del tipo de Poder Oculto con estos IVs. */
export function hiddenPowerType(ivs) {
  const bits = ['hp', 'atk', 'def', 'spe', 'spa', 'spd'].reduce((sum, k, i) => sum + ((ivs[k] & 1) << i), 0);
  const [en, es] = HP_TYPES[Math.floor((bits * 15) / 63)];
  return { en, es };
}

/** El equipo, o uno solo de sus grupos (`{ groups: [grupo] }`), como lo exporta Showdown, en inglés y sin cabecera. */
export function showdownPaste(team) {
  return `${team.groups.flatMap((g) => g.pokemon).map((mon) => {
    const evs = STATS.filter((k) => mon.evs[k]).map((k) => `${mon.evs[k]} ${STAT_EN[k]}`);
    const ivs = STATS.filter((k) => mon.ivs[k] !== 31).map((k) => `${mon.ivs[k]} ${STAT_EN[k]}`);
    return [
      `${mon.species.en}${mon.gender ? ` (${mon.gender})` : ''}${mon.item ? ` @ ${mon.item.en}` : ''}`,
      `Ability: ${mon.ability.en}`,
      mon.level !== 100 && `Level: ${mon.level}`,
      mon.shiny && 'Shiny: Yes',
      evs.length && `EVs: ${evs.join(' / ')}`,
      `${mon.nature.en} Nature`,
      ivs.length && `IVs: ${ivs.join(' / ')}`,
      ...mon.moves.map((m) => `- ${m.en}${m.en === HIDDEN_POWER ? ` [${hiddenPowerType(mon.ivs).en}]` : ''}`),
    ].filter(Boolean).join('\n');
  }).join('\n\n')}\n`;
}

export const evsText = (evs) => STATS.filter((k) => evs[k]).map((k) => `${evs[k]} ${STAT_ES[k]}`).join(' · ') || 'Ninguno';

export function ivsText(ivs) {
  const other = STATS.filter((k) => ivs[k] !== 31).map((k) => `${STAT_ES[k]} ${ivs[k]}`);
  return other.length ? `${other.join(' · ')} (el resto, 31)` : '31 en todo';
}

export const generationText = (gen) => `${gen}.ª generación`;
export const copiedText = (gen) => `Copiado. En Showdown, elige un formato de ${generationText(gen)}.`;
export const MANUAL_COPY_TEXT = 'No se pudo copiar. Copia tú el texto marcado.';

// --- Pintado ----------------------------------------------------------------------------------

function element(doc, tag, className, text) {
  const node = doc.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function monCard(doc, mon, spriteSet) {
  const card = element(doc, 'li', 'rival-mon');
  const head = element(doc, 'div', 'rival-mon-head');
  const path = frontSpritePath(null, mon.species.id, spriteSet);
  if (path) {
    const img = element(doc, 'img', 'rival-sprite');
    img.alt = '';
    img.width = img.height = 64;
    img.loading = 'lazy';
    img.addEventListener('error', () => img.remove());
    img.src = new URL(path, import.meta.url).href;
    head.append(img);
  }
  const title = element(doc, 'div');
  const name = element(doc, 'p', 'rival-name', mon.species[lang()]);
  if (mon.gender) {
    const gender = element(doc, 'span', 'rival-gender', mon.gender === 'M' ? ' ♂' : ' ♀');
    gender.setAttribute('aria-label', mon.gender === 'M' ? ' macho' : ' hembra');
    name.append(gender);
  }
  title.append(name, element(doc, 'p', 'rival-level', `Nv. ${mon.level}${mon.shiny ? ' · ★ Variocolor' : ''}`));
  head.append(title);

  const facts = element(doc, 'dl', 'rival-facts');
  for (const [term, value] of [
    ['Objeto', mon.item?.[lang()] ?? 'Ninguno'],
    ['Habilidad', mon.ability[lang()]],
    ['Naturaleza', mon.nature[lang()]],
    ['EVs', evsText(mon.evs)],
    ['IVs', ivsText(mon.ivs)],
  ]) {
    const row = element(doc, 'div');
    row.append(element(doc, 'dt', '', term), element(doc, 'dd', '', value));
    facts.append(row);
  }

  const moves = element(doc, 'ul', 'rival-moves');
  moves.append(...mon.moves.map((m) => element(doc, 'li', '',
    m.en === HIDDEN_POWER ? `${m[lang()]} · ${hiddenPowerType(mon.ivs)[lang()]}` : m[lang()])));

  card.append(head, facts, moves);
  return card;
}

/** Fila de «Copiar paste». Si no se puede copiar, deja el texto a la vista y marcado. */
function copyRow(doc, team, gen, name) {
  const row = element(doc, 'div', 'rival-copy');
  const button = element(doc, 'button', 'button button-quiet rival-copy-button', 'Copiar paste');
  button.type = 'button';
  const status = element(doc, 'p', 'rival-copy-status');
  status.setAttribute('role', 'status');
  const manual = element(doc, 'textarea', 'rival-paste');
  manual.readOnly = true;
  manual.hidden = true;
  manual.rows = 8;
  manual.setAttribute('aria-label', `Paste del equipo de ${name}`);
  button.addEventListener('click', async () => {
    const text = showdownPaste(team);
    const select = () => {
      manual.value = text;
      manual.hidden = false;
      manual.focus();
      manual.select();
      manual.scrollTop = 0; // que se vea desde el principio
    };
    const copied = await copyText(text, {
      clipboard: doc.defaultView.navigator.clipboard,
      legacyCopy: () => { select(); return doc.execCommand('copy'); },
    });
    if (copied) {
      const hadFocus = doc.activeElement === manual;
      manual.hidden = true;
      if (hadFocus) button.focus();
    }
    else select();
    status.textContent = copied ? copiedText(gen) : MANUAL_COPY_TEXT;
  });
  row.append(button, element(doc, 'span', 'rival-gen', generationText(gen)), status, manual);
  return row;
}

/**
 * Pinta los equipos de `gameId` en `root` (un <details> cerrado con su <summary>). Las fichas y sus
 * imágenes no se crean hasta que se abre.
 */
export function mountRivalTeams(root, gameId, spriteSet) {
  const data = rivalTeamsFor(gameId);
  if (!root || !data) return;
  const doc = root.ownerDocument;
  const several = data.teams.length > 1;
  root.querySelector('summary').textContent = several ? 'Equipos posibles del rival' : 'Equipo del rival';
  const body = root.querySelector('.rival-body');
  const paint = () => {
    if (!root.open || body.childElementCount) return;
    if (several) body.append(element(doc, 'p', 'rival-lead', 'Equipos que te pueden tocar. Cuál sale hoy, lo ves en el combate.'));
    for (const team of data.teams) {
      const section = element(doc, 'section', 'rival-team');
      section.append(element(doc, 'h3', 'rival-title', team.title));
      // Con varios grupos nunca salen juntos: cada uno se copia por separado.
      const split = team.groups.length > 1;
      if (!split) section.append(copyRow(doc, team, data.gen, team.title));
      for (const group of team.groups) {
        if (group.title) section.append(element(doc, 'h4', 'rival-group', group.title));
        if (split) section.append(copyRow(doc, { groups: [group] }, data.gen, `${team.title} (${group.title})`));
        const list = element(doc, 'ul', 'rival-mons');
        list.append(...group.pokemon.map((mon) => monCard(doc, mon, spriteSet)));
        section.append(list);
      }
      body.append(section);
    }
  };
  root.addEventListener('toggle', paint);
  // Con la partida abierta el emulador se queda con las teclas: aquí dentro, Tab, Enter y Espacio son de la página.
  for (const type of ['keydown', 'keypress', 'keyup']) root.addEventListener(type, (e) => e.stopPropagation());
  root.hidden = false;
  paint();
}
