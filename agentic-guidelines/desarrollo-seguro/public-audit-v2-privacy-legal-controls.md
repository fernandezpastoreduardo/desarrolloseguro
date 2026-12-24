# V2: lista congelada de controles de privacidad y cumplimiento legal

Estado: **congelada por decisión del desarrollador (2026-12-24, tarea PL1), antes de activar la rúbrica de cuatro dimensiones.** Versión de la lista: `public-audit-privacy-legal-controls-v1`. Base de código: `d0092be1`, con la tabla vigente `public-audit-dimension-table-v1` (`apps/desarrollo-seguro/core/src/public-audit-dimension-table-v3.ts`).

Producción sigue con la rúbrica actual (pesos 45/45/10, sección 3.4). Esta lista no cambia ninguna puntuación publicada ni implementa la rúbrica nueva.

Naturaleza: la lista describe controles que la puntuación evalúa. No es una sanción, no calcula importes ni multas y no certifica cumplimiento normativo. Las infracciones acreditadas se nombran conforme a [`../legal-evidence-and-sanctions.md`](legal-evidence-and-sanctions.md) (norma 19 de `AGENTS.md`).

Lo que esta spec no determina figura como **«sin decidir»** y no se rellena por inferencia (norma 10 de `AGENTS.md`). La sección 6 recoge esas dudas para el abogado.

## 1. Alcance y fuentes

- Dentro: los controles de las dimensiones privacidad y cumplimiento legal, con su `causalRuleRef` (identificador de regla) y los hechos que hoy puntúan en el código.
- Fuera: seguridad (Anexo A de [`public-audit-v2-security-dimension.md`](public-audit-v2-security-dimension.md)), rendimiento (`n = 1`, sección 4) y accesibilidad (fuera de la evaluación global).
- Fuentes:
  - Tabla V3 del código: `apps/desarrollo-seguro/core/src/public-audit-dimension-table-v3.ts:23-38`.
  - Hechos y penalizaciones del código: citados en la sección 2 y en la sección 3.
  - Decisiones vigentes: [`public-audit-v2-scoring-dimensions.md`](public-audit-v2-scoring-dimensions.md), secciones 3, 4, 6.4, 8.6, 10.3 y 15. Dictamen 31 (pesos 35/35/10/20): no consta como fichero del repositorio; se usa como lo transcribe esa spec.
- Formato: el mismo que el Anexo A de la spec de seguridad.

**Crédito parcial.** Por dimensión, `w'_d = w_d × m_d / n_d` (spec de puntuación, sección 6.4). `m_d` cuenta solo los controles evaluados (acreditado, candidato o medido sin hallazgo). Un control no medido no cuenta como medido ni como aprobado. Un control no aplicable sale de `n_d` y de `m_d`.

**Versionado.** Esta lista se versiona aparte (`public-audit-privacy-legal-controls-v1`). Cualquier cambio de identificadores, de `n_d` o de la asignación a una dimensión exige una versión nueva (`v2`) y una nueva tabla de dimensiones (`public-audit-dimension-table-v2`, sección 11 de la spec de puntuación). Los informes publicados no se recalculan.

## 2. Lista de controles congelada

Cada fila nombra el control y su `causalRuleRef` en la columna «Nombre». La prueba `apps/desarrollo-seguro/worker/src/public-audit-privacy-legal-controls-spec.spec.ts` compara estas listas con la tabla V3 del código.

**Penalización de un control acreditado y confirmado:** 50 (gravedad grave, `penaltyForSeverity`). Todos los hallazgos legales se elevan al menos a grave (`core/src/public-audit-rubric-v2.ts:173`). Los productores revisados emiten gravedad grave y ninguno crítica (61). Ningún productor V2 genera hoy distribución (`verifiedOrganizations`; spec de puntuación, sección 4).

**Peso de crédito:** `w_d / n_d`, con `n_d` de la sección 4 y el peso fijo de la spec de puntuación (sección 7.1: 35/35/10/20). El peso vigente en código es distinto (sección 3.4).

### 2.1 Privacidad

