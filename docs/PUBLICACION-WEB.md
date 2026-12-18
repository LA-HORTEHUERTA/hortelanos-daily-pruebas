# Publicación de la web: plan y guía

Decisiones aprobadas (2026-12-18):

1. La rama estable es `web`. Es la que sirve GitHub Pages.
2. Todo entra por pull request a `web`. Nada de push directo, force push, rebase ni reset.
3. Las ROMs siguen en el repo por ahora.
4. Orden: primero rama `web` + Pages + guía; después la acción de botón.
5. `unaisdev/hortelanos-daily` está como remoto `upstream`, solo lectura (push desactivado).

`main` y `unaisdev/*` no se tocan.

## Estado actual

- Dirección pública: https://elhortelanoo.github.io/hortelanos-daily/
- Pages sirve la rama `web`, carpeta `/`, build "legacy" (sin Actions). Hay `.nojekyll`.
- `web` se creó desde `web-pruebas-ux` (que era lo que servía Pages), así que el
  contenido no cambió al cambiar de rama. Se comprobó: mismos hashes en `sw.js`,
  `index.html` y las tres ROMs `.gba.gz`.
- `web-pruebas` y `web-pruebas-ux` quedan como ramas antiguas; se pueden borrar cuando se quiera.
- Protección de `web`: requiere pull request (0 aprobaciones, porque eres la única persona),
  aplica también a administradores, sin force push, sin borrado.
- Remotos: `origin` = elhortelanoo/hortelanos-daily; `upstream` = unaisdev/hortelanos-daily
  (solo fetch; `git remote set-url --push upstream DISABLED`).

## Guía: cómo publicar un cambio

1. `git fetch origin && git checkout -b mi-cambio origin/web`
2. Haz los cambios y commit.
3. `git push -u origin mi-cambio`
4. `gh pr create --base web` (o desde la web de GitHub).
5. Cuando se fusione, Pages reconstruye solo (1-2 minutos). Los móviles con el service
   worker viejo recogen la versión nueva en la siguiente visita (el `sw.js` se cachea 10 min).
6. Comprobación rápida: la dirección responde 200, `sw.js` sale como `application/javascript`
   y las ROMs como `application/gzip` con el mismo tamaño.

Traer cosas de unaisdev: `git fetch upstream` y revisar; se integra con cherry-pick o
merge en una rama propia y PR a `web`, nunca directo.

Si hay que cambiar el nombre del service worker o la lista de archivos cacheados,
súbelo a la vez que el cambio que lo necesita, para que no queden cachés a medias.

## Probar cambios en un móvil real sin tocar a los jugadores

Opción más simple: un segundo repositorio de pruebas con su propio Pages
(por ejemplo `hortelanos-daily-pruebas`), que recibe la rama que quieras probar.

Aviso importante sobre el dominio: el almacenamiento del navegador (localStorage,
IndexedDB, Cache Storage) se separa por origen = esquema + host + puerto, NO por ruta.
Si el repo de pruebas queda en `elhortelanoo.github.io/hortelanos-daily-pruebas/`, tiene el
mismo origen que la web real y compartiría el progreso guardado si usan las mismas claves
(y podrían pisarse). El service worker sí se separa por ruta (su ámbito es la carpeta),
pero las cachés se comparten por nombre dentro del origen.

Cómo evitarlo (de más simple a menos):

- Poner el repo de pruebas en otra cuenta u organización de GitHub gratuita
  (`otra-cuenta.github.io` es otro origen). Es lo más simple y no cuesta nada.
- Usar un dominio propio para las pruebas (cuesta el dominio).
- Prefijar las claves de almacenamiento y los nombres de caché según el entorno:
  toca código y es fácil olvidarse.

Pegas de la opción del segundo repo: hay que mantenerlo sincronizado (empujar la rama a
probar), las ROMs (~30 MB) se duplican, la cuenta/organización extra se gestiona aparte,
y lo que se prueba no pasa por la protección ni los tests del repo real. Los jugadores
nunca ven nada de este repo porque no tienen su dirección.

Esta opción NO está montada. Pendiente del visto bueno.

## Pendiente: acción de botón

Segunda fase, después del informe de esta primera. Sin definir todavía.
