import {
  PUBLIC_AUDIT_FACT_GROUPING_VERSION_V1,
  type PublicAuditFactGroupV2,
} from "./public-audit-fact-groups-v2.js";
import { getPublicAuditCausalRuleRefsV1 } from "./public-audit-causal-rule-catalog-v1.js";
import type { PublicAuditFindingV1 } from "./public-audit-findings-v1.js";
import type { PublicAuditCausalGroupValidationContextV2 } from "./public-audit-published-report-v2.js";
import { evaluateRequestedUrlFinalHttp404V1 } from "./public-audit-requested-url-404-v1.js";
import {
  PUBLIC_AUDIT_DNS_NON_PUBLIC_FINDING_CODE_V1,
  PUBLIC_AUDIT_DNS_NON_PUBLIC_RULE_V1,
  evaluatePublicAuditDnsNonPublicFindingV1,
} from "./public-audit-dns-non-public-v1.js";
import {
  PUBLIC_AUDIT_HTTP_SERVER_ERROR_FINDING_CODE_V1,
  PUBLIC_AUDIT_HTTP_SERVER_ERROR_RULE_V1,
  evaluatePublicAuditHttpServerErrorFindingV1,
} from "./public-audit-http-server-error-v1.js";
import {
  PUBLIC_AUDIT_SECURITY_HEADER_FINDING_CODES_V1,
  PUBLIC_AUDIT_SECURITY_HEADER_RULE_V1,
  evaluatePublicAuditSecurityHeaderFindingV1,
} from "./public-audit-security-headers-v1.js";
import {
  PUBLIC_AUDIT_TLS_OBSOLETE_PROTOCOLS_FINDING_CODE_V1,
  PUBLIC_AUDIT_TLS_OBSOLETE_PROTOCOLS_RULE_V1,
  evaluatePublicAuditTlsObsoleteProtocolsFindingV1,
} from "./public-audit-tls-obsolete-protocols-v1.js";
import {
  PUBLIC_AUDIT_HTTPS_MISSING_FINDING_CODE_V2,
  PUBLIC_AUDIT_HTTPS_MISSING_RULE_V2,
  validatePublicAuditHttpsMissingFindingV2,
} from "./public-audit-transport-http-homepage-v2.js";
import {
  PUBLIC_AUDIT_TLS_CERTIFICATE_FINDING_CODES_V1,
  PUBLIC_AUDIT_TLS_CERTIFICATE_RULE_V1,
  evaluatePublicAuditTlsCertificateFindingV1,
} from "./public-audit-tls-certificate-v1.js";
import {
  PUBLIC_AUDIT_TRACKER_STORAGE_BEFORE_CHOICE_FINDING_CODE_V1,
  PUBLIC_AUDIT_TRACKER_STORAGE_BEFORE_CHOICE_RULE_V1,
  buildPublicAuditTrackerStorageFindingV1,
  collectPublicAuditTrackerStorageProvidersV1,
} from "./public-audit-tracker-storage-before-choice-v1.js";
import {
  PUBLIC_AUDIT_TRACKER_IDENTIFIER_CANDIDATE_BEFORE_CHOICE_RULE_V1,
  PUBLIC_AUDIT_TRACKER_IDENTIFIER_CANDIDATE_CERTAINTY_V1,
  buildPublicAuditTrackerIdentifierCandidateFindingV1,
  collectPublicAuditTrackerIdentifierCandidateGroupsV1,
} from "./public-audit-tracker-identifier-candidate-before-choice-v1.js";
import {
  PUBLIC_AUDIT_TRACKER_IDENTIFIER_BEFORE_CHOICE_FINDING_CODE_V1,
  PUBLIC_AUDIT_TRACKER_IDENTIFIER_BEFORE_CHOICE_RULE_V1,
  buildPublicAuditTrackerIdentifierBeforeChoiceFindingV1,
  collectPublicAuditTrackerIdentifierBeforeChoiceGroupsV1,
} from "./public-audit-tracker-identifier-before-choice-v1.js";
import {
  PUBLIC_AUDIT_TRACKER_IDENTIFIER_ACCREDITED_AFTER_REJECT_FINDING_CODE_V1,
  PUBLIC_AUDIT_TRACKER_IDENTIFIER_ACCREDITED_AFTER_REJECT_RULE_V1,
  buildPublicAuditTrackerIdentifierAccreditedAfterRejectFindingV1,
  collectPublicAuditTrackerIdentifierAccreditedAfterRejectGroupsV1,
} from "./public-audit-tracker-identifier-accredited-after-reject-v1.js";
import {
  PUBLIC_AUDIT_TRACKER_STORAGE_AFTER_REJECT_FINDING_CODES_V1,
  PUBLIC_AUDIT_TRACKER_STORAGE_AFTER_REJECT_RULE_V1,
  buildPublicAuditTrackerStorageAfterRejectFindingV1,
  collectPublicAuditTrackerStorageAfterRejectGroupsV1,
} from "./public-audit-tracker-storage-after-reject-v1.js";
import {
  PUBLIC_AUDIT_TRACKER_REQUEST_AFTER_REJECT_CERTAINTY_V1,
  PUBLIC_AUDIT_TRACKER_REQUEST_AFTER_REJECT_RULE_V1,
  buildPublicAuditTrackerRequestAfterRejectFindingV1,
  collectPublicAuditTrackerRequestAfterRejectGroupsV1,
} from "./public-audit-tracker-request-after-reject-v1.js";
import {
  PUBLIC_AUDIT_TRACKER_IDENTIFIER_AFTER_REJECT_CERTAINTY_V1,
  PUBLIC_AUDIT_TRACKER_IDENTIFIER_AFTER_REJECT_FINDING_CODE_V1,
  PUBLIC_AUDIT_TRACKER_IDENTIFIER_AFTER_REJECT_RULE_V1,
  buildPublicAuditTrackerIdentifierAfterRejectFindingV1,
  collectPublicAuditTrackerIdentifierAfterRejectGroupsV1,
} from "./public-audit-tracker-identifier-after-reject-v1.js";
import {
  PUBLIC_AUDIT_NO_NOTICE_UNEXEMPT_COOKIES_FINDING_CODE_V1,
  PUBLIC_AUDIT_NO_NOTICE_UNEXEMPT_COOKIES_RULE_V1,
  PUBLIC_AUDIT_NO_NOTICE_UNEXEMPT_COOKIES_SEVERITY_V1,
  collectPublicAuditNoNoticeEvidenceRefsV1,
} from "./public-audit-no-notice-unexempt-cookies-v1.js";
import { PUBLIC_AUDIT_TRACKER_STORAGE_LEGAL_SOURCE_REF_V1 } from "./public-audit-tracker-storage-legal-basis-v1.js";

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

