#!/usr/bin/env bash
set -Eeuo pipefail
umask 077

# End-to-end public audit laboratory. Every created Docker resource belongs to
# one cryptographically unique Compose project and carries the run label.
# The stack is internal-only: no host ports and no access to production networks.

readonly API_IMAGE=${1:?API image required}
readonly WEB_IMAGE=${2:?web image required}
readonly WORKER_IMAGE=${3:?worker image required}
readonly RUNTIME_IMAGE=${4:?runtime image required}
readonly EXECUTOR_IMAGE=${5:?executor image required}
readonly POSTGRES_IMAGE=${6:?PostgreSQL image required}
readonly BROKER_BASE_IMAGE=${7:?broker base image required}
readonly PRIVACY_EGRESS_BASE_IMAGE=${8:?privacy egress base image required}
readonly PRIVACY_BROWSER_BASE_IMAGE=${9:?privacy browser base image required}
readonly RUN_ID="$(openssl rand -hex 16)"
readonly PROJECT="ds-public-audit-lab-${RUN_ID}"
readonly LABEL_KEY='com.desarrolloseguro.public-audit-lab.run'
readonly EPHEMERAL_LABEL="com.desarrolloseguro.ephemeral=${RUN_ID}"
readonly HOSTNAME="scan-${RUN_ID}.example.net"
readonly FIXTURE_ALIAS="public-audit-fixture-${RUN_ID}"
readonly FIXTURE_CONTAINER="${PROJECT}-fixture"
readonly UI_CONTAINER="${PROJECT}-ui"
readonly EGRESS_PROBE_CONTAINER="${PROJECT}-egress-probe"
readonly TEMP_ROOT="$(mktemp -d)"
readonly UI_STDIN="${TEMP_ROOT}/ui-stdin"
readonly UI_LOG="${TEMP_ROOT}/ui.log"
readonly RUNTIME_EGRESS_OVERRIDE_FILE="${TEMP_ROOT}/runtime-egress.override.yaml"
readonly ROOT="$(cd "$(dirname "$0")/.." && pwd)"
source "${ROOT}/scripts/lab-04-container-state.sh"
readonly SHIM_SOURCE="${ROOT}/apps/desarrollo-seguro/worker/scripts/public-audit-lab/lab-docker-cli.mjs"
readonly FIXTURE_ENTRYPOINT="${ROOT}/apps/desarrollo-seguro/worker/scripts/public-audit-lab/fixture-container.mjs"
readonly FIXTURE_SOURCE="${ROOT}/apps/desarrollo-seguro/worker/scripts/public-audit-lab/https-fixture.mjs"
readonly SUBNET_ALLOCATOR="${ROOT}/apps/desarrollo-seguro/worker/scripts/public-audit-lab/allocate-lab-subnets.mjs"
readonly WORKER_DIR="/workspace/apps/desarrollo-seguro/worker/scripts/public-audit-lab"
readonly OVERRIDE_FILE="${TEMP_ROOT}/compose.override.yaml"
readonly COMPOSE_CONFIG="${TEMP_ROOT}/compose.rendered.json"
readonly FIXTURE_TLS_DIR="${TEMP_ROOT}/fixture-tls"
readonly FIXTURE_CERT="${FIXTURE_TLS_DIR}/fixture.crt"
readonly FIXTURE_KEY="${FIXTURE_TLS_DIR}/fixture.key"
readonly FIXTURE_UID="$(id -u)"
readonly FIXTURE_GID="$(id -g)"
readonly POSTGRES_HOST='development-security-database'
readonly POSTGRES_DB='desarrollo_seguro'

compose() {
  local -a files=(--file "$ROOT/compose.production.yaml" --file "$OVERRIDE_FILE")
  if [[ -f $RUNTIME_EGRESS_OVERRIDE_FILE ]]; then
    files+=(--file "$RUNTIME_EGRESS_OVERRIDE_FILE")
  fi
  docker compose --project-name "$PROJECT" "${files[@]}" "$@"
}

assert_absent() {
  local label_filter="${LABEL_KEY}=${RUN_ID}"
  [[ -z "$(docker ps -aq --filter "label=${label_filter}")" ]] || return 1
  [[ -z "$(docker network ls -q --filter "label=${label_filter}")" ]] || return 1
  [[ -z "$(docker volume ls -q --filter "label=${label_filter}")" ]] || return 1
  [[ -z "$(docker ps -aq --filter "label=com.docker.compose.project=${PROJECT}")" ]] || return 1
  [[ -z "$(docker network ls -q --filter "name=^${PROJECT}-")" ]] || return 1
  [[ -z "$(docker volume ls -q --filter "name=^${PROJECT}-")" ]] || return 1
}

cleanup_labeled_runtime_resources() {
  local id name kind
  while IFS= read -r id; do
    [[ -n $id ]] || continue
    name="$(docker inspect --format '{{.Name}}' "$id" 2>/dev/null | sed 's#^/##')" || continue
    case "$name" in
      development-security-job-*|development-security-broker-*|development-security-executor-*|development-security-privacy-proxy-*|development-security-privacy-browser-*|"$FIXTURE_CONTAINER"|"$UI_CONTAINER"|"$EGRESS_PROBE_CONTAINER")
        docker rm --force --volumes "$id" >/dev/null 2>&1 || true
        ;;
      *) printf 'Refusing to remove unexpected labeled container: %s\n' "$name" >&2; return 1 ;;
    esac
  done < <(docker ps -aq --filter "label=${LABEL_KEY}=${RUN_ID}" 2>/dev/null || true)

  while IFS= read -r id; do
    [[ -n $id ]] || continue
    name="$(docker network inspect --format '{{.Name}}' "$id" 2>/dev/null)" || continue
    case "$name" in
      development-security-privacy-*|"${PROJECT}-"*) docker network rm "$id" >/dev/null 2>&1 || true ;;
      *) printf 'Refusing to remove unexpected labeled network: %s\n' "$name" >&2; return 1 ;;
    esac
  done < <(docker network ls -q --filter "label=${LABEL_KEY}=${RUN_ID}" 2>/dev/null || true)

  while IFS= read -r id; do
    [[ -n $id ]] || continue
    name="$(docker volume inspect --format '{{.Name}}' "$id" 2>/dev/null)" || continue
    case "$name" in
      development-security-job-*|"${PROJECT}-"*) docker volume rm "$id" >/dev/null 2>&1 || true ;;
      *) printf 'Refusing to remove unexpected labeled volume: %s\n' "$name" >&2; return 1 ;;
    esac
  done < <(docker volume ls -q --filter "label=${LABEL_KEY}=${RUN_ID}" 2>/dev/null || true)

  local image
  for image in \
    "desarrolloseguro-public-audit-lab-broker:${RUN_ID}" \
    "desarrolloseguro-public-audit-lab-privacy-egress:${RUN_ID}" \
    "desarrolloseguro-public-audit-lab-privacy-browser:${RUN_ID}"; do
    if docker image inspect "$image" >/dev/null 2>&1; then
      [[ "$(docker image inspect --format '{{ index .Config.Labels "com.desarrolloseguro.public-audit-lab.run" }}' "$image")" == "$RUN_ID" ]] || {
        printf 'Refusing to remove unowned laboratory image: %s\n' "$image" >&2
        return 1
      }
      docker image rm "$image" >/dev/null || return 1
    fi
  done
}

