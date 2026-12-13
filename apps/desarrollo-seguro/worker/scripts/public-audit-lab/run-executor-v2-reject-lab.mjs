import { randomUUID } from "node:crypto";
import { execFile as execFileCallback } from "node:child_process";
import { promisify } from "node:util";
import { performance } from "node:perf_hooks";
import { TextDecoder } from "node:util";
import { fileURLToPath } from "node:url";
import process from "node:process";
import { buildLabExecutorV2Image, removeLabExecutorV2Image } from "./lab-executor-v2-image-builder.mjs";
import { createLabExecutorV2DuplexStartComposition } from "./lab-executor-v2-duplex-start-composition.mjs";

const execFile = promisify(execFileCallback);
const RUN_TIMEOUT_MS = 180_000;
const RUN_IMAGE_PREFIX = "desarrolloseguro-public-audit-executor-v2:";
const WORKER_DIRECTORY = fileURLToPath(new globalThis.URL("../../", import.meta.url));
const REPOSITORY_ROOT = fileURLToPath(new globalThis.URL("../../../../", import.meta.url));
const SAFE_ERRORS = new Set([
  "capture_cancelled", "capture_cleanup_failed", "capture_protocol_failed", "capture_timeout",
  "local_docker_client_context_invalid", "local_docker_client_context_inspection_failed",
  "local_docker_client_api_preflight_failed", "local_docker_client_api_invalid",
  "executor_v2_base_image_missing", "executor_v2_image_build_failed", "executor_v2_image_cleanup_failed",
]);

/** Executes one bounded rejection run against only the synthetic V2 fixture. */
export async function runPublicAuditExecutorV2RejectLab(input = {}, dependencies = {}) {
  if (!isRecord(input) || Object.keys(input).some((key) => !["apiKey", "signal"].includes(key)) ||
      !isValidApiKey(input.apiKey) || input.signal !== undefined && !isAbortSignal(input.signal) ||
      !isRecord(dependencies) || Object.keys(dependencies).some((key) => ![
        "buildImage", "createBudgetLedger", "createConsentClient", "createRuntimeComposition", "createIds",
        "createTransportBudget", "removeImage", "resolvePnpmStoreDirectory",
      ].includes(key))) {
    return failure("configuration", "lab_runner_input_invalid");
  }
  const configured = resolveDependencies(dependencies);
  if (!configured) return failure("configuration", "lab_runner_dependencies_invalid");

  const signal = input.signal ?? new globalThis.AbortController().signal;
  const ids = createDistinctIds(configured.createIds);
  if (!ids) return failure("identity", "lab_runner_identity_invalid");
  const now = () => performance.now();
  let deadlineAt;
  let stage = "image_build";
  let image;
  let runtime;
  let runtimeAttempted = false;
  let capture;
  let runtimeCleanupComplete;
  let imageCleanupComplete = false;
  let failureCode;
  let failureStage;

  try {
    const api = await loadApiModules();
    const ledger = configured.createBudgetLedger?.(ids.analysisId) ?? api.createLedger(ids.analysisId);
    const client = await configured.createConsentClient({
      apiKey: input.apiKey,
      reasoningEffort: "high",
      reserve: (byteLength) => ledger.reserve(byteLength),
    });
    if (!client || typeof client.interpret !== "function") throw new Error("lab_runner_client_invalid");

    const pnpmStoreDirectory = await configured.resolvePnpmStoreDirectory();
    image = await configured.buildImage({
      runId: ids.runId,
      repositoryRoot: REPOSITORY_ROOT,
      workerDirectory: WORKER_DIRECTORY,
      pnpmStoreDirectory,
      signal,
    });
    if (!isRecord(image) || image.runId !== ids.runId || image.image !== `${RUN_IMAGE_PREFIX}${ids.runId}` || !isImageId(image.imageId)) {
      throw new Error("executor_v2_image_build_failed");
    }

    stage = "runtime_start";
    deadlineAt = now() + RUN_TIMEOUT_MS;
    runtimeAttempted = true;
    runtime = await configured.createRuntimeComposition({
      runId: ids.runId,
      imageId: image.imageId,
      identity: Object.freeze({ analysisId: ids.analysisId, runId: ids.runId, requestId: ids.requestId }),
      deadlineAt,
      reserveBytes: (byteLength) => ledger.reserve(byteLength),
      transportBudget: configured.createTransportBudget?.(ids.analysisId) ?? api.createTransportBudget(ids.analysisId),
      signal,
      now,
    });
    if (!isRecord(runtime) || runtime.runId !== ids.runId) throw new Error("duplex_start_runtime_invalid");
    if (runtime.status === "protocol-ready" && typeof runtime.handle?.runRejectBranch === "function") {
      stage = "capture";
      const captureResult = await runtime.handle.runRejectBranch(client);
      capture = projectCaptureSummary(captureResult, ids.runId);
      if (!capture) {
        failureCode = safeCode(captureResult?.code, "capture_protocol_failed");
        failureStage = "capture";
      } else if (!isVerifiedSyntheticReject(capture)) {
        failureCode = "capture_observation_incomplete";
        failureStage = "capture";
      }
    } else {
      failureCode = safeCode(runtime.code, "duplex_start_failed");
      failureStage = "runtime_start";
    }
  } catch (error) {
    failureCode = safeCode(error?.message, stage === "image_build" ? "executor_v2_image_build_failed" : "capture_protocol_failed");
    failureStage = stage;
  } finally {
    if (!runtimeAttempted) {
      runtimeCleanupComplete = true;
    } else if (runtime?.handle && typeof runtime.handle.close === "function") {
      stage = "runtime_cleanup";
      try {
        const closed = await runtime.handle.close();
        runtimeCleanupComplete = closed?.closed === true;
      } catch {
        runtimeCleanupComplete = false;
      }
    } else {
      runtimeCleanupComplete = runtime?.cleanupComplete === true && runtime?.inventoryEmpty === true;
    }
    if (image && runtimeCleanupComplete) {
      stage = "image_cleanup";
      try {
        const removed = await configured.removeImage({ runId: ids.runId, imageId: image.imageId, signal });
        imageCleanupComplete = removed?.removed === true && removed?.absent === true;
      } catch {
        imageCleanupComplete = false;
      }
    }
  }

  if (!runtimeCleanupComplete) return failure("runtime_cleanup", "capture_cleanup_failed", ids.runId);
  if (image && !imageCleanupComplete) return failure("image_cleanup", "executor_v2_image_cleanup_failed", ids.runId);
  if (failureCode) return failure(failureStage ?? stage, failureCode, ids.runId, capture ? { capture } : {});
  return Object.freeze({
    status: "completed",
    runId: ids.runId,
    capture,
    cleanup: Object.freeze({ runtime: "closed", image: "removed" }),
  });
}

