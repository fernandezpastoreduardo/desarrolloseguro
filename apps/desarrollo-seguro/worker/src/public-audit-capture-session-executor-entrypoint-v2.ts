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
import type { PublicAuditConsentEvidenceV2 } from "./public-audit-capture-consent-evidence-v2.js";
import {
  createPublicAuditCaptureRejectBranchRuntimeV2,
  type PublicAuditCaptureRejectBranchRuntimeOptionsV2,
} from "./public-audit-capture-reject-branch-runtime-v2.js";
import {
  createPublicAuditCaptureAcceptWithdrawBranchRuntimeV2,
  type PublicAuditCaptureAcceptWithdrawBranchRuntimeOptionsV2,
} from "./public-audit-capture-accept-withdraw-branch-runtime-v2.js";
import type { PublicAuditCaptureConsentIntentV2 } from "./public-audit-capture-consent-prompt-v2.js";
import type { PublicAuditCaptureCheckpointResultV2 } from "./public-audit-capture-checkpoints-v2.js";
import { producePublicAuditCaptureCheckpointV2 } from "./public-audit-capture-producer-v2.js";
import type { PublicAuditCdpObservationSnapshotV2 } from "./public-audit-cdp-observation-v2.js";

// HTTP is intentional IPC on the per-run private capture network; Chromium accepts this fixed alias only.
const PROXY_URL = "http://public-capture-proxy:3128"; // NOSONAR — private Docker-network proxy IPC; see the capture-runtime network boundary.
const PROFILE_VERSION = "public-audit-v1";
const SOURCES = [
  "network", "dns", "tls", "headers", "navigation", "payload", "cookie", "storage", "websocket", "beacon",
  "iframe", "deferred_script", "form", "consent",
] as const;
type Source = (typeof SOURCES)[number];
type Cause = string | null;
type SourceCoverage = Record<Source, { status: "complete" | "incomplete"; causeCode: Cause }>;
type RuntimePage = PublicAuditCaptureRejectBranchRuntimeOptionsV2["page"];
type RuntimeContext = PublicAuditCaptureRejectBranchRuntimeOptionsV2["context"];
type RejectRuntime = ReturnType<typeof createPublicAuditCaptureRejectBranchRuntimeV2>;
type AcceptWithdrawRuntime = ReturnType<typeof createPublicAuditCaptureAcceptWithdrawBranchRuntimeV2>;

export type PublicAuditCaptureExecutorBrowserV2 = {
  page: PublicAuditCaptureAcceptWithdrawBranchRuntimeOptionsV2["page"];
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
  createRuntime?: (options: PublicAuditCaptureRejectBranchRuntimeOptionsV2) => RejectRuntime;
  createAcceptWithdrawRuntime?: (options: PublicAuditCaptureAcceptWithdrawBranchRuntimeOptionsV2) => AcceptWithdrawRuntime;
};

