# V2: puntuación por dimensiones y nota final

Estado: **especificación.** Desde 2026-12-21 existe el módulo puro de cálculo T6a (`public-audit-rubric-v3-score.ts`); desde 2026-12-22 existe el adaptador puro T5a que produce su entrada (`worker/src/public-audit-v2-score-v3-adapter.ts`). T5b cablea la nota V3 al compositor, a la API y a la bandera `DS_PUBLIC_AUDIT_V2_SCORE_V3_ENABLED`; las dimensiones de privacidad, cumplimiento legal y rendimiento se implementan en T5c (`core/src/public-audit-dimension-scores-v3.ts`, `core/src/public-audit-performance-dimension-v3.ts`, `worker/src/public-audit-v2-score-v3-source.ts`); ver `public-audit-v2-mvp-integration.md`, T5. Pesos decididos el 2026-12-22 (sección «Nota final»). Resto de la spec: no implementada (2026-12-19). Ninguna pieza de esta spec se implementa hasta que el desarrollador indique cuál abordar (norma 17 de `AGENTS.md`). Las propuestas marcadas como «PROPUESTA, pendiente de aprobación» no son decisiones. La tabla de reparto y los pesos deben someterse a revisión del abogado antes de activarse.

Fuentes: entrevista de estructura de la puntuación del 2026-12-19 (cinco respuestas, una pregunta por turno, recogidas en «Decisiones del usuario») y decisiones posteriores del mismo día (recogidas en «Decisiones posteriores»). El valor de la dimensión de rendimiento lo entrega la spec [`public-audit-v2-performance-lab.md`](public-audit-v2-performance-lab.md).

Esta spec reemplaza la forma de cálculo de la rúbrica V2 actual (`apps/desarrollo-seguro/core/src/public-audit-rubric-v2.ts`) solo cuando se implemente. Hasta entonces la rúbrica vigente sigue igual.

**Naturaleza de la puntuación.** La nota es una valoración comparativa de controles observados. No es una sanción, no calcula ninguna cuantía ni importe, y no declara que un sitio incumpla la ley. Las infracciones acreditadas se nombran como tales en el informe conforme a [`../legal-evidence-and-sanctions.md`](../legal-evidence-and-sanctions.md) (norma 19 de `AGENTS.md`); la nota solo las pondera.

## Alcance y fuera de alcance

Dentro de alcance:

- Dos capas: una puntuación por dimensión (0-100) y una nota final ponderada.
- Dimensiones iniciales: privacidad, cumplimiento legal y rendimiento.
- Una tabla cerrada y versionada que asigna cada grupo de hechos a una única dimensión.
- Cálculo de cada dimensión y de la nota final, con topes por hallazgos graves y críticos aplicados después.
- Versionado de la rúbrica; los informes anteriores se conservan intactos.

Fuera de alcance:

- **Accesibilidad.** Dimensión futura con peso cero en V2 según el dictamen #9 (spec public-audit-v2-accessibility.md); no modifica la nota.
- **Seguridad y transparencia.** Entran cada una con su propia entrevista cuando tengan medición.
- **Cuantías, multas o importes** de ninguna clase.
- **Cambios en `/app/`, en la auditoría privada y en la V1.**
- **Presentación visual** de las dimensiones. Se decide en una spec de vista aparte.
- **Recalcular informes ya publicados.** Quien quiera la nota nueva debe reanalizar.

## Decisiones del usuario

Respuestas de la entrevista del 2026-12-19, tal cual se registraron.

1. **Estructura: A.** Dos capas: puntuación por dimensión (privacidad, legal, rendimiento, accesibilidad…) 0-100 y puntuación final ponderada. Los hallazgos graves o críticos de legalidad o privacidad siguen limitando el máximo (topes actuales).
2. **Dimensiones iniciales: A.** Solo las ya medidas: privacidad, cumplimiento legal y rendimiento. Las demás (seguridad, transparencia) entran con su propia entrevista cuando tengan medición. Accesibilidad: dimensión futura con peso cero en V2 según el dictamen #9 (spec public-audit-v2-accessibility.md); no modifica la nota.
3. **Cálculo por dimensión: A.** Cada grupo de hechos pertenece a UNA dimensión según una tabla cerrada y versionada junto a la rúbrica. Cada dimensión parte de 100 y resta las penalizaciones de sus grupos con la lógica actual de gravedad y distribución. El rendimiento sale de la puntuación de métricas (peso pequeño, ×2 bajo 80). Sin doble conteo. La tabla puede someterse al abogado.
4. **Nota final: A.** Media ponderada con pesos fijos y versionados (alto en legal y privacidad, pequeño en rendimiento con ×2 bajo 80). Los topes 50 y 39 por hallazgos graves o críticos se aplican DESPUÉS sobre el resultado. Los pesos exactos son una propuesta en la spec, calibrable con dominios reales.
5. **Compatibilidad: A.** Rúbrica con versión nueva. Los informes antiguos conservan nota y versión, con indicación de «rúbrica anterior». No se recalculan.

### Decisiones posteriores (2026-12-19)

Cierran las preguntas abiertas 1, 2 y 6 de la versión anterior de esta spec. Las respuestas de la entrevista de arriba no se modifican.

