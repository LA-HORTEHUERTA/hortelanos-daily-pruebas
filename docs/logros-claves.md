# Logros 3.1: familias, niveles y claves

Generado del código (`runner/achievements.js`, tabla `ACHIEVEMENTS`) con los dailies del catálogo actual. Las claves son estables: el umbral forma parte de la clave, así que **no se cambian**. Un daily nuevo suma sus claves `<familia>:<daily>…` solo, sin código.

Dailies del catálogo: `dailygold`, `dailyred`, `dailysteven`, `dailycintia`. Con variantes visibles del rival (según las tablas de `rival-variant.js`): `dailysteven`, `dailycintia`.

Notas:
- «Oculto»: no sale en `evaluateAll` ni en la pantalla hasta conseguirlo (los niveles ocultos salen en la rejilla como «???», sin número).
- `variants:<daily>` solo se genera para dailies cuyo historial tenga una ROM con variantes visibles conocidas.
- `secret:<id>` lo declara la tabla de variantes del rival; solo existe cuando se consigue. Aquí no se listan sus ids.
- Fechas: siempre la clave `YYYY-MM-DD` del día del historial. `noLoss` y `lastStand` cuentan desde el 13/12/2026 (`FINAL_SINCE`).

| # | Familia | Nombre | Ámbito | Niveles (umbral) | Oculto | Desde | Icono | Claves emitidas |
|---|---|---|---|---|---|---|---|---|
| 1 | `firstTry` | A la primera: JEFE | por daily | — | no | — | tarjeta de siempre | `firstTry:dailygold` `firstTry:dailyred` `firstTry:dailysteven` `firstTry:dailycintia` |
| 2 | `complete` | Todos los jefes | global | — | no | — | tarjeta de siempre | `complete` |
| 3 | `secret` | (oculto) | por variante | — | sí | — | tarjeta de siempre | `secret:<id>` |
| 4 | `wins` | Cosecha | global | bronce 10, plata 50, oro 150, maestro 365 (oculto) | solo maestro | — | berry_pouch.png | `wins:10` `wins:50` `wins:150` `wins:365` |
| 5 | `winsIn` | Veterano de JEFE | por daily | bronce 10, plata 50, oro 100 | no | — | sprite del jefe | `winsIn:dailygold:10` `winsIn:dailygold:50` `winsIn:dailygold:100` `winsIn:dailyred:10` `winsIn:dailyred:50` `winsIn:dailyred:100` `winsIn:dailysteven:10` `winsIn:dailysteven:50` `winsIn:dailysteven:100` `winsIn:dailycintia:10` `winsIn:dailycintia:50` `winsIn:dailycintia:100` |
| 6 | `firstWin` | Primera cosecha | global | — | no | — | miracle_seed.png | `firstWin` |
| 7 | `winStreak` | En racha: JEFE | por daily | bronce 3, plata 7, oro 14, maestro 30 (oculto) | solo maestro | — | fire_stone.png | `winStreak:dailygold:3` `winStreak:dailygold:7` `winStreak:dailygold:14` `winStreak:dailygold:30` `winStreak:dailyred:3` `winStreak:dailyred:7` `winStreak:dailyred:14` `winStreak:dailyred:30` `winStreak:dailysteven:3` `winStreak:dailysteven:7` `winStreak:dailysteven:14` `winStreak:dailysteven:30` `winStreak:dailycintia:3` `winStreak:dailycintia:7` `winStreak:dailycintia:14` `winStreak:dailycintia:30` |
| 8 | `playDays` | Constancia | global | bronce 7, plata 30, oro 100, maestro 365 (oculto) | solo maestro | — | leftovers.png | `playDays:7` `playDays:30` `playDays:100` `playDays:365` |
| 9 | `playStreak` | Ni un día sin huerto | global | bronce 7, plata 30, oro 100, maestro 365 (oculto) | solo maestro | — | fresh_water.png | `playStreak:7` `playStreak:30` `playStreak:100` `playStreak:365` |
| 10 | `anyWinStreak` | Racha de cosecha | global | bronce 7, plata 30, oro 100 | no | — | sitrus_berry.png | `anyWinStreak:7` `anyWinStreak:30` `anyWinStreak:100` |
| 11 | `fullHouse` | Pleno al huerto | global | bronce 1, plata 5, oro 25, maestro 100 (oculto) | solo maestro | — | master_ball.png | `fullHouse:1` `fullHouse:5` `fullHouse:25` `fullHouse:100` |
| 12 | `weekTour` | Gira semanal | global | bronce 1, plata 4, oro 12 | no | — | town_map.png | `weekTour:1` `weekTour:4` `weekTour:12` |
| 13 | `perfectWeek` | Semana redonda: JEFE | por daily | — | no | — | big_pearl.png | `perfectWeek:dailygold` `perfectWeek:dailyred` `perfectWeek:dailysteven` `perfectWeek:dailycintia` |
| 14 | `dex` | Pokédex de JEFE | por daily | bronce 25, plata 100, oro 250, maestro 300 (oculto) | solo maestro | — | poke_ball.png | `dex:dailygold:25` `dex:dailygold:100` `dex:dailygold:250` `dex:dailygold:300` `dex:dailyred:25` `dex:dailyred:100` `dex:dailyred:250` `dex:dailyred:300` `dex:dailysteven:25` `dex:dailysteven:100` `dex:dailysteven:250` `dex:dailysteven:300` `dex:dailycintia:25` `dex:dailycintia:100` `dex:dailycintia:250` `dex:dailycintia:300` |
| 15 | `loyal` | Compañero fiel: JEFE | por daily | bronce 3, plata 5, oro 10 | no | — | soothe_bell.png | `loyal:dailygold:3` `loyal:dailygold:5` `loyal:dailygold:10` `loyal:dailyred:3` `loyal:dailyred:5` `loyal:dailyred:10` `loyal:dailysteven:3` `loyal:dailysteven:5` `loyal:dailysteven:10` `loyal:dailycintia:3` `loyal:dailycintia:5` `loyal:dailycintia:10` |
| 16 | `variants` | Todos los caminos: JEFE | por daily | — | no | — | sello del rival | `variants:dailysteven` `variants:dailycintia` |
| 17 | `allVariants` | Coleccionista de sellos | global | — | no | — | star_piece.png | `allVariants` |
| 18 | `allFirstTry` | A la primera, en todos | global | — | no | — | quick_claw.png | `allFirstTry` |
| 19 | `noLoss` | Sin bajas: JEFE | por daily | bronce 1, plata 5, oro 20 | no | 2026-12-13 | full_restore.png | `noLoss:dailygold:1` `noLoss:dailygold:5` `noLoss:dailygold:20` `noLoss:dailyred:1` `noLoss:dailyred:5` `noLoss:dailyred:20` `noLoss:dailysteven:1` `noLoss:dailysteven:5` `noLoss:dailysteven:20` `noLoss:dailycintia:1` `noLoss:dailycintia:5` `noLoss:dailycintia:20` |
| 20 | `lastStand` | Por los pelos: JEFE | por daily | — | no | 2026-12-13 | focus_band.png | `lastStand:dailygold` `lastStand:dailyred` `lastStand:dailysteven` `lastStand:dailycintia` |
| 21 | `early` | Madrugador | global | — | no | — | poke_flute.png | `early` |
| 22 | `nightOwl` | Noctámbulo | global | — | no | — | moon_stone.png | `nightOwl` |
| 23 | `dateXmas` | Turrón y Poké Balls | global | — | sí | — | rare_candy.png | `date:xmas` |
| 24 | `dateTuesday13` | Martes y 13 | global | — | sí | — | cleanse_tag.png | `date:tuesday13` |
| 25 | `meta` | Vitrina | global | bronce 10, plata 25, oro 50, maestro 100 (oculto) | solo maestro | — | nugget.png | `meta:10` `meta:25` `meta:50` `meta:100` |

