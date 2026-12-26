# shellcheck shell=bash
# Anota, sin valores secretos, las banderas que tiene cada contenedor (solo variables DS_*_ENABLED).

flag_environment_json() {
  docker inspect --format '{{json .Config.Env}}' "$1" | node -e '
    const entries = JSON.parse(require("node:fs").readFileSync(0, "utf8"))
      .filter((entry) => /^DS_[A-Z0-9_]*_ENABLED=/.test(entry))
      .map((entry) => [entry.slice(0, entry.indexOf("=")), entry.slice(entry.indexOf("=") + 1)]);
    process.stdout.write(JSON.stringify(Object.fromEntries(entries)));'
}

observe_services() { # <proyecto> <fichero>
  local id service
  for id in $(docker ps -q --filter "label=com.docker.compose.project=$1"); do
    service="$(docker inspect --format '{{index .Config.Labels "com.docker.compose.service"}}' "$id")"
    printf '{"service":"%s","environment":%s}\n' "$service" "$(flag_environment_json "$id")" >>"$2"
  done
}

# Sigue los contenedores efímeros que crea el coordinador: solo los de las imágenes de esta ejecución.
watch_children() { # <etiqueta de imagen> <fichero> <ids>
  docker events --filter type=container --filter event=create --format '{{.Actor.ID}} {{.Actor.Attributes.image}}' |
    while read -r id image; do
      case "$image" in
        desarrolloseguro-privacy-browser:"$1") kind=privacy-browser ;;
        desarrolloseguro-privacy-egress:"$1") kind=privacy-egress ;;
        desarrolloseguro-egress-broker:"$1") kind=egress-broker ;;
        desarrolloseguro-executor:"$1") kind=executor ;;
        *) continue ;;
      esac
      printf '%s\n' "$id" >>"$3"
      environment="$(flag_environment_json "$id" 2>/dev/null)" || continue
      printf '{"kind":"%s","environment":%s}\n' "$kind" "$environment" >>"$2"
    done
}