function projectCaptureSummary(value, runId) {
  if (!isRecord(value) || value.status !== "completed" || value.runId !== runId ||
      !["confirmed", "not_authorized"].includes(value.consent) ||
      !isRecord(value.initial) || !["complete", "incomplete"].includes(value.initial.status) ||
      value.afterAction !== null && (!isRecord(value.afterAction) || !["complete", "incomplete"].includes(value.afterAction.status)) ||
      value.consentActionResult !== null && (!isRecord(value.consentActionResult) ||
        !["applied", "not_applied", "uncertain"].includes(value.consentActionResult.outcome))) return undefined;
  const fixtureNavigationVerified = verifyFixtureNavigation(value.initialFacts, value.afterActionFacts, runId);
  return Object.freeze({
    consent: value.consent,
    initialStatus: value.initial.status,
    afterActionStatus: value.afterAction?.status ?? null,
    actionOutcome: value.consentActionResult?.outcome ?? null,
    fixtureNavigationVerified,
  });
}

function isVerifiedSyntheticReject(capture) {
  return capture.consent === "confirmed" && capture.afterActionStatus === "complete" &&
    capture.actionOutcome === "applied" && capture.fixtureNavigationVerified;
}

function verifyFixtureNavigation(initialFacts, afterActionFacts, runId) {
  if (!Array.isArray(initialFacts) || initialFacts.length > 400 ||
      !Array.isArray(afterActionFacts) || afterActionFacts.length > 400) return false;
  const hostname = `scan-${runId}.example.net`;
  const initialEvents = parseNavigationFrames(initialFacts, "initial");
  const afterActionEvents = parseNavigationFrames(afterActionFacts, "after_action");
  if (!initialEvents || !afterActionEvents) return false;
  const requested = initialEvents.find((event) => event.kind === "requested_document" && event.sequence === 1);
  if (!requested || requested.fromHostname !== hostname || requested.fromScheme !== "https" ||
      requested.statusCode !== 200 || requested.toHostname !== null || requested.toScheme !== null) return false;
  const destination = afterActionEvents.find((event) => event.kind === "document_navigation" && event.sequence === 2);
  return destination?.fromHostname === hostname && destination.fromScheme === "https" &&
    destination.toHostname === hostname && destination.toScheme === "https" &&
    destination.sourceSequence === 1 && destination.destinationSequence === 2 && destination.statusCode === 200;
}

function parseNavigationFrames(facts, checkpoint) {
  const events = [];
  try {
    for (const frame of facts) {
      if (!isRecord(frame) || frame.kind !== "checkpoint_fact" || !isRecord(frame.metadata) ||
          frame.metadata.source !== "navigation" || !isRecord(frame.attribution) ||
          frame.attribution.branch !== "reject" ||
          frame.attribution.phase !== (checkpoint === "initial" ? "before_consent" : "rejected") ||
          frame.attribution.checkpoint !== checkpoint || !(frame.payload instanceof Uint8Array)) continue;
      const event = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(frame.payload));
      if (!isRecord(event) || frame.metadata.factSequence !== event.sequence ||
          !isPositiveInteger(event.sequence) || typeof event.kind !== "string") return undefined;
      events.push(event);
    }
  } catch {
    return undefined;
  }
  return events;
}

