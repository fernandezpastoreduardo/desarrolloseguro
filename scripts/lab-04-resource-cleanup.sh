assert_absent() {
  local label_filter="${LABEL_KEY}=${RUN_ID}"
  local containers networks volumes compose_containers project_networks project_volumes images image
  containers="$(docker ps -aq --filter "label=${label_filter}")" || return 1
  networks="$(docker network ls -q --filter "label=${label_filter}")" || return 1
  volumes="$(docker volume ls -q --filter "label=${label_filter}")" || return 1
  compose_containers="$(docker ps -aq --filter "label=com.docker.compose.project=${PROJECT}")" || return 1
  project_networks="$(docker network ls -q --filter "name=^${PROJECT}-")" || return 1
  project_volumes="$(docker volume ls -q --filter "name=^${PROJECT}-")" || return 1
  [[ -z $containers && -z $networks && -z $volumes && -z $compose_containers &&
      -z $project_networks && -z $project_volumes ]] || return 1

  for image in \
    "desarrolloseguro-public-audit-lab-broker:${RUN_ID}" \
    "desarrolloseguro-public-audit-lab-privacy-egress:${RUN_ID}" \
    "desarrolloseguro-public-audit-lab-privacy-browser:${RUN_ID}"; do
    images="$(docker image ls --quiet --filter "reference=${image}")" || return 1
    [[ -z $images ]] || return 1
  done
}

cleanup_labeled_containers() {
  local id name resource_ids remaining image image_info image_label image_id
  resource_ids="$(docker ps -aq --filter "label=${LABEL_KEY}=${RUN_ID}")" || return 1
  while IFS= read -r id; do
    [[ -n $id ]] || continue
    name="$(docker inspect --format '{{.Name}}' "$id" | sed 's#^/##')" || {
      printf 'LAB-04 cleanup could not inspect a run-labeled container.\n' >&2
      return 1
    }
    case "$name" in
      development-security-job-*|development-security-broker-*|development-security-executor-*|development-security-privacy-proxy-*|development-security-privacy-browser-*|development-security-public-proxy-*|development-security-public-capture-*|development-security-public-probe-*|"$FIXTURE_CONTAINER"|"$UI_CONTAINER"|"$EGRESS_PROBE_CONTAINER")
        if ! docker rm --force "$id" >/dev/null; then
          remaining="$(docker ps -aq --filter "id=${id}")" || return 1
          [[ -z $remaining ]] || { printf 'LAB-04 cleanup left a run-labeled container.\n' >&2; return 1; }
        fi
        ;;
      *) printf 'Refusing to remove unexpected labeled container: %s\n' "$name" >&2; return 1 ;;
    esac
  done <<< "$resource_ids"
}

cleanup_labeled_runtime_resources() {
  local id name resource_ids remaining image image_info image_label image_id
  cleanup_labeled_containers || return 1
  resource_ids="$(docker network ls -q --filter "label=${LABEL_KEY}=${RUN_ID}")" || return 1
  while IFS= read -r id; do
    [[ -n $id ]] || continue
    name="$(docker network inspect --format '{{.Name}}' "$id")" || {
      printf 'LAB-04 cleanup could not inspect a run-labeled network.\n' >&2
      return 1
    }
    case "$name" in
      development-security-privacy-*|development-security-public-*|"${PROJECT}-"*)
        if ! docker network rm "$id" >/dev/null; then
          remaining="$(docker network ls -q --filter "id=${id}")" || return 1
          [[ -z $remaining ]] || { printf 'LAB-04 cleanup left a run-labeled network.\n' >&2; return 1; }
        fi
        ;;
      *) printf 'Refusing to remove unexpected labeled network: %s\n' "$name" >&2; return 1 ;;
    esac
  done <<< "$resource_ids"

  resource_ids="$(docker volume ls -q --filter "label=${LABEL_KEY}=${RUN_ID}")" || return 1
  while IFS= read -r id; do
    [[ -n $id ]] || continue
    name="$(docker volume inspect --format '{{.Name}}' "$id")" || {
      printf 'LAB-04 cleanup could not inspect a run-labeled volume.\n' >&2
      return 1
    }
    case "$name" in
      development-security-job-*|"${PROJECT}-"*)
        if ! docker volume rm "$id" >/dev/null; then
          remaining="$(docker volume ls -q --filter "name=^${name}$")" || return 1
          [[ -z $remaining ]] || { printf 'LAB-04 cleanup left a run-labeled volume.\n' >&2; return 1; }
        fi
        ;;
      *) printf 'Refusing to remove unexpected labeled volume: %s\n' "$name" >&2; return 1 ;;
    esac
  done <<< "$resource_ids"

  for image in \
    "desarrolloseguro-public-audit-lab-broker:${RUN_ID}" \
    "desarrolloseguro-public-audit-lab-privacy-egress:${RUN_ID}" \
    "desarrolloseguro-public-audit-lab-privacy-browser:${RUN_ID}"; do
    if image_info="$(docker image inspect --format '{{ index .Config.Labels "com.desarrolloseguro.public-audit-lab.run" }}|{{.Id}}' "$image")"; then
      image_label=${image_info%%|*}
      image_id=${image_info#*|}
      [[ $image_label == "$RUN_ID" && $image_id =~ ^sha256:[a-f0-9]{64}$ ]] || {
        printf 'Refusing to remove unowned laboratory image: %s\n' "$image" >&2
        return 1
      }
      if ! docker image rm "$image" >/dev/null; then
        remaining="$(docker image ls --quiet --filter "reference=${image}")" || return 1
        [[ -z $remaining ]] || { printf 'LAB-04 cleanup left a run-scoped image.\n' >&2; return 1; }
      fi
    else
      remaining="$(docker image ls --quiet --filter "reference=${image}")" || return 1
      [[ -z $remaining ]] || { printf 'LAB-04 cleanup could not inspect a run-scoped image.\n' >&2; return 1; }
    fi
  done
}
