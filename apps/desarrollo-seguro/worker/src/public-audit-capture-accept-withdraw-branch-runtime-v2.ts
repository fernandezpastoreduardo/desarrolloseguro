import { randomUUID } from "node:crypto";
import { normalizeHostname, parseScanTargetUrl } from "@desarrolloseguro/core";
import { PublicAuditCdpObservationV2, type PublicAuditCdpObservationSnapshotV2 } from "./public-audit-cdp-observation-v2.js";
import type { PublicAuditCaptureFactsRowBudgetV2 } from "./public-audit-capture-facts-row-budget-v2.js";
import type { PublicAuditCaptureCheckpointResultV2 } from "./public-audit-capture-checkpoints-v2.js";
import { capturePublicAuditConsentEvidenceV2, type PublicAuditConsentCapturePageV2, type PublicAuditConsentCaptureSessionV2, type PublicAuditConsentEvidenceV2 } from "./public-audit-capture-consent-evidence-v2.js";
import { authorizePublicAuditConsentStateActionV2 } from "./public-audit-capture-consent-state-action-v2.js";
import type { PublicAuditCaptureConsentRejectDecisionV2 } from "./public-audit-capture-consent-reject-action-v2.js";
import type { PublicAuditCapturePlaywrightCdpSessionV2, PublicAuditCapturePlaywrightPageV2 } from "./public-audit-capture-playwright-cdp-adapter-v2.js";

const MAX_STORED_SNAPSHOT_BYTES = 2 * 1024 * 1024;
const ACTION_TIMEOUT_MS = 3_000;
const CLEANUP_TIMEOUT_MS = 3_000;
const INITIAL = { branch: "accept_withdraw", phase: "before_consent", checkpoint: "initial" } as const;
const ACCEPTED_ACTION = { branch: "accept_withdraw", phase: "accepted", checkpoint: "after_action" } as const;
const ACCEPTED_RELOAD = { branch: "accept_withdraw", phase: "accepted", checkpoint: "after_reload" } as const;
const WITHDRAWN_ACTION = { branch: "accept_withdraw", phase: "after_withdrawal", checkpoint: "after_action" } as const;
const WITHDRAWN_RELOAD = { branch: "accept_withdraw", phase: "after_withdrawal", checkpoint: "after_reload" } as const;

type Context = { close(): Promise<void> };
type ActionLocator = {
  count(): Promise<number>;
  isVisible(): Promise<boolean>;
  isEnabled(): Promise<boolean>;
  innerText(): Promise<string>;
  click(options: { timeout: number }): Promise<void>;
};
type Page = PublicAuditCapturePlaywrightPageV2 & PublicAuditConsentCapturePageV2 & {
  url(): string;
  goto(url: string, options: { waitUntil: "domcontentloaded"; timeout: number }): Promise<unknown>;
  reload(options: { waitUntil: "domcontentloaded"; timeout: number }): Promise<unknown>;
  close(): Promise<void>;
  getByRole(role: "button" | "link", options: { name: string; exact: true }): ActionLocator;
};
type Attribution = typeof INITIAL | typeof ACCEPTED_ACTION | typeof ACCEPTED_RELOAD | typeof WITHDRAWN_ACTION | typeof WITHDRAWN_RELOAD;
type Compose = (snapshot: PublicAuditCdpObservationSnapshotV2, attribution: Attribution) => PublicAuditCaptureCheckpointResultV2;
type ActionOutcome = "applied" | "not_applied" | "uncertain";

export type PublicAuditCaptureAcceptWithdrawBranchRuntimeOptionsV2 = {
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
  publishCheckpoint(checkpointIndex: 2 | 3 | 4 | 5 | 6, checkpoint: PublicAuditCaptureCheckpointResultV2): Promise<void>;
  publishConsent(prompt: PublicAuditConsentEvidenceV2): Promise<void>;
  receiveDecision(): Promise<PublicAuditCaptureConsentRejectDecisionV2>;
  now(): number;
  nowDate(): Date;
};

export type PublicAuditCaptureAcceptWithdrawBranchRuntimeV2 = {
  runInitial(): Promise<{ consentAction: ActionOutcome; consentCauseCode: string | null }>;
  captureCheckpoint(checkpointIndex: 3 | 4 | 5 | 6): Promise<{ consentAction?: ActionOutcome; consentCauseCode?: string | null }>;
  close(): Promise<void>;
};

