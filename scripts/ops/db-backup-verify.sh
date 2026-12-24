#!/usr/bin/env bash
# Backup de la BD con verificación: volcado (formato custom) y restauración en un contenedor temporal propio.
# Solo se marca «verified» si la restauración coincide en esquema (hash de pg_dump --schema-only) y en el recuento
# de filas de cada tabla de usuario. El contenedor temporal se crea sin red, sin volúmenes y se retira al salir.
# Uso: db-backup-verify.sh backup
# Variables: DS_OPS_DB_CID, DS_OPS_DB_NAME, DS_OPS_DB_USER, DS_OPS_DB_IMAGE, DS_OPS_BACKUP_DIR, DS_OPS_RESTORE_TIMEOUT_S
# Salida: rutas y hashes. Nunca contraseñas ni contenido de datos.
# Códigos: 0 verificado · 2 uso o configuración · 3 backup o verificación fallida (no se marca verified)
set -o pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
. "$HERE/lib-ops.sh"

[ "${1:-}" = backup ] || ops_die "uso: db-backup-verify.sh backup" 2
ops_require_env DS_OPS_DB_CID DS_OPS_DB_NAME DS_OPS_DB_USER DS_OPS_DB_IMAGE DS_OPS_BACKUP_DIR DS_OPS_RESTORE_TIMEOUT_S
[[ "$DS_OPS_RESTORE_TIMEOUT_S" =~ ^[0-9]+$ ]] || ops_die "ops_config=invalid var=DS_OPS_RESTORE_TIMEOUT_S" 2

umask 077
mkdir -p "$DS_OPS_BACKUP_DIR" && chmod 700 "$DS_OPS_BACKUP_DIR" || ops_die "backup_verify=failed reason=backup_dir" 3
ts=$(date -u +%Y%m%dT%H%M%SZ)
DUMP="$DS_OPS_BACKUP_DIR/db-$ts.dump"
MAN="$DS_OPS_BACKUP_DIR/db-$ts.manifest"
RESTORE="ds-ops-restore-$ts-$$"
COUNTS_SQL="select table_schema||'.'||table_name||'|'||(xpath('/row/c/text()', query_to_xml(format('select count(*) as c from %I.%I', table_schema, table_name), false, true, '')))[1]::text from information_schema.tables where table_type='BASE TABLE' and table_schema not in ('pg_catalog','information_schema') order by 1"

cleanup() {
  # Solo el contenedor temporal que este script creó.
  docker rm -f "$RESTORE" >/dev/null 2>&1 || echo "backup_verify=warning reason=restore_container_not_removed name=$RESTORE"
}
trap cleanup EXIT

write_manifest() { # $1 = status, $2 = motivo
  # Los campos opcionales van en if: un `[ ... ] && echo` falso dejaría el grupo con estado 1 y el `mv` no
  # llegaría a ejecutarse (la copia fallida no dejaría manifiesto).
  {
    echo "status=$1"
    if [ -n "${2:-}" ]; then echo "reason=$2"; fi
    echo "created_utc=$(ops_utc_iso)"
    echo "dump_file=$(basename "$DUMP")"
    if [ -f "$DUMP" ]; then echo "dump_sha256=$(ops_sha256 "$DUMP")"; fi
    if [ -n "${SCHEMA_HASH:-}" ]; then echo "schema_sha256=$SCHEMA_HASH"; fi
    if [ -n "${COUNTS_HASH:-}" ]; then echo "counts_sha256=$COUNTS_HASH"; fi
    if [ -n "${TABLES:-}" ]; then echo "tables=$TABLES"; fi
  } > "$MAN.tmp" && mv -f "$MAN.tmp" "$MAN"
}

fail() { # $1 = motivo
  write_manifest failed "$1"
  echo "backup_verify=failed reason=$1"
  exit 3
}

