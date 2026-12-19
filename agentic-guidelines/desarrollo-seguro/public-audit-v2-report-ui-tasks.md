# V2: troceo y briefs de la interfaz del informe

Plan de ejecución de [`public-audit-v2-report-ui.md`](public-audit-v2-report-ui.md) (la «spec»). Estado: **pendiente de aprobación** (2026-12-19). Ninguna tarea empieza sin que el desarrollador indique cuál (norma 17) y las tareas visuales esperan además a la lámina UI-0 aprobada (D12). Cada tarea es un PR pequeño con código, pruebas y documentación juntos (norma de commits revisables).

## Orden, dependencias y paralelismo

| Tarea | Resumen | Depende de | Paralelo con | Bloqueada por pregunta |
|---|---|---|---|---|
| UI-0 | Lámina de progreso e informe (prototipo en `references/`) | — | UI-3, UI-4 | P1, P2, P3, P4, P5 |
| UI-4 | Arreglo del separador de etiquetas en «Estados de consentimiento» | — | UI-0, UI-3 | — |
| UI-1 | Mover los módulos solo-V2 del informe a `public-audit-v2/report/` (sin cambio visible) | UI-4 | UI-0, UI-3 | — |
| UI-3 | Laboratorio Lighthouse: fixture de API y objetivo del informe V2 | — | UI-0, UI-1, UI-4 | — |
| UI-2 | Textos jurídicos reexportados y pruebas de literalidad y vocabulario | UI-1 | UI-7, UI-8 | — |
| UI-7 | Registro de bloques y vista del informe compuesta por bloques (mismo orden y aspecto) | UI-1 | UI-2, UI-8 | — |
| UI-8 | Presentador puro del progreso por etapas | UI-1 | UI-2, UI-7 | P1 |
| UI-5 | Base SCSS de V2 sobre `_tokens.scss` | UI-0 aprobada, UI-1 | UI-2, UI-7, UI-8 | — |
| UI-6a | Primitivas de texto y estado (`ReportBlock`, `StateBadge`, `LevelBadge`, `PlainExplainer`, `TechnicalDetails`) | UI-5 | UI-6b | P6 |
| UI-6b | Primitivas visuales (`ScoreRing`, `MetricTile`, `Pictogram`, `ResponsiveTable`) | UI-5 | UI-6a | — |
| UI-9 | Vista de progreso | UI-6a, UI-6b, UI-8 | UI-10…UI-16 | P2, P3 |
| UI-10 | Cabecera del informe y veredicto; retirar cabecera/pie duplicados y anclas según P4 | UI-6a, UI-6b, UI-7 | UI-9, UI-12…UI-16 | P4, P7 |
| UI-11 | Bloques de incumplimientos legales, normativa y pendientes de confirmar | UI-2, UI-10 | UI-12…UI-16 | P6 |
| UI-12 | Recorrido del consentimiento (`PhaseJourney`) | UI-6a, UI-6b, UI-7 | resto de bloques | — |
| UI-13 | Estado del navegador (cookies, almacenamiento, terceros) | UI-6a, UI-6b, UI-7 | resto de bloques | — |
| UI-14a | Datos y destinatarios + seguridad de la conexión | UI-6a, UI-6b, UI-7 | resto de bloques | P8 |
| UI-14b | Cobertura, «Cómo se hizo» y fuentes | UI-6a, UI-7 | resto de bloques | P8 |
| UI-15 | Bloque de opciones de interés legítimo | UI-2, UI-6a, UI-7 | resto de bloques | P9 |
| UI-16 | Vista de entrada (solicitud e historial) | UI-6a, UI-6b | bloques del informe | P10 |
| UI-17 | Recorrido integrado, Lighthouse de todas las vistas, limpieza de huérfanos y `doc/` | todas | — | — |
| F1–F4 | Bloques futuros: rendimiento, accesibilidad, dimensiones, prácticas de consentimiento | UI-17 y su contrato de datos en core | entre sí | contrato de cada spec |

