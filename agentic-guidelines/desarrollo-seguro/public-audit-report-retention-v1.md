# Retención de informes públicos con trabajo asociado v1 (R1)

> Estado: propuesta para integrar primero (migración 103). Corrige un incumplimiento de la purga en
> producción: `ds_purge_expired_reports` y `ds_purge_inactive_public_reports` no podían borrar informes
> publicados por un trabajo V2.

## Hallazgo reproducido

- `ds_public_audit_jobs.report_id` referencia `ds_public_audit_reports(id)` con la FK
  `ds_public_audit_jobs_report_id_fkey` sin acción de borrado (`NO ACTION`).
- `ds_public_audit_reports` es inmutable por trigger (`ds_reject_report_mutation`), que solo deja borrar al
  propietario de la tabla dentro de las funciones `SECURITY DEFINER`.
- Al borrar un informe enlazado, la FK impide el `DELETE`. Como la purga es una única sentencia y por tanto
  una única transacción, el error revierte también las filas de `ds_scan_runs`, `ds_check_results` y
  `ds_scan_metrics` que la misma llamada ya había borrado. Resultado: la llamada no purga nada y el
  planificador registra un fallo genérico.
- El planificador (`retention-scheduler.ts`) ejecuta la purga de 90 días y la de inactividad de 30 días en
  pasos independientes, pero notifica un único `retention_cycle_failed` sin indicar la etapa.

## Decisiones

1. **El trabajo conserva su fila.** La FK pasa a `ON DELETE SET NULL`. Al borrar el informe, el trabajo
   mantiene estado, fechas, código de error y categoría de fallo; solo pierde la referencia `report_id`.
   Es la mínima pérdida: no se borra historial de trabajos ni se cambia su estado. El trabajo `complete` sin
   informe deja de poder abrir el informe, lo cual es el efecto esperado de la purga.
2. **Las evidencias publicadas no se purgan con el informe.** Las tablas
   `ds_public_audit_evidence_retention` y `ds_public_audit_evidence_retention_events` referencian el informe.
   La tabla de eventos es inmutable y la de retención tiene restricciones de coherencia, así que no pueden
   desvincularse sin perder el registro legal (clase, fecha de publicación, retiradas, conservaciones). Por
   eso ambas funciones de purga excluyen los informes con registro de evidencia, en lugar de fallar en bloque.
   Plazo: un informe con evidencia publicada queda fuera de la purga de 90 días mientras exista ese registro.
   Esta excepción se declara aquí y en el aviso legal; es una decisión de conservación, no de producto.
   Opciones descartadas: borrar el registro de evidencias (pérdida legal) o anular sus referencias (rompe las
   restricciones y la inmutabilidad del registro de eventos).
3. **Informes no vencidos intactos.** Ninguna de las dos purgas toca informes con `completed_at` igual o
   posterior a su corte.
4. **Migración repetible.** `103_public_audit_report_retention.sql` usa `DROP CONSTRAINT IF EXISTS` y
   `CREATE OR REPLACE`. Depende solo de las migraciones 085, 086 y 095 y no de 100, 101 ni 102.
5. **Diagnóstico por etapa.** El planificador notifica un código seguro por cada etapa que falle:
   `retention_reports_purge_failed`, `retention_inactive_purge_failed`,
   `retention_failure_category_purge_failed`. Sigue ejecutando las etapas restantes. No se incluyen mensajes
   ni detalles de la base de datos.

## Migración 103

- `ALTER TABLE ds_public_audit_jobs` con la FK `ON DELETE SET NULL` (sustituye a la anterior).
- `CREATE OR REPLACE` de `ds_purge_expired_reports(timestamptz)` y `ds_purge_inactive_public_reports(timestamptz)`
  con la misma firma, cortes y ventanas (90 y 30 días), más la exclusión de informes con registro de evidencia.
- Los privilegios se conservan (`REVOKE ... FROM PUBLIC` repetido por seguridad).

## Criterios de aceptación (PostgreSQL 19 efímero)

1. Informe de 100 días con trabajo asociado: la purga de 90 días lo borra, el trabajo sigue existiendo con
   el mismo estado y fechas y `report_id` nulo, y la llamada no falla.
2. Informe de 100 días sin trabajo: se borra y la purga devuelve el número correcto de filas.
3. Informe de 10 días con trabajo: no se toca.
4. Informe de 100 días con registro de evidencia publicada: no se borra ni provoca error en la llamada; los
   demás informes vencidos sí se purgan.
5. La purga de inactividad (30 días, dominios `on_demand`) cumple 1, 2 y 4 con sus propios cortes.
6. La migración 103 se aplica dos veces sin error y sobre `main` sin las migraciones 100 a 102.
7. El planificador notifica la etapa que falla con su código seguro y ejecuta las demás etapas.

## Límites

- No se modifica ningún informe publicado ni su contenido; el trigger de inmutabilidad sigue vigente.
- Los informes con evidencia publicada siguen retenidos más allá de 90 días hasta que exista una regla de
  retención de esas evidencias. Es un asunto jurídico: se registra en `wanna-bes.md` como pendiente.
- El trabajo pasa a `report_id` nulo. El snapshot de la API (`public-audit-v2-job-snapshot.ts`) aceptaba solo
  trabajos terminales con informe; ahora admite un terminal sin informe, que es un informe retirado por retención.
  La web no abre el informe en ese caso (`progress-page.tsx`, `openReport` nulo) y no muestra un texto propio: el
  mensaje «informe retirado por retención» queda pendiente de decisión de producto.
