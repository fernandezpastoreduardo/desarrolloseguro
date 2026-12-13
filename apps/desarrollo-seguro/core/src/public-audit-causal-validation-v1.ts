import {
  PUBLIC_AUDIT_FACT_GROUPING_VERSION_V1,
  type PublicAuditFactGroupV2,
} from "./public-audit-fact-groups-v2.js";
import { getPublicAuditCausalRuleRefsV1 } from "./public-audit-causal-rule-catalog-v1.js";
import type { PublicAuditFindingV1 } from "./public-audit-findings-v1.js";
import type { PublicAuditCausalGroupValidationContextV2 } from "./public-audit-published-report-v2.js";

const REQUESTED_URL_UNAVAILABLE_404 = "requested_url_unavailable_404_v1";

export type PublicAuditCausalValidationV1 = {
  causalRuleRefs: readonly string[];
  validateCausalGroup(
    group: PublicAuditFactGroupV2,
    context: PublicAuditCausalGroupValidationContextV2,
  ): boolean;
};

/** Supplies the trusted Core rule catalog and evidence validator to Worker/Persistence. */
export function createPublicAuditCausalValidationV1(): PublicAuditCausalValidationV1 {
  return Object.freeze({
    causalRuleRefs: getPublicAuditCausalRuleRefsV1(PUBLIC_AUDIT_FACT_GROUPING_VERSION_V1),
    validateCausalGroup: validatePublicAuditCausalGroupV1,
  });
}

/** Verifies that an accredited 404 finding references the requested document's initial response. */
export function validatePublicAuditCausalGroupV1(
  group: PublicAuditFactGroupV2,
  context: PublicAuditCausalGroupValidationContextV2,
): boolean {
  try {
    if (!isRecord(group) || !Array.isArray(group.findingIds) || !Array.isArray(group.evidenceRefs) ||
        group.causalRuleRef !== REQUESTED_URL_UNAVAILABLE_404 || !isRecord(context) ||
        !Array.isArray(context.findings) || !Array.isArray(context.evidence) || !isRecord(context.run) ||
        typeof context.run.hostname !== "string" || !isRecord(context.run.deterministicMeasurements) ||
        !Array.isArray(context.run.deterministicMeasurements.evidence)) return false;

    const findings = group.findingIds.map((findingId) =>
      context.findings.find((finding) => finding.findingId === findingId));
    if (findings.some((finding) => finding === undefined)) return false;
    const accredited = findings.filter((finding): finding is PublicAuditFindingV1 =>
      finding?.status === "accredited");
    if (accredited.length === 0 || accredited.some((finding) =>
      finding.classification !== "technical" || finding.certainty !== "confirmed" ||
      finding.phase !== "before_consent")) return false;

    const publishedEvidence = new Map(context.evidence.map((evidence) => [evidence.evidenceRef, evidence]));
    const measuredEvidence = new Map(context.run.deterministicMeasurements.evidence.map((evidence) =>
      [evidence.evidenceRef, evidence]));
    return accredited.every((finding) => finding.evidenceRefs.some((evidenceRef) =>
      group.evidenceRefs.includes(evidenceRef) &&
      isRequestedUrlNotFoundEvidence(publishedEvidence.get(evidenceRef), measuredEvidence.get(evidenceRef),
        context.run.hostname)));
  } catch {
    return false;
  }
}

function isRequestedUrlNotFoundEvidence(
  published: unknown,
  measured: unknown,
  requestedHostname: string,
): boolean {
  return isRecord(published) && published.type === "network" && published.phase === "before_consent" &&
    published.hostname === requestedHostname && published.resourceType === "document" &&
    published.outcome === "completed" && published.statusCode === 404 &&
    isRecord(measured) && measured.kind === "http" && measured.phase === "before_consent" &&
    measured.branch === "reject" && measured.checkpoint === "initial" &&
    measured.hostname === requestedHostname && measured.transition === "initial" &&
    measured.documentSequence === 1 && measured.requestSequence === 1 && measured.resourceType === "document" &&
    measured.responseOutcome === "completed" && measured.statusCode === 404;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
