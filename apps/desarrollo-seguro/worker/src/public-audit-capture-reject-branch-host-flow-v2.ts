import type { PublicAuditCaptureCheckpointOutcomeV2 } from "./public-audit-capture-executor-host-v2.js";
import {
  coordinatePublicAuditCaptureConsentDecisionV2,
  type PublicAuditCaptureConsentDecisionCoordinatorResultV2,
} from "./public-audit-capture-consent-decision-coordinator-v2.js";
import type {
  PublicAuditCaptureDockerExecutorBridgeEventV2,
  PublicAuditCaptureDockerExecutorBridgeV2,
} from "./public-audit-capture-docker-executor-bridge-v2.js";
import type {
  PublicAuditLunaConsentDecisionOptionsV2,
  PublicAuditLunaConsentDecisionV2,
} from "./public-audit-luna-consent-decision-client-v2.js";

type HostFlowBridgeV2 = Pick<PublicAuditCaptureDockerExecutorBridgeV2,
  "start" | "captureCheckpoint" | "receiveNext" | "decideConsent" | "abort">;
type HostFlowClientV2 = {
  interpret(
    prompt: unknown,
    image: Uint8Array,
    options: PublicAuditLunaConsentDecisionOptionsV2,
  ): Promise<PublicAuditLunaConsentDecisionV2>;
};
type FactFrameV2 = Extract<PublicAuditCaptureDockerExecutorBridgeEventV2, { kind: "checkpoint_fact" }>["frame"];

export type PublicAuditCaptureRejectBranchHostFlowInputV2 = {
  bridge: HostFlowBridgeV2;
  client: HostFlowClientV2;
  signal: AbortSignal;
  deadlineAt: number;
  now(): number;
};

export type PublicAuditCaptureRejectBranchHostFlowResultV2 = {
  initial: PublicAuditCaptureCheckpointOutcomeV2;
  afterAction: PublicAuditCaptureCheckpointOutcomeV2 | null;
  initialFacts: readonly FactFrameV2[];
  afterActionFacts: readonly FactFrameV2[];
  consent: "confirmed" | "not_authorized";
};

/** Drives the host side of a single reject branch; the caller owns runtime cleanup. */
export async function runPublicAuditCaptureRejectBranchHostFlowV2(
  input: PublicAuditCaptureRejectBranchHostFlowInputV2,
): Promise<PublicAuditCaptureRejectBranchHostFlowResultV2> {
  validateInput(input);
  const initialFacts: FactFrameV2[] = [];
  const afterActionFacts: FactFrameV2[] = [];
  const decision: { result: PublicAuditCaptureConsentDecisionCoordinatorResultV2 | null } = { result: null };
  let promptSeen = false;
  let actionMismatch = false;
  let coordinatorOwnsFailureCleanup = false;

  try {
    await input.bridge.start();
    await input.bridge.captureCheckpoint(0);
    const initial = await receiveCheckpoint(input, 0, initialFacts, async (event) => {
      if (event.kind === "consent_action_mismatch") {
        actionMismatch = true;
        return;
      }
      if (event.kind !== "consent_prompt") return;
      if (promptSeen) throw new Error("capture_protocol_failed");
      promptSeen = true;
      coordinatorOwnsFailureCleanup = true;
      decision.result = await coordinatePublicAuditCaptureConsentDecisionV2({
        bridge: input.bridge,
        prompt: event.prompt,
        client: input.client,
        signal: input.signal,
        deadlineAt: input.deadlineAt,
        now: input.now,
      });
    });

    if (decision.result?.status === "no_action_sent" || actionMismatch) {
      return { initial, afterAction: null, initialFacts, afterActionFacts, consent: "not_authorized" };
    }
    if (!promptSeen || decision.result?.status !== "decision_sent" || initial.status !== "complete") {
      throw new Error(initial.status === "incomplete" ? "capture_observation_incomplete" : "capture_protocol_failed");
    }

    await input.bridge.captureCheckpoint(1);
    const afterAction = await receiveCheckpoint(input, 1, afterActionFacts, async (event) => {
      if (event.kind === "consent_prompt" || event.kind === "consent_action_mismatch") {
        throw new Error("capture_protocol_failed");
      }
    });
    return { initial, afterAction, initialFacts, afterActionFacts, consent: "confirmed" };
  } catch (error) {
    const code = errorCode(error, input);
    // The coordinator owns abort/cleanup after it has accepted a prompt.
    if (!coordinatorOwnsFailureCleanup) {
      try { await input.bridge.abort(abortCode(code)); }
      catch { throw new Error("capture_cleanup_failed"); }
    }
    throw new Error(code, { cause: error });
  }
}

