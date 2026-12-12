import { randomUUID } from "node:crypto";
import { normalizeHostname, parseScanTargetUrl } from "@desarrolloseguro/core";
import { PublicAuditCdpObservationV2, type PublicAuditCdpObservationSnapshotV2 } from "./public-audit-cdp-observation-v2.js";
import type { PublicAuditCaptureFactsRowBudgetV2 } from "./public-audit-capture-facts-row-budget-v2.js";
import type { PublicAuditCaptureCheckpointResultV2 } from "./public-audit-capture-checkpoints-v2.js";
import { capturePublicAuditConsentEvidenceV2, type PublicAuditConsentCapturePageV2, type PublicAuditConsentCaptureSessionV2, type PublicAuditConsentEvidenceV2 } from "./public-audit-capture-consent-evidence-v2.js";
import { authorizePublicAuditConsentRejectActionV2, type PublicAuditCaptureConsentRejectDecisionV2 } from "./public-audit-capture-consent-reject-action-v2.js";
import type { PublicAuditCapturePlaywrightCdpSessionV2, PublicAuditCapturePlaywrightPageV2 } from "./public-audit-capture-playwright-cdp-adapter-v2.js";

const MAX_STORED_AFTER_SNAPSHOT_BYTES = 2 * 1024 * 1024;
const ACTION_TIMEOUT_MS = 3_000;
const CLEANUP_TIMEOUT_MS = 3_000;
const INITIAL = { branch: "reject", phase: "before_consent", checkpoint: "initial" } as const;
const AFTER = { branch: "reject", phase: "rejected", checkpoint: "after_action" } as const;

type Context = { close(): Promise<void> };
type Page = PublicAuditCapturePlaywrightPageV2 & PublicAuditConsentCapturePageV2 & {
  url(): string;
  goto(url: string, options: { waitUntil: "domcontentloaded"; timeout: number }): Promise<unknown>;
  close(): Promise<void>;
  getByRole(role: "button" | "link", options: { name: string; exact: true }): ActionLocator;
};
type ActionLocator = {
  count(): Promise<number>;
  isVisible(): Promise<boolean>;
  isEnabled(): Promise<boolean>;
  innerText(): Promise<string>;
  click(options: { timeout: number }): Promise<void>;
};
type Attribution = typeof INITIAL | typeof AFTER;
type Compose = (snapshot: PublicAuditCdpObservationSnapshotV2, attribution: Attribution) => PublicAuditCaptureCheckpointResultV2;

export type PublicAuditCaptureRejectBranchRuntimeOptionsV2 = {
  page: Page;
  context: Context;
  identity: { analysisId: string; runId: string; requestId: string; requestedHostname: string };
  targetUrl: string;
  deadlineAt: number;
  signal: AbortSignal;
  rowBudget: PublicAuditCaptureFactsRowBudgetV2;
  reserve(byteLength: number): void;
  compose: Compose;
  /** Emits sanitized fact rows only; it must not emit checkpoint_complete. */
  publishCheckpoint(checkpointIndex: 0 | 1, checkpoint: PublicAuditCaptureCheckpointResultV2): Promise<void>;
  publishConsent(prompt: PublicAuditConsentEvidenceV2): Promise<void>;
  receiveDecision(): Promise<PublicAuditCaptureConsentRejectDecisionV2>;
  now(): number;
  nowDate(): Date;
};

export type PublicAuditCaptureRejectBranchRuntimeV2 = {
  runInitial(): Promise<{ consentAction: "applied" | "not_applied" | "uncertain"; consentCauseCode: string | null }>;
  captureCheckpoint(checkpointIndex: 0 | 1): Promise<PublicAuditCaptureCheckpointResultV2>;
  close(): Promise<void>;
};

