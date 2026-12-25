// Driver duradero de laboratorio V2 (fuera del repositorio).
// Uso: node v2-lab-run.mjs <worktree> <dominio> [salida.json]
//
// Ejecuta el procesador V2 del worker YA COMPILADO (<worktree>/apps/desarrollo-seguro/worker/dist) en local, sin Docker
// ni coordinador: el socket del coordinador se sustituye por un ejecutor en proceso que llama al mismo entrypoint que
// usa produccion (runPublicAuditV2BrowserExecutor), con Chromium headless local (Playwright) y el proxy de egreso real
// del worker (createPrivacyEgressProxy) en 127.0.0.1. La red de la sonda de transporte usa el observador real del worker.
// No compila, no instala dependencias, no escribe en el repositorio.

import { mkdir, writeFile, access } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { resolve, join, dirname } from "node:path";
import { homedir } from "node:os";
import { pathToFileURL, fileURLToPath } from "node:url";
import { buildLabClaim } from "./v2-lab-claim.mjs";

// Dominios autorizados (memoria reference-authorized-test-domains.md, 2026-12-23). Cualquier otro se rechaza.
const AUTHORIZED_DOMAINS = new Map([
  ["desarrolloseguro.org", "no consent: solo modal informativa, sin cookies no tecnicas"],
  ["grumphya.com", "solo lectura; objetivo de auditoria publica, nunca se modifica"],
  ["casarurallola.com", "cookies de seguimiento sin interaccion y sin dialogo"],
  ["talentoypersonas.com", "consentimiento sin enlace suficiente, cookies _ga sin interaccion"],
  ["bigmat.es", "consentimiento personalizado que funciona bien"],
  ["cubbe.es", "edge case: dos CMP a la vez"],
  ["heraldo.es", "paywall con abuso sobre socios"],
]);

// Flags de produccion (docker compose: ${VAR:-default}). LI_OPTIONS por defecto false.
const PRODUCTION_FLAGS = {
  DS_PUBLIC_AUDIT_V2_BROWSER_ENABLED: "true",
  DS_PUBLIC_AUDIT_V2_BROWSER_REJECT_ENABLED: "true",
  DS_PUBLIC_AUDIT_V2_BROWSER_COOKIELESS_ENABLED: "true",
  DS_PUBLIC_AUDIT_V2_BROWSER_LI_OPTIONS_ENABLED: "false",
  DS_PUBLIC_AUDIT_V2_BROWSER_PERFORMANCE_ENABLED: "true",
  DS_PUBLIC_AUDIT_V2_SCORE_V3_ENABLED: "true",
  DS_PUBLIC_AUDIT_V2_SCORE_V3_DIMENSIONS_PUBLISH_ENABLED: "true",
  DS_PUBLIC_AUDIT_V2_CONSENT_STAGE_ENABLED: "true",
  DS_PUBLIC_AUDIT_V2_COOKIE_POLICY_READ_ENABLED: "true",
};

// Claves cuya primera aparicion se resume en el informe (la forma exacta la fija el worker).
const SUMMARY_KEYS = new Set([
  "consentStage", "nonExemptCookiesBeforeChoice", "consentDiagnosis", "browserDiagnostic", "scoreV3", "score",
  "performanceMeasurements", "captureFailureCode", "captureCauseCode", "failureCode",
  "essentialObservationStatus", "captureComplete",
]);

function fail(message, code = 2) {
  process.stderr.write(`${message}\n`);
  process.exit(code);
}

const [worktreeArg, domainArg, outArg] = process.argv.slice(2);
if (!worktreeArg || !domainArg) {
  fail("Uso: node v2-lab-run.mjs <worktree> <dominio> [salida.json]");
}
const domain = domainArg.trim().toLowerCase();
if (!AUTHORIZED_DOMAINS.has(domain)) {
  fail(`Dominio no autorizado: ${domain}. Permitidos: ${[...AUTHORIZED_DOMAINS.keys()].join(", ")}`);
}

const worktree = resolve(worktreeArg);
const workerDir = join(worktree, "apps", "desarrollo-seguro", "worker");
const distDir = join(workerDir, "dist");
const requiredDist = [
  "public-audit-v2-browser-processor-from-coordinator.js",
  "public-audit-v2-browser-executor-entrypoint.js",
  "public-audit-v2-browser-observation.js",
  "privacy-egress-proxy.js",
  "transport-v1-network-observer.js",
  "transport-v1-observer-profile-options.js",
  "transport-v1-executor.js",
  "public-audit-v2-performance-run.js",
  "public-audit-v2-consent-reject-step.js",
  "public-audit-v2-tracker-recognition-annotator.js",
  "public-audit-v2-browser-config.js",
  "public-audit-v2-score-v3-config.js",
  "public-audit-v2-browser-run-contract.js",
  "public-audit-v2-browser-observation-types.js",
  "public-audit-v2-performance-budget-limits.js",
  "public-audit-v2-browser-proxy.js",
  "public-audit-v2-worker-config.js",
];
for (const file of requiredDist) {
  try {
    await access(join(distDir, file));
  } catch {
    fail(
      `Falta dist/${file} en ${distDir}.\n` +
      `Compila sin instalar nada con binarios locales:\n` +
      `  cd ${workerDir} && ./node_modules/.bin/tsc -p tsconfig.build.json`,
    );
  }
}

