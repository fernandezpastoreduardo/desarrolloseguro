#!/usr/bin/env bash
# Ventana de recreación del contenedor de la BD para aplicar la rotación de su json-file (override de logs).
# Modos: plan (por defecto, sin efectos) · apply (DS_OPS_CONFIRM=RECREAR-BD-LOGS dentro de DS_OPS_WINDOW_UTC) · rollback.
# Orden de apply, cada paso falla cerrado:
#   1 confirmación y ventana · 2 un único contenedor de la BD · 3 si ya tiene la rotación, sale (idempotente)
#   4 backup verificado (db-backup-verify.sh; si no verifica, rc 3 sin recrear nada)
#   5 recreación con el override de logs (--force-recreate: conserva el volumen de datos; no hay down ni -v)
#   6 salud (si no, revierte a la config base, rc 5) · 7 límite aplicado y comprobación de migraciones (si no, revierte, rc 6)
# Vuelta atrás: recrea con la configuración base (sin override). NO restaura datos: para eso está el backup verificado.
# Variables: DS_OPS_PROJECT, DS_OPS_COMPOSE_FILE, DS_OPS_LOG_OVERRIDE_FILE, DS_OPS_DB_SERVICE, DS_OPS_DB_NAME,
#   DS_OPS_DB_USER, DS_OPS_DB_IMAGE, DS_OPS_BACKUP_DIR, DS_OPS_STATE_DIR, DS_OPS_WINDOW_UTC (inicio-fin),
#   DS_OPS_HEALTH_TIMEOUT_S, DS_OPS_RESTORE_TIMEOUT_S, DS_OPS_MIGRATION_CHECK_CMD (ejecutable, rc 0 = sin migraciones pendientes),
#   DS_OPS_BACKUP_KEY_FILE (clave de cifrado de la copia previa, ver db-backup-verify.sh).
# Códigos: 0 ok, plan, already_applied o rollback_ok · 2 uso, configuración o confirmación ·
#   3 backup no verificado · 4 fuera de ventana · 5 BD no sana tras recrear (revertida) ·
#   6 límite no aplicado o migraciones fallidas (revertida) · 7 vuelta atrás fallida (intervención manual)
HERE=$(cd "$(dirname "$0")" && pwd)
. "$HERE/lib-ops.sh"

MODE="${1:-plan}"
case "$MODE" in plan|apply|rollback) ;; *) ops_die "uso: db-log-window.sh [plan|apply|rollback]" 2 ;; esac
ops_require_env DS_OPS_PROJECT DS_OPS_COMPOSE_FILE DS_OPS_LOG_OVERRIDE_FILE DS_OPS_DB_SERVICE DS_OPS_DB_NAME \
  DS_OPS_DB_USER DS_OPS_DB_IMAGE DS_OPS_BACKUP_DIR DS_OPS_STATE_DIR DS_OPS_WINDOW_UTC DS_OPS_HEALTH_TIMEOUT_S \
  DS_OPS_RESTORE_TIMEOUT_S DS_OPS_MIGRATION_CHECK_CMD DS_OPS_BACKUP_KEY_FILE
[ -f "$DS_OPS_COMPOSE_FILE" ] || ops_die "db_window=refused reason=compose_missing" 2
[ -f "$DS_OPS_LOG_OVERRIDE_FILE" ] || ops_die "db_window=refused reason=override_missing" 2
[ -x "$DS_OPS_MIGRATION_CHECK_CMD" ] || ops_die "db_window=refused reason=migration_check_not_executable" 2

compose() { docker compose -p "$DS_OPS_PROJECT" -f "$DS_OPS_COMPOSE_FILE" "$@"; }
compose_with_logs() { docker compose -p "$DS_OPS_PROJECT" -f "$DS_OPS_COMPOSE_FILE" -f "$DS_OPS_LOG_OVERRIDE_FILE" "$@"; }

# Un único contenedor de la BD en el proyecto. Deja el id en DB_CID.
find_db() {
  local ids n
  ids=$(docker ps -aq --no-trunc --filter "label=com.docker.compose.project=$DS_OPS_PROJECT" \
    --filter "label=com.docker.compose.service=$DS_OPS_DB_SERVICE") || ops_die "db_window=refused reason=docker_ps_failed" 1
  n=$(printf '%s\n' "$ids" | grep -c . || true)
  [ "$n" -eq 1 ] || ops_die "db_window=refused reason=database_containers count=$n" 2
  DB_CID=$(printf '%s\n' "$ids" | grep .)
}

