# Borrado de informes públicos anteriores a la Metodología V4

Estado: script en el repositorio; **lo ejecuta una persona en el servidor**. Nada lo programa ni lo lanza solo.
Decisión del usuario (2026-12-26): «informes de reglas anteriores» es **todo lo anterior a V4**, incluido `rubric-v4`.

## Orden obligatorio

1. Desplegar INT5C (migraciones 107 y 109, registro de supresiones) y preparar `DS_OPS_SUPPRESSION_REGISTRY`.
2. Desplegar V4 (publica `public-audit-rubric-v5`). Antes de V4 el worker sigue publicando `rubric-v4`.
3. Ejecutar `install-backup.sh --apply` desde la release que contenga este script.
4. Contar, revisar las cifras y borrar.

Sin las tablas de las migraciones 107 y 109 el script se niega (`schema_without_migrations_107_109`).

**Plazo real:** desde que INT5C está desplegado, la purga diaria convierte en resumen los informes de más de 90 días.
Un informe antiguo que ya sea resumen queda fuera de este borrado (apartado «Resúmenes»).

## Qué es «anterior a V4»

Por un dato escrito en cada informe, no por fechas:

- `policyVersion = public-audit-published-report-v1` (informes V1), o
- `policyVersion = public-audit-published-report-v2` y `rubricVersion` en `public-audit-rubric-v2`, `-v3` o `-v4`.

`rubric-v5` se conserva. Cualquier otra combinación no se borra y se cuenta como `unknown_rubric`.

## Qué no se borra

- **Custodia:** informes con filas en `ds_public_audit_evidence_retention` (por `report_id` o `run_id`, con
  conservación activa o levantada) o en su registro de eventos. No se borran ni se modifica el registro
  (`custody_retained`).
- **Rectificaciones:** informes rectificados y los publicados como versión posterior de una rectificación
  (`ds_public_audit_report_rectifications`, `report_id` o `new_report_id`). Se cuentan en `rectified_retained`
  (los que además tienen custodia solo cuentan como custodia).
- Análisis de dominio y área privada (`ds_scan_runs` y sus tablas), sellos, `ds_domains`, expedientes de conservación.

## Resúmenes: sin decidir, no se tocan

`ds_public_audit_report_summaries` guarda, tras 90 días y hasta 12 meses o hasta su sustitución, la nota, el código de
resumen y la huella de un informe cuyo detalle ya se borró. **Este script no borra ninguno** y los cuenta en
`summaries_not_touched`. No guardan la rúbrica: solo `methodology` (`current`/`previous`, según tengan `scoreV3`), que no
distingue V3 de V4. Los que existan hasta 90 días después de desplegar V4 son de informes anteriores a V4.
Borrarlos es una decisión pendiente del usuario (afecta a enlaces públicos que el dictamen 34 permite mantener).

Borrar el informe más reciente de un dominio puede dejar visible un resumen anterior si la purga diaria, que retira los
resúmenes sustituidos, no ha pasado desde que se publicó ese informe.

## Registro de supresiones

Cada informe borrado se anota como `public_report_deleted` (`ops-backup-cifrado.md`), de modo que restaurar cualquier
copia anterior lo vuelve a borrar. La anotación se hace después de confirmar la transacción. Si falla
(`reason=registry_failed`) o el proceso se corta tras borrar, `--register <pre-purge-….ids>` anota los de la lista que ya
no estén en la base.

## Deshacer (mientras viva la copia previa, menos de 30 días)

La restauración normal reaplica el registro y vuelve a borrar. Para recuperar los informes se restaura en una base nueva
con una copia del registro sin las entradas de ese borrado:

```
grep -vFf <pre-purge-….ids> /etc/ds-backup/suppressions.tsv > <registro-deshacer>   # modo 0600
DS_OPS_SUPPRESSION_REGISTRY=<registro-deshacer> db-backup-restore.sh <pre-purge-….dump.enc> <base_nueva>
```

Si después se pone en servicio esa base, hay que quitar también esas entradas del registro real. Las imágenes de
evidencia visual no están en las copias.

## Uso

- `purge-public-reports-pre-v4.sh` cuenta y no escribe nada.
- `purge-public-reports-pre-v4.sh --delete N` borra, donde `N` es el `deletable` del recuento.
- `purge-public-reports-pre-v4.sh --register <fichero.ids>` anota borrados ya hechos.

Variables (las de la copia diaria): `DS_OPS_DB_NAME`, `DS_OPS_DB_USER`, y `DS_OPS_DB_CID` o `DS_OPS_COMPOSE_PROJECT`;
para borrar, además las de `db-backup-verify.sh` y `DS_OPS_SUPPRESSION_REGISTRY`.

## Reglas

1. Sin argumentos solo cuenta. Cualquier otra forma se rechaza.
2. `--delete N` exige el registro de supresiones existente y con modo `0600`/`0400`. Si `N` no coincide con
   `deletable` se aborta antes de copiar. Con `N=0` coincidente no hace nada.
3. Antes de borrar hace una copia cifrada y verificada con `db-backup-verify.sh`. Sin copia verificada no borra.
4. La copia queda como `pre-purge-<marca>.dump.enc` con su manifiesto y la lista `.ids` (solo uuid).
   `db-backup-purge.sh` borra los tres al cumplir un día menos que el plazo de 30 días.
5. El borrado es una transacción: bloquea las tablas implicadas, recalcula la lista y, si no es exactamente la escrita en
   `.ids` con `N` informes, no borra nada. Usa el rol dueño de la tabla, el único que el trigger deja borrar.
6. Salida: solo pares `clave=valor`, sin nombres de dominio ni contenido.
7. Códigos: `0` correcto · `2` uso o configuración · `3` consulta, copia, borrado o anotación fallidos · `4` recuento
   distinto.

## Criterios de aceptación

`bash scripts/ops/purge-public-reports-lab.sh` (PostgreSQL 19 en contenedor propio, migraciones reales) termina con
`fallos=0`: recuento sin cambios; sin borrado con recuento erróneo, registro ausente o copia fallida; borrado exacto de
V1 y V2 con `rubric-v2/v3/v4` conservando v5, rúbrica desconocida, custodia y rectificados; una entrada de supresión por
borrado; restaurar con el registro no resucita nada y sin esas entradas lo recupera todo; `--register` solo anota lo
ausente; resúmenes y demás tablas intactos. `node --test scripts/ops/*.spec.mjs` pasa.