cleanup() {
  local status=$?
  trap - EXIT INT TERM
  if docker info >/dev/null 2>&1; then
    if (( status != 0 )) && [[ -f $OVERRIDE_FILE ]]; then
      if docker inspect "$FIXTURE_CONTAINER" >/dev/null 2>&1; then
        printf 'LAB-04 scoped fixture startup (synthetic endpoint only):\n' >&2
        docker inspect --format 'container_state={{.State.Status}}' "$FIXTURE_CONTAINER" >&2 || true
        docker logs --tail 40 "$FIXTURE_CONTAINER" >&2 || true
      fi
      if [[ -f $UI_LOG ]]; then
        printf 'LAB-04 scoped browser runner output:\n' >&2
        tail -n 120 "$UI_LOG" >&2 || true
        if docker inspect "$UI_CONTAINER" >/dev/null 2>&1; then
          printf 'LAB-04 scoped browser runner state (status, exit code, OOM):\n' >&2
          docker inspect --format '{{.State.Status}} {{.State.ExitCode}} {{.State.OOMKilled}}' "$UI_CONTAINER" >&2 || true
        else
          printf 'LAB-04 scoped browser runner state: container_not_created_or_removed\n' >&2
        fi
      fi
      printf 'LAB-04 scoped failure logs (API, worker, runtime coordinator):\n' >&2
      compose logs --no-color --tail 120 \
        development-security-api development-security-worker development-security-runtime-coordinator >&2 || true
      local database_container="${PROJECT}-development-security-database-1"
      if docker inspect "$database_container" >/dev/null 2>&1; then
        printf 'LAB-04 scoped synthetic-job state:\n' >&2
        docker exec \
          "$database_container" \
          psql --username ds_bootstrap --dbname "$POSTGRES_DB" --no-psqlrc --tuples-only --no-align \
          --command "SELECT json_build_object('state', state, 'public_error_code', public_error_code, 'failure_diagnostic', failure_diagnostic)::text FROM public.ds_scan_jobs WHERE hostname = '${HOSTNAME}' ORDER BY queued_at;" >&2 || true
      fi
    fi
    # EE1: stderr de los contenedores del recorrido (navegador V2, ejecutor, proxies) antes de borrarlos.
    if [[ -f $OVERRIDE_FILE ]]; then
      printf 'LAB-04 scoped runtime container stderr (before removal):\n' >&2
      while IFS= read -r run_container; do
        [[ -n $run_container ]] || continue
        printf -- '--- container %s\n' "$run_container" >&2
        docker logs --tail 80 "$run_container" 2>&1 >&2 || true
      done < <(docker ps -a --filter "label=${LABEL_KEY}=${RUN_ID}" --format '{{.Names}}' 2>/dev/null || true)
      compose stop --timeout 30 development-security-worker >/dev/null 2>&1 || status=1
      compose stop --timeout 10 development-security-runtime-coordinator >/dev/null 2>&1 || status=1
    fi
    cleanup_labeled_runtime_resources || status=1
    if [[ -f $OVERRIDE_FILE ]]; then
      compose down --volumes --remove-orphans >/dev/null 2>&1 || status=1
      # Compose owns attached service containers, so remove external, run-labeled
      # networks only after those containers have detached during `down`.
      cleanup_labeled_runtime_resources || status=1
    fi
  else
    printf 'Docker unavailable during cleanup; run %s resources remain labeled for manual inspection.\n' "$RUN_ID" >&2
    status=1
  fi
  rm -rf -- "$TEMP_ROOT"
  exit "$status"
}
trap cleanup EXIT INT TERM

[[ -f $SHIM_SOURCE && -f $FIXTURE_ENTRYPOINT && -f $FIXTURE_SOURCE ]] || { printf 'Laboratory sources are missing.\n' >&2; exit 1; }
docker info >/dev/null
assert_absent || { printf 'Unique project preflight collided with existing Docker resources; aborting.\n' >&2; exit 1; }
docker network ls -q | xargs docker network inspect > "$TEMP_ROOT/network-inventory.json"
readonly LAB_SUBNETS="$(node "$SUBNET_ALLOCATOR" "$RUN_ID" < "$TEMP_ROOT/network-inventory.json")"
readonly LAB_SUBNET_BACKEND="$(node -e 'process.stdout.write(JSON.parse(process.argv[1]).backend)' "$LAB_SUBNETS")"
readonly LAB_SUBNET_EGRESS="$(node -e 'process.stdout.write(JSON.parse(process.argv[1]).egress)' "$LAB_SUBNETS")"
readonly LAB_SUBNET_INGRESS="$(node -e 'process.stdout.write(JSON.parse(process.argv[1]).ingress)' "$LAB_SUBNETS")"
readonly LAB_SUBNET_EDGE="$(node -e 'process.stdout.write(JSON.parse(process.argv[1]).edge)' "$LAB_SUBNETS")"
for lab_image in \
  "desarrolloseguro-public-audit-lab-broker:${RUN_ID}" \
  "desarrolloseguro-public-audit-lab-privacy-egress:${RUN_ID}" \
  "desarrolloseguro-public-audit-lab-privacy-browser:${RUN_ID}"; do
  if docker image inspect "$lab_image" >/dev/null 2>&1; then
    printf 'Unique laboratory image tag already exists; aborting.\n' >&2
    exit 1
  fi
done
mkdir -m 700 "$TEMP_ROOT/tls" "$TEMP_ROOT/secrets" "$TEMP_ROOT/audit-secrets" "$FIXTURE_TLS_DIR"

create_secret() { openssl rand -hex 32 > "$TEMP_ROOT/secrets/$1"; }
create_secret development_security_admin_password
create_secret development_security_migrator_password
create_secret development_security_api_database_password
create_secret development_security_worker_database_password
create_secret development_security_retention_database_password
create_secret development_security_badge_issuer_token
readonly ADMIN_PASSWORD="$(cat "$TEMP_ROOT/secrets/development_security_admin_password")"
readonly MIGRATOR_PASSWORD="$(cat "$TEMP_ROOT/secrets/development_security_migrator_password")"
readonly API_PASSWORD="$(cat "$TEMP_ROOT/secrets/development_security_api_database_password")"
readonly WORKER_PASSWORD="$(cat "$TEMP_ROOT/secrets/development_security_worker_database_password")"
readonly RETENTION_PASSWORD="$(cat "$TEMP_ROOT/secrets/development_security_retention_database_password")"

openssl req -x509 -newkey rsa:2048 -nodes -days 1 \
  -subj "/CN=${PROJECT}-ca" -addext 'basicConstraints=critical,CA:TRUE' \
  -addext 'keyUsage=critical,keyCertSign,cRLSign' \
  -keyout "$TEMP_ROOT/tls/ca.key" -out "$TEMP_ROOT/secrets/internal_tls_ca.crt" >/dev/null 2>&1

