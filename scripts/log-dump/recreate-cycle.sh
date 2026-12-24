#!/usr/bin/env bash
# Recreación periódica de los contenedores controlados (dictamen 29, E.3 condición 1; persistent-logs-dump.md §20).
# El json-file de Docker solo rota por tamaño y su fichero activo no tiene límite de edad. Para acotarlo a 30 días sin
# tocar el fichero que dockerd tiene abierto, se recrea el contenedor: docker rm elimina su carpeta de logs.
#
# Modos:
#   full      ciclo semanal (temporizador diario en la ventana DS_LOG_RECREATE_WINDOW_UTC_HOURS, antes del volcado de
#             las 04:15). Recrea todos los servicios de DS_LOG_RECREATE_SERVICES, en ese orden. Periodo mínimo de 7 días
#             entre ciclos correctos; si un día falla, el siguiente se reintenta.
#   over-age  despliegue: recrea los servicios con líneas de más de 30 días o sin fecha. Si uno se recrea, se recrean
#             también los posteriores de la lista (dependencias, p. ej. auditor → worker). Retira los contenedores
#             parados del proyecto que tengan esas líneas (no están en marcha, no se recrean).
#
# Orden y motivo: base de datos primero (los servicios de aplicación reconectan al recrearse después), auditor antes
# que el worker (el worker usa su socket), web (edge) el último.
#
# Puerta fail-closed: antes de cualquier efecto, DS_LOG_RECREATE_GATE (verify + dump) debe salir 0; si no, no se recrea
# nada ni se archiva nada. Legal hold (dictamen 31): no impide la recreación; antes se aíslan en copia protegida los
# registros del caso (hold-copy.sh). Si la copia no se crea y verifica, no se borra nada (código 9).
# Cada servicio se comprueba tras recrearse (health o estado running). Si no queda sano, se vuelve a levantar una vez
# (reversión con la misma configuración e imagen del compose) y el ciclo se detiene.
#
# Códigos: 0 ok o nada que hacer · 2 uso/configuración · 3 puerta de volcado fallida · 4 fuera de ventana (full) ·
#          5 servicio no sano (reversión intentada, ciclo detenido) · 6 comprobación posterior fallida ·
#          7 reservado (ya no se usa: el legal hold no bloquea) · 8 servicio controlado en marcha sin orden de recreación
#          (o base de datos con líneas viejas) · 9 copia protegida de un legal hold no creada o no verificada.
# error_log de nginx: antes de recrear el servicio web, error.log se archiva como error.log.<AAAAMMDDTHHMMSSZ> y se
# eliminan por nombre los archivos de más de 30 días.
HERE=$(cd "$(dirname "$0")" && pwd)
. "$HERE/common.sh"

MODE="${1:-}"
case "$MODE" in
  full|over-age|plan) ;;
  *) echo "uso: recreate-cycle.sh full|over-age|plan" >&2; exit 2 ;;
esac
# plan: solo el inventario (sin efectos). El despliegue lo ejecuta antes de construir o levantar nada, para no quedar a
# medias si la base de datos tiene líneas viejas (riesgo RO §21, punto 4).
require_env DS_LOG_DUMP_DOCKER_LOG_DIR DS_LOG_DUMP_STATE_DIR DS_LOG_DUMP_PROJECT DS_LOG_NGINX_ERROR_DIR \
  DS_LOG_RECREATE_COMPOSE_FILE DS_LOG_RECREATE_SERVICES DS_LOG_RECREATE_NGINX_SERVICE DS_LOG_RECREATE_GATE \
  DS_LOG_RECREATE_HEALTH_TIMEOUT_S DS_LOG_RECREATE_STABLE_S DS_LOG_RECREATE_WINDOW_UTC_HOURS DS_LOG_HOLD_DIR \
  DS_LOG_DUMP_CERT_FILE DS_LOG_JSON_FAIL_BYTES

read -r -a SERVICES_ORDER <<< "$DS_LOG_RECREATE_SERVICES"
[ "${#SERVICES_ORDER[@]}" -gt 0 ] || die "DS_LOG_RECREATE_SERVICES está vacía"
# Decisión del desarrollador (E2): la base de datos nunca se recrea ni se reinicia. Se rechaza en la configuración.
for s in "${SERVICES_ORDER[@]}"; do
  if [ "$s" = "$DB_SERVICE" ]; then
    echo "recreate=refused reason=database_never_recreated service=$s (quítala de DS_LOG_RECREATE_SERVICES)" >&2
    exit 2
  fi
done
PERIOD_SECONDS=$((7 * 86400))
shopt -s nullglob

now=$(now_epoch)
STATE="$DS_LOG_DUMP_STATE_DIR/recreate.tsv"
HOLDS="$DS_LOG_DUMP_STATE_DIR/holds.tsv"

