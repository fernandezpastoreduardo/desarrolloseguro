# Retención de informes públicos con trabajo asociado v1 (R1)

> Estado: migraciones 103 (trabajo conserva su fila; API; planificador) y 105 (dictamen 34 y decisión del desarrollador
> de 2026-12-24: resumen con huella, sustitución y plazo de 12 meses). La 104 la toma nodo/HN, no R1. Texto literal del
> dictamen: [`legal-dictamen-34.md`](legal-dictamen-34.md), sección A1.

## Régimen vigente (dictamen 34, A1; decisión del desarrollador)

- **Informe público:** 12 meses desde su publicación o hasta su sustitución, lo que ocurra primero.
- **Evidencia técnica detallada:** 90 días desde la publicación. Pasados 90 días se elimina el informe completo (`report_json`).
- **Tras 90 días** queda un **resumen con huella** (ver «Resumen y huella»). No queda evidencia personal ni cruda.
- **Reclamación, investigación o legal hold:** conservación excepcional, limitada al expediente afectado. Un hold activo
  sobre el registro de evidencias de 095 bloquea la eliminación del informe y de su resumen.
- Queda sin vigor «los informes con evidencia publicada no se purgan» (regla de la migración 104 de la rama anterior, sustituida).

## Hallazgo reproducido (antes de la 103)

- `ds_public_audit_jobs.report_id` referencia `ds_public_audit_reports(id)` con una FK sin acción de borrado: impedía
  borrar informes publicados por un trabajo; la purga es una sola sentencia y fallaba entera.
- El planificador notificaba un único `retention_cycle_failed`, sin etapa.

## Decisiones implementadas

1. **El trabajo conserva su fila (103).** FK `ON DELETE SET NULL`; el trabajo conserva estado, fechas, código y categoría.
2. **El registro de evidencias sobrevive al informe (rama anterior, mantenido).** Sin FK al informe. Solo identificadores,
   clase, fechas, retirada, conservación y eventos; no contiene evidencia personal.
3. **Resumen con huella al purgar el detalle (105).** Al eliminar el informe a los 90 días se inserta una fila en
   `ds_public_audit_report_summaries`. Se inserta solo si el informe no está sustituido y no tiene hold activo.
4. **Sustitución (105).** Un informe queda sustituido cuando existe otro informe o resumen del mismo `hostname` con
   `completed_at` posterior. Un informe sustituido no tiene resumen; si el resumen ya existía, se elimina en la siguiente
   purga. No depende de la renovación de sello o ficha.
5. **Plazo de 12 meses (105).** Un resumen se elimina cuando `completed_at` es anterior a `now() - 12 meses`, salvo hold.
6. **Hold (105).** Un hold activo sobre el `report_id` impide eliminar el informe (si está en la purga) y su resumen.
7. **Diagnóstico por etapa (103).** `retention_reports_purge_failed`, `retention_inactive_purge_failed`,
   `retention_failure_category_purge_failed`. Cada etapa corre aunque otra falle.
8. **Lectura tras 90 días (API y web sin cambios).** El informe completo ya no existe; la lectura del identificador
   devuelve «no encontrado», como hoy. El resumen no se sirve al público todavía (ver «Sin decidir»). Por eso no hay
   parsers nuevos que puedan romperse. Orden de despliegue: migración 105 antes del planificador nuevo; no hace falta
   desplegar API ni web con esta versión.

## Resumen y huella

- **Tabla:** `ds_public_audit_report_summaries(report_id uuid PK, hostname text, profile_version text, status text,
  completed_at timestamptz, score_value integer NULL, report_sha256 text, summarized_at timestamptz)`.
- **Contenido del resumen:** identificador del informe, dominio, versión de perfil, estado (`complete` o `incomplete`),
  fecha de finalización, valor de puntuación (o NULL) y huella. No contiene `report_json`, hallazgos, evidencias ni capturas.
