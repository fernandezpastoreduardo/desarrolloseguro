import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { normalizeHostname, parseScanTargetUrl } from "@desarrolloseguro/core";
import { createPublicAuditCaptureFactsRowBudgetV2 } from "./public-audit-capture-facts-row-budget-v2.js";
import {
  createPublicAuditCaptureExecutorSyncStdioV2,
  type PublicAuditCaptureExecutorSyncStdioV2,
} from "./public-audit-capture-executor-sync-stdio-v2.js";
import {
  type PublicAuditCaptureFrameAttributionV2,
  type PublicAuditCaptureConsentActionCauseV2,
  type PublicAuditCaptureConsentActionResultMetadataV2,
  type PublicAuditCaptureFrameV2,
} from "./public-audit-capture-frame-codec-v2.js";
import { PUBLIC_AUDIT_CAPTURE_CONSENT_ACTION_CAUSES_V2 } from "./public-audit-capture-frame-codec-v2.js";
import {
  createPublicAuditCaptureRejectBranchRuntimeV2,
  type PublicAuditCaptureRejectBranchRuntimeOptionsV2,
} from "./public-audit-capture-reject-branch-runtime-v2.js";
import type { PublicAuditCaptureCheckpointResultV2 } from "./public-audit-capture-checkpoints-v2.js";
import { producePublicAuditCaptureCheckpointV2 } from "./public-audit-capture-producer-v2.js";
import type { PublicAuditCdpObservationSnapshotV2 } from "./public-audit-cdp-observation-v2.js";

// HTTP is intentional IPC on the per-run private capture network; Chromium accepts this fixed alias only.
const PROXY_URL = "http://public-capture-proxy:3128"; // NOSONAR — private Docker-network proxy IPC; see the capture-runtime network boundary.
const PROFILE_VERSION = "public-audit-v1";
const INITIAL: PublicAuditCaptureFrameAttributionV2 = {
  branch: "reject", phase: "before_consent", checkpoint: "initial",
};
const AFTER: PublicAuditCaptureFrameAttributionV2 = {
  branch: "reject", phase: "rejected", checkpoint: "after_action",
};
const SOURCES = [
  "network", "dns", "tls", "headers", "navigation", "payload", "cookie", "storage", "websocket", "beacon",
  "iframe", "deferred_script", "form", "consent",
] as const;
type Source = (typeof SOURCES)[number];
type Cause = string | null;
type SourceCoverage = Record<Source, { status: "complete" | "incomplete"; causeCode: Cause }>;
type Runtime = ReturnType<typeof createPublicAuditCaptureRejectBranchRuntimeV2>;
type RuntimePage = PublicAuditCaptureRejectBranchRuntimeOptionsV2["page"];
type RuntimeContext = PublicAuditCaptureRejectBranchRuntimeOptionsV2["context"];

export type PublicAuditCaptureExecutorBrowserV2 = {
  page: RuntimePage;
  context: RuntimeContext;
  close(): Promise<void>;
};

export type PublicAuditCaptureExecutorEntrypointV2Result = "closed" | "aborted";

export type PublicAuditCaptureExecutorEntrypointV2Dependencies = {
  io?: PublicAuditCaptureExecutorSyncStdioV2;
  signal?: AbortSignal;
  now?: () => number;
  nowDate?: () => Date;
  launchBrowser?: (input: { proxyUrl: string; signal: AbortSignal }) => Promise<PublicAuditCaptureExecutorBrowserV2>;
  createRuntime?: (options: PublicAuditCaptureRejectBranchRuntimeOptionsV2) => Runtime;
};

