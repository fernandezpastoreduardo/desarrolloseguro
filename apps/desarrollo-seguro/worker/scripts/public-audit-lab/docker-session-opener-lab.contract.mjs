import assert from "node:assert/strict";
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import process from "node:process";
import { test } from "node:test";
import { URL } from "node:url";

const ROOT = new URL("../../../../../", import.meta.url);
const RUNNER = await readFile(new URL("scripts/run-development-security-public-audit-lab-04.sh", ROOT), "utf8");
const CAPTURE_NETWORK_LAB_RUNNER = await readFile(new URL("scripts/run-public-audit-capture-network-lab.sh", ROOT), "utf8");
const FIXTURE = await readFile(new URL("apps/desarrollo-seguro/worker/scripts/public-audit-lab/https-fixture.mjs", ROOT), "utf8");
const PROXY = await readFile(new URL("apps/desarrollo-seguro/worker/scripts/public-audit-lab/lab-privacy-egress-entrypoint.mjs", ROOT), "utf8");
const DOCKER_SHIM = await readFile(new URL("apps/desarrollo-seguro/worker/scripts/public-audit-lab/lab-docker-cli.mjs", ROOT), "utf8");
const BROWSER_DOCKERFILE = await readFile(new URL("apps/desarrollo-seguro/worker/scripts/public-audit-lab/images/Dockerfile", ROOT), "utf8");
const CAPTURE_DIAGNOSTICS = await readFile(new URL("apps/desarrollo-seguro/worker/scripts/public-audit-lab/lab-capture-diagnostics.mjs", ROOT), "utf8");
const TEST_RUNNER = await readFile(new URL("apps/desarrollo-seguro/worker/scripts/public-audit-lab/docker-session-opener-runner.mjs", ROOT), "utf8").catch(() => "");
const CLEANUP_HELPER = await readFile(new URL("scripts/lab-04-resource-cleanup.sh", ROOT), "utf8");

test("LAB-04 invokes the real Docker opener in two isolated consent sessions", () => {
  assert.match(RUNNER, /docker-session-opener-runner\.mjs/u);
  assert.match(RUNNER, /LAB-04_STAGE stage=docker_session_opener phase=passed/u);
  assert.match(TEST_RUNNER, /openDockerPublicAuditCaptureSessionDriverV1/u);
  assert.match(TEST_RUNNER, /reject/u);
  assert.match(TEST_RUNNER, /accept/u);
  assert.match(TEST_RUNNER, /withdraw/u);
  assert.match(TEST_RUNNER, /createPublicAuditCaptureBridgeByteBudgetV1/u);
  assert.match(TEST_RUNNER, /16\s*\*\s*1024\s*\*\s*1024/u);
  assert.match(TEST_RUNNER, /complete/u);
  assert.match(TEST_RUNNER, /withdrawal_reloaded/u);
  assert.match(TEST_RUNNER, /navigationStatus/u);
  assert.match(TEST_RUNNER, /consentUiCause/u);
  assert.match(TEST_RUNNER, /targetHostMatched/u);
  assert.match(TEST_RUNNER, /accessibleSyntheticNodeKinds/u);
  assert.match(TEST_RUNNER, /return kind \? \[\{ role, kind \}\] : \[\]/u);
});

test("LAB-04 tests and rejects non-fixture proxy targets without enabling direct egress", () => {
  assert.match(RUNNER, /DS_LAB_SESSION_RUN_ID/u);
  assert.match(TEST_RUNNER, /other\.example\.net/u);
  assert.match(TEST_RUNNER, /127\.0\.0\.1/u);
  assert.match(TEST_RUNNER, /private/u);
  assert.match(TEST_RUNNER, /direct.*blocked/iu);
});

test("LAB-04 asserts opener proxy quota, exact cleanup and sentinel preservation", () => {
  assert.match(TEST_RUNNER, /privacy_proxy_stats/u);
  assert.match(TEST_RUNNER, /proxyStats\.length !== 2/u);
  assert.match(TEST_RUNNER, /stats\.receivedBytes > proxyCaps\[index\]/u);
  assert.match(CLEANUP_HELPER, /development-security-public-proxy-/u);
  assert.match(CLEANUP_HELPER, /development-security-public-capture-/u);
  assert.match(CLEANUP_HELPER, /development-security-public-/u);
  assert.match(RUNNER, /sentinel network disappeared/u);
  assert.match(CLEANUP_HELPER, /Refusing to remove unexpected labeled container/u);
  assert.match(CLEANUP_HELPER, /Refusing to remove unexpected labeled network/u);
  assert.doesNotMatch(RUNNER, /docker system prune|docker network prune/u);
});