/** Executes one isolated consent acceptance/withdrawal branch on the same Page and context. */
export function createPublicAuditCaptureAcceptWithdrawBranchRuntimeV2(
  options: PublicAuditCaptureAcceptWithdrawBranchRuntimeOptionsV2,
): PublicAuditCaptureAcceptWithdrawBranchRuntimeV2 {
  validateOptions(options);
  let state: "ready" | "running" | "await_accept_action" | "await_accept_reload" | "await_withdraw_action" |
    "await_withdraw_reload" | "partial" | "closing" | "closed" = "ready";
  let session: PublicAuditCapturePlaywrightCdpSessionV2 | null = null;
  let acceptedActionSnapshot: PublicAuditCdpObservationSnapshotV2 | null = null;
  let withdrawnActionSnapshot: PublicAuditCdpObservationSnapshotV2 | null = null;
  let localEvidence: Extract<PublicAuditConsentEvidenceV2, { status: "ready" }> | null = null;
  let cleanupPromise: Promise<void> | null = null;

  const close = (): Promise<void> => {
    cleanupPromise ??= cleanup();
    return cleanupPromise;
  };
  const onAbort = (): void => { void close().catch(() => {}); };
  const createObserver = (attribution: Attribution) => new PublicAuditCdpObservationV2({
    ...options.identity, ...attribution, session: requireSession(), tlsVerificationEnabled: true,
    rowBudget: options.rowBudget, reserve: options.reserve, now: options.nowDate,
  });

  const runtime: PublicAuditCaptureAcceptWithdrawBranchRuntimeV2 = {
    async runInitial() {
      if (options.signal.aborted) fail("capture_cancelled");
      if (state !== "ready") fail("capture_protocol_failed");
      state = "running";
      try {
        session = await options.page.context().newCDPSession(options.page) as PublicAuditCapturePlaywrightCdpSessionV2;
        const observer = createObserver(INITIAL);
        await observer.start();
        checkActive();
        const timeout = remainingTimeout(12_000);
        await options.page.goto(options.targetUrl, { waitUntil: "domcontentloaded", timeout });
        checkActive();
        const snapshot = await observer.snapshot();
        const checkpoint = options.compose(snapshot, INITIAL);
        await options.publishCheckpoint(2, checkpoint);
        checkActive();

        const evidence = await captureEvidence("accept_all");
        const publishedEvidence = addMissingPrompt(evidence, "accept_all");
        await options.publishConsent(publishedEvidence);
        if (evidence.status !== "ready") {
          const decision = await options.receiveDecision();
          checkDecisionPrompt(decision, publishedEvidence);
          wipeEvidence(evidence);
          state = "partial";
          return { consentAction: "not_applied", consentCauseCode: evidence.causeCode };
        }
        localEvidence = evidence;
        const decision = await options.receiveDecision();
        checkActive();
        const afterObserver = createObserver(ACCEPTED_ACTION);
        await afterObserver.start();
        checkActive();
        const result = await authorizePublicAuditConsentStateActionV2({
          checkpointIndex: 2, prompt: evidence.prompt, decision,
          signal: options.signal, deadlineAt: options.deadlineAt, now: options.now,
          revalidateAndClick: (input) => revalidateAndClick(input, evidence.resolveControl, options.page, options.now),
        });
        wipeEvidence(evidence);
        localEvidence = null;
        if (result.status === "applied") {
          acceptedActionSnapshot = enforceStoredSnapshotBound(await afterObserver.snapshot());
          state = "await_accept_action";
          return { consentAction: "applied", consentCauseCode: null };
        }
        await afterObserver.close();
        state = "partial";
        return { consentAction: result.status, consentCauseCode: result.causeCode };
      } catch (error) {
        try { await close(); } catch { fail("capture_cleanup_failed"); }
        throw safeFailure(error);
      }
    },

    async captureCheckpoint(index) {
      if (options.signal.aborted) fail("capture_cancelled");
      checkActive();
      if (index === 3 && state === "await_accept_action" && acceptedActionSnapshot) {
        const snapshot = acceptedActionSnapshot;
        acceptedActionSnapshot = null;
        await publishSnapshot(3, snapshot, ACCEPTED_ACTION);
        state = "await_accept_reload";
        return {};
      }
      if (index === 4 && state === "await_accept_reload") {
        const accepted = await observeReload(ACCEPTED_RELOAD);
        await publishSnapshot(4, accepted, ACCEPTED_RELOAD);
        checkActive();
        const evidence = await captureEvidence("withdraw");
        const publishedEvidence = addMissingPrompt(evidence, "withdraw");
        await options.publishConsent(publishedEvidence);
        if (evidence.status !== "ready") {
          const decision = await options.receiveDecision();
          checkDecisionPrompt(decision, publishedEvidence);
          wipeEvidence(evidence);
          state = "partial";
          return { consentAction: "not_applied", consentCauseCode: evidence.causeCode };
        }
        localEvidence = evidence;
        const decision = await options.receiveDecision();
        checkActive();
        const afterObserver = createObserver(WITHDRAWN_ACTION);
        await afterObserver.start();
        checkActive();
        const result = await authorizePublicAuditConsentStateActionV2({
          checkpointIndex: 4, prompt: evidence.prompt, decision,
          signal: options.signal, deadlineAt: options.deadlineAt, now: options.now,
          revalidateAndClick: (input) => revalidateAndClick(input, evidence.resolveControl, options.page, options.now),
        });
        wipeEvidence(evidence);
        localEvidence = null;
        if (result.status === "applied") {
          withdrawnActionSnapshot = enforceStoredSnapshotBound(await afterObserver.snapshot());
          state = "await_withdraw_action";
          return { consentAction: "applied", consentCauseCode: null };
        }
        await afterObserver.close();
        state = "partial";
        return { consentAction: result.status, consentCauseCode: result.causeCode };
      }
      if (index === 5 && state === "await_withdraw_action" && withdrawnActionSnapshot) {
        const snapshot = withdrawnActionSnapshot;
        withdrawnActionSnapshot = null;
        await publishSnapshot(5, snapshot, WITHDRAWN_ACTION);
        state = "await_withdraw_reload";
        return {};
      }
      if (index === 6 && state === "await_withdraw_reload") {
        const snapshot = await observeReload(WITHDRAWN_RELOAD);
        await publishSnapshot(6, snapshot, WITHDRAWN_RELOAD);
        state = "partial";
        return {};
      }
      fail("capture_protocol_failed");
    },

    close,
  };

  options.signal.addEventListener("abort", onAbort, { once: true });
  if (options.signal.aborted) onAbort();
  return runtime;

  async function captureEvidence(requiredIntent: "accept_all" | "withdraw"): Promise<PublicAuditConsentEvidenceV2> {
    return capturePublicAuditConsentEvidenceV2({
      page: options.page, session: requireSession() as unknown as PublicAuditConsentCaptureSessionV2,
      promptId: randomUUID(), requiredIntent, reserve: options.reserve,
    });
  }

  async function observeReload(attribution: Attribution): Promise<PublicAuditCdpObservationSnapshotV2> {
    const observer = createObserver(attribution);
    await observer.start();
    checkActive();
    try {
      const currentUrl = options.page.url();
      const parsed = parseScanTargetUrl(currentUrl);
      const currentWithoutFragment = new URL(currentUrl);
      currentWithoutFragment.hash = "";
      if (parsed.targetUrl !== currentWithoutFragment.toString()) fail("capture_protocol_failed");
      await options.page.reload({ waitUntil: "domcontentloaded", timeout: remainingTimeout(12_000) });
      checkActive();
      return await observer.snapshot();
    } catch (error) {
      try { await observer.close(); } catch { fail("capture_cleanup_failed"); }
      throw safeFailure(error);
    }
  }

  async function publishSnapshot(index: 3 | 4 | 5 | 6, snapshot: PublicAuditCdpObservationSnapshotV2, attribution: Attribution): Promise<void> {
    const checkpoint = options.compose(snapshot, attribution);
    await options.publishCheckpoint(index, checkpoint);
  }

  function checkActive(): void {
    if (state === "closing" || state === "closed") fail("capture_cancelled");
    if (options.signal.aborted) fail("capture_cancelled");
    if (options.now() >= options.deadlineAt) fail("capture_timeout");
  }

  function remainingTimeout(maximum: number): number {
    const timeout = Math.min(maximum, Math.floor(options.deadlineAt - options.now()));
    if (timeout < 1) fail("capture_timeout");
    return timeout;
  }

  function requireSession(): PublicAuditCapturePlaywrightCdpSessionV2 {
    if (!session) fail("capture_protocol_failed");
    return session;
  }

  async function cleanup(): Promise<void> {
    state = "closing";
    options.signal.removeEventListener("abort", onAbort);
    let failed = false;
    if (localEvidence) wipeEvidence(localEvidence);
    localEvidence = null;
    acceptedActionSnapshot = null;
    withdrawnActionSnapshot = null;
    const activeSession = session;
    session = null;
    for (const operation of [
      () => activeSession?.detach(),
      () => options.page.close(),
      () => options.context.close(),
    ]) {
      if (!await withTimeout(Promise.resolve().then(operation), CLEANUP_TIMEOUT_MS)) failed = true;
    }
    state = "closed";
    if (failed) throw new Error("capture_cleanup_failed");
  }
}