compose() { docker compose -p "$DS_LOG_DUMP_PROJECT" -f "$DS_LOG_RECREATE_COMPOSE_FILE" "$@"; }

active_hold() { [ -f "$HOLDS" ] && awk -F'\t' '$10 == "-" { found = 1 } END { exit !found }' "$HOLDS"; }

in_list() {
  local s
  for s in "${SERVICES_ORDER[@]}"; do [ "$s" = "$1" ] && return 0; done
  return 1
}

# Espera a que el servicio esté sano (si tiene healthcheck) o en ejecución (si no lo tiene).
#   Con healthcheck: solo «healthy». Sin healthcheck (Health ausente, estado «running»): solo si no reinicia durante
#   DS_LOG_RECREATE_STABLE_S segundos seguidos (E-5: un bucle de reinicios no es un servicio sano).
wait_healthy() {
  local svc=$1 cid st restarts now_s deadline seen_restarts="" stable_since=0
  deadline=$(( $(date +%s) + DS_LOG_RECREATE_HEALTH_TIMEOUT_S ))
  while :; do
    cid=$(compose ps -q "$svc") || return 1
    [ -n "$cid" ] || return 1
    st=$(docker inspect --format '{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}' "$cid") || return 1
    now_s=$(date +%s)
    case "$st" in
      healthy) return 0 ;;
      running)
        restarts=$(docker inspect --format '{{.RestartCount}}' "$cid") || return 1
        if [ "$restarts" != "$seen_restarts" ]; then seen_restarts=$restarts; stable_since=$now_s; fi
        (( now_s - stable_since >= DS_LOG_RECREATE_STABLE_S )) && return 0
        ;;
    esac
    (( now_s < deadline )) || return 1
    sleep 1
  done
}

recreate_service() {
  local svc=$1
  compose up -d --no-deps --force-recreate "$svc" >/dev/null || return 1
  wait_healthy "$svc"
}

