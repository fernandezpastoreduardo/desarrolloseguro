# Retirada o anotación de informes públicos publicados (PP1)

Estado: **BORRADOR** (2026-12-24). Especificación previa a cualquier implementación (norma 6 de `AGENTS.md`). No se implementa nada de esta spec hasta que el desarrollador y el abogado cierren las preguntas abiertas de la sección 9. Los valores marcados como «PROPUESTA» son propuestas del agente, no decisiones.

Fuentes:

- Apunte P de `wanna-bes.md`, «Retirada o anotación de informes publicados» (2026-12-18), con la precondición «requiere una spec propia antes de implementarse».
- Procedimiento de revisión y rectificación: [`public-audit-finding-rectification-procedure.md`](public-audit-finding-rectification-procedure.md), sección «Límites técnicos (pendiente)» y paso 5 («Aplicación»).
- Documentación humana del procedimiento: `doc/rectificacion-de-hallazgos.md`.
- Normas 19 (infracciones acreditadas) y 32 (criterio del abogado) de `AGENTS.md`, y [`../legal-evidence-and-sanctions.md`](../legal-evidence-and-sanctions.md).

Naturaleza: esta spec describe una capacidad de **corrección de hechos ya publicados**. No es un mecanismo para retirar hallazgos acreditados por desacuerdo. El procedimiento de rectificación ya excluye esa vía; la capacidad técnica solo ejecuta una decisión tomada según ese procedimiento.

## 1. Situación actual (hechos verificados en la documentación)

- `public.ds_public_audit_reports` es inmutable: el trigger `ds_public_audit_reports_immutable` (migración 085, línea 29) ejecuta la función `ds_reject_report_mutation()`, que rechaza `UPDATE` y `DELETE`.
- No existe función para retirar, anotar ni reemitir un **informe** publicado.
- Existe una retirada distinta, sobre **evidencias**: `ds_withdraw_public_audit_evidence_v1` (migración 095) marca `withdrawn_at` en `public.ds_public_audit_evidence_retention` y registra el evento `withdrawn` en `ds_public_audit_evidence_retention_events`. No modifica el informe. Es el régimen LV5 de [`public-audit-evidence-retention-v1.md`](public-audit-evidence-retention-v1.md). Esta spec trata de informes, no de evidencias: en esta spec, `withdrawn` es una decisión sobre un informe, y `withdrawn_at` de la migración 095 es una marca sobre una evidencia. No deben confundirse.
- El informe público no muestra marca de rectificación ni enlace al procedimiento.
- La lectura pública filtra por `domains.opted_out_at IS NULL`, pero la aplicación no fija esa marca.
- `ds_purge_expired_reports` elimina informes con más de 90 días desde su finalización. Tras la purga no hay datos para reproducir el hallazgo original.
- El `catalogVersion` se elimina del informe publicado y solo queda en `run_json` (uso interno).

## 2. Alcance

Dentro de alcance (si se aprueba):

- Un **registro de decisiones de corrección** que vincula un informe publicado con una decisión del procedimiento (`withdrawn` o `annotated`), sin modificar la fila original del informe.
- Una **lectura pública** que, para un informe anotado o retirado, muestra la marca de corrección y su fecha.
- Una **función interna** (con auditoría) para registrar la decisión, que solo puede ejecutar el operador del procedimiento.
- El aviso público de revisión en la página de metodología ya previsto por el procedimiento, en la medida en que la marca lo necesite.

Fuera de alcance:

- Modificar, borrar o reescribir la fila de `ds_public_audit_reports` ni relajar el trigger `ds_public_audit_reports_immutable` o la función `ds_reject_report_mutation()`.
- Retirar hallazgos acreditados por desacuerdo con su calificación legal (procedimiento, sección «Causas que NO son motivo de rectificación»).
- Formularios públicos, buzones automatizados o servicios de terceros para recibir solicitudes.
- La administración de conservaciones y retiradas de evidencias (LV5, `ds_withdraw_public_audit_evidence_v1`), que se aplaza en `wanna-bes.md` y tiene su propia spec (`public-audit-evidence-retention-v1.md`).
- Cambios en `/app/`, en la auditoría privada y en la V1.
- Reemisión automática de informes nuevos. Se mantiene el procedimiento actual: un análisis nuevo genera un informe nuevo.

## 3. Propuesta de modelo (PROPUESTA, pendiente de aprobación)

Dado que la tabla de informes es inmutable, la corrección se guarda en una tabla aparte, append-only:

- `ds_public_audit_report_corrections`: `id`, `report_id` (referencia al informe), `kind` (`withdrawn` | `annotated`), `reason_code` (causa admitida del procedimiento: medición, falso positivo, cambio posterior, redacción), `decided_at`, `decided_by` (rol operador), `case_ref` (número de caso del registro interno, sin datos del solicitante), `replacement_report_id` (nullable, informe nuevo que sustituye, si existe).
- Sin `UPDATE` ni `DELETE`: un error se corrige con una fila nueva que referencie la anterior (`supersedes_id`), no editando la existente.
- Sin datos personales del solicitante en la base de datos. La constancia completa sigue siendo el documento interno del procedimiento (paso 6).

