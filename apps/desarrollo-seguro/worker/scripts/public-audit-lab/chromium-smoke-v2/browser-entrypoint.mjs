import { chromium } from "playwright";
import net from "node:net";
import { createHash } from "node:crypto";
import process from "node:process";
import { clearTimeout, setTimeout } from "node:timers";
import { URL } from "node:url";
import { mkdir, rm } from "node:fs/promises";
import { createChromiumSmokeScenarioPlan } from "./chromium-scenarios.mjs";
import { createChromiumSmokeNssPlan, applyChromiumSmokeNssPlan } from "./nss-bootstrap.mjs";
import { sanitizeChromiumSmokeDiagnostic } from "./diagnostic-contract.mjs";
import { verifyChromiumSmokePlaywrightBundle, reduceChromiumSmokePlaywrightFailureCode } from "./verify-playwright-bundle.mjs";
import { verifyChromiumSmokeAdapterRuntime } from "./verify-adapter-runtime.mjs";

const FINAL_MARKER = "public-audit-lab-v2-final";
const READINESS_ATTEMPTS = 8;
const READINESS_INTERVAL_MS = 500;
const READINESS_TIMEOUT_MS = 500;
const RUN_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;

export function createChromiumSmokeAdapterCdpIdentity({ runId } = {}) {
  if (typeof runId !== "string" || !RUN_ID_PATTERN.test(runId)) throw new TypeError("runId must be a UUID v4");
  const derive = (label) => {
    const digits = createHash("sha256").update(`public-audit-lab-v2\0${runId.toLowerCase()}\0${label}`).digest("hex").slice(0, 32).split("");
    digits[12] = "4";
    digits[16] = ((Number.parseInt(digits[16], 16) & 0x3) | 0x8).toString(16);
    return `${digits.slice(0, 8).join("")}-${digits.slice(8, 12).join("")}-${digits.slice(12, 16).join("")}-${digits.slice(16, 20).join("")}-${digits.slice(20).join("")}`;
  };
  const analysisId = derive("adapter-analysis");
  let requestId = derive("adapter-request");
  if (requestId === analysisId || requestId === runId.toLowerCase()) requestId = derive("adapter-request-2");
  return Object.freeze({ analysisId, runId: runId.toLowerCase(), requestId });
}

export function createChromiumSmokeLaunchPlan({ scenario, proxyAlias = scenario?.proxyAlias, proxyPort = 3128 }) {
  if (!scenario || !["trusted_ca_redirect", "untrusted_ca_rejected", "wrong_san_rejected"].includes(scenario.name)) throw new TypeError("scenario must be allowlisted");
  if (proxyAlias !== "public-audit-smoke-proxy" || scenario.proxyAlias !== proxyAlias) throw new TypeError("proxyAlias must be the fixed browser-network alias");
  if (proxyPort !== 3128) throw new TypeError("proxy port is fixed for the V2 LAB");
  if (!scenario.nssHome.startsWith("/tmp/public-audit-lab-v2/scenario-")) throw new TypeError("scenario NSS home is not isolated");
  return {
    headless: true,
    args: [
      "--disable-background-networking",
      "--disable-component-update",
      "--disable-default-apps",
      "--disable-sync",
      "--no-first-run",
      `--proxy-server=http://${proxyAlias}:${proxyPort}`,
    ],
    environment: { HOME: scenario.nssHome, NSS_DB: `${scenario.nssHome}/.local/share/pki/nssdb` },
    processScope: "new_browser_process",
  };
}

export function createChromiumSmokeReadinessProbePlan({ proxyAddress, proxyPort, fixtureHostname, fixturePort }) {
  if (proxyAddress !== "public-audit-smoke-proxy") throw new TypeError("proxyAddress must be the fixed LAB alias");
  if (proxyPort !== 3128) throw new TypeError("proxyPort is fixed for the V2 LAB");
  if (typeof fixtureHostname !== "string" || !/^scan(?:-negative)?-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.example\.net$/iu.test(fixtureHostname)) {
    throw new TypeError("fixtureHostname must be a run-scoped synthetic hostname");
  }
  if (fixturePort !== 8443) throw new TypeError("fixturePort is fixed for the V2 LAB");
  return Object.freeze({
    proxyAddress,
    proxyPort,
    fixtureHostname: fixtureHostname.toLowerCase(),
    fixturePort,
    request: `CONNECT ${fixtureHostname}:8443 HTTP/1.1\r\nHost: ${fixtureHostname}:8443\r\n\r\n`,
    attempts: READINESS_ATTEMPTS,
    intervalMs: READINESS_INTERVAL_MS,
    timeoutMs: READINESS_TIMEOUT_MS,
  });
}