/** Verifies that an accredited TLS certificate finding is exactly what the measured TLS facts prove. */
function validateTlsCertificateGroup(
  group: PublicAuditFactGroupV2,
  context: PublicAuditCausalGroupValidationContextV2,
): boolean {
  if (group.findingIds.length !== 1) return false;
  const finding = context.findings.find(({ findingId }) => findingId === group.findingIds[0]);
  if (!finding || !(PUBLIC_AUDIT_TLS_CERTIFICATE_FINDING_CODES_V1 as readonly string[]).includes(finding.findingCode) ||
      finding.status !== "accredited" || finding.classification !== "technical" ||
      finding.certainty !== "confirmed" || finding.phase !== "before_consent") return false;
  const expected = evaluatePublicAuditTlsCertificateFindingV1(context.run, finding.findingId);
  if (!expected || expected.findingCode !== finding.findingCode || expected.severity !== finding.severity ||
      !sameRefs(expected.evidenceRefs, finding.evidenceRefs) || !sameRefs(expected.evidenceRefs, group.evidenceRefs)) return false;
  const publishedEvidence = new Map(context.evidence.map((evidence) => [evidence.evidenceRef, evidence]));
  const measured = new Map(context.run.deterministicMeasurements.evidence.map((evidence) => [evidence.evidenceRef, evidence]));
  return expected.evidenceRefs.every((evidenceRef) => {
    const published = publishedEvidence.get(evidenceRef);
    const measurement = measured.get(evidenceRef);
    return isRecord(published) && isRecord(measurement) && published.type === "tls" && measurement.kind === "tls" &&
      published.phase === "before_consent" && published.hostname === measurement.hostname &&
      published.certificate === measurement.certificate && published.hostnameMatch === measurement.hostnameMatch;
  });
}

/**
 * Verifies that an accredited obsolete-protocol finding is exactly what the measured TLS rows prove: the same
 * version flags, published as measured (a flag absent on one side must be absent on the other).
 */
function validateTlsObsoleteProtocolsGroup(
  group: PublicAuditFactGroupV2,
  context: PublicAuditCausalGroupValidationContextV2,
): boolean {
  if (group.findingIds.length !== 1) return false;
  const finding = context.findings.find(({ findingId }) => findingId === group.findingIds[0]);
  if (!finding || finding.findingCode !== PUBLIC_AUDIT_TLS_OBSOLETE_PROTOCOLS_FINDING_CODE_V1 ||
      finding.status !== "accredited" || finding.classification !== "technical" ||
      finding.certainty !== "confirmed" || finding.phase !== "before_consent") return false;
  const expected = evaluatePublicAuditTlsObsoleteProtocolsFindingV1(context.run, finding.findingId);
  if (!expected || expected.severity !== finding.severity ||
      !sameRefs(expected.evidenceRefs, finding.evidenceRefs) || !sameRefs(expected.evidenceRefs, group.evidenceRefs) ||
      !finding.acceptedVersions || !sameRefs(expected.acceptedVersions ?? [], finding.acceptedVersions)) return false;
  const publishedEvidence = new Map(context.evidence.map((evidence) => [evidence.evidenceRef, evidence]));
  const measured = new Map(context.run.deterministicMeasurements.evidence.map((evidence) => [evidence.evidenceRef, evidence]));
  return expected.evidenceRefs.every((evidenceRef) => {
    const published = publishedEvidence.get(evidenceRef);
    const measurement = measured.get(evidenceRef);
    return isRecord(published) && isRecord(measurement) && published.type === "tls" && measurement.kind === "tls" &&
      published.phase === "before_consent" && published.hostname === measurement.hostname &&
      published.tls10Accepted === measurement.tls10Accepted && published.tls11Accepted === measurement.tls11Accepted;
  });
}