Notas de paralelismo:

- Todas las tareas de bloque (UI-11 a UI-15) añaden una línea a `report-block-registry.ts`. El conflicto es trivial pero real: se fusionan de una en una y cada una rebasa sobre la anterior.
- UI-4 va antes de UI-1 porque ambas tocan `public-audit-report-consent-section.tsx`.
- UI-0 solo toca `agentic-guidelines/desarrollo-seguro/references/` y puede ir en paralelo con cualquier tarea de código.

## Preámbulo común de todos los briefs

El orquestador pega este bloque **antes** de cada brief. El subagente ejecutor no ve la conversación.

```text
Trabajas en el monorepo de DesarrolloSeguro.org (TypeScript, React 19, Vite, Vitest, Playwright, SCSS).
Tu worktree es aislado; usa rutas absolutas dentro de él. Antes de empezar:
1. Lee AGENTS.md completo. Mandan sus normas: 3 (SOLID, un archivo por responsabilidad), 8 (solo SCSS),
   9 (ninguna dependencia nueva, nada de pnpm install), 10 (si algo afecta a producto, interacción o resultado
   visual y no está decidido, PARA y pregunta), 17 (tarea pequeña), 19 (incumplimientos acreditados no se
   rebajan), 25 (imágenes optimizadas), 28 (secciones = vistas), 29 (vistas con recursos visuales con
   significado), 30 (navegador solo headless), 31 (tests y fixtures al día con copy y estilos en la misma tarea).
2. Lee agentic-guidelines/desarrollo-seguro/public-audit-v2-report-ui.md (la «spec») y este archivo de tareas.
3. NO toques: /app/ V1 (public-scan-portal.tsx y cualquier archivo que importe), auditoría privada
   (internal-audit-*, processor-auditor-*), apps/desarrollo-seguro/{api,worker,persistence}, core
   (salvo que tu brief lo diga), Grumphya ni otros servicios. No despliegues, no hagas push ni PR salvo que
   el brief lo pida. Nada de `git add -A`: añade solo tus archivos.
4. Textos jurídicos (spec §5.1): se importan de su origen y se muestran literalmente. No los redactes, no los
   resumas, no los «aclares». Vocabulario prohibido en spec §5.2.
5. Entorno: node en ~/.nvm/versions/node/v24.20.0/bin (antepónlo al PATH). Si el worktree no tiene
   node_modules, enlázalos desde el checkout principal como indica AGENTS.md («Dependencias en worktrees
   aislados»): node_modules raíz como directorio real con enlaces por entrada (salvo .pnpm-task-run-state-v1),
   y en apps/desarrollo-seguro/web/node_modules enlaza cada entrada salvo @desarrolloseguro/core, que debe
   apuntar al core de TU worktree. Compila core antes de typecheck/vite:
   (cd apps/desarrollo-seguro/core && ./node_modules/.bin/tsc -p tsconfig.json).
   No ejecutes `pnpm install`, `pnpm exec` ni `pnpm -r` si faltan paquetes: informa del bloqueo.
6. Verificación web (desde apps/desarrollo-seguro/web, una vez sobre el estado final):
   ./node_modules/.bin/vitest run src
   ./node_modules/.bin/tsc --noEmit
   ./node_modules/.bin/eslint src e2e --max-warnings=0
   ./node_modules/.bin/vite build && node scripts/build-public-site-assets.mjs
   Desde la raíz: node scripts/test-public-site-pages.mjs
   e2e afectados: ./node_modules/.bin/playwright test e2e/<archivo> (con acceso a loopback desde el
   primer intento; si falta el navegador, instala la revisión con el binario del propio paquete).
7. Capturas: Playwright con viewport {width:390,height:844} y {width:1440,height:900}, colorScheme light y
   dark, guardadas FUERA del repo; comprueba document.documentElement.scrollWidth === innerWidth en móvil y
   que no hay peticiones a hosts distintos de 127.0.0.1. Nunca `chrome --window-size`. No cambies la ventana
   visible del usuario.
8. Docker solo efímero (--rm) y limpio al terminar; nada de prunes globales.
9. Commits pequeños terminados en «Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>». Documentación
   (doc/ y la spec) en el mismo commit que el código al que se refiere.
10. Informe final: qué cambiaste (rutas), resultado de cada comando de verificación, capturas (rutas
   absolutas) y cualquier duda que hayas dejado sin resolver. No des por buena una tarea con un comando rojo.
```

