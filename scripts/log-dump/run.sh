#!/usr/bin/env bash
# Orquestación de la ejecución programada del host (y de la comprobación posterior al volcado en el despliegue):
# verify → dump → rotate → purge → check, en orden. Si una etapa falla, las siguientes no se ejecutan (fail-closed, D5).
# check (dictamen 29, E.3) falla si queda alguna línea de json-file con más de 30 días o sin marca temporal.
HERE=$(cd "$(dirname "$0")" && pwd)
for stage in verify dump rotate purge check; do
  case "$stage" in
    verify) bash "$HERE/verify.sh" ;;
    dump) bash "$HERE/dump.sh" ;;
    rotate) bash "$HERE/rotate.sh" ;;
    purge) bash "$HERE/purge-json-logs.sh" ;;
    check) bash "$HERE/check-retention.sh" ;;
  esac
  rc=$?
  echo "stage=$stage rc=$rc"
  [ "$rc" -eq 0 ] || exit "$rc"
done