- **Huella (`report_sha256`):** `encode(sha256(convert_to(report_json::text, 'UTF8')), 'hex')` sobre el `jsonb` almacenado
  justo antes de eliminar el informe. Mismo formato que la huella de `ds_public_audit_report_rectifications` (nodo/W4,
  migración 101: `^[0-9a-f]{64}$`); no se duplica la tabla de rectificaciones.
- **Inmutabilidad:** la tabla de resúmenes rechaza `UPDATE`; `DELETE` solo lo ejecuta el propietario del esquema (mismo
  patrón que `ds_reject_report_mutation`).

## Sin decidir (no implementado)

- **Si el resumen se sirve públicamente.** Requiere un contrato nuevo de API y web con parsers estrictos. Hoy no se sirve.
- **Qué más entra en el resumen.** Códigos de hallazgos y su estado, la explicación resumida que el dictamen menciona
  («puede»), el `summaryCode`. Sin decidir.
- **Algoritmo y canonización de la huella.** La huella usa el texto `jsonb` de PostgreSQL. Una huella calculada en la
  aplicación sobre JSON canónico daría otro valor; no se mezclan. Sin decidir.
- **Frase de la política.** El plazo de 12 meses y la frase publicada están en `textos-a-comprobar-por-el-abogado.md`
  como no aprobados literalmente.
- **Renovación documentada para sello o ficha.** El dictamen permite una nueva versión o renovación documentada. No hay
  flujo de renovación en la base de datos. Sin decidir.
- **Retirada pública de una versión sustituida antes de 90 días.** Hoy el informe anterior sigue siendo legible hasta sus
  90 días. Sin decidir.
- **Efecto en checks, métricas y runs.** Las purgas siguen borrando `ds_scan_runs`, `ds_check_results` y
  `ds_scan_metrics` sin relación con un hold. Relacionado con el hueco 2 de `nodo/LH1`. Sin decidir.
- **Holds de `nodo/LH1`.** Mecanismo único propuesto (`ds_legal_holds`), no integrado. Sin decidir.
- **Purga por inactividad (30 días).** No crea resumen; el dictamen no la regula. Sin decidir.
- **Pregunta 11 de LH1** (evidencia TLS a 95 días con hold colocado hoy). Sin decidir.

## Migraciones

- **103** (`103_public_audit_report_retention.sql`): FK de trabajos `ON DELETE SET NULL`.
- **104** de nodo/HN (`104_public_audit_reserved_hostname_suffixes.sql`): no es de R1; debe quedar antes de la 105 en
  `run-migrations.ts`.
- **105** (`105_public_audit_report_retention_hold.sql`): quita las FK del registro de evidencias; añade el resumen con
  huella y su inmutabilidad; sustituye las purgas (resumen, sustitución, 12 meses, hold).

Todas repetibles. Dependen de 085, 086 y 095.

## Criterios de aceptación (PostgreSQL 19 efímero)

1. Informe de 100 días con trabajo: se elimina; el trabajo conserva estado y fechas con `report_id` nulo; la llamada no falla.
2. Informe de 100 días: se crea su resumen con la huella del `report_json` previo a la eliminación; el resumen no tiene columna `report_json`.
3. Informe de 100 días sustituido por un informe posterior del mismo dominio: no se crea resumen.
4. Informe de 400 días: se elimina y su resumen no queda (plazo de 12 meses).
5. Informe de 100 días con hold activo: no se elimina y no se crea resumen.
6. Informe de 10 días: no se toca.
7. La tabla de resúmenes rechaza `UPDATE`.
8. Las migraciones 103 y 105 se aplican dos veces sin error.
9. El planificador notifica la etapa fallida y ejecuta las demás.

## Límites

- Ningún informe publicado cambia de contenido. Solo se eliminan filas y se insertan resúmenes.
- Los textos legales los fija el abogado. La frase de la política publicada es provisional (ver `textos-a-comprobar`).
- `doc/` no se ha actualizado en esta iteración.