## Briefs por tarea

### UI-0 · Lámina de progreso e informe V2

- **Objetivo:** prototipo estático para aprobar la dirección visual antes de implementar (D12).
- **Archivos:** nuevo `agentic-guidelines/desarrollo-seguro/references/vista-informe-v2-v1.html` (prototipo autocontenido; CSS y JS en línea están permitidos solo en `references/`).
- **Contenido:** (1) vista de progreso con los siete pasos en sus estados (hecho, en curso, incompleto, pendiente, no se completó) según las respuestas a P1–P3; (2) vista de informe con los bloques de la spec §6.2 en el orden propuesto, con un incumplimiento legal acreditado, un pendiente de confirmar, el recorrido de las cuatro fases, fichas de cookies/terceros, un bloque «No medido» y un bloque futuro de rendimiento de ejemplo; (3) estados vacío y de error. Ambos temas con botón de tema, móvil y escritorio. Parte del lenguaje de `references/vista-informe-v1.html` y `references/home-escaner-vivo-v3.html` (tokens §8 de `site-redesign-escaner-vivo.md`), sin ventanas modales para hallazgos legales.
- **Datos:** solo dominios `*.example`, etiqueta visible «Ejemplo». Los textos jurídicos se copian literalmente de `core/src/public-audit-published-copy-v1.ts`; los rótulos nuevos de interfaz se marcan con `<!-- copy nuevo -->`.
- **Aceptación:** abre sin red; contraste AA anotado al final del archivo (como en T1); el desarrollador la aprueba. Hasta entonces UI-5 en adelante no empiezan.
- **Verificación:** capturas 390/1440 × claro/oscuro con Playwright; ninguna petición externa.
- **No tocar:** nada fuera de `references/`.

### UI-4 · Separador de etiquetas en «Estados de consentimiento»

- **Objetivo:** corregir «Observación con perjuicioObservada» (las etiquetas de una observación se concatenan sin separador).
- **Archivos:** `apps/desarrollo-seguro/web/src/public-scan-portal/public-audit-report-consent-section.tsx` y su prueba (nueva o en `public-audit-report.spec.tsx`).
- **Pasos:** prueba roja que exija que el texto accesible de cada observación separe resultado, estado y causa (por ejemplo con « · » o elementos de lista); arreglo mínimo; sin cambiar copy.
- **Aceptación:** la prueba pasa; ningún otro archivo cambia; captura del bloque en móvil.
- **No tocar:** textos de `public-audit-report-copy.ts`.

### UI-1 · Mover el informe V2 a `public-audit-v2/report/`

- **Objetivo:** que todo lo exclusivo de V2 viva bajo `public-audit-v2/`, para cambiarlo sin riesgo para V1.
- **Pasos:** (1) repite el `grep` de importadores de la spec §2.3 y confirma que ningún archivo de V1 importa los módulos a mover; (2) `git mv` de `public-scan-portal/public-audit-report*` (tsx, ts, scss, specs y fixture) y `public-audit-model-advisory-copy-v2.ts` a `public-audit-v2/report/`, conservando nombres; (3) actualiza imports; (4) sin cambios de lógica, copy ni estilos.
- **Aceptación:** `git diff -M --stat` solo muestra renombrados más cambios de import; misma cantidad de pruebas en verde antes y después (anota ambas cifras); `public-scan-portal.tsx` y los componentes de V1 sin cambios.
- **No tocar:** `report-evidence-format.ts`, `public-date-format.ts` y cualquier módulo que use V1.

