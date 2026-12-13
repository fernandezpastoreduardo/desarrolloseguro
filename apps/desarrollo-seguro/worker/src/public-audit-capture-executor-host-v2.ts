import type {
  PublicAuditCaptureFrameAttributionV2,
  PublicAuditCaptureFrameHeaderV2,
  PublicAuditCaptureFrameIdentityV2,
  PublicAuditCaptureFrameKindV2,
  PublicAuditCaptureFrameV2,
  PublicAuditCaptureConsentActionCauseV2,
  PublicAuditCaptureConsentActionResultMetadataV2,
} from "./public-audit-capture-frame-codec-v2.js";
import { PUBLIC_AUDIT_CAPTURE_CONSENT_ACTION_CAUSES_V2 } from "./public-audit-capture-frame-codec-v2.js";

export const PUBLIC_AUDIT_CAPTURE_EXECUTOR_FRAME_LIMIT_V2 = 140_000;
export const PUBLIC_AUDIT_CAPTURE_EXECUTOR_RESERVE_LIMIT_V2 = 65_536;
export const PUBLIC_AUDIT_CAPTURE_EXECUTOR_CONTROL_HEADER_LIMIT_V2 = 64 * 1024 * 1024;

const CHECKPOINTS: readonly PublicAuditCaptureFrameAttributionV2[] = [
  { branch: "reject", phase: "before_consent", checkpoint: "initial" },
  { branch: "reject", phase: "rejected", checkpoint: "after_action" },
  { branch: "accept_withdraw", phase: "before_consent", checkpoint: "initial" },
  { branch: "accept_withdraw", phase: "accepted", checkpoint: "after_action" },
  { branch: "accept_withdraw", phase: "accepted", checkpoint: "after_reload" },
  { branch: "accept_withdraw", phase: "after_withdrawal", checkpoint: "after_action" },
  { branch: "accept_withdraw", phase: "after_withdrawal", checkpoint: "after_reload" },
];
const SOURCES = [
  "network", "dns", "tls", "headers", "navigation", "payload", "cookie", "storage", "websocket", "beacon",
  "iframe", "deferred_script", "form", "consent",
] as const;
const SOURCES_WITHOUT_COMPLETION_EVIDENCE = [
  "dns", "payload", "cookie", "storage", "websocket", "beacon", "iframe", "deferred_script", "form", "consent",
] as const satisfies readonly (typeof SOURCES)[number][];
const EMAIL_LOCAL_CHARACTER_V2 = /^[A-Z0-9._%+-]$/iu;
const EMAIL_DOMAIN_CHARACTER_V2 = /^[A-Z0-9.-]$/iu;
const EMAIL_TLD_CHARACTER_V2 = /^[A-Z]$/iu;
type Source = (typeof SOURCES)[number];
type Direction = "worker_to_executor" | "executor_to_worker";
type ProcessResult = "succeeded" | "failed" | "aborted";
export type PublicAuditCaptureCheckpointOutcomeV2 = {
  checkpointIndex: number;
  status: "complete" | "incomplete";
  causeCode: string | null;
  incompleteSources: readonly Source[];
  acceptedCounts: Readonly<Record<Source, number>>;
};
export type PublicAuditCaptureUntrustedConsentPromptV1 = {
  schemaVersion: "public-audit-consent-prompt-v1";
  promptId: string;
  requiredIntent: "reject_all" | "reject_optional" | "accept_all" | "withdraw";
  imageAvailable: boolean;
  width: number;
  height: number;
  controls: readonly {
    controlRef: string;
    role: "button" | "link" | "checkbox" | "switch" | "radio";
    name: string;
    visible: true;
    enabled: boolean;
  }[];
};
export type PublicAuditCaptureExecutorHostReceiveOutcomeV2 =
  | { status: "accepted" }
  | { status: "discarded_row_limit"; checkpointIndex: number; source: Source; causeCode: "capture_budget_exceeded" }
  | { status: "consent_prompt"; untrustedPrompt: PublicAuditCaptureUntrustedConsentPromptV1 }
  | { status: "consent_action_mismatch"; reply: PublicAuditCaptureFrameV2 }
  | { status: "consent_action_result"; result: PublicAuditCaptureConsentActionResultMetadataV2 }
  | { status: "executor_error" };

export type PublicAuditCaptureExecutorHostTransportBudgetV2 = {
  readonly analysisId: string;
  recordFrame(direction: Direction, kind: PublicAuditCaptureFrameKindV2, encodedHeaderBytes: number): boolean;
  claimFact(attribution: PublicAuditCaptureFrameAttributionV2, source: Source, factSequence: number): boolean;
};

