# Informe V2 integrado (MVP)

Estado: **especificación (no implementada)**. Fecha: 2026-12-22. Normas 6, 10, 11, 17, 19, 21 a 24, 31 y 32 de `AGENTS.md`.

Fuentes: [`public-audit-v2-consent-not-applicable.md`](public-audit-v2-consent-not-applicable.md) (etapa «no aplica», NA1 a NA8), [`public-audit-v2-cookie-policy-evidence.md`](public-audit-v2-cookie-policy-evidence.md) (política de cookies como evidencia, CP1 a CP6, secciones 11 a 17), [`public-audit-v2-scoring-dimensions.md`](public-audit-v2-scoring-dimensions.md) (dimensiones y nota, T6a), [`public-audit-v2-no-notice-cookies.md`](public-audit-v2-no-notice-cookies.md) (regla de ausencia de aviso, fuera del MVP), [`public-audit-v2-report-ui.md`](public-audit-v2-report-ui.md) (presentación del informe) y los dictámenes #11 a #14 en `agentic-guidelines/desarrollo-seguro/`.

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
| Nota V3 (T6a) | `core/src/public-audit-rubric-v3-score.ts` (`assessPublicAuditScoreV3`, `ScoreInput`, `ScoreResult`) | Implementada como módulo puro; pesos sin aprobar | No |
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

Nombres de bandera propuestos, en el patrón del proyecto (`DS_PUBLIC_AUDIT_V2_*_ENABLED`, valor por defecto `false` en código y `${VAR:-valor}` en compose):

- `DS_PUBLIC_AUDIT_V2_SCORE_V3_ENABLED` (D-1);
- `DS_PUBLIC_AUDIT_V2_COOKIE_POLICY_ENABLED` (D-2);
- `DS_PUBLIC_AUDIT_V2_CONSENT_STAGE_ENABLED` (propuesta; ver pregunta Q5).

## 4. Alcance y límites

**Dentro del MVP:**

- Contrato del DTO con campos opcionales para la etapa de consentimiento, la política de cookies y la nota V3 (sección 6).
- Adaptador de observación a la entrada de la etapa de consentimiento, con el cableado de captura que hoy falta.
- Conexión de la etapa al procesador, al agregado y al compositor, detrás de bandera.
- Lectura pasiva de la política de cookies detrás de bandera, usada como entrada de la etapa de consentimiento.
- Nota V3 con topes, detrás de bandera, que sustituye a la V2 en informes nuevos.
- Presentación de la etapa, de la nota provisional y de la nota V3 con los textos aprobados.
- Recorrido integrado con evidencia por etapa.

**Fuera del MVP:**

