# Lighthouse en laboratorio

## Alcance

El laboratorio Lighthouse mide, en escritorio y móvil, diez objetivos del bundle de producción construido en el target Docker `development-security-lighthouse` (basado en la imagen Playwright ya utilizada por el proyecto):

| Objetivo | Ruta | Puerta |
|---|---|---|
| `portal` | `/app/` | Bloqueante (umbrales y red). |
| `v2` | `/app/v2/` | Bloqueante (umbrales y red). |
| `v2-report` | `/app/v2/?audit-report=<id>&audit-host=example.org` | Bloqueante desde UI-21 (la excepción informativa de 2026-12-19 terminó); informe V2 con fixture de API. |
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

El objetivo `v2-history` se retiró el 25/12/2026 junto con la vista de historial; las mediciones anteriores que lo citan son de esa vista.

## Fixtures de API (informe y progreso)

El laboratorio corre con `--network none` y sin API real. `scripts/lighthouse-api-fixtures.mjs` declara dos respuestas fijas que el servidor sirve con `Cache-Control: no-store` y `application/json`, solo con GET/HEAD:

- `GET /api/desarrollo-seguro/v1/public-audit-v2/reports/123e4567-e89b-42d3-a456-426614174200` devuelve `scripts/fixtures/public-audit-v2-report.json`, generado desde `lighthouseReportFixture()` (`public-audit-v2/lighthouse-report-fixture.ts`): el fixture `browser-state` más `performanceMeasurements` con los dos perfiles medidos (cada fila cita una evidencia del informe) y `accessibilityMeasurements` con incidencias en los dos perfiles. Así el laboratorio mide el coste real de los bloques de rendimiento (orden 100) y accesibilidad (orden 110), ya registrados.
- `GET /api/desarrollo-seguro/v1/public-audit-v2/domains/example.org/jobs/123e4567-e89b-42d3-a456-426614174299` devuelve `scripts/fixtures/public-audit-v2-job-running.json` (estado `running`, progreso `capture`/`started`).

Cualquier otra ruta `/api/` responde 404. Un test de la web (`public-audit-v2/lighthouse-fixtures.spec.ts`) comprueba que el informe coincide con `lighthouseReportFixture()`, que trae los dos perfiles de rendimiento medidos y las incidencias de accesibilidad, y que lo valida `parsePublicAuditPublicReportV2`, y que el trabajo lo valida el cliente de admisión. Si cambia el fixture TypeScript o el esquema, se regenera el JSON en el mismo cambio.

### Estado tras el rediseño (UI-17, 2026-12-21, Docker local, `--network none`)

Cinco ejecuciones por objetivo y dispositivo sobre el estado final (Rendimiento / Accesibilidad / Buenas prácticas; SEO informativo, 60):

| Objetivo | Móvil | Escritorio |
|---|---|---|
| `v2` | 100 / 100 / 100 (5 de 5) | 100 / 100 / 100 (5 de 5) |
| `v2-history` | 100 / 100 / 100 (5 de 5) | 100 / 100 / 100 (5 de 5) |
| `v2-progress` | 96 / 100 / 100 (5 de 5) | 100 / 100 / 100 (5 de 5) |
| `v2-report` | 96 / 100 / 100 (9 de 10; una ejecución dio 95) | 100 / 100 / 100 (5 de 5) |

Línea base previa (2026-12-19): `v2-report` 79 / 100 / 100 en móvil y 93 / 100 / 100 en escritorio. La causa era un desplazamiento de diseño (CLS 0,31 móvil; 0,16 escritorio): al llegar el informe, el pie del sitio, que durante la carga ocupaba el borde inferior de la pantalla, bajaba hasta el final de la página. Se corrigió reservando el alto de una pantalla mientras se valida el informe (`ds-audit-v2--loading`), de modo que el pie queda fuera de la vista y no se desplaza (CLS 0).

