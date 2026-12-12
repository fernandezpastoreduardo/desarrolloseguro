import { chromium } from "playwright";
import net from "node:net";
import process from "node:process";
import { clearTimeout, setTimeout } from "node:timers";
import { URL } from "node:url";
import { mkdir, rm } from "node:fs/promises";
import { createChromiumSmokeScenarioPlan } from "./chromium-scenarios.mjs";
import { createChromiumSmokeNssPlan, applyChromiumSmokeNssPlan } from "./nss-bootstrap.mjs";
import { sanitizeChromiumSmokeDiagnostic } from "./runner-contract.mjs";
import { verifyChromiumSmokePlaywrightBundle } from "./verify-playwright-bundle.mjs";

const FINAL_MARKER = "public-audit-lab-v2-final";
const READINESS_ATTEMPTS = 8;
const READINESS_INTERVAL_MS = 500;
const READINESS_TIMEOUT_MS = 500;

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

async function runScenario(scenario, { proxyAlias, proxyPort, caCertificatePath }) {
  const launch = createChromiumSmokeLaunchPlan({ scenario, proxyAlias, proxyPort });
  const nss = createChromiumSmokeNssPlan({ home: scenario.nssHome, caCertificatePath, trustCa: scenario.trustCa });
  await mkdir(scenario.nssHome, { recursive: true, mode: 0o700 });
  try {
    try { await applyChromiumSmokeNssPlan(nss); }
    catch { return sanitizeChromiumSmokeDiagnostic({ stage: "nss", code: "nss_import_failed", accepted: false }); }
    let browser;
    try {
      browser = await chromium.launch({
        headless: launch.headless,
        args: launch.args,
        env: { ...process.env, ...launch.environment },
        timeout: 15000,
      });
    } catch (error) {
      return sanitizeChromiumSmokeDiagnostic({
        stage: "browser",
        code: classifyChromiumSmokeLaunchError(error),
        accepted: false,
        launchError: summarizeChromiumSmokeLaunchError(error),
      });
    }
    try {
      let context;
      let page;
      try {
        context = await browser.newContext({ ignoreHTTPSErrors: false });
        page = await context.newPage();
      } catch { return sanitizeChromiumSmokeDiagnostic({ stage: "browser", code: "browser_context_failed", accepted: false }); }
      const responseStatuses = [];
      page.on("response", (response) => responseStatuses.push(response.status()));
      let response;
      let navigationError;
      try {
        response = await page.goto(scenario.url, { waitUntil: "domcontentloaded", timeout: 12000 });
      } catch (error) {
        navigationError = error;
      }
      if (scenario.name === "trusted_ca_redirect") {
        const finalBody = await page.locator("body").textContent().catch(() => "");
        const accepted = response?.status() === 200 && responseStatuses.includes(302) && responseStatuses.includes(200) && finalBody?.trim() === FINAL_MARKER;
        return sanitizeChromiumSmokeDiagnostic({ stage: "tls_positive", code: "redirect_302_final_200", accepted });
      }
      const code = certificateErrorCode(navigationError);
      const accepted = code === scenario.expectedFailureCode;
      return sanitizeChromiumSmokeDiagnostic({
        stage: scenario.name === "untrusted_ca_rejected" ? "tls_untrusted" : "tls_san",
        code: accepted ? scenario.expectedFailureCode : "capture_failed",
        accepted,
      });
    } finally {
      await browser.close();
    }
  } finally {
    await rm(scenario.nssHome, { recursive: true, force: true });
  }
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
  catch { return [sanitizeChromiumSmokeDiagnostic({ stage: "playwright_bundle", code: "playwright_bundle_invalid", accepted: false })]; }
  let readiness;
  try {
    readiness = await probeChromiumSmokeProxyFixtureReadiness(createChromiumSmokeReadinessProbePlan({
      proxyAddress: proxyAlias,
      proxyPort,
      fixtureHostname: hostname,
      fixturePort: 8443,
    }));
  } catch { return [sanitizeChromiumSmokeDiagnostic({ stage: "proxy", code: "proxy_unavailable", accepted: false })]; }
  const scenarios = createChromiumSmokeScenarioPlan({ runId, hostname, negativeHostname });
  const diagnostics = [...readiness];
  if (readiness.some(({ accepted }) => !accepted)) return diagnostics;
  for (const scenario of scenarios) diagnostics.push(await runScenario(scenario, { proxyAlias, proxyPort, caCertificatePath }));
  const proxyAccepted = await proxyRejectsUnlistedDestination(proxyAlias, proxyPort);
  diagnostics.push(sanitizeChromiumSmokeDiagnostic({ stage: "proxy", code: proxyAccepted ? "proxy_denied" : "capture_failed", accepted: proxyAccepted }));
  const egressBlocked = await directFixtureAddressBlocked(fixtureAddress);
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
    process.stdout.write('{"stage":"browser","code":"capture_failed","accepted":false}\n');
    process.exitCode = 1;
  }
}

if (process.argv[1] && process.argv[1].endsWith("browser-entrypoint.mjs")) main();
