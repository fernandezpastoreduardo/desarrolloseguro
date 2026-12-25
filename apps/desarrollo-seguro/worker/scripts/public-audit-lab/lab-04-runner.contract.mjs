import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { URL } from "node:url";

const RUNNER_PATH = new URL("../../../../../scripts/run-development-security-public-audit-lab-04.sh", import.meta.url);
const CONTAINER_STATE_PATH = new URL("../../../../../scripts/lab-04-container-state.sh", import.meta.url);
const PRIVACY_PROXY_PATH = new URL("./lab-privacy-egress-entrypoint.mjs", import.meta.url);
const FIXTURE_CONTAINER_PATH = new URL("./fixture-container.mjs", import.meta.url);
const runner = await readFile(RUNNER_PATH, "utf8");
const privacyProxy = await readFile(PRIVACY_PROXY_PATH, "utf8");
const fixtureContainer = await readFile(FIXTURE_CONTAINER_PATH, "utf8");

test("LAB-04 is scoped to a unique, internal-only Compose project", () => {
  assert.match(runner, /openssl rand -hex 16/u);
  assert.match(runner, /--project-name "\$PROJECT"/u);
  assert.match(runner, /external: false\s+internal: true/u);
  assert.doesNotMatch(runner, /subnet:\s*\d+\.\d+\.\d+\.\d+\/\d+/u);
  assert.match(runner, /docker network create --internal/u);
  assert.match(runner, /DS_TRUSTED_PROXY_CIDRS: "\$\{DS_LAB_EDGE_SUBNET\}"/u);
  assert.match(runner, /external: true/u);
  assert.match(runner, /lab_compose_host_port_forbidden/u);
  assert.match(runner, /compose config --format json/u);
  assert.match(runner, /assert_absent \|\|/u);
  assert.doesNotMatch(runner, /docker system prune|docker volume prune|docker network prune/u);
});

test("LAB-04 never passes a fixture private key to an image build", () => {
  assert.match(runner, /FIXTURE_KEY="\$\{FIXTURE_TLS_DIR\}\/fixture\.key"/u);
  assert.match(runner, /FIXTURE_CERT="\$\{FIXTURE_TLS_DIR\}\/fixture\.crt"/u);
  assert.match(runner, /lab:build-images -- "\$RUN_ID" "\$FIXTURE_CERT"/u);
  assert.doesNotMatch(runner, /lab:build-images --[^\n]*FIXTURE_KEY/u);
  assert.match(runner, /DS_LAB_TLS_KEY_FILE=\/run\/lab-tls\/fixture\.key/u);
});

