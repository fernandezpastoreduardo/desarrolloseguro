# Lighthouse local y compresión de producción

## Alcance

El servidor HTTPS local del laboratorio Lighthouse debe reproducir la negociación
de compresión que usa el servidor web de producción para recursos estáticos. El
despliegue de Desarrollo Seguro configura Caddy con `encode zstd gzip`; el
laboratorio Node sirve la distribución de `/app/` directamente y debe admitir
al menos gzip para que la puntuación móvil mida una transferencia comparable.

## Límites

- No se cambia el motor de análisis, su bundle, sus estilos ni su comportamiento.
- No se añaden dependencias ni solicitudes a terceros.
- Solo se comprimen tipos de texto servidos por el laboratorio cuando el cliente
  acepta gzip; binarios permanecen intactos.
- Las respuestas comprimidas y sin comprimir deben declarar
  `Vary: Accept-Encoding` y un `Content-Length` correspondiente al cuerpo enviado.
- La política de umbral Lighthouse sigue siendo 96 para Rendimiento,
  Accesibilidad y Buenas prácticas en móvil y escritorio. SEO sigue informativo.

## Aceptación

- Un cliente que anuncia `Accept-Encoding: gzip` recibe gzip válido en HTML,
  JavaScript y CSS; un cliente que no lo anuncia recibe el contenido original.
- Las pruebas verifican `Content-Encoding`, `Vary`, longitud y que un binario no
  se comprime.
- `pnpm test:lighthouse` obtiene al menos 96 en las categorías obligatorias en
  móvil y escritorio, sin solicitudes externas.