| Control | Nombre | Evidencia mínima | Resultados posibles | Peso o penalización | Obligatorio para el sello | Puede producir tope | No duplicación con otras dimensiones |
|---|---|---|---|---|---|---|---|
| P1 | Identificador transmitido a un proveedor antes de elegir. `tracker_identifier_before_choice_v1` | Transmisión de un valor del navegador a un proveedor del catálogo no exento, medida en `before_consent`, con prueba «almacenado» (`stored` o `both`). Código de hallazgo `tracking_identifier_before_choice` (`core/src/public-audit-tracker-identifier-before-choice-v1.ts:13-16, 23`). | Medido sin hallazgo. Acreditado y confirmado: penaliza 50. No aplica, no concluyente o no medido: fuera del denominador. Solo prueba «repetido» no acredita: la cubre `tracker_identifier_candidate_before_choice_v1` (X1). | 50 (grave). Crédito 35/4 = 8,75 (sección 4). | Sí (spec de puntuación, sección 10.3). | No en el código: no es disparador de tope (`worker/src/public-audit-v2-score-v3-source.ts:37, 109-115`). | Un hecho se penaliza una vez. El mismo proveedor con almacenamiento antes de elegir (L1) cuenta en otra dimensión (spec de puntuación, sección 3.3, decisión 9; duda D6). |
| P2 | Petición con identificador a un proveedor de rastreo tras rechazar, por URL. `tracker_identifier_after_reject_v1` | Petición a un host de proveedor curado en fase `rejected`, con parámetro identificador de valor no vacío (`hasIdentifierParam`). Código `tracking_identifier_request_after_reject` (`core/src/public-audit-tracker-identifier-after-reject-v1.ts:12-15`). | Hoy solo candidato: certeza fija `possible` (línea 15). No penaliza. Penaliza solo si se acredita con certeza `confirmed` (spec de puntuación, sección 3.2). No aplica, no concluyente o no medido: fuera del denominador. | 50 solo con certeza `confirmed` y acreditado. Hoy 0. Crédito 35/4 = 8,75. | Sí. | No. | Una misma petición puede generar también P4. Si ambas se confirmaran, el código las sumaría (duda D3). |
| P3 | Identificador transmitido a un proveedor tras rechazar, acreditado. `tracker_identifier_accredited_after_reject_v1` | Transmisión medida en `rejected` (checkpoint `after_action`), con prueba «almacenado» (`stored` o `both`). Código `tracking_identifier_after_reject` (`core/src/public-audit-tracker-identifier-accredited-after-reject-v1.ts:23-25`; estado acreditado, gravedad grave y certeza confirmada en `:61-63`). | Medido sin hallazgo. Acreditado y confirmado: penaliza 50. No aplica, no concluyente o no medido: fuera del denominador. | 50 (grave). Crédito 35/4 = 8,75. | Sí. | No. | Es la variante tras rechazar de P1, con fase distinta. Si ambos se acreditan en el mismo proveedor, el código los cuenta dos veces (duda D6). |
| P4 | Petición a un proveedor de rastreo tras rechazar, por host. `tracker_request_after_reject_v1` | Petición a host de proveedor curado en fase `rejected`, completada (`tracking_request_after_reject`) o intentada (`tracking_request_attempt_after_reject`) (`core/src/public-audit-tracker-request-after-reject-v1.ts:15-19`). Certeza fija `possible` (línea 19). | Hoy solo candidato. No penaliza. Penaliza solo con certeza `confirmed` (spec de puntuación, sección 3.2). Sin decidir si un intento puede alcanzar `confirmed` (duda D3). | 50 solo con certeza `confirmed`. Hoy 0. Crédito 35/4 = 8,75. | Sí. | No. | Ver P2 (misma petición, duda D3). |

### 2.2 Cumplimiento legal

