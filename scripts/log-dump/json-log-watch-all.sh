#!/bin/sh
# Vigila el json-file de los contenedores del proyecto (E-5, segunda parte; persistent-logs-dump.md §20.6).
# Pensado para ejecutarse cada hora, junto al volcado. Para cada contenedor del proyecto llama a json-log-watch.mjs,
# que mide el activo y los rotados, compara con la muestra anterior y alerta si: el activo llega al porcentaje de
# alerta, el volumen supera el presupuesto por hora o el fichero rota/desaparece entre muestras.
# Salida: 0 sin alertas · 3 con alertas (líneas «ALERTA» en stdout) · 2 falta configuración · otro: error de medición.
# Sin valores por defecto: toda variable es obligatoria (50 MB = 52428800 bytes).
set -eu
here=$(cd "$(dirname "$0")" && pwd)
: "${DS_LOG_DUMP_PROJECT:?definir DS_LOG_DUMP_PROJECT}"
: "${DS_LOG_DUMP_STATE_DIR:?definir DS_LOG_DUMP_STATE_DIR}"
: "${DS_LOG_JSON_MAX_BYTES:?definir DS_LOG_JSON_MAX_BYTES (max-size del json-file en bytes, 50m = 52428800)}"
: "${DS_LOG_JSON_ALERT_PCT:?definir DS_LOG_JSON_ALERT_PCT (porcentaje de alerta, p. ej. 80)}"
: "${DS_LOG_JSON_BUDGET_BYTES_PER_HOUR:?definir DS_LOG_JSON_BUDGET_BYTES_PER_HOUR (presupuesto de volumen por hora)}"

mkdir -p "$DS_LOG_DUMP_STATE_DIR"
state="$DS_LOG_DUMP_STATE_DIR/json-watch.json"
rc=0
for id in $(docker ps -aq --filter "label=com.docker.compose.project=$DS_LOG_DUMP_PROJECT"); do
  logpath=$(docker inspect -f '{{.LogPath}}' "$id")
  set +e
  node "$here/json-log-watch.mjs" "$state" "$logpath" "$DS_LOG_JSON_MAX_BYTES" "$DS_LOG_JSON_ALERT_PCT" "$DS_LOG_JSON_BUDGET_BYTES_PER_HOUR"
  code=$?
  set -e
  if [ "$code" -eq 3 ]; then
    rc=3
  elif [ "$code" -ne 0 ]; then
    exit "$code"
  fi
done
exit "$rc"
