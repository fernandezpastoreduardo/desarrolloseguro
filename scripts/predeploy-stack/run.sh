#!/usr/bin/env bash
# Control previo al despliegue con contenedores reales. Uso y reglas: doc/predeploy-compose-stack.md
#   bash scripts/predeploy-stack/run.sh --tree <árbol> --out <directorio> [--domains "a b"] [--keep-images]
set -Eeuo pipefail
umask 077

readonly ALLOWED_DOMAINS=(desarrolloseguro.org grumphya.com casarurallola.com talentoypersonas.com cubbe.es bigmat.es heraldo.es)
readonly HERE="$(cd "$(dirname "$0")" && pwd)"
readonly BUILD_TIMEOUT=1800
readonly ANALYSIS_TIMEOUT=900

TREE='' OUT='' KEEP_IMAGES=false
DOMAINS=("${ALLOWED_DOMAINS[@]}")
while (($#)); do
  case "$1" in
    --tree) TREE="$(cd "$2" && pwd)"; shift 2 ;;
    --out) OUT="$2"; shift 2 ;;
    --domains) read -r -a DOMAINS <<<"$2"; shift 2 ;;
    --keep-images) KEEP_IMAGES=true; shift ;;
    *) printf 'argumento_desconocido=%s\n' "$1" >&2; exit 2 ;;
  esac
