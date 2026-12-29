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

`catalog.json` sigue apuntando a los packs antiguos: se activa cuando las dos releases existan en `hortelanos-rooms`.

1. Publicar `dailyred-v0.3.0` y `dailygold-v0.2.0` en `hortelanos-rooms` (ni borrador ni pre-release).
2. `node scripts/gen-catalog-v2.mjs --activate dailyred,dailygold --since <día en que se fusiona en web>`. Cambia repo, protocolo y fecha a la vez.
3. `node scripts/publish-pack.mjs dailyred` y `node scripts/publish-pack.mjs dailygold`: descargan las releases, las comprueban y sustituyen `games/`.
4. CI en verde, fusionar y, después, etiquetar: el escritorio lleva el catálogo dentro, así que tienen que estar activados **antes** de compilar.

## Escritorio

- La 3.2.0 busca Red y Gold en sus repos de siempre con `content-v`: no ve las releases nuevas y se queda con las suyas. Si le llegara un pack nuevo, lo rechaza porque pide la 3.2.1 y no toca el instalado.
- La 3.2.1 con el pack antiguo aún instalado funciona como la 3.2.0 hasta que se baja el nuevo.

## Pruebas

`npm run test:web` (incluye `test:mixed-history`) y `npm run test:rust`.