/** Runs the isolated reject-only V2 child protocol. stdout is reserved for frames. */
export async function runPublicAuditCaptureExecutorEntrypointV2(
  dependencies: PublicAuditCaptureExecutorEntrypointV2Dependencies = {},
): Promise<PublicAuditCaptureExecutorEntrypointV2Result> {
  const io = dependencies.io ?? createPublicAuditCaptureExecutorSyncStdioV2();
  const now = dependencies.now ?? monotonicNow;
  const nowDate = dependencies.nowDate ?? (() => new Date());
  const launchBrowser = dependencies.launchBrowser ?? launchChromium;
  const createRuntime = dependencies.createRuntime ?? createPublicAuditCaptureRejectBranchRuntimeV2;
  let target: ValidatedStart;
  try {
    const start = io.readFrame();
    if (!start || start.kind !== "start") fail("capture_protocol_failed");
    target = validateStart(start, now());
  } catch (error) {
    const causeCode = stableCause(error);
    if (io.identity) {
      try { io.writeFrame("error", null, { causeCode }); }
      catch { /* The channel is already unusable; do not write text to stdout. */ }
    }
    throw new Error(causeCode, { cause: error });
  }
  const controller = new AbortController();
  const parentSignal = dependencies.signal;
  const onParentAbort = (): void => controller.abort();
  parentSignal?.addEventListener("abort", onParentAbort, { once: true });
  if (parentSignal?.aborted) controller.abort();
  const deadlineTimer = setTimeout(() => controller.abort(), Math.max(0, target.deadlineAt - now()));
  let browser: PublicAuditCaptureExecutorBrowserV2 | null = null;
  let runtime: Runtime | null = null;
  let currentAttribution = INITIAL;
  const promptState: { current: { promptId: string; requiredIntent: "reject_all" | "reject_optional" } | null } = { current: null };
  let latestCheckpoint: PublicAuditCaptureCheckpointResultV2 | null = null;
  let acceptedAction: PublicAuditCaptureConsentActionResultMetadataV2 | null = null;
  let checkpointZeroComplete = false;
  let checkpointOneComplete = false;
  let cleaned = false;

  const closeResources = async (): Promise<void> => {
    if (cleaned) return;
    cleaned = true;
    let failed = false;
    try { await runtime?.close(); } catch { failed = true; }
    try { await browser?.close(); } catch { failed = true; }
    runtime = null;
    browser = null;
    if (failed) throw new Error("capture_cleanup_failed");
  };

  try {
    throwIfAborted(controller.signal, target.deadlineAt, now);
    browser = await launchBrowser({ proxyUrl: target.proxyUrl, signal: controller.signal });
    throwIfAborted(controller.signal, target.deadlineAt, now);
    const rowBudget = createPublicAuditCaptureFactsRowBudgetV2(target.identity.analysisId);
    runtime = createRuntime({
      page: browser.page,
      context: browser.context,
      identity: { ...target.identity },
      targetUrl: target.targetUrl,
      deadlineAt: target.deadlineAt,
      signal: controller.signal,
      rowBudget,
      reserve: (byteLength) => io.reserve(byteLength, currentAttribution, "captured_evidence"),
      compose: (snapshot, attribution) => composeCheckpoint(snapshot, attribution, target, io),
      publishCheckpoint: async (index, checkpoint) => {
        latestCheckpoint = checkpoint;
        publishCheckpointFacts(index, checkpoint, io);
      },
      publishConsent: async (evidence) => {
        const prompt = evidence.prompt;
        if (!prompt) return;
        promptState.current = { promptId: prompt.promptId, requiredIntent: prompt.requiredIntent };
        const promptPayload = Buffer.from(JSON.stringify({ schemaVersion: "public-audit-consent-prompt-v1", controls: prompt.controls }), "utf8");
        try { io.writeFrame("consent_prompt", INITIAL, {
          promptId: prompt.promptId,
          requiredIntent: prompt.requiredIntent,
          width: prompt.width,
          height: prompt.height,
          controlCount: prompt.controls.length,
          imageAvailable: prompt.imageAvailable,
        }, promptPayload); }
        finally { promptPayload.fill(0); }
        if (evidence.status === "ready") {
          try { io.writeFrame("consent_image", INITIAL, { promptId: prompt.promptId, mediaType: "image/png" }, evidence.image); }
          finally { evidence.image.fill(0); }
        }
      },
      receiveDecision: async () => {
        const activePrompt = promptState.current;
        if (!activePrompt) fail("capture_protocol_failed");
        const decision = io.readFrame();
        if (!decision || decision.kind !== "consent_decision" || !sameAttribution(decision.attribution, INITIAL) ||
            decision.metadata.promptId !== activePrompt.promptId) fail("capture_protocol_failed");
        return {
          promptId: decision.metadata.promptId as string,
          bannerStatus: decision.metadata.bannerStatus as "confirmed" | "not_found" | "ambiguous",
          intent: decision.metadata.intent as "reject_all" | "reject_optional" | "accept_all" | "withdraw" | "none",
          certainty: decision.metadata.certainty as "confirmed" | "uncertain",
          controlRef: decision.metadata.controlRef as string | null,
        };
      },
      now,
      nowDate,
    });
    io.writeFrame("ready", null, {});

    while (true) {
      throwIfAborted(controller.signal, target.deadlineAt, now);
      const command = io.readFrame();
      if (!command) fail("capture_protocol_failed");
      if (command.kind === "abort") {
        if (command.attribution !== null) fail("capture_protocol_failed");
        await closeResources();
        return "aborted";
      }
      if (command.kind === "capture_checkpoint") {
        const index = command.metadata.checkpointIndex;
        if (index === 0 && !checkpointZeroComplete) {
          if (!sameAttribution(command.attribution, INITIAL)) fail("capture_protocol_failed");
          currentAttribution = INITIAL;
          const action = await runtime.runInitial();
          const activePrompt = promptState.current;
          if (activePrompt) {
            if (!isConsentAction(action, activePrompt)) fail("observer_result_invalid");
            acceptedAction = {
              promptId: activePrompt.promptId,
              requiredIntent: activePrompt.requiredIntent,
              outcome: action.consentAction,
              causeCode: action.consentCauseCode,
            };
            io.writeFrame("consent_action_result", INITIAL, acceptedAction);
          }
          if (!latestCheckpoint) fail("capture_protocol_failed");
          const state = checkpointState(latestCheckpoint, acceptedAction);
          writeCheckpointComplete(0, state.counts, state.coverage, io);
          checkpointZeroComplete = true;
          continue;
        }
        if (index === 1 && checkpointZeroComplete && acceptedAction?.outcome === "applied" && !checkpointOneComplete) {
          if (!sameAttribution(command.attribution, AFTER)) fail("capture_protocol_failed");
          currentAttribution = AFTER;
          const checkpoint = await runtime.captureCheckpoint(1);
          const state = checkpointState(checkpoint, null);
          writeCheckpointComplete(1, state.counts, state.coverage, io);
          checkpointOneComplete = true;
          continue;
        }
        fail("capture_protocol_failed");
      }
      if (command.kind === "close") {
        if (command.attribution !== null) fail("capture_protocol_failed");
        const canClosePartial = checkpointZeroComplete && acceptedAction?.outcome !== "applied";
        if (!canClosePartial && !checkpointOneComplete) fail("capture_protocol_failed");
        await closeResources();
        io.writeFrame("closed", null, {});
        return "closed";
      }
      fail("capture_protocol_failed");
    }
  } catch (error) {
    let causeCode = stableCause(error);
    try { await closeResources(); }
    catch { causeCode = "capture_cleanup_failed"; }
    if (io.identity && causeCode !== "capture_cancelled") {
      try { io.writeFrame("error", null, { causeCode }); }
      catch { /* The channel is already unusable; do not write text to stdout. */ }
    }
    throw new Error(causeCode, { cause: error });
  } finally {
    clearTimeout(deadlineTimer);
    parentSignal?.removeEventListener("abort", onParentAbort);
  }
}

