import {
  PUBLIC_AUDIT_CAPTURE_CONTROL_IDS_V1,
  PUBLIC_AUDIT_CAPTURE_EXPECTED_CHECKPOINTS_V1,
  PUBLIC_AUDIT_CAPTURE_PHASES_V1,
  type PublicAuditCaptureCaptureCauseV1,
  type PublicAuditCaptureCauseCodeV1,
  type PublicAuditCaptureControlV1,
  type PublicAuditCaptureDeterministicFactsV1,
  type PublicAuditCaptureDeterministicObservationsV1,
  type PublicAuditCaptureObservedControlV1,
  type PublicAuditCapturePhaseFactsV1,
  type PublicAuditCapturePhaseOutputV1,
} from "./public-audit-capture-deterministic-observations-contract-v1.js";
import { validatePublicAuditCaptureDeterministicFactsV1 } from "./public-audit-capture-deterministic-facts-validator-v1.js";
import { projectPublicAuditCaptureDnsV1 } from "./public-audit-capture-deterministic-dns-projector-v1.js";
import { projectPublicAuditCaptureHeadersV1 } from "./public-audit-capture-deterministic-headers-projector-v1.js";
import { projectPublicAuditCaptureHttpV1 } from "./public-audit-capture-deterministic-http-projector-v1.js";
import { projectPublicAuditCaptureTlsV1 } from "./public-audit-capture-deterministic-tls-projector-v1.js";

export type {
  PublicAuditCaptureCheckpointFactV1,
  PublicAuditCaptureCheckpointV1,
  PublicAuditCaptureBranchV1,
  PublicAuditCaptureDeterministicFactsV1,
  PublicAuditCaptureDeterministicObservationsV1,
  PublicAuditCaptureDnsFactV1,
  PublicAuditCaptureNetworkFactV1,
  PublicAuditCapturePhaseFactsV1,
  PublicAuditCapturePhaseV1,
  PublicAuditCaptureTlsFactV1,
} from "./public-audit-capture-deterministic-observations-contract-v1.js";

function checkpointRows(phase: PublicAuditCapturePhaseFactsV1, rootCause: PublicAuditCaptureCaptureCauseV1 | null) {
  const expected = PUBLIC_AUDIT_CAPTURE_EXPECTED_CHECKPOINTS_V1[phase.phase];
  const missing = [] as Array<{ phase: PublicAuditCapturePhaseFactsV1["phase"]; checkpoint: (typeof expected)[number] }>;
  const rows = expected.map((checkpoint) => {
    const observations = phase.checkpoints.filter((row) => row.checkpoint === checkpoint);
    const requiredBranches = phase.phase === "before_consent" ? 2 : 1;
    const complete = observations.length === requiredBranches && observations.every((row) => row.status === "complete");
    const observedCause = observations.find((row) => row.status === "incomplete")?.causeCode;
    const observedAt = complete ? latestObservedAt(observations.map((row) => row.observedAt)) : null;
    if (!complete) missing.push({ phase: phase.phase, checkpoint });
    return {
      checkpoint,
      status: complete ? "observed" as const : "unknown" as const,
      observedAt,
      causeCode: complete ? null : observedCause ?? rootCause ?? "capture_observation_incomplete",
    };
  });
  return { rows, missing };
}

function projectControls(
  phase: PublicAuditCapturePhaseFactsV1,
  phases: PublicAuditCapturePhaseFactsV1[],
  facts: PublicAuditCaptureDeterministicFactsV1,
  hasCheckpointGap: boolean,
  rootCause: PublicAuditCaptureCaptureCauseV1 | null,
): PublicAuditCaptureObservedControlV1[] {
  const byId = new Map([
    ["DS-DNS-01", projectPublicAuditCaptureDnsV1(phase)],
    ["DS-TLS-01", projectPublicAuditCaptureTlsV1(phase, facts)],
    ["DS-HTTP-01", projectPublicAuditCaptureHttpV1(phase, phases, facts.requestedHostname)],
    ["DS-HDR-01", projectPublicAuditCaptureHeadersV1(phase)],
  ]);
  const phaseObservedAt = latestObservedAt(phase.checkpoints.map((row) => row.observedAt));
  return PUBLIC_AUDIT_CAPTURE_CONTROL_IDS_V1.map((controlId) => {
    const control = byId.get(controlId)!;
    const projected: PublicAuditCaptureControlV1 = !hasCheckpointGap || control.status !== "observed"
      ? control
      : { ...control, status: "unknown", causeCode: rootCause ?? "capture_observation_incomplete" };
    return { ...projected, observedAt: projected.status === "observed" ? phaseObservedAt : null };
  });
}

function latestObservedAt(values: readonly (string | null)[]): string | null {
  if (values.length === 0 || values.some((value) => value === null)) return null;
  return values.reduce((latest, value) => Date.parse(value!) > Date.parse(latest!) ? value! : latest!, values[0]!);
}

function uniqueCauseCodes(phases: PublicAuditCapturePhaseOutputV1[], rootCause: PublicAuditCaptureCaptureCauseV1 | null): PublicAuditCaptureCauseCodeV1[] {
  const causes = new Set<PublicAuditCaptureCauseCodeV1>();
  for (const phase of phases) {
    for (const checkpoint of phase.checkpoints) if (checkpoint.causeCode) causes.add(checkpoint.causeCode);
    for (const control of phase.controls) if (control.causeCode) causes.add(control.causeCode);
  }
  if (rootCause) causes.add(rootCause);
  return [...causes];
}

export function projectPublicAuditCaptureDeterministicObservationsV1(
  input: unknown,
): PublicAuditCaptureDeterministicObservationsV1 {
  validatePublicAuditCaptureDeterministicFactsV1(input);
  const facts = input as PublicAuditCaptureDeterministicFactsV1;
  const missingCheckpoints: Array<{ phase: PublicAuditCapturePhaseFactsV1["phase"]; checkpoint: "initial" | "after_action" | "after_reload" }> = [];
  const phases = facts.phases.map((phase) => {
    const checkpointCoverage = checkpointRows(phase, facts.captureCauseCode);
    missingCheckpoints.push(...checkpointCoverage.missing);
    return {
      phase: phase.phase,
      checkpoints: checkpointCoverage.rows,
      controls: projectControls(phase, facts.phases, facts, checkpointCoverage.missing.length > 0, facts.captureCauseCode),
    };
  });
  const incompletePhases = facts.captureComplete
    ? phases.filter(({ controls, checkpoints }) => checkpoints.some(({ status }) => status !== "observed") || controls.some(({ status }) => status !== "observed")).map(({ phase }) => phase)
    : [...PUBLIC_AUDIT_CAPTURE_PHASES_V1];
  const causeCodes = uniqueCauseCodes(phases, facts.captureCauseCode);
  return {
    policyVersion: "public-audit-capture-deterministic-observations-v1",
    requestId: facts.requestId,
    requestedHostname: facts.requestedHostname,
    phases,
    coverage: {
      complete: facts.captureComplete && incompletePhases.length === 0 && missingCheckpoints.length === 0,
      incompletePhases,
      missingCheckpoints,
      causeCodes,
    },
  };
}
