# Entrega 3.2.1: Daily Red y Daily Gold en el motor común

**Sin publicar: no hay etiqueta ni release hasta el OK de Javier.**

## Subida de versión: 3.2.0 → 3.2.1

En los mismos sitios que lista `docs/ENTREGA-3.0.1.md`, más `catalog/catalog-v2.preview.json` (se regenera). Notas del modal: `docs/launcher-releases/3.2.1.md`.

## Qué cambia

Red 0.3.0 y Gold 0.2.0 dejan la ROM de Rojo Fuego (`dailyred-conf-v2+status-v1`) y pasan a la expansión (`dailymax-conf-v1+status-v1`), la de Steven y Cintia. **El mismo número de especie es otro Pokémon en cada ROM** (Treecko: 277 y 252), y un historial puede tener días de las dos.

- **Lector por día** (`teamReaderForDay`, `runner/history-team.js`): con referencia `pack`, el de ese pack; sin ella, el de los packs v1 del juego. `teamReaderFor(manifest)` queda solo para leer la RAM de la ROM instalada.
- **Archivo de días pasados** (`runner/archive-origin.js`): generar el equipo de una fecha antigua con la ROM nueva daría otros seis Pokémon. Para esas fechas se enseña el equipo guardado en el historial o se dice que la versión anterior ya no está disponible, y no se puede luchar.
- **`archiveSince`** (catálogo, solo Red y Gold): primer día con la ROM nueva en la web. Decide las fechas que el jugador no jugó. Sin ese dato, todas las anteriores a su primer día con la ROM nueva cuentan como antiguas.
- **Caché del archivo**: una clave por ROM; las de otras ROM se quitan. No es historial: se vuelve a generar.
- **Pokédex y logros** (`runner/species-id.js`): las especies se cuentan por el número nacional. En Red y Gold cambia el Nº que se ve de los Pokémon de Hoenn (Blaziken, 282 → 257); nombres, sprites y cuentas, no.
- **Unir historiales**: un día sin equipo no se completa con el de otra ROM, y un combate a medias de la antigua se cierra como antiguo aunque el juego se haya actualizado.

El historial guardado no se reescribe en ningún caso.

## Orden para publicar

1. Hecho: `dailyred-v0.3.0` y `dailygold-v0.2.0` publicadas en `hortelanos-rooms`.
2. Hecho: `node scripts/gen-catalog-v2.mjs --activate dailyred,dailygold --since <día en que se fusiona en web, hora de España>`. Cambia repo, protocolo y fecha a la vez.
3. Hecho: `node scripts/publish-pack.mjs dailyred` y `node scripts/publish-pack.mjs dailygold`: descargan las releases, las comprueban y sustituyen `games/`.
4. Fusionar con la CI en verde y, después, etiquetar: el escritorio lleva el catálogo dentro, así que tienen que estar activados **antes** de compilar.

## Escritorio

- La 3.2.0 busca Red y Gold en sus repos de siempre con `content-v`: no ve las releases nuevas y se queda con las suyas. Si le llegara un pack nuevo, lo rechaza porque pide la 3.2.1 y no toca el instalado.
- La 3.2.1 con el pack antiguo aún instalado funciona como la 3.2.0 hasta que se baja el nuevo.

## Pruebas

`npm run test:web` (incluye `test:mixed-history`) y `npm run test:rust`.

## Pendiente: numeración de especies en el ranking

Decidido el 29/12/2026: se publica sin tocar el Worker y se arregla después.

- **Qué pasa.** Desde la 3.2.1, los equipos de Red y Gold que recibe `POST /win` llevan los números de la expansión; los de antes (y los de quien siga en la 3.2.0) llevan los de Rojo Fuego. `SPECIES_MAX` es 411 para los dos juegos, así que se aceptan todos, y `/stats/pokemon` suma por número entre días: el 277 junta a Treecko y a Swellow. Además, un mismo día puede haber equipos de las dos ROM y solo cuenta el más enviado.
- **A qué no afecta.** Victorias, puestos y rachas. El lanzador no consulta `/stats/pokemon`.
- **No se pierde nada.** El equipo antiguo de cada fecha se puede recalcular con su semilla (`runner/team-preview.js`), así que los datos ya guardados se pueden clasificar después.
- **Propuesta.**
  1. El lanzador envía con el equipo la versión del pack (`content_version`), y `day_teams` la guarda en una columna nueva que forma parte de su clave.
  2. `/stats/pokemon` convierte los equipos antiguos al número nacional con la tabla de `runner/species-id.js` antes de sumar.
  3. Las filas sin versión se clasifican comparándolas con el equipo antiguo de esa fecha.
  4. `SPECIES_MAX` de Red y Gold pasa a 386 para los equipos nuevos.
