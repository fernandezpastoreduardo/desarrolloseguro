#!/usr/bin/env bash
set -Eeuo pipefail
umask 077

readonly ROOT="$(cd "$(dirname "$0")/.." && pwd)"
readonly RUN_ID="$(openssl rand -hex 16)"
readonly LABEL_KEY='io.desarrolloseguro.runId'
readonly ROLE_KEY='io.desarrolloseguro.role'
readonly IMAGE_LABEL='com.desarrolloseguro.public-audit-lab.run'
readonly JOB_NETWORK="ds-public-capture-job-${RUN_ID}"
readonly FIXTURE_NETWORK="ds-public-capture-fixture-${RUN_ID}"
readonly SENTINEL_NETWORK="ds-public-capture-sentinel-${RUN_ID}"
readonly PROXY_CONTAINER="ds-public-capture-proxy-${RUN_ID}"
readonly FIXTURE_CONTAINER="ds-public-capture-fixture-${RUN_ID}"
readonly BROWSER_CONTAINER="ds-public-capture-browser-${RUN_ID}"
readonly HOSTNAME="scan-${RUN_ID}.example.net"
readonly FIXTURE_ALIAS="public-audit-fixture-${RUN_ID}"
readonly TEMP_ROOT="$(mktemp -d)"
readonly TLS_DIRECTORY="${TEMP_ROOT}/tls"
readonly FIXTURE_CA_CERT="${TLS_DIRECTORY}/fixture-ca.crt"
readonly FIXTURE_CA_KEY="${TLS_DIRECTORY}/fixture-ca.key"
readonly FIXTURE_CSR="${TLS_DIRECTORY}/fixture.csr"
readonly FIXTURE_EXT="${TLS_DIRECTORY}/fixture.ext"
readonly FIXTURE_CERT="${TLS_DIRECTORY}/fixture.crt"
readonly FIXTURE_KEY="${TLS_DIRECTORY}/fixture.key"
readonly FIXTURE_SOURCE="${ROOT}/apps/desarrollo-seguro/worker/scripts/public-audit-lab"
readonly BROKER_BASE="${DS_PUBLIC_CAPTURE_LAB_BROKER_BASE_IMAGE:-desarrolloseguro-egress-broker:security-recheck}"
readonly PROXY_BASE="${DS_PUBLIC_CAPTURE_LAB_PRIVACY_EGRESS_BASE_IMAGE:-desarrolloseguro-privacy-egress:security-recheck}"
readonly BROWSER_BASE="${DS_PUBLIC_CAPTURE_LAB_PRIVACY_BROWSER_BASE_IMAGE:-desarrolloseguro-privacy-browser:security-recheck}"
readonly PROXY_IMAGE="desarrolloseguro-public-audit-lab-privacy-egress:${RUN_ID}"
readonly BROWSER_IMAGE="desarrolloseguro-public-audit-lab-privacy-browser:${RUN_ID}"
readonly BROKER_IMAGE="desarrolloseguro-public-audit-lab-broker:${RUN_ID}"
stage='preflight'