6. **Regla general de errores técnicos.** Todo error técnico procedente de nuestra aplicación no altera la nota.
7. **Rendimiento no medido (cierra la pregunta 1 anterior).** Cuando el rendimiento esté implementado, debe medirse y penalizar donde corresponda. Si no se mide porque aún no está implementado, o por un error técnico de nuestra aplicación, no modifica la nota. Los estados `not_measured_budget` y `not_measured_failed` no puntúan ni penalizan. Consecuencia de «no modifica la nota»: la dimensión queda en `null`, se excluye de la media y la nota se calcula con las dimensiones medidas y sus pesos.
8. **Hallazgos técnicos (cierra la pregunta 2 anterior).** El certificado TLS caducado, las cabeceras de seguridad, el error de servidor, el 404 y el DNS sin dirección pública siguen la regla 6 y la regla 7: penalizan cuando corresponda una vez implementados y medidos; si aún no están implementados o falla nuestra aplicación, no modifican la nota. El tope 50 del certificado caducado queda sustituido por el dictamen 24 §1.3 (decidido por el abogado): solo se aplica si constan todas sus condiciones. **Pendiente:** la entrevista propia de hallazgos técnicos, que define la penalización concreta de cada uno.
9. **Mismo proveedor con almacenamiento e identificador (cierra la pregunta 6 anterior; corregida por el usuario el 2026-12-19, sustituye a la versión previa).** La regla de una sola penalización por proveedor vale solo dentro de una misma dimensión. Agrupación: por proveedor y dimensión. Los hallazgos de almacenamiento (cumplimiento legal) y de identificador (privacidad) de un mismo proveedor caen en dimensiones distintas, por lo que no son el mismo hallazgo a efectos de penalización: cada uno penaliza en el parcial de su dimensión. Por tanto, también cuentan dos veces en la nota global; esa doble cuenta en la global es consecuencia aceptada. Dentro de un mismo grupo (proveedor y dimensión) se aplica la penalización de mayor gravedad entre los hallazgos del grupo que cumplan su regla. No se añaden más reglas de agrupación.

## Estado actual del código

Hechos verificados en el código antes de proponer la tabla:

- `calculatePublicAuditRubricV2` calcula una única nota: `100 − suma de penalizaciones` de todos los grupos acreditados y confirmados, limitada por el tope más bajo de los grupos `grave` (50) o `critical` (39). No hay dimensiones.
- La penalización por consecuencia es 3 (`low`), 8 (`moderate`), 50 (`grave`) y 61 (`critical`). La distribución suma 2 por organización verificada por encima de la primera, con máximo 30.
- **Ningún productor V2 genera la clasificación `privacy`.** Todos los hallazgos de rastreo son `legal`. La validación de distribución (`scaleBasis`) exige un hallazgo acreditado de clase `privacy`, y ningún productor genera `verifiedOrganizations`. Por tanto, la distribución está latente en producción y la clase del hallazgo no sirve para repartir dimensiones.
- Los hallazgos técnicos (cabeceras de seguridad, certificado TLS caducado, error de servidor, 404 de la URL pedida y DNS sin dirección pública) tienen clase `technical` y forman grupos con su regla causal. La rúbrica actual los trata como cualquier otro grupo: el certificado caducado (`grave`) aplica el tope de 50 solo si constan las condiciones del dictamen 24 §1.3.

## Capa 1: dimensiones

| Dimensión | Qué recoge | Entrada |
|---|---|---|
| Privacidad | Transmisión de identificadores y peticiones a terceros que el usuario no ha aceptado. | Grupos de hechos de la tabla que sean de privacidad. |
| Cumplimiento legal | Acceso o almacenamiento en el navegador sin base válida, y su persistencia tras rechazar. | Grupos de hechos de la tabla que sean de legal. |
| Rendimiento | Métricas medidas en el laboratorio propio. | Puntuación de `scan-performance-v1` (spec de laboratorio). No tiene penalizaciones de grupos. |

Cada dimensión tiene una puntuación 0-100 o `null` si no se puede evaluar.

### Tabla cerrada grupo → dimensión (aprobada por el usuario el 2026-12-22 para el MVP)

Aprobada por el desarrollador el 2026-12-22 para el MVP (T5c). Clave: `causalRuleRef`. Implementada en `core/src/public-audit-dimension-table-v3.ts` (versión `public-audit-dimension-table-v1`); un grupo sin entrada se rechaza. El abogado puede revisarla antes de activarla.

| `causalRuleRef` | Hallazgos (`findingCode`) | Dimensión propuesta | Efecto |
|---|---|---|---|
| `tracker_storage_before_choice_v1` | `tracking_storage_before_choice` | Cumplimiento legal | Penaliza según gravedad (`grave`). |
| `tracker_storage_after_reject_v1` | `tracking_storage_appears_after_reject`, `tracking_storage_persists_after_reject` | Cumplimiento legal | Penaliza según gravedad (`grave`). |
| `tracker_identifier_before_choice_v1` | `tracking_identifier_before_choice` | Privacidad | Penaliza según gravedad (`grave`). |
| `tracker_identifier_after_reject_v1` | `tracking_identifier_request_after_reject` | Privacidad | Penaliza según gravedad solo si está acreditado con certeza `confirmed`. Hoy el productor emite certeza `possible`, así que no penaliza. |
| `tracker_identifier_accredited_after_reject_v1` | `tracking_identifier_after_reject` | Privacidad | Penaliza según gravedad (`grave`, certeza `confirmed`). |
| `tracker_request_after_reject_v1` | `tracking_request_after_reject`, `tracking_request_attempt_after_reject` | Privacidad | Penaliza solo si está acreditado con certeza `confirmed`. Hoy el productor emite certeza `possible`, así que no penaliza. |
| `tracker_identifier_candidate_before_choice_v1` | `tracking_identifier_candidate_repeated` | Ninguna (candidato) | Sin penalización: un candidato no penaliza. |
| `tls_certificate_failure_v1` | `tls_certificate_expired` | Fuera de dimensiones iniciales | Ver decisión 8. |
| `security_header_absent_v1` | `security_header_*` | Fuera de dimensiones iniciales | Ver decisión 8. |
| `http_server_error_v1` | `http_server_error` | Fuera de dimensiones iniciales | Ver decisión 8. |
| `dns_no_public_address_v1` | `dns_no_public_address` | Fuera de dimensiones iniciales | Ver decisión 8. |
| `requested_url_unavailable_404` | `requested_url_unavailable_404` | Fuera de dimensiones iniciales | Ver decisión 8. |