test("fixture root exposes deterministic accessible consent and withdrawal states without external origins", () => {
  assert.match(FIXTURE, /id="cookie-consent"/u);
  assert.match(FIXTURE, /Rechazar/u);
  assert.match(FIXTURE, /Aceptar/u);
  assert.match(FIXTURE, /Retirar consentimiento/u);
  assert.match(FIXTURE, /localStorage\.getItem\("fixture-consent"\)/u);
  assert.match(FIXTURE, /localStorage\.setItem\("fixture-consent", "withdrawn"\)/u);
  assert.match(FIXTURE, /fixtureRequestHandler/u);
});

test("lab proxy honors the production opener byte limit while retaining the lab ceiling", () => {
  assert.match(PROXY, /DS_PRIVACY_MAX_RECEIVED_BYTES/u);
  assert.match(PROXY, /DS_LAB_PRIVACY_MAX_RECEIVED_BYTES/u);
  assert.match(PROXY, /PRIVACY_BROWSER_BUDGET\.receivedBytes/u);
});

test("LAB Docker shim recognizes only the exact lab proxy image id pinned by the opener", () => {
  assert.match(RUNNER, /PRIVACY_EGRESS_LAB_IMAGE_ID/u);
  assert.match(RUNNER, /DS_LAB_PRIVACY_EGRESS_IMAGE_ID/u);
  assert.match(DOCKER_SHIM, /sha256:\[a-f0-9\]\{64\}/u);
  assert.match(DOCKER_SHIM, /image === configuration\.privacyEgressImageId/u);
});

test("LAB Docker shim initializes NSS only for its immutable browser id and exact session entrypoint", async () => {
  const NSS_SHIM = await readFile(new URL("apps/desarrollo-seguro/worker/scripts/public-audit-lab/lab-capture-nss-entrypoint.mjs", ROOT), "utf8");
  assert.match(RUNNER, /PRIVACY_BROWSER_LAB_IMAGE_ID/u);
  assert.match(RUNNER, /DS_LAB_PRIVACY_BROWSER_IMAGE_ID/u);
  assert.match(DOCKER_SHIM, /image === configuration\.privacyBrowserImageId/u);
  assert.match(DOCKER_SHIM, /LAB_CAPTURE_SESSION_ENTRYPOINT/u);
  assert.match(DOCKER_SHIM, /lab-capture-nss-entrypoint\.mjs/u);
  const copiedNssEntrypoint = BROWSER_DOCKERFILE.match(/COPY --chown=pwuser:pwuser lab-capture-nss-entrypoint\.mjs (\S+)/u)?.[1];
  const invokedNssEntrypoint = DOCKER_SHIM.match(/LAB_CAPTURE_NSS_ENTRYPOINT = "([^"]+)"/u)?.[1];
  assert.ok(copiedNssEntrypoint, "browser image copies the NSS wrapper");
  assert.equal(invokedNssEntrypoint, copiedNssEntrypoint, "shim invokes the path installed in the browser image");
  assert.match(NSS_SHIM, /HOME/u);
  assert.match(NSS_SHIM, /process\.getuid\(\)/u);
  assert.match(NSS_SHIM, /\.local\/share\/pki\/nssdb/u);
  assert.match(NSS_SHIM, /"C,,"/u);
  assert.match(NSS_SHIM, /"-V"/u);
  assert.match(NSS_SHIM, /certificate\.ca/u);
  assert.doesNotMatch(NSS_SHIM, /certificate\.checkHost\(/u);
  assert.doesNotMatch(NSS_SHIM, /ignore-certificate-errors/u);
  assert.match(CAPTURE_NETWORK_LAB_RUNNER, /certificate\.checkHost\(hostname\) !== hostname/u);
  assert.match(CAPTURE_NETWORK_LAB_RUNNER, /openssl verify -CAfile "\$FIXTURE_CA_CERT" -purpose sslserver "\$FIXTURE_CERT"/u);
  assert.match(TEST_RUNNER, /navigation\.causeCode !== null/u);
});

