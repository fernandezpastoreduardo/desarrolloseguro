#!/usr/bin/env bash
# Construye las imágenes de producción de una revisión en paralelo, con un log
# y un estado por imagen. CI lo ejecuta sin argumentos; en local se pueden
# indicar trabajos concretos (p. ej. `api web`).
#
# Uso: IMAGE_REVISION=<revisión> bash scripts/build-production-images.sh [trabajo...]
set -Eeuo pipefail

readonly MAX_PARALLEL_BUILDS=4
readonly ALL_JOBS=(
  api
  web
  worker
  runtime
  executor
  egress-broker
  privacy-browser
  privacy-egress
  postgres
  postgres-pg17-pull
)

: "${IMAGE_REVISION:?IMAGE_REVISION debe contener la revisión a construir}"
export IMAGE_REVISION
export BUILDKIT_PROGRESS=plain
# Paridad (norma 24): árbol git del código de la aplicación. LAB-04 lo compara con las imágenes antes de arrancar.
SOURCE_TREE_LABEL_ARG=(--label "com.desarrolloseguro.source-tree=$(git rev-parse HEAD:apps/desarrollo-seguro)")

LOG_DIR="${RUNNER_TEMP:-$(mktemp -d)}/desarrollo-seguro-image-build-logs"
export LOG_DIR

is_known_job() {
  local known
  for known in "${ALL_JOBS[@]}"; do
    if [[ "$known" == "$1" ]]; then
      return 0
    fi
  done
  return 1
}

# Cada trabajo reproduce exactamente un comando de la lista de producción.
run_job() {
  case "$1" in
    api)
      docker build --pull "${SOURCE_TREE_LABEL_ARG[@]}" --target development-security-production \
        --tag "desarrolloseguro-api:${IMAGE_REVISION}" .
      ;;
    web)
      docker build --pull "${SOURCE_TREE_LABEL_ARG[@]}" --target development-security-web \
        --tag "desarrolloseguro-web:${IMAGE_REVISION}" .
      ;;
    worker)
      docker build --pull "${SOURCE_TREE_LABEL_ARG[@]}" --build-arg "DS_RELEASE_REVISION=${IMAGE_REVISION}" \
        --target development-security-worker \
        --tag "desarrolloseguro-worker:${IMAGE_REVISION}" .
      ;;
    runtime)
      docker build --pull "${SOURCE_TREE_LABEL_ARG[@]}" --target development-security-runtime-coordinator \
        --tag "desarrolloseguro-runtime:${IMAGE_REVISION}" .
      ;;
    executor)
      docker build --pull "${SOURCE_TREE_LABEL_ARG[@]}" --target development-security-executor \
        --tag "desarrolloseguro-executor:${IMAGE_REVISION}" .
      ;;
    egress-broker)
      docker build --pull "${SOURCE_TREE_LABEL_ARG[@]}" --target development-security-egress-broker \
        --tag "desarrolloseguro-egress-broker:${IMAGE_REVISION}" .
      ;;
    privacy-browser)
      docker build --pull "${SOURCE_TREE_LABEL_ARG[@]}" --target development-security-privacy-browser \
        --tag "desarrolloseguro-privacy-browser:${IMAGE_REVISION}" .
      ;;
    privacy-egress)
      docker build --pull "${SOURCE_TREE_LABEL_ARG[@]}" --target development-security-privacy-egress \
        --tag "desarrolloseguro-privacy-egress:${IMAGE_REVISION}" .
      ;;
    postgres)
      docker build --pull --file docker/postgres/Dockerfile \
        --tag desarrolloseguro-postgres:pg19-candidate .
      ;;
    postgres-pg17-pull)
      docker pull pgvector/pgvector:0.8.7-pg17-bookworm
      ;;
    *)
      printf 'Trabajo de imagen desconocido: %s\n' "$1" >&2
      return 2
      ;;
  esac
}

# Ejecuta un trabajo con su log propio y deja su estado en `<trabajo>.status`.
# Devuelve 1 si el trabajo falla, para que xargs siga con el resto.
run_one() {
  local job="$1" started=$SECONDS status=0
  printf 'Iniciando %s (log: %s/%s.log)\n' "$job" "$LOG_DIR" "$job"
  if run_job "$job" >"$LOG_DIR/$job.log" 2>&1; then
    printf 'ok %ss\n' "$((SECONDS - started))" >"$LOG_DIR/$job.status"
  else
    status=1
    printf 'failed %ss\n' "$((SECONDS - started))" >"$LOG_DIR/$job.status"
  fi
  printf 'Terminado %s: %s\n' "$job" "$(cat "$LOG_DIR/$job.status")"
  return "$status"
}

export -f run_job run_one

if (($# == 0)); then
  JOBS=("${ALL_JOBS[@]}")
else
  JOBS=("$@")
  for job in "${JOBS[@]}"; do
    if ! is_known_job "$job"; then
      printf 'Trabajo desconocido: %s. Válidos: %s\n' "$job" "${ALL_JOBS[*]}" >&2
      exit 2
    fi
  done
fi

rm -rf -- "$LOG_DIR"
mkdir -p -- "$LOG_DIR"

xargs_status=0
printf '%s\n' "${JOBS[@]}" |
  xargs -n 1 -P "$MAX_PARALLEL_BUILDS" bash -c 'run_one "$0"' || xargs_status=$?

failed=()
printf 'Resumen de imágenes de producción:\n'
for job in "${JOBS[@]}"; do
  state="$(cat "$LOG_DIR/$job.status" 2>/dev/null || printf 'missing')"
  printf '  %-20s %s\n' "$job" "$state"
  if [[ "$state" != ok\ * ]]; then
    failed+=("$job")
  fi
done

if ((${#failed[@]} > 0)); then
  for job in "${failed[@]}"; do
    printf '::group::Últimas 300 líneas del log de %s\n' "$job"
    tail -n 300 "$LOG_DIR/$job.log" 2>/dev/null || printf 'Sin log para %s\n' "$job"
    printf '::endgroup::\n'
  done
  printf 'Fallaron %d imagen(es): %s\n' "${#failed[@]}" "${failed[*]}" >&2
  exit 1
fi

if ((xargs_status != 0)); then
  printf 'xargs terminó con código %d sin trabajos fallidos registrados\n' "$xargs_status" >&2
  exit "$xargs_status"
fi
