// Sprites frontales (los de combate) de cada especie, sacados de las gráficas de la propia
// ROM: el decomp y el commit exactos con los que se compila cada content pack.
// Ver docs/front-sprites.md y runner/sprites/front/*/SOURCE.json.
//
// El id es el que guarda el historial (Mon.id): el ID interno de especie de Rojo Fuego en
// Red/Gold y el ID de la expansión en Steven/Cintia. Se elige el juego de sprites por el
// lector del equipo (history-team.js), no por el nombre del juego.

const SETS = {
  'gen3-party': {
    dir: 'pokefirered-037335f',
    max: 411,
    // 252–276: huecos de Rojo Fuego sin especie.
    missing: (id) => id >= 252 && id <= 276,
  },
  'steven-archive': {
    dir: 'expansion-8fb02c6',
    max: 493,
    missing: () => false,
  },
};

// Unown: la letra depende de la personalidad, que el historial no guarda.
const UNOWN = 201;

/** Ruta relativa a runner/ del sprite frontal, o null si no hay uno fiable para ese id. */
export function frontSpritePath(reader, speciesId) {
  const set = SETS[reader];
  if (!set || !Number.isInteger(speciesId) || speciesId < 1 || speciesId > set.max) return null;
  if (speciesId === UNOWN || set.missing(speciesId)) return null;
  return `sprites/front/${set.dir}/${speciesId}.png`;
}

/** URL del sprite frontal, o null. */
export function frontSpriteUrl(reader, speciesId, base = new URL('./', import.meta.url)) {
  const path = frontSpritePath(reader, speciesId);
  return path ? new URL(path, base).href : null;
}

export const FRONT_SPRITE_SETS = Object.freeze(
  Object.fromEntries(Object.entries(SETS).map(([reader, { dir, max }]) => [reader, { dir, max }])),
);
