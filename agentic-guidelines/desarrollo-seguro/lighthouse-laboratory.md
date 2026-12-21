# Lighthouse en laboratorio

## Alcance

El laboratorio Lighthouse mide, en escritorio y móvil, once objetivos del bundle de producción construido en el target Docker `development-security-lighthouse` (basado en la imagen Playwright ya utilizada por el proyecto):

| Objetivo | Ruta | Puerta |
|---|---|---|
| `portal` | `/app/` | Bloqueante (umbrales y red). |
| `v2` | `/app/v2/` | Bloqueante (umbrales y red). |
| `v2-history` | `/app/v2/?view=history` | Bloqueante (umbrales y red); vista «Consultar historial» sin dominio, no necesita API. |
| `v2-report` | `/app/v2/?audit-report=<id>&audit-host=example.org` | Informativo (excepción temporal, ver más abajo); informe V2 con fixture de API. La puerta de red bloquea. |
| `v2-progress` | `/app/v2/?audit-job=<id>&audit-host=example.org` | Bloqueante; vista de progreso con fixture de API. |
| `home` | `/desarrollo-seguro/` | Bloqueante desde T10 (umbrales y red). |
| `content` | `/desarrollo-seguro/para-personas.html` | Bloqueante; plantilla de contenido con foto. |
| `legal` | `/desarrollo-seguro/politica-de-privacidad.html` | Bloqueante; texto legal con índice. |
| `news` | `/desarrollo-seguro/actualidad.html` | Bloqueante; listado de Actualidad. |
| `article` | `/desarrollo-seguro/actualidad/brechas-2026.html` | Bloqueante; artículo más largo. |
| `verify` | `/desarrollo-seguro/verificar.html` | Bloqueante; verificación del sello. |

Las páginas estáticas se miden con una página representativa por plantilla (T9 de
`site-redesign-escaner-vivo.md`); al crear una plantilla nueva, se añade aquí su
página representativa.

El bundle se construye en la imagen de desarrollo Alpine; el runner de navegador sirve esos mismos archivos desde un servidor estático Node por HTTPS local. El servidor sirve `/app/` con respaldo a su `index.html` y `/desarrollo-seguro/` sin respaldo (una ruta inexistente responde 404). Genera un certificado efímero con SAN para la dirección local y permite a Chromium ignorar únicamente el error de confianza de ese certificado de prueba. No se desactiva la comprobación HTTPS en el producto ni en otros destinos. La ejecución usa una red sin salida externa y no transmite informes a servicios externos. SEO se calcula y se informa, pero su puntuación no bloquea cambios de Desarrollo Seguro mientras la aplicación conserve `noindex`.

## Fixtures de API (informe y progreso)

El laboratorio corre con `--network none` y sin API real. `scripts/lighthouse-api-fixtures.mjs` declara dos respuestas fijas que el servidor sirve con `Cache-Control: no-store` y `application/json`, solo con GET/HEAD:

- `GET /api/desarrollo-seguro/v1/public-audit-v2/reports/123e4567-e89b-42d3-a456-426614174200` devuelve `scripts/fixtures/public-audit-v2-report.json`, generado desde `publicAuditReportV2Fixture("browser-state")`.
- `GET /api/desarrollo-seguro/v1/public-audit-v2/domains/example.org/jobs/123e4567-e89b-42d3-a456-426614174299` devuelve `scripts/fixtures/public-audit-v2-job-running.json` (estado `running`, progreso `capture`/`started`).

Cualquier otra ruta `/api/` responde 404. Un test de la web (`public-audit-v2/lighthouse-fixtures.spec.ts`) comprueba que el informe coincide con el fixture TypeScript y lo valida `parsePublicAuditPublicReportV2`, y que el trabajo lo valida el cliente de admisión. Si cambia el fixture TypeScript o el esquema, se regenera el JSON en el mismo cambio.

### Estado tras el rediseño (UI-17, 2026-12-21, Docker local, `--network none`)

Cinco ejecuciones por objetivo y dispositivo sobre el estado final (Rendimiento / Accesibilidad / Buenas prácticas; SEO informativo, 60):