prune_nginx_archives() {
  local cutstamp f base
  cutstamp=$(date -u -d "@$(( now - LOG_RETENTION_SECONDS ))" +%Y%m%dT%H%M%SZ)
  for f in "$DS_LOG_NGINX_ERROR_DIR"/error.log.*; do
    base=${f##*/error.log.}
    [[ "$base" =~ ^[0-9]{8}T[0-9]{6}Z$ ]] || continue
    if [[ "$base" < "$cutstamp" ]]; then
      rm -f -- "$f" || die "no se puede borrar un archivo de nginx"
      echo "nginx_archive_pruned=$(basename "$f")"
    fi
  done
}

finish() {
  prune_nginx_archives
  if ! bash "$HERE/check-retention.sh"; then
    echo "cycle=check_failed mode=$MODE" >&2
    exit 6
  fi
  if [ "$MODE" = full ]; then
    printf '%s\tok\n' "$now" >> "$STATE"
  fi
  echo "cycle=ok mode=$MODE"
  exit 0
}

if [ "$MODE" = full ]; then
  hour=$((10#$(date -u -d "@$now" +%H)))
  IFS=- read -r w0 w1 <<< "$DS_LOG_RECREATE_WINDOW_UTC_HOURS"
  [[ "$w0" =~ ^[0-9]{1,2}$ && "$w1" =~ ^[0-9]{1,2}$ ]] || die "DS_LOG_RECREATE_WINDOW_UTC_HOURS mal formada (formato inicio-fin, p. ej. 3-4)"
  if (( hour < 10#$w0 || hour >= 10#$w1 )); then
    echo "recreate=skipped reason=outside_window hour=$hour"
    exit 4
  fi
  if [ -s "$STATE" ]; then
    last=$(awk -F'\t' '$2 == "ok" { l = $1 } END { print l }' "$STATE")
    if [ -n "$last" ] && (( now - last < PERIOD_SECONDS )); then
      echo "recreate=skipped reason=period"
      exit 0
    fi
  fi
fi

# Inventario de contenedores controlados: servicio, estado y líneas de más de 30 días o sin fecha.
cut=$(retention_cut)
ids=$(controlled_container_ids)
declare -A svc_of=() running_of=() bad_of=()
while IFS= read -r id; do
  [ -n "$id" ] || continue
  svc=$(docker inspect --format '{{index .Config.Labels "com.docker.compose.service"}}' "$id") || die "no se puede inspeccionar un contenedor"
  running=$(docker inspect --format '{{.State.Running}}' "$id") || die "no se puede inspeccionar un contenedor"
  logs=("$DS_LOG_DUMP_DOCKER_LOG_DIR/$id"/*-json.log*)
  res=$(json_scan "$cut" "${logs[@]}") || die "fallo al contar logs de un contenedor"
  read -r old unk _ <<< "$res"
  svc_of[$id]=$svc
  running_of[$id]=$running
  bad_of[$id]=$((old + unk))
  if [ "$svc" = "$DB_SERVICE" ] && [ "${bad_of[$id]}" -gt 0 ]; then
    # Sin reinicio no hay forma de acotar su json-file por edad: se informa y no se toca nada (sin efectos).
    echo "recreate=refused reason=database_over_age service=$svc old_or_unknown=${bad_of[$id]}" >&2
    exit 8
  fi
done <<< "$ids"

if [ "$MODE" = plan ]; then
  echo "recreate=plan ok (sin efectos)"
  exit 0
fi

targets=()
removals=()
if [ "$MODE" = full ]; then
  targets=("${SERVICES_ORDER[@]}")
else
  declare -A need=()
  for id in "${!svc_of[@]}"; do
    [ "${bad_of[$id]}" -gt 0 ] || continue
    svc=${svc_of[$id]}
    if [ "${running_of[$id]}" = true ]; then
      in_list "$svc" || { echo "recreate=refused reason=unlisted_running service=$svc" >&2; exit 8; }
      need[$svc]=1
    elif in_list "$svc"; then
      need[$svc]=1
    else
      removals+=("$id")
    fi
  done
  first=-1
  for i in "${!SERVICES_ORDER[@]}"; do
    if [ -n "${need[${SERVICES_ORDER[$i]}]:-}" ]; then first=$i; break; fi
  done
  [ "$first" -lt 0 ] || targets=("${SERVICES_ORDER[@]:$first}")
fi

if [ "${#targets[@]}" -eq 0 ] && [ "${#removals[@]}" -eq 0 ]; then
  echo "recreate=none mode=$MODE"
  finish
fi

# Retirada de contenedores ya parados (no hay escritura en curso): puerta de volcado y copia de holds de cada uno y solo
# después docker rm. Sin parada previa porque ya están parados.
if [ "${#removals[@]}" -gt 0 ]; then
  bash "$DS_LOG_RECREATE_GATE" || { echo "recreate=refused reason=dump_gate" >&2; exit 3; }
  for id in "${removals[@]}"; do
    bash "$HERE/hold-copy.sh" "$id" "${svc_of[$id]}" "$DS_LOG_DUMP_DOCKER_LOG_DIR/$id" \
      || { echo "recreate=refused reason=hold_copy_failed service=${svc_of[$id]} (no se ha borrado nada)" >&2; exit 9; }
  done
  for id in "${removals[@]}"; do
    docker rm "$id" >/dev/null || die "no se puede retirar un contenedor parado"
    echo "removed_stopped=$id"
  done
fi

# Servicios: servicio a servicio. Cada uno se para, se vuelca y se copian sus holds (pre-replace.sh) y solo después se
# recrea. Así no hay escritura sin volcar entre el volcado y la sustitución (E-1).
for svc in "${targets[@]}"; do
  echo "aviso=indisponibilidad_temporal service=$svc"
  pre_rc=0
  bash "$HERE/pre-replace.sh" "$svc" || pre_rc=$?
  if [ "$pre_rc" -ne 0 ]; then echo "recreate=refused service=$svc rc=$pre_rc" >&2; exit "$pre_rc"; fi
  if [ "$svc" = "$DS_LOG_RECREATE_NGINX_SERVICE" ] && [ -f "$DS_LOG_NGINX_ERROR_DIR/error.log" ]; then
    # Dictamen 34 A4: primero la copia protegida del error_log activo (si un hold lo cubre); después, el archivo.
    ngx_cid=$(compose ps -q "$svc" | head -n 1) || die "no se puede identificar el contenedor de nginx"
    bash "$HERE/hold-copy.sh" "${ngx_cid:-sin-cid}" "$svc" "$DS_LOG_NGINX_ERROR_DIR" error_nginx \
      || { echo "recreate=refused reason=nginx_hold_copy_failed (no se ha archivado nada)" >&2; exit 9; }
    mv -- "$DS_LOG_NGINX_ERROR_DIR/error.log" "$DS_LOG_NGINX_ERROR_DIR/error.log.$(date -u -d "@$now" +%Y%m%dT%H%M%SZ)" \
      || die "no se puede archivar el error_log de nginx"
  fi
  if recreate_service "$svc"; then
    echo "recreated=$svc"
    continue
  fi
  echo "aviso=no_sano service=$svc se_revierte" >&2
  if recreate_service "$svc"; then
    echo "reverted=$svc" >&2
  else
    echo "reverted=failed service=$svc" >&2
  fi
  exit 5
done

finish