function isPositiveInteger(value) {
  return Number.isSafeInteger(value) && value > 0;
}

function resolveDependencies(value) {
  const configured = {
    buildImage: value.buildImage ?? buildLabExecutorV2Image,
    createBudgetLedger: value.createBudgetLedger,
    createConsentClient: value.createConsentClient ?? createDefaultConsentClient,
    createRuntimeComposition: value.createRuntimeComposition ?? createLabExecutorV2DuplexStartComposition,
    createIds: value.createIds ?? defaultIds,
    removeImage: value.removeImage ?? removeLabExecutorV2Image,
    resolvePnpmStoreDirectory: value.resolvePnpmStoreDirectory ?? defaultPnpmStoreDirectory,
    createTransportBudget: value.createTransportBudget,
  };
  return Object.entries(configured).every(([key, item]) =>
    ["createBudgetLedger", "createTransportBudget"].includes(key)
      ? item === undefined || typeof item === "function"
      : typeof item === "function") ? configured : undefined;
}

async function loadApiModules() {
  const budgetUrl = new globalThis.URL("../../dist/public-audit-capture-budget-ledger-v2.js", import.meta.url);
  const transportUrl = new globalThis.URL("../../dist/public-audit-capture-executor-host-v2.js", import.meta.url);
  const [budget, transport] = await Promise.all([import(budgetUrl.href), import(transportUrl.href)]);
  return {
    createLedger: (analysisId) => budget.createPublicAuditCaptureBudgetLedgerV2(analysisId),
    createTransportBudget: (analysisId) => transport.createPublicAuditCaptureExecutorHostTransportBudgetV2(analysisId),
  };
}

async function createDefaultConsentClient(options) {
  const moduleUrl = new globalThis.URL("../../dist/public-audit-luna-consent-decision-client-v2.js", import.meta.url);
  const { createPublicAuditLunaConsentDecisionClientV2 } = await import(moduleUrl.href);
  return createPublicAuditLunaConsentDecisionClientV2(options);
}

async function defaultPnpmStoreDirectory() {
  const { stdout } = await execFile("pnpm", ["store", "path"], {
    cwd: REPOSITORY_ROOT, encoding: "utf8", maxBuffer: 4096, shell: false, env: pnpmEnvironment(),
  });
  const directory = stdout.trim();
  if (!directory.startsWith("/") || directory.includes("\n")) throw new Error("lab_runner_pnpm_store_invalid");
  return directory;
}

function pnpmEnvironment() {
  const environment = {};
  for (const key of ["PATH", "HOME", "PNPM_HOME", "XDG_DATA_HOME", "XDG_CACHE_HOME"]) {
    if (typeof process.env[key] === "string") environment[key] = process.env[key];
  }
  return environment;
}

function createDistinctIds(createIds) {
  let ids;
  try { ids = createIds(); } catch { return undefined; }
  if (!isRecord(ids) || Object.keys(ids).length !== 3 ||
      !["analysisId", "requestId", "runId"].every((key) => isUuid(ids[key])) ||
      new Set([ids.analysisId, ids.requestId, ids.runId]).size !== 3 ||
      !isUuidV4(ids.runId)) return undefined;
  return Object.freeze({ ...ids });
}

function defaultIds() {
  return { analysisId: randomUUID(), requestId: randomUUID(), runId: randomUUID() };
}

function isValidApiKey(value) {
  return typeof value === "string" && value === value.trim() && value.length >= 20 && value.length <= 4_096 &&
    !/[\0\r\n]/u.test(value);
}

function safeCode(value, fallback) {
  return typeof value === "string" && (SAFE_ERRORS.has(value) ||
    /^(?:duplex_start|runtime_composition|support_run|fixture_proxy_attach|proxy_readiness|executor_create|executor_runtime_attach)_[a-z0-9_]{1,80}$/u.test(value))
    ? value
    : fallback;
}

function failure(stage, code, runId, safeDetails = {}) {
  return Object.freeze({ status: "failed", stage, code, ...(runId ? { runId } : {}), ...safeDetails });
}

function isUuid(value) {
  return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu.test(value);
}

function isUuidV4(value) {
  return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu.test(value);
}

function isImageId(value) {
  return typeof value === "string" && /^sha256:[0-9a-f]{64}$/u.test(value);
}

function isAbortSignal(value) {
  return value !== null && typeof value === "object" && typeof value.aborted === "boolean" &&
    typeof value.addEventListener === "function" && typeof value.removeEventListener === "function";
}

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const controller = new globalThis.AbortController();
  const abort = () => controller.abort();
  process.once("SIGINT", abort);
  process.once("SIGTERM", abort);
  const result = await runPublicAuditExecutorV2RejectLab({ apiKey: process.env.OPENAI_API_KEY, signal: controller.signal });
  process.stdout.write(`${JSON.stringify(result)}\n`);
  if (result.status !== "completed") process.exitCode = 1;
}
