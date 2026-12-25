#!/usr/bin/env bash
# Estado de las copias: devuelve 0 si la copia verificada más reciente tiene como mucho OPS_BACKUP_MAX_AGE_HOURS horas,
# 1 si no hay ninguna verificada o es más antigua, 2 si falta la configuración. Solo lee manifiestos.
# Pensado para una comprobación externa (cron, monitor) además del aviso por fallo del propio servicio.
# Variables: DS_OPS_BACKUP_DIR. Salida: backup_status=ok|stale|none age_hours=N latest=<marca> [exception=active copy=<marca> expires=<fecha> days_left=N]
HERE=$(cd "$(dirname "$0")" && pwd)
. "$HERE/lib-ops.sh"
ops_require_env DS_OPS_BACKUP_DIR
latest=""
for m in "$DS_OPS_BACKUP_DIR"/db-*.manifest; do
  [ -f "$m" ] || continue
  grep -qx 'status=verified' "$m" || continue
  mk=$(basename "$m"); mk=${mk#db-}; mk=${mk%.manifest}
  [[ "$mk" =~ ^[0-9]{8}T[0-9]{6}Z$ ]] || continue
  if [ -z "$latest" ] || [[ "$mk" > "$latest" ]]; then latest=$mk; fi
done
if [ -z "$latest" ]; then echo "backup_status=none"; exit 1; fi
e=$(date -u -d "${latest:0:4}-${latest:4:2}-${latest:6:2}T${latest:9:2}:${latest:11:2}:${latest:13:2}Z" +%s) || ops_die "backup_status=failed reason=bad_timestamp" 2
age=$(( ( $(date -u +%s) - e ) / 3600 ))
if (( age > OPS_BACKUP_MAX_AGE_HOURS )); then echo "backup_status=stale age_hours=$age latest=$latest max_hours=$OPS_BACKUP_MAX_AGE_HOURS $(ops_retention_exception_note "$DS_OPS_BACKUP_DIR")"; exit 1; fi
echo "backup_status=ok age_hours=$age latest=$latest $(ops_retention_exception_note "$DS_OPS_BACKUP_DIR")"