done
[[ -n $TREE && -n $OUT && ${#DOMAINS[@]} -gt 0 ]] || { printf 'uso: run.sh --tree <árbol> --out <directorio>\n' >&2; exit 2; }
for domain in "${DOMAINS[@]}"; do
  [[ " ${ALLOWED_DOMAINS[*]} " == *" $domain "* ]] || { printf 'dominio_no_autorizado=%s\n' "$domain" >&2; exit 2; }
done

source "$HERE/observe.sh"
mkdir -p "$OUT"
readonly OUT="$(cd "$OUT" && pwd)"
readonly REVISION="$(git -C "$TREE" rev-parse HEAD)"
readonly TAG="predeploy-${REVISION:0:8}"
readonly RUN_ID="$(openssl rand -hex 4)"
readonly PROJECT="ds-predeploy-$RUN_ID"
readonly LABEL="com.desarrolloseguro.predeploy-stack"
readonly TMP="$(mktemp -d)"
[[ -n $TMP && -d $TMP ]]
WATCH_PID=''

log() { printf '%s %s\n' "$(date +%T)" "$*"; }

# Compose sin variables heredadas ni .env: las banderas salen tal como están en el fichero.
clean_env() {
  env -i PATH="$PATH" HOME="$HOME" \
    DEVELOPMENT_SECURITY_SECRETS_DIR="$TMP/secrets" \
    DEVELOPMENT_SECURITY_AUDIT_SECRETS_DIR="$TMP/audit-secrets" \
    DEVELOPMENT_SECURITY_POSTGRES_VOLUME="$PROJECT-postgres" \
    DEVELOPMENT_SECURITY_DATABASE_IMAGE="desarrolloseguro-postgres:$TAG" \
    DEVELOPMENT_SECURITY_IMAGE="desarrolloseguro-api:$TAG" \
    DEVELOPMENT_SECURITY_WEB_IMAGE="desarrolloseguro-web:$TAG" \
    DEVELOPMENT_SECURITY_WORKER_IMAGE="desarrolloseguro-worker:$TAG" \
    DEVELOPMENT_SECURITY_RUNTIME_IMAGE="desarrolloseguro-runtime:$TAG" \
    DEVELOPMENT_SECURITY_RELEASE_REVISION="$REVISION" \
    DEVELOPMENT_SECURITY_LOG_DRIVER=json-file \
    "$@"
}
compose() {
  clean_env docker compose --env-file /dev/null --project-directory "$TREE" --project-name "$PROJECT" \
    --file "$TREE/compose.production.yaml" --file "$TMP/override.yaml" "$@"
}

remove_children() {
  [[ -s $TMP/children.ids ]] || return 0
  local id
  while read -r id; do
    docker rm --force --volumes "$id" >/dev/null 2>&1 || true
  done <"$TMP/children.ids"
}

cleanup() {
  local status=$?
  trap - EXIT INT TERM
  set +e
  [[ -n $WATCH_PID ]] && kill -- "-$WATCH_PID" 2>/dev/null
  docker rm --force "$PROJECT-web-check" >/dev/null 2>&1
  if [[ -f $TMP/override.yaml ]]; then
    timeout 120 docker ps --all --filter "label=com.docker.compose.project=$PROJECT" --format '{{.Names}} {{.Status}}' >"$OUT/containers-final.txt"
    compose logs --no-color --tail 200 >"$OUT/compose.log" 2>&1
    compose stop --timeout 30 development-security-worker development-security-runtime-coordinator >/dev/null 2>&1
    remove_children
    compose down --volumes --remove-orphans --timeout 30 >/dev/null 2>&1 || status=1
  fi
  if [[ $KEEP_IMAGES != true ]]; then
    local name
    for name in api web worker runtime executor egress-broker privacy-browser privacy-egress postgres; do
      docker image rm "desarrolloseguro-$name:$TAG" >/dev/null 2>&1
    done
  fi
  [[ -n $(docker ps -aq --filter "label=com.docker.compose.project=$PROJECT") ]] && { log 'quedan contenedores del proyecto'; status=1; }
  rm -rf -- "$TMP"
  log "fin estado=$status"
  exit "$status"
}
trap cleanup EXIT INT TERM

build_image() { # <nombre> <argumentos de docker build...>
  local name=$1 started=$SECONDS
  shift
  if ! timeout "$BUILD_TIMEOUT" env BUILDKIT_PROGRESS=plain docker build --label "$LABEL=$TAG" \
    --tag "desarrolloseguro-$name:$TAG" "$@" "$TREE" >"$OUT/build-$name.log" 2>&1; then
    log "build $name falló"; tail -n 30 "$OUT/build-$name.log" >&2; return 1
  fi
  log "build $name ok $((SECONDS - started))s"
}

# Laboratorios de uno en uno en el equipo, con espera limitada.
deadline=$((SECONDS + BUILD_TIMEOUT))
while pgrep -f '[v]2-lab-(run|control)\.mjs' >/dev/null; do
  ((SECONDS < deadline)) || { printf 'otro_laboratorio_en_marcha\n' >&2; exit 3; }
  sleep 10
done
exec 8>"${TMPDIR:-/tmp}/ds-predeploy-stack.lock"
flock -w "$BUILD_TIMEOUT" 8 || { printf 'otra_ejecucion_en_marcha\n' >&2; exit 3; }

# 1. Secretos y certificados efímeros.
mkdir -m 700 "$TMP/secrets" "$TMP/audit-secrets" "$TMP/tls"
for name in admin migrator api worker retention badge; do openssl rand -hex 32 >"$TMP/tls/$name"; done
db_url() { printf 'postgresql://%s:%s@development-security-database:5432/%s\n' "$1" "$(cat "$TMP/tls/$2")" "$3"; }
cp "$TMP/tls/admin" "$TMP/secrets/development_security_admin_password"
cp "$TMP/tls/migrator" "$TMP/secrets/development_security_migrator_password"
cp "$TMP/tls/badge" "$TMP/secrets/development_security_badge_issuer_token"
db_url ds_bootstrap admin postgres >"$TMP/secrets/development_security_admin_url"
db_url ds_api api desarrollo_seguro >"$TMP/secrets/development_security_api_database_url"
db_url ds_worker worker desarrollo_seguro >"$TMP/secrets/development_security_worker_database_url"
db_url ds_retention retention desarrollo_seguro >"$TMP/secrets/development_security_retention_database_url"
openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj "/CN=$PROJECT-ca" \
  -addext 'basicConstraints=critical,CA:TRUE' -addext 'keyUsage=critical,keyCertSign,cRLSign' \
  -keyout "$TMP/tls/ca.key" -out "$TMP/secrets/internal_tls_ca.crt" >/dev/null 2>&1
leaf() { # <secreto> <nombre DNS>
  openssl req -newkey rsa:2048 -nodes -subj "/CN=$2" -keyout "$TMP/secrets/$1.key" -out "$TMP/tls/$1.csr" >/dev/null 2>&1
  printf 'subjectAltName=DNS:%s\nextendedKeyUsage=serverAuth\n' "$2" >"$TMP/tls/$1.ext"
  openssl x509 -req -days 1 -in "$TMP/tls/$1.csr" -CA "$TMP/secrets/internal_tls_ca.crt" -CAkey "$TMP/tls/ca.key" \
    -CAcreateserial -extfile "$TMP/tls/$1.ext" -out "$TMP/secrets/$1.crt" >/dev/null 2>&1
}
leaf development_security_database_tls development-security-database
leaf development_security_api_tls development-security-api
bash "$HERE/evidence-key.sh" "$TMP/secrets"

# 2. Adaptación local: solo nombres de redes, volúmenes, imágenes efímeras y red de salida.
# La subred fija de «edge» no se usa: la puede tener otro laboratorio del equipo (o quitársela esta ejecución).
docker network ls -q | xargs docker network inspect >"$TMP/networks.json"
readonly EDGE_SUBNET="$(node "$TREE/apps/desarrollo-seguro/worker/scripts/public-audit-lab/allocate-lab-subnets.mjs" \
  "$(openssl rand -hex 16)" <"$TMP/networks.json" | node -e 'process.stdout.write(JSON.parse(require("node:fs").readFileSync(0,"utf8")).edge)')"
[[ -n $EDGE_SUBNET ]]
network() { printf '  %s:\n    name: "%s-%s"\n    external: false\n' "$1" "$PROJECT" "$2"; }
{
  cat <<EOF
services:
  development-security-api:
    environment:
      DS_TRUSTED_PROXY_CIDRS: "$EDGE_SUBNET"
  development-security-runtime-coordinator:
    environment:
      DS_RUNTIME_EXECUTOR_IMAGE: "desarrolloseguro-executor:$TAG"
      DS_RUNTIME_BROKER_IMAGE: "desarrolloseguro-egress-broker:$TAG"
      DS_RUNTIME_PRIVACY_BROWSER_IMAGE: "desarrolloseguro-privacy-browser:$TAG"
      DS_RUNTIME_PRIVACY_EGRESS_IMAGE: "desarrolloseguro-privacy-egress:$TAG"
      DS_RUNTIME_EGRESS_NETWORK: "$PROJECT-egress"
networks:
EOF
  network development-security-backend backend
  network development-security-edge edge
  printf '    ipam:\n      config: !override\n        - subnet: %s\n' "$EDGE_SUBNET"
  network development-security-ingress ingress
  printf '    internal: true\n'
  network development-security-analysis-egress egress
  cat <<EOF
volumes:
  development-security-postgres:
    name: "$PROJECT-postgres"
  development-security-runtime:
    name: "$PROJECT-runtime"
  development-security-audit-runtime:
    name: "$PROJECT-audit-runtime"
EOF
} >"$TMP/override.yaml"

clean_env docker compose --env-file /dev/null --project-directory "$TREE" --file "$TREE/compose.production.yaml" \
  config --format json >"$OUT/compose-original.json"
compose config --format json >"$OUT/compose-adapted.json"
node - "$OUT/compose-original.json" "$OUT/compose-adapted.json" "$PROJECT" <<'NODE'
const { readFileSync } = require("node:fs");
const [original, adapted, project] = process.argv.slice(2).map((value, index) => index < 2 ? JSON.parse(readFileSync(value, "utf8")) : value);
const local = /^DS_(?:RUNTIME_(?:(?:EXECUTOR|BROKER|PRIVACY_BROWSER|PRIVACY_EGRESS)_IMAGE|EGRESS_NETWORK)|TRUSTED_PROXY_CIDRS)$/u;
for (const [name, service] of Object.entries(original.services)) {
  const after = adapted.services[name]?.environment ?? {};
  for (const key of new Set([...Object.keys(service.environment ?? {}), ...Object.keys(after)])) {
    if (!local.test(key) && (service.environment ?? {})[key] !== after[key]) throw new Error(`adaptacion_cambia_variable:${name}:${key}`);
  }
}
for (const [kind, items] of [["red", adapted.networks], ["volumen", adapted.volumes]]) {
  for (const item of Object.values(items)) {
    if (item.external || !item.name.startsWith(`${project}-`)) throw new Error(`${kind}_no_aislado:${item.name}`);
  }
}
for (const [name, service] of Object.entries(adapted.services)) {
  if (service.ports?.length) throw new Error(`puerto_publicado:${name}`);
}
NODE

# 3. Banderas declaradas frente a leídas (no necesita contenedores).
status=0
node "$HERE/flag-reach.mjs" static "$TREE" "$OUT/compose-original.json" | tee "$OUT/flags-static.txt" || status=1

# 4. Imágenes de este árbol.
log "árbol $TREE revisión $REVISION"
build_image postgres --file "$TREE/docker/postgres/Dockerfile"
build_image api --target development-security-production
build_image web --target development-security-web
build_image worker --target development-security-worker --build-arg "DS_RELEASE_REVISION=$REVISION"
build_image runtime --target development-security-runtime-coordinator --build-arg "DS_RELEASE_REVISION=$REVISION"
build_image executor --target development-security-executor
build_image egress-broker --target development-security-egress-broker
build_image privacy-egress --target development-security-privacy-egress
build_image privacy-browser --target development-security-privacy-browser

# 5. Pila completa.
: >"$TMP/children.ids"
: >"$OUT/observed.jsonl"
set -m
watch_children "$TAG" "$OUT/observed.jsonl" "$TMP/children.ids" &
WATCH_PID=$!
set +m
compose up --detach --no-build --wait --wait-timeout 300 >"$OUT/up.log" 2>&1 || { tail -n 30 "$OUT/up.log" >&2; exit 1; }
log 'pila levantada'
observe_services "$PROJECT" "$OUT/observed.jsonl"
docker exec "$(compose ps -q development-security-database)" psql -U ds_bootstrap -d postgres -Atc 'show server_version' >"$OUT/postgres-version.txt"
log "postgres $(cat "$OUT/postgres-version.txt")"

# 6. Análisis de uno en uno, pedidos desde la web.
mkdir -p "$TMP/web"
chmod 0755 "$TMP"
chmod 0777 "$TMP/web"
install -m 0444 "$HERE/web-check.mjs" "$HERE/web-verdict.mjs" "$TMP/"
# Repetir un dominio dentro de la misma pila no lo vuelve a analizar: durante 10 minutos la web devuelve el informe
# ya hecho. Para medir repeticiones, lanzar run.sh otra vez (pila limpia).
declare -A attempts=()
for domain in "${DOMAINS[@]}"; do
  attempts[$domain]=$((${attempts[$domain]:-0} + 1))
  name=$domain
  ((attempts[$domain] == 1)) || name="$domain-${attempts[$domain]}"
  log "análisis $name"
  since="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
  if timeout $((ANALYSIS_TIMEOUT + 180)) docker run --rm --name "$PROJECT-web-check" --label "$LABEL=$TAG" \
    --network "$PROJECT-ingress" --read-only --cap-drop ALL --security-opt no-new-privileges \
    --pids-limit 256 --memory 1g --cpus 1 --shm-size 256m \
    --tmpfs /tmp:rw,noexec,nosuid,size=128m,uid=1001,gid=1001 \
    --volume "$TMP/web-check.mjs:/workspace/apps/desarrollo-seguro/worker/scripts/web-check.mjs:ro" \
    --volume "$TMP/web-verdict.mjs:/workspace/apps/desarrollo-seguro/worker/scripts/web-verdict.mjs:ro" \
    --volume "$TMP/web:/output" \
    --env "STACK_HOSTNAME=$domain" --env "STACK_NAME=$name" --env STACK_OUTPUT=/output --env "STACK_ANALYSIS_TIMEOUT_SECONDS=$ANALYSIS_TIMEOUT" \
    --entrypoint node "desarrolloseguro-privacy-browser:$TAG" \
    /workspace/apps/desarrollo-seguro/worker/scripts/web-check.mjs >"$OUT/$name.log" 2>&1; then
    log "análisis $name OK"
  else
    log "análisis $name FALLO"
    status=1
    docker rm --force "$PROJECT-web-check" >/dev/null 2>&1 || true
  fi
  for file in "$TMP/web/$name".{png,txt,report.json,result.json}; do
    [[ -f $file ]] && cp "$file" "$OUT/"
  done
  compose logs --no-color --no-log-prefix --since "$since" development-security-worker 2>/dev/null |
    grep -F '"public_audit_v2_diagnostic"' >"$OUT/$name.worker-diagnostic.jsonl" || true
  cut -c1-400 "$OUT/$name.worker-diagnostic.jsonl" | tail -n 3
  tail -n 1 "$OUT/$name.log" | cut -c1-600
done

# 7. Banderas que han llegado a cada contenedor.
node "$HERE/flag-reach.mjs" runtime "$TREE" "$OUT/compose-original.json" "$OUT/observed.jsonl" | tee "$OUT/flags-runtime.txt" || status=1
log "resultado=$status salida=$OUT"
exit "$status"