test("LAB cleanup fails on Docker inspection/removal errors and verifies run resources are absent", () => {
  assert.doesNotMatch(CLEANUP_HELPER, /docker (?:inspect|rm|network rm|volume rm)[^\n]*\|\|\s*(?:true|continue)/u);
  assert.match(CLEANUP_HELPER, /docker inspect --format[\s\S]*?\|\|\s*\{/u);
  assert.match(CLEANUP_HELPER, /if ! docker rm --force/u);
  assert.match(CLEANUP_HELPER, /if ! docker network rm/u);
  assert.match(CLEANUP_HELPER, /if ! docker volume rm/u);
  const preDownCleanup = RUNNER.slice(RUNNER.indexOf('cleanup_labeled_containers || status=1'));
  const composeDownIndex = preDownCleanup.indexOf('compose down --volumes --remove-orphans');
  const postDownCleanupIndex = preDownCleanup.indexOf('cleanup_labeled_runtime_resources || status=1');
  assert.ok(composeDownIndex > 0, "compose down follows scoped container cleanup");
  assert.ok(postDownCleanupIndex > composeDownIndex, "full resource cleanup follows compose down");
  const cleanupTail = RUNNER.slice(RUNNER.indexOf('docker network rm "$SENTINEL_NETWORK"'));
  assert.match(cleanupTail, /if ! assert_absent; then[\s\S]*?LAB-04 cleanup left resources for run/u);
});

test("LAB resource cleanup propagates inspect/remove failures and detects survivors", async (context) => {
  const directory = await mkdtemp(join(tmpdir(), "ds-lab-cleanup-contract-"));
  context.after(() => rm(directory, { recursive: true, force: true }));
  const fakeDocker = join(directory, "docker");
  const state = join(directory, "state");
  const calls = join(directory, "calls.log");
  await mkdir(state);
  await writeFile(fakeDocker, `#!/usr/bin/env bash
set -u
printf '%s\\n' "$*" >> "$CALLS_LOG"
action="$1 ${"$"}{2-}"
case "$action" in
  "compose down") touch "${"$"}{STATE_ROOT}/compose-down" "${"$"}{STATE_ROOT}/container-removed" ;;
  "ps -aq")
    filter=${"$"}{4-}
    if [[ $filter == label=* ]]; then
      [[ $filter == *com.docker.compose.project=* ]] && exit 0
      [[ -f "${"$"}{STATE_ROOT}/container-removed" ]] && exit 0
      printf 'container-id\\n'
    elif [[ $filter == id=container-id && "${"$"}{FAIL_MODE-}" == remove ]]; then
      printf 'container-id\\n'
    fi
    ;;
  "network ls")
    filter=${"$"}{5-}
    if [[ "${"$"}{FAIL_MODE-}" == list_network ]]; then
      printf 'simulated network enumeration failure\\n' >&2
      exit 42
    fi
    if [[ $filter == label=* ]]; then
      [[ -f "${"$"}{STATE_ROOT}/network-removed" ]] && exit 0
      printf 'network-id\\n'
    elif [[ $filter == name=* && "${"$"}{LEAVE_NETWORK-}" == 1 ]]; then
      printf 'network-id\\n'
    fi
    ;;
  "volume ls")
    filter=${"$"}{5-}
    if [[ $filter == label=* ]]; then
      [[ -f "${"$"}{STATE_ROOT}/volume-removed" ]] && exit 0
      printf 'volume-id\\n'
    fi
    ;;
  "inspect --format")
    if [[ "${"$"}{FAIL_MODE-}" == inspect ]]; then
      printf 'simulated inspect failure\\n' >&2
      exit 42
    fi
    printf 'development-security-public-capture-aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa\\n'
    ;;
  "network inspect")
    if [[ "${"$"}{FAIL_MODE-}" == inspect ]]; then printf 'simulated inspect failure\\n' >&2; exit 42; fi
    printf 'development-security-public-aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa\\n'
    ;;
  "volume inspect") printf 'development-security-job-test\\n' ;;
  "rm --force")
    if [[ "${"$"}{FAIL_MODE-}" == remove ]]; then printf 'simulated remove failure\\n' >&2; exit 42; fi
    touch "${"$"}{STATE_ROOT}/container-removed"
    ;;
  "network rm")
    [[ -f "${"$"}{STATE_ROOT}/compose-down" ]] || { printf 'network still attached before compose down\\n' >&2; exit 42; }
    if [[ "${"$"}{FAIL_MODE-}" == remove ]]; then printf 'simulated remove failure\\n' >&2; exit 42; fi
    [[ "${"$"}{LEAVE_NETWORK-}" == 1 ]] || touch "${"$"}{STATE_ROOT}/network-removed"
    ;;
  "volume rm") touch "${"$"}{STATE_ROOT}/volume-removed" ;;
  "image inspect") printf '%s|sha256:%s\\n' "$RUN_ID" "$(printf 'a%.0s' {1..64})" ;;
  "image rm") touch "${"$"}{STATE_ROOT}/image-$(printf '%s' "${"$"}{3-}" | tr '/:' '__')-removed" ;;
  "image ls")
    image=${"$"}{5#reference=}
    marker="${"$"}{STATE_ROOT}/image-$(printf '%s' "$image" | tr '/:' '__')-removed"
    if [[ "${"$"}{LEAVE_IMAGE-}" == 1 || ! -f $marker ]]; then printf 'image-id\\n'; fi
    ;;
esac
`);
  await chmod(fakeDocker, 0o700);

  const runCleanup = (overrides = {}) => {
    const result = spawnSync("bash", ["-c", [
      'set -Eeuo pipefail',
      'source "$CLEANUP_HELPER"',
      'docker compose down --volumes --remove-orphans',
      'cleanup_labeled_runtime_resources',
      'assert_absent',
    ].join("\n")], {
      encoding: "utf8",
      env: {
        ...process.env,
        PATH: `${directory}:${process.env.PATH}`,
        CLEANUP_HELPER: new URL("scripts/lab-04-resource-cleanup.sh", ROOT).pathname,
        STATE_ROOT: state,
        CALLS_LOG: calls,
        RUN_ID: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        PROJECT: "ds-public-audit-lab-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        LABEL_KEY: "com.desarrolloseguro.public-audit-lab.run",
        FIXTURE_CONTAINER: "ds-public-audit-lab-fixture",
        UI_CONTAINER: "ds-public-audit-lab-ui",
        EGRESS_PROBE_CONTAINER: "ds-public-audit-lab-egress-probe",
        ...overrides,
      },
    });
    return result;
  };

  const runPhasedCleanup = (overrides = {}) => {
    const result = spawnSync("bash", ["-c", [
      'set -Eeuo pipefail',
      'source "$CLEANUP_HELPER"',
      'cleanup_labeled_containers',
      'docker compose down --volumes --remove-orphans',
      'cleanup_labeled_runtime_resources',
      'assert_absent',
    ].join("\n")], {
      encoding: "utf8",
      env: {
        ...process.env,
        PATH: `${directory}:${process.env.PATH}`,
        CLEANUP_HELPER: new URL("scripts/lab-04-resource-cleanup.sh", ROOT).pathname,
        STATE_ROOT: state,
        CALLS_LOG: calls,
        RUN_ID: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        PROJECT: "ds-public-audit-lab-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        LABEL_KEY: "com.desarrolloseguro.public-audit-lab.run",
        FIXTURE_CONTAINER: "ds-public-audit-lab-fixture",
        UI_CONTAINER: "ds-public-audit-lab-ui",
        EGRESS_PROBE_CONTAINER: "ds-public-audit-lab-egress-probe",
        ...overrides,
      },
    });
    return result;
  };

  const successfulCleanup = runCleanup();
  assert.equal(successfulCleanup.status, 0, `${successfulCleanup.stderr}\n${await readFile(calls, "utf8")}`);
  const successfulCalls = await readFile(calls, "utf8");
  assert.match(successfulCalls, /--filter label=com\.desarrolloseguro\.public-audit-lab\.run=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/u);
  assert.doesNotMatch(successfulCalls, /docker system prune|network prune/u);

  await rm(state, { recursive: true, force: true });
  await mkdir(state);
  await rm(calls, { force: true });
  const inspectFailure = runCleanup({ FAIL_MODE: "inspect" });
  assert.notEqual(inspectFailure.status, 0);
  assert.match(inspectFailure.stderr, /simulated inspect failure/u);
  assert.doesNotMatch(await readFile(calls, "utf8"), /rm --force/u);

  await rm(state, { recursive: true, force: true });
  await mkdir(state);
  await rm(calls, { force: true });
  const removeFailure = runCleanup({ FAIL_MODE: "remove" });
  assert.notEqual(removeFailure.status, 0);
  assert.match(removeFailure.stderr, /simulated remove failure/u);

  await rm(state, { recursive: true, force: true });
  await mkdir(state);
  await rm(calls, { force: true });
  const enumerationFailure = runCleanup({ FAIL_MODE: "list_network" });
  assert.notEqual(enumerationFailure.status, 0);
  assert.match(enumerationFailure.stderr, /simulated network enumeration failure/u);

  await rm(state, { recursive: true, force: true });
  await mkdir(state);
  await rm(calls, { force: true });
  const survivingResource = runCleanup({ LEAVE_NETWORK: "1" });
  assert.notEqual(survivingResource.status, 0);
  assert.match(await readFile(calls, "utf8"), /network ls -q --filter label=com\.desarrolloseguro\.public-audit-lab\.run=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/u);

  await rm(state, { recursive: true, force: true });
  await mkdir(state);
  await rm(calls, { force: true });
  const phasedCleanup = runPhasedCleanup();
  assert.equal(phasedCleanup.status, 0, `${phasedCleanup.stderr}\n${await readFile(calls, "utf8")}`);
  const phasedCalls = (await readFile(calls, "utf8")).trim().split("\n");
  const containerRemoval = phasedCalls.findIndex((call) => call.startsWith("rm --force"));
  const composeDown = phasedCalls.findIndex((call) => call.startsWith("compose down"));
  const networkRemoval = phasedCalls.findIndex((call) => call.startsWith("network rm"));
  assert.ok(containerRemoval >= 0 && containerRemoval < composeDown);
  assert.ok(composeDown < networkRemoval);

  await rm(state, { recursive: true, force: true });
  await mkdir(state);
  await rm(calls, { force: true });
  const phasedSurvivor = runPhasedCleanup({ LEAVE_NETWORK: "1" });
  assert.notEqual(phasedSurvivor.status, 0);
  assert.match(await readFile(calls, "utf8"), /network ls -q --filter label=com\.desarrolloseguro\.public-audit-lab\.run=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/u);
});

test("LAB browser shim rejects extra or privilege-relaxing Docker options", () => {
  assert.match(DOCKER_SHIM, /const expected = \[/u);
  assert.match(DOCKER_SHIM, /arraysEqual\(options, expected\)/u);
  assert.match(DOCKER_SHIM, /--cap-drop/u);
  assert.match(DOCKER_SHIM, /no-new-privileges/u);
  assert.match(DOCKER_SHIM, /--pids-limit/u);
});

test("LAB reports early capture child exit with only redacted stage counters and safe codes", () => {
  assert.match(DOCKER_SHIM, /isLabCaptureSessionRequest/u);
  assert.match(DOCKER_SHIM, /configuration\.captureDiagnosticsPath/u);
  assert.match(DOCKER_SHIM, /stderrBytes/u);
  assert.match(DOCKER_SHIM, /docker_network_missing/u);
  assert.match(CAPTURE_DIAGNOSTICS, /MAX_DIAGNOSTIC_BYTES/u);
  assert.match(CAPTURE_DIAGNOSTICS, /Object\.keys\(value\)\.length !== 11/u);
  assert.match(CAPTURE_DIAGNOSTICS, /createLabCaptureFailureDiagnostic/u);
  assert.match(TEST_RUNNER, /LAB-04_CAPTURE_FAILURE/u);
  assert.match(TEST_RUNNER, /parseLabCaptureDiagnostics/u);
  assert.match(TEST_RUNNER, /let driver;[\s\S]*?try \{\s*driver = await openDockerPublicAuditCaptureSessionDriverV1/u);
  assert.match(TEST_RUNNER, /if \(driver\) await driver\.close\(\)/u);
  assert.doesNotMatch(CAPTURE_DIAGNOSTICS, /JSON\.stringify\(error\)|stderr:/u);
  assert.match(RUNNER, /lab-capture-diagnostics\.mjs/u);
});

