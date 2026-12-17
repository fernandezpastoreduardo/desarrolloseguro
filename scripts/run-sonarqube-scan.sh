#!/usr/bin/env bash
# Analiza el repositorio con el SonarQube local siguiendo el procedimiento de
# AGENTS.md («SonarQube recurrente») y doc/sonarqube-local.md:
#   - snapshot temporal del worktree, sin .git, secretos ni dependencias del host;
#   - contenedor efímero de la imagen de desarrollo con el snapshot en solo lectura;
#   - SONAR_TOKEN pasado solo como variable de entorno, nunca en argumentos ni en
#     --env-file, y nunca impreso;
#   - el análisis lo ejecuta scripts/run-sonarqube-local.mjs dentro del contenedor.
# Requiere que la cobertura (pnpm test:coverage) se haya generado antes.
set -euo pipefail
umask 077

readonly IMAGE=desarrolloseguro-dev:local
readonly SONAR_STATUS_URL=http://127.0.0.1:9000/api/system/status
readonly SONAR_HOST_URL_IN_CONTAINER=http://host.docker.internal:9000
readonly ROOT=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)
readonly RUN_ID="sonar-scan-$(date +%s)-$$"
readonly CONTAINER_SCRIPT=$(cat <<'EOF'
set -euo pipefail
if [[ ! -x /workspace/node_modules/.bin/sonar-scanner-npm ]]; then
  echo "run-sonarqube-scan: falta /workspace/node_modules/.bin/sonar-scanner-npm en la imagen; reconstruye desarrolloseguro-dev:local." >&2
  exit 2
fi
mkdir -p /tmp/sonar-scan
cp -a /snapshot/. /tmp/sonar-scan/
ln -s /workspace/node_modules /tmp/sonar-scan/node_modules
cd /tmp/sonar-scan
node scripts/run-sonarqube-local.mjs
EOF
)

SNAPSHOT=""

fail() {
  printf 'run-sonarqube-scan: %s\n' "$*" >&2
  exit 2
}

cleanup() {
  local status=$?
  trap - EXIT
  if [[ -n $SNAPSHOT && -d $SNAPSHOT ]]; then
    rm -rf -- "$SNAPSHOT"
  fi
  exit "$status"
}
trap cleanup EXIT

read_sonar_token() {
  local token line
  if [[ -n ${SONAR_TOKEN:-} ]]; then
    token=$SONAR_TOKEN
  else
    [[ -f "$ROOT/.env.sonar.local" ]] \
      || fail "falta .env.sonar.local; copia .env.sonar.local.example y configura SONAR_TOKEN"
    line=$(grep -m1 '^SONAR_TOKEN=' "$ROOT/.env.sonar.local" || true)
    token=${line#SONAR_TOKEN=}
  fi
  token=${token%$'\r'}
  token="${token#"${token%%[![:space:]]*}"}"
  token="${token%"${token##*[![:space:]]}"}"
  [[ -n $token ]] || fail "SONAR_TOKEN está vacío o ausente; genera un token de análisis en el SonarQube local"
  export SONAR_TOKEN="$token"
}

check_docker_and_image() {
  docker info >/dev/null 2>&1 || fail "el daemon de Docker no responde"
  docker image inspect "$IMAGE" >/dev/null 2>&1 \
    || fail "falta la imagen $IMAGE; compílala con: docker build --target development -t desarrolloseguro-dev:local ."
}

check_sonar_server() {
  local body
  body=$(curl --fail --silent --show-error --max-time 10 "$SONAR_STATUS_URL") \
    || fail "SonarQube local no responde en 127.0.0.1:9000; arranca el stack con compose.sonarqube.local.yaml"
  [[ $body == *'"status":"UP"'* ]] || fail "SonarQube local no está UP"
}

check_coverage_reports() {
  local report
  while IFS= read -r report; do
    [[ -n $report ]] || continue
    [[ -s "$ROOT/$report" ]] \
      || fail "falta el informe de cobertura $report; ejecuta pnpm test:coverage antes de escanear"
  done < <(sed -n 's/^sonar\.javascript\.lcov\.reportPaths=//p' "$ROOT/sonar-project.properties" | tr ',' '\n')
}

create_snapshot() {
  SNAPSHOT=$(mktemp -d "${TMPDIR:-/tmp}/desarrolloseguro-sonar-snapshot.XXXXXX")
  rsync --archive --quiet \
    --exclude='.git' \
    --exclude='node_modules' \
    --exclude='.env*' \
    --exclude='.pnpm-store' \
    --exclude='.scannerwork' \
    --exclude='test-results' \
    --exclude='dist' \
    --exclude='desarrolloseguro.worktrees' \
    "$ROOT/" "$SNAPSHOT/"
}

run_scan() {
  docker run --rm \
    --label "com.desarrolloseguro.ephemeral=$RUN_ID" \
    --workdir /tmp \
    --mount "type=bind,source=$SNAPSHOT,target=/snapshot,readonly" \
    --env SONAR_TOKEN \
    --env "SONAR_HOST_URL=$SONAR_HOST_URL_IN_CONTAINER" \
    "$IMAGE" bash -c "$CONTAINER_SCRIPT"
}

read_sonar_token
check_docker_and_image
check_sonar_server
check_coverage_reports
create_snapshot
printf 'run-sonarqube-scan: snapshot de solo lectura preparado; análisis %s\n' "$RUN_ID" >&2
run_scan