function composeCheckpoint(
  snapshot: PublicAuditCdpObservationSnapshotV2,
  attribution: { branch: "reject"; phase: "before_consent" | "rejected"; checkpoint: "initial" | "after_action" },
  target: ValidatedStart,
  io: PublicAuditCaptureExecutorSyncStdioV2,
): PublicAuditCaptureCheckpointResultV2 {
  return producePublicAuditCaptureCheckpointV2({
    analysisId: target.identity.analysisId,
    runId: target.identity.runId,
    requestId: target.identity.requestId,
    requestedHostname: target.identity.requestedHostname,
    branch: attribution.branch,
    phase: attribution.phase,
    checkpoint: attribution.checkpoint,
    observedAt: snapshot.observedAt,
    network: snapshot.network,
    dns: { coverage: { status: "incomplete", causeCode: "capture_observation_incomplete" }, facts: [], aaaaObserved: false },
    tls: snapshot.tls,
    headers: snapshot.headers,
    navigationFacts: snapshot.navigationFacts,
  }, {
    reserve: (byteLength) => io.reserve(byteLength, attribution, "sanitized_bundle"),
    allocate: (factory) => factory(),
  });
}

function publishCheckpointFacts(
  index: 0 | 1,
  checkpoint: PublicAuditCaptureCheckpointResultV2,
  io: PublicAuditCaptureExecutorSyncStdioV2,
): void {
  const attribution = index === 0 ? INITIAL : AFTER;
  const rows: { source: Source; values: unknown[] }[] = [
    { source: "network", values: checkpoint.deterministic.events },
    { source: "tls", values: checkpoint.deterministic.tlsConnections },
    { source: "navigation", values: checkpoint.navigation.events },
  ];
  for (const { source, values } of rows) {
    values.forEach((value, rowIndex) => {
      const text = JSON.stringify(value);
      if (typeof text !== "string") fail("capture_protocol_failed");
      const payload = Buffer.from(text, "utf8");
      try { io.writeFrame("checkpoint_fact", attribution, { source, factSequence: rowIndex + 1 }, payload); }
      finally { payload.fill(0); }
    });
  }
}

