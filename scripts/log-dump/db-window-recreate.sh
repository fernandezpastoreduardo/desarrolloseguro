#!/usr/bin/env bash
# Ventana planificada de PostgreSQL (dictamen 34, A5; persistent-logs-dump.md §20.9). Preferida frente a logging_collector:
# el json-file del contenedor de la base de datos se acota a 30 días recreando el contenedor en una ventana de baja carga.
# NADA de este script se ejecuta en ningún host desde el repositorio: lo lanza el coordinador con el visto bueno del usuario
# en el momento. Solo PostgreSQL efímero en las pruebas.
#
# Modos:
#   plan      inventario y comprobaciones previas. No para, no recrea, no escribe estado.
#   apply     ventana: para la BD, volcado previo (puerta del volcado), copia de holds del json-file de la BD, recreación
#             del contenedor (la imagen y la configuración son las del compose), comprobación de salud y de edad posterior.
#   rollback  vuelve a levantar la BD con la misma configuración del compose. NO restaura líneas borradas (por eso el
#             volcado y la copia de holds van antes de cualquier efecto).
#
# Requisitos de apply: DS_DB_CONFIRM=RECREAR-BD-VENTANA (confirmación explícita) y la hora UTC dentro de
# DS_DB_WINDOW_UTC_HOURS (formato inicio-fin, p. ej. 3-4). Sin ellos, no se para nada.
#
# Orden de apply (cada paso falla cerrado; si ya se ha parado la BD, se intenta la reversión):
#   1. confirmación y ventana · 2. un único contenedor de la BD · 3. parada de la BD y después puerta del volcado
#   (DS_LOG_RECREATE_GATE; si falla, reversión, rc 3) · 4. copia protegida de los holds del json-file de la BD (hold-copy.sh)
#   · 5. recreación · 6. salud (si no, reversión, rc 5)
#   7. comprobación posterior: ninguna línea de la BD más antigua que 30 días ni sin fecha (si no, rc 6).
#
# Códigos: 0 ok · 2 uso, configuración o confirmación ausentes · 3 puerta de volcado fallida · 4 fuera de ventana ·
#          5 BD no sana tras recrear (reversión intentada) · 6 comprobación posterior fallida · 9 copia de holds no creada.
HERE=$(cd "$(dirname "$0")" && pwd)
. "$HERE/common.sh"

MODE="${1:-}"
case "$MODE" in
  plan|apply|rollback) ;;
  *) echo "uso: db-window-recreate.sh plan|apply|rollback" >&2; exit 2 ;;
esac
require_env DS_LOG_DUMP_DOCKER_LOG_DIR DS_LOG_DUMP_STATE_DIR DS_LOG_DUMP_PROJECT DS_LOG_RECREATE_COMPOSE_FILE \
  DS_LOG_RECREATE_GATE DS_LOG_HOLD_DIR DS_LOG_DUMP_CERT_FILE DS_LOG_RECREATE_HEALTH_TIMEOUT_S DS_DB_WINDOW_UTC_HOURS

STATE="$DS_LOG_DUMP_STATE_DIR/db-window.tsv"
now=$(now_epoch)
cut=$(retention_cut)

compose() { docker compose -p "$DS_LOG_DUMP_PROJECT" -f "$DS_LOG_RECREATE_COMPOSE_FILE" "$@"; }

# Un único contenedor de la BD en el proyecto. Deja el id en DB_CID (sin subshell, para que exit 2 sea real).
find_db() {
  local ids n
  ids=$(docker ps -aq --no-trunc --filter "label=com.docker.compose.project=$DS_LOG_DUMP_PROJECT" \
          --filter "label=com.docker.compose.service=$DB_SERVICE") || die "docker no lista la base de datos"
  n=$(printf '%s\n' "$ids" | grep -c . || true)
  if [ "$n" -ne 1 ]; then
    echo "db_window=refused reason=database_containers count=$n" >&2
    exit 2
  fi
  DB_CID=$(printf '%s\n' "$ids" | grep . | head -n 1)
  DB_DIR="$DS_LOG_DUMP_DOCKER_LOG_DIR/$DB_CID"
}

