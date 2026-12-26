#!/usr/bin/env bash
# Backup de la BD con verificación: volcado (formato custom) cifrado con openssl (AES-256-CBC, PBKDF2) y
# restauración en un contenedor temporal propio tras descifrarlo en un directorio de trabajo que se borra al salir.
# Solo se marca «verified» si la restauración coincide en esquema (hash de pg_dump --schema-only) y en el recuento
# de filas de cada tabla de usuario. El contenedor temporal se crea sin red y etiquetado, y se retira al salir junto con
# su volumen anónimo (la imagen declara VOLUME: ahí queda la BD restaurada en claro).
# No queda ningún volcado en claro: el volcado se cifra al vuelo y el descifrado solo existe en el directorio de
# trabajo mientras dura la verificación. Si la verificación falla, ese directorio se borra antes del manifiesto.
# La clave es DS_OPS_BACKUP_KEY_FILE (ver lib-ops.sh, ops_backup_key_ensure). Nunca va en argv ni se imprime.
# Uso: db-backup-verify.sh backup
# Antes de volcar comprueba el espacio libre del directorio de copias: exige el mayor entre DS_OPS_BACKUP_MIN_FREE_BYTES
# (1 GiB por defecto) y el doble del tamaño de la BD. Si no hay, no toca el disco y deja un manifiesto status=failed
# reason=low_disk_space.
# Variables: DS_OPS_DB_CID, DS_OPS_DB_NAME, DS_OPS_DB_USER, DS_OPS_DB_IMAGE, DS_OPS_BACKUP_DIR, DS_OPS_BACKUP_KEY_FILE,
#            DS_OPS_RESTORE_TIMEOUT_S; opcional DS_OPS_BACKUP_MIN_FREE_BYTES
# Si el esquema restaurado no coincide, deja las diferencias (solo DDL) en db-<marca>.schema-diff.
# Salida: rutas y hashes. Nunca contraseñas, claves ni contenido de datos.
# Códigos: 0 verificado · 2 uso o configuración (incluida la clave) · 3 backup o verificación fallida (no se marca verified)
set -o pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
. "$HERE/lib-ops.sh"

[ "${1:-}" = backup ] || ops_die "uso: db-backup-verify.sh backup" 2
ops_require_env DS_OPS_DB_CID DS_OPS_DB_NAME DS_OPS_DB_USER DS_OPS_DB_IMAGE DS_OPS_BACKUP_DIR DS_OPS_BACKUP_KEY_FILE DS_OPS_RESTORE_TIMEOUT_S
[[ "$DS_OPS_RESTORE_TIMEOUT_S" =~ ^[0-9]+$ ]] || ops_die "ops_config=invalid var=DS_OPS_RESTORE_TIMEOUT_S" 2
ops_backup_key_ensure "$DS_OPS_BACKUP_KEY_FILE" || ops_die "backup_verify=failed reason=backup_key" 2

umask 077
mkdir -p "$DS_OPS_BACKUP_DIR" && chmod 700 "$DS_OPS_BACKUP_DIR" || ops_die "backup_verify=failed reason=backup_dir" 3
ts=$(date -u +%Y%m%dT%H%M%SZ)
DUMP="$DS_OPS_BACKUP_DIR/db-$ts.dump.enc"
MAN="$DS_OPS_BACKUP_DIR/db-$ts.manifest"
RESTORE="ds-ops-restore-$ts-$$"
WORK=""  # directorio de trabajo con el descifrado; solo existe durante la verificación
# Parámetros de cifrado: la clave llega por fichero (-pass file:), nunca por argv.
CRYPT_OPTS=(-aes-256-cbc -pbkdf2 -iter 600000 -pass "file:$DS_OPS_BACKUP_KEY_FILE")
COUNTS_SQL=$OPS_COUNTS_SQL

cleanup() {
  # Solo el contenedor temporal que este script creó, y el directorio de trabajo si aún existe.
  docker rm --force --volumes "$RESTORE" >/dev/null 2>&1 || echo "backup_verify=warning reason=restore_container_not_removed name=$RESTORE"
  if [ -n "$WORK" ]; then rm -rf -- "$WORK"; fi
  if [ -n "${SCHEMAS:-}" ]; then rm -rf -- "$SCHEMAS"; fi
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
    echo "excluded_data_tables=$OPS_EXCLUDED_DATA_TABLES"
  } > "$MAN.tmp" && mv -f "$MAN.tmp" "$MAN"
}

