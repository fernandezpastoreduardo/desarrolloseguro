import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { URL } from "node:url";

const RUNNER_PATH = new URL("../../../../../scripts/run-public-audit-capture-network-lab.sh", import.meta.url);
const runner = await readFile(RUNNER_PATH, "utf8");

test("public capture lab creates two isolated networks and exact memberships", () => {
  assert.match(runner, /docker network create --internal[^\n]*\$JOB_NETWORK/u);
  assert.match(runner, /docker network create --internal[^\n]*\$FIXTURE_NETWORK/u);
  assert.match(runner, /docker network connect --alias public-capture-proxy "\$JOB_NETWORK" "\$PROXY_CONTAINER"/u);
  assert.match(runner, /\.Internal\}\}' .*\$JOB_NETWORK/u);
  assert.match(runner, /\.Internal\}\}' .*\$FIXTURE_NETWORK/u);
  assert.match(runner, /network membership mismatch/u);
});

test("public capture lab proves proxy navigation, direct denial, and SSRF rejection", () => {
  assert.match(runner, /public-capture-proxy:3128/u);
  assert.match(runner, /DS_LAB_FIXTURE_URL=https:\/\/\$\{HOSTNAME\}\/probe/u);
  assert.match(runner, /const rejected=statusCode===502/u);
  assert.match(runner, /directPublicEgress/);
  assert.match(runner, /directFixtureIp/);
  assert.match(runner, /loopbackSsrf/);
  assert.match(runner, /privateIpSsrf/);
});

test("public capture browser probe reports allowlisted per-check diagnostics only", () => {
  const browserProbe = runner.slice(runner.indexOf("readonly BROWSER_PROBE="), runner.indexOf('docker run --name "$BROWSER_CONTAINER"'));
  for (const check of ["directPublicEgress", "directFixtureIp", "proxyNavigation", "loopbackSsrf", "privateIpSsrf"]) {
    assert.ok(browserProbe.includes(`"${check}"`), `probe records ${check} independently`);
  }
  assert.match(browserProbe, /const diagnostic\s*=\s*\{\s*checks,\s*passed:checks\.every\(\(\{passed\}\)=>passed\)\s*\}/u);
  assert.match(browserProbe, /process\.stdout\.write\(JSON\.stringify\(diagnostic\)/u);
  assert.match(browserProbe, /statusCode:Number\.isInteger\(statusCode\)\?statusCode:null/u);
  assert.doesNotMatch(browserProbe, /process\.stdout\.write\([^\n]*(?:hostname|URL|title|innerText|error\.message|error\.stack)/u);
  assert.doesNotMatch(browserProbe, /process\.stdout\.write\(JSON\.stringify\(\{[^\n]*(?:hostname|URL|title|heading|error)/u);
  assert.doesNotMatch(browserProbe, /JSON\.stringify\(error\)|error\.(?:message|stack)/u);
});

test("public capture lab builds with a CA only and mounts its signed leaf only in the fixture", () => {
  assert.match(runner, /FIXTURE_CA_CERT="\$\{TLS_DIRECTORY\}\/fixture-ca\.crt"/u);
  assert.match(runner, /FIXTURE_CA_KEY="\$\{TLS_DIRECTORY\}\/fixture-ca\.key"/u);
  assert.match(runner, /FIXTURE_CSR="\$\{TLS_DIRECTORY\}\/fixture\.csr"/u);
  assert.match(runner, /FIXTURE_EXT="\$\{TLS_DIRECTORY\}\/fixture\.ext"/u);
  assert.match(runner, /basicConstraints=critical,CA:TRUE/u);
  assert.match(runner, /keyUsage=critical,keyCertSign,cRLSign/u);
  assert.match(runner, /subjectAltName=DNS:\$\{HOSTNAME\}/u);
  assert.match(runner, /openssl x509 -req[\s\S]*?-CA "\$FIXTURE_CA_CERT"[\s\S]*?-CAkey "\$FIXTURE_CA_KEY"[\s\S]*?-extfile "\$FIXTURE_EXT"/u);
  assert.match(runner, /openssl x509 -in "\$FIXTURE_CA_CERT" -noout -text[\s\S]*?CA:TRUE/u);
  assert.match(runner, /openssl x509 -in "\$FIXTURE_CA_CERT" -noout -text[\s\S]*?Certificate Sign/u);
  assert.match(runner, /certificate\.checkHost\(hostname\) !== hostname/u);
  assert.match(runner, /openssl verify -CAfile "\$FIXTURE_CA_CERT" -purpose sslserver "\$FIXTURE_CERT"/u);
  assert.match(runner, /lab:build-images -- "\$RUN_ID" "\$FIXTURE_CA_CERT"/u);
  assert.doesNotMatch(runner, /lab:build-images --[^\n]*FIXTURE_(?:CA_)?KEY/u);

  const fixtureRun = runner.slice(runner.indexOf("stage='start_fixture'"), runner.indexOf("wait_log()"));
  assert.match(fixtureRun, /source=\$\{FIXTURE_KEY\},target=\/run\/lab-tls\/fixture\.key/u);
  assert.match(fixtureRun, /source=\$\{FIXTURE_CERT\},target=\/run\/lab-tls\/fixture\.crt/u);
  assert.doesNotMatch(fixtureRun, /FIXTURE_CA_(?:CERT|KEY)/u);
});

test("public capture lab never publishes ports or mounts the Docker socket", () => {
  assert.match(runner, /PortBindings/u);
  assert.match(runner, /container has published host ports/u);
  assert.doesNotMatch(runner, /--network host|--network=host/u);
  assert.doesNotMatch(runner, /docker\.sock|docker\.socket/u);
  assert.doesNotMatch(runner, /--publish(?:=|\s)|\s-p\s/u);
});

test("public capture lab cleans only run-owned resources and preserves the sentinel", () => {
  assert.match(runner, /assert_run_label container/u);
  assert.match(runner, /assert_run_label network/u);
  assert.match(runner, /assert_role container/u);
  assert.match(runner, /assert_role network/u);
  assert.match(runner, /Refusing to remove unowned laboratory image/u);
  assert.match(runner, /sentinel network disappeared/u);
  assert.match(runner, /docker network rm "\$SENTINEL_NETWORK"/u);
  assert.doesNotMatch(runner, /docker system prune|docker network prune/u);
});