**Por qué el móvil de `v2-progress` y `v2-report` se quedaba en 96 (corregido en UI-21).** Con el throttling simulado del laboratorio (RTT 150 ms, 1,6 Mbps, CPU x4), la métrica limitante era el LCP (2,7 s) y todo lo demás valía 100. UI-17 lo atribuyó a la cadena HTML, JS y petición a la API; **esa premisa era incorrecta**. UI-19 (#314, no fusionado) la desmintió reproduciendo el cálculo de Lantern con el rastro de la página: la petición de datos termina a 1,8 s simulados, antes que el paquete JS (2,55 s), y el LCP lo fija el final de la descarga del paquete (178 kB comprimidos, que comparte los 1,6 Mbps con el CSS, los SVG y la API) más el SVG del isotipo que el JS pedía al arrancar. Adelantar la API no ayuda: con la petición anticipada el LCP no cambió (2,7 s). Lo que hay que reducir es lo que se descarga antes del primer pintado.

### Recorte de lo descargado antes del primer pintado (UI-21, 2026-12-21, Docker local, `--network none`)

Se midió en la misma imagen con la CSP de producción (ver más abajo), 10 ejecuciones móviles de `v2-progress` y de `v2-report`, 3 de escritorio de cada una y 3 (móvil y escritorio) de `v2`, `v2-history` y `/app/`. Cambios, cada uno medido en intercalado contra el anterior:

| Cambio | Efecto en el LCP móvil |
|---|---|
| V1 (`/app/`) en su propio paquete: las vistas V2 no lo descargan | `v2-progress` 2,72 s a 2,58 s (solo este cambio) |
| Informe (vista y validador del contrato) en su propio paquete, pedido a la vez que los datos | `v2-progress` 2,58 s a 2,27 s; vistas sin informe descargan 89 kB en vez de 178 kB |
| Precarga del isotipo SVG desde `index.html` (`<link rel="preload">`), en lugar de pedirlo el JS al pintar | `v2-progress` 2,27 s a 2,05-2,13 s |
| Guion de arranque que pide el paquete diferido de la ruta en paralelo con el de entrada (V1 y `?audit-report=`) | sin él, `/app/` pasa de 2,41 s a 2,6 s y el informe de 2,42 s a 2,6 s por la descarga en serie; con él, 2,33 s y 2,50 s |

Se descartaron: dividir en V1 y V2 sin guion de arranque (empeora `/app/`: 97 en vez de 98 y LCP +0,2 s), dejar V1 en el paquete de entrada y solo separar el informe (el informe sube a 2,95 s y 94-95 por la descarga en serie), quitar el icono de pestaña (ganancia marginal de 0,05 s, y Buenas prácticas baja a 96), `content-visibility` (UI-17) y la petición anticipada de datos (UI-19). El isotipo en línea en el HTML se descartó porque añade 7,9 kB comprimidos al HTML crítico y la precarga ya lo adelanta.

Tamaños (gzip, salida de `vite build`):

| Paquete | Antes | Después |
|---|---|---|
| Entrada JS (vistas V2 sin informe) | 177,91 kB | 88,95 kB |
| Entrada CSS | 15,46 kB | 5,92 kB |
| V1 (`/app/`): JS + CSS, solo en `/app/` | dentro de la entrada | 46,66 kB + 7,71 kB |
| Informe: JS + CSS, solo con `?audit-report=` | dentro de la entrada | 43,67 kB + 3,74 kB |

Resultados antes y después (Rendimiento / Accesibilidad / Buenas prácticas; LCP simulado):

| Objetivo | Antes (móvil) | Después (móvil) | Escritorio (antes y después) |
|---|---|---|---|
| `v2-progress` | 96 en 7 de 10, 95 en 2, 94 en 1; LCP 2,72 a 2,86 s | 98 en 9 de 10, 97 en 1; LCP 2,26 a 2,44 s | 100 / 100 / 100 (3 de 3) |
| `v2-report` | 96 en 9 de 10, 95 en 1; LCP 2,71 a 2,83 s | 97 en 8 de 10, 96 en 2; LCP 2,49 a 2,65 s | 100 / 100 / 100 (3 de 3) |
| `v2` | 99-100 (3 de 3) | 100 (3 de 3) | 100 (3 de 3) |
| `v2-history` | 99-100 (3 de 3) | 100 (3 de 3) | 100 (3 de 3) |
| `portal` (`/app/`) | 97 (3 de 3); LCP 2,42 a 2,46 s | 97 a 98 (3 de 3); LCP 2,35 a 2,48 s | 100 (3 de 3); LCP de escritorio 0,35 s a 0,55 s sin efecto en la nota |

Accesibilidad y Buenas prácticas 100 en todas. Las 20 ejecuciones móviles de `v2-progress` y `v2-report` después del cambio dan al menos 96 en las tres categorías: **`v2-report` pasa a bloqueante y la excepción de 2026-12-19 termina**. El margen del informe en móvil es de 1 a 2 puntos (96 con la máquina cargada, 97 en reposo); si volviera a fallar, la corrección es recortar más lo descargado antes del primer pintado, no bajar el umbral. Las ejecuciones puntuales con TBT alto aparecen cuando el equipo de medición está saturado, también antes del cambio.

### Informe con los bloques de rendimiento y accesibilidad registrados (lote UI-3, 2026-12-22, Docker local, `--network none`)

Medido con la fixture ampliada (rendimiento con dos perfiles medidos y accesibilidad con incidencias), diez ejecuciones por dispositivo y mediana, en la imagen `desarrolloseguro-lighthouse:local` con la CSP de producción. Línea base: `origin/main` (bloques sin registrar, misma fixture); integración: `main` más F1b (registro del bloque de rendimiento) y F2 (bloque de accesibilidad). Se verificó que ambos bloques se pintan en el laboratorio. SEO informativo (60, `noindex`).

| `v2-report` | Rendimiento / Accesibilidad / Buenas prácticas (mediana y ejecuciones) | LCP simulado (mediana) | TBT (mediana) | CLS |
|---|---|---|---|---|
| Móvil, `origin/main` | 97 / 100 / 100 (10 de 10 con 97) | 2,50 s | 0 ms | 0 |
| Móvil, integración | 97 / 100 / 100 (10 de 10 con 97) | 2,57 s | 17 ms | 0 |
| Escritorio, `origin/main` | 100 / 100 / 100 (10 de 10) | 0,61 s | 0 ms | 0 |
| Escritorio, integración | 100 / 100 / 100 (10 de 10) | 0,61 s | 0 ms | 0 |

Los bloques añaden 0,86 kB (gzip) de CSS y 7,4 kB (gzip) de JS al paquete del informe (que solo se descarga con `?audit-report=`), con un efecto de +0,07 s en el LCP móvil que no cambia la nota. Todas las categorías quedan por encima de 96; no hizo falta optimizar.

### La CSP de producción y los paquetes diferidos (descubierto en UI-21)

La CSP generada por `build-public-site-assets.mjs` usa hashes y `'strict-dynamic'` (y no `'self'`, porque `controls-and-evidence.md` exige el mismo criterio a los dominios auditados). **Chromium bloquea los `import()` y los `<link rel="modulepreload">` de los módulos que cuelgan de un `<script type="module">` escrito en el HTML**, porque los considera insertados por el analizador (comprobado con Chromium 158). El laboratorio no enviaba la CSP, así que un paquete diferido pasaba las medidas y habría fallado en producción (V1 en blanco, informe sin cargar). Se resolvió así:

- `src/spa-boot` sustituye en el `index.html` compilado la etiqueta del módulo de entrada por un guion clásico de arranque (con SRI y hash en la CSP, como `theme.js`). El guion crea el módulo de entrada con `document.createElement("script")` (con su integridad): los módulos creados por un guion de confianza y sus `import()` sí los admite `'strict-dynamic'`.
- El mismo guion conoce la ruta antes de que descargue el paquete de entrada y pide a la vez el paquete diferido que esa ruta necesita (V1 en `/app/`, informe en `/app/v2/?audit-report=`), con su integridad y su hoja de estilo. Por eso no hay descarga en serie.
- `scripts/lighthouse-static-server.mjs` envía ahora la CSP generada (`dist/nginx-security-headers.conf`) como hace nginx. Cualquier bloqueo de la CSP aparece como error de consola y baja Buenas prácticas.

**Decisión de puerta (UI-21).**

- `v2-progress` y `/app/` siguen **bloqueantes**.
- `v2-report` es **bloqueante** (20 de 20 ejecuciones móviles de `v2-progress` y `v2-report` con al menos 96 en Rendimiento, Accesibilidad y Buenas prácticas). La puerta de red sigue bloqueando.

## Informes JSON como diagnóstico (norma 23)

- Variable opcional `LIGHTHOUSE_JSON_OUTPUT_DIR`: si está definida y no vacía, `scripts/lighthouse-lab.mjs` escribe ahí el JSON completo de Lighthouse de cada objetivo y dispositivo con el nombre `<objetivo>-<mobile|desktop>.json` (por ejemplo `v2-report-mobile.json`) y no lo borra al terminar. Sin variable, los JSON van al directorio temporal y se borran como antes.
- El certificado y la clave efímeros nunca se escriben en ese directorio: siguen en el temporal, que sí se borra.
- En CI, el job «Browser tests (Playwright)» fija la variable en `${{ runner.temp }}/lighthouse-json` y sube esos JSON como artefacto `desarrollo-seguro-lighthouse-json-<sha>` con `if: always()` (también si el gate falla) y retención de 14 días.
- No cambia ningún umbral, ninguna puerta ni dependencias. El artefacto solo sirve para ver LCP, TBT y demás métricas de una ejecución concreta.
- Cubierto por `scripts/lighthouse-lab.spec.mjs` (`lighthouseJsonOutputDirectory`).

## Chunks en la cadena crítica del informe

El informe V2 (`v2-report`) se mide con la cadena HTML, guion de arranque, paquete de entrada, paquete del informe y sus hojas de estilo. Cada chunk JS o CSS extra en esa cadena es una petición más y baja el LCP móvil (1-2 puntos de margen). Por eso un módulo compartido por paquetes diferidos debe vivir en el paquete de entrada (ver `href-https-defense.md`, regla 6). `pnpm build` falla si aparece un chunk de `safe-url` menor de 1 KiB (`check-app-chunks.mjs`). Antes de abrir PR con cambios de bundle, compárese la lista de `dist/assets` con la de la última línea base: no debe aparecer ningún chunk nuevo en la cadena del informe.

## Bloques del informe diferidos (LHREP, 2026-12-25)

- El paquete del informe contiene el validador del contrato y el veredicto. Los bloques que van debajo (`report-block-registry`) forman otro paquete, que se pide después del primer pintado (dos fotogramas y un margen de 100 ms; sin margen en una pestaña oculta) y se revela de uno en uno, en tareas separadas. No se precarga desde el guion de arranque.
- El contenido y el orden finales son los mismos que pintando todo de una vez (`public-audit-report-deferred.spec.tsx`). Mientras faltan bloques, el contenedor lleva `aria-busy` y reserva una pantalla, así que el pie no se desplaza.
- Si el paquete de los bloques no carga, el informe lo dice y ofrece volver a cargarlo.
- Efecto medido (imagen de CI `v1.65.0-noble`, Chromium 1254, `--network none`): baja el TBT móvil de `v2-report`; no cambia de forma apreciable el LCP, que depende de cuándo se piden los datos.
- El margen (LHM, 2026-12-25): sin él, la petición del paquete de los bloques a veces terminaba antes del LCP observado y la simulación de Lighthouse la sumaba a la cadena del LCP (móvil: unos 2,71 s o 2,86 s en lugar de 2,56 s).

## Margen del informe en móvil (LH2, 2026-12-26)

CI dio 95 en `v2-report` móvil y paró un despliegue. Reproducido en la imagen de CI: 96 de mediana y 95 de mínimo. Se corrigieron dos causas, sin tocar umbrales, textos ni datos:

- **CLS 0,078.** La hierba era fija mientras el informe cargaba y pasaba al flujo al pintarlo. Ahora va en el flujo desde la carga (`meadow-hedgehog.md`); lo cubre `e2e/public-audit-v2-report-mobile.spec.ts`.
- **LCP.** `theme.js` y el guion de arranque eran dos peticiones que bloqueaban el primer pintado. `build-public-site-assets.mjs` los incrusta en el `index.html` de `/app/` y añade a `script-src` el resumen de cada uno (sin `'unsafe-inline'`). Las páginas estáticas siguen usando `theme.js` como fichero. Lo cubre `build-public-site-assets.spec.mjs`.

| `v2-report` (10 ejecuciones, `--network none`) | Rendimiento | LCP | FCP | CLS |
|---|---|---|---|---|
| Móvil, antes | mediana 96, mínimo 95 | 2,57 s | 1,22 s | 0,078 |
| Móvil, después | 98 en las 10 | 2,34 s | 0,91 s | 0 |
| Escritorio, antes | 99 | 0,59 s | 0,33 s | 0,068 |
| Escritorio, después | 100 | 0,53 s | 0,24 s | 0 |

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

- En móvil y escritorio, Rendimiento, Accesibilidad y Buenas prácticas de `/app/`, `/app/v2/`, `v2-progress` y `v2-report` obtienen al menos 96 (bloqueante).
- En las páginas estáticas medidas, esas mismas categorías obtienen al menos 96 en móvil y escritorio (bloqueante). En cada categoría por debajo de 96 se imprimen sus auditorías fallidas (id y título) como causa probable.
- Antes de activar el gate se midió tres veces: la variación previa de la home móvil (83/98) se debía a un CLS de 0,34 causado por la cabecera, que se pintaba desplegada hasta que `navigation.js` (diferido) la plegaba, y por el logo del aviso sin dimensiones. `navigation-capability.js` marca la capacidad en `<head>` antes del primer pintado y el logo declara su tamaño intrínseco.
- La categoría SEO se incluye en el informe y se muestra como dato informativo; cualquier puntuación es válida para la puerta mientras `/app/` esté marcada `noindex`.
- La puerta falla si falta evidencia de solicitudes de red o si Lighthouse observa una solicitud a un origen externo.
- La página medida usa HTTPS y las comprobaciones de HTTPS de Buenas prácticas no se excluyen ni se convierten en informativas.
- El runner dedicado sirve el bundle ya construido; no recompila código con dependencias nativas de otra distribución Linux.
- El comando local reproducible es `docker build --target development-security-lighthouse -t desarrolloseguro-lighthouse:local .` seguido de `docker run --rm --network none desarrolloseguro-lighthouse:local`.
- Las puntuaciones SEO solo vuelven a ser bloqueantes tras una decisión explícita de producto y la actualización de esta especificación.

## Paridad de la imagen Docker

La etapa `development-security-lighthouse` del `Dockerfile` usa la imagen oficial de Playwright con la **misma versión** que `@playwright/test` de `apps/desarrollo-seguro/web`, porque el laboratorio resuelve Chromium a través de ese paquete. Un test de `scripts/lighthouse-lab.spec.mjs` lo comprueba. Si se actualiza uno, se actualiza el otro en el mismo cambio. La etapa `development-security-privacy-browser` sigue la misma regla con `playwright` de `apps/desarrollo-seguro/worker`. Ambas comprobaciones están en `scripts/playwright-image-version-policy.spec.mjs`, que se ejecuta en `scripts/ci-preflight.sh`.
