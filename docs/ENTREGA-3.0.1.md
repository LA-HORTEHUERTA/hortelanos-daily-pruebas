# Entrega 3.0.1: arreglo de la Pokédex con un combate cerrado a medias

La 3.0.0 se publicó como pre-release y no es la última: nadie la tiene. La 3.0.1 la sustituye. Lleva todo lo de `docs/ENTREGA-3.0.0.md` más un único arreglo (`docs/PLAN-HISTORIAL.md` §15). **Sin publicar: no hay push, PR ni etiqueta hasta el OK de Javier.**

## Subida de versión: 3.0.0 → 3.0.1

Cambiada en los mismos siete sitios que en la 3.0.0: `package.json`, `package-lock.json` (2 veces), `src-tauri/Cargo.toml`, `src-tauri/Cargo.lock` (paquete `hortelanos-daily`), `src-tauri/tauri.conf.json`, `catalog/catalog.json` (`launcher.version`) y este documento. Notas del modal: `docs/launcher-releases/3.0.1.md` (las de la 3.0.0 más una línea del arreglo, porque quien viene de 2.5.x no ha visto ninguna).

## Qué cambia

Un combate abandonado solo se cierra al entrar en el daily. Hasta entonces el equipo está en `history.pending` y el intento gastado en `stats.pending`, que la Pokédex no leía. Ahora, si las dos fechas coinciden, la Pokédex y las rachas cuentan ese día como jugado, con su equipo y sin resultado (nunca como derrota, porque el combate podría seguir en curso en otro launcher). Es solo lectura: no escribe nada. Cuando el runner cierra el abandono, deja de ser provisional y no se cuenta dos veces. Hall of Fame y Logros no cambian: solo cuentan victorias.

## Pruebas

`npm run test:history` (incluye `scripts/test-pending-view.mjs`, con los cuatro dailies y roturas a propósito), `cargo test` y compilación de depuración. Publicar sigue los pasos de `docs/ENTREGA-3.0.0.md` cambiando 3.0.0 por 3.0.1.