export function createPublicAuditCaptureExecutorHostTransportBudgetV2(
  analysisId: string,
): PublicAuditCaptureExecutorHostTransportBudgetV2 {
  if (!isUuid(analysisId)) fail();
  let frames = 0;
  let reserves = 0;
  let headerBytes = 0;
  let navigationRows = 0;
  const scopedRows = new Map<string, number>();
  const rowClaims = new Map<string, boolean>();
  return {
    analysisId,
    claimFact(attribution, source, factSequence): boolean {
      if (!CHECKPOINTS.some((checkpoint) => sameAttribution(checkpoint, attribution)) ||
          !SOURCES.includes(source) || !isSafePositiveInteger(factSequence)) return false;
      const claimKey = [attribution.branch, attribution.phase, attribution.checkpoint, source, factSequence].join(":");
      const existing = rowClaims.get(claimKey);
      if (existing !== undefined) return existing;
      if (source === "navigation") {
        if (navigationRows >= 400) { rowClaims.set(claimKey, false); return false; }
        navigationRows += 1;
        rowClaims.set(claimKey, true);
        return true;
      }
      if (source === "network" || source === "dns" || source === "tls") {
        const scope = `${attribution.branch}:${attribution.phase}:${source}`;
        const count = scopedRows.get(scope) ?? 0;
        if (count >= 400) { rowClaims.set(claimKey, false); return false; }
        scopedRows.set(scope, count + 1);
      }
      rowClaims.set(claimKey, true);
      return true;
    },
    recordFrame(direction, kind, encodedHeaderBytes): boolean {
      if ((direction !== "worker_to_executor" && direction !== "executor_to_worker") ||
          !Number.isSafeInteger(encodedHeaderBytes) || encodedHeaderBytes < 1 || encodedHeaderBytes > 4_096) return false;
      if (frames + 1 > PUBLIC_AUDIT_CAPTURE_EXECUTOR_FRAME_LIMIT_V2 ||
          headerBytes + encodedHeaderBytes > PUBLIC_AUDIT_CAPTURE_EXECUTOR_CONTROL_HEADER_LIMIT_V2 ||
          (direction === "executor_to_worker" && kind === "budget_reserve" &&
            reserves + 1 > PUBLIC_AUDIT_CAPTURE_EXECUTOR_RESERVE_LIMIT_V2)) return false;
      frames += 1;
      headerBytes += encodedHeaderBytes;
      if (direction === "executor_to_worker" && kind === "budget_reserve") reserves += 1;
      return true;
    },
  };
}

export type PublicAuditCaptureExecutorHostStateMachineV2 = {
  start(): PublicAuditCaptureFrameV2;
  authorizeIncomingHeader(header: PublicAuditCaptureFrameHeaderV2, encodedHeaderBytes: number): boolean;
  receive(frame: PublicAuditCaptureFrameV2, encodedHeaderBytes: number): PublicAuditCaptureExecutorHostReceiveOutcomeV2;
  captureCheckpoint(checkpointIndex: number): PublicAuditCaptureFrameV2;
  grantBudget(granted: boolean): PublicAuditCaptureFrameV2;
  decideConsent(decision: {
    promptId: string;
    bannerStatus: "confirmed" | "not_found" | "ambiguous";
    intent: "reject_all" | "reject_optional" | "accept_all" | "withdraw" | "none";
    certainty: "confirmed" | "uncertain";
    controlRef: string | null;
  }): PublicAuditCaptureFrameV2;
  close(): PublicAuditCaptureFrameV2;
  abort(causeCode?: "capture_protocol_failed" | "capture_budget_exceeded" | "capture_timeout" |
    "capture_observation_incomplete" | "capture_cleanup_failed"): PublicAuditCaptureFrameV2;
  completeProcess(result: { eofAtFrameBoundary: boolean; exitCode: number | null; cleanupConfirmed: boolean }): ProcessResult;
  checkpointOutcomes(): readonly PublicAuditCaptureCheckpointOutcomeV2[];
};

