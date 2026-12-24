#!/bin/sh
# Activación de logging_collector en PostgreSQL (rotación por edad de su log) con UN reinicio planificado.
# NO SE EJECUTA desde el repositorio ni en ningún host por este fichero: lo lanza el coordinador en el VPS con visto
# bueno explícito. Especificación: persistent-logs-dump.md §20.5 y agentic-guidelines/desarrollo-seguro/persistent-logs-dump.md.
#
# Uso:  db-logging-collector.sh check   → solo comprobaciones previas (no reinicia, no cambia nada)
#       db-logging-collector.sh apply   → guarda valores previos, ALTER SYSTEM, UN reinicio, comprobaciones posteriores
#       db-logging-collector.sh revert  → restaura los valores previos guardados, UN reinicio, comprobación
#       db-logging-collector.sh quiet   → log_connections y log_disconnections a off recargando la configuración (sin reinicio)
# NOTA (datos reales, 2026-12-24): PostgreSQL escribe a su json-file; el volumen es ~0,005 MB/h. apply/revert NO se
# recomiendan: logging_collector solo se activaría si se justifica como lo más simple. Ver persistent-logs-dump.md §20.9.
# Códigos: 0 ok · 2 configuración · 4 fuera de ventana · 5 comprobación previa fallida · 6 falta aprobación ·
#          7 ya aplicado (no se reinicia otra vez) · 8 comprobación posterior fallida → revertido (rc 0 de revert) ·
#          9 comprobación posterior fallida y la reversión también falla (intervención manual).
# Variables (todas obligatorias, sin valores por defecto):
#   DS_DB_CONTAINER, DS_DB_SUPERUSER, DS_DB_STATE_DIR (fuera del volumen de datos),
#   DS_DB_WINDOW_UTC_HOURS (p. ej. 02-04), DS_DB_MAX_ACTIVE_SESSIONS, DS_DB_MIN_FREE_KB,
#   DS_DB_APPROVAL (identificador de la aprobación del coordinador; solo para apply)
# Parámetros que se fijan: logging_collector=on, log_directory=log, log_filename=postgresql-%Y-%m-%d.log,
#   log_rotation_age=1d, log_rotation_size=0 (solo rotación por edad), log_truncate_on_rotation=on, log_file_mode=0640.
set -eu

KEYS="logging_collector log_destination log_directory log_filename log_rotation_age log_rotation_size log_truncate_on_rotation log_file_mode"

die() { echo "db-logging-collector: $*" >&2; exit "$1"; }
need() { eval "v=\${$1-}"; [ -n "$v" ] || die 2 "falta la variable $1"; }

mode=${1-}
case "$mode" in check|apply|revert|quiet) ;; *) die 2 "uso: $0 check|apply|revert|quiet" ;; esac
for v in DS_DB_CONTAINER DS_DB_SUPERUSER DS_DB_STATE_DIR DS_DB_WINDOW_UTC_HOURS DS_DB_MAX_ACTIVE_SESSIONS DS_DB_MIN_FREE_KB; do need "$v"; done
[ "$mode" != apply ] || [ -n "${DS_DB_APPROVAL-}" ] || die 6 "falta DS_DB_APPROVAL (aprobación del coordinador)"

C=$DS_DB_CONTAINER
U=$DS_DB_SUPERUSER
S=$DS_DB_STATE_DIR
MARKER="$S/applied"
SNAP="$S/settings.before"
mkdir -p "$S"