Reglas de la tabla:

- Un grupo sin entrada en la tabla **se rechaza**. No se asigna a una dimensión por defecto ni se ignora en silencio.
- Un hallazgo solo puede estar en un grupo, y un grupo solo en una dimensión (sin doble conteo).
- Un mismo proveedor forma un grupo por dimensión (decisión 9). Sus hallazgos de almacenamiento (legal) e identificador (privacidad) forman grupos distintos, cada uno con su penalización en su dimensión. Las filas `tracker_storage_*` e `tracker_identifier_*` del mismo proveedor se agrupan por proveedor dentro de cada dimensión.
- La clase `classification` del hallazgo deja de decidir la dimensión. Lo decide la tabla.
- La distribución (`scaleBasis`) se aplica solo a grupos de privacidad. Al implementar, su validador debe alinearse con la tabla, no con la clase `privacy`.

## Cálculo de cada dimensión

- Cada dimensión de privacidad o legal parte de 100.
- Por cada grupo acreditado y confirmado de la dimensión: penalización por consecuencia según su gravedad más la penalización por distribución, si el grupo la tiene.
- La dimensión es `max(0, 100 − suma)`. Si no hay grupos, vale 100.
- Los topes no se aplican dentro de la dimensión. Se aplican sobre la nota final (ver «Nota final»).
- **Rendimiento:** su valor es la media redondeada de las puntuaciones `scan-performance-v1` de móvil y escritorio, aprobada el 2026-12-22 (T5c). Exige que ambos perfiles estén medidos: si falta uno, la dimensión no se evalúa (`null`) y no se sustituye por el otro (dictamen n.º 30: la nota queda provisional; ver «Nota final»). No se le restan penalizaciones. No entra en la nota si no se mide (decisión 7).
- Si la observación esencial no está completa, la nota final queda en `null` con el motivo, igual que hoy.

## Nota final

Fórmula. **Decidido por el abogado (dictamen n.º 30, 2026-12-24), sustituye a la decisión previa (norma 32):**

`nota = redondeo( Σ peso_d × dimensión_d / Σ peso_d )`, sobre las dimensiones puntuadas.

**Renormalización.** «Cuando falta una parte evaluable, su peso se excluye y los pesos de las partes medidas se renormalizan para calcular una nota provisional.» Una dimensión «no evaluada» o «no aplica» sale del numerador y del denominador; se aplica igual siempre, con la tabla de pesos que corresponda (`assessPublicAuditScoreV3`). La frase citada figura en la página de metodología (`desarrollo-seguro/metodologia.html`).

- **Parte obligatoria no medida** («no evaluada»): nota provisional. **Parte no aplicable:** excluida, sin provisionalidad.
- **Rendimiento:** si falta una de las dos mediciones (móvil o escritorio), ambas con peso y sin «No aplica», la dimensión queda incompleta y fuera del cálculo, la nota es provisional con las partes disponibles y queda fuera de rankings. El informe añade: «La evaluación global es provisional porque falta una medición de rendimiento correspondiente a este sitio. La nota se ha calculado únicamente con las partes disponibles.» **Limitación (pendiente de tarea aparte):** un perfil que no corresponda al servicio debería ser «No aplica» y no volver provisional la nota; el contrato de las mediciones (`measured`, `not_measured_budget`, `not_measured_failed`) no lo representa y no se cambia aquí. Hoy ambos perfiles se tratan como correspondientes. Su tratamiento queda especificado, con las decisiones pendientes, en [`public-audit-v2-performance-not-applicable.md`](public-audit-v2-performance-not-applicable.md); hasta que se decida, esta sección no cambia.
- **Versión de metodología persistida.** Los bloques nuevos llevan `scoreV3.methodologyVersion: "public-audit-score-v3-methodology-v2"`, campo opcional y aditivo. No se recalcula nada.
- **Literal de medición ausente.** No depende de la bandera de la API cuando hay dimensiones publicadas: basta la dimensión de rendimiento «no evaluada» en una nota provisional. Sin dimensiones ni versión no se muestra, porque un informe anterior provisional por otra causa no puede atribuirse al rendimiento.
- **Explicativo de las notas por parte.** No depende de la versión ni de ninguna bandera de la API: se muestra el del dictamen n.º 30 salvo que el informe traiga nota no provisional y una dimensión «no evaluada» (regla anterior), que conserva el del dictamen n.º 29. Las dimensiones nunca se han publicado con `compose.production.yaml` antes de esta regla.
- **Encendido tras el despliegue.** El parser anterior rechaza claves desconocidas y el despliegue actualiza API, web y worker a la vez. Por eso la API no sirve `methodologyVersion` ni el campo `provisional` del historial hasta que `DS_PUBLIC_AUDIT_V2_PROVISIONAL_FIELDS_ENABLED=true` (apagada por defecto, también en `compose.production.yaml`; otro valor que `true`/`false` aborta el arranque). El worker guarda siempre la versión, así que ningún informe nuevo queda marcado como anterior. Criterios: apagada, las respuestas solo llevan claves que admite el parser anterior (también con `dimensions`); encendida, incluyen ambas, también para informes ya guardados. Pasos en `doc/public-audit-v2-operations-and-privacy.md`.
- **Rankings, comparativas y medias:** solo cifras definitivas (`isPublishedScoreRankingEligibleV2`): fuera sin nota, con nota provisional o con el aviso provisional por HTTP.

Pesos fijos y versionados:

