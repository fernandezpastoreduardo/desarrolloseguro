import type {
  PublicAuditCaptureControlV1,
  PublicAuditCaptureHeadersEvidenceV1,
  PublicAuditCapturePhaseFactsV1,
} from "./public-audit-capture-deterministic-observations-contract-v1.js";

export function projectPublicAuditCaptureHeadersV1(phase: PublicAuditCapturePhaseFactsV1): PublicAuditCaptureControlV1 {
  const documentEvents = phase.events.filter((event) => event.isMainDocument);
  const valid = documentEvents.filter((event) => event.scheme === "https" && event.statusCode !== null && event.securityHeaders !== null);
  const evidence: PublicAuditCaptureHeadersEvidenceV1 = {
    documentResponses: valid.map((event) => ({
      documentSequence: event.documentSequence!,
      requestSequence: event.sequence,
      hostname: event.hostname,
      scheme: "https",
      statusCode: event.statusCode!,
      ...event.securityHeaders!,
    })),
  };
  const sourceCause = phase.sources.headers === "incomplete" ? phase.causes.headers
    : phase.sources.network === "incomplete" ? phase.causes.network
      : null;
  if (sourceCause) {
    return { controlId: "DS-HDR-01", status: "unknown", evidence, causeCode: sourceCause, missingFields: [] };
  }
  const missing = documentEvents.filter((event) => event.scheme !== "https" || event.statusCode === null || event.securityHeaders === null)
    .map((event) => `events[sequence=${event.sequence}].securityHeaders`);
  if (missing.length > 0) {
    return {
      controlId: "DS-HDR-01",
      status: "unknown",
      evidence,
      causeCode: "required_evidence_missing",
      missingFields: missing.sort((left, right) => left.localeCompare(right, "en")),
    };
  }
  if (phase.events.some((event) => event.responsePhase !== null && event.responsePhase !== event.phaseAtStart)) {
    return { controlId: "DS-HDR-01", status: "unknown", evidence, causeCode: "capture_observation_incomplete", missingFields: [] };
  }
  return { controlId: "DS-HDR-01", status: "observed", evidence, causeCode: null, missingFields: [] };
}