/**
 * Verifies that an accredited plain-http finding is exactly what the measured `transport_http_homepage` rows prove: the
 * finding is recomputed from the run's rows, and each cited evidence has its published row with the same host and status.
 */
function validateHttpsRedirectMissingGroup(
  group: PublicAuditFactGroupV2,
  context: PublicAuditCausalGroupValidationContextV2,
): boolean {
  if (group.findingIds.length !== 1) return false;
  const finding = context.findings.find(({ findingId }) => findingId === group.findingIds[0]);
  if (!finding || finding.findingCode !== PUBLIC_AUDIT_HTTPS_MISSING_FINDING_CODE_V2 ||
      finding.status !== "accredited" || finding.classification !== "technical" ||
      finding.certainty !== "confirmed" || finding.phase !== "before_consent") return false;
  const measured = context.run.deterministicMeasurements.evidence.filter((evidence) => evidence.kind === "transport_http_homepage");
  if (!validatePublicAuditHttpsMissingFindingV2(finding, measured) || !sameRefs(finding.evidenceRefs, group.evidenceRefs)) return false;
  const published = new Map(context.evidence.map((evidence) => [evidence.evidenceRef, evidence]));
  return group.evidenceRefs.every((evidenceRef) => {
    const row = published.get(evidenceRef);
    const measurement = measured.find((evidence) => evidence.evidenceRef === evidenceRef);
    return isRecord(row) && isRecord(measurement) && row.type === "transport_http_homepage" &&
      row.hostname === measurement.hostname && row.statusCode === measurement.statusCode;
  });
}

/** Verifies that an accredited non-public DNS finding is exactly what the measured DNS facts prove. */
function validateDnsNonPublicGroup(
  group: PublicAuditFactGroupV2,
  context: PublicAuditCausalGroupValidationContextV2,
): boolean {
  if (group.findingIds.length !== 1) return false;
  const finding = context.findings.find(({ findingId }) => findingId === group.findingIds[0]);
  if (!finding || finding.findingCode !== PUBLIC_AUDIT_DNS_NON_PUBLIC_FINDING_CODE_V1 ||
      finding.status !== "accredited" || finding.classification !== "technical" ||
      finding.certainty !== "confirmed" || finding.phase !== "before_consent") return false;
  const expected = evaluatePublicAuditDnsNonPublicFindingV1(context.run, finding.findingId);
  if (!expected || expected.severity !== finding.severity ||
      !sameRefs(expected.evidenceRefs, finding.evidenceRefs) || !sameRefs(expected.evidenceRefs, group.evidenceRefs)) return false;
  const publishedEvidence = new Map(context.evidence.map((evidence) => [evidence.evidenceRef, evidence]));
  const measured = new Map(context.run.deterministicMeasurements.evidence.map((evidence) => [evidence.evidenceRef, evidence]));
  return expected.evidenceRefs.every((evidenceRef) => {
    const published = publishedEvidence.get(evidenceRef);
    const measurement = measured.get(evidenceRef);
    return isRecord(published) && isRecord(measurement) && published.type === "dns" && measurement.kind === "dns" &&
      published.phase === "before_consent" && published.hostname === measurement.hostname &&
      published.addressClass === measurement.addressClass;
  });
}

/**
 * Verifies that an accredited legal tracker-storage finding is exactly what the measured before-choice rows of one
 * curated provider prove, with the same published evidence and the same recognition.
 */
function validateTrackerStorageBeforeChoiceGroup(
  group: PublicAuditFactGroupV2,
  context: PublicAuditCausalGroupValidationContextV2,
): boolean {
  if (group.findingIds.length !== 1) return false;
  const finding = context.findings.find(({ findingId }) => findingId === group.findingIds[0]);
  if (!finding || finding.findingCode !== PUBLIC_AUDIT_TRACKER_STORAGE_BEFORE_CHOICE_FINDING_CODE_V1 ||
      finding.status !== "accredited" || finding.classification !== "legal" ||
      finding.certainty !== "confirmed" || finding.phase !== "before_consent") return false;
  const provider = collectPublicAuditTrackerStorageProvidersV1(context.run)
    .find(({ evidenceRefs }) => sameRefs(evidenceRefs, finding.evidenceRefs));
  if (!provider) return false;
  const expected = buildPublicAuditTrackerStorageFindingV1(finding.findingId, provider.evidenceRefs);
  if (expected.severity !== finding.severity || !sameRefs(expected.sourceRefs, finding.sourceRefs) ||
      !sameRefs(expected.legalBasisRefs, finding.legalBasisRefs) || !sameRefs(provider.evidenceRefs, group.evidenceRefs)) return false;
  return publishedStorageRowsMatchMeasured(provider.evidenceRefs, context);
}

/**
 * Verifies that every cited cookie or web-storage row was published exactly as measured: same kind, phase, host and
 * catalog recognition. Shared by the tracker-storage rules that cite before-choice rows.
 */
