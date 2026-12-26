#!/usr/bin/env bash
# Ventana de recreación del contenedor de la BD para pasar sus registros a journald (override de logs).
# Modos: plan (por defecto, sin efectos) · apply (DS_OPS_CONFIRM=RECREAR-BD-LOGS dentro de DS_OPS_WINDOW_UTC) · rollback.
# Orden de apply, cada paso falla cerrado:
#   1 confirmación y ventana · 2 un único contenedor de la BD · 3 si ya escribe en journald, sale (idempotente)
#   Antes de tocar nada (también en plan y rollback): secretos de la BD presentes, y el contenedor nuevo tendría el mismo
#   volumen, PGDATA e imagen que el que corre. En plan y apply, además, el daemon admite journald y el override lo pone.
#   Si no, rc 8.
#   4 backup verificado (db-backup-verify.sh; si no verifica, rc 3 sin recrear nada)
#   5 recreación con el override de logs (--force-recreate: conserva el volumen de datos; no hay down ni -v)
#   6 salud (si no, revierte a la config base, rc 5) · 7 driver journald aplicado y las mismas tablas que antes (si no, revierte, rc 6)
# Vuelta atrás: recrea con la configuración base (sin override). NO restaura datos: para eso está el backup verificado.
# Variables: DS_OPS_PROJECT, DS_OPS_COMPOSE_FILE, DS_OPS_LOG_OVERRIDE_FILE, DS_OPS_DB_SERVICE, DS_OPS_DB_NAME,
#   DS_OPS_DB_USER, DS_OPS_DB_IMAGE, DS_OPS_BACKUP_DIR, DS_OPS_STATE_DIR, DS_OPS_WINDOW_UTC (inicio-fin),
#   DS_OPS_HEALTH_TIMEOUT_S, DS_OPS_RESTORE_TIMEOUT_S, DS_OPS_BACKUP_KEY_FILE (clave de cifrado de la copia previa, ver
#   db-backup-verify.sh), DS_OPS_DB_VOLUME (volumen de datos que debe estar montado: development-security-postgres-pg19)
#   y DEVELOPMENT_SECURITY_SECRETS_DIR (/opt/desarrollo-seguro/secrets): sin ella el compose busca los secretos dentro de
#   la release, y fallan la recreación y la vuelta atrás. En el host solo hacen falta bash, docker y openssl.
# Códigos: 0 ok, plan, already_applied o rollback_ok · 2 uso, configuración o confirmación ·
#   3 backup no verificado · 4 fuera de ventana · 5 BD no sana tras recrear (revertida) ·
#   6 driver no aplicado o BD distinta tras recrear (revertida) · 7 vuelta atrás fallida (intervención manual) ·
#   8 precondición no cumplida (no se ha tocado nada)
HERE=$(cd "$(dirname "$0")" && pwd)
. "$HERE/lib-ops.sh"

MODE="${1:-plan}"
case "$MODE" in plan|apply|rollback) ;; *) ops_die "uso: db-log-window.sh [plan|apply|rollback]" 2 ;; esac
ops_require_env DS_OPS_PROJECT DS_OPS_COMPOSE_FILE DS_OPS_LOG_OVERRIDE_FILE DS_OPS_DB_SERVICE DS_OPS_DB_NAME \
  DS_OPS_DB_USER DS_OPS_DB_IMAGE DS_OPS_BACKUP_DIR DS_OPS_STATE_DIR DS_OPS_WINDOW_UTC DS_OPS_HEALTH_TIMEOUT_S \
  DS_OPS_RESTORE_TIMEOUT_S DS_OPS_BACKUP_KEY_FILE DS_OPS_DB_VOLUME DEVELOPMENT_SECURITY_SECRETS_DIR
export DEVELOPMENT_SECURITY_SECRETS_DIR
[ -f "$DS_OPS_COMPOSE_FILE" ] || ops_die "db_window=refused reason=compose_missing" 2
[ -f "$DS_OPS_LOG_OVERRIDE_FILE" ] || ops_die "db_window=refused reason=override_missing" 2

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