create_leaf() {
  local name=$1 subject=$2 san=$3
  openssl req -newkey rsa:2048 -nodes -subj "/CN=${subject}" \
    -keyout "$TEMP_ROOT/tls/${name}.key" -out "$TEMP_ROOT/tls/${name}.csr" >/dev/null 2>&1
  printf 'subjectAltName=%s\nextendedKeyUsage=serverAuth\n' "$san" > "$TEMP_ROOT/tls/${name}.ext"
  openssl x509 -req -days 1 -in "$TEMP_ROOT/tls/${name}.csr" \
    -CA "$TEMP_ROOT/secrets/internal_tls_ca.crt" -CAkey "$TEMP_ROOT/tls/ca.key" \
    -CAcreateserial -extfile "$TEMP_ROOT/tls/${name}.ext" \
    -out "$TEMP_ROOT/tls/${name}.crt" >/dev/null 2>&1
}
create_leaf database "$POSTGRES_HOST" "DNS:${POSTGRES_HOST}"
create_leaf api development-security-api 'DNS:development-security-api,DNS:localhost,IP:127.0.0.1'

# This exact keypair is used for both the isolated fixture and test images.
openssl req -x509 -newkey rsa:2048 -nodes -days 1 \
  -subj "/CN=${HOSTNAME}" -addext "subjectAltName=DNS:${HOSTNAME}" \
  -addext 'basicConstraints=critical,CA:FALSE' \
  -keyout "$FIXTURE_KEY" -out "$FIXTURE_CERT" >/dev/null 2>&1
chmod 0600 "$FIXTURE_KEY"
chmod 0444 "$FIXTURE_CERT" "$TEMP_ROOT/secrets/internal_tls_ca.crt"
[[ "$(openssl x509 -in "$FIXTURE_CERT" -noout -modulus)" == "$(openssl rsa -in "$FIXTURE_KEY" -noout -modulus 2>/dev/null)" ]]
chmod 0444 "$TEMP_ROOT/tls/database.crt" "$TEMP_ROOT/tls/database.key" \
  "$TEMP_ROOT/tls/api.crt" "$TEMP_ROOT/tls/api.key"
cp "$TEMP_ROOT/tls/api.crt" "$TEMP_ROOT/secrets/development_security_api_tls.crt"
cp "$TEMP_ROOT/tls/api.key" "$TEMP_ROOT/secrets/development_security_api_tls.key"