function publishedStorageRowsMatchMeasured(
  evidenceRefs: readonly string[],
  context: PublicAuditCausalGroupValidationContextV2,
): boolean {
  const publishedEvidence = new Map(context.evidence.map((evidence) => [evidence.evidenceRef, evidence]));
  const measured = new Map(context.run.deterministicMeasurements.evidence.map((evidence) => [evidence.evidenceRef, evidence]));
  return evidenceRefs.every((evidenceRef) => {
    const published = publishedEvidence.get(evidenceRef);
    const measurement = measured.get(evidenceRef);
    return isRecord(published) && isRecord(measurement) &&
      (published.type === "cookie" || published.type === "web_storage") && published.type === measurement.kind &&
      published.phase === "before_consent" && published.hostname === measurement.hostname &&
      isRecord(published.recognition) && isRecord(measurement.recognition) &&
      published.recognition.origin === measurement.recognition.origin &&
      published.recognition.providerId === measurement.recognition.providerId &&
      published.recognition.category === measurement.recognition.category;
  });
}

/**
 * Verifies the absence-of-notice finding: one accredited, confirmed, grave legal finding that cites exactly the
 * before-choice unexempt-cookie rows of the measurement (all providers, no row twice), each published as measured.
 * Core cannot see the visual state: that the absence was accredited (two loads, Luna) is checked by the worker.
 */
function validateNoNoticeUnexemptCookiesGroup(
  group: PublicAuditFactGroupV2,
  context: PublicAuditCausalGroupValidationContextV2,
): boolean {
  if (group.findingIds.length !== 1) return false;
  const finding = context.findings.find(({ findingId }) => findingId === group.findingIds[0]);
  if (!finding || finding.findingCode !== PUBLIC_AUDIT_NO_NOTICE_UNEXEMPT_COOKIES_FINDING_CODE_V1 ||
      finding.status !== "accredited" || finding.classification !== "legal" ||
      finding.certainty !== "confirmed" || finding.phase !== "before_consent" ||
      finding.severity !== PUBLIC_AUDIT_NO_NOTICE_UNEXEMPT_COOKIES_SEVERITY_V1) return false;
  const legalSource = [PUBLIC_AUDIT_TRACKER_STORAGE_LEGAL_SOURCE_REF_V1];
  if (!sameRefs(legalSource, finding.sourceRefs) || !sameRefs(legalSource, finding.legalBasisRefs)) return false;
  const expectedRefs = collectPublicAuditNoNoticeEvidenceRefsV1(context.run);
  if (expectedRefs.length === 0 || !sameRefs(expectedRefs, finding.evidenceRefs) || !sameRefs(expectedRefs, group.evidenceRefs)) return false;
  return publishedStorageRowsMatchMeasured(expectedRefs, context);
}

/**
 * Verifies that a candidate identifier-transmission finding is exactly what the published `before_consent` rows prove:
 * a `measured` measurement and the transmission row of one curated provider with its proof. A candidate is never
 * accredited here: no legal basis, no source, certainty `possible`.
 */
function validateTrackerIdentifierCandidateBeforeChoiceGroup(
  group: PublicAuditFactGroupV2,
  context: PublicAuditCausalGroupValidationContextV2,
): boolean {
  if (group.findingIds.length !== 1) return false;
  const finding = context.findings.find(({ findingId }) => findingId === group.findingIds[0]);
  if (!finding || finding.status !== "candidate" || finding.classification !== "legal" ||
      finding.certainty !== PUBLIC_AUDIT_TRACKER_IDENTIFIER_CANDIDATE_CERTAINTY_V1 || finding.phase !== "before_consent" ||
      finding.sourceRefs.length !== 0 || finding.legalBasisRefs.length !== 0) return false;
  const provider = collectPublicAuditTrackerIdentifierCandidateGroupsV1(context.evidence)
    .find(({ evidenceRefs }) => sameRefs(evidenceRefs, finding.evidenceRefs));
  if (!provider || provider.findingCode !== finding.findingCode) return false;
  const expected = buildPublicAuditTrackerIdentifierCandidateFindingV1(finding.findingId, provider.findingCode, provider.evidenceRefs);
  return expected.severity === finding.severity && sameRefs(provider.evidenceRefs, group.evidenceRefs);
}

/**
 * Verifies that an accredited identifier-transmission finding before choice is exactly what the published `before_consent`
 * rows prove: a `measured` measurement and the `stored` or `both` transmission row of one curated provider. Its legal
 * basis and severity are recomputed; certainty must be `confirmed`.
 */
function validateTrackerIdentifierBeforeChoiceGroup(
  group: PublicAuditFactGroupV2,
  context: PublicAuditCausalGroupValidationContextV2,
): boolean {
  if (group.findingIds.length !== 1) return false;
  const finding = context.findings.find(({ findingId }) => findingId === group.findingIds[0]);
  if (!finding || finding.findingCode !== PUBLIC_AUDIT_TRACKER_IDENTIFIER_BEFORE_CHOICE_FINDING_CODE_V1 ||
      finding.status !== "accredited" || finding.classification !== "legal" ||
      finding.certainty !== "confirmed" || finding.phase !== "before_consent") return false;
  const provider = collectPublicAuditTrackerIdentifierBeforeChoiceGroupsV1(context.evidence)
    .find(({ evidenceRefs }) => sameRefs(evidenceRefs, finding.evidenceRefs));
  if (!provider) return false;
  const expected = buildPublicAuditTrackerIdentifierBeforeChoiceFindingV1(finding.findingId, provider.evidenceRefs);
  return expected.severity === finding.severity && sameRefs(expected.sourceRefs, finding.sourceRefs) &&
    sameRefs(expected.legalBasisRefs, finding.legalBasisRefs) && sameRefs(provider.evidenceRefs, group.evidenceRefs);
}

