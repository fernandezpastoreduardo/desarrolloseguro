#!/usr/bin/env bash
# Guardia previa al despliegue: falla si el compose del despliegue cambiaría la configuración del contenedor de la BD
# en marcha. Compose recrearía entonces la BD fuera de la ventana y sin backup verificado.
# Solo lee: compara el label com.docker.compose.config-hash del contenedor con `docker compose config --hash`.
# Variables: DS_OPS_PROJECT, DS_OPS_COMPOSE_FILE (los mismos ficheros que usará el despliegue), DS_OPS_DB_SERVICE
# Códigos: 0 ok o sin contenedor · 1 bloqueado: el despliegue cambiaría la BD · 2 uso o configuración
HERE=$(cd "$(dirname "$0")" && pwd)
. "$HERE/lib-ops.sh"

ops_require_env DS_OPS_PROJECT DS_OPS_COMPOSE_FILE DS_OPS_DB_SERVICE
[ -f "$DS_OPS_COMPOSE_FILE" ] || ops_die "db_guard=refused reason=compose_missing" 2

ids=$(docker ps -aq --no-trunc --filter "label=com.docker.compose.project=$DS_OPS_PROJECT" \
  --filter "label=com.docker.compose.service=$DS_OPS_DB_SERVICE") || ops_die "db_guard=refused reason=docker_ps_failed" 1
n=$(printf '%s\n' "$ids" | grep -c . || true)
if [ "$n" -eq 0 ]; then
  echo "db_guard=no_container"
  exit 0
fi
[ "$n" -eq 1 ] || ops_die "db_guard=refused reason=database_containers count=$n" 2
cid=$(printf '%s\n' "$ids" | grep .)

running=$(docker inspect --format '{{index .Config.Labels "com.docker.compose.config-hash"}}' "$cid") \
  || ops_die "db_guard=refused reason=inspect_failed" 1
desired_all=$(docker compose -p "$DS_OPS_PROJECT" -f "$DS_OPS_COMPOSE_FILE" config --hash="$DS_OPS_DB_SERVICE") \
  || ops_die "db_guard=refused reason=config_hash_failed" 1
desired=$(printf '%s\n' "$desired_all" | awk -v s="$DS_OPS_DB_SERVICE" '$1 == s { print $2 }')

[ -n "$running" ] || ops_die "db_guard=refused reason=running_hash_missing" 1
[ -n "$desired" ] || ops_die "db_guard=refused reason=desired_hash_missing" 1

if [ "$running" = "$desired" ]; then
  echo "db_guard=ok"
  exit 0
fi
echo "db_guard=blocked reason=db_config_would_recreate (el despliegue recrearía la BD fuera de la ventana)"
exit 1