/** Owns one Page, context and CDP session for the complete reject branch. */
export function createPublicAuditCaptureRejectBranchRuntimeV2(
  options: PublicAuditCaptureRejectBranchRuntimeOptionsV2,
): PublicAuditCaptureRejectBranchRuntimeV2 {
  validateOptions(options);
  const now = options.now;
  const nowDate = options.nowDate;
  let state: "ready" | "running" | "awaiting_after_checkpoint" | "closing" | "closed" = "ready";
  let session: PublicAuditCapturePlaywrightCdpSessionV2 | null = null;
  let initialCheckpoint: PublicAuditCaptureCheckpointResultV2 | null = null;
  let afterSnapshot: PublicAuditCdpObservationSnapshotV2 | null = null;
  let actionStatus: "applied" | "not_applied" | "uncertain" = "not_applied";
  let localEvidence: Extract<PublicAuditConsentEvidenceV2, { status: "ready" }> | null = null;
  let cleanupPromise: Promise<void> | null = null;

  const close = (): Promise<void> => {
    cleanupPromise ??= cleanup();
    return cleanupPromise;
  };
  const onAbort = (): void => { void close().catch(() => {}); };

  const createObserver = (attribution: Attribution) => new PublicAuditCdpObservationV2({
    ...options.identity, ...attribution, session: requireSession(), tlsVerificationEnabled: true,
    rowBudget: options.rowBudget, reserve: options.reserve, now: nowDate,
  });

  const runtime: PublicAuditCaptureRejectBranchRuntimeV2 = {
    async runInitial() {
      if (options.signal.aborted) fail("capture_cancelled");
      if (state !== "ready") fail("capture_protocol_failed");
      state = "running";
      try {
        session = await options.page.context().newCDPSession(options.page) as PublicAuditCapturePlaywrightCdpSessionV2;
        const observer = createObserver(INITIAL);
        await observer.start();
        checkActive();
        const timeout = Math.min(12_000, Math.floor(options.deadlineAt - now()));
        if (timeout < 1) fail("capture_timeout");
        await options.page.goto(options.targetUrl, { waitUntil: "domcontentloaded", timeout });
        checkActive();
        const snapshot = await observer.snapshot();
        initialCheckpoint = options.compose(snapshot, INITIAL);
        await options.publishCheckpoint(0, initialCheckpoint);
        checkActive();

        const evidence = await capturePublicAuditConsentEvidenceV2({
          page: options.page,
          session: requireSession() as unknown as PublicAuditConsentCaptureSessionV2,
          promptId: randomUUID(), requiredIntent: "reject_all", reserve: options.reserve,
        });
        checkActive();
        const publishedEvidence = addNoImagePromptWhenMissing(evidence);
        await options.publishConsent(publishedEvidence);
        if (evidence.status !== "ready") {
          const noAction = await options.receiveDecision();
          checkActive();
          if (!publishedEvidence.prompt || noAction.promptId !== publishedEvidence.prompt.promptId) fail("capture_protocol_failed");
          wipeEvidence(evidence);
          state = "awaiting_after_checkpoint";
          return { consentAction: "not_applied", consentCauseCode: evidence.causeCode };
        }
        localEvidence = evidence;
        const decision = await options.receiveDecision();
        checkActive();

        // Start observing before the click so the window includes its effects.
        const afterObserver = createObserver(AFTER);
        await afterObserver.start();
        checkActive();
        const result = await authorizePublicAuditConsentRejectActionV2({
          checkpointIndex: 0,
          prompt: evidence.prompt,
          decision,
          signal: options.signal,
          deadlineAt: options.deadlineAt,
          now,
          revalidateAndClick: (input) => revalidateAndClick(input, evidence.resolveControl, options.page, now),
        });
        actionStatus = result.status;
        const consentCauseCode = result.status === "applied" ? null : result.causeCode;
        if (result.status === "applied") {
          const observed = await afterObserver.snapshot();
          afterSnapshot = enforceStoredSnapshotBound(observed);
          state = "awaiting_after_checkpoint";
        } else {
          await afterObserver.close();
          state = "awaiting_after_checkpoint";
        }
        wipeEvidence(evidence);
        localEvidence = null;
        return { consentAction: actionStatus, consentCauseCode };
      } catch (error) {
        try { await close(); } catch { fail("capture_cleanup_failed"); }
        throw safeFailure(error);
      }
    },

    async captureCheckpoint(index) {
      if (options.signal.aborted) fail("capture_cancelled");
      if (now() >= options.deadlineAt) fail("capture_timeout");
      if (index === 0 && initialCheckpoint && state === "awaiting_after_checkpoint") return initialCheckpoint;
      if (index === 1 && state === "awaiting_after_checkpoint" && actionStatus === "applied" && afterSnapshot) {
        const snapshot = afterSnapshot;
        afterSnapshot = null;
        await close();
        const checkpoint = options.compose(snapshot, AFTER);
        await options.publishCheckpoint(1, checkpoint);
        return checkpoint;
      }
      fail("capture_protocol_failed");
    },

    close,
  };
  options.signal.addEventListener("abort", onAbort, { once: true });
  if (options.signal.aborted) onAbort();
  return runtime;

  function requireSession(): PublicAuditCapturePlaywrightCdpSessionV2 {
    if (!session) fail("capture_protocol_failed");
    return session;
  }

  function checkActive(): void {
    if (state === "closing" || state === "closed") fail("capture_cancelled");
    if (options.signal.aborted) fail("capture_cancelled");
    if (now() >= options.deadlineAt) fail("capture_timeout");
  }

  async function cleanup(): Promise<void> {
    state = "closing";
    options.signal.removeEventListener("abort", onAbort);
    let failed = false;
    if (localEvidence) wipeEvidence(localEvidence);
    localEvidence = null;
    afterSnapshot = null;
    const activeSession = session;
    const resources = [
      () => activeSession?.detach(),
      () => options.page.close(),
      () => options.context.close(),
    ];
    session = null;
    for (const operation of resources) {
      if (!await withTimeout(Promise.resolve().then(operation), CLEANUP_TIMEOUT_MS)) failed = true;
    }
    state = "closed";
    if (failed) throw new Error("capture_cleanup_failed");
  }
}

