#!/usr/bin/env bash
# Retención del deploy de Desarrollo Seguro: releases, tags del proyecto y caché de build.
# Diseño, umbrales y guardas: agentic-guidelines/desarrollo-seguro/release-and-image-retention.md
# Códigos de salida:
#   0  correcto (puede haber avisos no fatales; también si el disco no se puede medir)
#   1  error inesperado
#   2  argumentos o rutas rechazados; nada borrado
#   3  libre por debajo del 10 % en al menos una medida válida tras la poda; el deploy debe fallar
set -uo pipefail

readonly RELEASE_PREFIX="gha-"
readonly RELEASE_RE='^gha-[a-f0-9]{40}\.[A-Za-z0-9]{6}$'
readonly RETAIN_RELEASES=10
readonly IMAGE_MIN_AGE_DAYS=30
readonly BUILDER_UNTIL="168h"
readonly MIN_FREE_PCT=10
# Nombres exactos de imágenes del proyecto que el deploy construye (sin prefijo de registro).
readonly IMAGE_REPOSITORIES=(
  desarrolloseguro-postgres desarrolloseguro-api desarrolloseguro-runtime
  desarrolloseguro-worker desarrolloseguro-web desarrolloseguro-executor
  desarrolloseguro-egress-broker desarrolloseguro-privacy-browser desarrolloseguro-privacy-egress
)

log() { printf 'development_security_retention %s\n' "$*"; }
warn() { printf 'development_security_retention_warning %s\n' "$*"; }
reject() { printf 'development_security_retention_rejected %s\n' "$1" >&2; exit 2; }

mode="" releases_root="" current=""
while (( $# > 0 )); do
  case "$1" in
    --mode|--releases-root|--current)
      (( $# >= 2 )) || reject "missing_value"
      case "$1" in
        --mode) mode="$2" ;;
        --releases-root) releases_root="$2" ;;
        --current) current="$2" ;;
      esac
      shift 2
      ;;
    *) reject "unknown_argument" ;;
  esac
done

case "$mode" in
  apply|dry-run) ;;
  *) reject "mode" ;;
esac
dry_run=0
[[ "$mode" == dry-run ]] && dry_run=1

# Guardas de ruta: absoluta, sin "..", sin barra final, nombre "releases", directorio real.
[[ "$releases_root" == /* && "$releases_root" != */ && "$releases_root" != *..* ]] || reject "releases_root_path"
[[ "$(basename -- "$releases_root")" == releases ]] || reject "releases_root_name"
[[ -d "$releases_root" && ! -L "$releases_root" ]] || reject "releases_root_not_directory"
[[ "$(realpath -e -- "$releases_root")" == "$releases_root" ]] || reject "releases_root_not_canonical"

# El current debe ser hijo directo de releases_root y cumplir el patrón de release.
[[ "$current" != */ && "$current" != *..* && "$(dirname -- "$current")" == "$releases_root" ]] \
  || reject "current_not_in_releases_root"
current_name="$(basename -- "$current")"
[[ "$current_name" =~ $RELEASE_RE ]] || reject "current_name"
[[ -d "$current" && ! -L "$current" ]] || reject "current_not_directory"

project_parent="$(dirname -- "$releases_root")"
NOW="$(date +%s)"

declare -A in_use=() used_image=() kept_revision=()
REPORT_FREE="unknown"
UNPREFIXED_COUNT=0

# Libre en % del sistema de ficheros de $1; falla si no se puede medir.
free_pct() {
  local total="" avail=""
  read -r total avail < <(df -P -B1 -- "$1" 2>/dev/null | awk 'NR == 2 { print $2, $4 }')
  [[ "$total" =~ ^[0-9]+$ && "$avail" =~ ^[0-9]+$ ]] && (( total > 0 )) || return 1
  echo $(( avail * 100 / total ))
}