### UI-3 · Lighthouse del informe V2 con fixture

- **Objetivo:** que el informe V2 tenga gate ≥ 96 (hoy solo se mide `/app/v2/` vacío porque el servidor del laboratorio no sirve la API).
- **Archivos:** `scripts/lighthouse-static-server.mjs`, `scripts/lighthouse-targets.mjs`, sus specs (`scripts/lighthouse-lab.spec.mjs` y los que correspondan), un fixture JSON de informe V2 válido en `scripts/fixtures/` (generado a partir de `publicAuditReportV2Fixture("browser-state")` y validado con `parsePublicAuditPublicReportV2` en un test), y `agentic-guidelines/desarrollo-seguro/lighthouse-laboratory.md`.
- **Pasos:** el servidor del laboratorio responde **solo** a `GET /api/desarrollo-seguro/v1/public-audit-v2/reports/<id del fixture>` con el fixture (cualquier otra ruta `/api/` sigue en 404); nuevo objetivo bloqueante `v2-report` con `/app/v2/?audit-report=<id>&audit-host=example.org`. El laboratorio sigue con `--network none`.
- **Aceptación:** test del servidor (ruta servida, ruta no servida, cabeceras `no-store`); laboratorio local en Docker con los objetivos `v2` y `v2-report` en móvil y escritorio; anota las puntuaciones actuales como línea base. Si `v2-report` queda por debajo de 96 hoy, **no** lo silencies: informa las causas y deja el objetivo como bloqueante solo si el desarrollador lo decide (pregunta al orquestador).
- **No tocar:** el servidor de producción ni la API.

### UI-2 · Textos jurídicos y vocabulario bajo prueba

- **Objetivo:** blindar la spec §5 antes de rediseñar.
- **Archivos:** nuevo `public-audit-v2/legal-texts/approved-legal-texts.ts` (solo reexporta constantes existentes de core y de `report/`; no redacta nada), `approved-legal-texts.spec.ts`, nueva utilidad de prueba `public-audit-v2/test-support/published-vocabulary.ts` y su spec, y pruebas que rendericen la vista del informe con cada fixture V2 (`complete`, `incomplete`, `grave-cap`, `critical-cap`, `unknown-destination`, `browser-state` y la variante legal de `public-audit-report-legal-finding.spec.tsx`).
- **Reglas de la utilidad:** falla si el texto renderizado contiene «ilegal», «vende datos», «sanción impuesta», «susceptible de sanción», «posible incumplimiento» o «€» fuera del bloque `PUBLIC_AUDIT_LEGAL_CONSEQUENCE_BLOCK_V1`; falla si el bloque común aparece más o menos de una vez cuando hay consecuencias legales.
- **Aceptación:** todas las pruebas pasan sobre el código actual (si alguna falla, informa: es un hallazgo, no lo corrijas sin preguntar).

### UI-7 · Registro de bloques

- **Objetivo:** introducir el contrato `ReportBlockDefinition` (spec §4.1) sin cambio visible.
- **Archivos:** `public-audit-v2/report/report-block-registry.ts` (+ spec), `report-view.tsx` (compone cabecera actual + bloques del registro), adaptación de `public-audit-report.tsx` para delegar.
- **Pasos:** envuelve cada sección actual en una definición (`id`, `order`, `select`, `Component`) con el **orden actual**; `select` devuelve `null` cuando la sección hoy no se pinta (por ejemplo, estado del navegador sin evidencia).
- **Aceptación:** pruebas del registro (ids únicos, orden estable, `null` → no se pinta); el DOM del informe con cada fixture es idéntico al anterior (compara `container.innerHTML` antes/después en una prueba temporal o por captura).

