#!/usr/bin/env bash
# Antes de sustituir o retirar servicios controlados (E-1 y E-2 de la revisión dotese-sec; dictamen 29, E.3).
# Orden fijo por lote: PARAR → PUERTA DE VOLCADO → COPIA DE HOLDS. Así lo escrito justo antes de parar llega al volcado
# y no se escribe nada entre el volcado y la sustitución. Solo después el llamador sustituye los contenedores.
# Uso: pre-replace.sh <servicio>...
# Fail-closed: si la puerta o una copia fallan, vuelve a arrancar SOLO los servicios que estaban en marcha (sin
# recrearlos ni borrar nada) y sale distinto de cero: 3 puerta de volcado, 9 copia de hold, 2 uso o configuración.
HERE=$(cd "$(dirname "$0")" && pwd)
. "$HERE/common.sh"
[ "$#" -ge 1 ] || { echo "uso: pre-replace.sh <servicio>..." >&2; exit 2; }
require_env DS_LOG_DUMP_PROJECT DS_LOG_RECREATE_COMPOSE_FILE DS_LOG_RECREATE_GATE DS_LOG_DUMP_DOCKER_LOG_DIR \
  DS_LOG_HOLD_DIR DS_LOG_DUMP_CERT_FILE

compose() { docker compose -p "$DS_LOG_DUMP_PROJECT" -f "$DS_LOG_RECREATE_COMPOSE_FILE" "$@"; }

# Servicios de la lista que estaban en marcha antes de parar (solo esos se rearrancan en caso de fallo).
WAS_RUNNING=()
for svc in "$@"; do
  if [ -n "$(docker ps -q --filter "label=com.docker.compose.project=$DS_LOG_DUMP_PROJECT" \
              --filter "label=com.docker.compose.service=$svc" 2>/dev/null)" ]; then
    WAS_RUNNING+=("$svc")
  fi
done

restore_running() {
  local svc
  for svc in "${WAS_RUNNING[@]+"${WAS_RUNNING[@]}"}"; do
    compose start "$svc" >/dev/null 2>&1 || echo "pre_replace=restart_failed service=$svc" >&2
  done
}

for svc in "$@"; do
  compose stop "$svc" >/dev/null || { restore_running; die "no se puede parar $svc"; }
done

bash "$DS_LOG_RECREATE_GATE" || { restore_running; echo "pre_replace=dump_gate_failed" >&2; exit 3; }

for svc in "$@"; do
  while IFS= read -r cid; do
    [ -n "$cid" ] || continue
    bash "$HERE/hold-copy.sh" "$cid" "$svc" "$DS_LOG_DUMP_DOCKER_LOG_DIR/$cid" \
      || { restore_running; echo "pre_replace=hold_copy_failed service=$svc" >&2; exit 9; }
  done < <(docker ps -aq --no-trunc --filter "label=com.docker.compose.project=$DS_LOG_DUMP_PROJECT" \
              --filter "label=com.docker.compose.service=$svc")
done

echo "pre_replace=ok services=$*"
exit 0
