# Retención de informes públicos con trabajo asociado v1 (RET1)

> Estado: recorte de R1 para desplegarlo antes que el resto (rama `mac/int5b`). Solo corrige el fallo de la purga:
> `ds_purge_expired_reports` y `ds_purge_inactive_public_reports` no pueden borrar informes publicados por un trabajo
> V2. La migración 106 es el mismo fichero, byte a byte, que la 106 de `mac/int5b`. El régimen posterior (resumen tras
> 90 días y expediente por conservación, migraciones 107 y 110) no forma parte de este recorte. Al integrar `mac/int5b`
> debe prevalecer su versión de este documento.

## Hallazgo

- `ds_public_audit_jobs.report_id` referencia `ds_public_audit_reports(id)` con la FK
  `ds_public_audit_jobs_report_id_fkey` sin acción de borrado (`NO ACTION`).
- Las tablas `ds_public_audit_evidence_retention` y `ds_public_audit_evidence_retention_events` también referencian
  el informe.
- Al borrar un informe referenciado, la FK impide el `DELETE`. La llamada a la purga es una única transacción, así que
  el error revierte también lo ya borrado de `ds_scan_runs`, `ds_check_results` y `ds_scan_metrics`: no se purga nada.

## Decisiones

1. **El trabajo conserva su fila.** La FK pasa a `ON DELETE SET NULL`. El trabajo mantiene estado, fechas, código de
   error y categoría de fallo; solo pierde la referencia `report_id`.
2. **Ante un registro de custodia se conserva el informe.** Las dos purgas excluyen los informes citados por el
   registro de retención por evidencia o por sus eventos, en lugar de fallar en bloque. Los eventos son inmutables y el
   registro tiene restricciones de coherencia: no se desvinculan ni se borran.
3. **Informes no vencidos intactos.** Ninguna purga toca informes posteriores a su corte.
4. **Migración repetible.** `106_public_audit_report_retention.sql` usa `DROP CONSTRAINT IF EXISTS` y
   `CREATE OR REPLACE`. Depende solo de las migraciones 085, 086 y 095.
5. **API.** El snapshot del trabajo V2 admite un trabajo terminal sin informe (informe retirado por retención).
6. **La inactividad de 30 días no borra informes publicados.** La política promete 90 días con el enlace disponible y
   la regla de 30 días no figura en ningún texto publicado. `ds_purge_inactive_public_reports` deja de borrar
   `ds_public_audit_reports`; solo la purga de 90 días los borra. Los registros de análisis antiguos
   (`domain-v1` a `domain-v3`, con sus métricas, checks y trabajos) siguen como estaban.
   Migración `115_public_audit_inactivity_keeps_reports`: solo sustituye la función si la definición vigente todavía borra informes, así
   que no pisa la de la 107 de `mac/int5b` (que ya no los borra) en ningún orden de aplicación. Revertir el
   commit no restaura la función en una base ya migrada: hace falta otra migración.
7. **La inactividad de 30 días tampoco borra los informes antiguos de dominio** (`domain-v1` a `domain-v3`), que
   también tienen enlace público. Solo la purga de 90 días los borra (ejecuciones, checks y métricas). Sustituye
   a lo dicho en la decisión 6 sobre ellos. Migración `116_public_audit_inactivity_keeps_domain_reports`:
   - `ds_purge_orphan_public_scan_jobs` borra los trabajos completados `on_demand` de esos perfiles cuya ejecución
     ya borró la purga de 90 días, para que no queden indefinidamente con su URL. El planificador llama a esta.
   - `ds_purge_inactive_public_reports` queda como alias de la anterior. La 107 de `mac/int5b` vuelve a definirla
     borrando ejecuciones si se aplica después; por eso el planificador y el permiso usan el nombre nuevo. Al
     integrar `mac/int5b` hay que conservar ese nombre en ambos.

## Criterios de aceptación (PostgreSQL 19 efímero)

1. Informe de 100 días con trabajo asociado: la purga de 90 días lo borra, el trabajo sigue con el mismo estado y
   fechas y `report_id` nulo, y la llamada no falla.
2. Informe de 100 días sin trabajo: se borra.
3. Informe de 10 días con trabajo: no se toca.
4. Informe de 100 días citado por el registro de evidencia, o solo por sus eventos: no se borra ni provoca error; los
   demás informes vencidos sí se purgan.
8. A los 31 días, un informe de dominio `on_demand` sigue entero; a los 100 lo borra la purga de 90 días y después
   se borra su trabajo.
5. La purga de inactividad (30 días, dominios `on_demand`) no borra ningún informe publicado ni su referencia en el
   trabajo; la purga de 90 días ejecutada después sigue borrando el vencido y conserva el de 45 días.
6. La migración 106 se aplica dos veces sin error.
7. La API acepta un trabajo `complete` o `incomplete` sin informe y sigue rechazando un informe en otro estado.

## Pendiente

- **Informes conservados por custodia.** Siguen retenidos más de 90 días mientras exista el registro. Es un asunto
  jurídico y de conservación, no resuelto en este recorte (en `mac/int5b` lo trata la migración 107).
- **Web.** El lector de trabajos de la web (`public-audit-v2-admission-api.ts`) sigue exigiendo informe en un trabajo
  `complete` o `incomplete`: al volver a la página de un trabajo cuyo informe se purgó, rechaza la respuesta. El texto
  a mostrar es una decisión de producto. Tampoco está resuelto en `mac/int5b`.

## Aviso del ciclo del planificador

El aviso `retention_cycle_completed` lleva `affectedCount` acotado a 1000. Un ciclo que afecta a más filas termina bien y
el planificador sigue: `affectedCount: 1000` significa «1000 o más». Antes, el aviso rechazaba la cifra y el proceso
salía con `retention_scheduler_failed` después de haber purgado.

Criterio de aceptación (PostgreSQL 19 efímero): con 1001 informes vencidos, un ciclo los borra, emite
`retention_cycle_completed` con `affectedCount: 1000` y no emite `retention_scheduler_failed`.
