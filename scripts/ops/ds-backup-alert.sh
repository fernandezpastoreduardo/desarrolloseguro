#!/usr/bin/env bash
# Aviso de copia fallida (lo lanza systemd con OnFailure=). Escribe un registro de prioridad alta en el journal y deja
# el fichero ALERT en el directorio de copias con la hora y el motivo del último manifiesto. No envía correo: no hay
# canal configurado. Solo contiene códigos, nunca claves ni datos. Variables: DS_OPS_BACKUP_DIR.
HERE=$(cd "$(dirname "$0")" && pwd)
. "$HERE/lib-ops.sh"
ops_require_env DS_OPS_BACKUP_DIR
last=$(ls -1 "$DS_OPS_BACKUP_DIR"/db-*.manifest 2>/dev/null | sort | tail -n 1)
reason=unknown
[ -n "$last" ] && reason=$(sed -n 's/^reason=//p' "$last" | head -n 1)
msg="backup_alert=failed at=$(ops_utc_iso) reason=${reason:-unknown} manifest=$(basename "${last:-none}") $(ops_retention_exception_note "$DS_OPS_BACKUP_DIR")"
mkdir -p "$DS_OPS_BACKUP_DIR" && umask 077 && echo "$msg" > "$DS_OPS_BACKUP_DIR/ALERT"
if command -v logger >/dev/null 2>&1; then logger -p user.crit -t ds-backup "$msg"; fi
echo "$msg" >&2