# 1. Volcado del origen.
docker exec "$DS_OPS_DB_CID" pg_dump --format=custom --no-owner -h /run/postgresql -U "$DS_OPS_DB_USER" -d "$DS_OPS_DB_NAME" > "$DUMP.partial" \
  || { rm -f "$DUMP.partial"; fail dump_failed; }
mv -f "$DUMP.partial" "$DUMP" || fail dump_failed

# 2. Contenedor temporal propio: sin red, sin volúmenes, autenticación de prueba solo dentro de él.
docker run -d --name "$RESTORE" --network none --label ds-ops=restore-test \
  -e POSTGRES_HOST_AUTH_METHOD=trust "$DS_OPS_DB_IMAGE" >/dev/null || fail restore_container_failed

# Listo = el entrypoint oficial ha terminado initdb («init process complete», el servidor definitivo arranca
# después) y el servidor responde. pg_isready solo no basta: responde también desde el servidor temporal de initdb.
deadline=$(( $(date +%s) + DS_OPS_RESTORE_TIMEOUT_S ))
until [ "$(docker logs "$RESTORE" 2>&1 | grep -c 'init process complete')" -ge 1 ] \
  && docker exec "$RESTORE" pg_isready -h /var/run/postgresql -U postgres >/dev/null 2>&1; do
  (( $(date +%s) < deadline )) || fail restore_not_ready
  sleep 1
done

# 3. Restauración del volcado en el temporal.
docker cp "$DUMP" "$RESTORE:/tmp/restore.dump" >/dev/null || fail restore_copy_failed
docker exec "$RESTORE" pg_restore --no-owner -U postgres -d postgres /tmp/restore.dump >/dev/null 2>&1 || fail restore_failed

# 4. Comparación: esquema y recuento de filas por tabla de usuario.
# Esquema comparable. pg_dump escribe un token \restrict/\unrestrict distinto en cada volcado (dos volcados del mismo
# origen no coinciden) y la restauración con --no-owner cambia el dueño (ds_bootstrap → postgres). Se quitan los tokens
# y se neutralizan los nombres de rol; la estructura (tablas, columnas, índices, restricciones) sí se compara.
schema_norm() {
  sed -E -e '/^\\(un)?restrict /d' -e 's/OWNER TO [A-Za-z0-9_]+;/OWNER TO <rol>;/' -e 's/Owner: [A-Za-z0-9_]+$/Owner: <rol>/'
}
src_schema=$(docker exec "$DS_OPS_DB_CID" pg_dump --schema-only -h /run/postgresql -U "$DS_OPS_DB_USER" -d "$DS_OPS_DB_NAME" | schema_norm | sha256sum | cut -d' ' -f1) \
  || fail source_schema_failed
dst_schema=$(docker exec "$RESTORE" pg_dump --schema-only -h /var/run/postgresql -U postgres -d postgres | schema_norm | sha256sum | cut -d' ' -f1) \
  || fail restored_schema_failed
src_counts=$(docker exec "$DS_OPS_DB_CID" psql -X -A -t -h /run/postgresql -U "$DS_OPS_DB_USER" -d "$DS_OPS_DB_NAME" -c "$COUNTS_SQL") \
  || fail source_counts_failed
dst_counts=$(docker exec "$RESTORE" psql -X -A -t -h /var/run/postgresql -U postgres -d postgres -c "$COUNTS_SQL") \
  || fail restored_counts_failed

[ -n "$src_counts" ] || fail no_tables_in_source
TABLES=$(printf '%s\n' "$src_counts" | grep -c .)
SCHEMA_HASH="$src_schema"
COUNTS_HASH=$(printf '%s\n' "$src_counts" | sha256sum | cut -d' ' -f1)

[ "$src_schema" = "$dst_schema" ] || fail schema_mismatch
[ "$src_counts" = "$dst_counts" ] || fail counts_mismatch

write_manifest verified
echo "backup_verify=verified manifest=$MAN dump_sha256=$(ops_sha256 "$DUMP") tables=$TABLES"
exit 0