# Recuento del json-file de la BD: DB_OLD, DB_UNK, DB_LINES (sin contenido ni nombres de fichero).
scan_db() {
  local logs=() res
  shopt -s nullglob
  logs=("$DB_DIR"/*-json.log*)
  res=$(json_scan "$cut" "${logs[@]}") || die "fallo al contar los logs de la base de datos"
  read -r DB_OLD DB_UNK DB_LINES <<< "$res"
}

in_window() {
  local w0 w1 hour
  IFS=- read -r w0 w1 <<< "$DS_DB_WINDOW_UTC_HOURS"
  [[ "$w0" =~ ^[0-9]{1,2}$ && "$w1" =~ ^[0-9]{1,2}$ ]] || { echo "db_window=refused reason=window_format" >&2; exit 2; }
  hour=$((10#$(date -u -d "@$now" +%H)))
  (( hour >= 10#$w0 && hour < 10#$w1 ))
}

# Espera a que la BD esté sana: «healthy», o «running» si no tiene healthcheck. Timeout → 1.
wait_db() {
  local deadline st cid
  deadline=$(( $(date +%s) + DS_LOG_RECREATE_HEALTH_TIMEOUT_S ))
  while :; do
    cid=$(compose ps -q "$DB_SERVICE" | head -n 1)
    if [ -n "$cid" ]; then
      st=$(docker inspect --format '{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}' "$cid") || return 1
      case "$st" in healthy|running) return 0 ;; esac
    fi
    (( $(date +%s) < deadline )) || return 1
    sleep 1
  done
}

# Reversión: vuelve a levantar la BD con la misma configuración (no restaura logs).
revert_db() {
  compose up -d --no-deps "$DB_SERVICE" >/dev/null || { echo "db_window=revert_failed" >&2; return 1; }
  wait_db && echo "db_window=reverted" || { echo "db_window=revert_unhealthy" >&2; return 1; }
}

record() {
  printf '%s\t%s\t%s\t%s\n' "$(epoch_to_iso "$now")" "$MODE" "$1" "${DB_CID:0:12}" >> "$STATE"
  chmod 600 "$STATE"
}

find_db

case "$MODE" in
  plan)
    scan_db
    echo "db_window=plan cid=${DB_CID:0:12} lines=$DB_LINES old=$DB_OLD unknown=$DB_UNK cut=$cut"
    echo "db_window=plan steps=confirm_and_window,gate,hold_copy_json,stop_recreate,health,post_check_30d"
    echo "db_window=plan apply_requires=DS_DB_CONFIRM=RECREAR-BD-VENTANA window=$DS_DB_WINDOW_UTC_HOURS (sin efectos)"
    exit 0
    ;;

  rollback)
    revert_db || exit 5
    record rollback_ok
    exit 0
    ;;

  apply)
    [ "${DS_DB_CONFIRM:-}" = RECREAR-BD-VENTANA ] || { echo "db_window=refused reason=confirmation_missing" >&2; exit 2; }
    in_window || { echo "db_window=refused reason=outside_window" >&2; exit 4; }

    # Paso 3: parar la BD primero (sin escrituras entre el volcado y la recreación), luego el volcado completo
    # (incluye la BD). Si el volcado falla, se revierte: la BD vuelve a levantarse con la misma configuración.
    compose stop "$DB_SERVICE" >/dev/null || die "no se puede parar la base de datos"
    if ! bash "$DS_LOG_RECREATE_GATE"; then
      echo "db_window=refused reason=dump_gate" >&2
      revert_db || true
      exit 3
    fi

    # Paso 4: copia protegida de los holds del json-file de la BD (la BD está parada).
    if ! bash "$HERE/hold-copy.sh" "$DB_CID" "$DB_SERVICE" "$DB_DIR" json; then
      echo "db_window=refused reason=hold_copy_failed (no se ha recreado nada)" >&2
      revert_db || true
      exit 9
    fi

    # Paso 5: recreación con la configuración del compose.
    if ! compose up -d --no-deps --force-recreate "$DB_SERVICE" >/dev/null; then
      echo "db_window=recreate_failed" >&2
      revert_db || true
      exit 5
    fi

    # Paso 6: salud. Sin salud, reversión y rc 5.
    if ! wait_db; then
      echo "db_window=unhealthy_after_recreate" >&2
      revert_db || true
      record unhealthy
      exit 5
    fi

    # Paso 7: comprobación posterior. El contenedor nuevo no debe tener líneas de más de 30 días ni sin fecha.
    find_db
    scan_db
    if [ "$DB_OLD" -ne 0 ] || [ "$DB_UNK" -ne 0 ]; then
      echo "db_window=post_check_failed old=$DB_OLD unknown=$DB_UNK" >&2
      record post_check_failed
      exit 6
    fi
    echo "db_window=ok cid=${DB_CID:0:12} lines=$DB_LINES old=0 unknown=0"
    record ok
    exit 0
    ;;
esac