const dist = (file) => pathToFileURL(join(distDir, file)).href;
const mod = {};
for (const file of requiredDist) {
  mod[file] = await import(dist(file));
}

// Flags: se respetan las variables ya definidas en el entorno; si no lo estan, se usa el valor de produccion.
const effectiveFlags = {};
for (const [name, value] of Object.entries(PRODUCTION_FLAGS)) {
  process.env[name] ??= value;
  effectiveFlags[name] = process.env[name];
}

const browserConfig = mod["public-audit-v2-browser-config.js"];
const scoreConfig = mod["public-audit-v2-score-v3-config.js"];
const workerConfig = mod["public-audit-v2-worker-config.js"];
const flagsResolved = {
  // Bandera de hechos de transporte: apagada si no está definida (igual que el registro de producción).
  transportFacts: workerConfig.resolvePublicAuditV2TransportFactsEnabled(process.env),
  browser: browserConfig.resolvePublicAuditV2BrowserEnabled(process.env),
  reject: browserConfig.resolvePublicAuditV2BrowserRejectEnabled(process.env),
  cookieless: browserConfig.resolvePublicAuditV2BrowserCookielessEnabled(process.env),
  liOptions: browserConfig.resolvePublicAuditV2BrowserLiOptionsEnabled(process.env),
  performance: browserConfig.resolvePublicAuditV2BrowserPerformanceEnabled(process.env),
  consentStage: browserConfig.resolvePublicAuditV2ConsentStageEnabled(process.env),
  cookiePolicyRead: browserConfig.resolvePublicAuditV2CookiePolicyReadEnabled(process.env),
  scoreV3: scoreConfig.resolvePublicAuditV2ScoreV3Enabled(process.env),
};

const { createPublicAuditV2BrowserProcessorFromCoordinator } = mod["public-audit-v2-browser-processor-from-coordinator.js"];
const { runPublicAuditV2BrowserExecutor, PUBLIC_AUDIT_V2_EXECUTOR_EXIT_CODES } = mod["public-audit-v2-browser-executor-entrypoint.js"];
const { observePublicAuditV2BeforeChoice } = mod["public-audit-v2-browser-observation.js"];
const { createPrivacyEgressProxy } = mod["privacy-egress-proxy.js"];
const { createTransportV1NetworkObserver } = mod["transport-v1-network-observer.js"];
const { getTransportV1ObserverProfileOptions } = mod["transport-v1-observer-profile-options.js"];
const { TransportV1NetworkExecutor } = mod["transport-v1-executor.js"];
const { runPublicAuditV2PerformanceRun } = mod["public-audit-v2-performance-run.js"];
const { createPublicAuditV2RejectAfterObserve } = mod["public-audit-v2-consent-reject-step.js"];
const { createDefaultPublicAuditTrackerCatalogV2 } = mod["public-audit-v2-tracker-recognition-annotator.js"];
const { MAX_OBSERVATION_RECEIVED_BYTES } = mod["public-audit-v2-browser-observation-types.js"];
const { PERFORMANCE_BUDGET_DEFAULT_STAGE_MAX_RECEIVED_BYTES } = mod["public-audit-v2-performance-budget-limits.js"];

const targetUrl = `https://${domain}/`;
const catalog = createDefaultPublicAuditTrackerCatalogV2();
const progressTrace = [];
const rejectDiagnostics = [];
const observationDiagnostics = [];
const stageLog = [];

// Ejecutor en proceso: mismo entrypoint que produccion, con proxy de egreso por ejecucion (un proxy por peticion).
async function inProcessExchange(line, signal, onProgressLine) {
  let maxReceivedBytes = MAX_OBSERVATION_RECEIVED_BYTES;
  let stage = "observation";
  try {
    const parsed = JSON.parse(line);
    if (parsed?.performance === true) {
      stage = "performance";
      maxReceivedBytes = PERFORMANCE_BUDGET_DEFAULT_STAGE_MAX_RECEIVED_BYTES;
    } else if (typeof parsed?.budget?.maxReceivedBytes === "number") {
      maxReceivedBytes = parsed.budget.maxReceivedBytes;
    }
  } catch {
    // La validacion estricta de la entrada la hace el entrypoint.
  }
  const proxy = createPrivacyEgressProxy({ host: "127.0.0.1", port: 0, maxReceivedBytes });
  const address = await proxy.listen();
  const proxyUrl = `http://127.0.0.1:${address.port}`;
  let output = "";
  const started = Date.now();
  try {
    const code = await runPublicAuditV2BrowserExecutor({
      readInput: async () => line,
      writeLine: (text) => { output = text; },
      writeProgressLine: (text) => { onProgressLine?.(text); },
      proxyUrl,
      observe: (options) => observePublicAuditV2BeforeChoice({
        ...options,
        signal,
        onDiagnostic: (diagnostic) => { observationDiagnostics.push({ stage, ...diagnostic }); options.onDiagnostic?.(diagnostic); },
      }),
      createAfterObserve: () => createPublicAuditV2RejectAfterObserve(
        () => new Date(),
        (diagnostic) => rejectDiagnostics.push(diagnostic),
      ),
      catalog,
      measurePerformance: ({ targetUrl: perfTarget, proxyUrl: perfProxy }) =>
        runPublicAuditV2PerformanceRun({ targetUrl: perfTarget, proxyUrl: perfProxy }),
    });
    stageLog.push({ stage, exitCode: code, exitCodeName: Object.keys(PUBLIC_AUDIT_V2_EXECUTOR_EXIT_CODES).find((k) => PUBLIC_AUDIT_V2_EXECUTOR_EXIT_CODES[k] === code) ?? "unknown", ms: Date.now() - started, proxyStats: proxy.stats() });
  } finally {
    await proxy.close();
  }
  return output;
}

