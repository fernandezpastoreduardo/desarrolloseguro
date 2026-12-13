import type {
  PublicAuditCaptureCheckpointOutcomeV2,
  PublicAuditCaptureUntrustedConsentPromptV1,
} from "./public-audit-capture-executor-host-v2.js";
import {
  coordinatePublicAuditCaptureConsentDecisionV2,
  type PublicAuditCaptureConsentDecisionCoordinatorResultV2,
} from "./public-audit-capture-consent-decision-coordinator-v2.js";
import type {
  PublicAuditCaptureDockerExecutorBridgeEventV2,
  PublicAuditCaptureDockerExecutorBridgeV2,
} from "./public-audit-capture-docker-executor-bridge-v2.js";
import {
  PUBLIC_AUDIT_CAPTURE_CONSENT_ACTION_CAUSES_V2,
  type PublicAuditCaptureConsentActionCauseV2,
  type PublicAuditCaptureConsentActionResultMetadataV2,
} from "./public-audit-capture-frame-codec-v2.js";
import type {
  PublicAuditLunaConsentDecisionOptionsV2,
  PublicAuditLunaConsentDecisionV2,
} from "./public-audit-luna-consent-decision-client-v2.js";

type HostFlowBridgeV2 = Pick<PublicAuditCaptureDockerExecutorBridgeV2,
  "attach" | "verifyRuntimeTopology" | "start" | "captureCheckpoint" | "receiveNext" | "decideConsent" | "abort">;
type StartedHostFlowBridgeV2 = Pick<PublicAuditCaptureDockerExecutorBridgeV2,
  "captureCheckpoint" | "receiveNext" | "decideConsent" | "abort">;
type HostFlowOperationContextV2 = {
  bridge: HostFlowBridgeV2 | StartedHostFlowBridgeV2;
  signal: AbortSignal;
  deadlineAt: number;
  now(): number;
};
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
  /** Inspects the attached executor/network endpoints; false blocks protocol start. */
  inspectRuntimeTopology(): Promise<boolean>;
  client: HostFlowClientV2;
  signal: AbortSignal;
  deadlineAt: number;
  now(): number;
};

export type PublicAuditCaptureRejectBranchStartedHostFlowInputV2 = Omit<
  PublicAuditCaptureRejectBranchHostFlowInputV2, "bridge" | "inspectRuntimeTopology"
> & { bridge: StartedHostFlowBridgeV2 };

export type PublicAuditCaptureConsentActionSummaryV2 = {
  outcome: PublicAuditCaptureConsentActionResultMetadataV2["outcome"];
  causeCode: PublicAuditCaptureConsentActionCauseV2 | null;
};

export type PublicAuditCaptureRejectBranchHostFlowResultV2 = {
  initial: PublicAuditCaptureCheckpointOutcomeV2;
  afterAction: PublicAuditCaptureCheckpointOutcomeV2 | null;
  initialFacts: readonly FactFrameV2[];
  afterActionFacts: readonly FactFrameV2[];
  consentActionResult: PublicAuditCaptureConsentActionSummaryV2 | null;
  consent: "confirmed" | "not_authorized";
};

/** Drives the host side of a single reject branch; the caller owns runtime cleanup. */
export async function runPublicAuditCaptureRejectBranchHostFlowV2(
  input: PublicAuditCaptureRejectBranchHostFlowInputV2,
): Promise<PublicAuditCaptureRejectBranchHostFlowResultV2> {
  return runHostFlow(input, false);
}

/** Continues the same reject flow after a caller has attached, verified and started the bridge. */
export async function runPublicAuditCaptureRejectBranchStartedHostFlowV2(
  input: PublicAuditCaptureRejectBranchStartedHostFlowInputV2,
): Promise<PublicAuditCaptureRejectBranchHostFlowResultV2> {
  return runHostFlow(input, true);
}