q() { docker exec "$C" psql -X -U "$U" -d postgres -v ON_ERROR_STOP=1 -qAt -c "$1"; }
ready() {
  i=0
  while [ "$i" -lt 60 ]; do
    docker exec "$C" pg_isready -U "$U" -d postgres >/dev/null 2>&1 && return 0
    i=$((i + 1)); sleep 1
  done
  return 1
}
in_window() {
  h=$(date -u +%H); h=${h#0}; h=${h:-0}
  start=${DS_DB_WINDOW_UTC_HOURS%-*}; end=${DS_DB_WINDOW_UTC_HOURS#*-}
  start=${start#0}; start=${start:-0}; end=${end#0}; end=${end:-0}
  [ "$h" -ge "$start" ] && [ "$h" -le "$end" ]
}
snapshot() {
  q "select name || '|' || setting || '|' || source from pg_settings where name in ('logging_collector','log_destination','log_directory','log_filename','log_rotation_age','log_rotation_size','log_truncate_on_rotation','log_file_mode') order by name"
}

precheck() {
  running=$(docker inspect -f '{{.State.Running}}' "$C" 2>/dev/null) || die 5 "no existe el contenedor $C"
  [ "$running" = true ] || die 5 "el contenedor $C no está en marcha"
  health=$(docker inspect -f '{{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}}' "$C")
  [ "$health" = healthy ] || [ "$health" = none ] || die 5 "salud de $C: $health"
  ver=$(q "show server_version_num")
  [ "$ver" -ge 190000 ] || die 5 "la versión $ver no es PostgreSQL 19"
  in_window || die 4 "fuera de la ventana DS_DB_WINDOW_UTC_HOURS=$DS_DB_WINDOW_UTC_HOURS (UTC ahora $(date -u +%H:%M))"
  active=$(q "select count(*) from pg_stat_activity where state = 'active' and pid <> pg_backend_pid()")
  [ "$active" -le "$DS_DB_MAX_ACTIVE_SESSIONS" ] || die 5 "sesiones activas $active > $DS_DB_MAX_ACTIVE_SESSIONS"
  datadir=$(q "show data_directory")
  free=$(docker exec "$C" df -Pk "$datadir" | awk 'NR==2 { print $4 }')
  [ "$free" -ge "$DS_DB_MIN_FREE_KB" ] || die 5 "espacio libre $free KB < $DS_DB_MIN_FREE_KB KB en el volumen de datos"
  echo "previa ok: PostgreSQL $ver, sesiones activas $active, libres ${free} KB, UTC $(date -u +%H:%M)"
}

restart_once() {
  docker restart "$C" >/dev/null
  ready || return 1
}

# Restaura los valores guardados en $SNAP: source=default → RESET; si no, SET al valor previo.
restore() {
  [ -s "$SNAP" ] || die 2 "no hay valores previos guardados en $SNAP"
  while IFS='|' read -r name setting source; do
    if [ "$source" = default ]; then
      q "ALTER SYSTEM RESET $name"
    else
      q "ALTER SYSTEM SET $name = '$setting'"
    fi
  done < "$SNAP"
  q "select pg_reload_conf()" >/dev/null
}

postcheck() {
  [ "$(q "show logging_collector")" = on ] || return 1
  [ "$(q "show log_rotation_age")" = 1d ] || return 1
  probe="E2-PROBE-$(date -u +%Y%m%dT%H%M%SZ)"
  q "do \$\$ begin raise log '$probe'; end \$\$" >/dev/null || return 1
  datadir=$(q "show data_directory")
  i=0
  while [ "$i" -lt 10 ]; do
    if docker exec "$C" sh -c "grep -rqs '$probe' '$datadir/log'"; then echo "$probe"; return 0; fi
    i=$((i + 1)); sleep 1
  done
  return 1
}

case "$mode" in
  check)
    precheck
    ;;
  apply)
    [ ! -e "$MARKER" ] || die 7 "ya aplicado ($(cat "$MARKER")); no se reinicia otra vez"
    precheck
    snapshot > "$SNAP"
    # Respaldo de postgresql.auto.conf tal cual (si no existe, queda vacío: ese es el estado previo).
    datadir=$(q "show data_directory")
    docker exec "$C" sh -c "if [ -f '$datadir/postgresql.auto.conf' ]; then cat '$datadir/postgresql.auto.conf'; fi" > "$S/postgresql.auto.conf.before"
    printf 'approval=%s applied_at=%s\n' "$DS_DB_APPROVAL" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" > "$MARKER"
    q "ALTER SYSTEM SET logging_collector = on"
    q "ALTER SYSTEM SET log_destination = 'stderr'"
    q "ALTER SYSTEM SET log_directory = 'log'"
    q "ALTER SYSTEM SET log_filename = 'postgresql-%Y-%m-%d.log'"
    q "ALTER SYSTEM SET log_rotation_age = '1d'"
    q "ALTER SYSTEM SET log_rotation_size = '0'"
    q "ALTER SYSTEM SET log_truncate_on_rotation = on"
    q "ALTER SYSTEM SET log_file_mode = '0640'"
    restart_once || { echo "reinicio fallido: revirtiendo" >&2; restore; restart_once || die 9 "reinicio de reversión fallido: intervención manual"; rm -f "$MARKER"; die 8 "reinicio fallido"; }
    if probe=$(postcheck); then
      echo "$probe"
      echo "aplicado: un reinicio, logging_collector=on, rotación 1d"
    else
      echo "comprobación posterior fallida: revirtiendo" >&2
      restore
      restart_once || die 9 "reinicio de reversión fallido: intervención manual"
      rm -f "$MARKER"
      die 8 "comprobación posterior fallida; revertido con un reinicio"
    fi
    ;;
  quiet)
    # Sin reinicio: log_connections y log_disconnections registran la IP del cliente. Solo se recarga la configuración.
    precheck
    q "ALTER SYSTEM SET log_connections = off"
    q "ALTER SYSTEM SET log_disconnections = off"
    q "select pg_reload_conf()" >/dev/null
    [ "$(q "show log_connections")" = off ] && [ "$(q "show log_disconnections")" = off ] || die 5 "log_connections/log_disconnections no quedaron en off"
    echo "quiet: log_connections y log_disconnections en off, sin reinicio"
    ;;
  revert)
    [ -s "$SNAP" ] || die 2 "no hay valores previos guardados en $SNAP"
    restore
    restart_once || die 9 "reinicio de reversión fallido: intervención manual"
    [ "$(q "show logging_collector")" = "$(awk -F'|' '$1=="logging_collector"{print $2}' "$SNAP")" ] || die 9 "logging_collector no coincide con el valor previo"
    rm -f "$MARKER"
    echo "revertido: un reinicio, valores previos restaurados"
    ;;
esac
