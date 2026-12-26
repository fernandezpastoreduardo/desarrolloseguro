#!/usr/bin/env bash
# Restaura una copia cifrada (db-AAAAMMDDTHHMMSSZ.dump.enc) en una base NUEVA del mismo servidor PostgreSQL y compara
# el recuento de filas por tabla con el del manifiesto. Nunca toca la base en uso: el destino debe no existir.
# El volcado se descifra al vuelo y entra por tubería en pg_restore: el claro no se escribe en disco.
# No genera la clave: si falta o tiene modo distinto de 0400/0600, se rechaza.
# Uso: db-backup-restore.sh <copia.dump.enc> <base_nueva>
# Variables: DS_OPS_DB_CID, DS_OPS_DB_USER, DS_OPS_DB_NAME (la base en uso, que no se puede usar de destino),
#            DS_OPS_BACKUP_KEY_FILE; DS_OPS_DB_OWNER (rol dueño de la base y de sus objetos; en producción ds_migrator: sin él, la
#            migración siguiente no podría alterar lo restaurado); DS_OPS_RESTORE_ALLOW_UNVERIFIED=1 para restaurar una copia cuyo manifiesto no es status=verified (el manifiesto y su hash siguen siendo obligatorios).
# Supresiones: tras comparar con el manifiesto, se vuelven a aplicar en la base nueva las del registro (DS_OPS_SUPPRESSION_REGISTRY,
#            fuera de la base y de las copias; ver suppression-registry.sh) y solo entonces se da la restauración por buena. Sin registro
#            legible, con una entrada no reconocida o si falla la aplicación, la base nueva se borra y el código es distinto de 0.
#            Esa base no se abre al servicio hasta ver «backup_restore=ok ... suppressions_applied=N».
# Salida: pares clave=valor. Nunca claves ni contenido de datos.
# Códigos: 0 restaurada, comparada y con las supresiones reaplicadas · 2 uso, configuración, clave, copia alterada o destino ya existente
#          · 3 descifrado, restauración o comparación fallidos (la base nueva queda borrada, salvo comparación distinta)
HERE=$(cd "$(dirname "$0")" && pwd)
. "$HERE/lib-ops.sh"
. "$HERE/lib-suppressions.sh"
set -o pipefail

[ "$#" -eq 2 ] || ops_die "uso: db-backup-restore.sh <copia.dump.enc> <base_nueva>" 2
ops_require_env DS_OPS_DB_CID DS_OPS_DB_USER DS_OPS_DB_NAME DS_OPS_BACKUP_KEY_FILE DS_OPS_SUPPRESSION_REGISTRY
FILE=$1; TARGET=$2
[ -f "$FILE" ] || ops_die "backup_restore=refused reason=file_missing" 2
[[ "$TARGET" =~ ^[a-z][a-z0-9_]{2,62}$ ]] || ops_die "backup_restore=refused reason=target_name_invalid" 2
case "$TARGET" in postgres|template0|template1|"$DS_OPS_DB_NAME") ops_die "backup_restore=refused reason=target_is_protected" 2 ;; esac

K=$DS_OPS_BACKUP_KEY_FILE
[ -s "$K" ] || ops_die "backup_restore=refused reason=key_missing_or_empty" 2
mode=$(stat -c %a "$K") || ops_die "backup_restore=refused reason=key_unreadable" 2
case "$mode" in 400|600) ;; *) ops_die "backup_restore=refused reason=key_mode_$mode" 2 ;; esac

ops_suppressions_check_file "$DS_OPS_SUPPRESSION_REGISTRY" || ops_die "backup_restore=refused reason=suppression_registry_unavailable" 2
# Si la base activa aún responde, sus revocaciones de sellos posteriores a la última copia entran en el registro.
"$HERE/suppression-registry.sh" sync-badges >/dev/null 2>&1 || echo "backup_restore=warning reason=live_badge_revocations_unavailable"
SUPP_SQL=""
while IFS=$'\t' read -r _at stype sid || [ -n "${_at:-}" ]; do
  [ -n "$_at$stype$sid" ] || continue
  ops_suppression_valid "$stype" "$sid" || ops_die "backup_restore=refused reason=suppression_entry_invalid" 2
  entry_sql=$(ops_suppression_sql "$stype" "$sid" "$_at") || ops_die "backup_restore=refused reason=suppression_entry_invalid" 2
  SUPP_SQL+=$entry_sql$'\n'
  SUPP_N=$((${SUPP_N:-0} + 1))
done < "$DS_OPS_SUPPRESSION_REGISTRY"
SUPP_N=${SUPP_N:-0}