async function revalidateAndClick(
  input: { controlRef: string; role: "button" | "link"; name: string; expectedIntent: "accept_all" | "withdraw"; signal: AbortSignal; deadlineAt: number },
  resolveControl: (ref: string) => { role: string; name: string } | null,
  page: Page,
  now: () => number,
): Promise<"applied" | "not_actionable" | "stale" | "semantic_mismatch" | "uncertain"> {
  if (input.signal.aborted || now() >= input.deadlineAt) return "uncertain";
  const local = resolveControl(input.controlRef);
  if (!local || local.role !== input.role || local.name !== input.name) return "stale";
  const intentMatches = matchesIntent(input.expectedIntent, input.name);
  if (!intentMatches) return "semantic_mismatch";
  const control = page.getByRole(input.role, { name: input.name, exact: true });
  try {
    if (await control.count() !== 1) return "stale";
    if (!await control.isVisible() || !await control.isEnabled()) return "not_actionable";
    const currentText = (await control.innerText()).trim().replace(/\s+/gu, " ");
    if (currentText !== input.name) return "stale";
    if (input.signal.aborted || now() >= input.deadlineAt) return "uncertain";
    await control.click({ timeout: Math.max(1, Math.min(ACTION_TIMEOUT_MS, Math.floor(input.deadlineAt - now()))) });
    return input.signal.aborted || now() >= input.deadlineAt ? "uncertain" : "applied";
  } catch { return "uncertain"; }
}