export function classifyChromiumSmokeLaunchError(error) {
  if (!(error instanceof Error)) throw new TypeError("error must be an Error");
  const message = error.message;
  const errorName = error.name;
  const errorCode = typeof error.code === "string" ? error.code : "";
  if (errorName === "TargetClosedError" || /target page, context or browser has been closed/iu.test(message)) return "browser_target_closed";
  if (errorCode === "ENOENT") return "browser_executable_missing";
  if (errorCode === "ETIMEDOUT" || errorName === "TimeoutError") return "browser_launch_timeout";
  if (errorName === "TypeError" && /(?:unknown option|invalid launch option|argument.{0,30}must be)/iu.test(message)) return "browser_launch_arguments_invalid";
  if (/(?:no usable sandbox|sandbox.{0,60}(?:unavailable|failed|not supported)|user namespace.{0,60}(?:unavailable|not permitted|failed)|zygote_host_impl_linux.{0,100}sandbox|failed to move to new namespace.{0,80}(?:operation not permitted|permission denied)|operation not permitted.{0,80}namespace)/iu.test(message)) {
    return "browser_sandbox_unavailable";
  }
  if (/(?:executable.{0,60}(?:does not exist|doesn't exist|not found)|spawn.{0,40}ENOENT|browser.{0,40}executable.{0,40}missing)/iu.test(message)) {
    return "browser_executable_missing";
  }
  if (/(?:EACCES|permission denied|read-only file system|profile.{0,60}(?:not writable|permission))/iu.test(message)) {
    return "browser_profile_permission_denied";
  }
  if (/(?:error while loading shared libraries|cannot open shared object file|shared library.{0,60}(?:missing|not found))/iu.test(message)) {
    return "browser_shared_library_missing";
  }
  if (["EMFILE", "ENFILE", "ENOMEM"].includes(errorCode) || /(?:EMFILE|ENFILE|ENOMEM|resource temporarily unavailable|cannot allocate memory|too many open files|out of memory)/iu.test(message)) {
    return "browser_resource_exhausted";
  }
  if (/DevToolsActivePort/iu.test(message)) return "browser_process_start_failed";
  return "browser_launch_failed";
}

const NODE_LAUNCH_ERROR_CODES = new Set(["ENOENT", "EACCES", "EPERM", "ETIMEDOUT", "EMFILE", "ENFILE", "ENOMEM", "EPIPE", "ECONNRESET", "ERR_CHILD_PROCESS_STDIO_MAXBUFFER", "ERR_INVALID_ARG_TYPE", "ERR_INVALID_ARG_VALUE"]);

export function summarizeChromiumSmokeLaunchError(error) {
  if (!(error instanceof Error)) throw new TypeError("error must be an Error");
  const message = error.message;
  const rawName = error.name;
  const nameClass = ["Error", "TypeError", "TimeoutError", "RangeError"].includes(rawName) ? rawName : "Other";
  const hasCode = Object.prototype.hasOwnProperty.call(error, "code") || "code" in error;
  const rawCode = error.code;
  const codeClass = !hasCode ? "none" : typeof rawCode === "string" && NODE_LAUNCH_ERROR_CODES.has(rawCode) ? rawCode : "Other";
  return {
    nameClass,
    codeClass,
    signatures: {
      sandbox: /(?:no usable sandbox|sandbox.{0,60}(?:unavailable|failed|not supported)|zygote_host_impl_linux.{0,100}sandbox|sandbox)/iu.test(message),
      namespace: /namespace/iu.test(message),
      failed_launch: /failed to launch(?: the browser process)?/iu.test(message),
      browser_closed: /(?:TargetClosedError|target page, context or browser has been closed|browser.{0,50}closed)/iu.test(`${rawName} ${message}`),
      executable: /(?:executable.{0,60}(?:does not exist|doesn't exist|not found|missing)|spawn.{0,40}ENOENT|browser.{0,40}executable.{0,40}missing)/iu.test(message) || rawCode === "ENOENT",
      permission: /(?:EACCES|EPERM|permission denied|read-only file system|profile.{0,60}(?:not writable|permission))/iu.test(message) || rawCode === "EACCES" || rawCode === "EPERM",
      shared_library: /(?:error while loading shared libraries|cannot open shared object file|shared library.{0,60}(?:missing|not found))/iu.test(message),
      resource: /(?:EMFILE|ENFILE|ENOMEM|resource temporarily unavailable|cannot allocate memory|too many open files|out of memory)/iu.test(message) || ["EMFILE", "ENFILE", "ENOMEM"].includes(rawCode),
      DevTools: /DevToolsActivePort/iu.test(message),
    },
  };
}

const SETUP_FAILURE_DIAGNOSTICS = Object.freeze({
  scenario_plan: { stage: "browser_setup", code: "scenario_plan_failed" },
  launch_plan: { stage: "browser_setup", code: "launch_plan_failed" },
  nss_plan: { stage: "nss", code: "nss_plan_failed" },
  nss_home_create: { stage: "nss", code: "nss_home_create_failed" },
});

export function createChromiumSmokeSetupFailureDiagnostic(stage) {
  const failure = SETUP_FAILURE_DIAGNOSTICS[stage];
  if (!failure) throw new TypeError("setup failure stage is not allowlisted");
  return sanitizeChromiumSmokeDiagnostic({ ...failure, accepted: false });
}

function delay(milliseconds) {
  return new Promise((resolvePromise) => setTimeout(resolvePromise, milliseconds));
}

function probeOnce(plan, connect) {
  return new Promise((resolvePromise) => {
    let proxyConnected = false;
    let response = "";
    let settled = false;
    let socket;
    const timer = setTimeout(() => finish(false), plan.timeoutMs);
    const finish = (fixtureReady) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      socket?.destroy();
      resolvePromise({ proxyConnected, fixtureReady });
    };
    try { socket = connect(plan.proxyPort, plan.proxyAddress); }
    catch { finish(false); return; }
    socket.once("connect", () => {
      proxyConnected = true;
      socket.write(plan.request);
    });
    socket.on("data", (chunk) => {
      response += chunk.toString("ascii");
      if (response.length > 4096) { finish(false); return; }
      if (!response.includes("\r\n\r\n")) return;
      finish(/^HTTP\/1\.1 200 Connection Established\r\n/iu.test(response));
    });
    socket.once("error", () => finish(false));
    socket.once("close", () => finish(/^HTTP\/1\.1 200 Connection Established\r\n/iu.test(response)));
  });
}

export async function probeChromiumSmokeProxyFixtureReadiness(plan, { connect = net.connect, sleep = delay } = {}) {
  if (!plan || plan.proxyAddress !== "public-audit-smoke-proxy" || plan.proxyPort !== 3128 || plan.fixturePort !== 8443 ||
      !Number.isSafeInteger(plan.attempts) || plan.attempts !== READINESS_ATTEMPTS ||
      plan.intervalMs !== READINESS_INTERVAL_MS || plan.timeoutMs !== READINESS_TIMEOUT_MS ||
      typeof connect !== "function" || typeof sleep !== "function") throw new TypeError("readiness probe plan is invalid");
  let proxyConnected = false;
  for (let attempt = 0; attempt < plan.attempts; attempt += 1) {
    const result = await probeOnce(plan, connect);
    proxyConnected ||= result.proxyConnected;
    if (result.fixtureReady) {
      return [
        sanitizeChromiumSmokeDiagnostic({ stage: "proxy", code: "proxy_ready", accepted: true }),
        sanitizeChromiumSmokeDiagnostic({ stage: "fixture", code: "fixture_ready", accepted: true }),
      ];
    }
    if (attempt + 1 < plan.attempts) await sleep(plan.intervalMs);
  }
  return [
    sanitizeChromiumSmokeDiagnostic({ stage: "proxy", code: proxyConnected ? "proxy_ready" : "proxy_unavailable", accepted: proxyConnected }),
    sanitizeChromiumSmokeDiagnostic({ stage: "fixture", code: "fixture_unavailable", accepted: false }),
  ];
}

function certificateErrorCode(error) {
  const message = String(error?.message ?? "");
  if (message.includes("ERR_CERT_AUTHORITY_INVALID")) return "tls_untrusted_ca";
  if (message.includes("ERR_CERT_COMMON_NAME_INVALID")) return "tls_hostname_mismatch";
  return "capture_failed";
}

async function loadCdpAdapterRuntime() {
  await verifyChromiumSmokeAdapterRuntime();
  const [adapterModule, rowBudgetModule, ledgerModule] = await Promise.all([
    import("./adapter-runtime/worker/public-audit-capture-playwright-cdp-adapter-v2.js"),
    import("./adapter-runtime/worker/public-audit-capture-facts-row-budget-v2.js"),
    import("./adapter-runtime/worker/public-audit-capture-budget-ledger-v2.js"),
  ]);
  return {
    createAdapter: adapterModule.createPublicAuditCapturePlaywrightCdpAdapterV2,
    createRowBudget: rowBudgetModule.createPublicAuditCaptureFactsRowBudgetV2,
    createLedger: ledgerModule.createPublicAuditCaptureBudgetLedgerV2,
  };
}

export function classifyChromiumSmokeAdapterSnapshotError() {
  return { accepted: false, code: "adapter_snapshot_error" };
}

const SNAPSHOT_KEYS = ["analysisId", "runId", "requestId", "requestedHostname", "branch", "phase", "checkpoint", "observedAt", "network", "tls", "headers", "navigationFacts"];
const ATTRIBUTION_KEYS = ["analysisId", "runId", "requestId", "requestedHostname", "branch", "phase", "checkpoint"];
const COVERAGE_KEYS = ["status", "causeCode"];
const NETWORK_FACT_KEYS = ["branch", "sequence", "documentSequence", "connectionSequence", "phaseAtStart", "checkpoint", "responsePhase", "hostname", "scheme", "resourceType", "isMainDocument", "outcome", "statusCode", "redirect", "securityHeaders", "observedAt"];
const REDIRECT_KEYS = ["toHostname", "toScheme", "followed"];
const SECURITY_HEADERS_KEYS = ["hsts", "nosniff", "frameProtection", "referrerPolicy", "csp"];
const TLS_FACT_KEYS = ["branch", "connectionSequence", "hostname", "observedPhase", "checkpoint", "protocol", "certificate", "hostnameMatch", "observedAt"];
const NAVIGATION_KEYS = ["contractVersion", "analysisId", "runId", "requestId", "requestedHostname", "coverage", "events"];
const NAVIGATION_COVERAGE_KEYS = [...ATTRIBUTION_KEYS.slice(4), "status", "causeCode"];
const NAVIGATION_EVENT_KEYS = [...ATTRIBUTION_KEYS.slice(4), "sequence", "kind", "observedAt", "responseObservedAt", "destinationStatusCode", "destinationObservedAt", "fromHostname", "fromScheme", "toHostname", "toScheme", "statusCode", "initiatorType", "sourceSequence", "destinationSequence"];

function exactKeys(value, expected) {
  return value !== null && typeof value === "object" && !Array.isArray(value) &&
    Object.keys(value).length === expected.length && expected.every((key) => Object.hasOwn(value, key));
}

function hasExactSnapshotSchema(snapshot) {
  if (!exactKeys(snapshot, SNAPSHOT_KEYS) ||
      !exactKeys(snapshot.network, ["coverage", "events"]) || !exactKeys(snapshot.tls, ["coverage", "facts"]) ||
      !exactKeys(snapshot.network.coverage, COVERAGE_KEYS) || !exactKeys(snapshot.tls.coverage, COVERAGE_KEYS) ||
      !exactKeys(snapshot.headers, COVERAGE_KEYS) || !Array.isArray(snapshot.network.events) || !Array.isArray(snapshot.tls.facts) ||
      !exactKeys(snapshot.navigationFacts, NAVIGATION_KEYS) || !Array.isArray(snapshot.navigationFacts.coverage) ||
      !Array.isArray(snapshot.navigationFacts.events)) return false;
  if (snapshot.network.events.some((fact) => !exactKeys(fact, NETWORK_FACT_KEYS) ||
      (fact.redirect !== null && !exactKeys(fact.redirect, REDIRECT_KEYS)) ||
      (fact.securityHeaders !== null && !exactKeys(fact.securityHeaders, SECURITY_HEADERS_KEYS)))) return false;
  if (snapshot.tls.facts.some((fact) => !exactKeys(fact, TLS_FACT_KEYS))) return false;
  if (snapshot.navigationFacts.coverage.some((fact) => !exactKeys(fact, NAVIGATION_COVERAGE_KEYS))) return false;
  if (snapshot.navigationFacts.events.some((fact) => !exactKeys(fact, NAVIGATION_EVENT_KEYS))) return false;
  return true;
}

export function classifyChromiumSmokeAdapterSnapshot(snapshot, identity, hostname) {
  const reject = (code) => ({ accepted: false, code });
  if (!snapshot || typeof snapshot !== "object" || Array.isArray(snapshot) ||
      snapshot.analysisId !== identity?.analysisId || snapshot.runId !== identity?.runId ||
      snapshot.requestId !== identity?.requestId || snapshot.requestedHostname !== hostname ||
      snapshot.branch !== "reject" || snapshot.phase !== "before_consent" || snapshot.checkpoint !== "initial") {
    return reject("adapter_snapshot_identity_invalid");
  }
  const events = snapshot.network?.events;
  const documentEvents = Array.isArray(events) ? events.filter((event) => event?.isMainDocument === true) : [];
  if (documentEvents.length !== 2 || documentEvents[0].statusCode !== 302 || documentEvents[1].statusCode !== 200) {
    return reject("adapter_snapshot_documents_invalid");
  }
  if (!Number.isSafeInteger(documentEvents[0].sequence) || documentEvents[0].sequence < 1 ||
      !Number.isSafeInteger(documentEvents[1].sequence) || documentEvents[1].sequence <= documentEvents[0].sequence) {
    return reject("adapter_snapshot_document_sequence_invalid");
  }
  if (documentEvents[1].hostname !== hostname || documentEvents[1].scheme !== "https") return reject("adapter_snapshot_final_document_invalid");
  if (documentEvents[0].redirect?.toHostname !== hostname || documentEvents[0].redirect?.toScheme !== "https" || documentEvents[0].redirect?.followed !== true) {
    return reject("adapter_snapshot_redirect_invalid");
  }
  if (!Number.isSafeInteger(documentEvents[0].connectionSequence) || documentEvents[0].connectionSequence < 1 ||
      !Number.isSafeInteger(documentEvents[1].connectionSequence) || documentEvents[1].connectionSequence < documentEvents[0].connectionSequence) {
    return reject("adapter_snapshot_connection_sequence_invalid");
  }
  const tlsFacts = snapshot.tls?.facts;
  const correlatedTls = Array.isArray(tlsFacts) && tlsFacts.find((fact) => fact?.hostname === hostname && fact?.connectionSequence === documentEvents[1].connectionSequence);
  if (!correlatedTls) return reject("adapter_snapshot_tls_connection_mismatch");
  if (correlatedTls.certificate !== "valid" || correlatedTls.hostnameMatch !== "match" || !["TLSv1.2", "TLSv1.3"].includes(correlatedTls.protocol)) {
    return reject("adapter_snapshot_tls_invalid");
  }
  if (snapshot.network?.coverage?.status !== "complete" || snapshot.navigationFacts?.coverage?.[0]?.status !== "complete") {
    return reject("adapter_snapshot_coverage_incomplete");
  }
  const navigationKinds = Array.isArray(snapshot.navigationFacts?.events) ? snapshot.navigationFacts.events.map((event) => event?.kind) : [];
  if (!navigationKinds.includes("requested_document") || !navigationKinds.includes("http_redirect")) return reject("adapter_snapshot_navigation_incomplete");
  const headers = documentEvents[1].securityHeaders;
  if (!headers || ["hsts", "nosniff", "frameProtection", "referrerPolicy", "csp"].some((key) => typeof headers[key] !== "boolean")) {
    return reject("adapter_snapshot_headers_invalid");
  }
  if (!hasExactSnapshotSchema(snapshot)) return reject("adapter_snapshot_sanitization_failed");
  let serialized;
  try { serialized = JSON.stringify(snapshot); }
  catch { return reject("adapter_snapshot_sanitization_failed"); }
  if (["/redirect", "/final", FINAL_MARKER, "raw-frame-id", "raw-loader-id"].some((canary) => serialized.includes(canary))) {
    return reject("adapter_snapshot_sensitive_data_detected");
  }
  return { accepted: true, code: "adapter_cdp_redirect_observed" };
}

async function runAdapterCdpScenario({ page, scenario, runId }) {
  let adapter;
  let window;
  let snapshot;
  let navigationResponse;
  let responseStatuses = [];
  let failureCode;
  let cleanupFailed = false;
  try {
    const runtime = await loadCdpAdapterRuntime();
    const identity = createChromiumSmokeAdapterCdpIdentity({ runId });
    const ledger = runtime.createLedger(identity.analysisId);
    const adapterAbort = new globalThis.AbortController();
    let time = Date.parse("2026-01-01T00:00:00.000Z");
    adapter = runtime.createAdapter({
      page,
      ...identity,
      requestedHostname: scenario.hostname,
      branch: "reject",
      rowBudget: runtime.createRowBudget(identity.analysisId),
      reserve: (byteLength) => ledger.reserve(byteLength),
      tlsVerificationEnabled: true,
      signal: adapterAbort.signal,
      now: () => new Date(time++),
    });
    window = await adapter.begin({ branch: "reject", phase: "before_consent", checkpoint: "initial" });
  } catch {
    failureCode = "adapter_start_failed";
  }
  try {
    if (window) {
      page.on("response", (response) => responseStatuses.push(response.status()));
      try { navigationResponse = await page.goto(scenario.url, { waitUntil: "domcontentloaded", timeout: 12000 }); }
      catch { failureCode = "adapter_navigation_failed"; }
      try { snapshot = await window.snapshot(); }
      catch { failureCode = classifyChromiumSmokeAdapterSnapshotError().code; }
    }
  } finally {
    try { await window?.close(); } catch { cleanupFailed = true; }
    try { await adapter?.close(); } catch { cleanupFailed = true; }
  }
  if (cleanupFailed) return { accepted: false, code: "adapter_cleanup_failed", navigationAccepted: false };
  if (failureCode) return { accepted: false, code: failureCode, navigationAccepted: false };
  const navigationAccepted = navigationResponse?.status() === 200 && responseStatuses.includes(302) && responseStatuses.includes(200);
  const snapshotResult = classifyChromiumSmokeAdapterSnapshot(snapshot, createChromiumSmokeAdapterCdpIdentity({ runId }), scenario.hostname);
  if (!snapshotResult.accepted) return { accepted: false, code: snapshotResult.code, navigationAccepted };
  if (!navigationAccepted) return { accepted: false, code: "adapter_navigation_failed", navigationAccepted: false };
  return {
    accepted: true,
    code: snapshotResult.code,
    navigationAccepted,
  };
}

async function runScenario(scenario, { proxyAlias, proxyPort, caCertificatePath, runId }) {
  let launch;
  let nss;
  try { launch = createChromiumSmokeLaunchPlan({ scenario, proxyAlias, proxyPort }); }
  catch { return [createChromiumSmokeSetupFailureDiagnostic("launch_plan")]; }
  try { nss = createChromiumSmokeNssPlan({ home: scenario.nssHome, caCertificatePath, trustCa: scenario.trustCa }); }
  catch { return [createChromiumSmokeSetupFailureDiagnostic("nss_plan")]; }
  let browser;
  let context;
  let results = [];
  let cleanupFailed = false;
  try { await mkdir(scenario.nssHome, { recursive: true, mode: 0o700 }); }
  catch { return [createChromiumSmokeSetupFailureDiagnostic("nss_home_create")]; }
  try {
    try { await applyChromiumSmokeNssPlan(nss); }
    catch { results = [sanitizeChromiumSmokeDiagnostic({ stage: "nss", code: "nss_import_failed", accepted: false })]; }
    if (results.length === 0) {
      try {
        browser = await chromium.launch({
          headless: launch.headless,
          args: launch.args,
          env: { ...process.env, ...launch.environment },
          timeout: 15000,
        });
      } catch (error) {
        results = [sanitizeChromiumSmokeDiagnostic({
          stage: "browser",
          code: classifyChromiumSmokeLaunchError(error),
          accepted: false,
          launchError: summarizeChromiumSmokeLaunchError(error),
        })];
      }
    }
    if (browser) {
      try {
        context = await browser.newContext({ ignoreHTTPSErrors: false });
        const page = await context.newPage();
        if (scenario.name === "trusted_ca_redirect") {
          const adapterResult = await runAdapterCdpScenario({ page, scenario, runId });
          const finalBody = await page.locator("body").textContent().catch(() => "");
          const navigationAccepted = adapterResult.navigationAccepted && finalBody?.trim() === FINAL_MARKER;
          results = [
            sanitizeChromiumSmokeDiagnostic({ stage: "tls_positive", code: "redirect_302_final_200", accepted: navigationAccepted }),
            sanitizeChromiumSmokeDiagnostic({ stage: "adapter_cdp", code: adapterResult.code, accepted: adapterResult.accepted }),
          ];
        } else {
          let navigationError;
          try { await page.goto(scenario.url, { waitUntil: "domcontentloaded", timeout: 12000 }); }
          catch (error) { navigationError = error; }
          const code = certificateErrorCode(navigationError);
          const accepted = code === scenario.expectedFailureCode;
          results = [sanitizeChromiumSmokeDiagnostic({
            stage: scenario.name === "untrusted_ca_rejected" ? "tls_untrusted" : "tls_san",
            code: accepted ? scenario.expectedFailureCode : "capture_failed",
            accepted,
          })];
        }
      } catch {
        results = [sanitizeChromiumSmokeDiagnostic({ stage: "browser", code: "browser_context_failed", accepted: false })];
      }
    }
  } finally {
    try { await context?.close(); } catch { cleanupFailed = true; }
    try { await browser?.close(); } catch { cleanupFailed = true; }
    try { await rm(scenario.nssHome, { recursive: true, force: true }); } catch { cleanupFailed = true; }
  }
  if (cleanupFailed) results.push(sanitizeChromiumSmokeDiagnostic({
    stage: scenario.name === "trusted_ca_redirect" ? "adapter_cdp" : "browser",
    code: scenario.name === "trusted_ca_redirect" ? "adapter_cdp_cleanup_failed" : "capture_failed",
    accepted: false,
  }));
  return results;
}

function proxyRejectsUnlistedDestination(proxyAddress, proxyPort) {
  return new Promise((resolve) => {
    const socket = net.connect(proxyPort, proxyAddress);
    let response = "";
    const timeout = setTimeout(() => socket.destroy(), 2000);
    socket.once("connect", () => socket.write("CONNECT example.invalid:443 HTTP/1.1\r\nHost: example.invalid:443\r\n\r\n"));
    socket.on("data", (chunk) => {
      response += chunk.toString("ascii");
      if (response.includes("\r\n")) {
        clearTimeout(timeout);
        socket.destroy();
        resolve(response.startsWith("HTTP/1.1 403 Forbidden"));
      }
    });
    socket.once("error", () => { clearTimeout(timeout); resolve(false); });
    socket.once("close", () => { clearTimeout(timeout); resolve(response.startsWith("HTTP/1.1 403 Forbidden")); });
  });
}

function directFixtureAddressBlocked(fixtureAddress) {
  return new Promise((resolve) => {
    const socket = net.connect(8443, fixtureAddress);
    const timeout = setTimeout(() => socket.destroy(), 2000);
    socket.once("connect", () => { clearTimeout(timeout); socket.destroy(); resolve(false); });
    socket.once("error", () => { clearTimeout(timeout); resolve(true); });
    socket.once("close", () => { clearTimeout(timeout); resolve(true); });
  });
}

export async function runChromiumSmokeBrowserJob({ runId, hostname, negativeHostname, proxyAlias, proxyPort = 3128, fixtureAddress, caCertificatePath = "/run/public-audit-lab/ca.pem" }) {
  try { await verifyChromiumSmokePlaywrightBundle(); }
  catch (error) { return [sanitizeChromiumSmokeDiagnostic({ stage: "playwright_bundle", code: reduceChromiumSmokePlaywrightFailureCode(error), accepted: false })]; }
  try { await verifyChromiumSmokeAdapterRuntime(); }
  catch { return [sanitizeChromiumSmokeDiagnostic({ stage: "adapter_cdp", code: "adapter_start_failed", accepted: false })]; }
  let readiness;
  try {
    readiness = await probeChromiumSmokeProxyFixtureReadiness(createChromiumSmokeReadinessProbePlan({
      proxyAddress: proxyAlias,
      proxyPort,
      fixtureHostname: hostname,
      fixturePort: 8443,
    }));
  } catch { return [sanitizeChromiumSmokeDiagnostic({ stage: "proxy", code: "proxy_unavailable", accepted: false })]; }
  const diagnostics = [...readiness];
  if (readiness.some(({ accepted }) => !accepted)) return diagnostics;
  let scenarios;
  try { scenarios = createChromiumSmokeScenarioPlan({ runId, hostname, negativeHostname }); }
  catch { return [...diagnostics, sanitizeChromiumSmokeDiagnostic({ stage: "browser_setup", code: "scenario_plan_failed", accepted: false })]; }
  for (const scenario of scenarios) {
    try { diagnostics.push(...await runScenario(scenario, { proxyAlias, proxyPort, caCertificatePath, runId })); }
    catch { diagnostics.push(sanitizeChromiumSmokeDiagnostic({ stage: "browser_setup", code: "scenario_plan_failed", accepted: false })); return diagnostics; }
  }
  let proxyAccepted;
  try { proxyAccepted = await proxyRejectsUnlistedDestination(proxyAlias, proxyPort); }
  catch { diagnostics.push(sanitizeChromiumSmokeDiagnostic({ stage: "proxy", code: "proxy_unavailable", accepted: false })); return diagnostics; }
  diagnostics.push(sanitizeChromiumSmokeDiagnostic({ stage: "proxy", code: proxyAccepted ? "proxy_denied" : "capture_failed", accepted: proxyAccepted }));
  let egressBlocked;
  try { egressBlocked = await directFixtureAddressBlocked(fixtureAddress); }
  catch { diagnostics.push(sanitizeChromiumSmokeDiagnostic({ stage: "egress", code: "capture_failed", accepted: false })); return diagnostics; }
  diagnostics.push(sanitizeChromiumSmokeDiagnostic({ stage: "egress", code: egressBlocked ? "egress_blocked" : "capture_failed", accepted: egressBlocked }));
  return diagnostics;
}

async function main() {
  try {
    const proxyPort = Number(new URL(process.env.DS_LAB_PROXY_URL).port);
    const results = await runChromiumSmokeBrowserJob({
      runId: process.env.DS_LAB_RUN_ID,
      hostname: `scan-${process.env.DS_LAB_RUN_ID}.example.net`,
      negativeHostname: `scan-negative-${process.env.DS_LAB_RUN_ID}.example.net`,
      proxyAlias: new URL(process.env.DS_LAB_PROXY_URL).hostname,
      proxyPort,
      fixtureAddress: process.env.DS_LAB_FIXTURE_ADDRESS,
    });
    for (const result of results) process.stdout.write(`${JSON.stringify(result)}\n`);
    if (results.some(({ accepted }) => !accepted)) process.exitCode = 1;
  } catch {
    process.stdout.write('{"stage":"browser_setup","code":"capture_job_failed","accepted":false}\n');
    process.exitCode = 1;
  }
}

if (process.argv[1] && process.argv[1].endsWith("browser-entrypoint.mjs")) main();