### UI-8 · Presentador de progreso

- **Objetivo:** modelo puro `trabajo → pasos` para la vista de progreso.
- **Archivos:** `public-audit-v2/progress/progress-presenter.ts` (+ spec) y `progress/progress-copy.ts`.
- **Reglas:** siete pasos en el orden de `PUBLIC_AUDIT_V2_STAGES`; el estado de los pasos anteriores al actual sigue la respuesta a P1 (si no hay respuesta, «Superado» sin afirmar resultado); el actual traduce `code` con la spec §4.4; los siguientes «Pendiente»; `queued` → todos pendientes; `failed` → `errorCode` llano. Sin porcentajes ni estimaciones de tiempo. Tiempo transcurrido solo desde `startedAt`.
- **Aceptación:** tabla de casos en la spec de pruebas cubre cada `state` × `code` × etapa y los errores.

### UI-5 · Base SCSS

- **Objetivo:** V2 sobre los tokens del sitio (spec §4.3).
- **Archivos:** `public-audit-v2/styles/_report-tokens.scss` (alias de V2 sobre `t.$*` si hacen falta), `public-audit-v2-page.scss`, `public-audit-v2-admission.scss`, `report/*.scss`; si falta un color, `desarrollo-seguro/styles/_themes.scss` en ambos temas.
- **Pasos:** sustituir `rem` y pila `system-ui` por `t.$font-text`, `t.$type-*`, `t.$space-*`, `t.$radius-*`; centrar el contenedor de la vista de entrada; valores según la lámina aprobada.
- **Aceptación:** `grep -E '#[0-9a-fA-F]{3,8}|rgba?\(' apps/desarrollo-seguro/web/src/public-audit-v2` vacío; ninguna pila `system-ui` propia; capturas antes/después; `node scripts/test-public-site-pages.mjs` y suite web en verde.

### UI-6a · Primitivas de texto y estado

- **Archivos:** `public-audit-v2/ui/{report-block,state-badge,level-badge,plain-explainer,technical-details}.{tsx,scss,spec.tsx}`.
- **Reglas:** spec §4.2 y §4.4; `LevelBadge` usa `--ds-danger*` solo para «Incumplimiento legal acreditado»; `TechnicalDetails` rechaza (prueba) recibir un modelo de nivel legal acreditado; copy desde `public-audit-v2/copy/`.
- **Aceptación:** pruebas de rol, nombre, jerarquía y texto visible por estado; captura de un catálogo de primitivas en ambos temas (página de prueba temporal fuera del repo o historia en test).

### UI-6b · Primitivas visuales

- **Archivos:** `public-audit-v2/ui/{score-ring,metric-tile,pictogram,responsive-table}.{tsx,scss,spec.tsx}`.
- **Reglas:** `ScoreRing` en SVG con texto «N de 100» y estado «Sin nota» con motivo; sin «%»; `MetricTile` sin cifra si el estado no es «Medido»; pictogramas SVG en línea `aria-hidden`, 112×72, trazo 2; `ResponsiveTable` apila filas a 390 px sin desbordar.
- **Aceptación:** pruebas; capturas 390/1440; animaciones desactivadas con `prefers-reduced-motion`.

### UI-9 · Vista de progreso

- **Archivos:** `public-audit-v2/progress/*` (componentes), `public-audit-v2-job-list.tsx` o su sustituto según P2, rutas en `public-audit-v2-routes.ts` si P2 decide URL propia, e2e `e2e/public-audit-v2-progress.spec.ts`, `doc/public-audit-v2-admission.md`.
- **Reglas:** spec §6.1; `aria-live="polite"` anuncia solo cambios de paso o de estado; el paso actual con `aria-current="step"`; al terminar, comportamiento de P3; el seguimiento no escribe en `localStorage`, `sessionStorage` ni cookies.
- **Aceptación:** e2e con API simulada que recorre `queued → running (varias etapas y códigos) → complete/incomplete/failed`; teclado; reduced-motion; capturas; actualiza el e2e existente de `public-portal.spec.ts` que afirma «Capturando el tráfico» si cambia ese texto.

