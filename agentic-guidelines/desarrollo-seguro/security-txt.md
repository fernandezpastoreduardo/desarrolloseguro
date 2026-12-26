# security.txt (RFC 9116)

## Alcance

`https://desarrolloseguro.org/.well-known/security.txt` indica a quién avisar de
un problema de seguridad del sitio. La fuente es `docker/security.txt`.

## Reglas

- Solo contiene `Contact: mailto:contacto@desarrolloseguro.org` y `Expires`
  (RFC 3339 en UTC). No se publican política, claves, firma ni otros campos sin
  una decisión previa del desarrollador.
- `Expires` está en el futuro y a un año como máximo. Se renueva cambiando esa
  línea en `docker/security.txt` y desplegando; cuando la fecha pasa,
  `scripts/security-txt.spec.mjs` falla a propósito y bloquea los gates.
- Nginx lo sirve como `text/plain; charset=utf-8` con `Cache-Control: no-store`
  (`static-cache-versioning.md`). La imagen `development-security-web` lo copia
  a `/usr/share/nginx/html/.well-known/`. Caddy solo hace de proxy y
  `www` redirige al dominio principal; no requiere cambios en el VPS.

## Criterios de aceptación

1. `node --test scripts/security-txt.spec.mjs` rechaza un `Expires` pasado o a
   más de un año, y comprueba que el fichero no tiene más campos.
2. `node scripts/test-public-static-caching.mjs` lo pide a nginx real y exige
   `200`, el tipo de contenido, la política de caché y el contenido exacto, y
   que el `Dockerfile` lo copie en la imagen.