Decidido por el desarrollador (2026-12-22), sustituye a la propuesta anterior:

| Dimensión | Peso base (rendimiento ≥ 80 o no puntuado) | Peso si rendimiento < 80 |
|---|---|---|
| Privacidad | 45 | 40 |
| Cumplimiento legal | 45 | 40 |
| Rendimiento | 10 | 20 |

- **Umbral único.** La regla de rendimiento bajo usa el mismo 80 de la regla general (rendimiento estrictamente menor que 80). No hay segundo umbral para «excesivamente bajo».
- **Parámetro versionado.** Los pesos viven en un único objeto versionado (`public-audit-score-v3-weights-v1`, `worker/src/public-audit-v2-score-v3-weights.ts`). El adaptador de T5a lo traduce a la tabla de `assessPublicAuditScoreV3`.
- **Separación de pesos (corrige la limitación de T5a).** La tabla base 45/45/10 es la única que usa la cobertura. Los pesos efectivos de la nota (40/40/20 con rendimiento menor de 80) se toman de una tabla aparte, `lowPerformance.weights`, en el módulo central. Con rendimiento bajo, la nota usa 40/40/20 y la cobertura sigue usando 45/45/10.

Ejemplo ilustrativo (no es un caso medido): privacidad 50, legal 100, rendimiento 70 → pesos 40, 40 y 20 → (40·50 + 40·100 + 20·70) / 100 = 74,00 → **74**.

Topes, aplicados DESPUÉS de la media (no dentro de cada dimensión). Cada motivo tiene un valor fijo y su fuente. En el MVP (T5c) solo se activa el tope de 50 de `non_exempt_installation_visible_or_indeterminate` sobre grupos `tracker_storage_before_choice_v1` acreditados con gravedad grave o crítica, porque la etapa de consentimiento es indeterminada; el hallazgo que lo activa se publica por `appliedCapFindingRef`. El tope de 39 (ausencia de aviso) queda fuera del MVP:

| Motivo (`ScoreCapReason`) | Tope | Fuente |
|---|---:|---|
| `no_notice_non_exempt_cookies` | 39 | Dictamen #10 §3: instalación previa de cookies no exentas sin mecanismo de consentimiento visible acreditado. |
| `non_exempt_installation_visible_or_indeterminate` | 50 | Dictamen #10 §3: instalación previa con mecanismo visible o con resultado visual indeterminado (regla A). |
| `informative_breach_accredited` | 50 | Dictamen #12 §2.b y §7: incumplimiento informativo acreditado. |
| `tls_certificate_expired` | 50 | Decisión 8 y dictamen 24 §1.3 (decidido por el abogado): solo si constan todas las condiciones del tope; con los hechos actuales no constan y no aplica. Ver `public-audit-v2-transport-findings.md`. |

