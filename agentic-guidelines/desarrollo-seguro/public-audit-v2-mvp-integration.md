# Informe V2 integrado (MVP)

Estado: **especificación (no implementada)**. Fecha: 2026-12-22. Decisiones del orquestador y del desarrollador recogidas en la sección 9. Normas 6, 10, 11, 17, 19, 21 a 24, 31 y 32 de `AGENTS.md`.

Fuentes: [`public-audit-v2-consent-not-applicable.md`](public-audit-v2-consent-not-applicable.md) (etapa «no aplica», NA1 a NA8), [`public-audit-v2-cookie-policy-evidence.md`](public-audit-v2-cookie-policy-evidence.md) (política de cookies como evidencia, CP1 a CP6, secciones 11 a 17), [`public-audit-v2-scoring-dimensions.md`](public-audit-v2-scoring-dimensions.md) (dimensiones y nota, T6a), [`public-audit-v2-no-notice-cookies.md`](public-audit-v2-no-notice-cookies.md) (regla de ausencia de aviso, fuera del MVP), [`public-audit-v2-report-ui.md`](public-audit-v2-report-ui.md) (presentación del informe) y los dictámenes #11 a #15 en `agentic-guidelines/desarrollo-seguro/`.

## 1. Problema y objetivo

Hoy el informe publicado V2 integra solo parte de lo que ya existe como módulos puros en el worker y en el core. Varias piezas están implementadas y probadas, pero no llegan al informe:

- la etapa de consentimiento «no aplica» (`decideConsentStage`) no tiene entrada real ni salida en el informe;
- la lectura de la política de cookies y su cruce con las cookies observadas no alimentan la etapa ni el informe;
- la nota V3 (`assessPublicAuditScoreV3`) no se calcula para ningún informe;
- el DTO `PublicAuditPublishedReportV2` no tiene campos para la etapa de consentimiento, la política de cookies ni la nota V3.

**Objetivo del MVP.** Que un informe nuevo muestre, de extremo a extremo, la etapa de consentimiento con su resultado real, la nota V3 sustituyendo a la V2 cuando la bandera correspondiente esté encendida, y la lectura pasiva de la política de cookies detrás de su propia bandera, con los textos ya aprobados por el abogado. Los informes antiguos se muestran tal como están.

**Principio del desarrollador:** MVP primero. Los casos límite se pulen después. Luna y la regla de ausencia de aviso quedan fuera del MVP. Mientras la ausencia no se pueda evaluar, la V3 nunca se presenta como nota final.

## 2. Mapa de integración verificado

Estado verificado por lectura del código en `main` (`f8bce415`). Rutas relativas a `apps/desarrollo-seguro/`.

| Pieza | Módulo | Estado | ¿Llega al informe publicado hoy? |
|---|---|---|---|
| Observación del navegador: rechazo (2.ª pasada), cookieless, rendimiento, anotación de rastreadores | `worker/src/public-audit-v2-browser-*.ts` | Implementada | Sí |
| Nota V2 | `core/src/public-audit-published-report-v2.ts`, `worker/src/public-audit-report-composer-v2.ts` vía `composePublicAuditReportV2` | Implementada | Sí |
| Etapa de consentimiento (NA1, decisión) | `worker/src/public-audit-v2-consent-stage.ts`, `public-audit-v2-consent-stage-types.ts`, `public-audit-v2-consent-stage-load-checks.ts` | Implementada, sin conectar. Exige `captureLocation` igual a `PUBLIC_AUDIT_V2_CAPTURE_LOCATION` (`"EU"`, constante en `worker/src/public-audit-v2-notice-two-loads-compare.ts`) | No |
| Detector de controles de consentimiento (NA2a y NA2b) | `worker/src/public-audit-v2-consent-control-detector.ts` | Implementado, sin cableado en la captura | No |
| Comparador de dos cargas | `worker/src/public-audit-v2-notice-two-loads-compare.ts` (`compareNoticeLoads`, `toAbsenceEvidenceFacts`) | Implementado; alimenta la regla de ausencia | No |
| Política de cookies: localizador, lectura pasiva, registro, cruce, textos | `worker/src/public-audit-v2-cookie-policy-*.ts` (CP1 a CP5c) | Implementada, sin conectar al informe ni a la puntuación | No |
| Registro de la política (CMP) | `worker/src/public-audit-v2-cookie-policy-cmp-registry.ts` | Implementado | No |
| Nota V3 (T6a) | `core/src/public-audit-rubric-v3-score.ts` (`assessPublicAuditScoreV3`, `ScoreInput`, `ScoreResult`) | Implementada como módulo puro; pesos iniciales decididos (sección 9, Q11) | No |
| Regla de ausencia de aviso y combinador | `public-audit-v2-no-notice-*` (spec) | Pendiente de Luna | No |
| Luna | — | No integrada | No |

Cadena de datos del informe: `worker/src/public-audit-baseline-aggregate-v2.ts` → `worker/src/public-audit-report-assembler-v2.ts` → `worker/src/public-audit-report-composer-v2.ts` → `persistence/src/public-audit-v2-report-store.ts` → `api/src/public-audit-read-v2/public-audit-v2-read.service.ts` → `web/src/public-audit-v2/` (presentación).

## 3. Decisiones ya tomadas por el desarrollador

Estas decisiones no se reabren en esta spec.

- **D-1. Sustitución de la nota.** La nota V3 sustituye a la V2 en los informes nuevos. Los informes antiguos se muestran como están, sin recalcular. La V3 se activa con una bandera apagada por defecto en código y encendida en `compose.production.yaml` solo cuando se verifique.
- **D-2. Lectura pasiva de la política.** Va detrás de una bandera propia que queda **encendida en el despliegue** (piloto `noindex`, dominios autorizados).
- **D-3. MVP primero.** Los casos límite se pulen después.
- **D-4. Luna y ausencia de aviso fuera del MVP.** La V3 sin el tope de ausencia se marca como **incompleta**: provisional, sin sello. Nunca es nota final.
- **D-5. Presentación.** Textos solo los aprobados en los dictámenes. Sin textos nuevos sin aprobación.

Decisiones tomadas en las specs de origen y que esta spec respeta: etapa «no aplica» sin penalización y con la misma dimensión y pesos (consent-not-applicable, sección 7); política como evidencia solo a favor de la infracción y sin clasificar cookies no reconocidas solo por la política (cookie-policy-evidence, sección 11.3); nota provisional con el texto del dictamen #13, sección 13.2; cobertura y completitud (scoring-dimensions, dictamen #12, sección 12.2).

Banderas, en el patrón del proyecto (`DS_PUBLIC_AUDIT_V2_*_ENABLED`, valor por defecto `false` en código y `${VAR:-valor}` en compose):

- `DS_PUBLIC_AUDIT_V2_SCORE_V3_ENABLED` (D-1);
- `DS_PUBLIC_AUDIT_V2_COOKIE_POLICY_ENABLED` (D-2);
- `DS_PUBLIC_AUDIT_V2_CONSENT_STAGE_ENABLED` (sección 9, Q5).

## 4. Alcance y límites

**Dentro del MVP:**

- Contrato del DTO con campos opcionales para la etapa de consentimiento, la política de cookies y la nota V3 (sección 6).
- Adaptador de observación a la entrada de la etapa de consentimiento, con el cableado de captura que hoy falta.
- Conexión de la etapa al procesador, al agregado y al compositor, detrás de bandera.
- Lectura pasiva de la política de cookies por HTTP directo, detrás de bandera, usada solo como entrada de la etapa de consentimiento.
- Nota V3 con topes, detrás de bandera, que sustituye a la V2 en informes nuevos.
- Presentación de la etapa, de la nota provisional y de la nota V3 con los textos aprobados.
- Recorrido integrado con evidencia por etapa.

**Fuera del MVP:**

- Luna en cualquiera de sus funciones (localización, reconocimiento visual, validación de `absent`).
- La regla de ausencia de aviso (`no_notice_unexempt_cookies_before_choice`) y su tope de 39.
- Publicar hallazgos de política de cookies, con fragmento, URL y retención (sección 9, Q2).
- Puerto de navegador real para la lectura de la política (CP3 deja el puerto solo como contrato). El MVP lee por HTTP directo (sección 9, Q4).
- Sellos: no se conceden ni se publican (sección 9, Q7).
- Cambios en la regla A, en el catálogo de rastreadores, en el clasificador T3 o en la dimensión de accesibilidad (peso cero).
- Cualquier cambio en `/app/`, en la auditoría privada, en la V1 o en otros servicios. Grumphya no se toca.
- Recalcular o reescribir informes ya publicados.
- Publicar el repositorio o cambiar su visibilidad.

## 5. Modelo de estados del MVP

**Etapa de consentimiento.** `decideConsentStage` devuelve `not_applicable`, `applicable` o `indeterminate`. Esos tres valores coinciden con `StageState` de la nota V3, así que la etapa se pasa a la nota sin traducción.

**Etapa de ausencia de aviso.** Fuera del MVP, pero la nota la necesita (decidido, sección 9, Q3):

- si no hay cookies no exentas instaladas antes de elegir, la etapa es `not_applicable`: la regla de ausencia solo actúa sobre ellas;
- si las hay, la etapa es `indeterminate` con motivo `absence_pending_luna`. La nota queda provisional y sin sello.

