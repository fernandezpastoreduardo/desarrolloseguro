import {
  PUBLIC_AUDIT_CAPTURE_PHASES_V1,
  type PublicAuditCaptureControlV1,
  type PublicAuditCapturePhaseFactsV1,
  type PublicAuditCaptureTlsEvidenceV1,
  type PublicAuditCaptureTlsFactV1,
  type PublicAuditCaptureDeterministicFactsV1,
} from "./public-audit-capture-deterministic-observations-contract-v1.js";

function timelineIndex(phase: string, checkpoint: string): number {
  const phaseIndex = PUBLIC_AUDIT_CAPTURE_PHASES_V1.indexOf(phase as (typeof PUBLIC_AUDIT_CAPTURE_PHASES_V1)[number]);
  const checkpointIndex = checkpoint === "initial" ? 0 : checkpoint === "after_action" ? 1 : 2;
  return phaseIndex * 3 + checkpointIndex;
}

function getTlsFactForEvent(
  event: PublicAuditCapturePhaseFactsV1["events"][number],
  phase: PublicAuditCapturePhaseFactsV1,
  facts: PublicAuditCaptureDeterministicFactsV1,
): PublicAuditCaptureTlsFactV1 | undefined {
  if (event.connectionSequence === null) return undefined;
  const eventTime = timelineIndex(phase.phase, event.checkpoint);
  return facts.tlsConnections.find((tls) =>
    tls.connectionSequence === event.connectionSequence
    && tls.hostname === event.hostname
    && tls.branch === event.branch
    && timelineIndex(tls.observedPhase, tls.checkpoint) <= eventTime);
}

export function projectPublicAuditCaptureTlsV1(
  phase: PublicAuditCapturePhaseFactsV1,
  facts: PublicAuditCaptureDeterministicFactsV1,
): PublicAuditCaptureControlV1 {
  const tlsEvents = phase.events.filter((event) => event.scheme === "https");
  const observedPhaseFacts = facts.tlsConnections.filter((tls) => tls.observedPhase === phase.phase);
  const invalidFacts = observedPhaseFacts.some((tls) =>
    !tlsEvents.some((event) => event.branch === tls.branch && event.connectionSequence === tls.connectionSequence && event.hostname === tls.hostname));
  if (invalidFacts) {
    return { controlId: "DS-TLS-01", status: "failed", evidence: { connections: [] }, causeCode: "observer_result_invalid", missingFields: [] };
  }
  const selectedFacts: PublicAuditCaptureTlsFactV1[] = [];
  const seen = new Set<string>();
  const missingFields: string[] = [];

  for (const event of tlsEvents) {
    const tls = getTlsFactForEvent(event, phase, facts);
    if (!tls) {
      missingFields.push(`events[sequence=${event.sequence}].tlsConnection`);
      continue;
    }
    const key = `${tls.branch}\u0000${tls.connectionSequence}\u0000${tls.hostname}`;
    if (!seen.has(key)) {
      seen.add(key);
      selectedFacts.push({ ...tls });
    }
    if (tls.protocol === null) missingFields.push(`tlsConnections[connectionSequence=${tls.connectionSequence},hostname=${tls.hostname}].protocol`);
    if (tls.certificate === "unknown") missingFields.push(`tlsConnections[connectionSequence=${tls.connectionSequence},hostname=${tls.hostname}].certificate`);
    if (tls.hostnameMatch === "unknown") missingFields.push(`tlsConnections[connectionSequence=${tls.connectionSequence},hostname=${tls.hostname}].hostnameMatch`);
  }

  const evidence: PublicAuditCaptureTlsEvidenceV1 = { connections: selectedFacts };
  if (phase.sources.tls === "incomplete") {
    return { controlId: "DS-TLS-01", status: "unknown", evidence, causeCode: phase.causes.tls, missingFields: [] };
  }
  if (phase.events.some((event) => event.responsePhase !== null && event.responsePhase !== event.phaseAtStart)) {
    return { controlId: "DS-TLS-01", status: "unknown", evidence, causeCode: "capture_observation_incomplete", missingFields: [] };
  }
  if (missingFields.length > 0) {
    return {
      controlId: "DS-TLS-01",
      status: "unknown",
      evidence,
      causeCode: "required_evidence_missing",
      missingFields: missingFields.sort((left, right) => left.localeCompare(right, "en")),
    };
  }
  return { controlId: "DS-TLS-01", status: "observed", evidence, causeCode: null, missingFields: [] };
}