current_logcfg() { docker inspect --format '{{json .HostConfig.LogConfig}}' "$DB_CID" || ops_die "db_window=refused reason=inspect_failed" 1; }

has_rotation() { # $1 = LogConfig en JSON
  [[ "$1" == *'"max-size":"50m"'* && "$1" == *'"max-file":"5"'* ]]
}

wait_healthy() {
  local deadline st cid
  deadline=$(( $(date +%s) + DS_OPS_HEALTH_TIMEOUT_S ))
  while :; do
    cid=$(compose ps -q "$DS_OPS_DB_SERVICE" | head -n 1)
    if [ -n "$cid" ]; then
      st=$(docker inspect --format '{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}' "$cid") || return 1
      [ "$st" = healthy ] && return 0
    fi
    (( $(date +%s) < deadline )) || return 1
    sleep 1
  done
}

# Vuelta atrás: config base sin override. Devuelve 1 si no queda sana.
revert_base() {
  compose up -d --no-deps --force-recreate "$DS_OPS_DB_SERVICE" >/dev/null || return 1
  wait_healthy
}

record() { # $1 = resultado
  mkdir -p "$DS_OPS_STATE_DIR" && printf '%s\t%s\t%s\n' "$(ops_utc_iso)" "$MODE" "$1" >> "$DS_OPS_STATE_DIR/db-window.tsv"
}

# Tras una recreación fallida: vuelta atrás y salida con el código indicado.
fail_reverted() { # $1 = código, $2 = motivo
  echo "db_window=refused reason=$2" >&2
  if revert_base; then
    echo "db_window=reverted"
    record "reverted_$2"
    exit "$1"
  fi
  echo "db_window=revert_failed (intervención manual: rollback)" >&2
  record "revert_failed"
  exit 7
}

case "$MODE" in
  plan)
    find_db
    if has_rotation "$(current_logcfg)"; then st=already_applied; else st=pending; fi
    echo "db_window=plan cid=${DB_CID:0:12} state=$st window=$DS_OPS_WINDOW_UTC"
    echo "db_window=plan steps=window,backup_verified,recreate_with_log_override,health,log_check,migration_check"
    echo "db_window=plan apply_requires=DS_OPS_CONFIRM=RECREAR-BD-LOGS (sin efectos)"
    exit 0 ;;

  rollback)
    find_db
    revert_base || { echo "db_window=revert_failed" >&2; record revert_failed; exit 7; }
    echo "db_window=rollback_ok"
    record rollback_ok
    exit 0 ;;

  apply)
    [ "${DS_OPS_CONFIRM:-}" = RECREAR-BD-LOGS ] || ops_die "db_window=refused reason=confirmation_missing" 2
    ops_in_window "$DS_OPS_WINDOW_UTC"
    case $? in
      0) ;;
      2) ops_die "db_window=refused reason=window_format" 2 ;;
      *) ops_die "db_window=refused reason=outside_window" 4 ;;
    esac

    find_db
    if has_rotation "$(current_logcfg)"; then
      echo "db_window=already_applied cid=${DB_CID:0:12}"
      exit 0
    fi

    if ! backup_out=$(DS_OPS_DB_CID="$DB_CID" bash "$HERE/db-backup-verify.sh" backup); then
      echo "$backup_out"
      ops_die "db_window=refused reason=backup_not_verified (no se ha recreado nada)" 3
    fi
    echo "$backup_out"

    if ! compose_with_logs up -d --no-deps --force-recreate "$DS_OPS_DB_SERVICE" >/dev/null; then
      fail_reverted 5 recreate_failed
    fi
    if ! wait_healthy; then
      fail_reverted 5 unhealthy_after_recreate
    fi

    find_db
    if ! has_rotation "$(current_logcfg)"; then
      fail_reverted 6 log_rotation_not_applied
    fi
    if ! "$DS_OPS_MIGRATION_CHECK_CMD" >/dev/null 2>&1; then
      fail_reverted 6 migration_check_failed
    fi

    record ok
    echo "db_window=ok cid=${DB_CID:0:12} log_rotation=applied migrations=ok"
    exit 0 ;;
esac
