#!/usr/bin/env bash
# Comprobación de retención de 30 días (dictamen 29, E.3; persistent-logs-dump.md §19-§20). Solo lee.
# Alcance: json-file de los contenedores CONTROLADOS (proyecto de compose, DS_LOG_DUMP_PROJECT) y error_log de nginx
# (DS_LOG_NGINX_ERROR_DIR). Los contenedores ajenos al proyecto no se leen: se cuentan como excluidos.
# Falla (código 1) si alguna línea tiene una marca anterior a ahora - 30 días, o no tiene marca reconocible
# (edad desconocida: fail-closed), o si el json-file activo de un contenedor controlado supera DS_LOG_JSON_FAIL_BYTES
# (oversize: alerta de tamaño que hace fallar la comprobación; journal del host vía el servicio de vigilancia).
# Solo imprime contadores, nunca contenido de líneas ni nombres de ficheros.
HERE=$(cd "$(dirname "$0")" && pwd)
. "$HERE/common.sh"
require_env DS_LOG_DUMP_DOCKER_LOG_DIR DS_LOG_NGINX_ERROR_DIR DS_LOG_JSON_FAIL_BYTES
[[ "$DS_LOG_JSON_FAIL_BYTES" =~ ^[0-9]+$ ]] || die "DS_LOG_JSON_FAIL_BYTES debe ser un número de bytes"

cut=$(retention_cut)
ids=$(controlled_container_ids)
declare -A controlled=()
while IFS= read -r id; do
  [ -n "$id" ] && controlled[$id]=1
done <<< "$ids"

shopt -s nullglob
files=0; lines=0; old=0; unknown=0; excluded=0; oversize=0
for d in "$DS_LOG_DUMP_DOCKER_LOG_DIR"/*/; do
  id=$(basename "$d")
  if [ -z "${controlled[$id]:-}" ]; then
    excluded=$((excluded + 1))
    continue
  fi
  logs=("$d"*-json.log*)
  files=$((files + ${#logs[@]}))
  res=$(json_scan "$cut" "${logs[@]}") || die "fallo al contar logs de un contenedor"
  read -r f_old f_unknown f_lines <<< "$res"
  [[ "$f_old" =~ ^[0-9]+$ && "$f_unknown" =~ ^[0-9]+$ && "$f_lines" =~ ^[0-9]+$ ]] || die "salida inesperada del recuento"
  old=$((old + f_old)); unknown=$((unknown + f_unknown)); lines=$((lines + f_lines))
  for active in "$d"*-json.log; do
    [ -e "$active" ] || continue
    size=$(stat -c %s "$active") || die "no se puede medir el tamaño de un json-file"
    [[ "$size" =~ ^[0-9]+$ ]] || die "tamaño inesperado de un json-file"
    [ "$size" -lt "$DS_LOG_JSON_FAIL_BYTES" ] || oversize=$((oversize + 1))
  done
done

ngx=("$DS_LOG_NGINX_ERROR_DIR"/error.log*)
nres=$(nginx_scan "$cut" "${ngx[@]}") || die "fallo al contar el error_log de nginx"
read -r n_old n_unknown n_lines <<< "$nres"
[[ "$n_old" =~ ^[0-9]+$ && "$n_unknown" =~ ^[0-9]+$ && "$n_lines" =~ ^[0-9]+$ ]] || die "salida inesperada del recuento de nginx"

status=ok
[ $((old + unknown + n_old + n_unknown + oversize)) -eq 0 ] || status=fail
echo "retention-check status=$status files=$files lines=$lines old=$old unknown=$unknown excluded=$excluded ngx_files=${#ngx[@]} ngx_old=$n_old ngx_unknown=$n_unknown oversize=$oversize cut=$cut"
[ "$status" = ok ]