uses_journald() { # $1 = LogConfig en JSON
  [[ "$1" == *'"Type":"journald"'* ]]
}

refuse() { ops_die "db_window=refused reason=$1 (no se ha tocado nada)" 8; }

# Lee de la salida canónica de `compose config <servicio>` la imagen, PGDATA y el volumen de datos (nombre y destino).
# $1 = servicio; entrada estándar = YAML. Deja una línea «clave valor» por dato.
config_facts() {
  awk -v db="$1" '
    function val(s) { sub(/^[^:]*:[ ]*/, "", s); gsub(/^"|"$/, "", s); return s }
    /^[a-z]/ { section = $1; next }
    section == "services:" && /^  [^ ]/ { svc = $1; sub(/:$/, "", svc); next }
    section == "services:" && svc == db && /^    [^ -]/ { key = $1 }
    section == "services:" && svc == db && /^    image:/ { print "image", val($0) }
    section == "services:" && svc == db && key == "logging:" && /^      driver:/ { print "logdriver", val($0) }
    section == "services:" && svc == db && key == "environment:" && /^      PGDATA:/ { print "pgdata", val($0) }
    section == "services:" && svc == db && key == "volumes:" && /^      - type:/ { type = $3; src = "" }
    section == "services:" && svc == db && key == "volumes:" && type == "volume" && /^        source:/ { src = val($0) }
    section == "services:" && svc == db && key == "volumes:" && type == "volume" && /^        target:/ { n++; source[n] = src; target[n] = val($0) }
    section == "volumes:" && /^  [^ ]/ { vol = $1; sub(/:$/, "", vol) }
    section == "volumes:" && /^    name:/ { name[vol] = val($0) }
    END { for (i = 1; i <= n; i++) print "volume", name[source[i]], target[i] }
  '
}