- **Decidido por el abogado (dictamen #10 §3), sustituye a la decisión previa:** la regla genérica «grave → 50, critical → 39» de versiones anteriores de esta spec queda retirada. El dictamen asigna 39 o 50 según el escenario, no según la gravedad interna.
- Los hallazgos activos sin motivo de tope (candidatos, no localizada, indeterminados) no limitan la nota.
- Se aplica el mínimo de los topes activos. Varios hallazgos sobre los mismos hechos no suman restricciones ni penalizaciones.
- Implementación: módulo puro `apps/desarrollo-seguro/core/src/public-audit-rubric-v3-score.ts` (tarea T6a). Aún no está cableado al informe ni a la API.

Reglas de estado de la nota (T6a):

- **Nota no disponible:** si la observación esencial no está completa, la nota es `null` con motivo `essential_observation_incomplete`, como en la rúbrica vigente. Si ninguna dimensión es puntuada (todas «no evaluada» o «no aplica»), la nota es `null` con motivo `no_evaluable_dimensions`.
- **Cobertura:** porcentaje del peso base de las dimensiones evaluadas sobre el peso base total. «No aplica» cuenta como evaluada; «no evaluada» no. Los pesos base de cobertura son los de la tabla, no los efectivos de rendimiento bajo.
- **Completitud:** `parcial` si existe alguna etapa `indeterminate` o alguna dimensión de la nota (privacidad, cumplimiento legal o rendimiento) está «no evaluada»; `completa` en otro caso. «No aplica», en una etapa o en una dimensión, no la vuelve parcial. Decidido el 2026-12-24 junto con los textos del dictamen n.º 29 (29.C); sustituye a la regla que solo miraba las etapas. Los informes ya guardados no se recalculan.
- **Provisional:** nota existente con completitud parcial. Se rotula «provisional» y no admite sello. Un 100/100 con etapas indeterminadas o una dimensión «no evaluada» no es una evaluación completa.
- **Sello permitido:** solo si hay nota, completitud completa y todas las dimensiones evaluadas (cobertura 100).

Decisiones de implementación de T6a pendientes de revisión del abogado (no aprobadas como definitivas; los pesos siguen sin aprobar):

- 3a. La cobertura usa los pesos base, no los efectivos de rendimiento bajo.
- 3b. El sello exige cobertura 100: una dimensión no medida impide el sello aunque la nota exista.
- 3c. Sin dimensiones puntuadas la nota es `null` con motivo `no_evaluable_dimensions` (extensión de la regla de «Nota no disponible»).
- 4. El tope `tls_certificate_expired` (50) está en el catálogo de topes del módulo; el llamador debe pasarlo solo cuando el hallazgo esté medido.

## Versionado y compatibilidad

- Nueva versión de rúbrica (PROPUESTA: `public-audit-rubric-v3`). La tabla, los pesos y los topes viven junto a la constante de versión.
- Los informes con `public-audit-rubric-v2` conservan nota y versión. Se muestran con la indicación «rúbrica anterior». No se recalculan.
- El parser de informes publicados acepta las dos versiones. Los campos de dimensiones solo existen en la versión nueva.
- Quien quiera la nota nueva debe reanalizar el dominio. El reanálisis genera un informe nuevo; no se sustituye el anterior.

## Criterios de aceptación

1. Cada grupo de hechos se asigna a exactamente una dimensión según la tabla. Un grupo sin entrada en la tabla produce error de validación, no un valor por defecto.
2. Un hallazgo técnico no implementado, o con error de nuestra aplicación, no modifica la nota (decisiones 6 y 8); la prueba comprueba esa salida explícita.
3. Dimensión: sin grupos vale 100; un grupo `grave` vale 50; uno `critical` vale 39; `max(0, …)` evita valores negativos.
4. Un hallazgo que aparece en dos grupos, o un grupo en dos dimensiones, se rechaza.
5. Nota final: la media usa los pesos de la versión. Con rendimiento menor de 80 el peso de rendimiento es 20 y privacidad y cumplimiento legal bajan a 40; con 80 o más, 45/45/10. Se verifica con el ejemplo de la sección.
6. Topes: cada motivo de la tabla de topes limita la nota final a su valor; con varios se aplica el mínimo. Los topes no alteran la dimensión. Un motivo sin tope no limita la nota.
6 bis. Estados (T6a): «no aplica» se excluye de la media y cuenta como evaluada en la cobertura; «no evaluada» se excluye de ambas y deja la evaluación incompleta. 100/100 con etapas indeterminadas o una dimensión «no evaluada» es `provisional`, completitud `parcial` y sin sello. Con todas las dimensiones «no aplica» la nota es `null`.
7. Los informes con `rubric-v2` se leen igual, sin recálculo, y se muestran con la etiqueta «rúbrica anterior».
8. Ningún campo ni texto del resultado contiene cuantías, importes o palabras de sanción. Una prueba de presentación lo verifica.
9. Accesibilidad, seguridad y transparencia no entran en la nota final.
10. Las pruebas de la rúbrica V2 actual siguen pasando hasta que la versión nueva se active.
11. Cobertura con rendimiento bajo: con rendimiento menor de 80, la nota usa 40/40/20 y la cobertura usa 45/45/10 (tabla base). Con rendimiento de 80 o más, ambas usan 45/45/10. La prueba de módulo y la de integración comprueban los dos casos con el mismo resultado de dimensiones.

## Troceo propuesto

Cada tarea es un cambio revisable por separado. Ninguna se implementa sin que el desarrollador indique cuál abordar.

1. **Spec (este documento).** Pendiente de aprobación. Revisión del abogado sobre la tabla.
2. **Tabla cerrada y validador.** Asignación grupo → dimensión y rechazo de grupos sin entrada, con pruebas. No cambia la nota. Depende de 1.
3. **Cálculo por dimensión.** Módulo puro de dimensiones y nota final con pesos y topes, con pruebas de los criterios 3 a 6. Depende de 2.
4. **Integración de rendimiento.** Recibe la puntuación de `scan-performance-v1`. Depende de 3 y de la tarea 7 del laboratorio de rendimiento.
5. **Publicación versionada.** Campos de dimensiones en el informe, etiqueta «rúbrica anterior» y parser de dos versiones. Depende de 3.
6. **Alineación de la distribución.** Validador de `scaleBasis` sobre grupos de privacidad. Puede ir con 2.
7. **Documentación para personas y limpieza.** Actualización de `doc/` tras implementar. Depende de 5.

## Preguntas abiertas

Preguntas reales. Cada una indica qué tarea bloquea.

1. **Excesivamente bajo.** Cerrada (decidido por el desarrollador, 2026-12-22): es la misma regla, con umbral 80 y sin segundo umbral. Ver «Nota final».
2. **Pesos.** Cerrada (decidido por el desarrollador, 2026-12-22): 45/45/10 con rendimiento de 80 o más, y 40/40/20 con rendimiento menor de 80. Siguen calibrables con dominios reales cuando existan. Ver «Nota final».
3. **Distribución latente.** Cerrada (decidido por el desarrollador, 2026-12-22): fuera del MVP. No hay productor de `verifiedOrganizations` ni de hallazgos de clase `privacy`; la distribución no se implementa en esta versión y queda en `wanna-bes.md`.

## Pendiente fuera de esta spec

- Accesibilidad: dimensión futura con peso cero en V2 según el dictamen #9 (spec public-audit-v2-accessibility.md); no modifica la nota.
- Seguridad y transparencia: entrevista propia cuando tengan medición.
- Vista de las dimensiones en el informe: spec de presentación aparte.

## Dictamen #13 — decidido por el abogado, sustituye a la decisión previa (dictamen #13, 2026-12-21)

Resoluciones del dictamen n.º 13 que afectan a la puntuación. Dictamen completo: [`legal-dictamen-texts-controls-evidence.md`](legal-dictamen-texts-controls-evidence.md), secciones 1.a, 1.b, 6 y 8.

### Estados de comprobación no concluyente

| Estado | Penalización | Completitud |
|---|---|---|
| `timeout`, `request_limit`, `document_too_large`, `network_error`, `access_restricted`, `unsupported_format` | 0 | Incompleta |

Son resultados informativos. No acreditan incumplimiento. «Acceso restringido por el sitio» solo con evidencia de que la restricción procede del sitio o de su infraestructura; si no, texto neutro. `unsupported_format` no tiene texto propio aprobado (pendiente).

### Topes y parámetros

- Incumplimiento informativo acreditado: tope 50/100. La cuantía no se multiplica por el número de omisiones.
- Instalación sin consentimiento con ausencia acreditada de mecanismo visible: tope 39/100.
- Candidato a incumplimiento: 0 puntos.
- Comprobación incompleta: sin penalización directa.
- Sin acumulación automática por los mismos hechos.
- Los incumplimientos acreditados conservan sus topes aunque otras comprobaciones sigan indeterminadas.

### Provisionalidad y sello

Decidido por el abogado, sustituye a la decisión previa: la puntuación con comprobaciones esenciales indeterminadas es **provisional** y no se concede sello.

| Circunstancia | Puntuación | Sello |
|---|---|---|
| Comprobaciones esenciales completas | Definitiva | Según criterios de concesión |
| Comprobaciones esenciales indeterminadas | Provisional | No |
| Incumplimientos acreditados y otras comprobaciones indeterminadas | Provisional, manteniendo topes | No |
| Error general que invalida la auditoría | No calculable | No |

Texto breve junto a la puntuación: «Puntuación provisional calculada con las comprobaciones que se han podido evaluar. Existen comprobaciones no concluyentes que podrían modificar el resultado final.» El texto ampliado está en el dictamen, apartado 6.

Sellos activos: si una nueva auditoría es indeterminada, se muestra el estado «Verificación pendiente» (texto literal en el dictamen). No se interpreta como nuevo incumplimiento y se diferencia de la retirada motivada por incumplimientos acreditados.

### Pendiente no decidido

- Duración de la suspensión, condiciones de reactivación y su inclusión en las condiciones de concesión y mantenimiento del sello. Fundamento citado por el abogado: arts. 5 y 7 de la Ley 3/1991, cuando resulte aplicable.

## 14. Dictamen #14 — decidido por el abogado, sustituye a la decisión previa (dictamen #14, 2026-12-21)

Resoluciones del dictamen n.º 14 sobre la gestión de sellos. Dictamen completo: [`legal-dictamen-14-texts-catalog-luna.md`](legal-dictamen-14-texts-catalog-luna.md), sección 8. Resuelve el pendiente de la sección «Dictamen #13» de esta spec: duración de la suspensión, condiciones de reactivación y su inclusión en las condiciones públicas.

### 14.1 Régimen de estados

Sello activo (última evaluación concluyente y requisitos satisfechos) → nueva auditoría esencial no concluyente → **Verificación pendiente** (suspensión inmediata del distintivo activo, máximo siete días naturales) → **Reactivado** (evaluación completa y requisitos satisfechos) o **Retirado** (incumplimiento incompatible con el sello, o vencimiento del plazo sin verificación).

- El plazo de siete días es una decisión metodológica, no un plazo legal. Debe recogerse en las condiciones públicas de concesión y mantenimiento del sello.
- Durante la suspensión el sello no se muestra como activo ni conserva una apariencia que induzca a pensar que la certificación sigue plenamente vigente.

Texto, suspensión:

> **Verificación pendiente**
>
> La última auditoría no ha permitido confirmar la totalidad de las condiciones necesarias para mantener el sello activo.
>
> El sello permanece temporalmente suspendido mientras se realizan comprobaciones adicionales. Esta circunstancia no acredita por sí misma la existencia de nuevos incumplimientos.

### 14.2 Condiciones de retirada

| Circunstancia | Decisión |
|---|---|
| Incumplimiento acreditado incompatible con los requisitos del sello | Retirada inmediata |
| Puntuación inferior al mínimo exigido | Retirada inmediata |
| Comprobación esencial indeterminada | Suspensión |
| Siete días sin recuperar una evaluación concluyente | Retirada por imposibilidad de verificación |
| Retirada de la autorización del titular | Desactivación conforme a las condiciones del servicio |
| Error general del motor | Suspensión, sin atribuir incumplimientos al titular |

Debe diferenciarse la retirada por incumplimiento acreditado de la retirada por imposibilidad de verificar el cumplimiento. Cada una tiene su texto.

Texto, retirada por imposibilidad de verificación:

> **Sello retirado por imposibilidad de verificación**
>
> No ha sido posible confirmar, dentro del plazo establecido, la totalidad de las condiciones necesarias para mantener el sello de DesarrolloSeguro.
>
> Por este motivo, el sello ha dejado de estar activo. Esta retirada no implica por sí misma que se haya acreditado un incumplimiento normativo.

Texto, retirada por incumplimiento de requisitos:

> **Sello retirado**
>
> Los resultados de la última auditoría acreditan circunstancias incompatibles con los requisitos establecidos para mantener el sello de DesarrolloSeguro.
>
> La retirada responde a los criterios de evaluación y concesión del distintivo y no constituye una resolución sancionadora de una autoridad administrativa.

Fundamento de la retirada y de la transparencia sobre el alcance del distintivo: arts. 5 y 7 de la Ley 3/1991, de Competencia Desleal, cuando resulte aplicable, y principio general de transparencia.

### 14.3 Condiciones de reactivación

Reactivación automática admisible cuando se cumplan todas estas condiciones:

1. Nueva auditoría válida y concluyente.
2. Comprobaciones esenciales completadas.
3. Puntuación mínima de concesión alcanzada.
4. Ausencia de incumplimientos incompatibles con el sello.
5. Autorización del titular vigente.
6. Evidencias de la nueva auditoría disponibles.
7. Actualización de la ficha pública.
8. Registro de la fecha de reactivación.

No se exigen dos auditorías consecutivas favorables como requisito general. Con resultados contradictorios o indicios de comportamiento intermitente, el estado no concluyente se mantiene hasta disponer de evidencias suficientes.

Texto, reactivación:

> **Sello activo**
>
> Una nueva auditoría ha permitido verificar las condiciones exigidas por la metodología de DesarrolloSeguro para mantener el sello activo.
>
> El distintivo ha sido reactivado conforme a los resultados y al alcance de la última evaluación concluyente.

### 14.4 Efecto sobre la tabla de estados de la sección «Dictamen #13»

La tabla de «Provisionalidad y sello» sigue vigente. Las filas con sello activo pasan, cuando la comprobación esencial sea indeterminada, a «Verificación pendiente» durante un máximo de siete días; transcurridos sin evaluación concluyente, pasan a retirada por imposibilidad de verificación.

### 14.5 Tarea derivada

Sellos (tarea de la sección 17.8 de la spec de política de cookies): textos de 14.1 a 14.3, estados, plazos y registro de la fecha de reactivación; y la actualización de las condiciones públicas de concesión y mantenimiento antes de activar el régimen. Condición previa: esa actualización aprobada.

## 15. Dictamen #15 (dictamen n.º 15, 2026-12-22)

Fuente: [`legal-dictamen-15-cierre-reservas-piloto-denominacion-sello.md`](legal-dictamen-15-cierre-reservas-piloto-denominacion-sello.md), apartados B.5 y B.6.

### 15.1 Denominación de la nota global (decidido por el abogado, sustituye a la decisión previa)

La puntuación agregada de las seis dimensiones se denomina **«Evaluación global»** (p. ej., «Evaluación global: N de 100»). Sustituye a «Evaluación ética», que el dictamen considera admisible solo con delimitación expresa y no recomienda para una nota que combina privacidad, seguridad, accesibilidad, transparencia y rendimiento. «Evaluación ética digital» queda reservada para una valoración específica y delimitada, si se decide crearla.

Pie aprobado bajo la nota: «Resultado basado en las comprobaciones y criterios definidos en la metodología de DesarrolloSeguro.»

Texto aprobado para la explicación de la nota:

> La evaluación global de DesarrolloSeguro combina los resultados de las dimensiones analizadas conforme a los criterios y ponderaciones establecidos en su metodología.
>
> La puntuación refleja exclusivamente el alcance de las comprobaciones efectuadas y no constituye una acreditación general de cumplimiento normativo ni de ausencia de riesgos.

Denominaciones desaconsejadas: «Certificación de cumplimiento legal», «Certificación ética». «Evaluación integral» se evita por exagerar el alcance.

### 15.2 Sin compensación entre dimensiones

Puntuaciones altas en rendimiento o accesibilidad no neutralizan incumplimientos graves acreditados en privacidad, seguridad o cumplimiento legal. Los topes de la sección 13 y de la tabla de la sección «Nota final» se mantienen y se aplican sobre la nota final, con independencia de los resultados favorables de otras dimensiones. Los criterios de exclusión del sello son independientes de la media ponderada. Los topes son decisiones metodológicas de DesarrolloSeguro, no umbrales legales.

### 15.3 Notas por partes sin ceros ni barras

Hasta que existan puntuaciones independientes por dimensión, no se muestran ceros, barras de progreso ni puntuaciones ficticias (dictamen #15, B.4). El texto de la interfaz se fija en [`public-audit-v2-report-ui.md`](public-audit-v2-report-ui.md), sección 11.

### 15.4 Sello

El comportamiento del distintivo (fail closed, denominaciones de estado y textos de ficha y panel) se regula en [`footer-verified-badge.md`](footer-verified-badge.md), sección «Dictamen #15». Esta spec mantiene «Verificación pendiente» para la suspensión y los estados de la sección 14.

## 16. Dictamen #16 — decidido por el abogado, sustituye a la decisión previa (dictamen n.º 16, 2026-12-22)

Fuente: [`legal-dictamen-16-etapa-consentimiento-evaluacion-global.md`](legal-dictamen-16-etapa-consentimiento-evaluacion-global.md), secciones D1 a D6 y 2 y 3; consulta: [`legal-consulta-12-etapa-consentimiento-evaluacion-global.md`](legal-consulta-12-etapa-consentimiento-evaluacion-global.md). Los literales exactos viven en el dictamen. Mapa de etiquetas de la etapa de consentimiento: spec de consentimiento, sección 19.

**Consolidación (dictamen 17 §2):** el dictamen n.º 16 prevalece en caso de divergencia textual con dictámenes anteriores sobre los mismos supuestos. No se retiran textos ni se recalculan informes por esta causa.

### 16.1 Cobertura visible (sustituye la decisión de mostrar cobertura como porcentaje)

- Texto junto a la nota: **«N de M comprobaciones resueltas.»** Literal D1.
- M: total de comprobaciones previstas en la versión de la metodología aplicable al informe. N: comprobaciones con conclusión, incluida la no aplicabilidad debidamente determinada. Las no concluyentes no incrementan N. Las funcionalidades «Próximamente» no forman parte de M.
- Ejemplo del dictamen: «Cobertura del análisis — 17 de 20 — 14 evaluadas, 3 no aplican, 3 no concluyentes.»
- La cobertura no es porcentaje de cumplimiento ni se confunde con la puntuación global.
- Sustituye la cobertura visible como porcentaje del peso base (sección «Cobertura» de «Nota final» y sección 12.2 de la spec de consentimiento).

### 16.2 Completitud (interna)

- La completitud pasa a ser propiedad interna. No se muestra como etiqueta visible «Completa»/«Parcial» (sustituye 12.2 de consentimiento) ni el valor «Incompleta» de la columna Completitud de la tabla «Estados de comprobación no concluyente» (subsección del dictamen #13 de esta spec), que pasa a etiquetarse «No concluyente».
- Si se publica «Completa», se entiende solo respecto de las comprobaciones previstas por DesarrolloSeguro, no de todas las obligaciones legales o técnicas del sitio. Puede mostrarse en el detalle ampliado de la metodología.

### 16.3 Nota provisional

- Etiqueta junto a la puntuación: **«Provisional»**, acompañada de la cobertura de 16.1.
- Texto breve (sustituye el texto de la sección 13.2 y de «Provisionalidad y sello»): **«Nota calculada con las comprobaciones que se pudieron evaluar.»**
- Texto ampliado: literal del dictamen, sección D6 (sustituye el apartado 6 del dictamen n.º 13 como texto del plegable).
- Cuando conviven un tope acreditado y comprobaciones pendientes: se mantiene el texto ampliado y se añade el párrafo literal de D6 sobre las limitaciones de puntuación derivadas de los hallazgos acreditados.
- Un informe provisional no invalida los hallazgos acreditados de forma independiente.

### 16.4 Topes visibles (sustituyen la reutilización del texto del veredicto)

- Tope 39: **«La metodología de DesarrolloSeguro limita esta nota a un máximo de 39 sobre 100 por un hallazgo acreditado que se detalla en este informe.»** Tope 50: mismo texto con «50». Literales D3.
- Enlace bajo el tope: **«Consultar el hallazgo que determina este límite.»**
- Sustituye la reutilización de `VERDICT_COPY.capsLegalSentence` («Hay un incumplimiento legal acreditado, y eso limita la nota máxima posible.»), que el dictamen retira. Los textos con «incumplimiento legal acreditado» junto a la nota no se usan.
- Operación: nota final = mínimo entre la nota calculada y los topes acreditados aplicables. Los topes son criterios propios de DesarrolloSeguro, no graduaciones legales ni equivalencias con cuantías.

### 16.5 Concurrencia de topes (no se acumulan)

| Supuesto acreditado | Tope máximo |
|---|---|
| Tecnologías no exentas antes de elegir y ausencia acreditada de mecanismo de consentimiento en el escenario analizado | 39 |
| Almacenamiento no exento previo al consentimiento con mecanismo localizado, según la regla aprobada | 50 |
| Falta o insuficiencia de información acreditada | 50 |
| Información sobre cookies no localizada, como mero candidato | Sin tope |
| Concurrencia de topes de 39 y 50 | 39 |
| Comprobaciones no concluyentes | Sin tope propio |

- Los mismos hechos no generan penalizaciones duplicadas por reglas sustancialmente coincidentes.
- Cada tope queda vinculado internamente a la regla y a la evidencia que lo justifican.

### 16.6 «Metodología anterior» (sustituye «Rúbrica anterior»)

- Etiqueta: **«Metodología anterior»**. Texto: «Nota calculada con una versión anterior de la metodología de DesarrolloSeguro. No es directamente comparable con las notas obtenidas mediante la metodología actual.»
- Se conserva la versión concreta de la metodología empleada. No se recalculan informes históricos ni se presentan como resultados actualizados.
- Afecta a las menciones de «rúbrica anterior» de esta spec (decisiones del usuario, punto 5; «Versionado y compatibilidad»; criterio de aceptación 7; troceo, tarea 5), a la tarea F3 de la spec de tareas de informe (`public-audit-v2-report-ui-tasks.md`) y al texto de la tarea T6 de la spec MVP (`public-audit-v2-mvp-integration.md`).

### 16.7 Nota no disponible («Sin nota»)

- Etiqueta: **«Sin nota»**, sustituye «Nota no disponible» (regla «Nota no disponible» de «Nota final» en esta spec y criterio T5-AC3 de la spec MVP).
- Texto genérico de respaldo, cuando no hay causa concreta: «No se dispone de resultados suficientes para calcular una nota mediante la metodología aplicable a este análisis.» Si se conoce la causa, se muestra esa causa preferentemente.
- Una nota nula no equivale a 0/100 ni a 100/100, no es valoración desfavorable, no permite obtener un sello y no entra en clasificaciones como puntuación numérica.

### 16.8 Matriz de implementación

| Situación | Penalización propia | Tope propio | Provisional | Permite conceder sello |
|---|---|---|---|---|
| A1 No aplica | 0 | No | No | Sí |
| B1 Control localizado | 0 | No | No, si completa | Según resultado |
| B2 Tecnologías no exentas | Según reglas | Según reglas | No, si completa | Según resultado |
| B3 Información no localizada | 0 | No | No, si completa | Según resultado |
| C1–C14 No concluyente | 0 | No | Sí | No |
| Hallazgo acreditado e informe incompleto | Según reglas | Según reglas | Sí | No |
| Sin nota | — | — | — | No |

Con sello previamente concedido se aplica el régimen de suspensión, revisión y retirada de los dictámenes anteriores. La imposibilidad de conceder un sello nuevo no equivale a la retirada automática de uno vigente.

### 16.9 Criterios de aceptación (dictamen, sección 3)

1. Todos los textos publicables son literales versionados, no generados dinámicamente por una IA.
2. Luna puede contribuir a identificar elementos visuales, pero no formula libremente conclusiones jurídicas publicables.
3. Ningún motivo indeterminado genera por sí solo un hallazgo jurídico acreditado.
4. Las comprobaciones no aplicables o no concluyentes no reciben puntuaciones favorables automáticamente.
5. Cobertura, nota, completitud y topes se calculan de forma independiente y reproducible.
6. Cada tope está vinculado internamente a la regla y a la evidencia que lo justifican.
7. Si la evidencia de un tope se invalida después, se revisa la puntuación y se corrige el informe público.
8. Una evaluación completa no se presenta como certificación integral de legalidad.

### 16.10 Pregunta abierta (no decidida)

- El criterio interno de sello («Sello permitido: cobertura 100», criterio 3b) se expresa hoy con pesos base. El dictamen define la cobertura visible como número de comprobaciones resueltas. Falta decidir si el criterio de sello usa pesos o comprobaciones. No se implementa hasta que el desarrollador lo decida.