/**
 * Verifies that an accredited identifier-transmission finding after rejecting is exactly what the published `rejected`
 * rows prove: a `measured` measurement and the `stored` or `both` transmission row of one curated provider. Recomputes
 * severity, legal basis and certainty; the phase must be `rejected`.
 */
function validateTrackerIdentifierAccreditedAfterRejectGroup(
  group: PublicAuditFactGroupV2,
  context: PublicAuditCausalGroupValidationContextV2,
): boolean {
  if (group.findingIds.length !== 1) return false;
  const finding = context.findings.find(({ findingId }) => findingId === group.findingIds[0]);
  if (!finding || finding.findingCode !== PUBLIC_AUDIT_TRACKER_IDENTIFIER_ACCREDITED_AFTER_REJECT_FINDING_CODE_V1 ||
      finding.status !== "accredited" || finding.classification !== "legal" ||
      finding.certainty !== "confirmed" || finding.phase !== "rejected") return false;
  const provider = collectPublicAuditTrackerIdentifierAccreditedAfterRejectGroupsV1(context.evidence)
    .find(({ evidenceRefs }) => sameRefs(evidenceRefs, finding.evidenceRefs));
  if (!provider) return false;
  const expected = buildPublicAuditTrackerIdentifierAccreditedAfterRejectFindingV1(finding.findingId, provider.evidenceRefs);
  return expected.severity === finding.severity && sameRefs(expected.sourceRefs, finding.sourceRefs) &&
    sameRefs(expected.legalBasisRefs, finding.legalBasisRefs) && sameRefs(provider.evidenceRefs, group.evidenceRefs);
}

/**
 * Verifies that an accredited after-reject tracker-storage finding is exactly what the measured `rejected` rows of one
 * curated provider prove, plus, for `persists`, their `before_consent` equivalents of the `reject` branch.
 */
function validateTrackerStorageAfterRejectGroup(
  group: PublicAuditFactGroupV2,
  context: PublicAuditCausalGroupValidationContextV2,
): boolean {
  if (group.findingIds.length !== 1) return false;
  const finding = context.findings.find(({ findingId }) => findingId === group.findingIds[0]);
  if (!finding || !(PUBLIC_AUDIT_TRACKER_STORAGE_AFTER_REJECT_FINDING_CODES_V1 as readonly string[]).includes(finding.findingCode) ||
      finding.status !== "accredited" || finding.classification !== "legal" ||
      finding.certainty !== "confirmed" || finding.phase !== "rejected") return false;
  const expected = collectPublicAuditTrackerStorageAfterRejectGroupsV1(context.run)
    .find((candidate) => candidate.findingCode === finding.findingCode && sameRefs(candidate.evidenceRefs, finding.evidenceRefs));
  if (!expected) return false;
  const built = buildPublicAuditTrackerStorageAfterRejectFindingV1(finding.findingId, expected.findingCode, expected.evidenceRefs);
  if (built.severity !== finding.severity || !sameRefs(built.sourceRefs, finding.sourceRefs) ||
      !sameRefs(built.legalBasisRefs, finding.legalBasisRefs) || !sameRefs(expected.evidenceRefs, group.evidenceRefs)) return false;
  const publishedEvidence = new Map(context.evidence.map((evidence) => [evidence.evidenceRef, evidence]));
  const measured = new Map(context.run.deterministicMeasurements.evidence.map((evidence) => [evidence.evidenceRef, evidence]));
  return expected.evidenceRefs.every((evidenceRef) => {
    const published = publishedEvidence.get(evidenceRef);
    const measurement = measured.get(evidenceRef);
    return isRecord(published) && isRecord(measurement) &&
      (published.type === "cookie" || published.type === "web_storage") && published.type === measurement.kind &&
      published.phase === measurement.phase && published.hostname === measurement.hostname &&
      sameRecognition(published.recognition, measurement.recognition);
  });
}

/**
 * Verifies that a candidate after-reject request finding is exactly what the measured `rejected` request rows of one
 * curated provider prove. A candidate has no legal basis and no consequence; it is never accredited here.
 */
function validateTrackerRequestAfterRejectGroup(
  group: PublicAuditFactGroupV2,
  context: PublicAuditCausalGroupValidationContextV2,
): boolean {
  if (group.findingIds.length !== 1) return false;
  const finding = context.findings.find(({ findingId }) => findingId === group.findingIds[0]);
  if (!finding || finding.status !== "candidate" || finding.classification !== "legal" ||
      finding.certainty !== PUBLIC_AUDIT_TRACKER_REQUEST_AFTER_REJECT_CERTAINTY_V1 || finding.phase !== "rejected" ||
      finding.sourceRefs.length !== 0 || finding.legalBasisRefs.length !== 0) return false;
  const provider = collectPublicAuditTrackerRequestAfterRejectGroupsV1(context.run)
    .find(({ evidenceRefs }) => sameRefs(evidenceRefs, finding.evidenceRefs));
  if (!provider) return false;
  const expected = buildPublicAuditTrackerRequestAfterRejectFindingV1(finding.findingId, provider);
  if (expected.findingCode !== finding.findingCode || expected.severity !== finding.severity ||
      !sameRefs(provider.evidenceRefs, group.evidenceRefs)) return false;
  const publishedEvidence = new Map(context.evidence.map((evidence) => [evidence.evidenceRef, evidence]));
  const measured = new Map(context.run.deterministicMeasurements.evidence.map((evidence) => [evidence.evidenceRef, evidence]));
  return provider.evidenceRefs.every((evidenceRef) => {
    const published = publishedEvidence.get(evidenceRef);
    const measurement = measured.get(evidenceRef);
    return isRecord(published) && isRecord(measurement) &&
      published.type === "third_party_request" && measurement.kind === "third_party_request" &&
      published.phase === "rejected" && measurement.phase === "rejected" &&
      published.outcome === measurement.outcome &&
      published.hostname === measurement.hostname && sameRecognition(published.recognition, measurement.recognition);
  });
}

