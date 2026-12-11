import type {
  PublicAuditCaptureControlV1,
  PublicAuditCaptureDnsEvidenceV1,
  PublicAuditCapturePhaseFactsV1,
} from "./public-audit-capture-deterministic-observations-contract-v1.js";

export function projectPublicAuditCaptureDnsV1(phase: PublicAuditCapturePhaseFactsV1): PublicAuditCaptureControlV1 {
  const resolutions = phase.dnsResolutions.map((fact) => ({ ...fact }));
  const observedHosts = new Map(phase.events.map((event) => [`${event.branch}\u0000${event.hostname}`, { branch: event.branch, hostname: event.hostname }]));
  const resolvedHosts = new Set(resolutions.map((fact) => `${fact.branch}\u0000${fact.hostname}`));
  const unresolvedDestinations = [...observedHosts.entries()]
    .filter(([key]) => !resolvedHosts.has(key))
    .map(([, destination]) => destination)
    .sort((left, right) => left.hostname < right.hostname ? -1 : left.hostname > right.hostname ? 1 : left.branch < right.branch ? -1 : left.branch > right.branch ? 1 : 0)
    .map(({ branch, hostname }) => ({ branch, hostname, causeCode: "dns_metadata_unavailable" as const }));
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
