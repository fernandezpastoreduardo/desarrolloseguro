# Lighthouse en laboratorio

## Alcance

El laboratorio Lighthouse mide, en escritorio y móvil, tres objetivos del bundle de producción construido en el target Docker `development-security-lighthouse` (basado en la imagen Playwright ya utilizada por el proyecto):

| Objetivo | Ruta | Puerta |
|---|---|---|
| `portal` | `/app/` | Bloqueante (umbrales y red). |
| `v2` | `/app/v2/` | Bloqueante (umbrales y red). |
| `home` | `/desarrollo-seguro/` (página pública) | Informativa durante el rediseño: umbrales informados, no bloquean; la red sí bloquea. |

El bundle se construye en la imagen de desarrollo Alpine; el runner de navegador sirve esos mismos archivos desde un servidor estático Node por HTTPS local. El servidor sirve `/app/` con respaldo a su `index.html` y `/desarrollo-seguro/` sin respaldo (una ruta inexistente responde 404). Genera un certificado efímero con SAN para la dirección local y permite a Chromium ignorar únicamente el error de confianza de ese certificado de prueba. No se desactiva la comprobación HTTPS en el producto ni en otros destinos. La ejecución usa una red sin salida externa y no transmite informes a servicios externos. SEO se calcula y se informa, pero su puntuación no bloquea cambios de Desarrollo Seguro mientras la aplicación conserve `noindex`.

## Interruptor de la home (D10)

- Variable de entorno `LIGHTHOUSE_STATIC_GATE` que controla solo el objetivo `home`:
  - Sin variable o `informational` (valor por defecto): los umbrales de la home se informan (`... informativo (no bloquea): ...`) y no hacen fallar la ejecución.
  - `blocking`: los umbrales de la home bloquean como los de `/app/`.
  - Cualquier otro valor (incluido vacío) hace fallar el laboratorio antes de medir (`lighthouse_static_gate_invalid`).
- La puerta de red (solicitudes a orígenes externos, evidencia de red ausente) bloquea en ambos modos.
- `/app/` y `/app/v2/` no dependen de la variable.
- Código: la lista de objetivos y la política están en `scripts/lighthouse-targets.mjs`; los umbrales en `scripts/lighthouse-thresholds.mjs`; el formato de salida en `scripts/lighthouse-summary.mjs`; `scripts/lighthouse-lab.mjs` orquesta el proceso.
- Hasta T10 la variable no se fija en el Dockerfile: el valor efectivo es el informativo.

## Criterios de aceptación

- En móvil y escritorio, Rendimiento, Accesibilidad y Buenas prácticas de `/app/` y `/app/v2/` obtienen al menos 96 (bloqueante).
- En la home (`/desarrollo-seguro/`) esas mismas categorías se miden en móvil y escritorio y se informan; con el interruptor por defecto no bloquean, y en cada categoría por debajo de 96 se imprimen sus auditorías fallidas (id y título) como causa probable.
- La categoría SEO se incluye en el informe y se muestra como dato informativo; cualquier puntuación es válida para la puerta mientras `/app/` esté marcada `noindex`.
- La puerta falla si falta evidencia de solicitudes de red o si Lighthouse observa una solicitud a un origen externo.
- La página medida usa HTTPS y las comprobaciones de HTTPS de Buenas prácticas no se excluyen ni se convierten en informativas.
- El runner dedicado sirve el bundle ya construido; no recompila código con dependencias nativas de otra distribución Linux.
- El comando local reproducible es `docker build --target development-security-lighthouse -t desarrolloseguro-lighthouse:local .` seguido de `docker run --rm --network none desarrolloseguro-lighthouse:local`.
- Las puntuaciones SEO solo vuelven a ser bloqueantes tras una decisión explícita de producto y la actualización de esta especificación.

## Paridad de la imagen Docker

La etapa `development-security-lighthouse` del `Dockerfile` usa la imagen oficial de Playwright con la **misma versión** que `@playwright/test` de `apps/desarrollo-seguro/web`, porque el laboratorio resuelve Chromium a través de ese paquete. Un test de `scripts/lighthouse-lab.spec.mjs` lo comprueba. Si se actualiza uno, se actualiza el otro en el mismo cambio.