/**
 * Verifies that a candidate identifier-request finding is exactly what the measured `rejected` request rows with an
 * identifier parameter of one curated provider prove. A candidate has no legal basis and no consequence.
 */
function validateTrackerIdentifierAfterRejectGroup(
  group: PublicAuditFactGroupV2,
  context: PublicAuditCausalGroupValidationContextV2,
): boolean {
  if (group.findingIds.length !== 1) return false;
  const finding = context.findings.find(({ findingId }) => findingId === group.findingIds[0]);
  if (!finding || finding.findingCode !== PUBLIC_AUDIT_TRACKER_IDENTIFIER_AFTER_REJECT_FINDING_CODE_V1 ||
      finding.status !== "candidate" || finding.classification !== "legal" ||
      finding.certainty !== PUBLIC_AUDIT_TRACKER_IDENTIFIER_AFTER_REJECT_CERTAINTY_V1 || finding.phase !== "rejected" ||
      finding.sourceRefs.length !== 0 || finding.legalBasisRefs.length !== 0) return false;
  const provider = collectPublicAuditTrackerIdentifierAfterRejectGroupsV1(context.run)
    .find(({ evidenceRefs }) => sameRefs(evidenceRefs, finding.evidenceRefs));
  if (!provider) return false;
  const expected = buildPublicAuditTrackerIdentifierAfterRejectFindingV1(finding.findingId, provider.evidenceRefs);
  if (expected.severity !== finding.severity || !sameRefs(provider.evidenceRefs, group.evidenceRefs)) return false;
  const publishedEvidence = new Map(context.evidence.map((evidence) => [evidence.evidenceRef, evidence]));
  const measured = new Map(context.run.deterministicMeasurements.evidence.map((evidence) => [evidence.evidenceRef, evidence]));
  return provider.evidenceRefs.every((evidenceRef) => {
    const published = publishedEvidence.get(evidenceRef);
    const measurement = measured.get(evidenceRef);
    return isRecord(published) && isRecord(measurement) &&
      published.type === "third_party_request" && measurement.kind === "third_party_request" &&
      published.phase === "rejected" && measurement.phase === "rejected" &&
      published.outcome === "completed" && measurement.outcome === "completed" &&
      published.hostname === measurement.hostname && published.hasIdentifierParam === true &&
      measurement.hasIdentifierParam === true && sameRecognition(published.recognition, measurement.recognition);
  });
}

/** Both rows are unrecognized, or both carry the same origin, provider and category. */
function sameRecognition(published: unknown, measured: unknown): boolean {
  if (published === null || measured === null) return published === measured;
  return isRecord(published) && isRecord(measured) && published.origin === measured.origin &&
    published.providerId === measured.providerId && published.category === measured.category;
}

/** Verifies that an accredited 5xx finding is exactly what the measured homepage facts prove. */
function validateHttpServerErrorGroup(
  group: PublicAuditFactGroupV2,
  context: PublicAuditCausalGroupValidationContextV2,
): boolean {
  if (group.findingIds.length !== 1) return false;
  const finding = context.findings.find(({ findingId }) => findingId === group.findingIds[0]);
  if (!finding || finding.findingCode !== PUBLIC_AUDIT_HTTP_SERVER_ERROR_FINDING_CODE_V1 ||
      finding.status !== "accredited" || finding.classification !== "technical" ||
      finding.certainty !== "confirmed" || finding.phase !== "before_consent") return false;
  const expected = evaluatePublicAuditHttpServerErrorFindingV1(context.run, finding.findingId);
  if (!expected || expected.severity !== finding.severity ||
      !sameRefs(expected.evidenceRefs, finding.evidenceRefs) || !sameRefs(expected.evidenceRefs, group.evidenceRefs)) return false;
  const publishedEvidence = new Map(context.evidence.map((evidence) => [evidence.evidenceRef, evidence]));
  const measured = new Map(context.run.deterministicMeasurements.evidence.map((evidence) => [evidence.evidenceRef, evidence]));
  return expected.evidenceRefs.every((evidenceRef) => {
    const published = publishedEvidence.get(evidenceRef);
    const measurement = measured.get(evidenceRef);
    return isRecord(published) && isRecord(measurement) && published.type === "network" &&
      published.phase === "before_consent" && published.hostname === measurement.hostname &&
      published.resourceType === "document" && measurement.kind === "http" && published.statusCode === measurement.statusCode;
  });
}