export function createPublicAuditCaptureExecutorHostStateMachineV2(input: {
  identity: PublicAuditCaptureFrameIdentityV2;
  requestedHostname: string;
  targetUrl: string;
  deadlineAt: number;
  proxyUrl: string;
  profileVersion: string;
  branch: "reject" | "accept_withdraw";
  transportBudget: PublicAuditCaptureExecutorHostTransportBudgetV2;
}): PublicAuditCaptureExecutorHostStateMachineV2 {
  if (!input || !isUuid(input.identity?.analysisId) || !isUuid(input.identity.runId) ||
      !isUuid(input.identity.requestId) || new Set(Object.values(input.identity)).size !== 3 ||
      input.transportBudget?.analysisId !== input.identity.analysisId ||
      typeof input.requestedHostname !== "string" || !input.requestedHostname ||
      typeof input.targetUrl !== "string" || !input.targetUrl || Buffer.byteLength(input.targetUrl) > 2_048 ||
      !Number.isFinite(input.deadlineAt) || input.deadlineAt < 0 || !input.proxyUrl || !input.profileVersion ||
      (input.branch !== "reject" && input.branch !== "accept_withdraw")) fail();

  let state: "not_started" | "await_ready" | "ready" | "checkpoint_active" | "await_grant" |
    "await_consent" | "closing" | "await_exit" | "aborting" | "terminal" = "not_started";
  let hostSequence = 0;
  let executorSequence = 0;
  let pendingAdmission: { signature: string; encodedHeaderBytes: number; rowAccepted?: boolean } | null = null;
  let nextIndex = input.branch === "reject" ? 0 : 2;
  const endIndex = input.branch === "reject" ? 1 : 6;
  let activeIndex: number | null = null;
  let stateAfterGrant: "checkpoint_active" | "await_consent" = "checkpoint_active";
  let pendingReserve: { sequence: number; byteLength: number; purpose: string; attribution: PublicAuditCaptureFrameAttributionV2 } | null = null;
  let grantedPayload: { remaining: number; purpose: string } | null = null;
  const counts = new Map<Source, number>(SOURCES.map((source) => [source, 0]));
  const receivedCounts = new Map<Source, number>(SOURCES.map((source) => [source, 0]));
  const factSequences = new Map<Source, number>();
  const checkpointOutcomes: PublicAuditCaptureCheckpointOutcomeV2[] = [];
  const incompleteSources = new Set<Source>();
  let prompt: {
    promptId: string;
    requiredIntent: string;
    imageAvailable: boolean;
    attribution: PublicAuditCaptureFrameAttributionV2;
    controls: PublicAuditCaptureUntrustedConsentPromptV1["controls"];
    imageReceived: boolean;
  } | null = null;
  let pendingConsentAction: {
    promptId: string;
    requiredIntent: "reject_all" | "reject_optional" | "accept_all" | "withdraw";
    authorized: boolean;
  } | null = null;
  let consentStopped = false;
  let closedReceived = false;
  let terminalDisposition: "failed" | "aborted" | null = null;
  let rowLimitOccurred = false;
  let forcedIncompleteCause: string | null = null;
  let consentResultCause: PublicAuditCaptureConsentActionCauseV2 | null = null;

  const attribution = (): PublicAuditCaptureFrameAttributionV2 => {
    if (activeIndex === null) return fail();
    return CHECKPOINTS[activeIndex]!;
  };
  const emit = (
    kind: PublicAuditCaptureFrameKindV2,
    metadata: Record<string, unknown>,
    attributed: PublicAuditCaptureFrameAttributionV2 | null = null,
  ): PublicAuditCaptureFrameV2 => {
    if (state === "terminal") return fail();
    const sequence = hostSequence + 1;
    const frame: PublicAuditCaptureFrameV2 = {
      protocolVersion: 2, kind, sequence, payloadBytes: 0, identity: { ...input.identity },
      attribution: attributed, metadata, payload: new Uint8Array(),
    };
    const header = {
      protocolVersion: frame.protocolVersion, kind: frame.kind, sequence: frame.sequence,
      payloadBytes: frame.payloadBytes, identity: frame.identity, attribution: frame.attribution, metadata: frame.metadata,
    };
    if (!input.transportBudget.recordFrame("worker_to_executor", kind, Buffer.byteLength(JSON.stringify(header)))) {
      state = "aborting";
      terminalDisposition = "failed";
      return fail();
    }
    hostSequence = sequence;
    return frame;
  };
  const failProtocol = (): never => {
    state = "aborting";
    terminalDisposition = "failed";
    throw new Error("capture_protocol_failed");
  };
  const expectedIndex = (): number => nextIndex;
  const isIncomingHeaderAdmissible = (header: PublicAuditCaptureFrameHeaderV2): boolean => {
    if (header.kind === "error") return header.attribution === null && header.payloadBytes === 0;
    if (state === "await_ready") return header.kind === "ready" && header.attribution === null && header.payloadBytes === 0;
    if (state === "closing") return header.kind === "closed" && header.attribution === null && header.payloadBytes === 0;
    if (state !== "checkpoint_active" && state !== "await_grant" && state !== "await_consent") return false;
    const currentAttribution = attribution();
    if (!sameAttribution(header.attribution, currentAttribution)) return false;
    switch (header.kind) {
      case "budget_reserve":
        return (state === "checkpoint_active" || state === "await_consent") && !pendingReserve && !grantedPayload &&
          (state !== "await_consent" || (prompt !== null && !prompt.imageReceived)) && header.payloadBytes === 0;
      case "consent_prompt":
        return state === "checkpoint_active" && grantedPayload?.purpose === "captured_evidence" && prompt === null &&
          header.payloadBytes > 0 && header.payloadBytes <= grantedPayload.remaining;
      case "consent_image":
        return state === "await_consent" && prompt !== null && prompt.imageAvailable && !prompt.imageReceived &&
          header.metadata.promptId === prompt.promptId && grantedPayload?.purpose === "captured_evidence" &&
          header.payloadBytes > 0 && header.payloadBytes <= grantedPayload.remaining;
      case "consent_action_result":
        return state === "checkpoint_active" && pendingConsentAction !== null && prompt === null &&
          header.payloadBytes === 0 && header.metadata.promptId === pendingConsentAction.promptId &&
          header.metadata.requiredIntent === pendingConsentAction.requiredIntent;
      case "checkpoint_fact": {
        const source = header.metadata.source as Source;
        return state === "checkpoint_active" && grantedPayload?.purpose === "captured_evidence" &&
          SOURCES.includes(source) && header.metadata.factSequence === (factSequences.get(source) ?? 0) + 1 &&
          header.payloadBytes > 0 && header.payloadBytes <= grantedPayload.remaining;
      }
      case "checkpoint_complete":
        {
          const sourceCoverage = header.metadata.sourceCoverage;
          return state === "checkpoint_active" && !pendingReserve && !grantedPayload && prompt === null && pendingConsentAction === null &&
            header.payloadBytes === 0 && isRecord(header.metadata.counts) &&
            sameCounts(header.metadata.counts, receivedCounts) &&
            isSourceCoverage(sourceCoverage) &&
            SOURCES_WITHOUT_COMPLETION_EVIDENCE.every((source) => source === "consent" &&
              isConsentActionCheckpoint(activeIndex!) && receivedCounts.get("consent") === 1
              ? sourceCoverage.consent.status === (incompleteSources.has("consent") ? "incomplete" : "complete") &&
                sourceCoverage.consent.causeCode === consentResultCause
              : sourceCoverage[source].status === "incomplete") &&
            SOURCES.every((source) => !incompleteSources.has(source) || sourceCoverage[source].status === "incomplete") &&
            (header.metadata.status !== "complete" ||
              SOURCES.every((source) => sourceCoverage[source].status === "complete")) &&
            (header.metadata.status === "complete" || header.metadata.status === "incomplete") &&
            ((header.metadata.status === "complete") === (header.metadata.causeCode === null));
        }
      default:
        return false;
    }
  };

  return {
    start() {
      if (state !== "not_started") return failProtocol();
      state = "await_ready";
      return emit("start", {
        requestedHostname: input.requestedHostname, targetUrl: input.targetUrl, deadlineAt: input.deadlineAt,
        proxyUrl: input.proxyUrl, profileVersion: input.profileVersion, branch: input.branch,
      });
    },
    receive(frame, encodedHeaderBytes) {
      if (state === "terminal" || state === "aborting" || !frame || frame.protocolVersion !== 2 ||
          !sameIdentity(frame.identity, input.identity) || frame.sequence !== executorSequence + 1 ||
          !(frame.payload instanceof Uint8Array) ||
          frame.payloadBytes !== frame.payload.byteLength || !pendingAdmission ||
          pendingAdmission.encodedHeaderBytes !== encodedHeaderBytes ||
          pendingAdmission.signature !== signatureOfHeader(headerFromFrame(frame))) return failProtocol();
      const admission = pendingAdmission;
      pendingAdmission = null;
      executorSequence = frame.sequence;
      if (frame.kind === "error") {
        state = "aborting";
        terminalDisposition = "failed";
        return { status: "executor_error" };
      }
      if (frame.kind === "abort") return failProtocol();
      if (state === "await_ready" && frame.kind === "ready" && frame.attribution === null && frame.payloadBytes === 0) {
        state = "ready";
        return { status: "accepted" };
      }
      if (state === "closing" && frame.kind === "closed" && frame.attribution === null && frame.payloadBytes === 0) {
        state = "await_exit";
        closedReceived = true;
        return { status: "accepted" };
      }
      if (state !== "checkpoint_active" && state !== "await_grant" && state !== "await_consent") return failProtocol();
      const currentAttribution = attribution();
      if (!sameAttribution(frame.attribution, currentAttribution)) return failProtocol();

      if (frame.kind === "budget_reserve") {
        if ((state !== "checkpoint_active" && state !== "await_consent") || pendingReserve || grantedPayload ||
            (state === "await_consent" && (!prompt || prompt.imageReceived)) || !isRecord(frame.metadata) ||
            !isSafePositiveInteger(frame.metadata.byteLength) || frame.metadata.byteLength > 524_288 ||
            !["captured_evidence", "sanitized_bundle", "retry_copy"].includes(String(frame.metadata.purpose))) return failProtocol();
        stateAfterGrant = state === "await_consent" ? "await_consent" : "checkpoint_active";
        pendingReserve = {
          sequence: frame.sequence, byteLength: frame.metadata.byteLength,
          purpose: String(frame.metadata.purpose), attribution: currentAttribution,
        };
        state = "await_grant";
        return { status: "accepted" };
      }
      if (frame.kind === "consent_prompt") {
        if (state !== "checkpoint_active" || grantedPayload?.purpose !== "captured_evidence" || prompt ||
            !isRecord(frame.metadata) || !isUuid(frame.metadata.promptId) ||
            !["reject_all", "reject_optional", "accept_all", "withdraw"].includes(String(frame.metadata.requiredIntent)) ||
            typeof frame.metadata.imageAvailable !== "boolean" ||
            frame.payloadBytes > grantedPayload.remaining) return failProtocol();
        const untrustedPrompt = parseConsentPromptPayload(frame.payload, frame.metadata);
        if (!untrustedPrompt) return failProtocol();
        consumeGrant(frame.payloadBytes);
        if (!consentIntentAllowed(activeIndex!, frame.metadata.requiredIntent as string)) {
          consentStopped = true;
          incompleteSources.add("consent");
          forcedIncompleteCause = "capture_observation_incomplete";
          const reply = emit("consent_decision", {
            promptId: String(frame.metadata.promptId), bannerStatus: "ambiguous", intent: "none",
            certainty: "uncertain", controlRef: null,
          }, currentAttribution);
          if (consentIntentAllowed(activeIndex!, frame.metadata.requiredIntent as string)) {
            pendingConsentAction = {
              promptId: String(frame.metadata.promptId),
              requiredIntent: frame.metadata.requiredIntent as "reject_all" | "reject_optional" | "accept_all" | "withdraw",
              authorized: false,
            };
          }
          return { status: "consent_action_mismatch", reply };
        }
        prompt = {
          promptId: String(frame.metadata.promptId), requiredIntent: String(frame.metadata.requiredIntent),
          imageAvailable: frame.metadata.imageAvailable, attribution: currentAttribution,
          controls: untrustedPrompt.controls, imageReceived: false,
        };
        state = "await_consent";
        return { status: "consent_prompt", untrustedPrompt };
      }
      if (frame.kind === "consent_image") {
        if (state !== "await_consent" || !prompt || !prompt.imageAvailable || prompt.imageReceived ||
            grantedPayload?.purpose !== "captured_evidence" || !isRecord(frame.metadata) ||
            frame.metadata.promptId !== prompt.promptId || frame.payloadBytes > grantedPayload.remaining) return failProtocol();
        consumeGrant(frame.payloadBytes);
        prompt.imageReceived = true;
        return { status: "accepted" };
      }
      if (frame.kind === "consent_action_result") {
        if (!pendingConsentAction || !consentIntentAllowed(activeIndex!, pendingConsentAction.requiredIntent) || prompt ||
            !isRecord(frame.metadata) || frame.payloadBytes !== 0 ||
            frame.metadata.promptId !== pendingConsentAction.promptId ||
            frame.metadata.requiredIntent !== pendingConsentAction.requiredIntent ||
            !["applied", "not_applied", "uncertain"].includes(String(frame.metadata.outcome)) ||
            !(frame.metadata.causeCode === null || isOneOfConsentActionCause(frame.metadata.causeCode)) ||
            ((frame.metadata.outcome === "applied") !== (frame.metadata.causeCode === null)) ||
            (frame.metadata.outcome === "applied" && !pendingConsentAction.authorized)) return failProtocol();
        const result = frame.metadata as unknown as PublicAuditCaptureConsentActionResultMetadataV2;
        pendingConsentAction = null;
        receivedCounts.set("consent", 1);
        counts.set("consent", 1);
        if (result.outcome !== "applied") {
          consentStopped = true;
          incompleteSources.add("consent");
          consentResultCause = result.causeCode;
          forcedIncompleteCause = result.causeCode ?? "capture_observation_incomplete";
        }
        return { status: "consent_action_result", result };
      }
      if (frame.kind === "checkpoint_fact") {
        if (state !== "checkpoint_active" || grantedPayload?.purpose !== "captured_evidence" ||
            !isRecord(frame.metadata) || !SOURCES.includes(frame.metadata.source as Source) ||
            frame.metadata.source === "consent" ||
            !isSafePositiveInteger(frame.metadata.factSequence) || frame.payloadBytes > grantedPayload.remaining) return failProtocol();
        const source = frame.metadata.source as Source;
        const expectedFactSequence = (factSequences.get(source) ?? 0) + 1;
        if (frame.metadata.factSequence !== expectedFactSequence) return failProtocol();
        factSequences.set(source, expectedFactSequence);
        receivedCounts.set(source, receivedCounts.get(source)! + 1);
        const rowAccepted = admission.rowAccepted ?? false;
        if (rowAccepted) counts.set(source, counts.get(source)! + 1);
        else { incompleteSources.add(source); rowLimitOccurred = true; }
        consumeGrant(frame.payloadBytes);
        return rowAccepted
          ? { status: "accepted" }
          : { status: "discarded_row_limit", checkpointIndex: activeIndex!, source, causeCode: "capture_budget_exceeded" };
      }
      if (frame.kind === "checkpoint_complete") {
        const sourceCoverage = frame.metadata.sourceCoverage;
        if (state !== "checkpoint_active" || pendingReserve || grantedPayload || prompt || pendingConsentAction || !isRecord(frame.metadata) ||
            !isRecord(frame.metadata.counts) || !sameCounts(frame.metadata.counts, receivedCounts) ||
            !isSourceCoverage(sourceCoverage) ||
            (frame.metadata.status !== "complete" && frame.metadata.status !== "incomplete") ||
            ((frame.metadata.status === "complete") !== (frame.metadata.causeCode === null))) return failProtocol();
        const incompleteCoverage = SOURCES.filter((source) => sourceCoverage[source].status === "incomplete");
        if ([...incompleteSources].some((source) => sourceCoverage[source].status !== "incomplete") ||
            SOURCES_WITHOUT_COMPLETION_EVIDENCE.some((source) => source === "consent" &&
              isConsentActionCheckpoint(activeIndex!) && receivedCounts.get("consent") === 1
              ? sourceCoverage.consent.status !== (incompleteSources.has("consent") ? "incomplete" : "complete") ||
                sourceCoverage.consent.causeCode !== consentResultCause
              : sourceCoverage[source].status !== "incomplete") ||
            (frame.metadata.status === "complete" && incompleteCoverage.length > 0) ||
            (rowLimitOccurred && incompleteCoverage.length === 0)) return failProtocol();
        for (const source of incompleteCoverage) incompleteSources.add(source);
        if (sourceCoverage.consent.status === "incomplete" && isConsentActionCheckpoint(activeIndex!)) {
          consentStopped = true;
        }
        const rowLimited = rowLimitOccurred;
        checkpointOutcomes.push({
          checkpointIndex: activeIndex!,
          status: rowLimited || forcedIncompleteCause !== null || incompleteCoverage.length > 0 || frame.metadata.status === "incomplete"
            ? "incomplete" : "complete",
          causeCode: rowLimited ? "capture_budget_exceeded" :
            forcedIncompleteCause ?? frame.metadata.causeCode as string | null,
          incompleteSources: [...incompleteSources],
          acceptedCounts: Object.fromEntries(SOURCES.map((source) => [source, counts.get(source)!])) as Record<Source, number>,
        });
        activeIndex = null;
        nextIndex += 1;
        counts.clear();
        receivedCounts.clear();
        for (const source of SOURCES) { counts.set(source, 0); receivedCounts.set(source, 0); }
        factSequences.clear();
        incompleteSources.clear();
        rowLimitOccurred = false;
        forcedIncompleteCause = null;
        consentResultCause = null;
        state = "ready";
        return { status: "accepted" };
      }
      return failProtocol();
    },
    authorizeIncomingHeader(header, encodedHeaderBytes) {
      if (state === "terminal" || state === "aborting" || pendingAdmission || !header ||
          header.protocolVersion !== 2 || !sameIdentity(header.identity, input.identity) ||
          header.sequence !== executorSequence + 1 || !isIncomingHeaderAdmissible(header) ||
          !input.transportBudget.recordFrame("executor_to_worker", header.kind, encodedHeaderBytes)) {
        state = "aborting";
        terminalDisposition = "failed";
        return false;
      }
      const rowAccepted = header.kind === "checkpoint_fact"
        ? input.transportBudget.claimFact(
          header.attribution!, header.metadata.source as Source, header.metadata.factSequence as number,
        )
        : undefined;
      pendingAdmission = { signature: signatureOfHeader(header), encodedHeaderBytes, rowAccepted };
      return true;
    },
    captureCheckpoint(checkpointIndex) {
      if (state !== "ready" || consentStopped || checkpointIndex !== expectedIndex() || checkpointIndex > endIndex) {
        throw new Error("capture_checkpoint_invalid");
      }
      activeIndex = checkpointIndex;
      counts.clear();
      receivedCounts.clear();
      for (const source of SOURCES) { counts.set(source, 0); receivedCounts.set(source, 0); }
      factSequences.clear();
      incompleteSources.clear();
      rowLimitOccurred = false;
      forcedIncompleteCause = null;
      consentResultCause = null;
      state = "checkpoint_active";
      return emit("capture_checkpoint", { checkpointIndex }, attribution());
    },
    grantBudget(granted) {
      if (state !== "await_grant" || !pendingReserve || typeof granted !== "boolean") {
        throw new Error("budget_grant_invalid");
      }
      const reserve = pendingReserve;
      pendingReserve = null;
      if (granted) grantedPayload = { remaining: reserve.byteLength, purpose: reserve.purpose };
      else { state = "aborting"; terminalDisposition = "failed"; }
      const result = emit("budget_grant", {
        requestSequence: reserve.sequence, decision: granted ? "granted" : "rejected",
        causeCode: granted ? null : "capture_budget_exceeded",
      }, reserve.attribution);
      if (granted) state = stateAfterGrant;
      return result;
    },
    decideConsent(decision) {
      if (state !== "await_consent" || !prompt || !isRecord(decision) ||
          (prompt.imageAvailable && !prompt.imageReceived) ||
          !hasExactKeys(decision, ["promptId", "bannerStatus", "intent", "certainty", "controlRef"]) ||
          !isUuid(decision.promptId) || decision.promptId !== prompt.promptId ||
          !["confirmed", "not_found", "ambiguous"].includes(String(decision.bannerStatus)) ||
          !["reject_all", "reject_optional", "accept_all", "withdraw", "none"].includes(String(decision.intent)) ||
          !["confirmed", "uncertain"].includes(String(decision.certainty)) ||
          !(decision.controlRef === null || (typeof decision.controlRef === "string" &&
            /^[A-Za-z0-9._:-]{1,32}$/u.test(decision.controlRef)))) {
        throw new Error("consent_decision_invalid");
      }
      const resolved = decision.bannerStatus === "confirmed" && decision.certainty === "confirmed" &&
        prompt.imageAvailable && prompt.imageReceived &&
        decision.intent === prompt.requiredIntent && decision.controlRef !== null &&
        prompt.controls.some((control) => control.controlRef === decision.controlRef && control.visible && control.enabled);
      if (consentIntentAllowed(activeIndex!, prompt.requiredIntent)) {
        pendingConsentAction = {
          promptId: prompt.promptId,
          requiredIntent: prompt.requiredIntent as "reject_all" | "reject_optional" | "accept_all" | "withdraw",
          authorized: resolved,
        };
      }
      const result = emit("consent_decision", {
        promptId: decision.promptId,
        bannerStatus: resolved ? decision.bannerStatus : "ambiguous",
        intent: resolved ? decision.intent : "none",
        certainty: resolved ? decision.certainty : "uncertain",
        controlRef: resolved ? decision.controlRef : null,
      }, prompt.attribution);
      if (!resolved) {
        consentStopped = true;
        incompleteSources.add("consent");
        forcedIncompleteCause = "capture_observation_incomplete";
      }
      prompt = null;
      state = "checkpoint_active";
      return result;
    },
    close() {
      if (state !== "ready" || (!consentStopped && nextIndex <= endIndex)) throw new Error("capture_close_invalid");
      state = "closing";
      return emit("close", {});
    },
    abort(causeCode = "capture_protocol_failed") {
      if (state === "terminal" || state === "aborting") return failProtocol();
      state = "aborting";
      terminalDisposition = "aborted";
      return emit("abort", { causeCode });
    },
    completeProcess(result) {
      if (state === "terminal") return "failed";
      const completedState = state;
      state = "terminal";
      if (!result.eofAtFrameBoundary || !result.cleanupConfirmed) return "failed";
      if (completedState === "await_exit" && closedReceived && result.exitCode === 0) return "succeeded";
      if (completedState === "aborting" && terminalDisposition === "aborted") return "aborted";
      return "failed";
    },
    checkpointOutcomes() {
      return checkpointOutcomes.map((outcome) => ({
        ...outcome,
        incompleteSources: [...outcome.incompleteSources],
        acceptedCounts: { ...outcome.acceptedCounts },
      }));
    },
  };

  function consumeGrant(byteLength: number): void {
    const grant = grantedPayload;
    if (grant === null) return failProtocol();
    if (byteLength > grant.remaining) return failProtocol();
    grant.remaining -= byteLength;
    grantedPayload = null;
  }
}