| Objetivo | Móvil | Escritorio |
|---|---|---|
| `v2` | 100 / 100 / 100 (5 de 5) | 100 / 100 / 100 (5 de 5) |
| `v2-history` | 100 / 100 / 100 (5 de 5) | 100 / 100 / 100 (5 de 5) |
| `v2-progress` | 96 / 100 / 100 (5 de 5) | 100 / 100 / 100 (5 de 5) |
| `v2-report` | 96 / 100 / 100 (9 de 10; una ejecución dio 95) | 100 / 100 / 100 (5 de 5) |

Línea base previa (2026-12-19): `v2-report` 79 / 100 / 100 en móvil y 93 / 100 / 100 en escritorio. La causa era un desplazamiento de diseño (CLS 0,31 móvil; 0,16 escritorio): al llegar el informe, el pie del sitio, que durante la carga ocupaba el borde inferior de la pantalla, bajaba hasta el final de la página. Se corrigió reservando el alto de una pantalla mientras se valida el informe (`ds-audit-v2--loading`), de modo que el pie queda fuera de la vista y no se desplaza (CLS 0).

**Por qué el móvil de `v2-progress` y `v2-report` se queda en 96.** Con el throttling simulado del laboratorio (RTT 150 ms, 1,6 Mbps, CPU x4), la métrica limitante es el LCP (2,7 s) y todo lo demás vale 100. UI-17 atribuyó ese LCP a la cadena HTML, JS y API; UI-19 la desmintió (ver más abajo): la causa es la descarga del paquete JS y de lo que este pide al arrancar. Se probaron y se descartaron: cargar el informe en un paquete aparte (el LCP del informe sube a 2,9 s por el salto añadido), cargar V1/V2 de forma perezosa por ruta (la vista de historial pasa de 100 a 96 por el mismo motivo) y `content-visibility` en los bloques (sin mejora y con CLS 0,03). El paquete JS (178 kB comprimido) sigue siendo el factor: la petición de datos no está en el camino crítico simulado.

### Petición anticipada de datos (UI-19, 2026-12-21, Docker local, `--network none`)

`web/public/early-data.js` lanza la lectura de la API de informe o progreso antes de que cargue el paquete, y `src/early-data` la entrega una sola vez a los clientes de la API (si falla o no coincide, la aplicación pide con normalidad). Es un script externo de mismo origen, con SRI y hash en la CSP generada, sin `'unsafe-inline'`. Medición con el mismo paquete de producción, 10 ejecuciones móviles por objetivo y 3 de escritorio:

| Objetivo | Móvil (rendimiento, 10 ejecuciones) | Escritorio |
|---|---|---|
| `v2-progress` | 96 en 8, 97 en 1, 94 en 1 (la primera, en frío); LCP 2,6 a 2,8 s | 100 / 100 / 100 (3 de 3) |
| `v2-report` | 96 en 9, 95 en 1; LCP 2,7 s | 100 / 100 / 100 (3 de 3) |
| `v2`, `v2-history` | 100 / 100 / 100 (3 de 3) | 100 / 100 / 100 (3 de 3) |
| `portal` (`/app/`) | 98 a 100 (igual que sin el script, 5 de 5 en ambos casos) | 100 (3 de 3) |

Accesibilidad y Buenas prácticas 100 en todas. **El LCP no cambia** (2,7 s con el script, con el script inline y sin él): la petición anticipada no mejora el laboratorio. Causa, comprobada reproduciendo el cálculo de Lantern con el rastro de la página: en el grafo simulado la petición de datos termina a 1,8 s, antes que el paquete JS (2,55 s); el LCP lo marca el final de la descarga del paquete (178 kB compartiendo el ancho de banda de 1,6 Mbps con el CSS, los SVG y la propia API) más el SVG del isotipo que el JS pide al arrancar. Adelantar la API ni acorta ese camino ni lo evita, y compite con el paquete por el mismo ancho de banda.

**Decisión de puerta (UI-19).** `v2-report` **sigue informativo** (95 en una de diez ejecuciones; 96 en nueve), y `v2-progress` mantiene su margen nulo (96, con una ejecución de 94 en frío). La excepción del 2026-12-19 no se retira. Para ganar margen real hay que reducir lo que se descarga antes del primer pintado (paquete JS y SVG de arranque), no adelantar la API.