**Señal interna `nonExemptCookiesBeforeChoice` (decidido 2026-12-22, coordinador).** Dato interno del pipeline, no parte de `consentStage` publicado ni de su validación de claves exactas. Lo calcula `decideConsentStage` antes de cualquier salida temprana y viaja hasta el compositor de la nota V3 (`scoreV3OptionFor`), que lo convierte en `nonExemptCookiesBeforeChoice` de la fuente. Valores:

- `true`: en ambas cargas concordantes hay cookies no exentas reconocidas antes de elegir. Ausencia: `indeterminate` (`absence_pending_luna`).
- `false`: en ambas cargas concordantes no hay ninguna. Ausencia: `not_applicable`. Esto incluye los controles de consentimiento sin cookies no exentas y las salidas tardías por motivo `unrecognized_*`, `located_unread` o `consent_control_without_context`, porque la regla solo mira cookies no exentas.
- `null`: no determinable. Cargas discordantes, primera carga con problema (`firstLoadProblem`), ubicación no declarada, o lectura de cargas fallida. Ausencia: `indeterminate`, sin inventar valor.

Pruebas: un caso por valor y uno por cada salida temprana relevante; y una prueba de que el informe publicado es byte a byte igual con y sin el cambio (la señal no entra en `consentStage` ni en el informe).

**Nota V3.** Se calcula con `assessPublicAuditScoreV3`. Con alguna etapa `indeterminate`, `provisional` es verdadero y `sealAllowed` es falso (que no se publica, sección 9, Q7). `completeness` es `partial`.

**Observación esencial (`essentialObservation`).** Propuesta de correspondencia a validar contra la nota V2 actual en la tarea T5:

- `complete`: las dos cargas llegan a `load`, sin truncado (`tree`, `dom`, `budget`, `time`) ni fallo de observación;
- `incomplete`: hay truncado o una carga no llega a `load`;
- `failed`: fallo de captura o de lectura del documento.

**Dimensiones.** Se usan las reglas de la spec de dimensiones. Una medición de rendimiento no medida (`not_measured_budget` o `not_measured_failed`) deja la dimensión sin evaluar y no penaliza.

## 6. Contrato del DTO (tarea T1)

`PublicAuditPublishedReportV2` (en `core/src/public-audit-published-report-v2.ts`) añade campos **opcionales** y aditivos. No cambia `policyVersion`.