| Control | Nombre | Evidencia mínima | Resultados posibles | Peso o penalización | Obligatorio para el sello | Puede producir tope | No duplicación con otras dimensiones |
|---|---|---|---|---|---|---|---|
| L1 | Almacenamiento de finalidad no necesaria antes de elegir. `tracker_storage_before_choice_v1` | Cookie o clave reconocida por el catálogo con finalidad analytics, advertising, heatmap o social, medida antes de elegir (`core/src/public-audit-tracker-storage-before-choice-v1.ts:11-15`). Excluidos `google-tag-manager` y `matomo-cloud` (`:24-26`). Código `tracking_storage_before_choice` (`:12`). Estado acreditado, gravedad grave y certeza confirmada en `:100-102`. | Medido sin hallazgo. Acreditado y confirmado: penaliza 50. No aplica (sin cookies reconocidas), no concluyente o no medido: fuera del denominador. | 50 (grave). Crédito 35/3 = 11,67 (sección 4). | Sí. | Sí en el código: grupo grave lo activa con tope 50, sin comprobar mecanismo visible (`worker/src/public-audit-v2-score-v3-source.ts:37, 39, 109-115`). La spec de puntuación (sección 8.6) lo condiciona a mecanismo visible o indeterminado. Sin decidir (duda D7). | Mismo proveedor que P1 y L2: dimensiones o hechos distintos (spec de puntuación, sección 3.3). Con L3: una sola penalización por instalación salvo que obligaciones, evidencias y remediación sean distintas y la rúbrica lo explique (dictamen 34; propuesta D4). |
| L2 | Almacenamiento de seguimiento después de rechazar. `tracker_storage_after_reject_v1` | Cookie o almacenamiento de seguimiento reconocido, medido en `rejected`. Dos códigos por proveedor: `tracking_storage_persists_after_reject` (misma identidad ya en `before_consent` de la rama de rechazo) y `tracking_storage_appears_after_reject` (`core/src/public-audit-tracker-storage-after-reject-v1.ts:12-19`; estado acreditado, grave y confirmado en `:91-93`). | Medido sin hallazgo. Acreditado y confirmado: penaliza 50. No aplica o no concluyente: fuera del denominador. | 50 (grave). Crédito 35/3 = 11,67. | Sí. | No en el código: solo L1 activa tope (`worker/src/public-audit-v2-score-v3-source.ts:37`). | Mismo proveedor que L1, con fase distinta. Cada código de cada proveedor es un grupo propio y se penaliza por separado (`core/src/public-audit-rubric-v2.ts:166-179`). Sin decidir si `persists` y `appears` del mismo proveedor forman un grupo (duda D5). |
| L3 | Ausencia de aviso para cookies no exentas antes de elegir. `no_notice_unexempt_cookies_before_choice_v1` | Regla de ausencia: cookies o claves no exentas medidas antes de elegir sin mecanismo visible de consentimiento. Un único hallazgo por run (`worker/src/public-audit-v2-no-notice-finding.ts:23-25`). Regla en `:31`; gravedad fija grave en `:32`; hallazgo legal acreditado y confirmado en `:89-93`; `causalRuleRef` en `:100`. | Medido sin hallazgo. Acreditado y confirmado: penaliza 50. No aplica o no determinado: fuera del denominador. | 50 (grave). Crédito 35/3 = 11,67. | Sí. | Sí en la spec (39, sección 8.6). En el código la constante existe (`core/src/public-audit-rubric-v3-score.ts:38`), pero ningún productor V3 la asigna (`worker/src/public-audit-v2-score-v3-source.ts:15-16`). Sin decidir (duda D8). | Mismas filas que L1 (`worker/src/public-audit-v2-no-notice-finding.ts:118`): el código suma ambos grupos salvo propuesta D4. Comparte familia de sanción con L1 (`public-audit-v2-no-notice-finding.ts:33-34`: «se agrupa, no se suma»), pero la rúbrica suma grupos (`core/src/public-audit-rubric-v2.ts:71-72`). Sin decidir. |

### 2.3 Fuera de la dimensión

Estos identificadores figuran en la tabla V3 con destino distinto de privacidad o legal. No penalizan la dimensión de privacidad ni la de cumplimiento legal.

