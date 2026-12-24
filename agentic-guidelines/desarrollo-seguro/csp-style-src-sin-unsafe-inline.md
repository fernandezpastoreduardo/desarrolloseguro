# CSP `style-src` sin `'unsafe-inline'`

Estado: vigente desde el lote 2 (tarea S1).

## Alcance

Afecta a las páginas públicas `/desarrollo-seguro/*` y a `/app/` (incluida la vista v2 y el informe):

- la cabecera `Content-Security-Policy` que genera `apps/desarrollo-seguro/web/scripts/build-public-site-assets.mjs` en `nginx-security-headers.conf`;
- la metaetiqueta CSP de las ocho páginas estáticas de `desarrollo-seguro/*.html` que la declaran (`index`, `metodologia`, `para-personas`, `para-empresas`, `privacidad`, `politica-de-privacidad`, `sello`, `verificar`; `verificar` ya cumplía y se mantiene).

## Regla

1. `style-src` vale `'self'`. No se admite `'unsafe-inline'`, `'unsafe-hashes'` ni nonces. La única excepción son los `'sha256-…'` de los `<style>` que la compilación incrusta en `/app/` (`app-html-incrustado.md`, tarea L1): cada hash corresponde exactamente a un contenido incrustado y no hay hashes de más. Las metaetiquetas de las páginas estáticas siguen en `'self'`.
2. Los estilos se compilan desde SCSS y se entregan como hojas externas del mismo origen; en `/app/`, la hoja de entrada se incrusta en el HTML.
3. Las páginas públicas no contienen atributos `style=` ni elementos `<style>`.
4. Los estilos aplicados desde JavaScript usan CSSOM (`element.style.setProperty(...)`, la propiedad `style` de React). CSP no los bloquea y no introducen CSS de texto en el documento. No se usa `setAttribute("style", ...)`, `cssText` con cadenas dinámicas ni `innerHTML` con atributos `style`.
5. Las imágenes y fotografías no cambian con esta regla.

## Sello verificado (`badge-widget.js`)

El widget aplica sus estilos compilados desde `badge-widget.scss` mediante una hoja construible:

- `new CSSStyleSheet()` con `replaceSync(<CSS compilado>)` añadida a `document.adoptedStyleSheets`, marcada para no duplicarla;
- si el navegador no admite `adoptedStyleSheets`, el sello no se revela (fallo cerrado) y el diagnóstico DOM conserva el código `styles_unsupported`. Decidido por el desarrollador 2026-12-24: aceptado que el sello no salga en navegadores sin `adoptedStyleSheets` (anteriores a Safari 16.4 / Chrome 73);
- el contrato de inserción (`<script src=".../badge-widget.js" defer>` con `data-ds-verified-badge`) no cambia, y su comportamiento de verificación tampoco.

## Criterios de aceptación

- `node scripts/test-public-style-src-policy.mjs` pasa. Falla si reaparece `'unsafe-inline'` en `style-src` (build o metas), si un `<style>` de `/app/` no tiene su hash o hay un hash que no corresponde a ningún contenido, si una página pública contiene `style=` o `<style>`, o si el widget vuelve a crear un `<style>`.
- Capturas headless (Playwright en contenedor, con la CSP real en cabecera y meta) de todas las vistas del laboratorio, escritorio y móvil: `scrollWidth === innerWidth`, cero violaciones de CSP en consola y en el evento `securitypolicyviolation`, y capturas iguales píxel a píxel a las de `main` anterior al cambio.
- El test de política queda registrado en la cadena `test` de `apps/desarrollo-seguro/web/package.json`, junto a las demás políticas de páginas públicas.

## Fuera de alcance

- Lighthouse: se mide en la fase posterior, con los umbrales de `lighthouse-laboratory.md` sin cambios.
- Otras directivas CSP (`script-src`, `connect-src`, `form-action`, `img-src`), que no se modifican.