// Sonda de red: el observador real del worker, sin Docker. Perfil de transporte.
const networkRunner = {
  execute: (job, signal, onNetworkPhase) => {
    const observer = createTransportV1NetworkObserver(getTransportV1ObserverProfileOptions("transport-v1"));
    const executor = new TransportV1NetworkExecutor(observer);
    return executor.executeWithNetworkPhases(job, signal, onNetworkPhase ?? (() => {}));
  },
};

// Busqueda recursiva acotada de las claves de resumen (primera aparicion por clave).
function summarize(root) {
  const found = {};
  const visit = (value, path, depth) => {
    if (depth > 8 || value === null || typeof value !== "object") return;
    for (const [key, child] of Object.entries(value)) {
      const childPath = path ? `${path}.${key}` : key;
      if (SUMMARY_KEYS.has(key) && !(key in found)) {
        const text = JSON.stringify(child) ?? "null";
        found[key] = { path: childPath, value: text.length > 4000 ? `${text.slice(0, 4000)}...[truncado]` : JSON.parse(text) };
      }
      visit(child, childPath, depth + 1);
    }
  };
  visit(root, "", 0);
  return found;
}

const result = { domain, targetUrl, worktree, authorizedReason: AUTHORIZED_DOMAINS.get(domain), generatedAt: new Date().toISOString() };
result.flags = { env: effectiveFlags, resolved: flagsResolved };
const started = Date.now();
const controller = new AbortController();
const timer = setTimeout(() => controller.abort(), 10 * 60 * 1000);

try {
  const processor = createPublicAuditV2BrowserProcessorFromCoordinator({
    runner: networkRunner,
    // El socket no se usa: la observacion se resuelve con inProcessExchange.
    coordinator: { socketPath: "/dev/null/unused", expectedSocketUid: 0, expectedSocketGid: 0 },
    exchange: inProcessExchange,
    catalog,
    onProgress: (progress) => progressTrace.push({ ms: Date.now() - started, ...progress }),
    afterReject: flagsResolved.reject,
    cookieless: flagsResolved.cookieless,
    legitimateInterestOptions: flagsResolved.liOptions,
    consentStage: flagsResolved.consentStage,
    performance: flagsResolved.performance,
    cookiePolicyRead: flagsResolved.cookiePolicyRead,
    transportFactsEnabled: flagsResolved.transportFacts,
    scoreV3: flagsResolved.scoreV3 ? { enabled: true, publishDimensions: process.env.DS_PUBLIC_AUDIT_V2_SCORE_V3_DIMENSIONS_PUBLISH_ENABLED === "true" } : { enabled: false },
  });
  const claim = buildLabClaim(domain, targetUrl);
  const outcome = await processor.execute(claim, controller.signal);
  result.outcome = outcome.outcome;
  result.failureCode = outcome.failureCode ?? null;
  result.failedStage = outcome.stage ?? null;
  result.summary = summarize(outcome);
  result.raw = outcome;
} catch (error) {
  result.error = { name: error?.name ?? "Error", code: typeof error?.code === "string" ? error.code : null, message: String(error?.message ?? error).slice(0, 300) };
} finally {
  clearTimeout(timer);
}

result.durationMs = Date.now() - started;
result.progress = progressTrace;
result.stages = stageLog;
result.observationDiagnostics = observationDiagnostics;
result.rejectDiagnostics = rejectDiagnostics;

const outPath = outArg
  ? resolve(outArg)
  : join(homedir(), ".claude", "ds-tools", "out", `${domain}-${new Date().toISOString().replace(/[:.]/g, "-")}.json`);
await mkdir(dirname(outPath), { recursive: true });
await writeFile(outPath, `${JSON.stringify(result, null, 2)}\n`, { mode: 0o600 });
process.stdout.write(`${JSON.stringify({ out: outPath, outcome: result.outcome ?? null, error: result.error ?? null, durationMs: result.durationMs })}\n`);