function checkpointState(
  checkpoint: PublicAuditCaptureCheckpointResultV2,
  action: PublicAuditCaptureConsentActionResultMetadataV2 | null,
): { counts: Record<Source, number>; coverage: SourceCoverage } {
  const counts = Object.fromEntries(SOURCES.map((source) => [source, 0])) as Record<Source, number>;
  counts.network = checkpoint.deterministic.events.length;
  counts.tls = checkpoint.deterministic.tlsConnections.length;
  counts.headers = 0;
  counts.navigation = checkpoint.navigation.events.length;
  if (action) counts.consent = 1;
  const coverage = incompleteCoverage();
  const causes = checkpoint.deterministic.checkpoint.sourceCauses;
  for (const source of ["network", "tls", "headers"] as const) {
    const causeCode = causes[source];
    const hasFact = source !== "headers" && counts[source] > 0;
    coverage[source] = causeCode === null && hasFact
      ? { status: "complete", causeCode: null }
      : { status: "incomplete", causeCode: causeCode ?? (source === "headers"
        ? "headers_metadata_unavailable" : "capture_observation_incomplete") };
  }
  const navigationCause = checkpoint.navigation.coverage.causeCode;
  coverage.navigation = checkpoint.navigation.coverage.status === "complete" && counts.navigation > 0
    ? { status: "complete", causeCode: null }
    : { status: "incomplete", causeCode: navigationCause ?? "required_evidence_missing" };
  if (action) {
    coverage.consent = action.outcome === "applied"
      ? { status: "complete", causeCode: null }
      : { status: "incomplete", causeCode: action.causeCode ?? "capture_observation_incomplete" };
  }
  return { counts, coverage };
}

function writeCheckpointComplete(
  index: 0 | 1,
  counts: Record<Source, number>,
  sourceCoverage: SourceCoverage,
  io: PublicAuditCaptureExecutorSyncStdioV2,
): void {
  const incomplete = SOURCES.some((source) => sourceCoverage[source].status === "incomplete");
  const causeCode = incomplete
    ? SOURCES.map((source) => sourceCoverage[source].status === "incomplete" ? sourceCoverage[source].causeCode : null)
      .find((cause): cause is string => cause !== null) ?? "capture_observation_incomplete"
    : null;
  io.writeFrame("checkpoint_complete", index === 0 ? INITIAL : AFTER, {
    status: incomplete ? "incomplete" : "complete",
    causeCode,
    counts,
    sourceCoverage,
  });
}

function incompleteCoverage(): SourceCoverage {
  return Object.fromEntries(SOURCES.map((source) => [source, {
    status: "incomplete", causeCode: "capture_observation_incomplete",
  }])) as SourceCoverage;
}

type ValidatedStart = {
  identity: { analysisId: string; runId: string; requestId: string; requestedHostname: string };
  targetUrl: string;
  deadlineAt: number;
  proxyUrl: string;
};