### UI-10 · Cabecera del informe y veredicto

- **Archivos:** `report/report-view.tsx`, `report/blocks/verdict-*`, `public-audit-v2-page.tsx`, specs y e2e de la página.
- **Reglas:** se eliminan la cabecera con logotipo, el pie y el enlace de salto propios del informe (quedan los del sitio); navegación entre bloques según P4; el veredicto usa `ScoreRing`, el título y la descripción de `resolvePublicAuditSummaryCopyV1` sin cambiarlos, una explicación llana aparte y fichas con el recuento por nivel; topes por severidad con «Severidad del informe (criterio interno)»; nombre de la nota según P7.
- **Aceptación:** un solo `h1`; una sola cabecera y un solo pie; pruebas de nota disponible / no disponible con motivo; vocabulario (UI-2) en verde.

### UI-11 · Incumplimientos legales, normativa y pendientes

- **Archivos:** `report/blocks/legal-findings-*`, `report/blocks/legal-procedure-*`, `report/blocks/pending-findings-*`, specs; retira la sección de hallazgos antigua cuando quede sin uso.
- **Reglas:** spec §5 y criterios (a)–(i) de `public-audit-v2-legal-tracker-findings.md`; tarjetas legales siempre visibles, en rojo D7, con descargo, fecha y condiciones de medición; bloque común una vez; candidatos y pistas de Luna con su texto exacto y «no forma parte de la puntuación»; «Cómo se formó la nota» a `TechnicalDetails`.
- **Aceptación:** pruebas de literalidad y vocabulario; las pruebas actuales de hallazgos legales siguen en verde o se actualizan en la misma tarea sin cambiar ningún texto jurídico.

### UI-12 · Recorrido del consentimiento

- **Archivos:** `report/blocks/consent-journey-*`, specs.
- **Reglas:** `PhaseJourney` con las cuatro fases y su estado llano (spec §4.4); resuelve la ambigüedad «Observado» + «No hay observaciones publicadas» con un texto que distinga «fase observada sin resultados publicables» de «fase no observada» (texto nuevo marcado para aprobación según P6).
- **Aceptación:** lista semántica equivalente al diagrama; pruebas por estado de fase.

### UI-13 · Estado del navegador

- **Archivos:** `report/blocks/browser-state-*` (a partir de `public-audit-report-browser-state-*`), specs.
- **Reglas:** fichas de totales con `MetricTile`; tarjetas de proveedor reconocido; no reconocidos sin atribuir finalidad; tabla en `ResponsiveTable` dentro de detalle; nunca valores ni nombres de claves no reconocidas; textos actuales de privacidad intactos.
- **Aceptación:** pruebas actuales del estado del navegador en verde (o actualizadas sin cambiar textos); a 390 px sin desbordamiento y sin scroll horizontal interno en la vista principal.

### UI-14a · Datos y destinatarios, y seguridad de la conexión

- **Archivos:** `report/blocks/data-flows-*`, `report/blocks/connection-security-*`, specs.
- **Reglas:** explicación llana de qué es un destinatario y de cada comprobación (DNS, certificado, respuesta del servidor, cabeceras) con estado por comprobación; los códigos (`A`, `AAAA`, HTTP, nombres de cabecera) solo en `TechnicalDetails` según P8.
- **Aceptación:** pruebas por estado; vocabulario en verde.

### UI-14b · Cobertura, «Cómo se hizo» y fuentes

- **Archivos:** `report/blocks/coverage-*`, `report/blocks/method-*`, `report/blocks/sources-*`, specs.
- **Reglas:** «Qué se pudo comprobar y qué no» como lista medido/no medido; cronología, redirecciones, navegaciones y versiones de reglas/rúbrica dentro de `TechnicalDetails`; fuentes con enlace externo `rel="noopener noreferrer"` y aviso de sitio externo.
- **Aceptación:** pruebas; el texto de límites conocido sin cambios.