test("LAB-04 proves browser retry, persisted cookie phases, and both performance profiles", () => {
  assert.match(runner, /Volver a solicitar análisis/u);
  assert.match(runner, /LAB-04_RETRY_READY/u);
  assert.match(runner, /DS_RUNTIME_EGRESS_NETWORK: "\$\{PROJECT\}-retry-egress"/u);
  assert.ok(runner.indexOf('docker network connect --alias "$FIXTURE_ALIAS"') < runner.indexOf('"$WORKER_DIR/ui-runner.mjs" <"$UI_STDIN"'));
  assert.ok(runner.indexOf("wait_for_log LAB-04_RETRY_READY") < runner.indexOf('DS_RUNTIME_EGRESS_NETWORK: "${PROJECT}-egress"'));
  assert.match(runner, /compose up --detach --force-recreate --wait development-security-runtime-coordinator/u);
  assert.match(runner, /docker network connect --alias "\$FIXTURE_ALIAS"/u);
  assert.match(runner, /typeof retryAdmission\?\.jobId !== 'string'/u);
  assert.match(runner, /new URLSearchParams\(\{ targetUrl, jobId \}\)/u);
  assert.match(runner, /retryStatus\?\.state === 'fresh' && retryStatus\.lastReport/u);
  assert.match(runner, /page\.waitForTimeout\(waitMs\)/u);
  assert.match(runner, /cookieAudit\?\.initial.*cookieAudit\?\.accept.*cookieAudit\?\.reject/u);
  assert.match(runner, /requiredPerformanceMetrics = \['FcpMs', 'LcpMs', 'ClsMilli', 'TbtMs', 'TtfbMs', 'TransferBytes', 'Score'\]/u);
  assert.match(runner, /lab_performance_metric_missing/u);
  assert.match(runner, /Informe vigente/u);
  assert.match(runner, /lab_ssrf_input_not_rejected/u);
  assert.match(runner, /https:\/\/127\.0\.0\.1\//u);
  assert.match(runner, /egress_probe_timeout/u);
  assert.match(runner, /--network "\$\{PROJECT\}-egress"/u);
});

test("LAB-04 V2 verifies report state, score, consentStage, coverage.unobserved and failureCategory", () => {
  assert.match(runner, /report\.coverage\?\.unobserved/u);
  assert.match(runner, /lab_v2_report_coverage_missing/u);
  assert.match(runner, /\['scored', 'not_evaluable'\]\.includes\(report\.score\?\.state\)/u);
  assert.match(runner, /lab_v2_report_score_invalid/u);
  assert.match(runner, /report\.consentStage !== undefined/u);
  assert.match(runner, /lab_v2_report_consent_stage_invalid/u);
  assert.match(runner, /lab_v2_completed_with_failure_category/u);
  assert.match(runner, /stage\('v2_report', 'completed', \{ state: v2State, reportStatus: v2Report\.status/u);
});

test("LAB-04 makes the browser runner readable by the container user (EE1: EACCES con umask 077)", () => {
  // El runner se escribe con umask 077 (modo 0600, propiedad del host) y el contenedor lo lee como pwuser.
  assert.match(runner, /chmod 0444 "\$TEMP_ROOT\/ui-runner\.mjs"/u);
  assert.ok(runner.indexOf('chmod 0444 "$TEMP_ROOT/ui-runner.mjs"') > runner.indexOf("cat > \"$TEMP_ROOT/ui-runner.mjs\""));
  assert.ok(runner.indexOf('chmod 0444 "$TEMP_ROOT/ui-runner.mjs"') < runner.indexOf('docker run --interactive --name "$UI_CONTAINER"'));
});

test("LAB-04 preflights fixture HTTPS on the isolated egress network before browser execution", () => {
  const preflight = runner.indexOf("LAB fixture HTTPS network probe passed");
  const browser = runner.indexOf('"$WORKER_DIR/ui-runner.mjs" <"$UI_STDIN"');
  assert.ok(preflight > 0 && preflight < browser);
  const probe = runner.slice(runner.indexOf("# Check the fixture route directly"), browser);
  assert.match(probe, /--network "\$\{PROJECT\}-egress"/u);
  assert.match(probe, /servername: hostname/u);
  assert.match(probe, /headers: \{ Host: hostname \}/u);
  assert.match(probe, /hostname: process\.env\.DS_LAB_FIXTURE_ADDRESS/u);
  assert.match(probe, /res\.headers\["set-cookie"\]/u);
  assert.match(probe, /lab_fixture_https_preflight/u);
  assert.match(probe, /attempt < 12/u);
  assert.match(probe, /stage: result\.stage, code: result\.code/u);
  assert.match(runner, /DS_LAB_EGRESS_NETWORK=.*node -e/u);
  assert.match(runner, /DS_LAB_FIXTURE_ADDRESS: "\$\{FIXTURE_EGRESS_IP\}"/u);
  assert.match(runner, /public_audit_lab_fixture_ready/u);
  assert.match(runner, /\| grep -q /u);
  assert.doesNotMatch(runner, /\| rg -q /u);
  assert.match(runner, /--user "\$\{FIXTURE_UID\}:\$\{FIXTURE_GID\}"/u);
  assert.match(runner, /FIXTURE_UID="\$\(id -u\)"/u);
  assert.match(runner, /LAB-04 scoped fixture startup \(synthetic endpoint only\)/u);
  assert.doesNotMatch(probe, /console\.(?:log|error).*?(?:cookie|body|hostname)/iu);
});

test("LAB-04 waits for web health before Chromium and records only safe runner state", () => {
  const webHealth = runner.indexOf("compose up --detach --no-build --wait --wait-timeout 60 development-security-web");
  const browser = runner.indexOf('"$WORKER_DIR/ui-runner.mjs" <"$UI_STDIN"');
  assert.ok(webHealth > 0 && webHealth < browser);
  assert.match(runner, /docker inspect --format '\{\{\.State\.Status\}\} \{\{\.State\.ExitCode\}\} \{\{\.State\.OOMKilled\}\}' "\$UI_CONTAINER"/u);
  assert.match(runner, /browser runner state: container_not_created_or_removed/u);
  assert.match(runner, /docker inspect --format '\{\{\.State\.Status\}\}' "\$UI_CONTAINER"/u);
  assert.match(runner, /lab_container_status_is_terminal "\$state"/u);
  assert.doesNotMatch(runner, /\.State\.Running/u);
  const runnerDiagnostics = runner.slice(runner.indexOf("LAB-04 scoped browser runner output:"), runner.indexOf("LAB-04 scoped failure logs"));
  assert.doesNotMatch(runnerDiagnostics, /targetUrl|cookie|headers|body|hostname/iu);
});

test("LAB-04 container startup states stay pending until a terminal exit", async () => {
  const script = `source "$1"
for status in created running restarting paused; do
  lab_container_status_is_terminal "$status" && exit 1
done
for status in exited dead; do
  lab_container_status_is_terminal "$status" || exit 1
done`;
  const result = spawnSync("bash", ["-c", script, "bash", CONTAINER_STATE_PATH.pathname], { encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
});

test("LAB-04 traces browser stages without logging URL or report content", () => {
  const stages = [
    "browser_launch", "ui_navigation", "first_entry_notice", "ssrf_preflight",
    "audit_form_readiness", "audit_input_fill", "first_analysis_request",
    "expected_first_failure", "retry_admission", "job_polling", "report_rendered", "runner_complete",
  ];
  let previous = -1;
  for (const stage of stages) {
    const position = runner.indexOf(`'${stage}'`);
    assert.ok(position > previous, `expected ${stage} after the prior runner stage`);
    previous = position;
  }
  assert.match(runner, /const safeCode = /u);
  assert.match(runner, /: 'UNKNOWN';/u);
  assert.match(runner, /UI_FORM_UNAVAILABLE/u);
  assert.match(runner, /documentStatus: navigationResponse\?\.status\(\) \?\? 0/u);
  assert.match(runner, /namedInputCount: await auditInput\.count\(\)/u);
  assert.match(runner, /scriptRequestOrigins: scriptRequestOrigins\.join\(','\)/u);
  assert.match(runner, /scriptResponses: scriptResponses\.join\(','\)/u);
  assert.match(runner, /failedScriptCodes: failedScriptCodes\.join\(','\)/u);
  assert.match(runner, /consoleErrorCategories: \[\.\.\.new Set\(consoleErrorCategories\)\]\.join\(','\)/u);
  assert.match(runner, /const category = \/content\.security\.policy/u);
  assert.doesNotMatch(runner, /consoleErrorCategories\.push\(content\)/u);
  assert.match(runner, /pageErrorNames: \[\.\.\.new Set\(pageErrorNames\)\]\.join\(','\)/u);
  assert.doesNotMatch(runner, /pageErrorNames\.push\(error\.message\)/u);
  assert.doesNotMatch(runner, /response\.text\(\)/u);
  assert.match(runner, /stage\('audit_form_probe', 'observed', formState\)/u);
  assert.match(runner, /runStage\('app_render', \(\) => page\.locator\('input'\)\.first\(\)\.waitFor\(/u);
  assert.ok(runner.indexOf("runStage('app_render'") < runner.indexOf("const notice = page.getByRole('dialog'"), "the probe waits for the lazily loaded V1 before looking at the notice and the form");
  assert.match(runner, /phase=\$\{phase\}/u);
  assert.ok(runner.indexOf("stage=browser_container phase=starting") < runner.indexOf("wait_for_log LAB-04_RETRY_READY"));
  assert.doesNotMatch(runner, /json_build_object\([^\n]*'target_url',\s*target_url/u);
  assert.doesNotMatch(runner, /visibleText:\s*\(/u);
});

test("LAB-04 reports a precise, content-free diagnostic when an expected browser element never appears", () => {
  assert.match(runner, /TimeoutError/u, "a Playwright timeout must not be reported as UNKNOWN");
  assert.match(runner, /reportMissing\('expected_first_failure', 'retry_button_visible'\)/u);
  assert.match(runner, /found=submit:\$\{submitButtons\}/u);
  assert.match(runner, /checkboxes/u);
  assert.match(runner, /admissions=/u);
  assert.doesNotMatch(runner, /expected_first_failure[^\n]*\btext\b/u);
});

test("LAB-04 ticks the authorization checkbox before requesting analysis, and proves no analysis starts without it", () => {
  assert.match(runner, /runStage\('authorization_gate'/u);
  assert.match(runner, /getByRole\('checkbox'\)\.first\(\)\.check\(\)/u);
  assert.match(runner, /lab_analysis_started_without_authorization/u);
  assert.ok(runner.indexOf("runStage('authorization_gate'") < runner.indexOf("runStage('expected_first_failure'"));
});

test("LAB-04 fixture startup diagnostics expose only an allowlisted stage and error code", () => {
  assert.match(fixtureContainer, /event: "public_audit_lab_fixture_start_failed"/u);
  assert.match(fixtureContainer, /const knownCodes = new Set\(\["EACCES"/u);
  assert.doesNotMatch(fixtureContainer, /error\.(?:message|stack)|console\.(?:log|error)/u);
});

test("LAB-04 privacy proxy keeps the production readiness and stats protocol", () => {
  assert.match(privacyProxy, /event: "privacy_proxy_ready"/u);
  assert.match(privacyProxy, /event: "privacy_proxy_stats"/u);
  assert.doesNotMatch(privacyProxy, /lab_privacy_proxy_(?:ready|closed)/u);
});

test("cleanup removes only this run's labeled resources and the exact Compose project", () => {
  assert.match(runner, /docker ps -aq --filter "label=\$\{LABEL_KEY\}=\$\{RUN_ID\}"/u);
  assert.match(runner, /docker network ls -q --filter "label=\$\{LABEL_KEY\}=\$\{RUN_ID\}"/u);
  assert.match(runner, /docker volume ls -q --filter "label=\$\{LABEL_KEY\}=\$\{RUN_ID\}"/u);
  assert.match(runner, /compose down --volumes --remove-orphans/u);
  assert.match(runner, /Refusing to remove unexpected labeled container/u);
  assert.match(runner, /Refusing to remove unexpected labeled network/u);
  assert.match(runner, /Refusing to remove unexpected labeled volume/u);
  assert.equal((runner.match(/docker network connect --alias "\$FIXTURE_ALIAS"/gu) ?? []).length, 1);
  assert.ok(runner.indexOf("compose stop --timeout 30 development-security-worker") < runner.indexOf("cleanup_labeled_runtime_resources || status=1"));
  assert.ok(runner.lastIndexOf("compose down --volumes --remove-orphans") < runner.lastIndexOf("cleanup_labeled_runtime_resources || status=1"));
});

test("LAB-04 enables the V2 transport facts flag on the worker and coordinator (EE1: sin bandera no hay hallazgo https ni nota)", () => {
  // Sin DS_PUBLIC_AUDIT_V2_TRANSPORT_FACTS_ENABLED=true la portada http sin redirección no produce la fila transport_http_homepage.
  assert.match(runner, /development-security-worker:\n\s+environment:\n\s+NODE_ENV: production\n\s+DS_PUBLIC_AUDIT_V2_TRANSPORT_FACTS_ENABLED: "true"/u);
  assert.match(runner, /development-security-runtime-coordinator:\n\s+environment:\n\s+DS_RUNTIME_EXECUTOR_IMAGE[^\n]*\n(?:\s+[A-Z_]+:[^\n]*\n)*?\s+DS_PUBLIC_AUDIT_V2_TRANSPORT_FACTS_ENABLED: "true"/u);
});