- `consentStage?`: `{ status: "not_applicable" | "applicable" | "indeterminate"; motive: <motivo cerrado>; }`. Los motivos cerrados se copian de `CONSENT_STAGE_MOTIVES` y se fija una prueba que compara ambas listas.
- `cookiePolicy?`: estado de lectura (`disabled`, `read`, `located_unread`, `not_located`, motivo cerrado de no lectura) y, para cada cookie declarada que cuente, solo nombre y categoría cerrada. **No** incluye texto, URL, citas ni fragmentos (R9 de la spec de política, en la parte de publicación).
- `scoreV3?`: bloque completo opcional. Cuando existe, son obligatorios `score`, `unavailableReason`, `appliedCap`, `coverage`, `completeness`, `provisional`, `resolvedChecks` (N), `totalChecks` (M) y `appliedCapFindingRef` (T6-0a, sección 7). `sealAllowed` se calcula en el módulo y **no** se publica en el MVP (sección 9, Q7).
  - **`scoreV3.dimensions?` (F3-1, 2026-12-22).** Clave opcional y aditiva dentro de `scoreV3`: `{ privacy, legal, performance }`, cada una `{ status: "scored", score: entero 0-100 }`, `{ status: "not_applicable" }` o `{ status: "not_evaluated" }`, sin texto libre, cuantías ni sanciones. Un `scoreV3` de nueve claves (los ya guardados) sigue siendo válido y no devuelve `dimensions`; el parser no rellena valores por defecto. Rechaza claves ajenas, estados fuera del vocabulario, `score` no entero o fuera de 0-100, `scored` sin `score` y `not_applicable`/`not_evaluated` con `score`. Invariantes cruzadas: con `score` no nulo hay al menos una dimensión `scored` o `not_applicable`; con `unavailableReason: "no_evaluable_dimensions"` ninguna está `scored`; las dimensiones resueltas (`scored` o `not_applicable`) no superan `resolvedChecks` (cada dimensión es una entrada del catálogo). Solo contrato en core: ningún productor escribe el campo todavía (F3-2). Orden de despliegue: este parser antes que el worker que escriba el campo.
  - **Publicación de `scoreV3.dimensions` en el worker (F3-2, 2026-12-22).** Alcance: informes nuevos con la nota V3 encendida (`DS_PUBLIC_AUDIT_V2_SCORE_V3_ENABLED`) y la bandera nueva `DS_PUBLIC_AUDIT_V2_SCORE_V3_DIMENSIONS_PUBLISH_ENABLED`, `false` en código. Encendida en `compose.production.yaml` desde 2026-12-24 (decisión del desarrollador, tras desplegar la PR #451 con el parser F3-1). **Decidido por el usuario 2026-12-24: sustituye esa decisión; `false` por defecto también en compose** (ver Q20). Desde 2026-12-25, `true` por defecto en compose (ver Q21). Valores: los que ya calcula `buildPublicAuditScoreV3PublicationSource` (privacidad y cumplimiento legal con `calculatePublicAuditDimensionScoresV3`, rendimiento con `performanceDimensionV3`); no se recalcula nada. Reglas: (a) sin entrada V3 (`source` ausente, sea cual sea la causa de la nota no disponible) no se publica `dimensions`, ni siquiera como `not_evaluated`; (b) con entrada, se publica exactamente el mapa de dimensiones de esa entrada; (c) `score`, `unavailableReason`, `appliedCap`, `coverage`, `completeness`, `provisional`, `resolvedChecks`, `totalChecks` y `appliedCapFindingRef` no cambian; (d) con la bandera de dimensiones apagada, o con la nota V3 apagada, el informe es byte a byte el de antes de F3-2 (golden `worker/src/fixtures/public-audit-v2-score-v3-dimensions-off-golden.json`); (e) la bandera de dimensiones sin la nota V3 no tiene efecto; un valor distinto de `true`/`false` aborta el arranque antes de abrir recursos. Fuera de alcance: cambiar la nota, los topes o los pesos; la marca de versión de metodología (F3-3). Criterios de aceptación: tests de módulo de la publicación y de la configuración; golden de flags-off con nota V3 encendida; recorrido integrado (observación completa → informe publicado → parser público) con dimensiones encendidas, en el que el resto del informe y la nota son iguales a los del golden; registro que pasa `publishDimensions` solo con la nota V3 encendida. Orden de despliegue: el parser de F3-1 debe estar desplegado antes que este worker.

Reglas:

1. Un informe antiguo sin estos campos es válido y se parsea igual que hoy. El parser **no** rellena valores por defecto: si un campo falta, queda `undefined`.
2. Un valor fuera de las listas cerradas se rechaza con error de validación.
3. Ningún campo nuevo acepta texto libre, URL ni fragmento.
4. Informes nuevos persisten la nota V2 (`score`) y la V3 (`scoreV3`) juntas; la vista muestra la V3 cuando existe (sección 9, Q12).
5. Desde T6-0b, el historial (`GET /domains/:hostname/history`) marca cada entrada con `methodology` (`current` o `previous`), según T6-0b.

## 7. Tareas, en orden de dependencia

Orden elegido según la norma 33: cada tarea depende de la anterior. El orden es T1, T2a, T2b, T3, T4, T5, T6-0a, T6-0b, T6, T7. Cada tarea tiene su criterio de aceptación y sus pruebas. Todas las preguntas que las bloqueaban están decididas (sección 9).

### T1. Contrato del DTO y parser

- **Archivos:** `core/src/public-audit-published-report-v2.ts` y su spec; `core/src/public-audit-published-report-v2-browser.spec.ts` (fixtures); `persistence/src/public-audit-v2-report-store.ts` (verificar si la columna es JSON y no requiere migración).
- **Criterios de aceptación:** T1-AC1 los informes antiguos parsean sin cambios. T1-AC2 un motivo o estado fuera de lista falla. T1-AC3 ningún campo acepta texto, URL o fragmento (prueba con cadenas de prueba en cada campo). T1-AC4 la lista de motivos de core coincide con la de worker (prueba de igualdad).
- **Pruebas:** módulo (parser, fixtures antiguos y nuevos); integración de persistencia en memoria con ida y vuelta del JSON. Si se toca el esquema SQL, `pnpm ci:verify postgres`.
- **Bandera:** ninguna. Es aditivo.

### T2a. Adaptador puro de observación a `ConsentStageLoadInput`

- **Archivos:** nuevo módulo en `worker/src/` (p. ej. `public-audit-v2-consent-stage-observation-adapter.ts`) con su spec.
- **Qué hace:** convierte la observación de cada carga en `ConsentStageLoadInput`. `captureLocation` sale de `PUBLIC_AUDIT_V2_CAPTURE_LOCATION`, documentada como supuesto del MVP (sección 9, Q1).
- **Criterios de aceptación:** T2a-AC1 una marca de completitud de almacenamiento ausente produce `storageReadComplete: false`, nunca `true` por defecto (D4). T2a-AC2 un truncado o un fallo de observación se traslada tal cual. T2a-AC3 los controles de consentimiento se pasan como `ConsentControlClass[]` sin nombres ni textos.
- **Pruebas:** módulo con fixtures sintéticos de cada motivo de la sección 4 de la spec de consentimiento (casos A a J).
- **Bandera:** ninguna (función pura, no se llama aún).
- **Estado (2026-12-22): implementado y sin conectar.** Módulos en `worker/src/`: `public-audit-v2-consent-stage-observation-types.ts` (entradas del adaptador), `public-audit-v2-consent-stage-key-reading.ts` (D5 y D10 por carga), `public-audit-v2-consent-stage-control-reading.ts` (detector ya existente, solo clases y recuentos), `public-audit-v2-consent-stage-load-adapter.ts` (una carga a `ConsentStageLoadInput`), `public-audit-v2-consent-stage-input-adapter.ts` (dos cargas y política a `ConsentStageInput`, con `captureLocation` = `"EU"`), y `public-audit-v2-consent-stage-observation-fixtures.ts`. `disabled` se añade a `COOKIE_POLICY_STATES`.
- **Reglas de traslado fijadas en T2a:**
  - Una observación fallida traslada su `failureCode` (`observationFailure`) y la carga queda `pageLoad: "incomplete"`. Sin código, o con datos y sin `pageLoad`, es un error de contrato explícito, no un valor por defecto.
  - Una observación con datos y sin snapshot del documento se traslada como `observation_read_failed`.
  - `storageReadComplete` es `true` solo con marca explícita; ausente es `false` (D4).
  - Con política distinta de `read` (`disabled`, `located_unread`, `not_located`), toda clave no reconocida se declara `undeclared` (Q6). Con `read`, la declaración la aporta el llamador.
  - D5 reutiliza `countNonExemptInstallations` (cookies y claves de almacenamiento). Una clave que el catálogo reconoce como técnica no es no reconocida.
- **Entrada no usada:** la observación posterior al rechazo (`afterReject`) no entra en el adaptador. `ConsentStageInput` no la admite y la etapa se decide con lo observado antes de elegir (D1, D4). Pendiente de confirmar en T3.
- **Discrepancia con la lista de pruebas de T2a:** `decideConsentStage` da `applicable` (caso D, `unexempt_cookies_normal_flow`), no `indeterminate`, para una cookie no exenta antes de elegir. El «indeterminado» de la sección 9, Q3, corresponde a la etapa de ausencia de aviso, que no está en `decideConsentStage` y queda para T5. La prueba fija el comportamiento real del agregado.

### T2b. Cableado de captura: marca de almacenamiento y detector de controles

- **Archivos:** captura de observación previa al consentimiento en el worker (`worker/src/public-audit-v2-browser-*.ts`), junto con el detector ya implementado (`public-audit-v2-consent-control-detector.ts`).
- **Qué hace:** en la fase `before_consent`, checkpoint `initial`, marca la lectura de almacenamiento como completa o no, y ejecuta el detector de controles de consentimiento sobre el DOM renderizado, no solo el de rechazo. Dos cargas independientes con navegador nuevo, escritorio 1350×940, es-ES, salida UE (criterio 23 de consent-not-applicable).
- **Criterios de aceptación:** T2b-AC1 dos cargas con perfil limpio, sin interacción (D1). T2b-AC2 el tiempo de las dos cargas en paralelo cabe en el presupuesto de observación; se mide y se registra. T2b-AC3 un control de consentimiento visible se detecta en la carga y se refleja en `consentControls`.
- **Troceo (decidido por el desarrollador, 2026-12-22, sección 9, Q13 a Q15).** La tarea se divide en seis piezas que se implementan en orden:
  1. Contrato de transporte de la captura previa a elegir (`consentStageCapture`: snapshot acotado y nodos de control) en `run-contract`, sin cambiar el ejecutor. **Estado (2026-12-22): implementada en `feat/v2-mvp-t2b-consent-wiring`.** Módulo `worker/src/public-audit-v2-consent-stage-transport.ts`, validado por `public-audit-v2-browser-observation-validator.ts` y, por tanto, por `parsePublicAuditV2BrowserRunOutput`. Solo puede aparecer en observaciones `observed`; su ausencia no cambia el contrato.
  2. Captura en el ejecutor (snapshot y nodos de control antes de elegir) detrás de `DS_PUBLIC_AUDIT_V2_CONSENT_STAGE_ENABLED`, con integración Chromium con fixture con y sin control. **Estado (2026-12-22): implementada en `feat/v2-mvp-t2b-executor-capture`.** La bandera se lee en `public-audit-v2-browser-config.ts` (`resolvePublicAuditV2ConsentStageEnabled`; por defecto `false` en código, `true` en `compose.production.yaml`) y viaja por el registro, el procesador, el cliente del coordinador y el protocolo de ejecución como `consentStage: true`, solo cuando está activa. El ejecutor (`public-audit-v2-consent-stage-capture-executor.ts`) produce `consentStageCapture` con el snapshot ya tomado y los nodos de control de `reject_controls` (criterio Q13 de contexto sin filtrar: incluye rechazar). Si el snapshot o la captura de nodos fallan, la captura es `{ readFailure: "observation_read_failed" }` (forma cerrada; no rompe la observación). Con la bandera apagada, la observación y el informe son idénticos a los actuales (regresión en los tests de contrato, procesador y coordinador). Pendiente para piezas 3 a 5: `consentContainer` no se rellena todavía (no hay fuente de contenedor en el ejecutor; decisión Q13 sin datos de ancestros), por lo que todo control queda sin contexto hasta que el detector lo consuma; la corroboración de Q14 también se implementa en el detector.
  - **Normalización de textos en origen (2026-12-23, defecto del laboratorio local).** El validador de `consentStageCapture` rechaza caracteres de control en `labelText` y en `controlNodes[].text`. Los sitios reales devuelven etiquetas con saltos de línea y sangrías del marcado (p. ej. `"\n              \n  Para personas\n   "`), lo que hacía fallar la captura en todos los sitios probados con `consent_stage_capture_invalid`. Regla: la captura normaliza el texto antes de salir del ejecutor y del extractor, con la función compartida `collapseCapturedWhitespace` (`public-audit-v2-captured-text.ts`), que colapsa el espacio en blanco y recorta. (a) Una etiqueta de snapshot se lee en la página hasta 512 caracteres brutos y se normaliza y acota a 64 (`MAX_NOTICE_LABEL_CHARS`). (b) Una etiqueta vacía tras normalizar se **descarta**: el nodo queda sin `labelText`. (c) El nombre de un control (`controlNodes[].text`) se normaliza igual; un nombre vacío sigue siendo válido (control sin nombre). (d) El validador **no se relaja**: los caracteres de control que no son espacio en blanco siguen siendo un incumplimiento. Revisión de los demás textos que pasan por el validador: `domId`, `mechanismKey`, `id`, `role` y `classes` son identificadores o tokens del DOM (sin espacios en blanco en clases; `id` sin espacios según HTML), y los enlaces de `policyLinks` ya se normalizaban en el ejecutor. Pendiente y fuera de este cambio: un nombre de control de más de 256 caracteres tras normalizar sigue siendo `consent_stage_capture_invalid` (el validador lo trata como incumplimiento de forma y no de límite).
  3. Dos cargas independientes en el procesador, cada una con su presupuesto. Subdividida en 3a y 3b.
     - **3a (2026-12-22, en curso):** con la bandera encendida, el procesador ejecuta, después de la observación principal, dos observaciones independientes con `{ afterReject: false, consentStage: true }` (cada una con su contexto y su presupuesto, en orden). `public-audit-v2-consent-stage-loads.ts` las convierte en `ConsentStagePublicationLoad` (snapshot y nodos de control de la captura; `cleanProfile` y `passiveObservation` ciertos por diseño; `viewport: null`; sin marca de almacenamiento, que el adaptador trata como no completa). La observación principal ya no pide la captura. El resultado no emite progreso propio: su fase `consent` se cierra con el mapeo de `public-audit-v2-consent-progress-and-job-close.md`; el informe no cambia. Brechas: el viewport 1350×940 de la spec no se aplica en el contexto de observación (vale el de Playwright), la marca de completitud de almacenamiento no viaja por el protocolo y no hay fuente de política de cookies: el glue (`publishConsentStage`) no se alimenta todavía.
     - **3b-1 (2026-12-22, en curso):** viewport 1350×940 solo para las cargas de la etapa de consentimiento. `createGatedObservationContext` acepta `viewport` (ausente = el de Playwright, como antes); la observación lo pasa solo con `consentStage`. El módulo de cargas traduce ese viewport en vez de `null`. La observación principal no cambia.
     - **3b-2 (2026-12-22, en curso):** presupuesto y tiempo de cada carga (T2b-AC2). Cada carga es una llamada de observación con su propio tiempo límite y su propia puerta de peticiones (presupuesto propio, Q15). `observeConsentStageLoads` mide el tiempo de cada carga (`durationsMs`), también si una falla. **Pendiente:** publicar esos tiempos requiere un canal (el progreso solo lleva códigos cerrados); se decide con T3 y T5, y la prueba de «cabe en el presupuesto» se hace en el recorrido integrado. Las cargas se ejecutan en secuencia, no en paralelo.
     - **3b-3 (2026-12-22, en curso):** marca de completitud de almacenamiento (`storageReadComplete`), derivada en el traductor de cada carga sin cambiar el protocolo: `true` solo si la observación es `observed` y `discardedEntries` = 0. **Cambio 2026-12-23 (spec «no aplica», sección 21):** el criterio pasa a `unreadEntries` = 0; las peticiones bloqueadas y los duplicados ya no cuentan como lectura incompleta. Una lectura cortada por tiempo, presupuesto o aborto deja la observación `failed`. **Decisión (agente principal, 2026-12-22, revisable; opción B):** `storageReadComplete` es `true` solo si la lectura se hizo en la carga inicial, `discardedEntries` = 0 y la lectura no se cortó por tiempo ni presupuesto. Razón: el dictamen 16 (A1) exige cargas completas para «No aplica»; ante duda, «No concluyente» antes que un «No aplica» falso.
     - **3b-4 (2026-12-22, en curso):** traductor puro `consentStageCookiePolicyOf` (`public-audit-v2-consent-stage-cookie-policy.ts`) de la lectura pasiva (`PassiveCookiePolicyResult`) a `ConsentStageCookiePolicyObservation`. `disabled` → `disabled`; `not_found` → `not_located`; `inaccessible`, `not_interpretable`, `too_large` y `read_limit_exceeded` → `located_unread`; leída → `read`, con `declared_tracking` para una cookie cuyo nombre exacto aparece con una categoría de R1 y `undeclared` para el resto. **Decisión B (agente principal, MVP, revisable):** el registro pasivo solo conserva las categorías R1, así que una cookie que la política declara técnica o necesaria se clasifica `undeclared`, no `declared_technical`. Más conservador para «No aplica» (dictamen 16, A1). Opción A (ampliar el registro) queda en `wanna-bes.md`. **Pendiente:** que la lectura pasiva se encienda dentro de la etapa (bandera y coste de red) se decide en 3b-5.
     - **3b-5a (2026-12-22, en curso):** recogida de enlaces de la portada en la captura de la etapa, sin consumirlos. Decisión del desarrollador (opción A): los enlaces son los `a[href]` de la portada renderizada en la carga de consentimiento, en el documento principal. Ubicación: `notice` si el enlace está dentro de un diálogo (`role` `dialog`/`alertdialog`) o de un ancestro cuyo `id` o clase coincide con `NOTICE_CONSENT_ATTRIBUTE_PATTERN`; `footer` si está dentro de `<footer>` o de `role` `contentinfo`; `other` en el resto. Solo `http(s)` absolutos; la consulta, el fragmento y las credenciales se eliminan en el ejecutor. Validador con límites: 256 enlaces, 2048 caracteres de href, 128 de texto; sobrepasarlos deja los enlaces **no leídos** (campo ausente), sin recorte silencioso. Un fallo al leer los enlaces no falla la captura: el campo queda ausente y los nodos y el snapshot siguen. Campo opcional `policyLinks` de `PublicAuditV2ConsentStageCapture`. Bandera `DS_PUBLIC_AUDIT_V2_COOKIE_POLICY_READ_ENABLED` (`resolvePublicAuditV2CookiePolicyReadEnabled`): apagada en código, encendida en `compose.production.yaml`; un valor distinto de `true`/`false` aborta el arranque. En 3b-5a la bandera solo se valida; su consumo llega con 3b-5b.
     - **3b-5b (2026-12-22, en curso):** el procesador lee la política de cookies tras las dos cargas, con `DS_PUBLIC_AUDIT_V2_COOKIE_POLICY_READ_ENABLED` encendida (solo con `consentStage`, porque los enlaces vienen de sus cargas). Enlaces: los de `policyLinks` de la primera carga; sin captura de enlaces, no hay candidatos y la lectura devuelve «no encontrada» (`not_located`). Lectura: `readPassiveCookiePolicy` con el puerto HTTPS de producción (DNS público, sin navegador); el lector de producción se inyecta solo con la bandera. Traducción con `consentStageCookiePolicyOf` y decisión con `publishConsentStage` (`public-audit-v2-consent-stage-decision.ts`). Un lector que lanza se trata como «localizada sin leer» (`inaccessible`) y el error no sale del módulo. El progreso no lleva código de etapa propio (ver «Progreso de la etapa de consentimiento»). El valor de la etapa no se publica todavía (T3 y T5). Con la bandera apagada no se abre ninguna conexión y el informe no cambia.
  4. Glue puro: adaptador más `decideConsentStage`; cualquier error se convierte en `indeterminate` con `observation_failed` y detalle `observation_read_failed`.
  5. Propagación de `consentStage` por capture, aggregate, composer y assembler, con regresión de bandera apagada.
  6. Recorrido integrado en orden (E1 a E8, sección 7), flags en `compose.production.yaml`, documentación y limpieza de `wanna-bes.md`.
- **Pruebas:** módulo del cableado; **integración con Chromium real** en loopback (fixture local con y sin control de consentimiento, con y sin cookie no exenta). Obligatorio ejecutar desde el primer intento con acceso elevado a loopback (norma operativa de hooks y loopback).
- **Bandera:** `DS_PUBLIC_AUDIT_V2_CONSENT_STAGE_ENABLED`, valor por defecto `false` en código.

#### T2b-4. Glue puro: observación → `PublishedConsentStageV2` (2026-12-22)

Módulo puro que une el adaptador T2a, el detector y `decideConsentStage` y devuelve el valor publicable del DTO (sección 6). No abre navegadores, no lee páginas y no se conecta al procesador (eso es T3).

- **Entrada:** dos cargas previas a elegir y el estado de la política, en el formato de `ConsentStageObservation` de T2a, salvo `ambiguousCorroborated`, que el módulo deriva de los nodos de cada carga (regla 3).
- **Salida:** `{ consentStage: { status, motive }, diagnostic }`. `consentStage` cumple el parser del DTO (`parseOptionalPublishedConsentStageV2`). `diagnostic` es `null` o un par `{ stage, code }` con códigos cerrados y sin textos, nombres de cookie ni valores de la página.
- **Orden:** (1) validación de entrada (`input`); (2) derivación de corroboración por carga (`corroboration`); (3) `adaptConsentStageObservation` (`adapter`); (4) `decideConsentStage` (`stage`). Cada etapa se ejecuta una vez y su fallo corta el recorrido.

Reglas:

1. **Errores → `indeterminate`.** Cualquier excepción de una etapa se convierte en `indeterminate` con motivo `observation_failed` y `diagnostic` con la etapa y el código: `consent_stage_input_invalid` (entrada), `consent_stage_load_failed_without_failure_code` y `consent_stage_load_observed_without_page_load` (adaptador, contratos de T2a), o `unexpected_error` para cualquier otro error. Nunca se usa un valor por defecto que oculte el error.
2. **`observation_read_failed` no se publica.** El adaptador y el procesador lo usan como código de fallo (`observation_read_failed` en `detail`), pero el vocabulario cerrado del DTO solo tiene `observation_failed`. Decisión de implementación de T2b-4: el motivo publicado es siempre `observation_failed` y el código `observation_read_failed` queda solo en `diagnostic`. Añadir un motivo al DTO requiere cambiar T1 y se decide aparte.
3. **Corroboración de `ambiguous` (decisión del desarrollador, 2026-12-22).** Un control `ambiguous` cuenta para D8 solo si su mecanismo (`mechanismKey`; sin clave, el mecanismo por defecto) tiene otro control con contexto de las clases contadas (`accept`, `reject`, `configure`, `save_preferences`). `ambiguousCorroborated` de la carga es `true` solo si **todos** sus `ambiguous` están corroborados. Como `ConsentStageLoadInput` tiene un booleano por carga, con un `ambiguous` sin corroborar la carga queda sin corroborar; el resultado es conservador (nunca «no aplica» por un `ambiguous` sin contexto). Las dos cargas se corroboran por separado.
4. **Contexto de consentimiento.** El módulo consume `consentContainer` tal como lo entrega la captura (contenedor de CMP del catálogo o diálogo con información de cookies). No lo deriva: la derivación pertenece a la captura (T2b, primera parte).
5. **Sin contenido publicado.** Ningún campo de `consentStage` ni de `diagnostic` contiene nombres o valores de cookies, textos de control ni URLs.

Criterios de aceptación de T2b-4: T2b4-AC1 un fallo de entrada, de adaptador o de etapa produce `indeterminate` y `observation_failed` con diagnóstico de la etapa que falló. T2b4-AC2 el resultado cumple el parser del DTO. T2b4-AC3 un `ambiguous` sin otro control con contexto en su mecanismo no cuenta; con él, sí. T2b4-AC4 el recorrido glue → adaptador → detector → `decideConsentStage` deja evidencia de cada etapa y el mismo resultado que las etapas por separado.

### T3. Conectar la etapa de consentimiento al procesador, al agregado y al compositor

- **Archivos:** `worker/src/public-audit-baseline-aggregate-v2.ts`, `worker/src/public-audit-report-assembler-v2.ts`, `worker/src/public-audit-report-composer-v2.ts`, y los tests que expresan el contrato anterior (norma 31).
- **Qué hace:** con la bandera encendida, llama a `decideConsentStage` y añade `consentStage` al informe. Con la bandera apagada, el informe es **idéntico** al de hoy. La política entra como `cookiePolicy` (`disabled` si su bandera está apagada, sección 9, Q4).
- **Criterios de aceptación:** T3-AC1 bandera apagada: informe byte a byte igual al actual (prueba de regresión). T3-AC2 un sitio solo con cookies exentas, dos cargas concordantes y sin controles da `not_applicable` con motivo `no_unexempt_cookies_two_loads` (criterio 1 de consent-not-applicable). T3-AC3 la etapa `not_applicable` no genera penalización ni tope (criterio 2). T3-AC4 la prueba que esperaba «Nota no disponible» para `after_reject_control_not_found` en un sitio solo con cookies exentas se actualiza en esta misma tarea.
- **Pruebas:** módulo del compositor; integración del agregado con el decisor (fixtures de los casos A a J); regresión con bandera apagada.
- **Bandera:** `DS_PUBLIC_AUDIT_V2_CONSENT_STAGE_ENABLED`.

### T4. Lectura pasiva de la política de cookies y cruce, detrás de bandera

- **Archivos:** `worker/src/public-audit-v2-cookie-policy-passive-read.ts`, `public-audit-v2-cookie-policy-cross-check.ts` y sus reglas. Integración en la observación pasiva (CP3) y en la entrada de la etapa.
- **Qué hace:** cuando la bandera está encendida, lee la política por HTTP directo (sección 9, Q4) y clasifica las cookies no reconocidas por el catálogo con la correspondencia de la sección 9, Q6. Alimenta **solo** la etapa de consentimiento. No publica hallazgos (sección 9, Q2).
- **Criterios de aceptación:** T4-AC1 la lectura no hace clic, no envía formularios y no acepta ni rechaza (R8). T4-AC2 ninguna clasificación nace solo de la política (cookie-policy-evidence, sección 11.3): una cookie no reconocida declarada solo por la política produce `indeterminate`, no `non_exempt`. T4-AC3 con la bandera apagada, la salida de la etapa no cambia. T4-AC4 la salida no contiene texto de la política, URL ni citas (criterios 13 y 14 de cookie-policy-evidence). T4-AC5 los límites Q7 de cookie-policy-evidence (10 s, 1 MiB, 3 peticiones) producen su motivo cerrado. T4-AC6 ningún hallazgo de política llega al informe publicado (sección 9, Q2).
- **Pruebas:** módulo con fixtures de tablas, listas, CMP y texto libre; integración con fixtures HTTP en loopback; prueba de que el resultado de la regla de ausencia (que queda fuera) no cambia.
- **Bandera:** `DS_PUBLIC_AUDIT_V2_COOKIE_POLICY_ENABLED`, `false` en código; `true` en `compose.production.yaml` (D-2 indica encendido en el despliegue, con verificación previa).

### T5. Nota V3 con topes, sustituyendo a la V2 en informes nuevos

- **Archivos:** nuevo adaptador de observación + etapas a `ScoreInput` (p. ej. `worker/src/public-audit-v2-score-v3-adapter.ts`), `core/src/public-audit-rubric-v3-score.ts` (sin cambios de cálculo), composición en `public-audit-report-composer-v2.ts`. Pesos: 45/45/10, o 40/40/20 con rendimiento menor de 80, en un único parámetro versionado (sección 9, Q11). Implementado el adaptador puro en T5a; el cableado al informe es T5b.
- **Qué hace:** con la bandera encendida, calcula `scoreV3` a partir de `essentialObservation`, `dimensions`, `stages` (consentimiento y ausencia, sección 5) y `activeFindings`. Persiste `score` (V2) y `scoreV3` juntas en informes nuevos. Con la bandera apagada, el informe usa la V2 como hoy.
- **Criterios de aceptación:** T5-AC1 bandera apagada: informe sin cambios (regresión). T5-AC2 con la etapa de ausencia `indeterminate`, `provisional` es verdadero y `sealAllowed` es falso (criterio de D-4). T5-AC3 sin nota (`score: null`), se muestra «Nota no disponible» con su motivo, sin inventar valor. T5-AC4 los topes se aplican solo con un hallazgo activo que los justifique: tope 39 solo con la regla de ausencia (fuera del MVP), tope 50 por deficiencia informativa acreditada (sección 9, Q8). T5-AC5 un informe antiguo no se recalcula. T5-AC6 los pesos salen de un único parámetro versionado.
- **Pruebas:** módulo del adaptador (fixtures de cada rama, incluido el tope 50); integración del compositor con bandera encendida y apagada.
- **Bandera:** `DS_PUBLIC_AUDIT_V2_SCORE_V3_ENABLED`, `false` en código. En `compose.production.yaml`, encendida desde 2026-12-25 (Q21).
- **Estado T5c, PR 1 (2026-12-22, en curso):** propagación de la etapa de consentimiento publicada (`consentStage`) desde el procesador hasta el agregado, el compositor y el ensamblador, con el campo opcional del informe. Sin etapa (bandera apagada o sin lectura de política) el agregado es idéntico al de antes. Con etapa, `essentialObservationStatus` es `complete` si hay transporte completo, navegador (carga inicial y rechazo observados, sin causa de captura) y etapa resuelta (no `indeterminate`). Un fallo de las dos cargas publica `observation_failed`; la causa de la etapa es `consent_<motivo>` (o la causa de captura si el navegador no completó). Decisiones de esta PR (agente principal, aceptadas): (1) `run.status` queda `incomplete` mientras Luna esté fuera del MVP, porque el contrato exige Luna completo para `complete`; la observación esencial `complete` es lo que usa scoreV3. (2) `summaryCode` queda `audit_incomplete`: el contrato solo admite `audit_complete` con estado `complete`, y no se relaja la regla de core. `audit_incomplete` es veraz mientras falte Luna. (3) La etapa `capture` queda `incomplete` con `capture_observation_incomplete`, porque la captura completa exige aceptación y retirada, que no se observan. Esa causa no entra en la observación esencial: `essentialObservationStatus` depende solo del transporte, del navegador (carga inicial y rechazo) y de la etapa de consentimiento. (4) Sin lectura de política no hay etapa publicable: la causa genérica queda documentada. Pendiente: el cableado de `scoreV3` al informe (T5b, con su bandera) y las decisiones (1) y (2) para el responsable del producto.
- **Estado de T5b (2026-12-22): implementado en `feat/v2-mvp-t5b-score-v3-wiring`.**
  - Publicación: `worker/src/public-audit-v2-score-v3-publication.ts` decide el bloque `scoreV3`. Con la bandera apagada no hay bloque. Con la entrada ausente no hay nota: `essential_observation_incomplete` si la observación no está completa y `v3_input_unavailable` en otro caso (cobertura 0, completitud parcial). Solo el error de entrada del módulo se convierte en `v3_input_unavailable`.
  - Cableado: opción `scoreV3` en el compositor, el agregado, los procesadores y el registro. El registro resuelve `DS_PUBLIC_AUDIT_V2_SCORE_V3_ENABLED` y aborta con un valor inválido.
  - Nota vigente: la V3 es vigente si tiene valor numérico; en otro caso, la V2. La API devuelve `scoreV3` en el informe y, en el historial, `score` con `methodology` (`current` si la nota es la de V3, `previous` si es la V2), según #369.
  - Motivo cerrado nuevo en el DTO: `v3_input_unavailable`.
  - **Hueco abierto (bloquea la nota numérica en producción).** No existe el constructor de `PublicAuditV2ScoreV3Source` en el flujo de análisis. Faltan: (a) las dimensiones de privacidad y cumplimiento legal, que requieren la tabla grupo→dimensión de la spec de dimensiones (todavía PROPUESTA) y su cálculo; (b) la dimensión de rendimiento desde `scan-performance-v1`; (c) la etapa de consentimiento en el informe (T3, sin conectar); (d) los hechos de cookies no exentas antes de elegir (regla de ausencia, fuera del MVP). Hasta entonces, con la bandera encendida, el informe publica `essential_observation_incomplete` o `v3_input_unavailable`, y la nota vigente es la V2.
  - **Estado de T5c (2026-12-22): implementado en `feat/v2-mvp-t5c-score-v3-dimensions`.** Dimensiones de privacidad y legal desde los grupos de la rúbrica con la tabla cerrada; rendimiento como media de móvil y escritorio (ambos requeridos); etapa de consentimiento `indeterminate` (provisional, sin sello); regla de ausencia `null`; tope 50 de `tracker_storage_before_choice_v1` grave o crítico acreditado, publicado con `appliedCapFindingRef`. Constructor: `worker/src/public-audit-v2-score-v3-source.ts`, llamado por el compositor solo con bandera encendida y observación completa. La fixture de run completo no existe en el worker: el recorrido se prueba desde grupos y rúbrica, no desde un informe completo.
  - La captura de producción (`assemblePublicAuditBaselineAggregateV2`) es siempre incompleta. La nota numérica solo se prueba en el módulo de publicación; el recorrido integrado cubre la nota no disponible.

### T6-0a. Contrato obligatorio de cobertura y tope en `scoreV3`

- **Origen:** dictamen 16, D1 («N de M comprobaciones resueltas»), D3 (tope por hallazgo acreditado) y D4 (versión de la metodología). Se basa en `origin/main` y es previa a T5b, que emitirá esta forma.
- **Archivos:** `core/src/public-audit-score-v3-check-catalog-v1.ts` (catálogo y su spec); `core/src/public-audit-published-score-v3-v2.ts` y su spec; `core/src/public-audit-published-report-v2.ts` (validación cruzada) y su spec; `worker/src/public-audit-v2-score-v3-adapter.ts` y sus specs; prueba de recorrido adaptador→parser en `worker/src/public-audit-v2-score-v3-publish-chain.spec.ts`.
- **Catálogo `SCORE_V3_CHECK_CATALOG_V1` (versión `public-audit-score-v3-check-catalog-v1`).** Cerrado: las tres dimensiones (`privacy`, `legal`, `performance`) y las dos etapas (`consent_stage`, `absence_notice_rule`). M = 5. Las funciones «Próximamente» o «Previsto» no están en el catálogo y no cuentan. Cambiar la unidad de cómputo exige una versión nueva.
- **N.** Una dimensión resuelve si está `scored` o `not_applicable`. Una etapa resuelve si está `applicable` o `not_applicable`. `not_evaluated` e `indeterminate` no resuelven. Una entrada del catálogo ausente en la entrada es error; nunca se asume resuelta. N es una cifra de cobertura, no un porcentaje de cumplimiento; `coverage` no cambia.
- **Bloque `scoreV3` (obligatorios cuando el bloque existe).** `resolvedChecks` (entero ≥ 0), `totalChecks` (entero ≥ 1), `appliedCapFindingRef` (identificador no vacío, o null sii `appliedCap` es null). Invariantes: `resolvedChecks ≤ totalChecks`; `provisional` implica `resolvedChecks < totalChecks`; las invariantes previas de nota, tope y completitud se mantienen. El parser rechaza claves ajenas y valores fuera de vocabulario.
- **Validación cruzada.** El parser del informe (las tres vías) exige que `appliedCapFindingRef`, cuando no es null, sea el `findingId` de un hallazgo publicado en `findings`. El parser de `scoreV3` no conoce los hallazgos y no la valida por sí solo.
- **Referencia del tope en el adaptador.** Hallazgo de menor valor de tope; a igualdad, el `findingRef` menor en orden alfabético. El `findingRef` que recibe el adaptador es el `findingId` publicado. El valor del tope debe coincidir con `appliedCap`; si no, error.
- **Criterios de aceptación.** T6-0a-AC1 informes sin bloque `scoreV3` parsean igual que antes. T6-0a-AC2 un bloque sin alguno de los tres campos nuevos, o con N > M, M = 0, provisional con N = M o referencia no válida, se rechaza. T6-0a-AC3 tablas de N/M por combinaciones de dimensiones y etapas; una entrada del catálogo ausente falla. T6-0a-AC4 empate de topes resuelto de forma determinista. T6-0a-AC5 referencia de tope que no está entre los hallazgos publicados invalida el informe en las tres vías. T6-0a-AC6 el recorrido adaptador → assess → publicación → parser pasa.
- **Pruebas:** módulo (catálogo, parser, adaptador); contrato (informe en las tres vías de parseo); integración adaptador→`assessPublicAuditScoreV3`→publicación→parser.
- **Bandera:** ninguna. Es aditivo mientras no exista bloque publicado (T5b aún no está fusionada).

### T6-0b. Historial con método de cálculo

- **Alcance:** `GET /domains/:hostname/history` añade `methodology: "current" | "previous"` a cada entrada. `current` sii el informe tiene `scoreV3`; entonces `score` = `scoreV3.score`. `previous` sin bloque. Los informes antiguos no se recalculan.
- **Archivos:** `api/src/public-audit-read-v2/public-audit-v2-read.service.ts` y su spec; `web/src/public-audit-v2/public-audit-v2-api.ts` (`parseHistory`) en el mismo PR.
- **Pruebas:** historial V3, V2 y mixto; y `pnpm ci:verify postgres` si cambia el lector.

### T6. Presentación

- **Archivos:** `web/src/public-audit-v2/` (bloques de etapa de consentimiento y de nota, y la marca de nota provisional).
- **Qué hace:** muestra la etapa `not_applicable` con su texto aprobado (consent-not-applicable, 11.3), la nota provisional con el texto del dictamen #13 (13.2), y la etiqueta «rúbrica anterior» en informes antiguos (scoring-dimensions, versionado). No muestra textos de política de cookies (sección 9, Q2).
- **Criterios de aceptación:** T6-AC1 ningún texto nuevo ni modificado sin aprobación; la prueba de presentación fija cada literal contra el dictamen de origen. T6-AC2 los textos no contienen las palabras prohibidas de la norma 19 («sin aviso», «sin banner», «cumple», «infracción», «incumplimiento», «riesgo», «sanción») ni cuantías, salvo los literales aprobados que sí las citan en el encuadre legal. T6-AC3 en móvil, `scrollWidth === innerWidth` en Playwright con `viewport` (no ventana de Chrome). T6-AC4 Lighthouse en laboratorio: Rendimiento, Accesibilidad y Buenas prácticas ≥ 96 en escritorio y móvil (norma 16). T6-AC5 las pruebas que fijan el texto anterior se actualizan en esta tarea (norma 31).
- **Reparto:** planificador Opus y ejecutores Sonnet (sección 9, Q9).
- **Pruebas:** módulo de presentación; e2e de la vista del informe con fixtures de cada caso (nueva, antigua, provisional, `not_applicable`); Lighthouse; SonarQube local (`bash scripts/run-sonarqube-scan.sh`).
- **Bandera:** no aplica; la vista muestra lo que venga en el DTO.

### T7. Recorrido integrado y documentación

- **Archivos:** pruebas de recorrido en `worker/src/` (p. ej. `public-audit-v2-mvp-integration.integration.spec.ts`), y `doc/` para personas (uso, bandera, operación). Limpieza de `wanna-bes.md` de lo implementado (norma 7).
- **Qué hace:** ejecuta en orden la observación de las dos cargas, la etapa, la política, la nota, la persistencia, la API y la web, con evidencia por etapa (normas 21 a 23).
- **Escenarios obligatorios:** T7-E1 solo cookies exentas, cargas concordantes, política localizada → `not_applicable` y nota provisional según Q3 (sección 9). T7-E2 cookie reconocida no exenta → `applicable` y flujo de rechazo. T7-E3 cargas discordantes → `incomplete`. T7-E4 truncado → `incomplete`. T7-E5 control de consentimiento presente → flujo normal. T7-E6 informe antiguo → se muestra igual. T7-E7 banderas apagadas → salida idéntica a la actual. T7-E8 cookie no reconocida declarada solo por la política → `indeterminate`.
- **Pruebas:** integración completa con Chromium real y loopback; si toca persistencia, `pnpm ci:verify postgres` en cluster aislado (limpio, eliminado al terminar).
- **Bandera:** las tres, con sus valores por defecto.
- **E6, informe publicado antes de las banderas (definición).** Un informe guardado sin `consentStage`, sin `scoreV3` y sin `nonExemptCookiesBeforeChoice` se lee y se muestra igual que antes. **Alcance:** API de lectura (`PublicAuditV2ReadService`), parser de core (`parsePublicAuditStoredReportV2`) y vista web del informe. **Criterios:** E6-AC1 la API devuelve el informe sin las claves `consentStage` ni `scoreV3`, con `score` igual a la nota V2 y `methodology: "previous"` en el historial. E6-AC2 el parser de core acepta el informe antiguo sin rellenar valores por defecto. E6-AC3 la vista web no muestra el bloque de etapa de consentimiento (`.ds-consent-stage`) ni la nota V3 provisional, y no emite errores ni avisos en consola. **Fixtures:** el agregado real `apps/desarrollo-seguro/test-fixtures/public-audit-v2-browser-aggregate.json` (sin campos nuevos, verificado) y `publicAuditReportV2Fixture("complete")`. **Pruebas:** módulo en API, core y web; sin e2e en esta tarea.

## 8. Criterios de aceptación del MVP

1. Un informe nuevo con las banderas encendidas muestra la etapa de consentimiento, la nota V3 y, si aplica, el estado de la política, sin campos vacíos ni valores por defecto ocultos.
2. Un informe nuevo con las banderas apagadas es igual, byte a byte, al informe actual.
3. Un informe antiguo se muestra como está y no se recalcula.
4. Toda nota V3 con una etapa indeterminada es provisional y sin sello. Ninguna nota V3 del MVP se presenta como final mientras la ausencia esté fuera (D-4).
5. Ningún texto nuevo se publica sin aprobación del abogado.
6. Ningún campo nuevo contiene texto de la política, URL, cita ni fragmento, y ningún hallazgo de política se publica (sección 9, Q2).
7. Todo módulo nuevo tiene pruebas de módulo y al menos una de integración; el recorrido T7 pasa con evidencia por etapa antes de cualquier push (normas 20 a 24).
8. Gates: tests de módulo y de integración, `pnpm ci:verify postgres` si hay persistencia, SonarQube local con Quality Gate `PASSED`, Lighthouse ≥ 96 en la vista afectada. Solo después se hace push; el deploy va después de CI verde (norma 24).

## 9. Decisiones

Decisiones del orquestador y del desarrollador del 2026-12-22, marcadas como «decidido por el orquestador/desarrollador». No quedan preguntas abiertas que bloqueen tareas.

- **Q1. Origen de `captureLocation`.** Decidido por el orquestador/desarrollador: la constante `"EU"` de `worker/src/public-audit-v2-notice-two-loads-compare.ts` se documenta como **supuesto del MVP**, no como medición. El informe la declara como ubicación de observación. No se mide la IP de salida en el MVP. **Decidido por el abogado (dictamen 20, 2026-12-23), sustituye a la decisión previa:** la ausencia no se acredita sin verificar la representatividad del origen de red; véase [`public-audit-v2-cmp-signals-and-representativeness.md`](public-audit-v2-cmp-signals-and-representativeness.md), secciones B y B.8.
- **Q2. Hallazgos de política en el MVP.** Decidido por el orquestador/desarrollador: la política solo alimenta la etapa de consentimiento. **No se publican hallazgos de política** en el MVP; así no hay que conservar fragmento ni aplicar retención. Queda como pendiente post-MVP. Consecuencias: NA7 y CP5 quedan fuera del MVP, y T6 no muestra textos de política.
- **Q3. Ausencia sin Luna.** Decidido por el orquestador/desarrollador: `not_applicable` si no hay cookies no exentas instaladas antes de elegir; `indeterminate` (motivo `absence_pending_luna`) en caso contrario. La V3 resultante es provisional y sin sello.
- **Q4. Estado `disabled` y lectura solo HTTP.** Decidido por el orquestador/desarrollador: se añade `disabled` a la lista cerrada de `cookiePolicy`. Con `disabled`, las cookies no reconocidas se tratan como no declaradas y dan `indeterminate` (D10); el «no aplica» con solo cookies exentas no cambia. El MVP lee la política solo por HTTP directo; si HTTP no es utilizable, el motivo es `not_interpretable`.
- **Q5. Bandera de la etapa de consentimiento.** Decidido por el orquestador/desarrollador: `DS_PUBLIC_AUDIT_V2_CONSENT_STAGE_ENABLED`, apagada en código y **encendida en `compose.production.yaml`**. El desarrollador acepta flags abiertas en el piloto.
- **Q6. Correspondencia de declaraciones y D10.** Decidido por el orquestador/desarrollador (propuesta aceptada): `declared` con categoría técnica o necesaria → `declared_technical`; `declared` con cualquier categoría de R1 → `declared_tracking`; `not_declared` o `policy_not_read` → `undeclared`; `ambiguous` → `declared_tracking` (opción conservadora: impide «no aplica» sin cuantía).
- **Q7. Sellos.** Decidido por el orquestador/desarrollador: fuera del MVP. `sealAllowed` se calcula en el módulo y no se incluye en el DTO.
- **Q8. Tope 50.** Decidido por el orquestador/desarrollador según el dictamen #13 (ratificado): tope 50 por deficiencia informativa acreditada, aplicado con el hallazgo activo que lo acredite. **Nota de implementación (no bloquea):** como Q2 excluye la publicación de hallazgos de política, en el MVP no hay una fuente de hallazgo que active este tope. T5 debe dejar la regla implementada y probada, y verificar y documentar su disparador en el MVP.
- **Q9. Reparto de agentes.** Decidido por el orquestador/desarrollador: motor = subagentes Haiku; presentación de la UI = planificador Opus + ejecutores Sonnet (regla permanente del desarrollador).
- **Q10. Dictamen #15 y NA4.** Decidido por el orquestador/desarrollador: el dictamen #15 ya está en `main` (PR #346). NA4 queda desbloqueado por los dictámenes #11 y #15. Se corrige la spec de consentimiento en ese punto.
- **Q11. Pesos de la V3.** Decidido por el desarrollador (2026-12-22, sustituye a la decisión anterior de 40/40/20): Privacidad 45, Cumplimiento legal 45, Rendimiento 10; con rendimiento menor de 80, Privacidad 40, Cumplimiento legal 40 y Rendimiento 20. Mismo umbral 80, sin segundo umbral. Un único parámetro versionado (`worker/src/public-audit-v2-score-v3-weights.ts`). Detalle en `public-audit-v2-scoring-dimensions.md`, «Nota final». La distribución latente queda fuera del MVP.
- **Q12. Persistencia de V2 y V3.** Decidido por el orquestador/desarrollador: la V3 sustituye a la V2 en informes nuevos. Los informes antiguos conservan su nota V2. Los informes nuevos persisten ambas versiones (`score` y `scoreV3`); la vista muestra la V3 cuando existe.

- **Q13. Contexto de consentimiento de un control (`consentContainer`, T2b).** Decidido por el desarrollador (2026-12-22): un control tiene contexto si está dentro de un contenedor de un CMP del catálogo (`public-audit-v2-cmp-signature-catalog.ts`) **o** dentro de un diálogo o región que contiene información sobre cookies. Basta con cualquiera de las dos condiciones. Aplica el dictamen #14, 14.1, en su parte de contexto obligatorio.
  - **Desarrollo de Q13 (decidido por el agente, 2026-12-22, revisable):**
    - *Contenedores de CMP del catálogo:* se añaden solo los que tienen fuente oficial verificada, con cita literal y fecha. Definición, reglas y criterios en [`public-audit-v2-cmp-containers.md`](public-audit-v2-cmp-containers.md) (2026-12-22): OneTrust (`onetrust-banner-sdk`, `onetrust-consent-sdk`) e iubenda (`iubenda-cs-banner`). Cookiebot queda pendiente porque su soporte oficial no es legible en esta verificación. Cada incorporación sube `CMP_SIGNATURE_CATALOG_VERSION`.
    - *«Información sobre cookies»:* un diálogo o región (`role` `dialog`/`alertdialog`, o una etiqueta de `NOTICE_GENERIC_CONTAINER_TAGS` con atributo de `NOTICE_CONSENT_ATTRIBUTE_PATTERN`) cuyo texto contiene el vocabulario de cookies de `public-audit-v2-notice-vocabulary.ts` (la palabra «cookie(s)», p. ej. «Aceptar cookies», «Configurar cookies»). Limitación: la captura de la tarea 2 solo lleva etiquetas de hasta 64 caracteres del snapshot, no el texto completo del diálogo; el criterio se evalúa sobre esas etiquetas y el contexto queda incompleto cuando no basta con ellas. Esa limitación se registra como brecha, no se rellena con inferencia.
    - Con el conjunto de contenedores vacío, el único criterio operativo es el de diálogo/región con vocabulario de cookies.
    - *Implementación (CAP1, 2026-12-24):* la captura del ejecutor deriva `consentContainer` por control con identificador DOM único en el documento principal (`worker/src/public-audit-v2-consent-container-context.ts`). Ancestro = contenedor del catálogo por id, o `role` `dialog`/`alertdialog`, o etiqueta genérica con patrón de consentimiento en id/clases; en ambos casos «cookie(s)» dentro de los primeros 64 caracteres del texto del ancestro. Sin contexto demostrable, `false`; fuera del alcance, `null`. Brechas registradas, no rellenadas: shadow DOM y iframes no reciben contexto; `role` `region` no cuenta (la lista de la spec solo incluye `dialog`/`alertdialog`); checkbox y switch no están en la proyección de controles y no reciben contexto.
    - *Controles sin identificador DOM (WWWB, 2026-12-25):* un botón o enlace sin `id` cuyo texto es de consentimiento se localiza por su nodo de accesibilidad (`worker/src/public-audit-v2-consent-container-context-by-node.ts`, `DOM.resolveNode`) y se le aplica el mismo criterio de ancestros. Antes quedaba siempre sin contexto y un banner con botones solo con clases daba `consent_control_without_context`. Máximo 64 consultas y 3 s por carga; lo que no se pueda leer queda `null`.
- **Q14. Corroboración de `ambiguous` (T2b).** Decidido por el desarrollador (2026-12-22): un control `ambiguous` (p. ej. «OK», «De acuerdo») queda corroborado solo si, en el mismo mecanismo o contenedor, existe otro control con contexto de aceptar, rechazar o configurar. Si no, queda sin corroboración (dictamen #13, 2.a).
- **Q15. Dos cargas y presupuesto (T2b).** Decidido por el desarrollador (2026-12-22): las dos cargas son independientes, cada una con navegador nuevo y **su propio presupuesto de observación**. No comparten presupuesto de la ejecución.
- **Q16. Flags del piloto noindex (T7).** Decidido por el desarrollador (2026-12-22, confirmado por el coordinador): `DS_PUBLIC_AUDIT_V2_SCORE_V3_ENABLED`, `DS_PUBLIC_AUDIT_V2_CONSENT_STAGE_ENABLED` y `DS_PUBLIC_AUDIT_V2_COOKIE_POLICY_READ_ENABLED` pueden quedar **encendidas** en `compose.production.yaml`. Es el piloto noindex sin usuarios reales, decisión previa del usuario. Cambiarlo requiere decisión explícita. **Actualizado por Q20 (2026-12-24):** para `DS_PUBLIC_AUDIT_V2_SCORE_V3_ENABLED` esa decisión queda sustituida; la bandera está apagada por defecto en compose (y Q21 vuelve a encenderla).
- **Q20. Nota V3 apagada por defecto en producción (2026-12-24, decisión del usuario).** Motivo: la nota V3 de un sitio sale 100 mientras la V2 sale 78 porque la cabecera de seguridad no entra en la rúbrica V3 aprobada (`public-audit-v2-scoring-dimensions.md`, decisión 8). Hasta implementar la dimensión de Seguridad, `DS_PUBLIC_AUDIT_V2_SCORE_V3_ENABLED` y `DS_PUBLIC_AUDIT_V2_SCORE_V3_DIMENSIONS_PUBLISH_ENABLED` quedan `false` por defecto en `compose.production.yaml` (`${VAR:-false}`), y la política de `scripts/test-development-security-compose-policy.mjs` lo exige. Reglas: (a) con la nota V3 apagada, los informes nuevos muestran la nota V2 y no añaden `scoreV3`; (b) los informes ya publicados no se recalculan ni cambian: la API lee el informe guardado (`public-audit-v2-read.service.ts`, `toHistoryEntry`) y no consulta estas banderas, así que un informe con `scoreV3` sigue mostrando su nota publicada (p. ej. 100) hasta que se regenere con otro proceso; (c) el valor del entorno de despliegue, si lo fija algo fuera del repo, prevalece sobre el compose y debe comprobarse antes de un despliegue. No se cambia la rúbrica ni los topes. Pendiente de decisión del producto: qué nota se publica mientras la V3 esté apagada, y la dimensión de Seguridad.
  (d) **Aviso en la web (dictamen 39, p. 7, 2026-12-24).** Todo informe con `scoreV3` cuyo bloque no trae `dimensions.security` muestra el literal aprobado «Rúbrica anterior. …» (`SCORE_V3_COPY.rubricWithoutSecurityText`), con o sin cifra. Sin `scoreV3` (V2) no hay aviso. La marca es la clave `security`; hoy el parser no la admite, así que todo V3 entra en el aviso. No recalcula nada. Prueba: `verdict-rubric-notice.spec.tsx`. Impacto: en el informe de referencia la V2 da 78 y la V3 100; los 22 puntos de diferencia son las cabeceras (HSTS 8, CSP 8, marcos 3, Referrer-Policy 3), que la V3 no puntúa. La falta de Seguridad sí altera materialmente ese resultado.
- **Q21. Nota V3 y notas por parte encendidas por defecto en producción (2026-12-25, encargo LOTE4B; sustituye la regla de valor por defecto de Q20).** `DS_PUBLIC_AUDIT_V2_SCORE_V3_ENABLED` y `DS_PUBLIC_AUDIT_V2_SCORE_V3_DIMENSIONS_PUBLISH_ENABLED` quedan `true` por defecto en `compose.production.yaml`, y la política de compose lo exige. El código sigue en `false` sin variable. Los puntos (b) a (d) de Q20 siguen vigentes. Consecuencia conocida: la dimensión de Seguridad sigue sin implementar, así que un sitio puede sacar más nota V3 que V2 (cubbe.es en laboratorio: 95 frente a 78).
- **Q17. Señal interna de ausencia (T5c).** Decidido por el coordinador (2026-12-22): `nonExemptCookiesBeforeChoice` viaja por el pipeline interno (sección 7, «Señal interna») y no se publica en `consentStage`. Su valor se deriva de las dos cargas, no de la etapa publicada.
- **Q18. Golden con banderas apagadas (T7).** Verificado 2026-12-22: el informe publicado con las banderas apagadas (dos casos: sin cookies y con una cookie no exenta) coincide byte a byte con el generado por el código base `00942145` (`worker/src/fixtures/public-audit-v2-flags-off-golden.json`). Se regenera solo con `DS_GOLDEN_WRITE=1` sobre el código base.
- **Q19. Fuente de catálogo entre procesador y etapa (T7, pendiente).** La observación principal clasifica cookies con el catálogo inyectado al procesador, pero la etapa de consentimiento clasifica con el catálogo integrado (`classifyTrackerCookie` y `countNonExemptCookies`). En producción ambos son el catálogo por defecto, pero no hay garantía de igualdad. Unificarlo obliga a pasar el catálogo por procesador, `observeConsentStage`, `publishConsentStage`, adaptador y lectura de claves (unos seis módulos). Queda como tarea aparte; la prueba E2 usa una cookie que el catálogo integrado reconoce. **Resuelto en la sección 13 (trozo 1, 2026-12-22).**
- **Estado T7 (2026-12-22):** verificados en el recorrido del procesador E1 a E5, E7 y E8, y la nota V3 con banderas encendidas (E1: numérica, no provisional, sin tope, cobertura en rango; E2: provisional y parcial). No verificado: E6 (presentación del informe antiguo, fuera de esta rama). Por eso `doc/` y `wanna-bes.md` no se han actualizado todavía.

## 10. Relación con otras specs

- **Consent-not-applicable:** esta spec implementa su sección 9 (NA1 ya hecho; NA2 a NA6 cubiertos por T2a, T2b, T3, T6 y T7). NA4 queda desbloqueado (sección 9, Q10). NA7 queda fuera del MVP (sección 9, Q2).
- **Cookie-policy-evidence:** esta spec cubre CP3 y CP4 (parcial, sin hallazgos publicados). CP5 queda fuera del MVP (sección 9, Q2). CP6 es T7.
- **Scoring-dimensions:** esta spec cubre T6a (cálculo), la publicación versionada y la parte de provisionalidad (T5 y T6). La tabla grupo→dimensión sigue pendiente de aprobación en esa spec.
- **No-notice-cookies:** fuera del MVP (sección 9, Q3).

## 11. Siguiente paso

Este documento es la especificación. Antes de implementar cualquier tarea, el desarrollador elige la tarea (norma 17). El abogado revisa los puntos que afectan a textos y a la nota antes de publicar.

## 12. Dictamen #16 (dictamen n.º 16, 2026-12-22): sustituciones para el MVP

Fuente: [`legal-dictamen-16-etapa-consentimiento-evaluacion-global.md`](legal-dictamen-16-etapa-consentimiento-evaluacion-global.md). Decidido por el abogado; sustituye a la decisión previa indicada en cada punto.

**Consolidación (dictamen 17 §2):** el dictamen n.º 16 prevalece en caso de divergencia textual con dictámenes anteriores sobre los mismos supuestos. No se retiran textos ni se recalculan informes por esta causa.

- **Etiquetas de la etapa de consentimiento.** Mapa de la spec de consentimiento, sección 19.1. `indeterminate` se muestra como «No concluyente». Sustituye la idea de «incompleta» visible en D-4 y en T5: la completitud es interna (spec de dimensiones, 16.2).
- **Texto de «No aplica» (T6).** Redacción autónoma A1 del dictamen n.º 16. Sustituye el texto de la sección 11.3 de la spec de consentimiento en el informe (ver su sección 19.2).
- **Nota provisional (T6).** Texto breve «Nota calculada con las comprobaciones que se pudieron evaluar.» y texto ampliado del dictamen, sección D6. Sustituye el texto del dictamen n.º 13, apartado 13.2 (spec de dimensiones, 16.3).
- **Etiqueta de informes antiguos (T6).** «Metodología anterior» sustituye «rúbrica anterior».
- **T5-AC3.** Sin nota (`score: null`): etiqueta «Sin nota», con texto genérico cuando no hay causa concreta. Sustituye «Nota no disponible».
- **Q8 (tope 50).** El texto visible del tope es el literal del dictamen n.º 16 con su enlace (spec de dimensiones, 16.4). No se reutiliza el texto del veredicto.
- **Criterios de aceptación nuevos.** Los ocho requisitos del dictamen, sección 3 (spec de dimensiones, 16.9), se añaden a la aceptación del MVP. No cambian las pruebas de T5-AC1 a T5-AC6.

## 13. Q19: fuente única del catálogo en la etapa de consentimiento

**Alcance de este trozo (1 de N).** La etapa de consentimiento clasifica cookies y claves de almacenamiento con el catálogo que recibe el procesador, no con el integrado. Este trozo solo cambia esa ruta. No cambia la forma publicada de `consentStage`, ni la validación de entrada de core, ni el informe con banderas apagadas.

**Fuente única.** `dependencies.catalog.classifier` (`PrivacyTrackerCatalog`, ya inyectado en `createPublicAuditV2BrowserProcessor`) es el único reconocedor de la etapa de consentimiento. El tipo es `Pick<PrivacyTrackerCatalog, "classifyTrackerCookie">`.

**Cadena y módulos afectados (en orden de llamada):**

1. Procesador (`public-audit-v2-browser-processor.ts`): `observeConsentStage` pasa `dependencies.catalog.classifier` a la decisión.
2. Decisión (`public-audit-v2-consent-stage-decision.ts`): `decideConsentStageFromLoads` recibe `recognizer` y lo pasa a la publicación.
3. Publicación (`public-audit-v2-consent-stage-publication.ts`): `publishConsentStage(input, recognizer)`. El recognizer es un argumento aparte de la entrada de datos, así que la validación de entrada no cambia.
4. Adaptador de observación (`public-audit-v2-consent-stage-input-adapter.ts`): `adaptConsentStageObservation(observation, recognizer)`.
5. Adaptador de carga (`public-audit-v2-consent-stage-load-adapter.ts`): `adaptConsentStageLoad(observation, policy, recognizer)`.
6. Lectura de claves (`public-audit-v2-consent-stage-key-reading.ts`): `readConsentStageKeys(browser, policy, recognizer)`. Sustituye la llamada directa a `classifyTrackerCookie` para las claves desconocidas.
7. Clasificador (`public-audit-non-exempt-cookies-classifier.ts` y `public-audit-v2-notice-two-loads-load-reading.ts`): `countNonExemptInstallations(observation, recognizer)` con recognizer obligatorio.

**Reglas.**

- En toda la ruta de consentimiento, `recognizer` es un parámetro obligatorio sin valor por defecto. Ningún llamador de producción puede omitirlo.
- La lectura de notice (`readNoticeLoad`, usado solo por `public-audit-v2-notice-two-loads.ts`, que no tiene llamadores de producción) sigue con el catálogo integrado, pasado de forma explícita. Queda anotado como deuda de un trozo posterior; no es la etapa de consentimiento.
- `countNonExemptCookies` pierde su valor por defecto. Sus llamadores pasan el reconocedor de forma explícita.

**Criterios de aceptación.**

- AC1. Un catálogo inyectado distinto del integrado produce la clasificación del inyectado en `adaptConsentStageLoad`, `readConsentStageKeys` y `publishConsentStage` (cookies no exentas, claves desconocidas y `nonExemptCookiesBeforeChoice`).
- AC2. Con el catálogo por defecto, `publishConsentStage` y el adaptador producen exactamente los mismos valores que antes del cambio. El golden de banderas apagadas (`fixtures/public-audit-v2-flags-off-golden.json`) coincide byte a byte.
- AC3. `consentStage` publicado y la validación de core no cambian.
- AC4. El procesador pasa el clasificador de `dependencies.catalog` a la etapa; un test de procesador comprueba que el catálogo inyectado gobierna la etapa.