| Control | Nombre | Evidencia mínima | Resultados posibles | Peso o penalización | Obligatorio para el sello | Puede producir tope | No duplicación con otras dimensiones |
|---|---|---|---|---|---|---|---|
| X1 | Identificador de candidato antes de elegir. `tracker_identifier_candidate_before_choice_v1` | Transmisión medida sin cookies antes de elegir, que solo cumple la prueba «repetido» (`core/src/public-audit-tracker-identifier-candidate-before-choice-v1.ts:6-10, 16`). Destino `candidate` (`core/src/public-audit-dimension-table-v3.ts:31`). | Candidato: sin penalización. No es acreditado (encabezado de `:6-8`). | 0. | No. | No. | Cada transmisión cae en exactamente una de X1 o P1 (`candidate-before-choice-v1.ts:10-11`). Si X1 contara como control medido de privacidad, cambiaría `n_privacidad`: sin decidir (duda D2). |
| X2 | Fallo de certificado TLS. `tls_certificate_failure_v1` | Hallazgo técnico de transporte (`dimension-table-v3.ts:32`). | Destino `outside_initial` en código. La spec de puntuación (sección 3.2) lo asigna a seguridad. | 0 en privacidad y legal. | No (fuera de esta lista). | Sí en la spec de seguridad (sección 8.2). Fuera de esta lista. | Seguridad: spec de seguridad. Diverge del código (duda D9). |
| X3 | Protocolos TLS obsoletos. `tls_obsolete_protocols_v1` | Hallazgo técnico de transporte (`dimension-table-v3.ts:33`). | Destino `outside_initial` en código; seguridad en la spec de puntuación (sección 3.2). | 0 en privacidad y legal. | No. | No en privacidad ni legal. | Diverge del código (duda D9). |
| X4 | Redirección HTTP→HTTPS ausente. `https_redirect_missing_v1` | Hallazgo técnico de transporte (`dimension-table-v3.ts:34`). | Destino `outside_initial` en código; seguridad en la spec de puntuación (sección 3.2). | 0 en privacidad y legal. | No. | El código aplica tope 50 (`core/src/public-audit-rubric-v3-score.ts:42`); la spec lo retiró (sección 8.5). Fuera de esta lista (duda D9). | Diverge del código (duda D9). |
| X5 | Cabeceras de seguridad ausentes. `security_header_absent_v1` | Hallazgo técnico de cabeceras (`dimension-table-v3.ts:35`). | Destino `outside_initial` en código; seguridad en la spec de puntuación (sección 3.2). | 0 en privacidad y legal. | No. | No. | Diverge del código (duda D9). |
| X6 | Error de servidor 5xx. `http_server_error_v1` | Categoría de observación (`dimension-table-v3.ts:36`). | Fuera de dimensiones (spec de puntuación, sección 9.3). | 0. | No. | No. | Ninguna. |
| X7 | Fallo de resolución DNS. `dns_no_public_address_v1` | Categoría de fallo DNS (`dimension-table-v3.ts:37`). | Fuera de dimensiones (spec de puntuación, sección 9.3). | 0. | No. | No. | Ninguna. |
| X8 | URL pedida no disponible (404). `requested_url_unavailable_404_v1` | Categoría de observación (`dimension-table-v3.ts:38`). | Fuera de dimensiones (spec de puntuación, sección 9.3). | 0. | No. | No. | Ninguna. |

## 3. Qué puntúa hoy en el código

### 3.1 Hechos que puntúan hoy

Un grupo penaliza solo si tiene hallazgos **acreditados y confirmados** (`core/src/public-audit-rubric-v2.ts:171`). La dimensión resta la suma de sus grupos (`core/src/public-audit-dimension-scores-v3.ts:49-52`).

| Control | ¿Puntúa hoy? | Motivo |
|---|---|---|
| P1 | Sí, si se acredita | Hallazgo acreditado y confirmado con productor (`worker/src/public-audit-tracker-identifier-before-choice-legal-findings-v2.ts`). |
| P2 | No | Hallazgo candidato con certeza `possible` (`core/src/public-audit-tracker-identifier-after-reject-v1.ts:15`). |
| P3 | Sí, si se acredita | Hallazgo acreditado y confirmado con productor (`worker/src/public-audit-tracker-identifier-accredited-after-reject-legal-findings-v2.ts`). |
| P4 | No | Hallazgo candidato con certeza `possible` (`core/src/public-audit-tracker-request-after-reject-v1.ts:19`). |
| L1 | Sí, si se acredita | Hallazgo acreditado y confirmado con productor (`worker/src/public-audit-before-choice-legal-findings-v2.ts`). |
| L2 | Sí, si se acredita | Hallazgo acreditado y confirmado con productor (`worker/src/public-audit-after-reject-legal-findings-v2.ts`). |
| L3 | Sí, si se acredita | Hallazgo legal acreditado y confirmado (`worker/src/public-audit-v2-no-notice-finding.ts:89-93`). |
| X1 | No | Destino `candidate`; no entra en la rúbrica (`core/src/public-audit-dimension-table-v3.ts:31`). |

Un grupo sin entrada en la tabla V3 se rechaza con error (`core/src/public-audit-dimension-table-v3.ts:42-47`).

### 3.2 Penalizaciones

- Escala por gravedad: leve 3, moderada 8, grave 50, crítico 61 (`core/src/public-audit-rubric-v2.ts:202-210`).
- Hallazgo legal: la gravedad es al menos grave (`core/src/public-audit-rubric-v2.ts:173`).
- Penalización de distribución: `min(max(organizaciones − 1, 0) × 2, 30)` (`core/src/public-audit-rubric-v2.ts:177-179`). Hoy ningún productor emite `verifiedOrganizations` (spec de puntuación, sección 4). Sin decidir si se activa en esta versión (duda D10).
- Dimensión: `max(0, 100 − suma)` (`core/src/public-audit-dimension-scores-v3.ts:55-59, 74-76`).