**Decisión de puerta (UI-17).**

- `v2-history` es **bloqueante** (nueva, 100 en todo).
- `v2-progress` sigue bloqueante. Mide 96 en las 15 ejecuciones locales, pero en CI se observó una ejecución con 95: el margen es nulo. Si vuelve a fallar, la corrección es acortar la cadena anterior, no bajar el umbral.
- `v2-report` **sigue informativo**: 96 en 9 de 10 ejecuciones y 95 en una. Sigue informativo tras UI-19: acortar la cadena de datos no cambia el LCP simulado (ver más arriba). La puerta de red sigue bloqueando.

## Interruptor de las páginas estáticas (D10)

- Variable de entorno `LIGHTHOUSE_STATIC_GATE` que controla los objetivos de `/desarrollo-seguro/`:
  - Sin variable o `blocking` (valor por defecto desde T10): sus umbrales bloquean como los de `/app/`.
  - `informational`: solo para diagnosticar; los umbrales se informan (`... informativo (no bloquea): ...`) y no hacen fallar la ejecución. No se usa en CI ni en los hooks.
  - Cualquier otro valor (incluido vacío) hace fallar el laboratorio antes de medir (`lighthouse_static_gate_invalid`).
- La puerta de red (solicitudes a orígenes externos, evidencia de red ausente) bloquea en ambos modos.
- `/app/` y `/app/v2/` no dependen de la variable.
- Código: la lista de objetivos y la política están en `scripts/lighthouse-targets.mjs`; los umbrales en `scripts/lighthouse-thresholds.mjs`; el formato de salida en `scripts/lighthouse-summary.mjs`; `scripts/lighthouse-lab.mjs` orquesta el proceso.
- La variable no se fija en el Dockerfile ni en CI: el valor efectivo es el bloqueante.

## Criterios de aceptación

- En móvil y escritorio, Rendimiento, Accesibilidad y Buenas prácticas de `/app/`, `/app/v2/`, `v2-history` y `v2-progress` obtienen al menos 96 (bloqueante). `v2-report` se mide con el mismo umbral, pero es informativo (ver más arriba).
- En las páginas estáticas medidas, esas mismas categorías obtienen al menos 96 en móvil y escritorio (bloqueante). En cada categoría por debajo de 96 se imprimen sus auditorías fallidas (id y título) como causa probable.
- Antes de activar el gate se midió tres veces: la variación previa de la home móvil (83/98) se debía a un CLS de 0,34 causado por la cabecera, que se pintaba desplegada hasta que `navigation.js` (diferido) la plegaba, y por el logo del aviso sin dimensiones. `navigation-capability.js` marca la capacidad en `<head>` antes del primer pintado y el logo declara su tamaño intrínseco.
- La categoría SEO se incluye en el informe y se muestra como dato informativo; cualquier puntuación es válida para la puerta mientras `/app/` esté marcada `noindex`.
- La puerta falla si falta evidencia de solicitudes de red o si Lighthouse observa una solicitud a un origen externo.
- La página medida usa HTTPS y las comprobaciones de HTTPS de Buenas prácticas no se excluyen ni se convierten en informativas.
- El runner dedicado sirve el bundle ya construido; no recompila código con dependencias nativas de otra distribución Linux.
- El comando local reproducible es `docker build --target development-security-lighthouse -t desarrolloseguro-lighthouse:local .` seguido de `docker run --rm --network none desarrolloseguro-lighthouse:local`.
- Las puntuaciones SEO solo vuelven a ser bloqueantes tras una decisión explícita de producto y la actualización de esta especificación.

## Paridad de la imagen Docker

La etapa `development-security-lighthouse` del `Dockerfile` usa la imagen oficial de Playwright con la **misma versión** que `@playwright/test` de `apps/desarrollo-seguro/web`, porque el laboratorio resuelve Chromium a través de ese paquete. Un test de `scripts/lighthouse-lab.spec.mjs` lo comprueba. Si se actualiza uno, se actualiza el otro en el mismo cambio.
