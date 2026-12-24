# Retención de informes públicos con trabajo asociado v1 (R1)

> Estado: migraciones 103 (trabajo conserva su fila; API; planificador) y 105 (dictamen 34: sin exclusión por evidencia
> publicada; bloqueo solo por hold activo; registro de evidencias sin FK al informe). Texto literal del dictamen:
> [`legal-dictamen-34.md`](legal-dictamen-34.md), sección A1.

## Dictamen 34, A1 (prevalece sobre la versión anterior de esta spec)

- Informe público: mientras esté publicado, con un **plazo máximo que fija DesarrolloSeguro**. El abogado recomienda
  12 meses desde su publicación o hasta que sea sustituido, lo que ocurra antes.
- Evidencia técnica detallada: **90 días**.
- Después de ese plazo, el informe puede conservar una explicación resumida, fecha, resultado y hash, pero **no** la
  evidencia personal o cruda.
- Reclamación, investigación o legal hold: conservación excepcional, **limitada al expediente afectado**.
- Queda sin vigor la regla anterior «los informes con evidencia publicada no se purgan». Un informe con evidencia
  publicada se purga como cualquier otro, salvo que tenga un hold activo sobre ese expediente.

## Hallazgo reproducido (antes de la 103)

- `ds_public_audit_jobs.report_id` referencia `ds_public_audit_reports(id)` con la FK
  `ds_public_audit_jobs_report_id_fkey` sin acción de borrado.
- `ds_public_audit_reports` es inmutable por trigger (`ds_reject_report_mutation`), que solo deja borrar al propietario
  de la tabla dentro de funciones `SECURITY DEFINER`.
- Al borrar un informe enlazado, la FK impide el `DELETE`. La purga es una sola sentencia, así que el error revierte
  también las filas de `ds_scan_runs`, `ds_check_results` y `ds_scan_metrics` que la llamada ya había borrado.
- El planificador notificaba un único `retention_cycle_failed`, sin etapa.

## Decisiones implementadas

1. **El trabajo conserva su fila (103).** La FK es `ON DELETE SET NULL`. Al borrar el informe, el trabajo conserva estado,
   fechas, código y categoría; pierde solo `report_id`.
2. **El registro de evidencias sobrevive al informe (105).** Las FK de `ds_public_audit_evidence_retention.report_id` y de
   `ds_public_audit_evidence_retention_events.report_id` se eliminan; la columna guarda el identificador sin referenciarlo.
   Motivo: el registro (clase, fechas de publicación, retirada y conservación, eventos) no contiene evidencia personal
   y el dictamen lo mantiene tras el borrado del informe. Sin este cambio, el borrado del informe fallaría. La tabla de
   eventos sigue siendo inmutable; esta migración no la modifica.
3. **Un hold activo bloquea la purga de ese informe (105).** Las dos purgas excluyen un informe si existe una fila de
   `ds_public_audit_evidence_retention` con su `report_id` y `hold_status = 'active'`. Afecta solo al expediente con hold.
   Un hold levantado no bloquea. Un hold sin informe (evidencia no publicada) no afecta a las purgas de informes.
4. **Sin exclusión por evidencia publicada (105).** Un informe con evidencia publicada y sin hold activo se purga a los 90
   días como cualquier otro.
5. **Informes no vencidos intactos.** Los cortes y ventanas (90 y 30 días) no cambian.
6. **Diagnóstico por etapa (103).** `retention_reports_purge_failed`, `retention_inactive_purge_failed` y
   `retention_failure_category_purge_failed`. Cada etapa corre aunque otra falle; sin detalles de la base de datos.
7. **API (103).** Un trabajo terminal sin informe es un informe retirado por retención; la web no abre el informe y no
   muestra texto propio.

## Por qué el borrado completo a 90 días cumple A1

El dictamen dice «puede conservar» un resumen tras los 90 días; no lo exige. El borrado de la fila completa a los 90 días
elimina la evidencia detallada en ese plazo y queda dentro del máximo de 12 meses. No conserva resumen: ver «Sin decidir».

## Sin decidir (no implementado; cada punto necesita decisión del desarrollador o del abogado)

- **Plazo máximo del informe público.** Hoy es 90 días (purga completa). El dictamen permite fijar cualquier máximo hasta
  12 meses. Elegir entre mantener 90 días o un máximo mayor con resumen cambia el esquema. Pendiente.
- **Resumen tras 90 días.** El dictamen lo permite (no lo exige). Si se quiere, hace falta una tabla o columna de resumen
  con hash y resultado, y el formato del hash (algoritmo y qué se hashea). Pendiente.
- **Sustitución de informes.** El plazo de 12 meses corre «hasta sustitución» si ocurre antes. No hay mecanismo de
  sustitución en la base de datos. Pendiente.
- **Efecto en checks, métricas y runs.** Las purgas siguen borrando `ds_scan_runs`, `ds_check_results` y `ds_scan_metrics`
  sin relación con un hold. El dictamen limita el hold al expediente afectado, pero no define qué runs pertenecen a qué
  expediente. Pendiente; relacionado con el hueco 2 de `nodo/LH1`.
- **Holds de `nodo/LH1`.** LH1 propone un mecanismo único (`ds_legal_holds`, `ds_legal_hold_blocks_v1`) que sustituiría
  las purgas y no migraría los holds de 095. Está en otra rama sin integrar; su integración reemplazará estas funciones
  y obligará a fijar el orden de migraciones. Pendiente.
- **Pregunta 11 de LH1** (evidencia TLS a 95 días con hold colocado hoy). Pendiente.
- **Hash y resultado en el registro de evidencias.** La tabla no tiene esas columnas. Pendiente, ligado al resumen.

## Migraciones

- **103** (`103_public_audit_report_retention.sql`): FK de trabajos `ON DELETE SET NULL`; purgas con exclusión de informes
  con registro de evidencia (regla sustituida por la 105).
- **105** (`105_public_audit_report_retention_hold.sql`): elimina las FK de `report_id` en el registro de evidencias y sus
  eventos; sustituye las purgas: sin exclusión por evidencia, con bloqueo solo por hold activo.

Ambas son repetibles. Dependen de 085, 086 y 095; no de 100, 101 ni 102.

## Criterios de aceptación (PostgreSQL 19 efímero)

1. Informe de 100 días con trabajo asociado: se borra; el trabajo conserva estado y fechas con `report_id` nulo; la
   llamada no falla.
2. Informe de 100 días sin trabajo: se borra y la purga devuelve el recuento correcto.
3. Informe de 10 días con trabajo: no se toca.
4. Informe de 100 días con evidencia publicada y sin hold: se borra; el registro de evidencias y sus eventos permanecen
   con el identificador del informe, sin FK.
5. Informe de 100 días con evidencia publicada y hold activo: no se borra y la llamada no falla; los demás vencidos sí.
6. Informe de 100 días con hold levantado: se borra.
7. La purga de inactividad (30 días, `on_demand`) cumple 1, 2, 5 y 6 con su propio corte.
8. Las migraciones 103 y 105 se aplican dos veces sin error y sobre `main` sin 100 a 102.
9. El planificador notifica la etapa fallida con su código seguro y ejecuta las demás.

## Límites

- Ningún informe publicado cambia de contenido; el trigger de inmutabilidad sigue vigente. Solo se borran filas.
- Los textos legales (`legal-privacy-notice-and-policy.md`) no se han modificado: los fija el abogado.
- `doc/` no se ha actualizado en esta iteración.
