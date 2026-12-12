# Sprites frontales de los Pokémon

Para el historial, la tarjeta y el Hall of Fame se usa el sprite frontal de cada Pokémon, el mismo que se ve en combate. Se sacan de las gráficas de la propia ROM: el decomp y el commit exactos con los que se compila cada content pack. No se usan sprites de webs ni generados.

| Carpeta | Fuente | Packs | Id |
|---|---|---|---|
| `runner/sprites/front/pokefirered-037335f/` | [pret/pokefirered](https://github.com/pret/pokefirered) `037335f4c725d7c9aecdac87066f2002b4bd7e14` | Daily Red 0.2.1 y 0.2.2, Daily Gold 0.1.17 | ID interno de Rojo Fuego (1–411; 252–276 son huecos) |
| `runner/sprites/front/expansion-8fb02c6/` | [rh-hideout/pokeemerald-expansion](https://github.com/rh-hideout/pokeemerald-expansion) `8fb02c6f2b81271e795d3f6aca61733fec739016` | Daily Steven 0.1.11, Daily Cintia 0.1.3 | ID de la expansión (1–493) |

Cada carpeta lleva un `SOURCE.json` con el commit, las reglas y lo que falta. La función que da el sprite es `frontSpritePath(lector, id)` de [front-sprites.js](../runner/front-sprites.js); el lector es el de `teamReaderFor(manifest)`, así que vale para cualquier daily nuevo de una de estas dos familias.

## Cómo se ha comprobado el origen

- El commit sale del script de cada pack en la etiqueta publicada: `scripts/get-pokefirered.sh` (`PRET_COMMIT`) en Red y Gold, y `scripts/get-expansion.sh` (`RHH_COMMIT`) en Steven y Cintia.
- Ningún pack sobrescribe gráficos de Pokémon. Los parches de Red y Gold (`patches/pokefirered-dailyred.patch`) no tocan `graphics/pokemon/` ni las tablas de sprites o paletas. El parche de Hall of Legends (idéntico en Steven y Cintia) y sus `overlay/` tampoco. El parche cambia `include/config/pokemon.h`, pero no `P_GBA_STYLE_SPECIES_GFX`, que queda en FALSE. Por eso la ROM usa `anim_front.png` + `normal.pal` y no las variantes `_gba`.
- La relación entre id, sprite y paleta se lee de la propia fuente, sin adivinar rutas. En Rojo Fuego sale de `front_pic_table.h`, `palette_table.h` y `src/data/graphics/pokemon.h`. En la expansión sale de `species_info/gen_*_families.h`, expandiendo sus macros (ARCEUS, MOTHIM), y de `src/data/graphics/pokemon.h`, en la rama de compilación activa.

## Reglas

- **Paleta normal** (`normal.pal`), nunca la shiny, con 5 bits por canal, como la guarda la ROM. En el PNG cada canal se pasa a 8 bits como `(c << 3) | (c >> 2)`.
- **Primer fotograma** si el sprite está animado (en la expansión, `anim_front.png` lleva dos).
- **DEOXYS en Red y Gold (410): segundo fotograma.** Rojo Fuego copia el segundo encima del primero (`DuplicateDeoxysTiles`), así que en combate se ve la Forma Ataque. En la expansión (386) se ve la Forma Normal.
- **CASTFORM en Red y Gold (385): forma normal.** El sprite es la concatenación de las cuatro formas (`spritesheet_rules.mk`) y la primera es la normal.
- **Unown no tiene sprite:** la letra depende de la personalidad. Desde el paso 6b el historial la guarda, pero todavía no se usa para elegir la letra.
- PNG indexado de 64×64 con el índice 0 transparente.

## Comprobación contra el juego

Se compararon con capturas reales de partidas de los cuatro juegos, hechas en el launcher con los packs instalados. Primero se reduce la pantalla del juego a 240×160. Después se busca dónde encaja el sprite y se compara cada píxel en el espacio de color de la GBA, con 5 bits por canal. Hay que comparar así porque el emulador del navegador entrega la imagen en RGB565, de modo que un verde 29/31 sale como 235 y no como 239.

| Captura | Especie | Paleta normal | Paleta shiny |
|---|---|---|---|
| Cintia, combate | SPIRITOMB (rival) | **100 %** | 7,8 % |
| Cintia, datos | NINETALES | **100 %** (fotograma 2: la pantalla de datos estaba animando) | 4,5 % |
| Steven, combate | BLAZIKEN (rival) | **99,9 %** | 16,0 % |
| Steven, combate | SKARMORY (rival) | **92,3 %** (la tapa la caja de vida) | 14,0 % |
| Steven, datos | LAPRAS | **100 %** | 19,3 % |
| Red, combate | PIKACHU (rival) | **100 %** | 15,9 % |
| Red, datos | WHISCASH | **100 %** | 34,8 % |
| Gold, datos | CLAYDOL | **100 %** | 84,4 % |
| Gold, combate | GYARADOS (rival) | 28,5 % | **100 %**: ese GYARADOS rojo es shiny en el juego |

La pantalla de datos de Rojo Fuego y la de la expansión dibujan el sprite volteado en horizontal; el combate, no. Los sprites guardados están en la orientación del combate.

## Límites

- **Sexo:** en la expansión hay 88 especies con sprite de hembra distinto (GARCHOMP, BLAZIKEN, HIPPOWDON…). La ROM no guarda el sexo en el bloque de archivo, así que se muestra el sprite por defecto. Desde el paso 6b el historial guarda la personalidad leída de `gPlayerParty`; falta cruzarla con la proporción de sexos de cada especie y extraer los sprites de hembra.
- **Shiny:** se usa siempre la paleta normal, por decisión. Los dos lectores ya saben si un Pokémon es shiny, por si algún día se quiere mostrar.
- **SPINDA:** Rojo Fuego dibuja sus manchas según la personalidad (`DrawSpindaSpots`), así que el sprite guardado no lleva las manchas de cada ejemplar (la personalidad ya se guarda desde el paso 6b; dibujarlas está pendiente). En la expansión no lo he comprobado.
- **Formas que cambian en combate** (Castform con el tiempo, Giratina con el Griseous Orb, Arceus con tablas): se usa la forma con la que se guarda el equipo. Si la ROM guarda un id de forma fuera de rango, no hay sprite.

## Repetirlo

Si un pack cambia el commit del decomp, o aparece un daily de otra familia, hay que volver a extraer. Se descargan con `git sparse-checkout` las tablas y los `front.png`, `anim_front.png`, `normal.pal` y `shiny.pal` del commit exacto, y se ejecuta:

```
python -I scripts/extract-front-sprites.py pfr <árbol pokefirered> runner/sprites/front/pokefirered-<commit7> informe.json
python -I scripts/extract-front-sprites.py exp <árbol expansión> runner/sprites/front/expansion-<commit7> informe.json
```

Necesita Python 3 y Pillow. Después: actualizar `runner/front-sprites.js` y el `SOURCE.json`, y volver a comparar con capturas del juego.