async function runHostFlow(
  input: PublicAuditCaptureRejectBranchHostFlowInputV2 | PublicAuditCaptureRejectBranchStartedHostFlowInputV2,
  bridgeAlreadyStarted: boolean,
): Promise<PublicAuditCaptureRejectBranchHostFlowResultV2> {
  validateInput(input, bridgeAlreadyStarted);
  const initialFacts: FactFrameV2[] = [];
  const afterActionFacts: FactFrameV2[] = [];
  const decision: { result: PublicAuditCaptureConsentDecisionCoordinatorResultV2 | null } = { result: null };
  const promptState: { value: PublicAuditCaptureUntrustedConsentPromptV1 | null } = { value: null };
  const actionResultState: { value: PublicAuditCaptureConsentActionSummaryV2 | null } = { value: null };
  let promptSeen = false;
  let coordinatorOwnsFailureCleanup = false;

  try {
    if (!bridgeAlreadyStarted) {
      const bridge = input.bridge as HostFlowBridgeV2;
      await bridge.attach();
      assertActive(input);
      await bridge.verifyRuntimeTopology((input as PublicAuditCaptureRejectBranchHostFlowInputV2).inspectRuntimeTopology);
      assertActive(input);
      await bridge.start();
    }
    await input.bridge.captureCheckpoint(0);
    const initial = await receiveCheckpoint(input, 0, initialFacts, async (event) => {
      if (event.kind === "consent_prompt") {
        if (promptSeen || actionResultState.value !== null) throw new Error("capture_protocol_failed");
        promptSeen = true;
        promptState.value = event.prompt;
        try {
          decision.result = await coordinatePublicAuditCaptureConsentDecisionV2({
            bridge: input.bridge,
            prompt: event.prompt,
            client: input.client,
            signal: input.signal,
            deadlineAt: input.deadlineAt,
            now: input.now,
          });
        } catch (error) {
          // The coordinator aborts the bridge when its own operation fails.
          coordinatorOwnsFailureCleanup = true;
          throw error;
        }
        return;
      }
      if (event.kind === "consent_action_result") {
        if (!promptSeen || !promptState.value || !decision.result || actionResultState.value !== null || !isConsentActionResult(event.result) ||
            event.result.promptId !== promptState.value.promptId || event.result.requiredIntent !== promptState.value.requiredIntent) {
          throw new Error("capture_protocol_failed");
        }
        actionResultState.value = {
          outcome: event.result.outcome,
          causeCode: event.result.causeCode,
        };
        return;
      }
      throw new Error("capture_protocol_failed");
    });

    if (!promptSeen) {
      if (initial.status !== "incomplete" || initial.acceptedCounts.consent !== 0 ||
          !initial.incompleteSources.includes("consent")) throw new Error("capture_protocol_failed");
      return {
        initial, afterAction: null, initialFacts, afterActionFacts,
        consentActionResult: null, consent: "not_authorized",
      };
    }
    const consentActionResult = actionResultState.value;
    if (!decision.result || !consentActionResult) throw new Error("capture_protocol_failed");
    validateActionResultAgainstCheckpoint(consentActionResult, initial, decision.result);
    if (consentActionResult.outcome !== "applied") {
      return {
        initial, afterAction: null, initialFacts, afterActionFacts,
        consentActionResult, consent: "not_authorized",
      };
    }
    if (decision.result.status !== "decision_sent") throw new Error("capture_protocol_failed");

    await input.bridge.captureCheckpoint(1);
    const afterAction = await receiveCheckpoint(input, 1, afterActionFacts, async () => {
      throw new Error("capture_protocol_failed");
    });
    return { initial, afterAction, initialFacts, afterActionFacts, consentActionResult, consent: "confirmed" };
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

function isConsentActionResult(
  value: unknown,
): value is PublicAuditCaptureConsentActionResultMetadataV2 {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const result = value as Record<string, unknown>;
  if (
      Object.keys(result).length !== 4 ||
      !["promptId", "requiredIntent", "outcome", "causeCode"].every((key) => Object.hasOwn(result, key)) ||
      !isUuid(result.promptId) || !["reject_all", "reject_optional"].includes(String(result.requiredIntent)) ||
      !["applied", "not_applied", "uncertain"].includes(String(result.outcome)) ||
      (result.causeCode !== null && (typeof result.causeCode !== "string" ||
        !PUBLIC_AUDIT_CAPTURE_CONSENT_ACTION_CAUSES_V2.includes(
          result.causeCode as PublicAuditCaptureConsentActionCauseV2,
        ))) ||
      ((result.outcome === "applied") !== (result.causeCode === null))) return false;
  return true;
}

function validateActionResultAgainstCheckpoint(
  result: PublicAuditCaptureConsentActionSummaryV2,
  checkpoint: PublicAuditCaptureCheckpointOutcomeV2,
  decision: PublicAuditCaptureConsentDecisionCoordinatorResultV2,
): void {
  const consentIncomplete = checkpoint.incompleteSources.includes("consent");
  if (checkpoint.acceptedCounts.consent !== 1 ||
      (result.outcome === "applied" && consentIncomplete) ||
      (result.outcome !== "applied" && (checkpoint.status !== "incomplete" || !consentIncomplete)) ||
      (decision.status === "no_action_sent" && result.outcome !== "not_applied")) {
    throw new Error("capture_protocol_failed");
  }
}

async function receiveCheckpoint(
  input: HostFlowOperationContextV2,
  expectedIndex: 0 | 1,
  facts: FactFrameV2[],
  onEvent: (event: PublicAuditCaptureDockerExecutorBridgeEventV2) => Promise<void>,
): Promise<PublicAuditCaptureCheckpointOutcomeV2> {
  while (true) {
    assertActive(input);
    const event = await input.bridge.receiveNext();
    if (event.kind === "executor_error") throw new Error("capture_protocol_failed");
    if (event.kind === "discarded_row_limit") continue;
    if (event.kind === "checkpoint_fact") {
      if (event.frame.metadata.source === "consent") throw new Error("capture_protocol_failed");
      facts.push(event.frame);
      continue;
    }
    if (event.kind === "checkpoint_complete") {
      if (event.checkpoint.checkpointIndex !== expectedIndex) throw new Error("capture_protocol_failed");
      return event.checkpoint;
    }
    await onEvent(event);
  }
}

function validateInput(
  input: PublicAuditCaptureRejectBranchHostFlowInputV2 | PublicAuditCaptureRejectBranchStartedHostFlowInputV2,
  bridgeAlreadyStarted: boolean,
): void {
  if (!input || !input.bridge ||
      (!bridgeAlreadyStarted && (typeof (input.bridge as HostFlowBridgeV2).start !== "function" ||
      typeof (input.bridge as HostFlowBridgeV2).attach !== "function" ||
      typeof (input.bridge as HostFlowBridgeV2).verifyRuntimeTopology !== "function" ||
      typeof (input as PublicAuditCaptureRejectBranchHostFlowInputV2).inspectRuntimeTopology !== "function")) ||
      typeof input.bridge.captureCheckpoint !== "function" || typeof input.bridge.receiveNext !== "function" ||
      typeof input.bridge.decideConsent !== "function" || typeof input.bridge.abort !== "function" ||
      !input.client || typeof input.client.interpret !== "function" || !isAbortSignal(input.signal) ||
      !Number.isFinite(input.deadlineAt) || typeof input.now !== "function") {
    throw new Error("capture_protocol_failed");
  }
  assertActive(input);
}

function assertActive(input: HostFlowOperationContextV2): void {
  if (input.signal.aborted) throw new Error("capture_cancelled");
  let now: number;
  try { now = input.now(); } catch { now = Number.NaN; }
  if (!Number.isFinite(now)) throw new Error("capture_protocol_failed");
  if (now >= input.deadlineAt) throw new Error("capture_timeout");
}

function errorCode(error: unknown, input: HostFlowOperationContextV2): string {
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

function isUuid(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu.test(value);
}
