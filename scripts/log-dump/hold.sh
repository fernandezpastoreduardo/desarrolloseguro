#!/usr/bin/env bash
# Legal hold (persistent-logs-dump.md §9, D8). Registro en DS_LOG_DUMP_STATE_DIR/holds.tsv, una línea por hold:
#   holdId caseRef services fromUtcDate toUtcDate reason placedAt placedBy reviewDate liftedAt liftedBy categories
# Uso (dictamen 34 A4: el hold fija servicio, intervalo, categorías, motivo, autorizante, revisión y cierre):
#   hold.sh place <holdId> <caseRef> <services,separados,por,comas> <desde> <hasta> <motivo> <colocadoPor> <revisión> <categorías>
#   hold.sh lift  <holdId> <levantadoPor>
# Categorías (lista cerrada, separadas por comas): json (json-file de contenedores), error_nginx (error_log de nginx).
# Motivos cerrados (dictamen): incidencia, reclamacion, investigacion, conservacion_preventiva, deber_legal.
# Dictamen LH1 8.c: conservacion_preventiva = decisión interna (interés legítimo o defensa de reclamaciones), NO es deber legal.
# deber_legal solo con norma, requerimiento, orden judicial, investigación formal u obligación concreta documentada.
HERE=$(cd "$(dirname "$0")" && pwd)
. "$HERE/common.sh"
require_env DS_LOG_DUMP_STATE_DIR
H="$DS_LOG_DUMP_STATE_DIR/holds.tsv"
NOW=$(now_epoch)
NOW_ISO=$(epoch_to_iso "$NOW")
ISO_DATE='^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
ID_RE='^[A-Za-z0-9-]{1,32}$'
REASONS=" incidencia reclamacion investigacion conservacion_preventiva deber_legal "

cmd=${1:-}
case "$cmd" in
  place)
    [ "$#" -eq 10 ] || die "place: se esperan 9 argumentos (el último, las categorías)"
    id=$2; caseRef=$3; services=$4; from=$5; to=$6; reason=$7; placedBy=$8; review=$9; cats=${10}
    CATS_OK=" json error_nginx "
    [ -n "$cats" ] || die "categorías obligatorias"
    for c in ${cats//,/ }; do [[ "$CATS_OK" == *" $c "* ]] || die "categoría fuera de la lista cerrada: $c"; done
    [[ "$id" =~ $ID_RE ]] || die "holdId inválido"
    [ -n "$caseRef" ] && [ -n "$placedBy" ] || die "caseRef y colocadoPor son obligatorios"
    [[ "$from" =~ $ISO_DATE && "$to" =~ $ISO_DATE ]] || die "fechas en formato AAAA-MM-DD"
    [[ ! "$from" > "$to" ]] || die "el día inicial es posterior al final"
    [[ "$REASONS" == *" $reason "* ]] || die "motivo fuera de la lista cerrada"
    [[ "$review" =~ $ISO_DATE ]] || die "reviewDate obligatoria (AAAA-MM-DD)"
    [ -f "$H" ] && awk -F'\t' -v id="$id" '$1 == id { found = 1 } END { exit !found }' "$H" && die "holdId ya usado"
    printf '%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\t-\t-\t%s\n' \
      "$id" "$caseRef" "$services" "$from" "$to" "$reason" "$NOW_ISO" "$placedBy" "$review" "$cats" >> "$H"
    chmod 600 "$H"
    echo "hold=$id placedAt=$NOW_ISO placedBy=$placedBy"
    ;;
  lift)
    [ "$#" -eq 3 ] || die "lift: se esperan 2 argumentos"
    id=$2; by=$3
    [ -f "$H" ] || die "no hay holds"
    require_env DS_LOG_HOLD_DIR
    awk -F'\t' -v id="$id" -v OFS='\t' '$1 == id { if ($10 != "-") bad = 1 } END { exit bad }' "$H" \
      || die "el hold ya estaba levantado"
    # Al levantar el hold se eliminan sus copias protegidas (dictamen 31). Si no se pueden borrar, el hold sigue activo.
    if [ -d "$DS_LOG_HOLD_DIR/$id" ]; then
      rm -rf -- "$DS_LOG_HOLD_DIR/$id" || die "no se pueden borrar las copias protegidas; el hold sigue activo"
    fi
    printf '%s\tdeleted\t%s\t-\t-\t-\n' "$NOW_ISO" "$id" >> "$DS_LOG_HOLD_DIR/access.tsv"
    chmod 600 "$DS_LOG_HOLD_DIR/access.tsv"
    awk -F'\t' -v id="$id" -v OFS='\t' -v at="$NOW_ISO" -v by="$by" \
      '$1 == id { $10 = at; $11 = by; hit = 1 } { print } END { exit !hit }' "$H" > "$H.tmp" \
      || { rm -f "$H.tmp"; die "holdId inexistente"; }
    chmod 600 "$H.tmp"
    mv "$H.tmp" "$H"
    echo "hold=$id liftedAt=$NOW_ISO liftedBy=$by"
    ;;
  *) die "uso: hold.sh place|lift ..." ;;
esac