fail() { # $1 = motivo
  # El descifrado en claro nunca persiste: se borra antes de escribir el manifiesto.
  if [ -n "$WORK" ]; then rm -rf -- "$WORK"; WORK=""; fi
  write_manifest failed "$1"
  echo "backup_verify=failed reason=$1"
  exit 3
}

# 0. Espacio libre: la copia no debe llenar el disco del host (tampoco el de la BD en producción).
min_free=${DS_OPS_BACKUP_MIN_FREE_BYTES:-1073741824}
[[ "$min_free" =~ ^[0-9]+$ ]] || fail invalid_min_free
db_bytes=$(docker exec "$DS_OPS_DB_CID" psql -X -A -t -h /run/postgresql -U "$DS_OPS_DB_USER" -d "$DS_OPS_DB_NAME" \
  -c "select pg_database_size(current_database())") || fail db_size_failed
db_bytes=$(printf '%s' "$db_bytes" | tr -d '[:space:]')
[[ "$db_bytes" =~ ^[0-9]+$ ]] || fail db_size_invalid
need=$(( db_bytes * 2 )); (( need >= min_free )) || need=$min_free
free_bytes=$(df -P -B1 -- "$DS_OPS_BACKUP_DIR" | awk 'NR==2 { print $4 }')
[[ "$free_bytes" =~ ^[0-9]+$ ]] || fail free_space_unknown
if (( free_bytes < need )); then
  echo "backup_verify=low_disk_space free_bytes=$free_bytes required_bytes=$need" >&2
  fail low_disk_space
fi

# 1. Volcado del origen, cifrado al vuelo: el volcado en claro no toca el disco.
exclude_args=()
for table in $OPS_EXCLUDED_DATA_TABLES; do exclude_args+=(--exclude-table-data="$table"); done
docker exec "$DS_OPS_DB_CID" pg_dump --format=custom --no-owner --no-privileges "${exclude_args[@]}" -h /run/postgresql -U "$DS_OPS_DB_USER" -d "$DS_OPS_DB_NAME" \
  | openssl enc -salt "${CRYPT_OPTS[@]}" > "$DUMP.partial" \
  || { rm -f "$DUMP.partial"; fail dump_failed; }
mv -f "$DUMP.partial" "$DUMP" || fail dump_failed

# 2. Contenedor temporal propio: sin red, sin volúmenes con nombre, autenticación de prueba solo dentro de él.
docker run -d --name "$RESTORE" --network none --label ds-ops=restore-test --label "com.desarrolloseguro.ephemeral=$RESTORE" \
  -e POSTGRES_HOST_AUTH_METHOD=trust "$DS_OPS_DB_IMAGE" >/dev/null || fail restore_container_failed

# Listo = el entrypoint oficial ha terminado initdb («init process complete», el servidor definitivo arranca
# después) y el servidor responde. pg_isready solo no basta: responde también desde el servidor temporal de initdb.
deadline=$(( $(date +%s) + DS_OPS_RESTORE_TIMEOUT_S ))
until [ "$(docker logs "$RESTORE" 2>&1 | grep -c 'init process complete')" -ge 1 ] \
  && docker exec "$RESTORE" pg_isready -h /var/run/postgresql -U postgres >/dev/null 2>&1; do
  (( $(date +%s) < deadline )) || fail restore_not_ready
  sleep 1
done

# 3. Descifrado en el directorio de trabajo y restauración del volcado en el temporal. El claro se borra enseguida.
WORK=$(mktemp -d "$DS_OPS_BACKUP_DIR/.work.XXXXXX") || fail restore_copy_failed
chmod 700 "$WORK"
openssl enc -d "${CRYPT_OPTS[@]}" -in "$DUMP" -out "$WORK/restore.dump" || fail decrypt_failed
docker cp "$WORK/restore.dump" "$RESTORE:/tmp/restore.dump" >/dev/null || fail restore_copy_failed
rm -rf -- "$WORK"; WORK=""
docker exec "$RESTORE" pg_restore --no-owner --no-privileges -U postgres -d postgres /tmp/restore.dump >/dev/null 2>&1 || fail restore_failed

