# Borrado de informes públicos V2 anteriores al lote 11

Estado: script en el repositorio; **lo ejecuta una persona en el servidor**, después de desplegar el lote 11. Nada lo
programa ni lo lanza solo.

## Qué es «anterior al lote 11»

Se decide por un dato escrito en cada informe, no por fechas:

`report_json->>'policyVersion' = 'public-audit-published-report-v2'` y
`report_json->>'rubricVersion'` en `public-audit-rubric-v2` o `public-audit-rubric-v3`.

Desde el lote 11 (PR #487, `d0fd2e13`) el worker publica `public-audit-rubric-v4` (la nota única) en todos los informes
nuevos; antes escribía `v2` (y `v3` es la variante intermedia, sin nota única). La fecha de fusión no sirve: entre la
fusión y el despliegue se siguen generando informes con la forma antigua. Una versión de rúbrica que no esté en la lista
no se borra; se cuenta aparte (`unknown_rubric`).

## Límites

- Solo filas de `ds_public_audit_reports` que cumplan el criterio y los trabajos de `ds_public_audit_jobs` que apuntan a
  ellas (la clave ajena impide dejar el trabajo sin su informe).
- No toca informes V1, los análisis de dominio ni el área privada `/app/` (`ds_scan_runs` y sus tablas), la auditoría
  privada ni los sellos (`ds_report_badges`, certificaciones), ni `ds_domains`.
- **Registro de custodia:** un informe con filas en `ds_public_audit_evidence_retention` o en su registro de eventos
  (inmutable) **no se borra**, ni se modifica ese registro. Se cuenta como `custody_retained`. Lo mismo si hay una
  conservación registrada para su ejecución (`run_id`). Borrar esos informes exigiría una decisión sobre la custodia.

## Uso

`scripts/ops/purge-public-reports-pre-lote11.sh` cuenta y no escribe nada.
`scripts/ops/purge-public-reports-pre-lote11.sh --delete N` borra, donde `N` es el `deletable` que dio el recuento.

Variables (las de la copia diaria, `ops-backup-cifrado.md`): `DS_OPS_DB_NAME`, `DS_OPS_DB_USER`, y `DS_OPS_DB_CID` o
`DS_OPS_COMPOSE_PROJECT`; para borrar, además las de `db-backup-verify.sh`.

## Reglas

1. Sin argumentos solo cuenta. Cualquier otro argumento que no sea `--delete N` (entero) se rechaza.
2. Con `--delete N`, si `N` no coincide con `deletable` se aborta antes de copiar. Con `N=0` coincidente no hace nada.
3. Antes de borrar hace una copia cifrada y verificada con `db-backup-verify.sh`. Sin copia verificada no borra.
4. La copia se conserva como `pre-purge-<marca>.dump.enc` (con su manifiesto), porque la copia diaria siguiente retira
   la `db-*` verificada anterior. Se restaura con `db-backup-restore.sh`. `db-backup-purge.sh` la elimina a los 30 días.
5. El borrado es una sola transacción: bloquea las tablas implicadas, vuelve a contar, y si el número ya no es `N` no
   borra nada. Se ejecuta con el rol dueño de la tabla, el único al que el trigger de inmutabilidad permite borrar.
6. Salida: solo pares `clave=valor`, sin nombres de dominio ni contenido.
7. Códigos: `0` correcto · `2` uso o configuración · `3` consulta, copia o borrado fallidos · `4` recuento distinto.

## Criterios de aceptación

`bash scripts/ops/purge-public-reports-lab.sh` (PostgreSQL 19 en contenedor propio, con las migraciones reales) termina
con `fallos=0`: recuento sin cambios en la base; recuento erróneo sin copia ni borrado; copia fallida sin borrado;
borrado exacto conservando v4, v1, rúbrica desconocida, informes con custodia, análisis privados y sellos; copia
restaurable con los informes borrados; segunda ejecución sin nada que hacer.
`node --test scripts/ops/*.spec.mjs` pasa (la caducidad de `pre-purge-*` incluida).
