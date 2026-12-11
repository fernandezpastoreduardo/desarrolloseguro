import type {
  PublicAuditCaptureControlV1,
  PublicAuditCaptureDnsEvidenceV1,
  PublicAuditCapturePhaseFactsV1,
} from "./public-audit-capture-deterministic-observations-contract-v1.js";

export function projectPublicAuditCaptureDnsV1(phase: PublicAuditCapturePhaseFactsV1): PublicAuditCaptureControlV1 {
  const resolutions = phase.dnsResolutions.map((fact) => ({ ...fact }));
  const observedHosts = new Set(phase.events.map((event) => event.hostname));
  const resolvedHosts = new Set(resolutions.map((fact) => fact.hostname));
  const unresolvedDestinations = [...observedHosts]
    .filter((hostname) => !resolvedHosts.has(hostname))
    .sort((left, right) => left.localeCompare(right, "en"))
    .map((hostname) => ({ hostname, causeCode: "dns_metadata_unavailable" as const }));
  const evidence: PublicAuditCaptureDnsEvidenceV1 = { resolutions, unresolvedDestinations };

  if (phase.sources.dns === "incomplete") {
    return {
      controlId: "DS-DNS-01",
      status: "unknown",
      evidence,
      causeCode: phase.causes.dns,
      missingFields: [],
    };
  }
  if (unresolvedDestinations.length > 0) {
    return {
      controlId: "DS-DNS-01",
      status: "unknown",
      evidence,
      causeCode: "dns_metadata_unavailable",
      missingFields: unresolvedDestinations.map(({ hostname }) => `dnsResolutions[hostname=${hostname}]`),
    };
  }
  return {
    controlId: "DS-DNS-01",
    status: "observed",
    evidence,
    causeCode: null,
    missingFields: [],
  };
}