### UI-15 · Opciones de interés legítimo

- **Archivos:** `report/blocks/legitimate-interest-*`, specs, fixture con `legitimateInterestOptions`.
- **Reglas:** solo si P9 lo autoriza; muestra `blockTitle` y `text` literales del informe, nivel «Hecho medido», fase «Estado inicial del aviso»; sin cuantías ni precepto; `select` devuelve `null` si el campo no existe.
- **Aceptación:** prueba de literalidad contra el texto del dictamen #6 de `public-audit-v2-legitimate-interest-options.md`.

### UI-16 · Vista de entrada

- **Archivos:** `public-audit-v2-page.tsx`, `public-audit-v2-admission-section.tsx`, `public-audit-v2-request-form.tsx`, sus SCSS y specs.
- **Reglas:** sin «V2» visible en eyebrows ni títulos (las pruebas que lo afirman se actualizan); composición según P10; pictograma de qué hace el análisis; casilla de autorización con el texto actual (es una condición de admisión: no se cambia sin decisión).
- **Aceptación:** e2e existentes de `public-portal.spec.ts` actualizados en la misma tarea; capturas.

### UI-17 · Integración, Lighthouse, limpieza y documentación

- **Objetivo:** cerrar el rediseño con el recorrido completo (norma 21).
- **Pasos:** e2e integrado entrada → progreso → informe en ambos temas y con reduced-motion; Lighthouse `v2`, `v2-report` (y `v2-progress` si P2 da URL propia) ≥ 96 móvil y escritorio; eliminar clases, SCSS y componentes huérfanos; `doc/public-audit-v2-report-view.md` (nuevo, para personas) y actualización de `doc/public-audit-v2-read-only-entry.md`, `doc/public-audit-v2-browser-state-view.md`; marcar esta spec como implementada; Sonar local.
- **Aceptación:** criterios globales de la spec §9.

### F1–F4 · Bloques futuros