# 4. Comparación: esquema y recuento de filas por tabla de usuario.
# Esquema comparable. pg_dump escribe un token \restrict/\unrestrict distinto en cada volcado (dos volcados del mismo
# origen no coinciden) y la restauración con --no-owner cambia el dueño (ds_bootstrap → postgres). Se quitan los tokens
# y se neutralizan los nombres de rol; la estructura (tablas, columnas, índices, restricciones) sí se compara.
# Los privilegios (GRANT/REVOKE) no se restauran ni se comparan: apuntan a roles del entorno de origen que no existen
# en el contenedor de prueba. Consecuencia: la verificación no certifica los permisos de la copia.
# El esquema «public» de producción es de ds_migrator, no del dueño por defecto: pg_dump lo escribe como un bloque propio
# (CREATE/ALTER SCHEMA public OWNER TO) que el destino, con --no-owner, no tiene. Es solo el dueño: se quita el bloque.
schema_norm() {
  sed -E -e '/^\\(un)?restrict /d' -e 's/OWNER TO [A-Za-z0-9_]+;/OWNER TO <rol>;/' -e 's/Owner: [A-Za-z0-9_]+$/Owner: <rol>/' \
    | awk '{ l[NR] = $0 }
      END {
        for (i = 1; i <= NR; i++) {
          if (l[i] ~ /^-- Name: public; Type: SCHEMA; Schema: -; Owner: <rol>$/) {
            for (j = i; j <= NR && l[j] !~ /^ALTER SCHEMA public OWNER TO <rol>;$/; j++) ;
            if (j <= NR) { drop_from = i - 1; drop_to = j + 1 }
          }
        }
        for (i = 1; i <= NR; i++) if (!(drop_from && i >= drop_from && i <= drop_to)) print l[i]
      }'
}
# Los esquemas normalizados se guardan (solo DDL, sin datos) para dejar la diferencia en db-<marca>.schema-diff si no coinciden.
SCHEMAS=$(mktemp -d "$DS_OPS_BACKUP_DIR/.schema.XXXXXX") || fail source_schema_failed
docker exec "$DS_OPS_DB_CID" pg_dump --schema-only --no-privileges -h /run/postgresql -U "$DS_OPS_DB_USER" -d "$DS_OPS_DB_NAME" \
  | schema_norm > "$SCHEMAS/src.sql" || fail source_schema_failed
docker exec "$RESTORE" pg_dump --schema-only --no-privileges -h /var/run/postgresql -U postgres -d postgres \
  | schema_norm > "$SCHEMAS/dst.sql" || fail restored_schema_failed
src_schema=$(sha256sum < "$SCHEMAS/src.sql" | cut -d' ' -f1)
dst_schema=$(sha256sum < "$SCHEMAS/dst.sql" | cut -d' ' -f1)
src_counts=$(docker exec "$DS_OPS_DB_CID" psql -X -A -t -h /run/postgresql -U "$DS_OPS_DB_USER" -d "$DS_OPS_DB_NAME" -c "$COUNTS_SQL") \
  || fail source_counts_failed
dst_counts=$(docker exec "$RESTORE" psql -X -A -t -h /var/run/postgresql -U postgres -d postgres -c "$COUNTS_SQL") \
  || fail restored_counts_failed

[ -n "$src_counts" ] || fail no_tables_in_source
TABLES=$(printf '%s\n' "$src_counts" | grep -c .)
SCHEMA_HASH="$src_schema"
COUNTS_HASH=$(printf '%s\n' "$src_counts" | sha256sum | cut -d' ' -f1)

if [ "$src_schema" != "$dst_schema" ]; then
  diff "$SCHEMAS/src.sql" "$SCHEMAS/dst.sql" | head -n 200 > "$DS_OPS_BACKUP_DIR/db-$ts.schema-diff"
  fail schema_mismatch
fi
[ "$src_counts" = "$dst_counts" ] || fail counts_mismatch

write_manifest verified
echo "backup_verify=verified manifest=$MAN dump_sha256=$(ops_sha256 "$DUMP") tables=$TABLES"
exit 0