### 3.3 Topes que aplica el código

| Tope | Valor | Disparador en código | Referencia |
|---|---:|---|---|
| `tracker_storage_before_choice_v1` acreditado grave | 50 | L1 con gravedad grave o crítica | `worker/src/public-audit-v2-score-v3-source.ts:37, 109-115` |
| `no_notice_non_exempt_cookies` | 39 | Ninguno en V3 | `core/src/public-audit-rubric-v3-score.ts:38`; `worker/src/public-audit-v2-score-v3-source.ts:15-16` |
| `informative_breach_accredited` | 50 | Ninguno en V3 | `core/src/public-audit-rubric-v3-score.ts:40` |
| `https_redirect_missing` | 50 | Hallazgo técnico acreditado grave (fuera de esta lista) | `core/src/public-audit-rubric-v3-score.ts:42`; `worker/src/public-audit-v2-score-v3-source.ts:62` |

El tope de redirección de 50 está retirado por la spec de puntuación (sección 8.5). El código aún lo tiene (duda D9).

### 3.4 Pesos vigentes en código frente a los aprobados

- Código: privacidad 45, legal 45, rendimiento 10; con rendimiento menor de 80, 40/40/20 (`worker/src/public-audit-v2-score-v3-weights.ts:21-28`). Con rendimiento bajo, la tabla baja también reduce privacidad y legal (`core/src/public-audit-rubric-v3-score.ts:143-149`).
- Aprobados (spec de puntuación, sección 7.1): 35/35/10/20, sin tabla con rendimiento bajo.

Esta lista no cambia ni lee los pesos vigentes.

## 4. Número de controles y peso por control

**n_d**: privacidad = 4; cumplimiento legal = 3.

| Dimensión | `n_d` | Peso fijo aprobado `w_d` | Crédito por control `w_d / n_d` |
|---|---:|---:|---:|
| Privacidad | 4 | 35 | 8,75 |
| Cumplimiento legal | 3 | 35 | 11,67 |
| Seguridad (Anexo A de su spec) | 6 | 20 | 3,33 |
| Rendimiento | 1 | 10 | 10 |

- Con crédito completo, cada dimensión aporta su peso `w_d` aunque tenga distinto `n_d` (comprobación de influencia, spec de puntuación, sección 6.4). Lo que cambia es el peso de cada control.
- **Duda D1 (sin decidir, para el abogado):** si el peso por control debe ser igual en todas las dimensiones. Con los `n_d` de esta lista, un control de privacidad pesa 8,75 y uno de cumplimiento legal 11,67, frente a 3,33 de seguridad. Si privacidad tuviera `n = 1`, pesaría 35 por control frente a 3,33: la comparación que planteó el desarrollador. La fórmula no se ajusta: es duda para el abogado.

## 5. Penalización por control

| Gravedad | Penalización | Cuándo aparece hoy en un control |
|---|---:|---|
| leve | 3 | No aparece en privacidad ni legal |
| moderada | 8 | No aparece en privacidad ni legal |
| grave | 50 | P1, P3, L1, L2, L3 cuando se acreditan (todos los productores de privacidad y legal emiten grave) |
| crítico | 61 | No aparece hoy |

## 6. Dudas sin decidir (para el abogado)