- Luna en cualquiera de sus funciones (localización, reconocimiento visual, validación de `absent`).
- La regla de ausencia de aviso (`no_notice_unexempt_cookies_before_choice`) y su tope de 39.
- Publicar hallazgos de política de cookies con fragmento, URL y retención (dictamen #12, sección 6; ver pregunta Q2).
- Puerto de navegador real para la lectura de la política (CP3 deja el puerto solo como contrato). El MVP lee por HTTP directo (ver pregunta Q4).
- Sellos: no se conceden ni se publican (ver pregunta Q7).
- Cambios en la regla A, en el catálogo de rastreadores, en el clasificador T3 o en la dimensión de accesibilidad (peso cero).
- Cualquier cambio en `/app/`, en la auditoría privada, en la V1 o en otros servicios. Grumphya no se toca.
- Recalcular o reescribir informes ya publicados.
- Publicar el repositorio o cambiar su visibilidad.

## 5. Modelo de estados del MVP

**Etapa de consentimiento.** `decideConsentStage` devuelve `not_applicable`, `applicable` o `indeterminate`. Esos tres valores coinciden con `StageState` de la nota V3, así que la etapa se pasa a la nota sin traducción.

**Etapa de ausencia de aviso.** Fuera del MVP, pero la nota la necesita. Propuesta (pregunta Q3):

- si no hay cookies no exentas instaladas antes de elegir, la etapa es `not_applicable`: la regla de ausencia solo actúa sobre ellas;
- si las hay, la etapa es `indeterminate` con motivo `absence_pending_luna`. La nota queda provisional y sin sello.

**Nota V3.** Se calcula con `assessPublicAuditScoreV3`. Con alguna etapa `indeterminate`, `provisional` es verdadero y `sealAllowed` es falso. `completeness` es `partial`.

**Observación esencial (`essentialObservation`).** Propuesta de correspondencia a validar contra la nota V2 actual en la tarea T5:

- `complete`: las dos cargas llegan a `load`, sin truncado (`tree`, `dom`, `budget`, `time`) ni fallo de observación;
- `incomplete`: hay truncado o una carga no llega a `load`;
- `failed`: fallo de captura o de lectura del documento.

**Dimensiones.** Se usan las reglas de la spec de dimensiones. Una medición de rendimiento no medida (`not_measured_budget` o `not_measured_failed`) deja la dimensión sin evaluar y no penaliza.

## 6. Contrato del DTO (tarea T1)

`PublicAuditPublishedReportV2` (en `core/src/public-audit-published-report-v2.ts`) añade campos **opcionales** y aditivos. No cambia `policyVersion`.

- `consentStage?`: `{ status: "not_applicable" | "applicable" | "indeterminate"; motive: <motivo cerrado>; }`. Los motivos cerrados se copian de `CONSENT_STAGE_MOTIVES` y se fija una prueba que compara ambas listas.
- `cookiePolicy?`: estado de lectura (`disabled`, `read`, `located_unread`, `not_located`, motivo cerrado de no lectura) y, para cada cookie declarada que cuente, solo nombre y categoría cerrada. **No** incluye texto, URL, citas ni fragmentos (R9 de la spec de política, en la parte de publicación).
- `scoreV3?`: `{ score: number | null; unavailableReason; appliedCap; coverage; completeness; provisional; sealAllowed }`. `sealAllowed` se incluye solo si se resuelve Q7.

Reglas:

1. Un informe antiguo sin estos campos es válido y se parsea igual que hoy. El parser **no** rellena valores por defecto: si un campo falta, queda `undefined`.
2. Un valor fuera de las listas cerradas se rechaza con error de validación.
3. Ningún campo nuevo acepta texto libre, URL ni fragmento.
4. La nota V2 (`score`) se sigue almacenando (pregunta Q12).

## 7. Tareas, en orden de dependencia

Orden elegido según la norma 33: cada tarea depende de la anterior. El orden es T1, T2a, T2b, T3, T4, T5, T6, T7. Cada tarea tiene su criterio de aceptación y sus pruebas. Ninguna empieza sin responder las preguntas que la bloquean (sección 8).

### T1. Contrato del DTO y parser

- **Archivos:** `core/src/public-audit-published-report-v2.ts` y su spec; `core/src/public-audit-published-report-v2-browser.spec.ts` (fixtures); `persistence/src/public-audit-v2-report-store.ts` (verificar si la columna es JSON y no requiere migración).
- **Criterios de aceptación:** T1-AC1 los informes antiguos parsean sin cambios. T1-AC2 un motivo o estado fuera de lista falla. T1-AC3 ningún campo acepta texto, URL o fragmento (prueba con cadenas de prueba en cada campo). T1-AC4 la lista de motivos de core coincide con la de worker (prueba de igualdad).
- **Pruebas:** módulo (parser, fixtures antiguos y nuevos); integración de persistencia en memoria con ida y vuelta del JSON. Si se toca el esquema SQL, `pnpm ci:verify postgres`.
- **Bandera:** ninguna. Es aditivo.

### T2a. Adaptador puro de observación a `ConsentStageLoadInput`

- **Archivos:** nuevo módulo en `worker/src/` (p. ej. `public-audit-v2-consent-stage-observation-adapter.ts`) con su spec.
- **Qué hace:** convierte la observación de cada carga en `ConsentStageLoadInput`. `captureLocation` sale de `PUBLIC_AUDIT_V2_CAPTURE_LOCATION` (pregunta Q1).
- **Criterios de aceptación:** T2a-AC1 una marca de completitud de almacenamiento ausente produce `storageReadComplete: false`, nunca `true` por defecto (D4). T2a-AC2 un truncado o un fallo de observación se traslada tal cual. T2a-AC3 los controles de consentimiento se pasan como `ConsentControlClass[]` sin nombres ni textos.
- **Pruebas:** módulo con fixtures sintéticos de cada motivo de la sección 4 de la spec de consentimiento (casos A a J).
- **Bandera:** ninguna (función pura, no se llama aún).

### T2b. Cableado de captura: marca de almacenamiento y detector de controles

- **Archivos:** captura de observación previa al consentimiento en el worker (`worker/src/public-audit-v2-browser-*.ts`), junto con el detector ya implementado (`public-audit-v2-consent-control-detector.ts`).
- **Qué hace:** en la fase `before_consent`, checkpoint `initial`, marca la lectura de almacenamiento como completa o no, y ejecuta el detector de controles de consentimiento sobre el DOM renderizado, no solo el de rechazo. Dos cargas independientes con navegador nuevo, escritorio 1350×940, es-ES, salida UE (criterio 23 de consent-not-applicable).
- **Criterios de aceptación:** T2b-AC1 dos cargas con perfil limpio, sin interacción (D1). T2b-AC2 el tiempo de las dos cargas en paralelo cabe en el presupuesto de observación; se mide y se registra. T2b-AC3 un control de consentimiento visible se detecta en la carga y se refleja en `consentControls`.
- **Pruebas:** módulo del cableado; **integración con Chromium real** en loopback (fixture local con y sin control de consentimiento, con y sin cookie no exenta). Obligatorio ejecutar desde el primer intento con acceso elevado a loopback (norma operativa de hooks y loopback).
- **Bandera:** `DS_PUBLIC_AUDIT_V2_CONSENT_STAGE_ENABLED`, valor por defecto `false` en código.

### T3. Conectar la etapa de consentimiento al procesador, al agregado y al compositor

- **Archivos:** `worker/src/public-audit-baseline-aggregate-v2.ts`, `worker/src/public-audit-report-assembler-v2.ts`, `worker/src/public-audit-report-composer-v2.ts`, y los tests que expresan el contrato anterior (norma 31).
- **Qué hace:** con la bandera encendida, llama a `decideConsentStage` y añade `consentStage` al informe. Con la bandera apagada, el informe es **idéntico** al de hoy.
- **Criterios de aceptación:** T3-AC1 bandera apagada: informe byte a byte igual al actual (prueba de regresión). T3-AC2 un sitio solo con cookies exentas, dos cargas concordantes y sin controles da `not_applicable` con motivo `no_unexempt_cookies_two_loads` (criterio 1 de consent-not-applicable). T3-AC3 la etapa `not_applicable` no genera penalización ni tope (criterio 2). T3-AC4 la prueba que esperaba «Nota no disponible» para `after_reject_control_not_found` en un sitio solo con cookies exentas se actualiza en esta misma tarea.
- **Pruebas:** módulo del compositor; integración del agregado con el decisor (fixtures de los casos A a J); regresión con bandera apagada.
- **Bandera:** `DS_PUBLIC_AUDIT_V2_CONSENT_STAGE_ENABLED`.
- **Bloqueada por:** Q4 (estado de la política cuando la bandera de política está apagada) y Q5 (bandera de la etapa).

### T4. Lectura pasiva de la política de cookies y cruce, detrás de bandera

- **Archivos:** `worker/src/public-audit-v2-cookie-policy-passive-read.ts`, `public-audit-v2-cookie-policy-cross-check.ts` y sus reglas. Integración en la observación pasiva (CP3) y en la entrada de la etapa.
- **Qué hace:** cuando la bandera está encendida, lee la política (HTTP directo, pregunta Q4) y clasifica las cookies no reconocidas por el catálogo con la correspondencia de la sección 9, pregunta Q6. Solo alimenta la etapa de consentimiento. No publica hallazgos (pregunta Q2).
- **Criterios de aceptación:** T4-AC1 la lectura no hace clic, no envía formularios y no acepta ni rechaza (R8). T4-AC2 ninguna clasificación nace solo de la política (cookie-policy-evidence, sección 11.3): una cookie no reconocida declarada solo por la política produce `indeterminate`, no `non_exempt`. T4-AC3 con la bandera apagada, la salida de la etapa no cambia. T4-AC4 la salida no contiene texto de la política, URL ni citas (criterio 13 y 14 de cookie-policy-evidence). T4-AC5 los límites Q7 (10 s, 1 MiB, 3 peticiones) producen su motivo cerrado.
- **Pruebas:** módulo con fixtures de tablas, listas, CMP y texto libre; integración con fixtures HTTP en loopback; prueba de que el resultado de la regla de ausencia (que queda fuera) no cambia.
- **Bandera:** `DS_PUBLIC_AUDIT_V2_COOKIE_POLICY_ENABLED`, `false` en código; `true` en `compose.production.yaml` solo tras verificación (D-2 indica encendido en el despliegue).
- **Bloqueada por:** Q2, Q4, Q6 y Q8 para su parte de hallazgos (la parte de entrada a la etapa puede avanzar).

### T5. Nota V3 con topes, sustituyendo a la V2 en informes nuevos

- **Archivos:** nuevo adaptador de observación + etapas a `ScoreInput` (p. ej. `worker/src/public-audit-v2-score-v3-adapter.ts`), `core/src/public-audit-rubric-v3-score.ts` (sin cambios de cálculo), composición en `public-audit-report-composer-v2.ts`.
- **Qué hace:** con la bandera encendida, calcula `scoreV3` a partir de `essentialObservation`, `dimensions`, `stages` (consentimiento y ausencia, sección 5) y `activeFindings`. Con la bandera apagada, el informe usa la V2 como hoy.
- **Criterios de aceptación:** T5-AC1 bandera apagada: informe sin cambios (regresión). T5-AC2 con la etapa de ausencia `indeterminate`, `provisional` es verdadero y `sealAllowed` es falso (criterio de D-4). T5-AC3 sin nota (`score: null`), se muestra «Nota no disponible» con su motivo, sin inventar valor. T5-AC4 el tope 50 o 39 solo se aplica con un hallazgo activo que lo justifique; sin ausencia (fuera del MVP) no se emite tope 39. T5-AC5 un informe antiguo no se recalcula.
- **Pruebas:** módulo del adaptador (fixtures de cada rama); integración del compositor con bandera encendida y apagada.
- **Bandera:** `DS_PUBLIC_AUDIT_V2_SCORE_V3_ENABLED`, `false` en código. En `compose.production.yaml` se queda apagada hasta verificar (D-1).
- **Bloqueada por:** Q1 (ubicación, para la etapa), Q11 (pesos y ajustes de la nota), Q3 (representación de la ausencia), Q12 (persistencia de V2 junto a V3).

### T6. Presentación

- **Archivos:** `web/src/public-audit-v2/` (bloques de etapa de consentimiento y de nota, y la marca de nota provisional).
- **Qué hace:** muestra la etapa `not_applicable` con su texto aprobado (consent-not-applicable, 11.3), la nota provisional con el texto del dictamen #13 (13.2), y la etiqueta «rúbrica anterior» en informes antiguos (scoring-dimensions, versionado). Textos de la política de cookies solo si T4 publica algo (ver Q2).
- **Criterios de aceptación:** T6-AC1 ningún texto nuevo ni modificado sin aprobación; la prueba de presentación fija cada literal contra el dictamen de origen. T6-AC2 los textos no contienen las palabras prohibidas de la norma 19 («sin aviso», «sin banner», «cumple», «infracción», «incumplimiento», «riesgo», «sanción») ni cuantías, salvo los literales aprobados que sí las citan en el encuadre legal. T6-AC3 en móvil, `scrollWidth === innerWidth` en Playwright con `viewport` (no ventana de Chrome). T6-AC4 Lighthouse en laboratorio: Rendimiento, Accesibilidad y Buenas prácticas ≥ 96 en escritorio y móvil (norma 16). T6-AC5 las pruebas que fijan el texto anterior se actualizan en esta tarea (norma 31).
- **Pruebas:** módulo de presentación; e2e de la vista del informe con fixtures de cada caso (nueva, antigua, provisional, `not_applicable`); Lighthouse; SonarQube local (`bash scripts/run-sonarqube-scan.sh`).
- **Bandera:** no aplica; la vista muestra lo que venga en el DTO.
- **Bloqueada por:** Q9 (reparto de agentes para la UI) y Q10 (dictamen #15).

### T7. Recorrido integrado y documentación

- **Archivos:** pruebas de recorrido en `worker/src/` (p. ej. `public-audit-v2-mvp-integration.integration.spec.ts`), y `doc/` para personas (uso, bandera, operación). Limpieza de `wanna-bes.md` de lo implementado (norma 7).
- **Qué hace:** ejecuta en orden la observación de las dos cargas, la etapa, la política, la nota, la persistencia, la API y la web, con evidencia por etapa (normas 21 a 23).
- **Escenarios obligatorios:** T7-E1 solo cookies exentas, cargas concordantes, política localizada → `not_applicable` y nota provisional según Q3. T7-E2 cookie reconocida no exenta → `applicable` y flujo de rechazo. T7-E3 cargas discordantes → `incomplete`. T7-E4 truncado → `incomplete`. T7-E5 control de consentimiento presente → flujo normal. T7-E6 informe antiguo → se muestra igual. T7-E7 banderas apagadas → salida idéntica a la actual. T7-E8 cookie no reconocida declarada solo por la política → `indeterminate`.
- **Pruebas:** integración completa con Chromium real y loopback; si toca persistencia, `pnpm ci:verify postgres` en cluster aislado (limpio, eliminado al terminar).
- **Bandera:** las tres, con sus valores por defecto.

## 8. Criterios de aceptación del MVP

1. Un informe nuevo con las banderas encendidas muestra la etapa de consentimiento, la nota V3 y, si aplica, el estado de la política, sin campos vacíos ni valores por defecto ocultos.
2. Un informe nuevo con las banderas apagadas es igual, byte a byte, al informe actual.
3. Un informe antiguo se muestra como está y no se recalcula.
4. Toda nota V3 con una etapa indeterminada es provisional y sin sello. Ninguna nota V3 del MVP se presenta como final mientras la ausencia esté fuera (D-4).
5. Ningún texto nuevo se publica sin aprobación del abogado.
6. Ningún campo nuevo contiene texto de la política, URL, cita ni fragmento.
7. Todo módulo nuevo tiene pruebas de módulo y al menos una de integración; el recorrido T7 pasa con evidencia por etapa antes de cualquier push (normas 20 a 24).
8. Gates: tests de módulo y de integración, `pnpm ci:verify postgres` si hay persistencia, SonarQube local con Quality Gate `PASSED`, Lighthouse ≥ 96 en la vista afectada. Solo después se hace push; el deploy va después de CI verde (norma 24).

## 9. Preguntas abiertas

Cada pregunta indica qué tarea bloquea, la razón y una propuesta recomendada. Ninguna se resuelve por inferencia (norma 10). Se formulan una por una.

**Q1. Origen de `captureLocation` (D7).** Hoy `PUBLIC_AUDIT_V2_CAPTURE_LOCATION` es la constante `"EU"` en `worker/src/public-audit-v2-notice-two-loads-compare.ts`. Es una declaración de configuración, no una medición. Bloquea T2a y T5.
- *Por qué hace falta:* el «no aplica» solo vale para la ubicación declarada (E6), y el informe la mostrará.
- *Propuesta:* mantener la constante como hecho declarado de la infraestructura de captura, mostrarla en el informe y añadir una comprobación de configuración que impida cambiarla sin decisión. No medir la IP de salida en el MVP.

**Q2. ¿El MVP publica hallazgos de política de cookies?** El dictamen #12 (sección 6) exige conservar el fragmento literal, la URL y la fecha para sustentar un candidato publicado, con retención mientras esté publicado y 12 meses. La decisión P-B del 2026-12-21 fija 30 días para el fragmento. Sin ese almacenamiento y su retención, un hallazgo publicado no tiene evidencia. Bloquea la parte de hallazgos de T4 y de T6.
- *Propuesta:* el MVP usa la política solo como entrada de la etapa de consentimiento (clasificación de D10) y no publica hallazgos de política. Los hallazgos (candidatos y textos de CP5/CP5b/CP5c) pasan a una tarea posterior con almacenamiento y retención.

**Q3. Representación de la etapa de ausencia en la nota V3 del MVP.** Sin Luna, la regla de ausencia no se puede acreditar. Si toda V3 queda provisional, el MVP no sirve para informes sin cookies no exentas.
- *Propuesta:* `not_applicable` si no hay cookies no exentas instaladas antes de elegir (la regla solo actúa sobre ellas); `indeterminate` con motivo `absence_pending_luna` si las hay. Así la nota es final cuando no hay nada que comprobar y provisional cuando sí lo hay.

**Q4. Estado de la política cuando la bandera de política está apagada, y lectura solo HTTP.** La entrada de la etapa (`ConsentStageInput.cookiePolicy`) admite hoy `read`, `located_unread` y `not_located`. Con la bandera apagada no se lee nada, y `not_located` daría una información falsa.
- *Propuesta:* añadir `disabled` a la lista cerrada. Con `disabled`, las cookies no reconocidas se tratan como no declaradas y dan `indeterminate` (D10); el «no aplica» con solo cookies exentas no cambia. Y el MVP lee la política solo por HTTP directo (CP3 deja el navegador como contrato); si HTTP no es utilizable, el motivo es `not_interpretable`.

**Q5. Bandera de la etapa de consentimiento.** No está decidida. Es la pieza que da valor al MVP y la que más cambia la captura.
- *Propuesta:* `DS_PUBLIC_AUDIT_V2_CONSENT_STAGE_ENABLED`, apagada en código y encendida en producción solo tras verificación, con el mismo criterio que D-1.

**Q6. Correspondencia de declaraciones y clasificación de D10.** La salida del cruce de CP4 usa `declaredPurpose: declared | ambiguous | not_declared | policy_not_read`. D10 usa `undeclared`, `declared_technical` y `declared_tracking`.
- *Propuesta:* `declared` con categoría técnica o necesaria → `declared_technical`; `declared` con cualquier categoría de R1 → `declared_tracking`; `not_declared` o `policy_not_read` → `undeclared`; `ambiguous` → `declared_tracking`. El último caso es la opción conservadora: impide «no aplica» sin cuantía. Confirmar.

**Q7. Sellos en el MVP.** `ScoreResult.sealAllowed` existe. El MVP no concede ni renueva sellos (dictamen #14 y scoring-dimensions).
- *Propuesta:* no incluir `sealAllowed` en el DTO del MVP; calcularlo en el módulo y no publicarlo.

**Q8. Tope de 50 por deficiencia informativa acreditada.** El dictamen #12 (sección 6) fija tope 50 para la deficiencia acreditada. Como el MVP no publica hallazgos de política (Q2), el tope no se puede emitir.
- *Propuesta:* aplazarlo junto con Q2. Mientras tanto, ningún resultado de política llega a la nota.

**Q9. Reparto de agentes para la presentación (T6).** El encargo indica planificador Opus y ejecutores Sonnet. La norma «Reparto de trabajo» de `AGENTS.md` establece que la ejecución se delega en subagentes Haiku, de forma permanente.
- *Propuesta:* confirmar cuál aplica a T6. Hasta confirmarlo, T6 usa el reparto de `AGENTS.md`.

**Q10. Dictamen #15 y textos de presentación.** El encargo cita los dictámenes #12 a #15. En `agentic-guidelines/desarrollo-seguro/` existen los dictámenes #11, #12, #13 y #14 (`legal-dictamen-cookies-unrecognized-and-evidence.md`, `legal-dictamen-cookie-policy-not-applicable.md`, `legal-dictamen-texts-controls-evidence.md`, `legal-dictamen-14-texts-catalog-luna.md`) y no hay un dictamen #15.
- *Además:* la sección 15.9 de la spec de consentimiento marca NA4 como bloqueada por el abogado, pero el dictamen #11 ya resuelve P-A.
- *Propuesta:* usar solo los textos de #11 a #14 presentes, y confirmar si NA4 queda desbloqueada o si falta un dictamen. Sin textos nuevos (D-5).

**Q11. Pesos y ajustes de la nota V3.** La spec de dimensiones deja abiertas la pregunta 1 («excesivamente bajo» frente al umbral 80) y la 2 (pesos 45/45/10, o 20 con rendimiento menor de 80), que bloquean su tarea 3. La pregunta 3 (distribución) bloquea su tarea 6.
- *Propuesta:* T5 no puede empezar sin estos pesos aprobados. Los pesos se revisan con el abogado antes de activar la bandera (la spec lo exige).

**Q12. Persistencia de la nota V2 junto a la V3.** D-1 sustituye la V2 en la vista, no dice si se guarda.
- *Propuesta:* guardar ambas en informes nuevos. La V2 queda para historial y comparación; la vista muestra solo la V3 cuando existe.

## 10. Relación con otras specs

- **Consent-not-applicable:** esta spec implementa su sección 9 (NA1 ya hecho, NA2 a NA6 cubiertos por T2a, T2b, T3, T6 y T7). NA7 (hallazgo de política) queda fuera del MVP (Q2).
- **Cookie-policy-evidence:** esta spec cubre CP3 y CP4 (parcial) y CP5 solo si Q2 se resuelve. CP6 es T7.
- **Scoring-dimensions:** esta spec cubre T6a (cálculo), T5 de la tabla de la spec (publicación versionada) y la parte de provisionalidad. La tabla grupo→dimensión sigue pendiente de aprobación.
- **No-notice-cookies:** fuera del MVP (Q3).

## 11. Pendiente de la tarea de especificación

Este documento es la especificación. Antes de implementar cualquier tarea, el desarrollador responde las preguntas que la bloquean (sección 9) y elige la tarea (norma 17). El abogado revisa los puntos que afectan a textos y a la nota antes de publicar.