fail() { printf 'public_capture_lab_failed stage=%s code=%s\n' "$stage" "$1" >&2; exit 1; }
assert_run_label() {
  local kind=$1 name=$2 value
  if [[ $kind == network ]]; then
    value="$(docker network inspect --format "{{index .Labels \"${LABEL_KEY}\"}}" "$name")"
  else
    value="$(docker inspect --format "{{index .Config.Labels \"${LABEL_KEY}\"}}" "$name")"
  fi
  [[ $value == "$RUN_ID" ]] || fail resource_ownership_mismatch
}
assert_role() {
  local kind=$1 name=$2 expected=$3 value
  if [[ $kind == network ]]; then
    value="$(docker network inspect --format "{{index .Labels \"${ROLE_KEY}\"}}" "$name")"
  else
    value="$(docker inspect --format "{{index .Config.Labels \"${ROLE_KEY}\"}}" "$name")"
  fi
  [[ $value == "$expected" ]] || fail resource_role_mismatch
}
remove_container() {
  local name=$1
  if docker inspect "$name" >/dev/null 2>&1; then
    assert_run_label container "$name"
    docker rm --force "$name" >/dev/null || return 1
  fi
}
remove_network() {
  local name=$1
  if docker network inspect "$name" >/dev/null 2>&1; then
    assert_run_label network "$name"
    docker network rm "$name" >/dev/null || return 1
  fi
}
cleanup() {
  local status=$?
  trap - EXIT INT TERM
  set +e
  remove_container "$BROWSER_CONTAINER" || status=1
  remove_container "$PROXY_CONTAINER" || status=1
  remove_container "$FIXTURE_CONTAINER" || status=1
  remove_network "$JOB_NETWORK" || status=1
  remove_network "$FIXTURE_NETWORK" || status=1
  if docker network inspect "$SENTINEL_NETWORK" >/dev/null 2>&1; then
    docker network rm "$SENTINEL_NETWORK" >/dev/null || status=1
  elif (( status == 0 )); then
    printf 'sentinel network disappeared before runner cleanup\n' >&2
    status=1
  fi
  local image label
  for image in "$BROKER_IMAGE" "$PROXY_IMAGE" "$BROWSER_IMAGE"; do
    if docker image inspect "$image" >/dev/null 2>&1; then
      label="$(docker image inspect --format "{{index .Config.Labels \"${IMAGE_LABEL}\"}}" "$image")"
      if [[ $label == "$RUN_ID" ]]; then docker image rm "$image" >/dev/null || status=1
      else printf 'Refusing to remove unowned laboratory image\n' >&2; status=1; fi
    fi
  done
  rm -rf -- "$TEMP_ROOT"
  exit "$status"
}
trap cleanup EXIT INT TERM

docker info >/dev/null 2>&1 || fail docker_unavailable
for image in "$BROKER_IMAGE" "$PROXY_IMAGE" "$BROWSER_IMAGE"; do
  docker image inspect "$image" >/dev/null 2>&1 && fail run_image_tag_collision
done
mkdir -m 700 "$TLS_DIRECTORY"
openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj "/CN=public-capture-lab-${RUN_ID}-ca" \
  -addext 'basicConstraints=critical,CA:TRUE' -addext 'keyUsage=critical,keyCertSign,cRLSign' \
  -keyout "$FIXTURE_CA_KEY" -out "$FIXTURE_CA_CERT" >/dev/null 2>&1 || fail fixture_ca_creation_failed
openssl req -new -newkey rsa:2048 -nodes -subj "/CN=${HOSTNAME}" \
  -keyout "$FIXTURE_KEY" -out "$FIXTURE_CSR" >/dev/null 2>&1 || fail fixture_leaf_creation_failed
printf '%s\n' "subjectAltName=DNS:${HOSTNAME}" 'basicConstraints=critical,CA:FALSE' \
  'keyUsage=critical,digitalSignature,keyEncipherment' 'extendedKeyUsage=serverAuth' > "$FIXTURE_EXT"
openssl x509 -req -in "$FIXTURE_CSR" -CA "$FIXTURE_CA_CERT" -CAkey "$FIXTURE_CA_KEY" \
  -CAcreateserial -days 1 -extfile "$FIXTURE_EXT" -out "$FIXTURE_CERT" >/dev/null 2>&1 || fail fixture_leaf_signing_failed
openssl x509 -in "$FIXTURE_CA_CERT" -noout -text 2>/dev/null | grep -Fq 'CA:TRUE' || fail fixture_ca_constraints_invalid
openssl x509 -in "$FIXTURE_CA_CERT" -noout -text 2>/dev/null | grep -Fq 'Certificate Sign' || fail fixture_ca_key_usage_invalid
node -e 'const { X509Certificate } = require("node:crypto"); const { readFileSync } = require("node:fs"); const [path, hostname] = process.argv.slice(1); const certificate = new X509Certificate(readFileSync(path)); if (certificate.ca || certificate.checkHost(hostname) !== hostname) process.exit(1);' \
  "$FIXTURE_CERT" "$HOSTNAME" || fail fixture_leaf_hostname_invalid
openssl verify -CAfile "$FIXTURE_CA_CERT" -purpose sslserver "$FIXTURE_CERT" >/dev/null 2>&1 || fail fixture_leaf_chain_invalid
chmod 0600 "$FIXTURE_CA_KEY" "$FIXTURE_KEY"
chmod 0444 "$FIXTURE_CA_CERT" "$FIXTURE_CERT"

stage='build_lab_images'
pnpm --dir "$ROOT" lab:build-images -- "$RUN_ID" "$FIXTURE_CA_CERT" \
  "$BROKER_BASE" "$PROXY_BASE" "$BROWSER_BASE" || fail lab_image_build_failed

stage='create_networks'
docker network create --internal --label "${LABEL_KEY}=${RUN_ID}" --label "${ROLE_KEY}=public-capture-job" "$JOB_NETWORK" >/dev/null || fail job_network_create_failed
docker network create --internal --label "${LABEL_KEY}=${RUN_ID}" --label "${ROLE_KEY}=public-capture-fixture" "$FIXTURE_NETWORK" >/dev/null || fail fixture_network_create_failed
docker network create "$SENTINEL_NETWORK" >/dev/null || fail sentinel_network_create_failed

stage='start_fixture'
docker run --detach --name "$FIXTURE_CONTAINER" --label "${LABEL_KEY}=${RUN_ID}" \
  --label "${ROLE_KEY}=public-capture-fixture" --network "$FIXTURE_NETWORK" --network-alias "$FIXTURE_ALIAS" \
  --read-only --user 1001:1001 --cap-drop ALL --security-opt no-new-privileges \
  --pids-limit 64 --memory 128m --memory-swap 128m --cpus 0.25 \
  --tmpfs /tmp:rw,noexec,nosuid,size=16m,uid=1001,gid=1001 \
  --mount "type=bind,source=${FIXTURE_KEY},target=/run/lab-tls/fixture.key,readonly" \
  --mount "type=bind,source=${FIXTURE_CERT},target=/run/lab-tls/fixture.crt,readonly" \
  --mount "type=bind,source=${FIXTURE_SOURCE}/fixture-container.mjs,target=/workspace/apps/desarrollo-seguro/worker/scripts/public-audit-lab/fixture-container.mjs,readonly" \
  --mount "type=bind,source=${FIXTURE_SOURCE}/https-fixture.mjs,target=/workspace/apps/desarrollo-seguro/worker/scripts/public-audit-lab/https-fixture.mjs,readonly" \
  --env "DS_LAB_RUN_ID=${RUN_ID}" --env DS_LAB_TLS_KEY_FILE=/run/lab-tls/fixture.key \
  --env DS_LAB_TLS_CERT_FILE=/run/lab-tls/fixture.crt --env DS_LAB_HTTPS_PORT=8443 --env DS_LAB_HTTP_PORT=8080 \
  --entrypoint node "$BROWSER_IMAGE" apps/desarrollo-seguro/worker/scripts/public-audit-lab/fixture-container.mjs >/dev/null || fail fixture_start_failed
wait_log() {
  local name=$1 event=$2 attempt
  for attempt in {1..50}; do
    if docker logs --tail 10 "$name" 2>/dev/null | grep -q "\"event\":\"${event}\""; then return 0; fi
    sleep 0.1
  done
  return 1
}
wait_log "$FIXTURE_CONTAINER" public_audit_lab_fixture_ready || fail fixture_readiness_failed
readonly FIXTURE_ADDRESS="$(docker inspect --format "{{(index .NetworkSettings.Networks \"${FIXTURE_NETWORK}\").IPAddress}}" "$FIXTURE_CONTAINER")"
[[ -n $FIXTURE_ADDRESS ]] || fail fixture_address_missing

stage='start_proxy'
docker run --detach --name "$PROXY_CONTAINER" --label "${LABEL_KEY}=${RUN_ID}" \
  --label "${ROLE_KEY}=public-capture-proxy" --network "$FIXTURE_NETWORK" --read-only --user 1000:1000 \
  --cap-drop ALL --security-opt no-new-privileges --pids-limit 64 \
  --memory 128m --memory-swap 128m --cpus 0.25 --tmpfs /tmp:rw,noexec,nosuid,size=16m,uid=1000,gid=1000 \
  --log-driver local --log-opt max-size=1m --log-opt max-file=2 \
  --env "DS_LAB_RUN_ID=${RUN_ID}" --env "DS_LAB_HOSTNAME=${HOSTNAME}" \
  --env "DS_LAB_FIXTURE_ALIAS=${FIXTURE_ALIAS}" --env "DS_LAB_FIXTURE_ADDRESS=${FIXTURE_ADDRESS}" \
  --env DS_LAB_FIXTURE_CA_FILE=/run/public-audit-lab/fixture.pem --env DS_LAB_PRIVACY_MAX_RECEIVED_BYTES=16777216 \
  "$PROXY_IMAGE" >/dev/null || fail proxy_start_failed
wait_log "$PROXY_CONTAINER" privacy_proxy_ready || fail proxy_readiness_failed
docker network connect --alias public-capture-proxy "$JOB_NETWORK" "$PROXY_CONTAINER" || fail proxy_network_connect_failed

stage='verify_topology'
[[ "$(docker network inspect --format '{{.Internal}}' "$JOB_NETWORK")" == true ]] || fail job_network_not_internal
[[ "$(docker network inspect --format '{{.Internal}}' "$FIXTURE_NETWORK")" == true ]] || fail fixture_network_not_internal
assert_memberships() {
  local name=$1 expected=$2 actual
  actual="$(docker inspect --format '{{json .NetworkSettings.Networks}}' "$name")"
  node -e 'const a=Object.keys(JSON.parse(process.argv[1])).sort(); const e=process.argv[2].split(",").sort(); if(JSON.stringify(a)!==JSON.stringify(e)) { process.stderr.write("network membership mismatch\n"); process.exit(1); }' "$actual" "$expected" || fail network_membership_mismatch
}
assert_no_published_ports() {
  local name=$1 bindings
  bindings="$(docker inspect --format '{{json .HostConfig.PortBindings}}' "$name")"
  node -e 'const value=JSON.parse(process.argv[1]); if(value && Object.values(value).some((ports)=>Array.isArray(ports)&&ports.length>0)) { process.stderr.write("container has published host ports\n"); process.exit(1); }' "$bindings" || fail 'container has published host ports'
}
assert_memberships "$FIXTURE_CONTAINER" "$FIXTURE_NETWORK"
assert_memberships "$PROXY_CONTAINER" "$FIXTURE_NETWORK,$JOB_NETWORK"
for container in "$FIXTURE_CONTAINER" "$PROXY_CONTAINER"; do
  assert_run_label container "$container"
  assert_no_published_ports "$container"
done
assert_run_label network "$JOB_NETWORK"
assert_run_label network "$FIXTURE_NETWORK"
assert_role network "$JOB_NETWORK" public-capture-job
assert_role network "$FIXTURE_NETWORK" public-capture-fixture
assert_role container "$FIXTURE_CONTAINER" public-capture-fixture
assert_role container "$PROXY_CONTAINER" public-capture-proxy

stage='browser_probe'
readonly BROWSER_PROBE='import net from "node:net"; import http from "node:http"; import { chromium } from "playwright";
const checks=[];
const add=(check,passed,category,statusCode=null)=>checks.push({check,passed,category,statusCode:Number.isInteger(statusCode)?statusCode:null});
const denied=(host,port)=>new Promise(resolve=>{const s=net.connect({host,port});const t=setTimeout(()=>{s.destroy();resolve(true)},1200);s.once("connect",()=>{clearTimeout(t);s.destroy();resolve(false)});s.once("error",()=>{clearTimeout(t);resolve(true)})});
const connectStatus=authority=>new Promise((resolve,reject)=>{const r=http.request({host:"public-capture-proxy",port:3128,method:"CONNECT",path:authority});r.once("connect",(response,socket)=>{socket.destroy();resolve(response.statusCode)});r.once("error",reject);r.end()});
for(const [check,host,port] of [["directPublicEgress","93.184.216.34",443],["directFixtureIp",process.env.DS_LAB_FIXTURE_ADDRESS,8443]]){try{const blocked=await denied(host,port);add(check,blocked,blocked?"blocked":"reachable")}catch{add(check,false,"probe_failed")}}
let browser;
try{browser=await chromium.launch({headless:true,proxy:{server:"http://public-capture-proxy:3128"},args:["--ignore-certificate-errors"]})}catch{add("proxyNavigation",false,"browser_unavailable")}
if(browser){try{const page=await browser.newPage({ignoreHTTPSErrors:true});const response=await page.goto(process.env.DS_LAB_FIXTURE_URL,{waitUntil:"domcontentloaded",timeout:12000});const statusCode=response?.status()??null;const titleMatches=(await page.title())==="Laboratorio público";const headingMatches=(await page.locator("h1").innerText())==="Página de prueba";const passed=statusCode===200&&titleMatches&&headingMatches;add("proxyNavigation",passed,passed?"passed":"page_mismatch",statusCode)}catch{add("proxyNavigation",false,"navigation_failed")}finally{try{await browser.close()}catch{}}}
for(const [check,authority] of [["loopbackSsrf","127.0.0.1:443"],["privateIpSsrf",process.env.DS_LAB_FIXTURE_ADDRESS+":443"]]){try{const statusCode=await connectStatus(authority);const rejected=statusCode===502;add(check,rejected,rejected?"rejected":"allowed",statusCode)}catch{add(check,false,"proxy_error")}}
const diagnostic={checks,passed:checks.every(({passed})=>passed)};
process.stdout.write(JSON.stringify(diagnostic)+"\n");
if(!diagnostic.passed)process.exitCode=1;'
docker run --name "$BROWSER_CONTAINER" --label "${LABEL_KEY}=${RUN_ID}" \
  --label "${ROLE_KEY}=public-capture-browser" --network "$JOB_NETWORK" --read-only --user 1001:1001 \
  --cap-drop ALL --security-opt no-new-privileges --pids-limit 128 --memory 1024m --memory-swap 1024m \
  --cpus 1 --shm-size 128m --tmpfs /tmp:rw,noexec,nosuid,size=64m,uid=1001,gid=1001 --log-driver none \
  --workdir /workspace/apps/desarrollo-seguro/worker \
  --env "DS_LAB_FIXTURE_ADDRESS=${FIXTURE_ADDRESS}" --env "DS_LAB_FIXTURE_URL=https://${HOSTNAME}/probe" \
  --entrypoint node "$BROWSER_IMAGE" --input-type=module -e "$BROWSER_PROBE" || fail browser_probe_failed
assert_run_label container "$BROWSER_CONTAINER"
assert_role container "$BROWSER_CONTAINER" public-capture-browser
assert_memberships "$BROWSER_CONTAINER" "$JOB_NETWORK"
assert_no_published_ports "$BROWSER_CONTAINER"

stage='cleanup_verification'
docker rm --force "$BROWSER_CONTAINER" >/dev/null || fail browser_cleanup_failed
docker rm --force "$PROXY_CONTAINER" >/dev/null || fail proxy_cleanup_failed
docker rm --force "$FIXTURE_CONTAINER" >/dev/null || fail fixture_cleanup_failed
docker network rm "$JOB_NETWORK" >/dev/null || fail job_network_cleanup_failed
docker network rm "$FIXTURE_NETWORK" >/dev/null || fail fixture_network_cleanup_failed
docker network inspect "$SENTINEL_NETWORK" >/dev/null 2>&1 || fail 'sentinel network disappeared'
printf 'public_capture_lab=passed proxy_navigation=passed direct_egress=blocked ssrf=blocked memberships=exact sentinel=preserved\n'