# Deja en REPORT_FREE el peor libre (%) de las medidas válidas: directorio del proyecto y DockerRootDir.
# Una medida que no se puede tomar se avisa y no cuenta. REPORT_FREE queda "unknown" solo si no hay ninguna.
disk_report() {
  local label="$1" docker_root="" project_pct="unknown" docker_pct="unknown" pct="" worst=""
  docker_root="$(docker info --format '{{.DockerRootDir}}' 2>/dev/null)" || docker_root=""
  project_pct="$(free_pct "$project_parent")" || project_pct="unknown"
  if [[ -n "$docker_root" ]]; then
    docker_pct="$(free_pct "$docker_root")" || docker_pct="unknown"
  fi
  [[ "$project_pct" =~ ^[0-9]+$ ]] || warn "disk_unmeasured target=project_parent phase=${label}"
  [[ "$docker_pct" =~ ^[0-9]+$ ]] || warn "disk_unmeasured target=docker_root phase=${label}"
  for pct in "$project_pct" "$docker_pct"; do
    [[ "$pct" =~ ^[0-9]+$ ]] || continue
    if [[ -z "$worst" ]] || (( pct < worst )); then worst="$pct"; fi
  done
  REPORT_FREE="${worst:-unknown}"
  log "disk_${label} free_pct=${REPORT_FREE} project_free_pct=${project_pct} docker_root_free_pct=${docker_pct}"
}