async function revalidateAndClick(
  input: { controlRef: string; role: "button" | "link"; name: string; expectedIntent: "reject_all" | "reject_optional"; signal: AbortSignal; deadlineAt: number },
  resolveControl: (ref: string) => { role: string; name: string } | null,
  page: Page,
  now: () => number,
): Promise<"applied" | "not_actionable" | "stale" | "semantic_mismatch" | "uncertain"> {
  if (input.signal.aborted || now() >= input.deadlineAt) return "uncertain";
  const local = resolveControl(input.controlRef);
  if (!local || local.role !== input.role || local.name !== input.name) return "stale";
  const label = input.name.toLocaleLowerCase();
  const rejects = /\b(reject|decline|refuse|rechaz|deneg)\b/iu.test(label);
  const optionalOnly = /\b(optional|opcional)\b/iu.test(label);
  if (!rejects || (input.expectedIntent === "reject_all" && optionalOnly) ||
      (input.expectedIntent === "reject_optional" && !optionalOnly)) return "semantic_mismatch";
  const control = page.getByRole(input.role, { name: input.name, exact: true });
  try {
    if (await control.count() !== 1) return "stale";
    if (!await control.isVisible() || !await control.isEnabled()) return "not_actionable";
    const currentText = (await control.innerText()).trim().replace(/\s+/gu, " ");
    if (currentText !== input.name) return "stale";
    if (input.signal.aborted || now() >= input.deadlineAt) return "uncertain";
    await control.click({ timeout: Math.max(1, Math.min(ACTION_TIMEOUT_MS, Math.floor(input.deadlineAt - now()))) });
    return input.signal.aborted || now() >= input.deadlineAt ? "uncertain" : "applied";
  } catch {
    return "uncertain";
  }
}

function enforceStoredSnapshotBound(snapshot: PublicAuditCdpObservationSnapshotV2): PublicAuditCdpObservationSnapshotV2 {
  // Observer event/row reservations already charged this same retained DTO.
  const byteLength = measureSnapshotBytes(snapshot);
  if (byteLength > MAX_STORED_AFTER_SNAPSHOT_BYTES) fail("capture_budget_exceeded");
  return snapshot;
}

