#!/usr/bin/env bash
# Ejecución diaria de la copia: localiza el contenedor de la BD por las etiquetas de Compose, hace la copia cifrada con
# verificación (db-backup-verify.sh) y aplica el plazo de conservación (db-backup-purge.sh: todas las copias de 30 días; la última
# verificada solo hasta 90 días si no hay otra más reciente). El resultado de la copia es el código de salida. Quita el aviso ALERT al conseguir una copia verificada.
# Variables: DS_OPS_COMPOSE_PROJECT, DS_OPS_DB_SERVICE (por defecto development-security-database), DS_OPS_DB_NAME,
#            DS_OPS_DB_USER, DS_OPS_DB_IMAGE, DS_OPS_BACKUP_DIR, DS_OPS_BACKUP_KEY_FILE, DS_OPS_RESTORE_TIMEOUT_S
HERE=$(cd "$(dirname "$0")" && pwd)
. "$HERE/lib-ops.sh"
ops_require_env DS_OPS_COMPOSE_PROJECT DS_OPS_BACKUP_DIR
service=${DS_OPS_DB_SERVICE:-development-security-database}
ids=$(docker ps -q --filter "label=com.docker.compose.project=$DS_OPS_COMPOSE_PROJECT" --filter "label=com.docker.compose.service=$service") \
  || ops_die "backup_run=failed reason=docker_ps" 3
[ "$(printf '%s\n' "$ids" | grep -c .)" -eq 1 ] || ops_die "backup_run=failed reason=database_container_not_unique" 3
export DS_OPS_DB_CID=$ids

# Antes de copiar, las revocaciones de sellos hechas por la API entran en el registro (vive fuera de la base).
if [ -n "${DS_OPS_SUPPRESSION_REGISTRY:-}" ]; then
  "$HERE/suppression-registry.sh" sync-badges || echo "backup_run=warning reason=badge_revocations_not_synced" >&2
fi
"$HERE/db-backup-verify.sh" backup
rc=$?
"$HERE/db-backup-purge.sh" || echo "backup_run=warning reason=purge_failed" >&2
if [ "$rc" -eq 0 ]; then rm -f -- "$DS_OPS_BACKUP_DIR/ALERT"; fi
exit "$rc"