/** Verifies that an accredited absent-header finding is exactly what the measured header facts prove. */
function validateSecurityHeaderGroup(
  group: PublicAuditFactGroupV2,
  context: PublicAuditCausalGroupValidationContextV2,
): boolean {
  if (group.findingIds.length !== 1) return false;
  const finding = context.findings.find(({ findingId }) => findingId === group.findingIds[0]);
  if (!finding || !(PUBLIC_AUDIT_SECURITY_HEADER_FINDING_CODES_V1 as readonly string[]).includes(finding.findingCode) ||
      finding.status !== "accredited" || finding.classification !== "technical" ||
      finding.certainty !== "confirmed" || finding.phase !== "before_consent") return false;
  const expected = evaluatePublicAuditSecurityHeaderFindingV1(context.run, finding.findingCode, finding.findingId);
  if (!expected || expected.severity !== finding.severity ||
      !sameRefs(expected.evidenceRefs, finding.evidenceRefs) || !sameRefs(expected.evidenceRefs, group.evidenceRefs)) return false;
  const publishedEvidence = new Map(context.evidence.map((evidence) => [evidence.evidenceRef, evidence]));
  const measured = new Map(context.run.deterministicMeasurements.evidence.map((evidence) => [evidence.evidenceRef, evidence]));
  return expected.evidenceRefs.every((evidenceRef) => {
    const published = publishedEvidence.get(evidenceRef);
    const measurement = measured.get(evidenceRef);
    return isRecord(published) && isRecord(measurement) && published.type === "headers" && measurement.kind === "headers" &&
      published.phase === "before_consent" && published.hostname === measurement.hostname;
  });
}