## 4. Comportamiento propuesto

- **Anotación (`annotated`)**: el informe sigue visible en el historial público con una marca «Revisado: corrección publicada el AAAA-MM-DD» y un enlace al procedimiento. El contenido del informe no cambia.
- **Retirada (`withdrawn`)**: el informe deja de aparecer en la lectura pública y en el historial. Se muestra, en la URL del dominio, un texto neutro de «informe retirado tras revisión» con la fecha. Pendiente de la decisión 3 (sección 9).
- **Sustitución**: si existe un informe nuevo corregido, la marca enlaza al informe sustituto. El informe anterior no se borra.
- **Lectura pública**: la consulta de historial y la de último informe deben aplicar la corrección vigente más reciente por informe (`supersedes_id`) sin romper el orden actual.
- **Dominio excluido** (`opted_out_at`): no se usa como mecanismo de corrección. Se mantiene fuera de alcance hasta resolver la decisión 4.

## 5. Límites y reglas

- Ninguna corrección altera el hecho medido ni la calificación legal de un hallazgo acreditado; solo registra la decisión del procedimiento.
- El texto público no usa vocabulario de la norma 19 («fallo», «señal», «riesgo», «susceptible de sanción») para describir la corrección, y no menciona cuantías, sanciones ni organismos.
- La marca no implica reconocimiento de infracción ni de su ausencia.
- La decisión se registra con el mismo proceso que el procedimiento (causa admitida y resultado de la reproducción). Sin reproducción registrada no hay corrección.
- Si los datos conservados ya fueron purgados (más de 90 días), la decisión solo puede basarse en una nueva captura registrada (paso 3 del procedimiento). Esta situación debe quedar visible en el registro.

## 6. Criterios de aceptación (para la futura implementación)

- CA1: la migración crea la tabla de correcciones; un intento de `UPDATE` o `DELETE` sobre ella falla con error de trigger (prueba de integración).
- CA2: el trigger `ds_public_audit_reports_immutable` y la función `ds_reject_report_mutation()` no cambian (comparación de definición en la migración).
- CA3: una corrección `annotated` muestra la marca en la lectura pública y no altera el cuerpo del informe (prueba de integración y de presentación).
- CA4: una corrección `withdrawn` excluye el informe de la lectura pública y del historial, pero conserva la fila (prueba de integración con PostgreSQL aislado: `pnpm ci:verify postgres`).
- CA5: una corrección que referencia un informe inexistente se rechaza.
- CA6: la función de registro requiere el rol operador y deja traza en auditoría; sin rol, no escribe.
- CA7: el recorrido completo (registro de corrección → lectura pública → presentación) se verifica en orden con evidencia por etapa (normas 21 a 23).
- CA8: `doc/` describe para personas cómo registrar una corrección y qué ve el público (solo tras la implementación, norma 6).

## 7. Pruebas previstas

- Unitarias del módulo de decisión de corrección (sin base de datos).
- Integración con PostgreSQL efímero y aislado para trigger, lectura y permisos.
- Presentación de la marca en el informe y en el historial (fixtures de cada tipo).
- Recorrido completo, sin etapas omitidas.

## 8. Dependencias

- Decisión del desarrollador sobre el modelo (sección 3) y el significado de `withdrawn` frente a `annotated`.
- Dictamen del abogado sobre el texto público y sobre si la retirada puede darse sin anotación.
- Relación con la purga de 90 días: sin esta decisión no se sabe qué evidencia queda para reproducir un caso.

## 9. Preguntas abiertas

Para el **desarrollador**:

1. ¿Qué capacidad se quiere primero: solo `annotated` (marca visible, el informe sigue) o también `withdrawn` (el informe deja de mostrarse)? Sin respuesta, la spec no decide.
2. ¿El modelo de tabla aparte con filas append-only (sección 3) es aceptable, o se prefiere otro mecanismo (por ejemplo, una vista)?
3. ¿Qué texto público ve el visitante al retirar un informe, y cuánto tiempo se mantiene la marca?
4. ¿Debe `opted_out_at` servir también para corregir, o es un mecanismo distinto que queda fuera de esta spec?
5. ¿Quién es el «operador del procedimiento» con rol para registrar decisiones (persona concreta o rol técnico)?
6. ¿Cómo se trata un informe corregido cuya evidencia ya se purgó (más de 90 días)? Propuesta: solo nueva captura registrada; a confirmar.
7. ¿Se registra el `case_ref` en la base de datos o solo en el documento interno? Propuesta: solo referencia, sin datos del solicitante.

Para el **abogado** (pendientes de dictamen, norma 19 y norma 32):

8. ¿Puede retirarse un informe publicado sin anotación, o la retirada exige siempre dejar constancia visible de que existió?
9. ¿Qué texto exacto debe usarse para la marca y para la retirada, sin vocabulario sancionador?
10. ¿El plazo de conservación del registro de corrección (distinto de los 90 días del informe) es admisible? Propuesta de partida: 12 meses desde el cierre, como en el procedimiento.
11. ¿Una corrección por «cambio posterior» debe mostrar la fecha de la captura original además de la de la corrección?

Estado de las preguntas: todas abiertas. Esta spec no las decide.
