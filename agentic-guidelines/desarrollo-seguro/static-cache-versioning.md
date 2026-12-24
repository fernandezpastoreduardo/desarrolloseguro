# Versionado y caché de estáticos

## Alcance

Define qué cabecera `Cache-Control` recibe cada tipo de respuesta estática de Desarrollo Seguro y cómo se evita que el navegador sirva una versión antigua tras un despliegue. Cubre:

- `/app/` (V1 y V2 comparten el mismo bundle Vite y el mismo servidor nginx).
- Páginas públicas `/` y `/desarrollo-seguro/*` y sus recursos (scripts, imágenes, SVG, favicon, `badge-widget.js`).
- El servidor de producción (`docker/nginx-development-security.conf`), el proxy Caddy (`docker/Caddyfile.development-security`) y el servidor estático del laboratorio Lighthouse (`scripts/lighthouse-static-server.mjs`).

No cubre la API, la auditoría privada ni `/app/` más allá de sus cabeceras de caché.

## Estado (2026-12-22, antes del cambio)

| Respuesta | Origen | `Cache-Control` en nginx de producción |
|---|---|---|
| `/app/`, `/app/index.html`, rutas SPA de `/app/` | `location /app/` | `no-store` |
| `/app/assets/<nombre>-<hash>.js\|css` (Vite) y `/app/assets/site-<16 hex>.css` | regex `^/app/assets/.+[.-][A-Za-z0-9_-]{8,}\.(js\|css)$` | `public, max-age=31536000, immutable` |
| `/app/site.css` (alias sin huella de la hoja pública) | `location /app/` | `no-store` |
| `/`, `/desarrollo-seguro/`, `/desarrollo-seguro/*.html` | `location = /`, `location = /desarrollo-seguro/`, `location ^~ /desarrollo-seguro/` | `no-store` |
| `/desarrollo-seguro/badge-widget.js` (embebido por terceros) | `location = /desarrollo-seguro/badge-widget.js` | `no-store` + `Cross-Origin-Resource-Policy: cross-origin` |
| Resto de `/desarrollo-seguro/*` sin huella (scripts, imágenes, SVG, favicon) | `location ^~ /desarrollo-seguro/` | `no-store` |

Conclusiones:

- Hoy no hay riesgo de caché obsoleta en producción: el HTML y los recursos sin huella no se cachean, y los recursos con huella cambian de URL al cambiar de contenido.
- Los recursos públicos sin huella no se cachean en absoluto (cada visita los vuelve a descargar), lo que no es un fallo de frescura sino de rendimiento.
- El laboratorio Lighthouse (`scripts/lighthouse-static-server.mjs`) envía `public, max-age=31536000, immutable` a todo archivo que no sea `index.html`. Eso diverge de producción: un recurso sin huella (por ejemplo `badge-widget.js`) quedaría fijado un año en el laboratorio. Es el único punto donde hoy el caché podría ocultar cambios.
- Caddy no añade ni elimina cabeceras de caché; solo hace de proxy y compresión (`encode zstd gzip`).
- nginx genera `ETag` y `Last-Modified` en los archivos estáticos servidos con `try_files`, lo que permite la revalidación condicional.

## Regla

Cada respuesta `200` de la web estática recibe exactamente una de estas tres políticas, decidida por la ruta:

1. **Con huella de contenido** (`/app/assets/*.js|css` que cumplen la regex de arriba, incluida `site-<16 hex>.css`): `public, max-age=31536000, immutable`. Solo son válidas porque el nombre cambia al cambiar el contenido. El generador de la huella debe calcularla sobre el contenido final servido.
2. **HTML y rutas sin huella bajo `/app/` o `/desarrollo-seguro/`**: `no-store`. Es más estricto que la revalidación obligatoria y se mantiene. Incluye `/`, `/desarrollo-seguro/`, `/desarrollo-seguro/*.html`, `/app/index.html`, `/app/site.css`.
3. **Recursos sin huella bajo `/desarrollo-seguro/`** (scripts, imágenes, SVG, favicon, `badge-widget.js`): `no-cache`. El navegador debe revalidar con `ETag` en cada uso: si el archivo no cambió responde `304`, y si cambió responde `200` con el contenido nuevo. Así un despliegue llega sin esperar a que caduque la caché y sin cambiar la URL pública del embed del sello.

Reglas adicionales:

- Nunca se aplica `max-age` ni `immutable` a una ruta sin huella de contenido.
- `/app/index.html` lleva incrustados `theme.js`, el guion de arranque y la hoja de entrada (`app-html-incrustado.md`), que por eso siguen la política `no-store` del documento.
- Las cabeceras de caché son las únicas que cambian; la CSP, `Permissions-Policy`, `Cross-Origin-Resource-Policy` del sello y las rutas públicas quedan intactas.
- El laboratorio Lighthouse aplica la misma clasificación que producción mediante `scripts/public-cache-policy.mjs`, para que el rendimiento medido sea el de producción.
- Caddy no debe añadir `Cache-Control` propio.

## Criterios de aceptación

1. `publicCacheControl(pathname)` clasifica cada ruta de la tabla según la regla y tiene pruebas unitarias.
2. El fichero `docker/nginx-development-security.conf` cumple la regla: las pruebas de política de compose lo comprueban por texto.
3. Una prueba de integración sirve el sitio construido con nginx real (imagen `nginx:1.30-alpine`, efímera) y comprueba:
   - HTML (`/`, `/desarrollo-seguro/`, `/desarrollo-seguro/metodologia.html`) → `no-store`.
   - Un script y una imagen sin huella → `no-cache` y `ETag`; una petición con `If-None-Match` responde `304`.
   - `badge-widget.js` → `no-cache` y `Cross-Origin-Resource-Policy: cross-origin`.
   - `/app/site.css` → `no-store`; la hoja con huella referenciada por el HTML → `immutable`.
   - Cada respuesta coincide con `publicCacheControl`.
4. La huella de la hoja pública cambia de nombre al cambiar su contenido (`fingerprintStylesheetName`), y el HTML generado referencia siempre la hoja con su huella.
5. El laboratorio Lighthouse no cambia su puntuación por este motivo: Rendimiento, Accesibilidad y Buenas prácticas siguen con umbral ≥ 96.

## Fuera de alcance (decisiones pendientes)

- Versionar con huella los recursos públicos sin huella (imágenes y scripts de `/desarrollo-seguro/`). Cambiaría sus URLs y las referencias de terceros; requiere decisión del desarrollador. Mientras tanto se usa `no-cache`.
- Imágenes emitidas por Vite bajo `/app/assets/` (hoy `no-store`, no coinciden con la regex de scripts y hojas).