function measureSnapshotBytes(root: unknown): number {
  const seen = new Set<object>();
  const visit = (value: unknown, depth: number): number => {
    if (depth > 16) fail("capture_budget_exceeded");
    if (value === null) return 4;
    if (typeof value === "string") return Buffer.byteLength(value, "utf8") + 2;
    if (typeof value === "number" || typeof value === "boolean") return 16;
    if (typeof value !== "object" || seen.has(value)) fail("capture_budget_exceeded");
    seen.add(value);
    if (Array.isArray(value)) return 2 + value.reduce((sum, item) => sum + visit(item, depth + 1) + 1, 0);
    return 2 + Object.entries(value).reduce((sum, [key, item]) =>
      sum + Buffer.byteLength(key, "utf8") + 4 + visit(item, depth + 1), 0);
  };
  return visit(root, 0);
}

function validateOptions(options: PublicAuditCaptureRejectBranchRuntimeOptionsV2): void {
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;
  if (!options || !options.page || !options.context || !options.identity ||
      !uuid.test(options.identity.analysisId) || !uuid.test(options.identity.runId) || !uuid.test(options.identity.requestId) ||
      new Set([options.identity.analysisId, options.identity.runId, options.identity.requestId]).size !== 3 ||
      typeof options.targetUrl !== "string" ||
      !Number.isFinite(options.deadlineAt) || !options.signal || typeof options.reserve !== "function" ||
      typeof options.compose !== "function" || typeof options.publishCheckpoint !== "function" ||
      typeof options.publishConsent !== "function" || typeof options.receiveDecision !== "function" ||
      typeof options.now !== "function" || typeof options.nowDate !== "function" ||
      normalizeHostname(options.identity.requestedHostname) !== options.identity.requestedHostname ||
      options.rowBudget?.analysisId !== options.identity.analysisId) fail("capture_protocol_failed");
  let parsedTarget: ReturnType<typeof parseScanTargetUrl>;
  try { parsedTarget = parseScanTargetUrl(options.targetUrl); } catch { fail("capture_protocol_failed"); }
  if (parsedTarget.targetUrl !== options.targetUrl || parsedTarget.hostname !== options.identity.requestedHostname) fail("capture_protocol_failed");
  try {
    if (options.page.url() !== "about:blank" || !Number.isFinite(options.now()) || !(options.nowDate() instanceof Date)) {
      fail("capture_protocol_failed");
    }
  } catch { fail("capture_protocol_failed"); }
}

function wipeEvidence(evidence: PublicAuditConsentEvidenceV2): void {
  if ("image" in evidence && evidence.image instanceof Uint8Array) evidence.image.fill(0);
}

function addNoImagePromptWhenMissing(evidence: PublicAuditConsentEvidenceV2): PublicAuditConsentEvidenceV2 {
  if (evidence.status !== "unavailable" || evidence.prompt) return evidence;
  return {
    ...evidence,
    prompt: Object.freeze({
      schemaVersion: "public-audit-consent-prompt-v1",
      promptId: randomUUID(),
      requiredIntent: "reject_all",
      imageAvailable: false,
      width: 1,
      height: 1,
      controls: Object.freeze([]),
    }),
  };
}

function safeFailure(error: unknown): Error {
  if (error instanceof Error && ["capture_cancelled", "capture_timeout", "capture_cleanup_failed", "capture_budget_exceeded", "capture_protocol_failed"].includes(error.message)) return error;
  return new Error("capture_protocol_failed");
}

async function withTimeout(promise: Promise<unknown>, timeoutMs: number): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([promise.then(() => true, () => false), new Promise<boolean>((resolve) => {
      timer = setTimeout(() => resolve(false), timeoutMs);
    })]);
  } finally { if (timer) clearTimeout(timer); }
}

function fail(code: string): never { throw new Error(code); }
