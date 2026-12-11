# Lighthouse en laboratorio

## Alcance

El laboratorio Lighthouse mide el bundle de producción de `/app/` y la vista de informe público V2 en el target Docker `development-security-lighthouse`, basado en la imagen Playwright ya utilizada por el proyecto. El bundle se construye en la imagen de desarrollo Alpine; el runner de navegador sirve esos mismos archivos desde un servidor estático Node por HTTPS local. Genera un certificado efímero con SAN para la dirección local y permite a Chromium ignorar únicamente el error de confianza de ese certificado de prueba. No se desactiva la comprobación HTTPS en el producto ni en otros destinos. La ejecución usa una red sin salida externa y no transmite informes a servicios externos. SEO se calcula y se informa, pero su puntuación no bloquea cambios de Desarrollo Seguro mientras la aplicación conserve `noindex`.

Para medir la vista completa sin conectar servicios ni consultar datos reales, el servidor del laboratorio responde a una única ruta de informe V2 sintético y a su consulta de historial con fixtures locales versionados. La ruta de informe usa un UUID fijo y `audit-host=example.org`; ningún otro ID/API se simula. El fixture debe pasar el parser público V2 de Core antes de guardarse y contiene solo nombres, dominios y fechas sintéticos. Lighthouse espera el título visible `Informe público: example.org` y las secciones del informe antes de tomar métricas; una captura del esqueleto de carga o del estado de error no cuenta. El informe y sus assets se sirven bajo el mismo origen local y el control de red externa se aplica a todas las rutas medidas.

## Criterios de aceptación

- En móvil y escritorio, Rendimiento, Accesibilidad y Buenas prácticas obtienen al menos 96.
- Lighthouse mide tanto `/app/` como el informe V2 sintético cargado por la ruta `?audit-report=<UUID-fixture>&audit-host=example.org`; no basta con puntuar la pantalla inicial ni un estado de carga.
- El fixture del informe y las respuestas de informe/historial se sirven solo desde el servidor local de laboratorio. No se permiten llamadas al API real, lectura de informes de producción ni datos personales.
- La categoría SEO se incluye en el informe y se muestra como dato informativo; cualquier puntuación es válida para la puerta mientras `/app/` esté marcada `noindex`.
- La puerta falla si falta evidencia de solicitudes de red o si Lighthouse observa una solicitud a un origen externo.
- Si una categoría bloqueante queda bajo el umbral, la salida identifica las auditorías responsables. Para diagnóstico manual se puede usar `LIGHTHOUSE_KEEP_REPORTS=true`; solo en ese modo se conservan temporalmente los JSON sintéticos de Lighthouse bajo `/tmp`, tanto si pasan como si fallan, y deben eliminarse tras inspeccionarlos. `LIGHTHOUSE_DIAGNOSTIC=true` añade la auditoría Lighthouse `lcp-breakdown-insight` a la ruta de informe móvil sintética para identificar el nodo LCP y las fases de demora; nunca usa destinos reales. El modo normal siempre limpia artefactos y no añade esa auditoría de diagnóstico.
- La página medida usa HTTPS y las comprobaciones de HTTPS de Buenas prácticas no se excluyen ni se convierten en informativas.
- El runner dedicado sirve el bundle ya construido; no recompila código con dependencias nativas de otra distribución Linux.
- El comando local reproducible es `docker build --target development-security-lighthouse -t desarrolloseguro-lighthouse:local .` seguido de `docker run --rm --network none desarrolloseguro-lighthouse:local`.
- Las puntuaciones SEO solo vuelven a ser bloqueantes tras una decisión explícita de producto y la actualización de esta especificación.