function validateStart(frame: PublicAuditCaptureFrameV2, now: number): ValidatedStart {
  const metadata = frame.metadata;
  const deadlineAt = metadata.deadlineAt;
  if (!Number.isFinite(now) || now < 0 || frame.kind !== "start" || frame.metadata.branch !== "reject" ||
      frame.metadata.proxyUrl !== PROXY_URL || frame.metadata.profileVersion !== PROFILE_VERSION ||
      typeof frame.metadata.requestedHostname !== "string" || typeof frame.metadata.targetUrl !== "string" ||
      typeof deadlineAt !== "number" || !Number.isFinite(deadlineAt) || deadlineAt <= now) fail("capture_protocol_failed");
  try {
    const requestedHostname = normalizeHostname(metadata.requestedHostname);
    const parsed = parseScanTargetUrl(metadata.targetUrl);
    if (requestedHostname !== metadata.requestedHostname || parsed.hostname !== requestedHostname ||
        parsed.targetUrl !== metadata.targetUrl) fail("capture_protocol_failed");
    return {
      identity: { ...frame.identity, requestedHostname },
      targetUrl: parsed.targetUrl,
      deadlineAt,
      proxyUrl: PROXY_URL,
    };
  } catch { fail("capture_protocol_failed"); }
}

function throwIfAborted(signal: AbortSignal, deadlineAt: number, now: () => number): void {
  if (signal.aborted) fail("capture_cancelled");
  if (now() >= deadlineAt) fail("capture_timeout");
}

function stableCause(error: unknown): string {
  const causeCode = error instanceof Error ? error.message : "";
  return [
    "capture_protocol_failed", "capture_budget_exceeded", "capture_timeout", "capture_cancelled",
    "capture_cleanup_failed", "capture_observation_incomplete",
    "observer_result_invalid",
  ].includes(causeCode) ? (causeCode === "observer_result_invalid" ? "capture_protocol_failed" : causeCode) : "capture_protocol_failed";
}

function sameAttribution(actual: PublicAuditCaptureFrameAttributionV2 | null, expected: PublicAuditCaptureFrameAttributionV2): boolean {
  return actual !== null && actual.branch === expected.branch && actual.phase === expected.phase &&
    actual.checkpoint === expected.checkpoint;
}

function isConsentAction(
  action: { consentAction: string; consentCauseCode: string | null },
  prompt: { promptId: string; requiredIntent: "reject_all" | "reject_optional" },
): action is { consentAction: "applied" | "not_applied" | "uncertain"; consentCauseCode: PublicAuditCaptureConsentActionCauseV2 | null } {
  return Boolean(prompt.promptId) &&
    ["applied", "not_applied", "uncertain"].includes(action.consentAction) &&
    (action.consentCauseCode === null || (PUBLIC_AUDIT_CAPTURE_CONSENT_ACTION_CAUSES_V2 as readonly string[]).includes(action.consentCauseCode)) &&
    ((action.consentAction === "applied") === (action.consentCauseCode === null));
}

function fail(code: string): never { throw new Error(code); }
function monotonicNow(): number { return Number(process.hrtime.bigint() / 1_000_000n); }

async function launchChromium(input: { proxyUrl: string; signal: AbortSignal }): Promise<PublicAuditCaptureExecutorBrowserV2> {
  if (input.proxyUrl !== PROXY_URL || input.signal.aborted) fail("capture_protocol_failed");
  let browser: Browser | undefined;
  let context: BrowserContext | undefined;
  try {
    browser = await chromium.launch({ headless: true, proxy: { server: input.proxyUrl } });
    context = await browser.newContext({ ignoreHTTPSErrors: false });
    const page: Page = await context.newPage();
    let closed = false;
    return {
      page: page as unknown as RuntimePage,
      context: context as unknown as RuntimeContext,
      async close() {
        if (closed) return;
        closed = true;
        await browser?.close();
      },
    };
  } catch {
    try { await context?.close(); } catch { /* stable launch error below */ }
    try { await browser?.close(); } catch { /* stable launch error below */ }
    throw new Error("capture_protocol_failed");
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const controller = new AbortController();
  const onSignal = (): void => controller.abort();
  process.once("SIGTERM", onSignal);
  process.once("SIGINT", onSignal);
  runPublicAuditCaptureExecutorEntrypointV2({ signal: controller.signal }).catch((error: unknown) => {
    const code = stableCause(error);
    process.stderr.write(`${code}\n`);
    process.exitCode = 1;
  }).finally(() => {
    process.removeListener("SIGTERM", onSignal);
    process.removeListener("SIGINT", onSignal);
  });
}