Hasta la 3.2: 25 familias y 116 claves.

## Familias nuevas (3.3.0, aprobadas por Javier el 29/12/2026)

Van en `ACHIEVEMENTS_33` (`runner/achievements.js`), con las mismas reglas; la pantalla usa `ALL_ACHIEVEMENTS`, que las pone antes de `meta`. Ninguna clave de la lista anterior cambia; `meta` cuenta también estas, así que su fecha puede adelantarse (nunca perderse).

| # | Familia | Nombre | Ámbito | Niveles (umbral) | Oculto | Desde | Icono | Claves emitidas |
|---|---|---|---|---|---|---|---|---|
| 26 | `fullHouseStreak` | Pleno tras pleno | global | bronce 2, plata 3, oro 7 | no | — | ultra_ball.png | `fullHouseStreak:2` `fullHouseStreak:3` `fullHouseStreak:7` |
| 27 | `untouched` | Ni un rasguño: JEFE | por daily | — | sí | 2026-12-13 | max_revive.png | `untouched:dailygold` `untouched:dailyred` `untouched:dailysteven` `untouched:dailycintia` |
| 28 | `dateNye` | Las uvas, después | global | — | sí | — | bluk_berry.png | `date:nye` |
| 29 | `dateNewYear` | Año nuevo, equipo nuevo | global | — | sí | — | premier_ball.png | `date:newyear` |
| 30 | `shinyWin` | ¿Has visto eso? | global | — | sí | — | stardust.png | `shinyWin` |
| 31 | `noLossStreak` | Impecables: JEFE | por daily | bronce 2, plata 3, oro 5 | no | 2026-12-13 | silk_scarf.png | `noLossStreak:dailygold:2` `noLossStreak:dailygold:3` `noLossStreak:dailygold:5` `noLossStreak:dailyred:2` `noLossStreak:dailyred:3` `noLossStreak:dailyred:5` `noLossStreak:dailysteven:2` `noLossStreak:dailysteven:3` `noLossStreak:dailysteven:5` `noLossStreak:dailycintia:2` `noLossStreak:dailycintia:3` `noLossStreak:dailycintia:5` |
| 32 | `noLossAll` | Nadie se queda atrás | global | — | no | 2026-12-13 | sacred_ash.png | `noLossAll` |
| 33 | `itemsWon` | Mochila de campeón | global | bronce 15, plata 30, oro 40 | no | — | coin_case.png | `itemsWon:15` `itemsWon:30` `itemsWon:40` |
| 34 | `movesWon` | Repertorio | global | bronce 100, plata 200, oro 300 | no | — | tm01.png | `movesWon:100` `movesWon:200` `movesWon:300` |
| 35 | `monthWins` | Mes de cosecha | global | bronce 15, plata 40, oro 75 | no | — | big_mushroom.png | `monthWins:15` `monthWins:40` `monthWins:75` |
| 36 | `variantLoyal` | Viejos conocidos: JEFE · VARIANTE | por variante del rival | — | no | — | sello del rival (respaldo: tea.png) | `variantLoyal:dailysteven:aura` `variantLoyal:dailysteven:blasco` `variantLoyal:dailycintia:dp` `variantLoyal:dailycintia:pt` `variantLoyal:dailycintia:new` |
| 37 | `everyWeekday` | Siete días, siete victorias: JEFE | por daily | — | no | — | vs_seeker.png | `everyWeekday:dailygold` `everyWeekday:dailyred` `everyWeekday:dailysteven` `everyWeekday:dailycintia` |
| 38 | `anniversary` | Aniversario | global | bronce 1, plata 2, oro 3 (años, ocultos) | sí | — | lava_cookie.png | `anniversary:1` `anniversary:2` `anniversary:3` |