MAN="${FILE%.dump.enc}.manifest"
# El manifiesto es obligatorio y su dump_sha256 se comprueba SIEMPRE, antes de descifrar y de crear la base: ningún camino
# (ni DS_OPS_RESTORE_ALLOW_UNVERIFIED) lo salta. El hash vive junto a la copia: detecta daños, no manipulación.
[ -f "$MAN" ] || ops_die "backup_restore=refused reason=manifest_missing" 2
want=$(sed -n 's/^dump_sha256=//p' "$MAN")
[[ "$want" =~ ^[0-9a-f]{64}$ ]] || ops_die "backup_restore=refused reason=manifest_sha256_missing" 2
[ "$want" = "$(ops_sha256 "$FILE")" ] || ops_die "backup_restore=refused reason=sha256_mismatch" 2
if [ "${DS_OPS_RESTORE_ALLOW_UNVERIFIED:-}" != 1 ] && ! grep -qx 'status=verified' "$MAN"; then
  ops_die "backup_restore=refused reason=copy_not_verified" 2
fi

psql_q() { docker exec "$DS_OPS_DB_CID" psql -X -A -t -h /run/postgresql -U "$DS_OPS_DB_USER" -d postgres -c "$1"; }
exists=$(psql_q "select 1 from pg_database where datname = '$TARGET'") || ops_die "backup_restore=failed reason=catalog_query" 3
[ -z "$(printf '%s' "$exists" | tr -d '[:space:]')" ] || ops_die "backup_restore=refused reason=target_exists" 2

OWNER=${DS_OPS_DB_OWNER:-}
if [ -n "$OWNER" ]; then
  [[ "$OWNER" =~ ^[a-z_][a-z0-9_]*$ ]] || ops_die "backup_restore=refused reason=owner_invalid" 2
  create_sql="create database $TARGET owner $OWNER template template0 encoding 'UTF8'"
  restore_role=(--role="$OWNER")
else
  create_sql="create database $TARGET"
  restore_role=()
fi
psql_q "$create_sql" >/dev/null || ops_die "backup_restore=failed reason=create_database" 3
drop_target() { docker exec "$DS_OPS_DB_CID" psql -X -h /run/postgresql -U "$DS_OPS_DB_USER" -d postgres -c "drop database if exists $TARGET" >/dev/null 2>&1 \
  || echo "backup_restore=warning reason=target_not_dropped db=$TARGET" >&2; }

openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 -pass "file:$K" -in "$FILE" \
  | docker exec -i "$DS_OPS_DB_CID" pg_restore --no-owner --no-privileges --exit-on-error "${restore_role[@]}" -h /run/postgresql -U "$DS_OPS_DB_USER" -d "$TARGET" >/dev/null 2>&1
rc=("${PIPESTATUS[@]}")
if [ "${rc[0]}" -ne 0 ]; then drop_target; echo "backup_restore=failed reason=decrypt_failed"; exit 3; fi
if [ "${rc[1]}" -ne 0 ]; then drop_target; echo "backup_restore=failed reason=restore_failed"; exit 3; fi

counts=$(docker exec "$DS_OPS_DB_CID" psql -X -A -t -h /run/postgresql -U "$DS_OPS_DB_USER" -d "$TARGET" -c "$OPS_COUNTS_SQL") \
  || { drop_target; echo "backup_restore=failed reason=counts_failed"; exit 3; }
tables=$(printf '%s\n' "$counts" | grep -c .)
chash=$(printf '%s\n' "$counts" | sha256sum | cut -d' ' -f1)
want_counts=""
[ -f "$MAN" ] && want_counts=$(sed -n 's/^counts_sha256=//p' "$MAN")
if [ -n "$want_counts" ] && [ "$want_counts" != "$chash" ]; then
  echo "backup_restore=failed reason=counts_mismatch db=$TARGET tables=$tables (la base nueva se conserva para inspeccionarla)"
  exit 3
fi
# Reaplica las supresiones registradas, todas o ninguna (una transacción), antes de dar la base por lista.
if [ "$SUPP_N" -gt 0 ]; then
  printf '%s' "$SUPP_SQL" | docker exec -i "$DS_OPS_DB_CID" psql -X -q -v ON_ERROR_STOP=1 --single-transaction -h /run/postgresql -U "$DS_OPS_DB_USER" -d "$TARGET" >/dev/null 2>&1 \
    || { drop_target; echo "backup_restore=failed reason=suppressions_not_applied"; exit 3; }
fi
echo "backup_restore=ok db=$TARGET tables=$tables counts_sha256=$chash compared_with_manifest=$([ -n "$want_counts" ] && echo yes || echo no) suppressions_applied=$SUPP_N"