# Marca como en uso la release a la que pertenece la ruta $1, si cae dentro de releases_root.
# Sirve para el working_dir de cualquier contenedor (parado o de otro proyecto) y para el origen
# de cualquier bind mount. Vacío o "<no value>" no cuenta.
mark_in_use_path() {
  local p="$1" rel=""
  [[ -n "$p" && "$p" != "<no value>" ]] || return 0
  case "$p" in
    "$releases_root"/*)
      rel="${p#"$releases_root"/}"
      in_use["${rel%%/*}"]=1
      ;;
  esac
}

# Rellena in_use (releases referenciadas por working_dir u origen de bind mount de cualquier
# contenedor, parado incluido) y used_image. Devuelve 1 si no se puede leer el inventario de
# contenedores, labels o mounts: en ese caso no se borra ni release ni tag.
collect_inventory() {
  local ids_output="" rows="" mounts="" image="" wdir="" project="" line=""
  local -a ids=()
  ids_output="$(docker ps -a --no-trunc --format '{{.ID}}' 2>/dev/null)" || return 1
  while IFS= read -r line; do
    [[ -n "$line" ]] && ids+=("$line")
  done <<<"$ids_output"
  if (( ${#ids[@]} > 0 )); then
    rows="$(docker inspect --format '{{.Image}}|{{index .Config.Labels "com.docker.compose.project.working_dir"}}|{{index .Config.Labels "com.docker.compose.project"}}' "${ids[@]}" 2>/dev/null)" || return 1
    while IFS='|' read -r image wdir project; do
      [[ -n "$image" ]] || continue
      used_image["$image"]=1
      mark_in_use_path "$wdir"
    done <<<"$rows"
    mounts="$(docker inspect --format '{{range .Mounts}}{{.Source}}{{"\n"}}{{end}}' "${ids[@]}" 2>/dev/null)" || return 1
    while IFS= read -r line; do
      mark_in_use_path "$line"
    done <<<"$mounts"
  fi
  return 0
}

# Avisa de los directorios sin prefijo gha- en releases_root. Nunca se borran ni cuentan.
list_unprefixed_releases() {
  local line="" name=""
  while IFS= read -r line; do
    name="${line#* }"
    [[ "$name" == "${RELEASE_PREFIX}"* ]] && continue
    UNPREFIXED_COUNT=$(( UNPREFIXED_COUNT + 1 ))
    warn "release_unprefixed_listed ${name}"
  done < <(find "$releases_root" -mindepth 1 -maxdepth 1 -printf '%T@ %f\n' 2>/dev/null)
}

# Conserva: el actual, toda release en uso (working_dir o bind mount) y las 10 más recientes.
# Solo considera directorios con prefijo gha- y patrón de release.
prune_releases() {
  local line="" name="" dir="" doomed_count=0 kept_count=0 rev=""
  local -a ordered=() doomed=()
  local -A keep=()
  while IFS= read -r line; do
    name="${line#* }"
    [[ "$name" =~ $RELEASE_RE ]] || continue
    dir="$releases_root/$name"
    [[ -d "$dir" && ! -L "$dir" ]] || continue
    ordered+=("$name")
  done < <(find "$releases_root" -mindepth 1 -maxdepth 1 -printf '%T@ %f\n' 2>/dev/null | sort -rn)

  keep["$current_name"]=1
  for name in "${ordered[@]}"; do
    [[ -n "${in_use[$name]:-}" ]] && keep["$name"]=1
  done
  local index=0
  for name in "${ordered[@]}"; do
    if (( index < RETAIN_RELEASES )); then keep["$name"]=1; fi
    index=$(( index + 1 ))
  done

  for name in "${ordered[@]}"; do
    if [[ -n "${keep[$name]:-}" ]]; then
      kept_count=$(( kept_count + 1 ))
      rev="${name:4:40}"
      kept_revision["$rev"]=1
    else
      doomed+=("$name")
    fi
  done
  log "releases kept=${kept_count} candidates=${#doomed[@]} current=${current_name} in_use=${#in_use[@]} unprefixed_listed=${UNPREFIXED_COUNT}"

  for name in "${doomed[@]}"; do
    dir="$releases_root/$name"
    if [[ "$(realpath -e -- "$dir" 2>/dev/null)" != "$releases_root/$name" || -L "$dir" || ! -d "$dir" ]]; then
      warn "release_skipped_unsafe ${name}"
      continue
    fi
    if (( dry_run )); then
      log "dry-run release_would_delete ${name}"
      continue
    fi
    if rm -rf -- "${dir:?}"; then
      doomed_count=$(( doomed_count + 1 ))
    else
      warn "release_delete_failed ${name}"
    fi
  done
  log "releases deleted=${doomed_count}"
}

# Borra tags de repositorios exactos del proyecto: no local/latest, no revisión conservada,
# no usado por contenedor, con más de IMAGE_MIN_AGE_DAYS días. Nunca -f ni prune.
prune_images() {
  local out="" repo="" tag="" id="" created="" epoch="" age_days="" ref="" repository="" allowed=0
  local -i removed=0
  out="$(docker image ls --no-trunc --format '{{.Repository}}|{{.Tag}}|{{.ID}}|{{.CreatedAt}}' 2>/dev/null)" || {
    warn "image_list_failed images_not_pruned"
    return 0
  }
  while IFS='|' read -r repo tag id created; do
    [[ -n "$repo" ]] || continue
    allowed=0
    for repository in "${IMAGE_REPOSITORIES[@]}"; do
      if [[ "$repo" == "$repository" ]]; then allowed=1; break; fi
    done
    (( allowed )) || continue
    [[ "$tag" != "<none>" && "$tag" != local && "$tag" != latest ]] || continue
    [[ -z "${kept_revision[$tag]:-}" ]] || continue
    [[ -z "${used_image[$id]:-}" ]] || continue
    # Docker imprime "AAAA-MM-DD HH:MM:SS +0000 UTC"; GNU date no admite el sufijo "UTC".
    # Si no se puede leer la fecha, la imagen se conserva.
    epoch="$(date -d "${created% UTC}" +%s 2>/dev/null)" || epoch=""
    if [[ ! "$epoch" =~ ^[0-9]+$ ]]; then
      warn "image_date_unreadable ${repo}:${tag}"
      continue
    fi
    age_days=$(( (NOW - epoch) / 86400 ))
    (( age_days >= IMAGE_MIN_AGE_DAYS )) || continue
    ref="${repo}:${tag}"
    if (( dry_run )); then
      log "dry-run image_would_remove ${ref}"
      continue
    fi
    if docker image rm -- "$ref" >/dev/null 2>&1; then
      removed=$(( removed + 1 ))
    else
      warn "image_remove_failed ${ref}"
    fi
  done <<<"$out"
  log "images removed=${removed}"
}

# Caché de build: solo filtro de antigüedad. Comparte caché con otros proyectos del daemon (véase la spec).
prune_builder() {
  local out=""
  if (( dry_run )); then
    log "dry-run builder_would_prune until=${BUILDER_UNTIL}"
    return 0
  fi
  if out="$(docker builder prune --force --filter "until=${BUILDER_UNTIL}" 2>&1)"; then
    log "builder_pruned until=${BUILDER_UNTIL} summary=$(printf '%s' "$out" | tail -n 1)"
  else
    warn "builder_prune_failed"
  fi
}

log "start mode=${mode} releases_root=${releases_root} current=${current_name}"
disk_report before
disk_before="$REPORT_FREE"
list_unprefixed_releases

if collect_inventory; then
  prune_releases
  prune_images
else
  warn "inventory_failed releases_and_tags_not_pruned"
fi
prune_builder

disk_report after
disk_after="$REPORT_FREE"
if [[ "$disk_after" == unknown ]]; then
  warn "result disk_unmeasured_no_threshold free_before=${disk_before} free_after=unknown"
  exit 0
fi
if (( disk_after >= MIN_FREE_PCT )); then
  log "result ok free_before=${disk_before} free_after=${disk_after}"
  exit 0
fi
printf 'development_security_disk_threshold_failed free_pct=%s min_pct=%s\n' "$disk_after" "$MIN_FREE_PCT" >&2
exit 3
