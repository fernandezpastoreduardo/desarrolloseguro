# Lighthouse en laboratorio

## Alcance

El laboratorio Lighthouse mide el bundle de producción de `/app/` y de `/app/v2/` (ambas rutas, en escritorio y móvil, con el mismo umbral) en el target Docker `development-security-lighthouse`, basado en la imagen Playwright ya utilizada por el proyecto. El bundle se construye en la imagen de desarrollo Alpine; el runner de navegador sirve esos mismos archivos desde un servidor estático Node por HTTPS local. Genera un certificado efímero con SAN para la dirección local y permite a Chromium ignorar únicamente el error de confianza de ese certificado de prueba. No se desactiva la comprobación HTTPS en el producto ni en otros destinos. La ejecución usa una red sin salida externa y no transmite informes a servicios externos. SEO se calcula y se informa, pero su puntuación no bloquea cambios de Desarrollo Seguro mientras la aplicación conserve `noindex`.

## Criterios de aceptación

- En móvil y escritorio, Rendimiento, Accesibilidad y Buenas prácticas obtienen al menos 96.
- La categoría SEO se incluye en el informe y se muestra como dato informativo; cualquier puntuación es válida para la puerta mientras `/app/` esté marcada `noindex`.
- La puerta falla si falta evidencia de solicitudes de red o si Lighthouse observa una solicitud a un origen externo.
- La página medida usa HTTPS y las comprobaciones de HTTPS de Buenas prácticas no se excluyen ni se convierten en informativas.
- El runner dedicado sirve el bundle ya construido; no recompila código con dependencias nativas de otra distribución Linux.
- El comando local reproducible es `docker build --target development-security-lighthouse -t desarrolloseguro-lighthouse:local .` seguido de `docker run --rm --network none desarrolloseguro-lighthouse:local`.
- Las puntuaciones SEO solo vuelven a ser bloqueantes tras una decisión explícita de producto y la actualización de esta especificación.
