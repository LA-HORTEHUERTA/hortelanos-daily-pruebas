// Una especie, un solo número, aunque el daily haya cambiado de ROM.
//
// Rojo Fuego (lector 'gen3-party') y la expansión (lector 'steven-archive') numeran igual hasta el
// 251, pero no Hoenn: Treecko es el 277 en Rojo Fuego y el 252 en la expansión, y el 277 de la
// expansión es Swellow. Daily Red y Daily Gold tienen días de las dos ROM en el mismo historial,
// así que todo lo que CUENTA especies entre días (Pokédex, logros) pasa antes por speciesKey.
//
// El historial guardado no se toca: cada día conserva los ids de su ROM, y con ellos se eligen su
// nombre y su sprite. El número común es el de la expansión, que es el de la Pokédex Nacional.

// Posición i → especie 277 + i de Rojo Fuego. Comprobada contra las listas de nombres de las dos ROM
// en scripts/test-mixed-history.mjs.
const GEN3_FIRST = 277;
const GEN3_HOENN = [
  252, 253, 254, 255, 256, 257, 258, 259, 260, 261, 262, 263, 264, 265, 266, 267, 268, 269, 270, 271,
  272, 273, 274, 275, 290, 291, 292, 276, 277, 285, 286, 327, 278, 279, 283, 284, 320, 321, 300, 301,
  352, 343, 344, 299, 324, 302, 339, 340, 370, 341, 342, 349, 350, 318, 319, 328, 329, 330, 296, 297,
  309, 310, 322, 323, 363, 364, 365, 331, 332, 361, 362, 337, 338, 298, 325, 326, 311, 312, 303, 307,
  308, 333, 334, 360, 355, 356, 315, 287, 288, 289, 316, 317, 357, 293, 294, 295, 366, 367, 368, 359,
  353, 354, 336, 335, 369, 304, 305, 306, 351, 313, 314, 345, 346, 347, 348, 280, 281, 282, 371, 372,
  373, 374, 375, 376, 377, 378, 379, 382, 383, 384, 380, 381, 385, 386, 358,
];

/**
 * Número común de una especie guardada. `reader` es el del día (teamReaderForDay): dice de qué ROM
 * es el id. Los ids que no son de Hoenn en Rojo Fuego (y todos los de la expansión) quedan igual.
 */
export function speciesKey(reader, id) {
  if (reader !== 'gen3-party') return id;
  return GEN3_HOENN[id - GEN3_FIRST] ?? id;
}