function matchesIntent(intent: "accept_all" | "withdraw", name: string): boolean {
  return intent === "accept_all"
    ? /\b(accept|allow|agree|acept|permit)\b[\s\S]{0,40}\b(all|todo|toda|cookie)\b|\b(all|todo|toda)\b[\s\S]{0,40}\b(accept|allow|agree|acept|permit)\b/iu.test(name)
    : /\b(withdraw|revoke|remove|retir|revoc)\b/iu.test(name) ||
      /\b(reject|decline|refuse|rechaz|deneg)\b[\s\S]{0,32}\b(all|todo|toda|cookie|consent)\b/iu.test(name);
}

function enforceStoredSnapshotBound(snapshot: PublicAuditCdpObservationSnapshotV2): PublicAuditCdpObservationSnapshotV2 {
  if (measureSnapshotBytes(snapshot) > MAX_STORED_SNAPSHOT_BYTES) fail("capture_budget_exceeded");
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
    return 2 + Object.entries(value).reduce((sum, [key, item]) => sum + Buffer.byteLength(key, "utf8") + 4 + visit(item, depth + 1), 0);
  };
  return visit(root, 0);
}

function addMissingPrompt(evidence: PublicAuditConsentEvidenceV2, intent: "accept_all" | "withdraw"): PublicAuditConsentEvidenceV2 {
  if (evidence.status !== "unavailable" || evidence.prompt) return evidence;
  return {
    ...evidence,
    prompt: Object.freeze({ schemaVersion: "public-audit-consent-prompt-v1", promptId: randomUUID(),
      requiredIntent: intent, imageAvailable: false, width: 1, height: 1, controls: Object.freeze([]) }),
  };
}

function checkDecisionPrompt(decision: PublicAuditCaptureConsentRejectDecisionV2, evidence: PublicAuditConsentEvidenceV2): void {
  const prompt = evidence.prompt;
  if (!prompt || decision.promptId !== prompt.promptId) fail("capture_protocol_failed");
}

function validateOptions(options: PublicAuditCaptureAcceptWithdrawBranchRuntimeOptionsV2): void {
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;
  if (!options?.page || !options.context || !options.identity || !uuid.test(options.identity.analysisId) ||
      !uuid.test(options.identity.runId) || !uuid.test(options.identity.requestId) ||
      new Set([options.identity.analysisId, options.identity.runId, options.identity.requestId]).size !== 3 ||
      typeof options.targetUrl !== "string" || !Number.isFinite(options.deadlineAt) || !options.signal ||
      typeof options.reserve !== "function" || typeof options.compose !== "function" ||
      typeof options.publishCheckpoint !== "function" || typeof options.publishConsent !== "function" ||
      typeof options.receiveDecision !== "function" || typeof options.now !== "function" || typeof options.nowDate !== "function" ||
      normalizeHostname(options.identity.requestedHostname) !== options.identity.requestedHostname ||
      options.rowBudget?.analysisId !== options.identity.analysisId) fail("capture_protocol_failed");
  let parsedTarget: ReturnType<typeof parseScanTargetUrl>;
  try { parsedTarget = parseScanTargetUrl(options.targetUrl); } catch { fail("capture_protocol_failed"); }
  if (parsedTarget.targetUrl !== options.targetUrl || parsedTarget.hostname !== options.identity.requestedHostname) fail("capture_protocol_failed");
  try {
    if (options.page.url() !== "about:blank" || !Number.isFinite(options.now()) || !(options.nowDate() instanceof Date)) fail("capture_protocol_failed");
  } catch { fail("capture_protocol_failed"); }
}

function wipeEvidence(evidence: PublicAuditConsentEvidenceV2): void {
  if ("image" in evidence && evidence.image instanceof Uint8Array) evidence.image.fill(0);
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