async function receiveCheckpoint(
  input: PublicAuditCaptureRejectBranchHostFlowInputV2,
  expectedIndex: 0 | 1,
  facts: FactFrameV2[],
  onEvent: (event: PublicAuditCaptureDockerExecutorBridgeEventV2) => Promise<void>,
): Promise<PublicAuditCaptureCheckpointOutcomeV2> {
  while (true) {
    assertActive(input);
    const event = await input.bridge.receiveNext();
    if (event.kind === "executor_error") throw new Error("capture_protocol_failed");
    if (event.kind === "discarded_row_limit") continue;
    if (event.kind === "checkpoint_fact") facts.push(event.frame);
    if (event.kind === "checkpoint_complete") {
      if (event.checkpoint.checkpointIndex !== expectedIndex) throw new Error("capture_protocol_failed");
      return event.checkpoint;
    }
    await onEvent(event);
  }
}

function validateInput(input: PublicAuditCaptureRejectBranchHostFlowInputV2): void {
  if (!input || !input.bridge || typeof input.bridge.start !== "function" ||
      typeof input.bridge.captureCheckpoint !== "function" || typeof input.bridge.receiveNext !== "function" ||
      typeof input.bridge.decideConsent !== "function" || typeof input.bridge.abort !== "function" ||
      !input.client || typeof input.client.interpret !== "function" || !isAbortSignal(input.signal) ||
      !Number.isFinite(input.deadlineAt) || typeof input.now !== "function") {
    throw new Error("capture_protocol_failed");
  }
  assertActive(input);
}

function assertActive(input: PublicAuditCaptureRejectBranchHostFlowInputV2): void {
  if (input.signal.aborted) throw new Error("capture_cancelled");
  let now: number;
  try { now = input.now(); } catch { now = Number.NaN; }
  if (!Number.isFinite(now)) throw new Error("capture_protocol_failed");
  if (now >= input.deadlineAt) throw new Error("capture_timeout");
}

function errorCode(error: unknown, input: PublicAuditCaptureRejectBranchHostFlowInputV2): string {
  if (error instanceof Error && [
    "capture_cancelled", "capture_timeout", "capture_budget_exceeded", "capture_cleanup_failed",
    "capture_observation_incomplete", "capture_protocol_failed",
  ].includes(error.message)) return error.message;
  if (input.signal.aborted) return "capture_cancelled";
  let now: number;
  try { now = input.now(); } catch { now = Number.POSITIVE_INFINITY; }
  return now >= input.deadlineAt ? "capture_timeout" : "capture_protocol_failed";
}

function abortCode(code: string): Parameters<HostFlowBridgeV2["abort"]>[0] {
  if (code === "capture_timeout") return "capture_timeout";
  if (code === "capture_budget_exceeded") return "capture_budget_exceeded";
  if (code === "capture_cleanup_failed") return "capture_cleanup_failed";
  if (code === "capture_cancelled" || code === "capture_observation_incomplete") return "capture_observation_incomplete";
  return "capture_protocol_failed";
}

function isAbortSignal(value: unknown): value is AbortSignal {
  return value !== null && typeof value === "object" &&
    typeof (value as AbortSignal).aborted === "boolean" &&
    typeof (value as AbortSignal).addEventListener === "function" &&
    typeof (value as AbortSignal).removeEventListener === "function";
}