- **D1. Peso por control.** Ver sección 4.
- **D2. Candidato en privacidad.** La spec de puntuación (sección 6.1) cuenta el candidato como medido. Si X1 entra en `n_privacidad`, `n` pasaría de 4 a 5 y el crédito de cada control de 8,75 a 7,00. Sin decidir.
- **D3. P2 y P4 sobre la misma petición.** Si ambas se confirmaran, el código las sumaría (`core/src/public-audit-dimension-scores-v3.ts:49-52`). Sin decidir si una petición cuenta una vez, y si un intento (`tracking_request_attempt_after_reject`) puede llegar a `confirmed`.
- **D4. L1 y L3 sobre los mismos hechos (propuesta, dictamen 34).** Hechos compartidos: L3 toma las mismas filas que L1 (`worker/src/public-audit-v2-no-notice-finding.ts:118`, mediante `collectPublicAuditTrackerStorageProvidersV1`) y su cabecera declara una sola penalización por instalación (`:9-10`, «R7»). Hoy el código suma 50 + 50 sin deduplicar (`core/src/public-audit-dimension-scores-v3.ts:49-52`; `core/src/public-audit-rubric-v2.ts:71-72`). La deduplicación figura como pendiente de T6 (`core/src/public-audit-dimension-table-v3.ts:25`). Qué es distinto y qué no, según el código: el precepto es el mismo (art. 22.2 LSSI, `:33-34`); las filas son las mismas; la obligación de aviso frente a la de almacenamiento antes de elegir no está separada en ningún campo del código. Opciones, sin decidir:
  - **A (recomendada por el código actual):** una sola penalización de 50 por instalación cuando L1 y L3 comparten filas. L3 solo suma si su evidencia contiene filas fuera del conjunto de L1.
  - **B:** dos penalizaciones (50 + 50) solo si el abogado confirma obligaciones distintas y la rúbrica lo explica; exige separar las evidencias en el productor de L3 y en la rúbrica.
  - **C:** L3 sin penalización propia y solo como hecho informativo, con L1 como única penalización del grupo.
  Pesos y penalización final de cada opción: sin decidir. El dictamen 34 aprueba la estructura de 7 controles, no los pesos.
  **Decisión del desarrollador (2026-12-24): se aplica la opción A.** Implementado en `public-audit-rubric-v3` (`core/src/public-audit-rubric-v3.ts`) y en las dimensiones V3 (`core/src/public-audit-shared-evidence-penalty-v1.ts`): grupos que comparten fila de evidencia cuentan una penalización, la mayor de ellos. L3 sin filas propias no suma. Esta decisión no es jurídica: el abogado puede revisarla. Queda sin decidir si L3 debe tener peso propio con obligaciones distintas (opción B).
- **D5. L2 por proveedor.** `persists` y `appears` del mismo proveedor: un grupo o dos. Sin decidir.
- **D6. Mismo proveedor en fases distintas.** P1 y P3, o L1 y L2, se cuentan como hechos distintos en la dimensión (spec de puntuación, sección 3.3). La confirmación del abogado sigue pendiente (J7 de la spec de puntuación). Sin decidir.
- **D7. Tope 50 de L1.** El código lo activa con cualquier grupo acreditado grave, sin comprobar el mecanismo visible (`worker/src/public-audit-v2-score-v3-source.ts:109-115`). La spec (sección 8.6) lo condiciona a «mecanismo visible o resultado visual indeterminado». Sin decidir.
- **D8. Tope 39 de L3.** La spec (sección 8.6) lo prevé. En el código la constante existe, pero ningún productor V3 la asigna. Sin decidir si debe activarse.
- **D9. Divergencias fuera de privacidad y legal, pero en la misma tabla.** (a) La tabla V3 asigna `outside_initial` a los hallazgos de transporte y cabeceras (X2 a X5), mientras la spec de puntuación (sección 3.2) los asigna a seguridad. (b) El código mantiene el tope de 50 de redirección HTTP→HTTPS, que la spec retiró (sección 8.5). Sin decidir qué versión prevalece en la implementación.
- **D10. Distribución.** Penalización por organizaciones verificadas: ramas de código sin productor, con `scaleBasis` fuera de esta versión (spec de puntuación, sección 15.1). Sin decidir si se activa.
- **D11. Pesos vigentes.** El código mantiene 45/45/10 y una tabla de rendimiento bajo, que la spec no admite (sección 3.4). Sin decidir el momento del cambio; lo fija la tarea de implementación.

## 7. Criterios de aceptación

1. Los identificadores de las secciones 2.1, 2.2 y 2.3 son exactamente los de la tabla V3 del código, sin faltantes ni duplicados. Lo comprueba `worker/src/public-audit-privacy-legal-controls-spec.spec.ts`.
2. `n_d` declarado en esta spec coincide con el número de filas de cada lista de la sección 2.
3. Ningún control figura en dos listas. Un identificador en el código sin lista en la spec, o al revés, hace fallar la prueba.
4. Lo no determinado figura como «sin decidir» y no tiene cifra.
5. La lista no cambia sin nueva versión (sección 1).

## 8. Relación con otras specs

- [`public-audit-v2-scoring-dimensions.md`](public-audit-v2-scoring-dimensions.md): secciones 3.1 y 6.4 apuntan a esta lista. Sus pesos y penalizaciones no cambian aquí.
- [`public-audit-v2-security-dimension.md`](public-audit-v2-security-dimension.md): Anexo A, formato de referencia y dimensión de seguridad (n = 6).