function sameCounts(actual: Record<string, unknown>, expected: Map<Source, number>): boolean {
  return Object.keys(actual).length === SOURCES.length && SOURCES.every((source) => actual[source] === expected.get(source));
}
function isSourceCoverage(
  value: unknown,
): value is Record<Source, { status: "complete" | "incomplete"; causeCode: string | null }> {
  if (!isRecord(value) || Object.keys(value).length !== SOURCES.length ||
      !SOURCES.every((source) => Object.hasOwn(value, source))) return false;
  return SOURCES.every((source) => {
    const coverage = value[source];
    if (!isRecord(coverage) || Object.keys(coverage).length !== 2 ||
        !Object.hasOwn(coverage, "status") || !Object.hasOwn(coverage, "causeCode") ||
        (coverage.status !== "complete" && coverage.status !== "incomplete")) return false;
    if (coverage.status === "complete") return coverage.causeCode === null;
    return typeof coverage.causeCode === "string" && (
      [
        "capture_observation_incomplete", "capture_timeout", "capture_protocol_failed", "capture_budget_exceeded",
        "dns_metadata_unavailable", "dns_observation_limit_exceeded", "dns_resolution_blocked",
        "tls_metadata_unavailable", "tls_validation_failed", "http_metadata_unavailable",
        "redirect_metadata_inconsistent", "headers_metadata_unavailable", "required_evidence_missing",
        "observer_result_invalid", "capture_cleanup_failed",
      ].includes(coverage.causeCode) ||
      (PUBLIC_AUDIT_CAPTURE_CONSENT_ACTION_CAUSES_V2 as readonly string[]).includes(coverage.causeCode)
    );
  });
}
function parseConsentPromptPayload(
  payload: Uint8Array,
  metadata: Record<string, unknown>,
): PublicAuditCaptureUntrustedConsentPromptV1 | null {
  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(payload);
    const value: unknown = JSON.parse(text);
    if (!isRecord(value) || !hasExactKeys(value, ["schemaVersion", "controls"]) ||
        value.schemaVersion !== "public-audit-consent-prompt-v1" || !Array.isArray(value.controls) ||
        value.controls.length > 16 || value.controls.length !== metadata.controlCount ||
        !isUuid(metadata.promptId) || !isSafePositiveInteger(metadata.width) ||
        !isSafePositiveInteger(metadata.height) ||
      typeof metadata.imageAvailable !== "boolean" ||
        !["reject_all", "reject_optional", "accept_all", "withdraw"].includes(String(metadata.requiredIntent))) return null;
    const controlRefs = new Set<string>();
    let totalNameBytes = 0;
    const controls: PublicAuditCaptureUntrustedConsentPromptV1["controls"][number][] = [];
    for (const rawControl of value.controls) {
      if (!isRecord(rawControl) || !hasExactKeys(rawControl, ["controlRef", "role", "name", "visible", "enabled"]) ||
          typeof rawControl.controlRef !== "string" || !/^[A-Za-z0-9._:-]{1,32}$/u.test(rawControl.controlRef) ||
          controlRefs.has(rawControl.controlRef) ||
          !["button", "link", "checkbox", "switch", "radio"].includes(String(rawControl.role)) ||
          typeof rawControl.name !== "string" || rawControl.visible !== true || typeof rawControl.enabled !== "boolean") return null;
      const nameBytes = Buffer.byteLength(rawControl.name, "utf8");
      if (nameBytes > 128 || rawControl.name !== rawControl.name.trim().replace(/\s+/gu, " ") ||
          rawControl.name.normalize("NFC") !== rawControl.name || hasControlCharacter(rawControl.name) ||
          containsSensitiveControlName(rawControl.name)) return null;
      totalNameBytes += nameBytes;
      if (totalNameBytes > 2_048) return null;
      controlRefs.add(rawControl.controlRef);
      controls.push({
        controlRef: rawControl.controlRef,
        role: rawControl.role as PublicAuditCaptureUntrustedConsentPromptV1["controls"][number]["role"],
        name: rawControl.name,
        visible: true,
        enabled: rawControl.enabled,
      });
    }
    return {
      schemaVersion: "public-audit-consent-prompt-v1",
      promptId: metadata.promptId,
      requiredIntent: metadata.requiredIntent as PublicAuditCaptureUntrustedConsentPromptV1["requiredIntent"],
      imageAvailable: metadata.imageAvailable,
      width: metadata.width,
      height: metadata.height,
      controls,
    };
  } catch {
    return null;
  }
}
function consentIntentAllowed(checkpointIndex: number, requiredIntent: string): boolean {
  if (checkpointIndex === 0) return requiredIntent === "reject_all" || requiredIntent === "reject_optional";
  if (checkpointIndex === 2) return requiredIntent === "accept_all";
  if (checkpointIndex === 4) return requiredIntent === "withdraw";
  return false;
}
function isConsentActionCheckpoint(checkpointIndex: number): boolean {
  return checkpointIndex === 0 || checkpointIndex === 2 || checkpointIndex === 4;
}
function hasControlCharacter(value: string): boolean {
  return /[\p{Cc}\u200b-\u200f\u202a-\u202e\u2060-\u206f]/u.test(value);
}
function containsSensitiveControlName(value: string): boolean {
  return /(?:https?:\/\/|www\.)/iu.test(value) ||
    containsEmailLikeSequence(value) ||
    /\b(?:\d{1,3}\.){3}\d{1,3}\b/u.test(value) ||
    /\b(?:bearer|api[_ -]?key|access[_ -]?token|refresh[_ -]?token)\b/iu.test(value) ||
    containsPhoneLikeSequence(value) ||
    /\b(?:customer|user|account holder)\s*:/iu.test(value) ||
    /\b(?:your current|current account|welcome back|logged in as)\b/iu.test(value);
}
function containsEmailLikeSequence(value: string): boolean {
  let localPartActive = false;
  let domainActive = false;
  let domainLength = 0;
  let topLevelDomainLetterCount = 0;
  let topLevelDomainSuffixActive = false;

  for (const character of value) {
    if (character === "@") {
      domainActive = localPartActive;
      domainLength = 0;
      topLevelDomainLetterCount = 0;
      topLevelDomainSuffixActive = false;
      localPartActive = false;
      continue;
    }

    localPartActive = EMAIL_LOCAL_CHARACTER_V2.test(character);
    if (!domainActive) continue;
    if (!EMAIL_DOMAIN_CHARACTER_V2.test(character)) {
      domainActive = false;
      continue;
    }

    if (character === ".") {
      topLevelDomainSuffixActive = domainLength > 0;
      topLevelDomainLetterCount = 0;
    } else if (topLevelDomainSuffixActive && EMAIL_TLD_CHARACTER_V2.test(character)) {
      topLevelDomainLetterCount += 1;
      if (topLevelDomainLetterCount >= 2) return true;
    } else if (topLevelDomainSuffixActive) {
      topLevelDomainSuffixActive = false;
      topLevelDomainLetterCount = 0;
    }
    domainLength += 1;
  }
  return false;
}
function containsPhoneLikeSequence(value: string): boolean {
  let firstDigitIndex = -1;
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    const isDigit = code >= 48 && code <= 57;
    if (isDigit) {
      if (firstDigitIndex < 0) firstDigitIndex = index;
      else if (index - firstDigitIndex >= 6) return true;
      continue;
    }
    const isPhoneSeparator = code === 32 || code === 40 || code === 41 || code === 46 || code === 45;
    if (!isPhoneSeparator) firstDigitIndex = -1;
  }
  return false;
}
function headerFromFrame(frame: PublicAuditCaptureFrameV2): PublicAuditCaptureFrameHeaderV2 {
  return {
    protocolVersion: frame.protocolVersion,
    kind: frame.kind,
    sequence: frame.sequence,
    payloadBytes: frame.payloadBytes,
    identity: frame.identity,
    attribution: frame.attribution,
    metadata: frame.metadata,
  };
}
function signatureOfHeader(header: PublicAuditCaptureFrameHeaderV2): string {
  return JSON.stringify(header);
}
function sameIdentity(left: PublicAuditCaptureFrameIdentityV2, right: PublicAuditCaptureFrameIdentityV2): boolean {
  return Boolean(left && left.analysisId === right.analysisId && left.runId === right.runId && left.requestId === right.requestId);
}
function sameAttribution(
  left: PublicAuditCaptureFrameAttributionV2 | null | undefined,
  right: PublicAuditCaptureFrameAttributionV2 | null | undefined,
): boolean {
  return Boolean(left && right && left.branch === right.branch && left.phase === right.phase && left.checkpoint === right.checkpoint);
}
function isOneOfConsentActionCause(value: unknown): value is PublicAuditCaptureConsentActionCauseV2 {
  return typeof value === "string" &&
    (PUBLIC_AUDIT_CAPTURE_CONSENT_ACTION_CAUSES_V2 as readonly string[]).includes(value);
}
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function hasExactKeys(value: Record<string, unknown>, expected: readonly string[]): boolean {
  const actual = Object.keys(value);
  return actual.length === expected.length && expected.every((key) => Object.hasOwn(value, key));
}
function isUuid(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu.test(value);
}
function isSafePositiveInteger(value: unknown): value is number {
  return Number.isSafeInteger(value) && Number(value) > 0;
}
function fail(): never { throw new Error("capture_protocol_failed"); }