# Solo lectura. Comprueba que se puede recrear (y volver atrás) y que el contenedor nuevo montaría y ejecutaría lo mismo
# que el que corre. $1 = función de compose (compose o compose_with_logs).
preflight() {
  local s cfg facts image pgdata volume run_image run_id run_pgdata run_volume tag_id driver
  [[ "$DEVELOPMENT_SECURITY_SECRETS_DIR" == /* ]] || refuse secrets_dir_not_absolute
  for s in development_security_admin_password development_security_database_tls.crt development_security_database_tls.key; do
    [ -s "$DEVELOPMENT_SECURITY_SECRETS_DIR/$s" ] || refuse "secret_missing name=$s"
  done
  cfg=$("$1" config "$DS_OPS_DB_SERVICE") || refuse compose_config_failed
  facts=$(printf '%s\n' "$cfg" | config_facts "$DS_OPS_DB_SERVICE")
  if [ "$1" = compose_with_logs ]; then
    docker info --format '{{range .Plugins.Log}}{{println .}}{{end}}' | grep -qx journald || refuse journald_unavailable
    driver=$(printf '%s\n' "$facts" | sed -n 's/^logdriver //p')
    [ "$driver" = journald ] || refuse "log_driver_mismatch compose=${driver:-none}"
  fi
  image=$(printf '%s\n' "$facts" | sed -n 's/^image //p')
  pgdata=$(printf '%s\n' "$facts" | sed -n 's/^pgdata //p')
  volume=$(printf '%s\n' "$facts" | sed -n 's/^volume //p')
  run_image=$(docker inspect --format '{{.Config.Image}}' "$DB_CID") || refuse inspect_failed
  run_id=$(docker inspect --format '{{.Image}}' "$DB_CID") || refuse inspect_failed
  run_pgdata=$(docker inspect --format '{{range .Config.Env}}{{println .}}{{end}}' "$DB_CID" | sed -n 's/^PGDATA=//p') || refuse inspect_failed
  run_volume=$(docker inspect --format '{{range .Mounts}}{{if eq .Type "volume"}}{{println .Name .Destination}}{{end}}{{end}}' "$DB_CID" | grep .) \
    || refuse "volume_mismatch expected=$DS_OPS_DB_VOLUME running=none"
  [[ "$run_volume" == "$DS_OPS_DB_VOLUME "* && "$run_volume" != *$'\n'* ]] \
    || refuse "volume_mismatch expected=$DS_OPS_DB_VOLUME running=${run_volume//$'\n'/,}"
  [ "$volume" = "$run_volume" ] || refuse "volume_mismatch expected=$DS_OPS_DB_VOLUME compose=${volume//$'\n'/,}"
  [ -n "$run_pgdata" ] && [ "$pgdata" = "$run_pgdata" ] || refuse "pgdata_mismatch running=$run_pgdata compose=$pgdata"
  [[ "$run_pgdata" == "${run_volume#* }"/* ]] || refuse "pgdata_outside_volume running=$run_pgdata"
  [ "$image" = "$run_image" ] || refuse "image_mismatch running=$run_image compose=$image"
  tag_id=$(docker image inspect --format '{{.Id}}' "$image") || refuse "image_mismatch missing=$image"
  [ "$tag_id" = "$run_id" ] || refuse "image_mismatch tag=$image running_id=$run_id tag_id=$tag_id"
}

# Tablas de usuario de la base: prueba, sin nada en el host, que el contenedor nuevo abre los mismos datos.
db_tables() {
  docker exec "$DB_CID" psql -X -A -t -h /run/postgresql -U "$DS_OPS_DB_USER" -d "$DS_OPS_DB_NAME" \
    -c "select count(*) from information_schema.tables where table_schema not in ('pg_catalog','information_schema')" \
    | tr -d '[:space:]'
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
  compose up -d --no-deps --no-build --pull never --force-recreate "$DS_OPS_DB_SERVICE" >/dev/null || return 1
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
    preflight compose_with_logs
    if uses_journald "$(current_logcfg)"; then st=already_applied; else st=pending; fi
    echo "db_window=plan cid=${DB_CID:0:12} state=$st window=$DS_OPS_WINDOW_UTC"
    echo "db_window=plan preflight=ok steps=preflight,window,backup_verified,recreate_with_log_override,health,log_check,database_check"
    echo "db_window=plan apply_requires=DS_OPS_CONFIRM=RECREAR-BD-LOGS (sin efectos)"
    exit 0 ;;

  rollback)
    find_db
    preflight compose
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
    if uses_journald "$(current_logcfg)"; then
      echo "db_window=already_applied cid=${DB_CID:0:12}"
      exit 0
    fi

    preflight compose_with_logs
    # La vuelta atrás usa la configuración base: se comprueba ahora, no cuando ya haga falta.
    preflight compose
    tables_before=$(db_tables) && [[ "$tables_before" =~ ^[1-9][0-9]*$ ]] || refuse database_unreadable

    if ! backup_out=$(DS_OPS_DB_CID="$DB_CID" bash "$HERE/db-backup-verify.sh" backup); then
      echo "$backup_out"
      ops_die "db_window=refused reason=backup_not_verified (no se ha recreado nada)" 3
    fi
    echo "$backup_out"

    if ! compose_with_logs up -d --no-deps --no-build --pull never --force-recreate "$DS_OPS_DB_SERVICE" >/dev/null; then
      fail_reverted 5 recreate_failed
    fi
    if ! wait_healthy; then
      fail_reverted 5 unhealthy_after_recreate
    fi

    find_db
    if ! uses_journald "$(current_logcfg)"; then
      fail_reverted 6 log_driver_not_applied
    fi
    tables_after=$(db_tables) || tables_after=""
    if [ "$tables_after" != "$tables_before" ]; then
      fail_reverted 6 database_check_failed
    fi

    record ok
    echo "db_window=ok cid=${DB_CID:0:12} log_driver=journald tables=$tables_after"
    exit 0 ;;
esac
