#!/usr/bin/env bash
# Orquestación de la ejecución programada del host (y de la comprobación posterior al volcado en el despliegue):
# verify → dump → rotate → purge, en orden. Si una etapa falla, las siguientes no se ejecutan (fail-closed, D5).
HERE=$(cd "$(dirname "$0")" && pwd)
for stage in verify dump rotate purge; do
  case "$stage" in
    verify) bash "$HERE/verify.sh" ;;
    dump) bash "$HERE/dump.sh" ;;
    rotate) bash "$HERE/rotate.sh" ;;
    purge) bash "$HERE/purge-json-logs.sh" ;;
  esac
  rc=$?
  echo "stage=$stage rc=$rc"
  [ "$rc" -eq 0 ] || exit "$rc"
done
