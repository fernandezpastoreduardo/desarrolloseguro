#!/usr/bin/env bash
# Guardia previa al despliegue: se ejecuta antes de cualquier `up`. Falla si el compose del despliegue cambiaría la
# configuración del contenedor de la BD en marcha: Compose recrearía entonces la BD fuera de la ventana y sin backup.
# Modo: si el contenedor lleva el marcador del override de logs (journald) (label ds.ops.log-rotation=v1, que pone la ventana),
# el conjunto de ficheros es base + override; si no, solo base. Así un despliegue antes y otro después de la ventana
# calculan el mismo hash que tiene el contenedor.
# Solo lee: compara el label com.docker.compose.config-hash con `docker compose config --hash` del mismo conjunto,
# resolviendo los montajes relativos contra el directorio de proyecto del contenedor (label working_dir): cada despliegue
# llega en una release nueva y, sin esto, ./docker/postgres-pg_hba.conf cambiaría de ruta y saldría siempre «blocked».
# Como la ruta deja de compararse, se compara el contenido de pg_hba.conf entre la release nueva y la del contenedor.
# Variables: DS_OPS_PROJECT, DS_OPS_COMPOSE_FILE, DS_OPS_DB_SERVICE; DS_OPS_LOG_OVERRIDE_FILE solo si el marcador existe.
# Salida: db_guard=ok mode=base|log-override · db_guard=no_container mode=base · db_guard=blocked ... mode=...
# Códigos: 0 ok o sin contenedor · 1 bloqueado: el despliegue cambiaría la BD · 2 uso, configuración o marcador desconocido
HERE=$(cd "$(dirname "$0")" && pwd)
. "$HERE/lib-ops.sh"

ops_require_env DS_OPS_PROJECT DS_OPS_COMPOSE_FILE DS_OPS_DB_SERVICE
[ -f "$DS_OPS_COMPOSE_FILE" ] || ops_die "db_guard=refused reason=compose_missing" 2

ids=$(docker ps -aq --no-trunc --filter "label=com.docker.compose.project=$DS_OPS_PROJECT" \
  --filter "label=com.docker.compose.service=$DS_OPS_DB_SERVICE") || ops_die "db_guard=refused reason=docker_ps_failed" 1
n=$(printf '%s\n' "$ids" | grep -c . || true)
if [ "$n" -eq 0 ]; then
  echo "db_guard=no_container mode=base"
  exit 0
fi
[ "$n" -eq 1 ] || ops_die "db_guard=refused reason=database_containers count=$n" 2
cid=$(printf '%s\n' "$ids" | grep .)

marker=$(docker inspect --format '{{index .Config.Labels "ds.ops.log-rotation"}}' "$cid") \
  || ops_die "db_guard=refused reason=inspect_failed" 1
case "$marker" in
  "")
    mode=base
    files=("$DS_OPS_COMPOSE_FILE") ;;
  v1)
    ops_require_env DS_OPS_LOG_OVERRIDE_FILE
    [ -f "$DS_OPS_LOG_OVERRIDE_FILE" ] || ops_die "db_guard=refused reason=override_missing" 2
    mode=log-override
    files=("$DS_OPS_COMPOSE_FILE" "$DS_OPS_LOG_OVERRIDE_FILE") ;;
  *) ops_die "db_guard=refused reason=marker_unknown" 2 ;;
esac
fargs=()
for f in "${files[@]}"; do fargs+=(-f "$f"); done

running=$(docker inspect --format '{{index .Config.Labels "com.docker.compose.config-hash"}}' "$cid") \
  || ops_die "db_guard=refused reason=inspect_failed mode=$mode" 1
workdir=$(docker inspect --format '{{index .Config.Labels "com.docker.compose.project.working_dir"}}' "$cid") \
  || ops_die "db_guard=refused reason=inspect_failed mode=$mode" 1
[[ "$workdir" == /* ]] || ops_die "db_guard=refused reason=working_dir_missing mode=$mode" 1
desired_all=$(docker compose -p "$DS_OPS_PROJECT" --project-directory "$workdir" "${fargs[@]}" config --hash="$DS_OPS_DB_SERVICE") \
  || ops_die "db_guard=refused reason=config_hash_failed mode=$mode" 1
desired=$(printf '%s\n' "$desired_all" | awk -v s="$DS_OPS_DB_SERVICE" '$1 == s { print $2 }')

[ -n "$running" ] || ops_die "db_guard=refused reason=running_hash_missing mode=$mode" 1
[ -n "$desired" ] || ops_die "db_guard=refused reason=desired_hash_missing mode=$mode" 1

hba=docker/postgres-pg_hba.conf
new_hba="$(dirname "$DS_OPS_COMPOSE_FILE")/$hba"
if [ "$running" = "$desired" ] && [ -f "$new_hba" ] && ! cmp -s "$new_hba" "$workdir/$hba"; then
  echo "db_guard=blocked reason=pg_hba_changed mode=$mode (la BD en marcha sigue con el fichero de $workdir)"
  exit 1
fi
if [ "$running" = "$desired" ]; then
  echo "db_guard=ok mode=$mode"
  exit 0
fi
echo "db_guard=blocked reason=db_config_would_recreate mode=$mode (el despliegue recrearía la BD fuera de la ventana)"
exit 1
