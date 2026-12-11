import {
  parsePublicAuditCaptureDeterministicFactsV2,
  type PublicAuditCaptureCaptureCauseV2,
  type PublicAuditCaptureDeterministicFactsV2,
  type PublicAuditCapturePhaseFactsV2,
} from "@desarrolloseguro/core";
import {
  aggregatePublicAuditCaptureSessionBranchResultsV1,
  validatePublicAuditCaptureSessionBranchResultV1,
} from "./public-audit-capture-session-facts-v1.js";

export type PublicAuditCaptureSessionResultV2 = {
  contractVersion: 2;
  analysisId: string;
  runId: string;
  requestId: string;
  requestedHostname: string;
  deterministicFacts: PublicAuditCaptureDeterministicFactsV2;
  captureComplete: boolean;
  captureCauseCode: PublicAuditCaptureCaptureCauseV2 | null;
};

const BRANCH_PHASES = {
  reject: ["before_consent", "rejected"],
  accept_withdraw: ["before_consent", "accepted", "after_withdrawal"],
} as const;

/** Projects the ordered V1 branch boundary to Core FactsV2 without losing branch-local provenance. */
export function aggregatePublicAuditCaptureSessionBranchResultsV2(
  input: readonly unknown[],
): PublicAuditCaptureSessionResultV2 {
  try {
    if (!Array.isArray(input) || input.length !== 2) invalid();
    const reject = input[0];
    const acceptWithdraw = input[1];
    validatePublicAuditCaptureSessionBranchResultV1(reject);
    validatePublicAuditCaptureSessionBranchResultV1(acceptWithdraw);
    if (reject.branch !== "reject" || acceptWithdraw.branch !== "accept_withdraw") invalid();
    for (const branch of [reject, acceptWithdraw]) {
      const allowedPhases: readonly string[] = BRANCH_PHASES[branch.branch];
      if (branch.deterministicFacts.tlsConnections.some((tls) => !allowedPhases.includes(tls.observedPhase))) invalid();
    }

    // This is the compatibility boundary for cross-branch identity, quota, and terminal state.
    const terminal = aggregatePublicAuditCaptureSessionBranchResultsV1(input);
    const branches = [reject, acceptWithdraw].map((branch) => ({
      branch: branch.branch,
      phases: BRANCH_PHASES[branch.branch].map((phaseName) => {
        const source = branch.deterministicFacts.phases.find(({ phase }) => phase === phaseName);
        if (!source) invalid();
        const checkpoints = source.checkpoints.map((checkpoint) => ({
          checkpoint: checkpoint.checkpoint,
          status: checkpoint.status,
          observedAt: checkpoint.observedAt,
          causeCode: checkpoint.causeCode,
          sourceCauses: { ...source.causes },
        }));
        const checkpointTime = (phase: string, checkpoint: string): string => {
          if (phase !== phaseName) invalid();
          const row = checkpoints.find((candidate) => candidate.checkpoint === checkpoint);
          if (!row?.observedAt) invalid();
          return row.observedAt;
        };
        return {
          phase: source.phase,
          checkpoints,
          sources: { ...source.sources },
          causes: { ...source.causes },
          events: source.events.map((event) => ({
            ...event,
            observedAt: checkpointTime(event.phaseAtStart, event.checkpoint),
          })),
          dnsResolutions: source.dnsResolutions.map((dns) => ({
            ...dns,
            observedAt: checkpointTime(source.phase, dns.checkpoint),
          })),
          tlsConnections: branch.deterministicFacts.tlsConnections
            .filter((tls) => tls.observedPhase === phaseName)
            .map((tls) => ({ ...tls, observedAt: checkpointTime(tls.observedPhase, tls.checkpoint) })),
        } satisfies PublicAuditCapturePhaseFactsV2;
      }),
    }));

    const deterministicFacts = parsePublicAuditCaptureDeterministicFactsV2({
      contractVersion: 2,
      analysisId: terminal.analysisId,
      runId: terminal.runId,
      requestId: terminal.requestId,
      requestedHostname: terminal.requestedHostname,
      captureComplete: terminal.captureComplete,
      captureCauseCode: terminal.captureCauseCode,
      branches,
    });
    return {
      contractVersion: 2,
      analysisId: terminal.analysisId,
      runId: terminal.runId,
      requestId: terminal.requestId,
      requestedHostname: terminal.requestedHostname,
      deterministicFacts,
      captureComplete: terminal.captureComplete,
      captureCauseCode: terminal.captureCauseCode,
    };
  } catch {
    throw new Error("public_audit_capture_session_facts_v2_invalid");
  }
}

function invalid(): never {
  throw new Error("public_audit_capture_session_facts_v2_invalid");
}