/** Verifies that an accredited 404 finding is bound to the exact admitted URL and terminal response. */
export function validatePublicAuditCausalGroupV1(
  group: PublicAuditFactGroupV2,
  context: PublicAuditCausalGroupValidationContextV2,
): boolean {
  try {
    if (isRecord(group) && group.causalRuleRef === PUBLIC_AUDIT_TLS_CERTIFICATE_RULE_V1 &&
        Array.isArray(group.findingIds) && Array.isArray(group.evidenceRefs) && isRecord(context) &&
        Array.isArray(context.findings) && Array.isArray(context.evidence) && isRecord(context.run)) {
      return validateTlsCertificateGroup(group, context);
    }
    if (isRecord(group) && group.causalRuleRef === PUBLIC_AUDIT_TLS_OBSOLETE_PROTOCOLS_RULE_V1 &&
        Array.isArray(group.findingIds) && Array.isArray(group.evidenceRefs) && isRecord(context) &&
        Array.isArray(context.findings) && Array.isArray(context.evidence) && isRecord(context.run)) {
      return validateTlsObsoleteProtocolsGroup(group, context);
    }
    if (isRecord(group) && group.causalRuleRef === PUBLIC_AUDIT_HTTPS_MISSING_RULE_V2 &&
        Array.isArray(group.findingIds) && Array.isArray(group.evidenceRefs) && isRecord(context) &&
        Array.isArray(context.findings) && Array.isArray(context.evidence) && isRecord(context.run)) {
      return validateHttpsRedirectMissingGroup(group, context);
    }
    if (isRecord(group) && group.causalRuleRef === PUBLIC_AUDIT_DNS_NON_PUBLIC_RULE_V1 &&
        Array.isArray(group.findingIds) && Array.isArray(group.evidenceRefs) && isRecord(context) &&
        Array.isArray(context.findings) && Array.isArray(context.evidence) && isRecord(context.run)) {
      return validateDnsNonPublicGroup(group, context);
    }
    if (isRecord(group) && group.causalRuleRef === PUBLIC_AUDIT_HTTP_SERVER_ERROR_RULE_V1 &&
        Array.isArray(group.findingIds) && Array.isArray(group.evidenceRefs) && isRecord(context) &&
        Array.isArray(context.findings) && Array.isArray(context.evidence) && isRecord(context.run)) {
      return validateHttpServerErrorGroup(group, context);
    }
    if (isRecord(group) && group.causalRuleRef === PUBLIC_AUDIT_SECURITY_HEADER_RULE_V1 &&
        Array.isArray(group.findingIds) && Array.isArray(group.evidenceRefs) && isRecord(context) &&
        Array.isArray(context.findings) && Array.isArray(context.evidence) && isRecord(context.run)) {
      return validateSecurityHeaderGroup(group, context);
    }
    if (isRecord(group) && group.causalRuleRef === PUBLIC_AUDIT_TRACKER_STORAGE_BEFORE_CHOICE_RULE_V1 &&
        Array.isArray(group.findingIds) && Array.isArray(group.evidenceRefs) && isRecord(context) &&
        Array.isArray(context.findings) && Array.isArray(context.evidence) && isRecord(context.run)) {
      return validateTrackerStorageBeforeChoiceGroup(group, context);
    }
    if (isRecord(group) && group.causalRuleRef === PUBLIC_AUDIT_NO_NOTICE_UNEXEMPT_COOKIES_RULE_V1 &&
        Array.isArray(group.findingIds) && Array.isArray(group.evidenceRefs) && isRecord(context) &&
        Array.isArray(context.findings) && Array.isArray(context.evidence) && isRecord(context.run)) {
      return validateNoNoticeUnexemptCookiesGroup(group, context);
    }
    if (isRecord(group) && group.causalRuleRef === PUBLIC_AUDIT_TRACKER_REQUEST_AFTER_REJECT_RULE_V1 &&
        Array.isArray(group.findingIds) && Array.isArray(group.evidenceRefs) && isRecord(context) &&
        Array.isArray(context.findings) && Array.isArray(context.evidence) && isRecord(context.run)) {
      return validateTrackerRequestAfterRejectGroup(group, context);
    }
    if (isRecord(group) && group.causalRuleRef === PUBLIC_AUDIT_TRACKER_IDENTIFIER_AFTER_REJECT_RULE_V1 &&
        Array.isArray(group.findingIds) && Array.isArray(group.evidenceRefs) && isRecord(context) &&
        Array.isArray(context.findings) && Array.isArray(context.evidence) && isRecord(context.run)) {
      return validateTrackerIdentifierAfterRejectGroup(group, context);
    }
    if (isRecord(group) && group.causalRuleRef === PUBLIC_AUDIT_TRACKER_IDENTIFIER_BEFORE_CHOICE_RULE_V1 &&
        Array.isArray(group.findingIds) && Array.isArray(group.evidenceRefs) && isRecord(context) &&
        Array.isArray(context.findings) && Array.isArray(context.evidence) && isRecord(context.run)) {
      return validateTrackerIdentifierBeforeChoiceGroup(group, context);
    }
    if (isRecord(group) && group.causalRuleRef === PUBLIC_AUDIT_TRACKER_IDENTIFIER_ACCREDITED_AFTER_REJECT_RULE_V1 &&
        Array.isArray(group.findingIds) && Array.isArray(group.evidenceRefs) && isRecord(context) &&
        Array.isArray(context.findings) && Array.isArray(context.evidence) && isRecord(context.run)) {
      return validateTrackerIdentifierAccreditedAfterRejectGroup(group, context);
    }
    if (isRecord(group) && group.causalRuleRef === PUBLIC_AUDIT_TRACKER_IDENTIFIER_CANDIDATE_BEFORE_CHOICE_RULE_V1 &&
        Array.isArray(group.findingIds) && Array.isArray(group.evidenceRefs) && isRecord(context) &&
        Array.isArray(context.findings) && Array.isArray(context.evidence) && isRecord(context.run)) {
      return validateTrackerIdentifierCandidateBeforeChoiceGroup(group, context);
    }
    if (isRecord(group) && group.causalRuleRef === PUBLIC_AUDIT_TRACKER_STORAGE_AFTER_REJECT_RULE_V1 &&
        Array.isArray(group.findingIds) && Array.isArray(group.evidenceRefs) && isRecord(context) &&
        Array.isArray(context.findings) && Array.isArray(context.evidence) && isRecord(context.run)) {
      return validateTrackerStorageAfterRejectGroup(group, context);
    }
    if (!isRecord(group) || !Array.isArray(group.findingIds) || !Array.isArray(group.evidenceRefs) ||
        group.causalRuleRef !== REQUESTED_URL_UNAVAILABLE_404 || !isRecord(context) ||
        !Array.isArray(context.findings) || !Array.isArray(context.evidence) || !isRecord(context.run) ||
        typeof context.run.hostname !== "string" || !isRecord(context.run.deterministicMeasurements) ||
        !Array.isArray(context.run.deterministicMeasurements.evidence)) return false;

    if (!context.requestedUrl404Context) return false;
    const groupFindings = group.findingIds.map((findingId) =>
      context.findings.find((finding) => finding.findingId === findingId));
    if (groupFindings.some((finding) => finding === undefined)) return false;
    const matchingFindings = groupFindings.filter((finding): finding is PublicAuditFindingV1 =>
      finding?.findingCode === "requested_url_unavailable_404");
    if (matchingFindings.length !== 1 || groupFindings.length !== 1) return false;
    const finding = matchingFindings[0]!;
    if (finding.status !== "accredited" || finding.classification !== "technical" ||
        finding.certainty !== "confirmed" || finding.phase !== "before_consent") return false;

    const expected = evaluateRequestedUrlFinalHttp404V1(context.run, {
      ...context.requestedUrl404Context,
      findingId: finding.findingId,
    });
    if (!expected || finding.severity !== expected.severity || finding.status !== expected.status ||
        !sameRefs(expected.evidenceRefs, finding.evidenceRefs) ||
        !sameRefs(expected.evidenceRefs, group.evidenceRefs)) return false;

    const publishedEvidence = new Map(context.evidence.map((evidence) => [evidence.evidenceRef, evidence]));
    const measuredEvidence = new Map(context.run.deterministicMeasurements.evidence.map((evidence) =>
      [evidence.evidenceRef, evidence]));
    return expected.evidenceRefs.every((evidenceRef) => {
      const evidence = publishedEvidence.get(evidenceRef);
      const measurement = measuredEvidence.get(evidenceRef);
      return isRecord(evidence) && evidence.type === "network" && evidence.phase === "before_consent" &&
        isRecord(measurement) && evidence.hostname === measurement.hostname && evidence.resourceType === "document" &&
        evidence.outcome === "completed" && evidence.statusCode === 404;
    });
  } catch {
    return false;
  }
}

function sameRefs(left: readonly string[], right: readonly string[]): boolean {
  return left.length === right.length && left.every((reference) => right.includes(reference));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