/** Runs one isolated V2 consent branch. stdout is reserved for protocol frames. */
export async function runPublicAuditCaptureExecutorEntrypointV2(
  dependencies: PublicAuditCaptureExecutorEntrypointV2Dependencies = {},
): Promise<PublicAuditCaptureExecutorEntrypointV2Result> {
  const io = dependencies.io ?? createPublicAuditCaptureExecutorSyncStdioV2();
  const now = dependencies.now ?? monotonicNow;
  const nowDate = dependencies.nowDate ?? (() => new Date());
  const launchBrowser = dependencies.launchBrowser ?? launchChromium;
  const createRuntime = dependencies.createRuntime ?? createPublicAuditCaptureRejectBranchRuntimeV2;
  const createAcceptWithdrawRuntime = dependencies.createAcceptWithdrawRuntime ?? createPublicAuditCaptureAcceptWithdrawBranchRuntimeV2;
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
  let rejectRuntime: RejectRuntime | null = null;
  let acceptWithdrawRuntime: AcceptWithdrawRuntime | null = null;
  let currentAttribution: PublicAuditCaptureFrameAttributionV2 = initialAttribution(target.branch);
  const promptState: { current: { promptId: string; requiredIntent: PublicAuditCaptureConsentIntentV2 } | null } = { current: null };
  let latestCheckpoint: PublicAuditCaptureCheckpointResultV2 | null;
  let consentAction: PublicAuditCaptureConsentActionResultMetadataV2 | null;
  const completedCheckpoints = new Set<number>();
  let nextCheckpoint = target.branch === "reject" ? 0 : 2;
  const finalCheckpoint = target.branch === "reject" ? 1 : 6;
  let partialStop = false;
  let cleaned = false;

  const closeResources = async (): Promise<void> => {
    if (cleaned) return;
    cleaned = true;
    let failed = false;
    try { await rejectRuntime?.close(); } catch { failed = true; }
    try { await acceptWithdrawRuntime?.close(); } catch { failed = true; }
    try { await browser?.close(); } catch { failed = true; }
    rejectRuntime = null;
    acceptWithdrawRuntime = null;
    browser = null;
    if (failed) throw new Error("capture_cleanup_failed");
  };
  const requireRejectRuntime = (): RejectRuntime => {
    if (!rejectRuntime) fail("capture_protocol_failed");
    return rejectRuntime;
  };
  const requireAcceptWithdrawRuntime = (): AcceptWithdrawRuntime => {
    if (!acceptWithdrawRuntime) fail("capture_protocol_failed");
    return acceptWithdrawRuntime;
  };
  const getCurrentPrompt = (): { promptId: string; requiredIntent: PublicAuditCaptureConsentIntentV2 } | null => promptState.current;

  try {
    throwIfAborted(controller.signal, target.deadlineAt, now);
    browser = await launchBrowser({ proxyUrl: target.proxyUrl, signal: controller.signal });
    throwIfAborted(controller.signal, target.deadlineAt, now);
    const rowBudget = createPublicAuditCaptureFactsRowBudgetV2(target.identity.analysisId);
    const sharedRuntimeOptions = {
      identity: { ...target.identity },
      targetUrl: target.targetUrl,
      deadlineAt: target.deadlineAt,
      signal: controller.signal,
      rowBudget,
      reserve: (byteLength: number) => io.reserve(byteLength, currentAttribution, "captured_evidence"),
      compose: (snapshot: PublicAuditCdpObservationSnapshotV2, attribution: PublicAuditCaptureFrameAttributionV2) => composeCheckpoint(snapshot, attribution, target, io),
      publishCheckpoint: async (_index: number, checkpoint: PublicAuditCaptureCheckpointResultV2) => {
        latestCheckpoint = checkpoint;
        publishCheckpointFacts(checkpoint, io);
      },
      publishConsent: async (evidence: PublicAuditConsentEvidenceV2) => {
        const prompt = evidence.prompt;
        if (!prompt) return;
        promptState.current = { promptId: prompt.promptId, requiredIntent: prompt.requiredIntent };
        const promptPayload = Buffer.from(JSON.stringify({ schemaVersion: "public-audit-consent-prompt-v1", controls: prompt.controls }), "utf8");
        try { io.writeFrame("consent_prompt", currentAttribution, {
          promptId: prompt.promptId,
          requiredIntent: prompt.requiredIntent,
          width: prompt.width,
          height: prompt.height,
          controlCount: prompt.controls.length,
          imageAvailable: prompt.imageAvailable,
        }, promptPayload); }
        finally { promptPayload.fill(0); }
        if (evidence.status === "ready") {
          try { io.writeFrame("consent_image", currentAttribution, { promptId: prompt.promptId, mediaType: "image/png" }, evidence.image); }
          finally { evidence.image.fill(0); }
        }
      },
      receiveDecision: async () => {
        const activePrompt = promptState.current;
        if (!activePrompt) fail("capture_protocol_failed");
        const decision = io.readFrame();
        if (!decision || decision.kind !== "consent_decision" || !sameAttribution(decision.attribution, currentAttribution) ||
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
    };
    if (target.branch === "reject") {
      rejectRuntime = createRuntime({
        ...sharedRuntimeOptions,
        page: browser.page as RuntimePage,
        context: browser.context as RuntimeContext,
      });
    } else {
      acceptWithdrawRuntime = createAcceptWithdrawRuntime({
        ...sharedRuntimeOptions,
        page: browser.page,
        context: browser.context,
      });
    }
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
        if (index !== nextCheckpoint || index > finalCheckpoint || completedCheckpoints.has(index)) fail("capture_protocol_failed");
        const attribution = checkpointAttribution(target.branch, index);
        if (!sameAttribution(command.attribution, attribution)) fail("capture_protocol_failed");
        currentAttribution = attribution;
        latestCheckpoint = null;
        consentAction = null;
        promptState.current = null;

        let action: { consentAction: "applied" | "not_applied" | "uncertain"; consentCauseCode: string | null } | undefined;
        if (index === (target.branch === "reject" ? 0 : 2)) {
          action = target.branch === "reject"
            ? await requireRejectRuntime().runInitial()
            : await requireAcceptWithdrawRuntime().runInitial();
        } else if (target.branch === "reject") {
          await requireRejectRuntime().captureCheckpoint(1);
        } else {
          const result = await requireAcceptWithdrawRuntime().captureCheckpoint(index as 3 | 4 | 5 | 6);
          if (result.consentAction) action = {
            consentAction: result.consentAction,
            consentCauseCode: result.consentCauseCode ?? null,
          };
        }

        if (isConsentActionCheckpoint(target.branch, index)) {
          const activePrompt = getCurrentPrompt();
          if (!activePrompt) {
            if (action && action.consentAction !== "not_applied") fail("observer_result_invalid");
            partialStop = true;
          } else {
            if (!action || !isConsentAction(action, activePrompt)) fail("observer_result_invalid");
            consentAction = {
              promptId: activePrompt.promptId,
              requiredIntent: activePrompt.requiredIntent,
              outcome: action.consentAction,
              causeCode: action.consentCauseCode,
            };
            io.writeFrame("consent_action_result", attribution, consentAction);
            promptState.current = null;
          }
        } else if (action || promptState.current) {
          fail("capture_protocol_failed");
        }

        if (!latestCheckpoint || !matchesCheckpointAttribution(latestCheckpoint, attribution)) fail("capture_protocol_failed");
        const state = checkpointState(latestCheckpoint, consentAction);
        writeCheckpointComplete(state.counts, state.coverage, io, attribution);
        completedCheckpoints.add(index);
        nextCheckpoint += 1;
        if (isConsentActionCheckpoint(target.branch, index) && consentAction?.outcome !== "applied") partialStop = true;
        continue;
      }
      if (command.kind === "close") {
        if (command.attribution !== null) fail("capture_protocol_failed");
        if (!partialStop && nextCheckpoint <= finalCheckpoint) fail("capture_protocol_failed");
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
  attribution: PublicAuditCaptureFrameAttributionV2,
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
  checkpoint: PublicAuditCaptureCheckpointResultV2,
  io: PublicAuditCaptureExecutorSyncStdioV2,
): void {
  const attribution: PublicAuditCaptureFrameAttributionV2 = {
    branch: checkpoint.branch, phase: checkpoint.phase, checkpoint: checkpoint.checkpoint,
  };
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
  counts: Record<Source, number>,
  sourceCoverage: SourceCoverage,
  io: PublicAuditCaptureExecutorSyncStdioV2,
  attribution: PublicAuditCaptureFrameAttributionV2,
): void {
  const incomplete = SOURCES.some((source) => sourceCoverage[source].status === "incomplete");
  const causeCode = incomplete
    ? SOURCES.map((source) => sourceCoverage[source].status === "incomplete" ? sourceCoverage[source].causeCode : null)
      .find((cause): cause is string => cause !== null) ?? "capture_observation_incomplete"
    : null;
  io.writeFrame("checkpoint_complete", attribution, {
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
  branch: "reject" | "accept_withdraw";
};

function validateStart(frame: PublicAuditCaptureFrameV2, now: number): ValidatedStart {
  const metadata = frame.metadata;
  const deadlineAt = metadata.deadlineAt;
  if (!Number.isFinite(now) || now < 0 || frame.kind !== "start" ||
      (frame.metadata.branch !== "reject" && frame.metadata.branch !== "accept_withdraw") ||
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
      branch: metadata.branch as "reject" | "accept_withdraw",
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

function initialAttribution(branch: "reject" | "accept_withdraw"): PublicAuditCaptureFrameAttributionV2 {
  return branch === "reject"
    ? { branch, phase: "before_consent", checkpoint: "initial" }
    : { branch, phase: "before_consent", checkpoint: "initial" };
}

function checkpointAttribution(branch: "reject" | "accept_withdraw", index: number): PublicAuditCaptureFrameAttributionV2 {
  const calendar: readonly PublicAuditCaptureFrameAttributionV2[] = branch === "reject"
    ? [
      { branch, phase: "before_consent", checkpoint: "initial" },
      { branch, phase: "rejected", checkpoint: "after_action" },
    ]
    : [
      { branch, phase: "before_consent", checkpoint: "initial" },
      { branch, phase: "accepted", checkpoint: "after_action" },
      { branch, phase: "accepted", checkpoint: "after_reload" },
      { branch, phase: "after_withdrawal", checkpoint: "after_action" },
      { branch, phase: "after_withdrawal", checkpoint: "after_reload" },
    ];
  const offset = branch === "reject" ? 0 : 2;
  const attribution = calendar[index - offset];
  if (!attribution) fail("capture_protocol_failed");
  return attribution;
}

function isConsentActionCheckpoint(branch: "reject" | "accept_withdraw", index: number): boolean {
  return branch === "reject" ? index === 0 : index === 2 || index === 4;
}

function matchesCheckpointAttribution(
  checkpoint: PublicAuditCaptureCheckpointResultV2,
  attribution: PublicAuditCaptureFrameAttributionV2,
): boolean {
  return checkpoint.branch === attribution.branch && checkpoint.phase === attribution.phase &&
    checkpoint.checkpoint === attribution.checkpoint;
}

function isConsentAction(
  action: { consentAction: string; consentCauseCode: string | null },
  prompt: { promptId: string; requiredIntent: PublicAuditCaptureConsentIntentV2 },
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
      page: page as unknown as PublicAuditCaptureAcceptWithdrawBranchRuntimeOptionsV2["page"],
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

