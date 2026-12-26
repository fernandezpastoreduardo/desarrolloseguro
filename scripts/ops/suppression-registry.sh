#!/usr/bin/env bash
# Registro de supresiones: lista mínima, SIN datos personales, de las revocaciones de sellos. Vive FUERA de la base y de
# las copias, para que restaurar una copia no las deshaga. Una línea por entrada: «instante_UTC<TAB>tipo<TAB>id».
# Tipos y forma del id (cerrados; cualquier otra cosa se rechaza):
#   badge_revoked <sha256 del token del sello>          domain_badges_revoked <hostname>
# Uso: suppression-registry.sh init | add <tipo> <id> | sync-badges | list
#   sync-badges: anota las revocaciones de sellos que ya constan en la base (las hechas por la API); requiere
#          DS_OPS_DB_CID, DS_OPS_DB_USER y DS_OPS_DB_NAME. La ejecutan la copia diaria y la restauración.
# No se purga: un sello no caduca y la última copia verificada se conserva sin plazo.
# Variables: DS_OPS_SUPPRESSION_REGISTRY (ruta del fichero, obligatoria).
# Códigos: 0 ok · 2 uso o configuración · 3 fichero ausente, modo inseguro o escritura fallida
HERE=$(cd "$(dirname "$0")" && pwd)
. "$HERE/lib-ops.sh"
. "$HERE/lib-suppressions.sh"
set -o pipefail
ops_require_env DS_OPS_SUPPRESSION_REGISTRY
R=$DS_OPS_SUPPRESSION_REGISTRY
cmd=${1:-}
case "$cmd" in
  init)
    if [ ! -e "$R" ]; then
      d=$(dirname "$R"); [ -d "$d" ] || { mkdir -p "$d" && chmod 700 "$d"; } || ops_die "suppression_registry=failed reason=mkdir" 3
      ( umask 077; : > "$R" ) || ops_die "suppression_registry=failed reason=create" 3
      echo "suppression_registry=created"
    else
      ops_suppressions_check_file "$R" || exit 3
      echo "suppression_registry=exists"
    fi ;;
  add)
    [ "$#" -eq 3 ] || ops_die "uso: suppression-registry.sh add <tipo> <id>" 2
    ops_suppressions_check_file "$R" || exit 3
    ops_suppression_valid "$2" "$3" || ops_die "suppression_registry=refused reason=entry_invalid" 2
    line="$(ops_utc_iso)	$2	$3"
    # Una revocación por dominio se repite: cada una alcanza los sellos emitidos hasta su instante.
    { [ "$2" != domain_badges_revoked ] && grep -qF -- "	$2	$3" "$R"; } || printf '%s\n' "$line" >> "$R" || ops_die "suppression_registry=failed reason=write" 3
    echo "suppression_registry=added type=$2" ;;
  sync-badges)
    ops_suppressions_check_file "$R" || exit 3
    ops_require_env DS_OPS_DB_CID DS_OPS_DB_USER DS_OPS_DB_NAME
    rows=$(docker exec "$DS_OPS_DB_CID" psql -X -A -t -F "$(printf '\t')" -h /run/postgresql -U "$DS_OPS_DB_USER" -d "$DS_OPS_DB_NAME" -c \
      "select token_hash, to_char(revoked_at at time zone 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS\"Z\"') from public.ds_report_badges where revoked_at is not null order by revoked_at") \
      || ops_die "suppression_registry=failed reason=badge_query" 3
    new=""
    while IFS=$'\t' read -r hash at extra; do
      [ -n "$hash$at" ] || continue
      { ops_suppression_valid badge_revoked "$hash" && [[ "$at" =~ ^$INSTANT_RE$ ]] && [ -z "$extra" ]; } \
        || ops_die "suppression_registry=failed reason=badge_row_invalid" 3
      grep -qF -- "	badge_revoked	$hash" "$R" || new+="$at	badge_revoked	$hash"$'\n'
    done <<< "$rows"
    printf '%s' "$new" >> "$R" || ops_die "suppression_registry=failed reason=write" 3
    echo "suppression_registry=synced added=$(printf '%s' "$new" | grep -c .)" ;;
  list)
    ops_suppressions_check_file "$R" || exit 3
    cat "$R" ;;
  *) ops_die "uso: suppression-registry.sh init|add <tipo> <id>|sync-badges|list" 2 ;;
esac