Cada uno sigue el criterio de la spec §7 y empieza solo cuando su dato exista en `PublicAuditPublishedReportV2`: F1 rendimiento (`performanceMeasurements`, spec de laboratorio), F2 accesibilidad (dictamen #9, peso cero, vocabulario prohibido propio), F3 dimensiones (spec de puntuación, «rúbrica anterior» para informes viejos), F4 prácticas de consentimiento y diseño multi-CMP (dictámenes #3–#8, sin cuantías). Cada brief se redacta cuando se aborde, copiando el preámbulo común.

## Preguntas abiertas

En orden de prioridad. Se plantean al desarrollador **una por turno** (norma 11). Ninguna se ha respondido por inferencia.

1. **P1 · Resultados parciales durante el análisis.** La API del trabajo solo publica la etapa actual y su código; no publica el resultado de las etapas ya terminadas ni datos provisionales. *Por qué:* el objetivo pide mostrar «los resultados disponibles hasta ahora» y eso no es posible sin cambiar API y worker, que están fuera de esta línea. *Opciones:* A) solo progreso por pasos con los datos actuales; B) ampliar el contrato del trabajo con el estado final de cada etapa y recuentos neutros (por ejemplo, «N cookies observadas antes de elegir»), con su propia spec y tareas de API/worker; C) publicar un informe provisional. *Recomendación:* A ahora y B como spec posterior; C no, porque un informe provisional podría mostrarse como definitivo.
2. **P2 · ¿El progreso es una vista propia?** Hoy es una lista dentro de la vista de entrada que se pierde al recargar. *Por qué:* la norma 28 trata cada sección como vista, y la decisión cambia rutas, privacidad (el identificador del trabajo iría en la URL) y la prueba Lighthouse del progreso. *Opciones:* A) vista propia con URL `/app/v2/?audit-job=<id>&audit-host=<dominio>` que sobrevive a recargas, sin guardar nada en el navegador; B) mantenerlo dentro de la vista de entrada; C) vista propia sin URL (se pierde al recargar). *Recomendación:* A.
3. **P5 · Dirección visual y referencias.** *Por qué:* D12 exige lámina aprobada y no puedo inferir el aspecto. *Opciones:* A) partir del lenguaje de `references/vista-informe-v1.html` (anillos, fichas, tarjetas) sin ventanas modales para lo legal; B) lámina nueva con otra dirección; C) A con una «zona pantalla» oscura (`--ds-screen-*`) para el progreso, como la escena de la home. *Recomendación:* C. ¿Hay informes o paneles de referencia (imágenes o URL) que te gusten o quieras evitar?
4. **P4 · Índice de bloques dentro del informe.** Hoy hay una barra de anclas. *Por qué:* la norma 28 solo permite anclas si las autorizas, y el informe mide 6 000–11 600 px. *Opciones:* A) quitar el índice; B) índice de bloques como excepción autorizada (igual que en la política de privacidad, T9c); C) índice solo en escritorio. *Recomendación:* B.
5. **P6 · Aprobación del copy llano.** *Por qué:* las explicaciones «Qué significa», los estados y los nombres de pasos son copy nuevo, y algunas frases quedan junto a incumplimientos legales (la norma 32 da prevalencia al abogado en redacción publicable). *Opciones:* A) el agente redacta en la lámina y tú apruebas en bloque; B) A y además revisión del abogado de las explicaciones junto a hallazgos legales, candidatos y estados del consentimiento; C) revisión frase a frase. *Recomendación:* B.
6. **P3 · Qué pasa al terminar el análisis.** *Por qué:* cambiar de vista sola puede desorientar y mover el foco de lectores de pantalla. *Opciones:* A) aviso y botón «Ver el informe»; B) abrir el informe automáticamente; C) mostrar el resumen del veredicto en la propia vista de progreso y botón al informe completo. *Recomendación:* A.
7. **P7 · Nombre y forma de la nota.** *Por qué:* hoy conviven «Evaluación ética», «N de 100» y el rótulo «Legalidad» de V1; con dimensiones habrá varias cifras. *Opciones:* A) «Evaluación ética: N de 100» como marco, con dimensiones debajo cuando existan; B) «Nota» a secas; C) otro nombre que indiques. *Recomendación:* A, coherente con T9g.
8. **P9 · Mostrar ya las opciones de interés legítimo.** El informe publica `legitimateInterestOptions` (texto del dictamen #6) y la interfaz lo ignora. *Por qué:* no sé si se dejó oculto a propósito. *Opciones:* A) mostrarlo en su bloque (UI-15); B) esperar a otra decisión. *Recomendación:* A, porque su spec ya fija la presentación en bloque propio.
9. **P8 · Profundidad del detalle técnico.** *Por qué:* decide qué datos (estados HTTP, registros DNS, cabeceras, versiones de reglas, navegaciones) siguen siendo públicos. *Opciones:* A) conservar todo dentro de plegables «Detalle técnico»; B) retirar parte del informe público; C) llevarlo a una vista técnica aparte. *Recomendación:* A, por transparencia y para el procedimiento de rectificación.
10. **P10 · Vista de entrada.** Hoy mezcla «Solicitar análisis» y «Consultar historial». *Por qué:* norma 28 y jerarquía de la vista. *Opciones:* A) una sola vista con la solicitud primero; B) dos vistas; C) historial dentro del informe («otros informes de este dominio»). *Recomendación:* A.

Nota de proceso: esta especificación se entrega en commits solo de documentación por petición expresa del orquestador (fase de planificación previa a cualquier código, norma 6), lo que constituye una excepción a la norma de no crear commits solo de documentación.