printf 'postgresql://ds_bootstrap:%s@%s:5432/postgres\n' "$ADMIN_PASSWORD" "$POSTGRES_HOST" > "$TEMP_ROOT/secrets/development_security_admin_url"
printf '%s\n' "$MIGRATOR_PASSWORD" > "$TEMP_ROOT/secrets/development_security_migrator_password"
printf 'postgresql://ds_api:%s@%s:5432/%s\n' "$API_PASSWORD" "$POSTGRES_HOST" "$POSTGRES_DB" > "$TEMP_ROOT/secrets/development_security_api_database_url"
printf 'postgresql://ds_worker:%s@%s:5432/%s\n' "$WORKER_PASSWORD" "$POSTGRES_HOST" "$POSTGRES_DB" > "$TEMP_ROOT/secrets/development_security_worker_database_url"
printf 'postgresql://ds_retention:%s@%s:5432/%s\n' "$RETENTION_PASSWORD" "$POSTGRES_HOST" "$POSTGRES_DB" > "$TEMP_ROOT/secrets/development_security_retention_database_url"
chmod 0444 "$TEMP_ROOT/secrets"/*
cp "$TEMP_ROOT/tls/database.crt" "$TEMP_ROOT/secrets/development_security_database_tls.crt"
cp "$TEMP_ROOT/tls/database.key" "$TEMP_ROOT/secrets/development_security_database_tls.key"
chmod 0444 "$TEMP_ROOT/secrets/development_security_database_tls.crt" "$TEMP_ROOT/secrets/development_security_database_tls.key"

pnpm lab:build-images -- "$RUN_ID" "$FIXTURE_CERT" "$BROKER_BASE_IMAGE" "$PRIVACY_EGRESS_BASE_IMAGE" "$PRIVACY_BROWSER_BASE_IMAGE"

# Allocate disjoint laboratory-only subnets, then trust exactly the edge CIDR in
# the test API. This works even when Docker's default address pools are full.
docker network create --internal \
  --subnet "$LAB_SUBNET_EDGE" \
  --label "${LABEL_KEY}=${RUN_ID}" \
  --label "$EPHEMERAL_LABEL" \
  --label "com.docker.compose.project=${PROJECT}" \
  --label com.docker.compose.network=development-security-edge \
  "${PROJECT}-edge" >/dev/null
export DS_LAB_EDGE_SUBNET="$(docker network inspect --format '{{(index .IPAM.Config 0).Subnet}}' "${PROJECT}-edge")"
[[ $DS_LAB_EDGE_SUBNET == "$LAB_SUBNET_EDGE" ]] || { printf 'LAB-04 edge subnet allocation mismatch.\n' >&2; exit 1; }
[[ "$(docker network inspect --format '{{.Internal}} {{index .Labels "com.desarrolloseguro.public-audit-lab.run"}}' "${PROJECT}-edge")" == "true ${RUN_ID}" ]] || {
  printf 'Refusing to use an edge network outside this isolated run.\n' >&2
  exit 1
}

cat > "$OVERRIDE_FILE" <<EOF
services:
  development-security-api:
    environment:
      DS_TRUSTED_PROXY_CIDRS: "${DS_LAB_EDGE_SUBNET}"
  development-security-runtime-coordinator:
    environment:
      DS_RUNTIME_EXECUTOR_IMAGE: "${EXECUTOR_IMAGE}"
      DS_RUNTIME_BROKER_IMAGE: "desarrolloseguro-public-audit-lab-broker:${RUN_ID}"
      DS_RUNTIME_PRIVACY_BROWSER_IMAGE: "desarrolloseguro-public-audit-lab-privacy-browser:${RUN_ID}"
      DS_RUNTIME_PRIVACY_EGRESS_IMAGE: "desarrolloseguro-public-audit-lab-privacy-egress:${RUN_ID}"
      DS_RUNTIME_DOCKER_BINARY: /run/public-audit-lab/lab-docker-cli.mjs
      DS_RUNTIME_EGRESS_NETWORK: "${PROJECT}-retry-egress"
      DS_LAB_RUN_ID: "${RUN_ID}"
      DS_LAB_BROKER_IMAGE: "desarrolloseguro-public-audit-lab-broker:${RUN_ID}"
      DS_LAB_PRIVACY_EGRESS_IMAGE: "desarrolloseguro-public-audit-lab-privacy-egress:${RUN_ID}"
      DS_LAB_DOCKER_REAL_BIN: /usr/bin/docker
      DS_PUBLIC_AUDIT_V2_TRANSPORT_FACTS_ENABLED: "true"
    volumes:
      - type: bind
        source: "${SHIM_SOURCE}"
        target: /run/public-audit-lab/lab-docker-cli.mjs
        read_only: true
  development-security-worker:
    environment:
      NODE_ENV: production
      DS_PUBLIC_AUDIT_V2_TRANSPORT_FACTS_ENABLED: "true"
  development-security-processor-auditor:
    environment:
      AUDIT_ENABLED: "false"
    networks:
      - development-security-backend
networks:
  development-security-backend:
    name: "${PROJECT}-backend"
    external: false
    internal: true
    ipam:
      config:
        - subnet: "${LAB_SUBNET_BACKEND}"
  development-security-edge:
    name: "${PROJECT}-edge"
    external: true
  development-security-ingress:
    name: "${PROJECT}-ingress"
    external: false
    internal: true
    ipam:
      config:
        - subnet: "${LAB_SUBNET_INGRESS}"
  development-security-analysis-egress:
    name: "${PROJECT}-egress"
    external: false
    internal: true
    ipam:
      config:
        - subnet: "${LAB_SUBNET_EGRESS}"
volumes:
  development-security-postgres:
    name: "${PROJECT}-postgres"
    external: false
  development-security-runtime:
    name: "${PROJECT}-runtime"
    external: false
  development-security-audit-runtime:
    name: "${PROJECT}-audit-runtime"
    external: false
EOF

export DEVELOPMENT_SECURITY_SECRETS_DIR="$TEMP_ROOT/secrets"
export DEVELOPMENT_SECURITY_AUDIT_SECRETS_DIR="$TEMP_ROOT/audit-secrets"
export DEVELOPMENT_SECURITY_POSTGRES_VOLUME="${PROJECT}-postgres"
export DEVELOPMENT_SECURITY_DATABASE_IMAGE="$POSTGRES_IMAGE"
export DEVELOPMENT_SECURITY_IMAGE="$API_IMAGE"
export DEVELOPMENT_SECURITY_WEB_IMAGE="$WEB_IMAGE"
export DEVELOPMENT_SECURITY_WORKER_IMAGE="$WORKER_IMAGE"
export DEVELOPMENT_SECURITY_RUNTIME_IMAGE="$RUNTIME_IMAGE"
export DEVELOPMENT_SECURITY_PROCESSOR_TRANSPARENCY_ENABLED=false
export DEVELOPMENT_SECURITY_RELEASE_REVISION=public-audit-lab
compose config --format json > "$COMPOSE_CONFIG"

# Check rendered Compose names and all external networks before `up`; no fixed
# external resource or host-published port may enter this isolated stack.
node --input-type=module - "$COMPOSE_CONFIG" "$PROJECT" <<'NODE'
import { readFileSync } from 'node:fs';
const [file, project] = process.argv.slice(2);
const config = JSON.parse(readFileSync(file, 'utf8'));
for (const [name, network] of Object.entries(config.networks ?? {})) {
  const labEdge = name === 'development-security-edge';
  if (typeof network.name !== 'string' || !network.name.startsWith(`${project}-`) ||
      (labEdge ? network.external !== true : network.external || network.internal !== true)) {
    throw new Error(`lab_compose_network_not_isolated:${name}`);
  }
}
for (const [name, volume] of Object.entries(config.volumes ?? {})) {
  if (volume.external || typeof volume.name !== 'string' || !volume.name.startsWith(`${project}-`)) {
    throw new Error(`lab_compose_volume_not_isolated:${name}`);
  }
}
for (const [name, service] of Object.entries(config.services ?? {})) {
  if ((service.ports ?? []).length > 0) throw new Error(`lab_compose_host_port_forbidden:${name}`);
}
NODE

compose up --detach --no-build \
  development-security-database development-security-migrate \
  development-security-api development-security-runtime-coordinator \
  development-security-processor-auditor development-security-worker \
  development-security-web
compose up --detach --no-build --wait --wait-timeout 60 development-security-web
compose ps --all

docker run --detach --name "$FIXTURE_CONTAINER" \
  --label "${LABEL_KEY}=${RUN_ID}" \
  --label "$EPHEMERAL_LABEL" \
  --network "${PROJECT}-ingress" --network-alias "$FIXTURE_ALIAS" \
  --read-only --user "${FIXTURE_UID}:${FIXTURE_GID}" --cap-drop ALL --security-opt no-new-privileges \
  --pids-limit 32 --memory 128m --cpus 0.25 \
  --tmpfs "/tmp:rw,noexec,nosuid,size=16m,uid=${FIXTURE_UID},gid=${FIXTURE_GID}" \
  --volume "$FIXTURE_TLS_DIR:/run/lab-tls:ro" \
  --volume "$FIXTURE_ENTRYPOINT:$WORKER_DIR/fixture-container.mjs:ro" \
  --volume "$FIXTURE_SOURCE:$WORKER_DIR/https-fixture.mjs:ro" \
  --env "DS_LAB_RUN_ID=${RUN_ID}" \
  --env DS_LAB_FIXTURE_PROFILE=normal-site \
  --env DS_LAB_TLS_KEY_FILE=/run/lab-tls/fixture.key \
  --env DS_LAB_TLS_CERT_FILE=/run/lab-tls/fixture.crt \
  --entrypoint node "desarrolloseguro-public-audit-lab-broker:${RUN_ID}" \
  "$WORKER_DIR/fixture-container.mjs" >/dev/null
docker network connect --alias "$FIXTURE_ALIAS" "${PROJECT}-egress" "$FIXTURE_CONTAINER"
readonly FIXTURE_EGRESS_IP="$(docker inspect "$FIXTURE_CONTAINER" | DS_LAB_EGRESS_NETWORK="${PROJECT}-egress" node -e '
import { isIPv4 } from "node:net";
let input = "";
for await (const chunk of process.stdin) input += chunk;
const inspected = JSON.parse(input)[0];
const address = inspected?.NetworkSettings?.Networks?.[process.env.DS_LAB_EGRESS_NETWORK]?.IPAddress;
const [first, second] = typeof address === "string" ? address.split(".").map(Number) : [];
const isPrivate = first === 10 || (first === 172 && second >= 16 && second <= 31) || (first === 192 && second === 168);
if (!isIPv4(address) || !isPrivate) process.exit(1);
process.stdout.write(address);
')"
fixture_ready=false
for _ in {1..30}; do
  if docker logs "$FIXTURE_CONTAINER" 2>&1 | grep -q '"event":"public_audit_lab_fixture_ready"'; then
    fixture_ready=true
    break
  fi
  sleep 1
done
if [[ $fixture_ready != true ]]; then
  printf 'lab_fixture_readiness_timeout\n' >&2
  docker logs --tail 40 "$FIXTURE_CONTAINER" >&2 || true
  exit 1
fi

# Check the fixture route directly before involving Chromium or the production
# privacy proxy. This keeps the probe on the internal egress network and uses
# only the synthetic hostname and certificate created for this run.
docker run --rm --name "${PROJECT}-fixture-https-preflight" \
  --label "${LABEL_KEY}=${RUN_ID}" \
  --label "$EPHEMERAL_LABEL" \
  --network "${PROJECT}-egress" --read-only \
  --cap-drop ALL --security-opt no-new-privileges --pids-limit 32 \
  --memory 128m --cpus 0.25 \
  --tmpfs /tmp:rw,noexec,nosuid,size=8m,uid=1001,gid=1001 \
  --env "DS_LAB_HOSTNAME=${HOSTNAME}" \
  --env "DS_LAB_FIXTURE_ADDRESS=${FIXTURE_EGRESS_IP}" \
  --env "DS_LAB_RUN_ID=${RUN_ID}" \
  --entrypoint node "desarrolloseguro-public-audit-lab-privacy-browser:${RUN_ID}" \
  --input-type=module -e '
import { readFile } from "node:fs/promises";
import { request } from "node:https";

const hostname = process.env.DS_LAB_HOSTNAME;
const runId = process.env.DS_LAB_RUN_ID;
const certificate = await readFile("/run/public-audit-lab/fixture.pem");
const transientCodes = new Set(["ECONNREFUSED", "EHOSTUNREACH", "ENETUNREACH", "ENOTFOUND", "ETIMEDOUT"]);
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
for (let attempt = 0; attempt < 12; attempt += 1) {
  const result = await new Promise((resolve) => {
    let stage = "connect";
    const req = request({
      hostname: process.env.DS_LAB_FIXTURE_ADDRESS,
      port: 8443,
      path: `/consent?lab=${encodeURIComponent(runId)}`,
      method: "GET",
      servername: hostname,
      ca: certificate,
      headers: { Host: hostname },
      timeout: 1200,
    }, (res) => {
      stage = "response";
      const chunks = [];
      let size = 0;
      res.on("data", (chunk) => {
        size += chunk.length;
        if (size <= 16384) chunks.push(chunk);
        else req.destroy(Object.assign(new Error("response_too_large"), { code: "RESPONSE_TOO_LARGE" }));
      });
      res.on("end", () => {
        const body = Buffer.concat(chunks).toString("utf8");
        const cookies = res.headers["set-cookie"] ?? [];
        const hasAnalyticsCookie = cookies.some((cookie) => cookie.startsWith("_ga="));
        const valid = res.statusCode === 200 && hasAnalyticsCookie &&
          body.includes("Rechazar no esenciales") && body.includes("Política de privacidad");
        resolve(valid ? { ok: true } : { ok: false, stage, code: "UNEXPECTED_RESPONSE" });
      });
    });
    req.on("socket", (socket) => {
      socket.once("connect", () => { stage = "tls"; });
      socket.once("secureConnect", () => { stage = "request"; });
    });
    req.on("timeout", () => req.destroy(Object.assign(new Error("timeout"), { code: "ETIMEDOUT" })));
    req.on("error", (error) => resolve({
      ok: false,
      stage,
      code: typeof error.code === "string" && /^[A-Z0-9_]+$/.test(error.code) ? error.code : "UNKNOWN",
    }));
    req.end();
  });
  if (result.ok) {
    process.stdout.write("LAB fixture HTTPS network probe passed\n");
    break;
  }
  if (!transientCodes.has(result.code) || attempt === 11) {
    process.stderr.write(`${JSON.stringify({ type: "lab_fixture_https_preflight", result: "failed", stage: result.stage, code: result.code })}\n`);
    process.exitCode = 1;
    break;
  }
  await wait(250);
}
'

cat > "$TEMP_ROOT/ui-runner.mjs" <<'NODE'
import { chromium } from 'playwright';
const runId = process.env.DS_LAB_RUN_ID;
const hostname = `scan-${runId}.example.net`;
// Perfil «sitio normal»: el aviso y la política viven en la portada; el análisis audita la raíz del dominio.
const targetUrl = `https://${hostname}/`;
const stage = (name, phase, details = {}) => {
  const fields = Object.entries(details).map(([key, value]) => `${key}=${value}`).join(' ');
  process.stdout.write(`LAB-04_STAGE stage=${name} phase=${phase}${fields ? ` ${fields}` : ''}\n`);
};
const safeCode = (error) => typeof error?.code === 'string' && /^[A-Z0-9_]+$/.test(error.code)
  ? error.code
  : error?.name === 'TimeoutError' ? 'TIMEOUT' : 'UNKNOWN';
// Diagnóstico sin contenido: solo recuentos de elementos y estados HTTP de admisión, nunca texto de página.
const reportMissing = async (name, expected) => {
  const submitButtons = await page.getByRole('button', { name: 'Solicitar análisis' }).count();
  const retryButtons = await page.getByRole('button', { name: 'Volver a solicitar análisis' }).count();
  const checkboxes = await page.getByRole('checkbox').count();
  const alerts = await page.getByRole('alert').count();
  const admissions = admissionResponses.map((response) => response.status).join(',') || 'none';
  process.stdout.write(`LAB-04_STAGE stage=${name} phase=missing expected=${expected} found=submit:${submitButtons},retry:${retryButtons},checkboxes:${checkboxes},alerts:${alerts} admissions=${admissions}\n`);
};
const runStage = async (name, operation) => {
  stage(name, 'started');
  try {
    const value = await operation();
    stage(name, 'completed');
    return value;
  } catch (error) {
    stage(name, 'failed', { code: safeCode(error) });
    throw error;
  }
};
const browser = await runStage('browser_launch', () => chromium.launch({ headless: true, args: ['--disable-background-networking', '--disable-component-update', '--disable-sync', '--no-first-run', '--disable-dev-shm-usage'] }));
const page = await browser.newPage();
const errors = [];
const pageErrorNames = [];
const consoleErrorCategories = [];
const scriptRequestOrigins = [];
const scriptResponses = [];
const failedScriptCodes = [];
const admissionResponses = [];
page.on('pageerror', (error) => {
  errors.push(error.name);
  pageErrorNames.push(error.name);
});
page.on('request', (request) => {
  if (request.resourceType() === 'script') {
    scriptRequestOrigins.push(new URL(request.url()).origin === 'http://development-security-web:8080' ? 'same' : 'cross');
  }
});
page.on('requestfailed', (request) => {
  const rawCode = request.failure()?.errorText ?? '';
  const codeMatch = /(?:net::)?(ERR_[A-Z0-9_]+)/u.exec(rawCode);
  const code = codeMatch?.[1] ?? 'UNKNOWN';
  errors.push(`request_failed:${request.resourceType()}:${code}`);
  if (request.resourceType() === 'script') {
    failedScriptCodes.push(code);
  }
});
page.on('response', (response) => {
  if (response.request().resourceType() === 'script') {
    const contentType = response.headers()['content-type'] ?? '';
    const contentClass = contentType.includes('javascript') ? 'javascript' : contentType.includes('text/html') ? 'html' : 'other';
    scriptResponses.push(`${response.status()}:${contentClass}`);
  }
  const url = new URL(response.url());
  if (!url.pathname.endsWith('/analysis-requests')) return;
  admissionResponses.push({ status: response.status(), body: '' });
});
page.on('console', (message) => {
  if (message.type() !== 'error') return;
  const content = message.text();
  const category = /content.security.policy|content-security-policy/iu.test(content) ? 'csp' :
    /integrity|digest/iu.test(content) ? 'integrity' :
    /failed to load module script|module script/iu.test(content) ? 'module_load' :
    /cors|cross.origin/iu.test(content) ? 'cors' :
    /ERR_[A-Z0-9_]+/u.test(content) ? 'network' : 'other';
  consoleErrorCategories.push(category);
});
const navigationResponse = await runStage('ui_navigation', () => page.goto('http://development-security-web:8080/app/', { waitUntil: 'domcontentloaded' }));
// V1 va en un paquete diferido que el guion de arranque pide en paralelo: el formulario se pinta justo
// después de DOMContentLoaded. Se espera a que exista algún campo antes de mirar el aviso; si no llega,
// la sonda de abajo informa del estado real (campos, scripts, consola) en vez de esconderlo.
await runStage('app_render', () => page.locator('input').first().waitFor({ state: 'attached', timeout: 20_000 }).then(() => 'rendered', () => 'not_rendered'));
const notice = page.getByRole('dialog', { name: 'Aviso informativo sobre cookies' });
await runStage('first_entry_notice', async () => {
  const noticeCount = await notice.count();
  if (noticeCount) await notice.getByRole('button', { name: 'Entendido' }).click();
  return noticeCount ? 'dismissed' : 'absent';
});
const ssrfResponses = await runStage('ssrf_preflight', () => page.evaluate(async ({ hostname, runId }) => {
  const requests = [
    [`/api/desarrollo-seguro/v1/domains/127.0.0.1/analysis-requests`, { authorized: true, targetUrl: 'https://127.0.0.1/' }],
    [`/api/desarrollo-seguro/v1/domains/${encodeURIComponent(hostname)}/analysis-requests`, { authorized: true, targetUrl: `https://scan-${runId}.example.net.evil.invalid/` }],
  ];
  return Promise.all(requests.map(async ([path, body]) => {
    const response = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    return response.status;
  }));
}, { hostname, runId }));
if (ssrfResponses.some((status) => status !== 400)) throw new Error('lab_ssrf_input_not_rejected');
const auditInput = page.getByRole('textbox', { name: 'URL HTTPS que quieres auditar' });
const formState = await runStage('audit_form_readiness', async () => ({
  documentStatus: navigationResponse?.status() ?? 0,
  readyState: await page.evaluate(() => document.readyState),
  path: await page.evaluate(() => location.pathname),
  dialogCount: await page.getByRole('dialog').count(),
  inputCount: await page.locator('input').count(),
  namedInputCount: await auditInput.count(),
  scriptRequestOrigins: scriptRequestOrigins.join(','),
  scriptResponses: scriptResponses.join(','),
  failedScriptCodes: failedScriptCodes.join(','),
  pageErrorNames: [...new Set(pageErrorNames)].join(','),
  consoleErrorCategories: [...new Set(consoleErrorCategories)].join(','),
}));
stage('audit_form_probe', 'observed', formState);
if (formState.namedInputCount !== 1) {
  throw Object.assign(new Error('lab_audit_form_unavailable'), { code: 'UI_FORM_UNAVAILABLE' });
}
await runStage('audit_input_fill', () => auditInput.fill(targetUrl));
await runStage('first_analysis_request', () => page.getByRole('button', { name: 'Consultar informe' }).click());
// Consultar ya no lanza análisis (AMT-V1): el análisis exige la casilla de autorización y «Solicitar análisis».
await runStage('authorization_gate', async () => {
  const submit = page.getByRole('button', { name: 'Solicitar análisis' });
  try {
    await submit.waitFor({ timeout: 60_000 });
  } catch (error) {
    await reportMissing('authorization_gate', 'submit_button_visible');
    throw error;
  }
  const admissionsBefore = admissionResponses.length;
  await submit.click();
  await page.waitForTimeout(3_000);
  if (admissionResponses.length !== admissionsBefore) {
    throw Object.assign(new Error('lab_analysis_started_without_authorization'), { code: 'ANALYSIS_WITHOUT_AUTHORIZATION' });
  }
  await page.getByRole('checkbox').first().check();
  await submit.click();
});
// The first attempt is intentionally denied at the internal egress DNS alias.
await runStage('expected_first_failure', async () => {
  try {
    await page.getByRole('button', { name: 'Volver a solicitar análisis' }).waitFor({ timeout: 180_000 });
  } catch (error) {
    await reportMissing('expected_first_failure', 'retry_button_visible');
    throw error;
  }
});
process.stdout.write('LAB-04 first attempt failed as expected for the isolated fixture\n');
process.stdout.write('LAB-04_RETRY_READY\n');
await new Promise((resolve) => process.stdin.once('data', resolve));
const retryAdmissionResponsePromise = page.waitForResponse(
  (response) => new URL(response.url()).pathname.endsWith('/analysis-requests'),
  { timeout: 30_000 },
);
stage('retry_admission', 'started');
await page.getByRole('button', { name: 'Volver a solicitar análisis' }).click();
const retryAdmissionResponse = await retryAdmissionResponsePromise;
const retryAdmission = await retryAdmissionResponse.json();
stage('retry_admission', 'completed', { httpStatus: retryAdmissionResponse.status() });
if (!['queued', 'running'].includes(retryAdmission?.state) || typeof retryAdmission?.jobId !== 'string') {
  throw new Error(`lab_retry_job_id_missing:${JSON.stringify({ admission: retryAdmission, admissionResponses, errors })}`);
}
const retryJobId = retryAdmission.jobId;
let retryStatus = null;
stage('job_polling', 'started');
try {
  const completionDeadline = Date.now() + 180_000;
  while (!(retryStatus?.state === 'fresh' && retryStatus.lastReport)) {
    if (retryStatus?.diagnosticStatus || retryStatus?.state === 'failed') {
      throw new Error(`lab_retry_job_terminal:${JSON.stringify({ state: retryStatus?.state, failureCode: retryStatus?.failureCode ?? null, failureDiagnostic: retryStatus?.failureDiagnostic ?? null })}`);
    }
    if (Date.now() >= completionDeadline) throw new Error('lab_retry_job_timeout');
    retryStatus = await page.evaluate(async ({ hostname, targetUrl, jobId }) => {
      const query = new URLSearchParams({ targetUrl, jobId });
      const response = await fetch(`/api/desarrollo-seguro/v1/domains/${encodeURIComponent(hostname)}/status?${query}`);
      if (!response.ok) return { diagnosticStatus: response.status, retryAfterSeconds: Number(response.headers.get('retry-after')) || 0 };
      return response.json();
    }, { hostname, targetUrl, jobId: retryJobId });
    const waitMs = retryStatus.diagnosticStatus === 429
      ? Math.max(5_000, retryStatus.retryAfterSeconds * 1_000)
      : 5_000;
    if (retryStatus.diagnosticStatus === 429) retryStatus = null;
    await page.waitForTimeout(waitMs);
  }
  await page.locator('.ds-portal__result h2').filter({ hasText: 'Informe vigente' }).waitFor({ timeout: 30_000 });
  stage('job_polling', 'completed', { state: 'fresh' });
} catch (error) {
  stage('job_polling', 'failed', { code: safeCode(error) });
  process.stderr.write(`LAB-04 retry did not finish: ${JSON.stringify({ admissionStatuses: admissionResponses.map(({ status }) => status), browserErrorCount: errors.length })}\n`);
  throw error;
}
stage('report_rendered', 'started');
const status = await page.evaluate(async ({ hostname, targetUrl, jobId }) => {
  const query = new URLSearchParams({ targetUrl, jobId });
  const response = await fetch(`/api/desarrollo-seguro/v1/domains/${encodeURIComponent(hostname)}/status?${query}`);
  if (!response.ok) throw new Error(`status_http_${response.status}`);
  return response.json();
}, { hostname, targetUrl, jobId: retryJobId });
const report = status.lastReport;
if (status.state !== 'fresh' || !report || report.hostname !== hostname) throw new Error('lab_report_not_fresh');
stage('report_rendered', 'completed', { state: 'fresh' });
const cookieAudit = report.privacyAssessment?.evidence?.cookieAudit;
if (!cookieAudit?.initial || !cookieAudit?.accept || !cookieAudit?.reject) {
  const assessment = report.privacyAssessment;
  const diagnostic = {
    assessmentStatus: assessment?.status ?? null,
    assessmentScore: assessment?.score ?? null,
    criteria: assessment?.criteria?.map(({ id, status }) => ({ id, status })) ?? [],
    evidenceKeys: Object.keys(assessment?.evidence ?? {}),
    checks: report.checks?.map(({ controlId, status }) => ({ controlId, status })) ?? [],
    reasons: report.reasons ?? [],
  };
  throw new Error(`lab_privacy_cookie_evidence_missing:${JSON.stringify(diagnostic).slice(0, 4000)}`);
}
for (const [phase, snapshot] of Object.entries({
  initial: cookieAudit.initial,
  acceptBefore: cookieAudit.accept.beforeChoice,
  acceptAfter: cookieAudit.accept.afterChoice,
  acceptReload: cookieAudit.accept.afterReload,
  rejectBefore: cookieAudit.reject.beforeChoice,
  rejectAfter: cookieAudit.reject.afterChoice,
  rejectReload: cookieAudit.reject.afterReload,
})) {
  if (!snapshot?.complete || snapshot.cookieCount === null) throw new Error(`lab_privacy_cookie_phase_incomplete:${phase}`);
}
// Perfil «sitio normal»: la cookie de análisis solo existe tras aceptar (antes de elegir y tras rechazar, 0).
if (cookieAudit.initial.cookieCount !== 0 || cookieAudit.reject.afterChoice.cookieCount !== 0 ||
    cookieAudit.reject.afterReload.cookieCount !== 0 || cookieAudit.accept.afterChoice.cookieCount !== 1) {
  throw new Error(`lab_privacy_cookie_phase_counts_unexpected:${JSON.stringify({ initial: cookieAudit.initial.cookieCount, accept: cookieAudit.accept.afterChoice.cookieCount, reject: cookieAudit.reject.afterChoice.cookieCount, rejectReload: cookieAudit.reject.afterReload.cookieCount })}`);
}
const performance = report.checks?.find((check) => check.controlId === 'DS-QUAL-02');
const performanceEvidence = performance?.evidence ?? {};
const requiredPerformanceMetrics = ['FcpMs', 'LcpMs', 'ClsMilli', 'TbtMs', 'TtfbMs', 'TransferBytes', 'Score'];
for (const profile of ['mobile', 'desktop']) {
  for (const metric of requiredPerformanceMetrics) {
    const value = performanceEvidence[`${profile}${metric}`];
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      throw new Error(`lab_performance_metric_missing:${profile}:${metric}`);
    }
  }
}
if (errors.length) throw new Error(`lab_browser_page_error:${errors.join('|').slice(0, 500)}`);
// EE1: recorrido V2 sobre la misma pila (alta -> job -> informe por reportId). Un job fallido debe llevar failureCategory.
const V2_CATEGORIES = ['network_error', 'timeout_page', 'timeout_probe', 'timeout_global', 'timeout_model', 'restricted_access', 'reproducible_block', 'unprocessable_format', 'internal_failure', 'own_egress_failure', 'undetermined_cause'];
const v2Base = `/api/desarrollo-seguro/v1/public-audit-v2/domains/${encodeURIComponent(hostname)}`;
stage('v2_admission', 'started');
const v2Admission = await page.evaluate(async ({ base, targetUrl }) => {
  const response = await fetch(`${base}/analysis-requests`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ authorized: true, targetUrl }) });
  return { status: response.status, body: response.ok ? await response.json() : null };
}, { base: v2Base, targetUrl: `https://${hostname}/` });
stage('v2_admission', 'completed', { httpStatus: v2Admission.status });
if (v2Admission.status !== 202 || typeof v2Admission.body?.jobId !== 'string') throw new Error(`lab_v2_admission_failed:${v2Admission.status}`);
stage('v2_job', 'started');
let v2Job = null;
const v2Deadline = Date.now() + 240_000;
for (;;) {
  v2Job = await page.evaluate(async ({ base, jobId }) => {
    const response = await fetch(`${base}/jobs/${jobId}`);
    return { status: response.status, body: response.ok ? await response.json() : null };
  }, { base: v2Base, jobId: v2Admission.body.jobId });
  if (v2Job.status !== 200 || v2Job.body === null) throw new Error(`lab_v2_job_http_${v2Job.status}`);
  if (['complete', 'incomplete', 'failed'].includes(v2Job.body.state)) break;
  if (Date.now() >= v2Deadline) throw new Error(`lab_v2_job_timeout:${v2Job.body.state}`);
  await page.waitForTimeout(5_000);
}
const v2State = v2Job.body.state;
stage('v2_job', 'completed', { state: v2State, errorCode: v2Job.body.errorCode ?? 'none', failureCategory: v2Job.body.failureCategory ?? 'none' });
if (v2State === 'failed') {
  if (!V2_CATEGORIES.includes(v2Job.body.failureCategory)) throw new Error(`lab_v2_failed_without_failure_category:${v2Job.body.errorCode ?? 'none'}`);
} else {
  if (typeof v2Job.body.reportId !== 'string') throw new Error(`lab_v2_terminal_without_report:${v2State}`);
  const v2Report = await page.evaluate(async ({ base, reportId }) => {
    const response = await fetch(`${base.replace(/\/domains\/.*$/u, '')}/reports/${reportId}`);
    return { status: response.status, body: response.ok ? await response.json() : null };
  }, { base: v2Base, reportId: v2Job.body.reportId });
  if (v2Report.status !== 200 || v2Report.body === null) throw new Error(`lab_v2_report_http_${v2Report.status}`);
  const report = v2Report.body;
  if (!Array.isArray(report.coverage?.unobserved)) throw new Error('lab_v2_report_coverage_missing');
  if (!['scored', 'not_evaluable'].includes(report.score?.state)) throw new Error(`lab_v2_report_score_invalid:${report.score?.state ?? 'none'}`);
  if (report.score.state === 'scored' && typeof report.score.value !== 'number') throw new Error('lab_v2_report_score_invalid:value');
  if (report.consentStage !== undefined && (typeof report.consentStage?.status !== 'string' || typeof report.consentStage?.motive !== 'string')) throw new Error('lab_v2_report_consent_stage_invalid');
  if (v2Job.body.failureCategory !== null && v2Job.body.failureCategory !== undefined) throw new Error('lab_v2_completed_with_failure_category');
  stage('v2_report', 'completed', { state: v2State, reportStatus: v2Report.status, scoreState: report.score.state, scoreValue: report.score.value ?? 'none', consentStageStatus: report.consentStage?.status ?? 'none', consentStageMotive: report.consentStage?.motive ?? 'none', unobservedCount: report.coverage.unobserved.length, failureCategory: v2Job.body.failureCategory ?? 'none' });
}
stage('runner_complete', 'completed');
process.stdout.write('LAB-04 real UI retry, cookie phases, performance profiles and report passed\n');
await browser.close();
NODE
# umask 077 del laboratorio lo dejaría 0600 propiedad de root, ilegible para el usuario del contenedor del navegador.
chmod 0444 "$TEMP_ROOT/ui-runner.mjs"

wait_for_log() {
  local needle=$1 timeout=$2 start=$SECONDS logs state
  while (( SECONDS - start < timeout )); do
    logs="$(docker logs "$UI_CONTAINER" 2>&1 || true)"
    if [[ $logs == *"$needle"* ]]; then printf '%s\n' "$logs"; return 0; fi
    state="$(docker inspect --format '{{.State.Status}}' "$UI_CONTAINER" 2>/dev/null || true)"
    if [[ -n $state ]] && lab_container_status_is_terminal "$state"; then
      printf '%s\n' "$logs" >&2; return 1
    fi
    if [[ -z $state ]] && ! kill -0 "$UI_DOCKER_PID" 2>/dev/null; then
      printf '%s\n' "$logs" >&2
      printf 'LAB-04 browser runner exited before reporting stage: %s\n' "$needle" >&2
      return 1
    fi
    sleep 1
  done
  printf 'Timed out waiting for laboratory UI stage: %s\n' "$needle" >&2
  return 1
}
printf 'LAB-04_STAGE stage=browser_container phase=starting\n'
mkfifo -m 600 "$UI_STDIN"
docker run --interactive --name "$UI_CONTAINER" \
  --label "${LABEL_KEY}=${RUN_ID}" \
  --label "$EPHEMERAL_LABEL" \
  --network "${PROJECT}-ingress" --read-only \
  --cap-drop ALL --security-opt no-new-privileges --pids-limit 96 \
  --memory 512m --cpus 0.5 --shm-size 128m \
  --tmpfs /tmp:rw,noexec,nosuid,size=64m,uid=1001,gid=1001 \
  --volume "$TEMP_ROOT/ui-runner.mjs:$WORKER_DIR/ui-runner.mjs:ro" \
  --env "DS_LAB_RUN_ID=${RUN_ID}" \
  --entrypoint node "desarrolloseguro-public-audit-lab-privacy-browser:${RUN_ID}" \
  "$WORKER_DIR/ui-runner.mjs" <"$UI_STDIN" >"$UI_LOG" 2>&1 &
readonly UI_DOCKER_PID=$!
exec 9>"$UI_STDIN"
printf 'LAB-04_STAGE stage=browser_container phase=awaiting_runner\n'
wait_for_log LAB-04_RETRY_READY 240 >/dev/null
printf 'LAB-04_STAGE stage=browser_container phase=retry_ready\n'
# The first job used an intentionally nonexistent network and failed at broker
# startup. Recreate only the run-scoped runtime coordinator with its valid,
# existing internal egress network before the user-triggered retry.
cat > "$RUNTIME_EGRESS_OVERRIDE_FILE" <<EOF
services:
  development-security-runtime-coordinator:
    environment:
      DS_RUNTIME_EGRESS_NETWORK: "${PROJECT}-egress"
      DS_LAB_FIXTURE_ADDRESS: "${FIXTURE_EGRESS_IP}"
EOF
compose up --detach --force-recreate --wait development-security-runtime-coordinator
# Make an outbound TCP attempt from inside the same internal network used by
# scanner egress. Any HTTP response means the lab has an unexpected route out.
docker run --rm --name "$EGRESS_PROBE_CONTAINER" --network "${PROJECT}-egress" \
  --label "${LABEL_KEY}=${RUN_ID}" \
  --label "$EPHEMERAL_LABEL" \
  --read-only --cap-drop ALL --security-opt no-new-privileges \
  --pids-limit 32 --memory 64m --cpus 0.1 \
  --tmpfs /tmp:rw,noexec,nosuid,size=8m,uid=1001,gid=1001 \
  --entrypoint node "desarrolloseguro-public-audit-lab-privacy-browser:${RUN_ID}" \
  --input-type=module -e 'import {get} from "node:http"; const request=get("http://93.184.216.34/",(response)=>{response.resume();process.exit(3)}); request.setTimeout(3000,()=>request.destroy(new Error("egress_probe_timeout"))); request.on("error",()=>process.exit(0));'
printf '\n' >&9
exec 9>&-
ui_exit=0
wait "$UI_DOCKER_PID" || ui_exit=$?
if (( ui_exit != 0 )); then cat "$UI_LOG" >&2; exit "$ui_exit"; fi
cat "$UI_LOG"
grep -Fq 'LAB-04 real UI retry, cookie phases, performance profiles and report passed' "$UI_LOG"
# Diagnóstico de solo lectura del informe publicado del sitio de prueba (completitud de la observación y consentimiento).
printf 'LAB-04_DIAG job_row_begin\n'
docker exec "${PROJECT}-development-security-database-1" \
  psql --username ds_bootstrap --dbname "$POSTGRES_DB" --no-psqlrc --tuples-only --no-align \
  --command "SELECT json_build_object('state', state, 'public_error_code', public_error_code, 'report_id', report_id, 'progress', progress_json)::text FROM public.ds_public_audit_jobs WHERE hostname = '${HOSTNAME}' ORDER BY queued_at;" || true
printf 'LAB-04_DIAG job_row_end\n'
printf 'LAB-04_DIAG report_row_begin\n'
docker exec "${PROJECT}-development-security-database-1" \
  psql --username ds_bootstrap --dbname "$POSTGRES_DB" --no-psqlrc --tuples-only --no-align \
  --command "SELECT r.report_json::text FROM public.ds_public_audit_reports r JOIN public.ds_public_audit_jobs j ON j.report_id = r.id WHERE j.hostname = '${HOSTNAME}' ORDER BY j.queued_at DESC LIMIT 1;" || true
printf 'LAB-04_DIAG report_row_end\n'
printf 'LAB-04_DIAG worker_diagnostics_begin\n'
compose logs --no-color development-security-worker 2>/dev/null | grep -i -E 'diagnostic|consent|observ|coordinator|public_audit' | tail -n 80 || true
printf 'LAB-04_DIAG worker_diagnostics_end\n'
printf 'LAB-04 passed: production UI, API, worker, runtime, executor, cookie evidence, performance profiles and report persistence traversed on isolated Docker resources.\n'