Condiciones:
- `fullHouseStreak`: plenos (todos los dailies ganados) en fechas seguidas.
- `untouched`: victoria con todos los Pokémon a PS completos.
- `date:nye` / `date:newyear`: victoria el 31/12 o el 1/1 (la clave del día).
- `shinyWin`: victoria con `team[].shiny === true`, solo en dailies que nunca fueron de Rojo Fuego (Steven, Cintia y los que se añadan).
- `noLossStreak`: victorias sin bajas en días seguidos. `noLossAll`: al menos una victoria sin bajas en cada daily (barra x/total).
- `itemsWon` / `movesWon`: distintos en equipos ganadores. Los objetos se emparejan entre las dos ROM de Red y Gold (`runner/item-id.js`); lo que no tiene pareja no cuenta. Entre los cuatro dailies salen 43 objetos distintos (`tests/fixtures/battle-items.json`, de `scripts/gen-battle-items.mjs`); un test falla si un nivel pide más.
- `monthWins`: victorias de todos los dailies en un mismo mes natural.
- `variantLoyal`: 10 victorias contra la misma variante (barra x/10). Un sello por variante conocida en el historial.
- `everyWeekday`: haber ganado ese daily en los siete días de la semana, sin que sean seguidos (barra x/7).
- `anniversary`: jugar justo n años después de la primera fecha del historial (29/02 pasa a 28/02).

Total: 38 familias y 160 claves con el catálogo actual (más los `secret:` que se consigan).
