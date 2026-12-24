# HTML de `/app/` con los recursos de arranque incrustados

Estado: vigente desde el lote 2 (tarea L1, decidida por el desarrollador). Ganar margen de LCP en móvil quitando las peticiones que bloquean el primer pintado.

## Alcance

Solo `dist/index.html`, el documento de `/app/` (y de sus rutas, `/app/v2/` incluidas). Las páginas estáticas de `/desarrollo-seguro/` siguen cargando `theme.js` y su hoja como ficheros externos.

`apps/desarrollo-seguro/web/scripts/build-public-site-assets.mjs` sustituye, sin cambiar su posición en el documento:

1. `theme.js` y el guion de arranque (`assets/boot-*.js`) por `<script>` con su contenido;
2. la hoja de entrada (`assets/index-*.css`) por `<style>` con su contenido.

Los módulos de entrada y diferidos, sus hojas y las imágenes no cambian. No se incrusta nada más.

Una vez incrustado, la compilación elimina `assets/boot-*.js` e `assets/index-*.css` de `dist`: ningún documento los pide. La hoja de entrada se emite primero (lo hace Vite) y se descarta después, así que no queda en el despliegue. `theme.js` se conserva (lo usan las páginas estáticas).

## Regla de seguridad

- Cada `<script>` incrustado tiene su `'sha256-…'` en `script-src`; cada `<style>` incrustado, el suyo en `style-src`. El hash se calcula sobre el texto exacto que queda entre las etiquetas, con los saltos de línea normalizados a LF (lo que ve el navegador).
- `style-src` vale `'self'` seguido solo de los hashes de los `<style>` incrustados. Sin `'unsafe-inline'`, `'unsafe-hashes'` ni nonces.
- `script-src` conserva los hashes de los scripts externos de las páginas estáticas y `'strict-dynamic'`.
- La compilación falla, en vez de publicar un documento distinto del esperado, si: falta algún script clásico o la hoja de entrada; queda un `<script src>` o una hoja externa en `index.html`; el contenido cierra su propia etiqueta (`</script`, `</style`, `<!--` en scripts); o la hoja usa `@import` o un `url()` relativo (dejaría de resolverse desde `/app/assets/`).

## Caché

`/app/` se sirve con `no-store` (`static-cache-versioning.md`): `theme.js` (para `/app/`), el guion de arranque y la hoja de entrada se descargan en cada visita dentro del HTML. No cambia ninguna cabecera de caché; `theme.js` sigue revalidándose con `ETag` en las páginas estáticas.

Coste aceptado, medido en la tarea L1 (2026-12-24; las cifras varían con cada cambio de la hoja o de los guiones):

| Recurso | Bruto | gzip | Caché perdida en `/app/` |
|---|---|---|---|
| HTML de `/app/`, antes | 1,3 kB | 0,7 kB | — |
| HTML de `/app/`, ahora (`no-store`) | 39,9 kB | 9,3 kB | — |
| Hoja de entrada | 34,5 kB | 7,1 kB | 1 año, `immutable` |
| Guion de arranque | 1,3 kB | 0,7 kB | 1 año, `immutable` |
| `theme.js` | 3,1 kB | 1,2 kB | revalidación con `ETag` |

Cada visita repetida a `/app/` descarga unos 8,6 kB comprimidos más.

## Criterios de aceptación

- `node --test scripts/build-public-site-assets.spec.mjs` (en `web/`) y `node scripts/test-public-style-src-policy.mjs` pasan. El segundo falla con un hash que no corresponda al contenido, con un `<style>` sin hash y con `'unsafe-inline'`.
- Con la CSP real, `/app/`, `/app/v2/`, el informe y el progreso se pintan sin violaciones ni errores a 390 y 1440 px, con `scrollWidth === innerWidth`.
- E2E contra build (`pnpm test:e2e:build`, en el job e2e de CI tras compilar `web`): `/app/` y la portada (`/desarrollo-seguro/`) servidas desde `dist` con la política de `nginx-security-headers.conf` no producen **ninguna** violación. Se escucha `securitypolicyviolation` en cada documento y los mensajes de consola que Chromium emite al bloquear («Content Security Policy», «Refused to»). Para que el recorrido no pase en vacío, `/app/` debe haber renderizado su raíz y ambas páginas deben tener hojas con reglas aplicadas. Debe fallar con un hash erróneo en `style-src` y con un `<style>` sin hash (probado en local; ver el informe L1).
- `dist` no contiene `assets/index-*.css` tras la compilación (`build-public-site-assets.spec.mjs`).
- Los umbrales de `lighthouse-laboratory.md` no cambian.
