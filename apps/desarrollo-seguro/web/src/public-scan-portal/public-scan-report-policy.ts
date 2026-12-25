import { parseFirstEntryPolicyAccess, type FirstEntryPolicyAccess } from "@desarrolloseguro/core/first-entry-policy-access";
import { parseLegalCookieFindings, parsePublicLegalCookieFindings } from "@desarrolloseguro/core/legal-cookie-findings";
import { parsePublicServiceComparison } from "@desarrolloseguro/core/public-service-comparison";
import { parsePrivacyAssessment, type PrivacyAssessment } from "@desarrolloseguro/core/privacy-score";
import { parsePublicAuditProgress } from "@desarrolloseguro/core/public-audit-progress";
import { parseInternalAuditDiagnostic } from "@desarrolloseguro/core/internal-audit-diagnostic";
import { parseScanFailureDiagnostic } from "@desarrolloseguro/core/scan-failure-diagnostic";
import type {
  DomainStatus,
  InternalAuditCriterionId,
  InternalAuditDiagnostic,
  InternalAuditPublicSummary,
  PublicCheck,
  PublicProcessorDisclosure,
  PublicProcessorTransparencyAssessment,
  PublicPolicyTransparencyAssessment,
  PublicReport,
  PublicReportHistoryEntry,
  PublicServiceComparison,
} from "./public-scan-wire-model-policy.js";
import {
  CHECK_METHODS,
  CHECK_SEVERITIES,
  CHECK_STATUSES,
  DOMAIN_STATES,
  ENROLLMENTS,
  MAX_REPORT_CHECKS,
  PUBLIC_HISTORY_LIMIT,
  PROFILE_VERSIONS,
  PUBLIC_SCOPE_PATHS,
  SCAN_FAILURE_CODES,
  SCAN_TRIGGERS,
  SCAN_VERDICTS,
  isBoundedScore,
  isBoundedString,
  isEvidenceNames,
  isInteger,
  isIsoTimestamp,
  isOneOf,
  isPublicHostname,
  isRecord,
  isSafePublicTargetPath,
  isUuid,
} from "./public-scan-wire-model-policy.js";

export function isDomainStatus(value: unknown): value is DomainStatus {
  if (!isRecord(value)) return false;
  if (
    !isPublicHostname(value.hostname) ||
    !isOneOf(value.state, DOMAIN_STATES) ||
    !isOneOf(value.enrollment, ENROLLMENTS) ||
    (value.failureCode !== null &&
      !isOneOf(value.failureCode, SCAN_FAILURE_CODES)) ||
    (value.failureDiagnostic !== undefined && value.failureDiagnostic !== null &&
      parseScanFailureDiagnostic(value.failureDiagnostic) === null) ||
    (value.state === "failed" && value.failureCode === null) ||
    (value.state !== "failed" && value.failureCode !== null) ||
    (value.state === "updating" && value.activeJobId === null) ||
    (value.activeJobId !== null && !isUuid(value.activeJobId)) ||
    (value.auditProgress !== undefined && parsePublicAuditProgress(value.auditProgress) === null) ||
    (value.lastReport !== null && !isPublicReport(value.lastReport)) ||
    (value.hostnameResolution !== undefined && !isHostnameResolution(value.hostnameResolution)) ||
    !isIsoTimestamp(value.checkedAt)
  ) {
    return false;
  }
  return (
    value.lastReport === null || value.lastReport.hostname === value.hostname ||
    (isHostnameResolution(value.hostnameResolution) &&
      value.lastReport.hostname === value.hostnameResolution.canonicalHostname)
  );
}

function isHostnameResolution(value: unknown): value is NonNullable<DomainStatus["hostnameResolution"]> {
  return isRecord(value) &&
    isUuid(value.observedReportId) &&
    (value.requestedHostname === "grumphya.com" || value.requestedHostname === "www.grumphya.com") &&
    (value.canonicalHostname === "grumphya.com" || value.canonicalHostname === "www.grumphya.com") &&
    value.requestedHostname !== value.canonicalHostname &&
    (value.statusCode === 301 || value.statusCode === 308) &&
    typeof value.responseStatusCode === "number" && Number.isInteger(value.responseStatusCode) && value.responseStatusCode >= 100 && value.responseStatusCode <= 599 &&
    value.fromHostname === value.requestedHostname &&
    value.toHostname === value.canonicalHostname;
}

export function isPublicReport(value: unknown): value is PublicReport {
  if (!isRecord(value)) return false;
  if (
    !isUuid(value.id) ||
    !isPublicHostname(value.hostname) ||
    !isOneOf(value.profileVersion, PROFILE_VERSIONS) ||
    !isBoundedString(value.scannerVersion, 80) ||
    value.vantage !== "same_vps" ||
    !isOneOf(value.trigger, SCAN_TRIGGERS) ||
    !isIsoTimestamp(value.startedAt) ||
    !isIsoTimestamp(value.completedAt) ||
    !isIsoTimestamp(value.expiresAt) ||
    !isOneOf(value.verdict, SCAN_VERDICTS) ||
    !isEthicsAssessment(value.ethicsAssessment) ||
    !isPrivacyAssessment(value.privacyAssessment) ||
    !isProcessorTransparencyAssessment(value.processorTransparencyAssessment) ||
    !isPublicPolicyTransparencyAssessment(value.publicPolicyTransparencyAssessment) ||
    !isPublicServiceComparison(value.publicServiceComparison) ||
    !(value.legalCookieFindings === undefined || parseAnyLegalCookieFindings(value.legalCookieFindings) !== null) ||
    !(value.providerCatalogVersion === undefined || value.providerCatalogVersion === null || typeof value.providerCatalogVersion === "string" && /^[a-f0-9]{64}$/u.test(value.providerCatalogVersion)) ||
    !isFirstEntryPolicyAccess(value.firstEntryPolicyAccess) ||
    !isInternalAuditPublicSummary(value.internalAuditSummary) ||
    !isInternalAuditDiagnostic(value.internalAuditDiagnostic) ||
    value.internalAuditState !== undefined && value.internalAuditState !== null &&
      !isOneOf(value.internalAuditState, ["running", "review", "complete"] as const) ||
    value.internalAuditSummary != null && value.hostname !== "grumphya.com" ||
    value.internalAuditDiagnostic != null && value.hostname !== "grumphya.com" ||
    !isGlobalAssessment(value.globalAssessment) ||
    !isPublicCertification(value.certification) ||
    !Array.isArray(value.checks) ||
    value.checks.length === 0 ||
    value.checks.length > MAX_REPORT_CHECKS ||
    !value.checks.every(isPublicCheck)
  ) {
    return false;
  }
  const hasProcessorAssessment = value.processorTransparencyAssessment !== null;
  const hasPublicPolicyAssessment = value.publicPolicyTransparencyAssessment !== null;
  const hasPublicServiceComparison = value.publicServiceComparison != null;
  const usesV5PublicPolicy = value.ethicsAssessment.policyVersion === "domain-ethics-v5" &&
    value.profileVersion === "domain-v4" && value.scannerVersion === "domain-v4-network-adapter-2";
  const usesV6ServiceComparison = value.ethicsAssessment.policyVersion === "domain-ethics-v6" && (
    value.profileVersion === "domain-v4" && ["domain-v4-network-adapter-5", "domain-v4-network-adapter-6", "domain-v4-network-adapter-7"].includes(value.scannerVersion) ||
    value.profileVersion === "domain-v5" && value.scannerVersion === "domain-v5-network-adapter-2"
  );
  if ((value.ethicsAssessment.policyVersion === "domain-ethics-v3" && (hasProcessorAssessment || hasPublicPolicyAssessment)) ||
      (value.ethicsAssessment.policyVersion === "domain-ethics-v4" && (!hasProcessorAssessment || hasPublicPolicyAssessment)) ||
      usesV5PublicPolicy && !hasPublicPolicyAssessment ||
      usesV6ServiceComparison && !hasPublicServiceComparison ||
      hasPublicServiceComparison && !usesV6ServiceComparison ||
      value.ethicsAssessment.policyVersion === "domain-ethics-v5" && !hasProcessorAssessment && !hasPublicPolicyAssessment ||
      hasProcessorAssessment && !["grumphya.com", "desarrolloseguro.org"].includes(value.hostname)) return false;
  if (!isGlobalAssessmentConsistent(
    value.globalAssessment as PublicReport["globalAssessment"],
    value.ethicsAssessment as PublicReport["ethicsAssessment"],
    value.privacyAssessment as PublicReport["privacyAssessment"],
    hasAccreditedLegalViolation(value.legalCookieFindings, value.publicServiceComparison),
  )) return false;
  if (!isScope(value.scope, value.profileVersion)) return false;
  const scope = value.scope;
  const checkKeys = value.checks.map(
    (check) => `${check.controlId}:${check.targetPath}:${check.method}`,
  );
  if (
    new Set(checkKeys).size !== checkKeys.length ||
    value.checks.some((check) => !scope.includes(check.targetPath))
  ) {
    return false;
  }
  if (
    value.verdict === "pass" &&
    value.checks.some((check) => check.status !== "pass")
  ) {
    return false;
  }
  if (
    value.verdict === "fail" &&
    !value.checks.some((check) => check.status === "fail")
  ) {
    return false;
  }
  return true;
}

function isFirstEntryPolicyAccess(value: unknown): value is FirstEntryPolicyAccess | null | undefined {
  return value === undefined || value === null || parseFirstEntryPolicyAccess(value) !== null;
}

function isInternalAuditPublicSummary(value: unknown): value is InternalAuditPublicSummary | null | undefined {
  if (value === undefined || value === null) return true;
  const ids: InternalAuditCriterionId[] = [
    "infrastructure.tls", "infrastructure.headers", "infrastructure.network",
    "application.dependencies", "application.secrets", "authentication.authorization",
    "quality.e2e", "quality.accessibility", "performance.page_load",
    "privacy.cookies", "privacy.third_parties", "privacy.consent",
    "ethics.transparency", "ai.disclosure",
  ];
  if (!isRecord(value) || value.policyVersion !== "internal-audit-public-v1" ||
      !isOneOf(value.status, ["complete", "review"] as const) ||
      !(value.observedAt === null || isIsoTimestamp(value.observedAt)) ||
      !Array.isArray(value.criteria) || value.criteria.length !== ids.length) return false;
  const criteria = value.criteria;
  if (!criteria.every((item, index) => isRecord(item) && item.id === ids[index] &&
      isOneOf(item.status, CHECK_STATUSES))) return false;
  return value.status === "complete"
    ? value.observedAt !== null && criteria.every((item) => isRecord(item) && item.status !== "unknown")
    : criteria.every((item) => isRecord(item) && item.status === "unknown");
}

function isInternalAuditDiagnostic(value: unknown): value is InternalAuditDiagnostic | null | undefined {
  if (value === undefined || value === null) return true;
  if (!isRecord(value) || value.policyVersion !== "internal-audit-diagnostic-v1") return false;
  const diagnostic = { ...value };
  delete diagnostic.policyVersion;
  return parseInternalAuditDiagnostic(diagnostic) !== null;
}

function isPrivacyAssessment(value: unknown): value is PrivacyAssessment | null | undefined {
  if (value === null || value === undefined) return true;
  if (!isRecord(value)) return false;
  if (value.policyVersion === "privacy-v2" || value.policyVersion === "privacy-v3") return parsePrivacyAssessment(value) !== null;
  if (value.policyVersion !== "privacy-v1" ||
      (value.score !== null && !isBoundedScore(value.score)) ||
      !isInteger(value.assessedCriteria) || !isInteger(value.unknownCriteria) ||
      !isInteger(value.notApplicableCriteria) || value.totalCriteria !== 5 ||
      !isRecord(value.evidence) || !isEvidenceNames(value.evidence.cookieNames, 128) ||
      !isEvidenceNames(value.evidence.providers, 100) || !isEvidenceNames(value.evidence.domains, 253) ||
      !Array.isArray(value.criteria) || value.criteria.length !== 5) return false;
  const expected = [
    ["preference-before-tracking", 30], ["contextual-excess", 10], ["choice-parity", 20],
    ["rejection-persistence", 20], ["vendor-controls", 20],
  ] as const;
  if (!value.criteria.every((item, index) => {
    const [id, weight] = expected[index]!;
    return isRecord(item) && item.id === id && item.weight === weight && typeof item.label === "string" &&
      isOneOf(item.status, ["evaluated", "unknown", "not_applicable"] as const) &&
      (item.deduction === null || typeof item.deduction === "number" && Number.isFinite(item.deduction)) &&
      (item.awarded === null || typeof item.awarded === "number" && Number.isFinite(item.awarded)) &&
      isInteger(item.confirmedFindings) && item.confirmedFindings >= 0 &&
      isInteger(item.unknownFindings) && item.unknownFindings >= 0;
  })) return false;
  return value.criteria.filter((item) => isRecord(item) && item.status === "evaluated").length === value.assessedCriteria &&
    value.criteria.filter((item) => isRecord(item) && item.status === "unknown").length === value.unknownCriteria &&
    value.criteria.filter((item) => isRecord(item) && item.status === "not_applicable").length === value.notApplicableCriteria;
}

function isGlobalAssessment(value: unknown): value is PublicReport["globalAssessment"] {
  if (!isRecord(value) || !isOneOf(value.policyVersion, ["mvp-global-v2", "mvp-global-v3"] as const) ||
      !isOneOf(value.status, ["scored", "review", "not_available"] as const) ||
      (value.score !== null && (!isInteger(value.score) || value.score < 0 || value.score > 100)) ||
      typeof value.legalViolationAccredited !== "boolean" ||
      !isRecord(value.weights) || value.weights.ethics !== 50 || value.weights.privacy !== 50 ||
      !isRecord(value.ethicsCoverage) || !isInteger(value.ethicsCoverage.assessedCriteria) ||
      !isInteger(value.ethicsCoverage.totalCriteria) ||
      !(value.privacyCoverage === null || isRecord(value.privacyCoverage) &&
        isInteger(value.privacyCoverage.assessedCriteria) &&
        isInteger(value.privacyCoverage.unknownCriteria) &&
        isInteger(value.privacyCoverage.notApplicableCriteria) &&
        isInteger(value.privacyCoverage.totalCriteria))) return false;
  if (value.policyVersion === "mvp-global-v2") {
    if (value.status === "scored") return value.score !== null && value.privacyCoverage !== null;
    return value.score === null;
  }
  if (value.status === "scored") {
    return value.score !== null && (value.privacyCoverage !== null || value.legalViolationAccredited);
  }
  return value.status === "review" || value.score === null;
}

function hasAccreditedLegalViolation(cookieFindings: unknown, serviceComparison: unknown): boolean {
  const parsedCookieFindings = parseAnyLegalCookieFindings(cookieFindings);
  const parsedServiceComparison = parsePublicServiceComparison(serviceComparison, { publicOutput: true });
  return Boolean(parsedCookieFindings?.length) || Boolean(
    parsedServiceComparison?.providerDocumentation?.some(({ comparisons }) =>
      comparisons.some(({ legalFinding }) => legalFinding?.status === "infraccion_legal_acreditada"),
    ),
  );
}

function isGlobalAssessmentConsistent(
  global: PublicReport["globalAssessment"],
  ethics: PublicReport["ethicsAssessment"],
  privacy: PublicReport["privacyAssessment"],
  legalViolationAccredited: boolean,
): boolean {
  if (global.legalViolationAccredited !== legalViolationAccredited) return false;
  if (global.ethicsCoverage.assessedCriteria !== ethics.assessedCriteria ||
      global.ethicsCoverage.totalCriteria !== ethics.totalCriteria) return false;
  if (legalViolationAccredited) {
    if (global.status !== "scored" || global.score !== 0) return false;
    return privacy === null || privacy === undefined
      ? global.privacyCoverage === null
      : global.privacyCoverage !== null &&
        global.privacyCoverage.assessedCriteria === privacy.assessedCriteria &&
        global.privacyCoverage.unknownCriteria === privacy.unknownCriteria &&
        global.privacyCoverage.notApplicableCriteria === privacy.notApplicableCriteria &&
        global.privacyCoverage.totalCriteria === privacy.totalCriteria;
  }
  if (global.policyVersion === "mvp-global-v2") {
    return isLegacyGlobalAssessmentConsistent(global, ethics, privacy);
  }
  if (privacy === null || privacy === undefined) {
    const expectedScore = ethics.score;
    return global.privacyCoverage === null && (expectedScore === null
      ? global.status === "not_available" && global.score === null
      : global.status === "review" && global.score === expectedScore);
  }
  const coverage = global.privacyCoverage;
  if (coverage === null || coverage.assessedCriteria !== privacy.assessedCriteria ||
      coverage.unknownCriteria !== privacy.unknownCriteria ||
      coverage.notApplicableCriteria !== privacy.notApplicableCriteria ||
      coverage.totalCriteria !== privacy.totalCriteria) return false;
  const privacyComplete = privacy.score !== null && privacy.unknownCriteria === 0 &&
    privacy.assessedCriteria + privacy.notApplicableCriteria === privacy.totalCriteria;
  const ethicsComplete = ethics.score !== null && ethics.assessedCriteria === ethics.totalCriteria;
  if (!privacyComplete) {
    return global.status === "review" && global.score === ethics.score;
  }
  if (!ethicsComplete) return global.status === "review" && global.score === null;
  return global.status === "scored" && global.score === Math.round((ethics.score! + privacy.score!) / 2);
}

function isLegacyGlobalAssessmentConsistent(
  global: PublicReport["globalAssessment"],
  ethics: PublicReport["ethicsAssessment"],
  privacy: PublicReport["privacyAssessment"],
): boolean {
  if (privacy === null || privacy === undefined) {
    return global.status === "not_available" && global.score === null && global.privacyCoverage === null;
  }
  const coverage = global.privacyCoverage;
  if (coverage === null || coverage.assessedCriteria !== privacy.assessedCriteria ||
      coverage.unknownCriteria !== privacy.unknownCriteria ||
      coverage.notApplicableCriteria !== privacy.notApplicableCriteria ||
      coverage.totalCriteria !== privacy.totalCriteria) return false;
  const complete = ethics.score !== null && ethics.assessedCriteria === ethics.totalCriteria &&
    privacy.score !== null && privacy.unknownCriteria === 0 &&
    privacy.assessedCriteria + privacy.notApplicableCriteria === privacy.totalCriteria;
  if (!complete) return global.status === "review" && global.score === null;
  return global.status === "scored" && global.score === Math.round((ethics.score! + privacy.score!) / 2);
}

export function isPublicReportHistory(value: unknown): value is PublicReportHistoryEntry[] {
  return Array.isArray(value) && value.length <= PUBLIC_HISTORY_LIMIT && value.every((entry) => {
    if (!isRecord(entry)) return false;
    return (
      isUuid(entry.id) &&
      isPublicHostname(entry.hostname) &&
      isOneOf(entry.profileVersion, PROFILE_VERSIONS) &&
      isIsoTimestamp(entry.completedAt) &&
      isIsoTimestamp(entry.expiresAt) &&
      isOneOf(entry.verdict, SCAN_VERDICTS) &&
      isGlobalAssessment(entry.globalAssessment) &&
      (entry.score === null || (isInteger(entry.score) && entry.score >= 0 && entry.score <= 100)) &&
      isInteger(entry.assessedCriteria) && entry.assessedCriteria >= 0 &&
      isInteger(entry.totalCriteria) && entry.totalCriteria > 0 &&
      entry.assessedCriteria <= entry.totalCriteria &&
      (entry.certificationState === null || isOneOf(entry.certificationState, ["pending", "active", "suspended"] as const))
    );
  });
}

function isPublicCertification(value: unknown): value is PublicReport["certification"] {
  if (value === null || value === undefined) return true;
  return isRecord(value) &&
    value.policyVersion === "beta-0.1" &&
    isOneOf(value.state, ["pending", "active", "suspended"] as const) &&
    isOneOf(value.latestAssessmentStatus, ["eligible", "pending", "blocked"] as const) &&
    (value.score === null || (isInteger(value.score) && value.score >= 0 && value.score <= 100)) &&
    isIsoTimestamp(value.lastCheckedAt) &&
    (value.certifiedReportId === null || isUuid(value.certifiedReportId));
}

function isEthicsAssessment(value: unknown): value is PublicReport["ethicsAssessment"] {
  if (!isRecord(value)) return false;
  if (
    !isOneOf(value.policyVersion, ["domain-ethics-v3", "domain-ethics-v4", "domain-ethics-v5", "domain-ethics-v6"] as const) ||
    (value.score !== null && (!isInteger(value.score) || value.score < 0 || value.score > 100)) ||
    !isInteger(value.assessedCriteria) || value.assessedCriteria < 0 ||
    !isInteger(value.totalCriteria) || value.totalCriteria <= 0 ||
    !isOneOf(value.maturity, ["preliminary", "partial", "broad"] as const) ||
    !Array.isArray(value.criteria) || value.criteria.length !== value.totalCriteria ||
    !value.criteria.every((item) =>
      isRecord(item) && typeof item.id === "string" && typeof item.label === "string" &&
      isOneOf(item.status, ["pass", "fail", "unknown"] as const) &&
      typeof item.weight === "number" && Number.isFinite(item.weight) && item.weight > 0,
    ) ||
    !Array.isArray(value.reasons) || !value.reasons.every((reason) => typeof reason === "string") ||
    typeof value.interpretation !== "string"
  ) {
    return false;
  }
  const assessedCount = value.criteria.filter(
    (criterion) => isRecord(criterion) && criterion.status !== "unknown",
  ).length;
  return assessedCount === value.assessedCriteria &&
    ((value.assessedCriteria === 0 && value.score === null) ||
      (value.assessedCriteria > 0 && value.score !== null));
}

function isPublicPolicyTransparencyAssessment(value: unknown): value is PublicPolicyTransparencyAssessment | null {
  if (value === null) return true;
  if (!isRecord(value) || value.policyVersion !== "public-policy-v1" ||
      !isOneOf(value.status, ["pass", "fail", "unknown"] as const) ||
      !isOneOf(value.reasonCode, [
        "disclosure_found", "policy_link_missing", "policy_content_missing",
        "policy_page_unavailable", "service_purpose_missing", "access_denied",
        "auditor_error", "budget_exhausted",
      ] as const) || !isRecord(value.evidence)) return false;
  const evidence = value.evidence;
  if (!isInteger(evidence.linksFound) || evidence.linksFound < 0 || evidence.linksFound > 30 ||
      !isInteger(evidence.pagesInspected) || evidence.pagesInspected < 0 || evidence.pagesInspected > 30 ||
      !isInteger(evidence.unavailablePages) || evidence.unavailablePages < 0 || evidence.unavailablePages > 30 ||
      !isInteger(evidence.accessDeniedPages) || evidence.accessDeniedPages < 0 || evidence.accessDeniedPages > 30 ||
      !isInteger(evidence.providerMentions) || evidence.providerMentions < 0 || evidence.providerMentions > 300 ||
      !isInteger(evidence.providersMissingPurpose) || evidence.providersMissingPurpose < 0 || evidence.providersMissingPurpose > 30 || evidence.providersMissingPurpose > evidence.providerMentions ||
      !Array.isArray(evidence.categories) || evidence.categories.length > 5 ||
      !evidence.categories.every((category) => isOneOf(category, ["analytics", "advertising", "social", "consent", "other"] as const)) ||
      new Set(evidence.categories).size !== evidence.categories.length) return false;
  if (value.reasonCode === "auditor_error" || value.reasonCode === "budget_exhausted") {
    return value.status === "unknown" && evidence.unavailablePages === 0 && evidence.accessDeniedPages === 0;
  }
  if (value.reasonCode === "access_denied") return value.status === "fail" && evidence.accessDeniedPages > 0;
  if (value.reasonCode === "policy_page_unavailable") return value.status === "fail" && evidence.unavailablePages > 0;
  if (value.reasonCode === "policy_link_missing") return value.status === "fail" && evidence.linksFound === 0;
  if (value.reasonCode === "policy_content_missing") return value.status === "fail" && evidence.linksFound > 0 && evidence.pagesInspected === 0;
  if (value.reasonCode === "service_purpose_missing") return value.status === "fail" && evidence.pagesInspected > 0 && (evidence.providerMentions === 0 || evidence.providersMissingPurpose > 0 || evidence.categories.length === 0);
  return value.status === "pass" && evidence.linksFound > 0 && evidence.pagesInspected > 0 && evidence.providerMentions > 0 && evidence.providersMissingPurpose === 0 && evidence.categories.length > 0;
}

function isPublicServiceComparison(value: unknown): value is PublicServiceComparison | null | undefined {
  return value === undefined || value === null || parsePublicServiceComparison(value, { publicOutput: true }) !== null;
}

/** Acepta la forma de salida de la API (AMT2) o la completa de almacenamiento, para desplegar web antes que API. */
function parseAnyLegalCookieFindings(value: unknown): unknown[] | null {
  return parseLegalCookieFindings(value) ?? parsePublicLegalCookieFindings(value);
}

function isProcessorTransparencyAssessment(value: unknown): value is PublicProcessorTransparencyAssessment | null {
  if (value === null) return true;
  if (!isRecord(value) || value.policyVersion !== "processor-inventory-v1" ||
      !isOneOf(value.status, ["pass", "fail", "unknown"] as const) ||
      !isOneOf(value.reasonCode, [
        "inventory_complete_and_disclosed", "inventory_complete_empty", "processor_not_disclosed",
        "inventory_incomplete", "endpoint_missing", "auditor_error",
      ] as const)) return false;
  if (value.inventory === null) {
    return value.status === "fail" && value.reasonCode === "endpoint_missing" ||
      value.status === "unknown" && value.reasonCode === "auditor_error";
  }
  if (!isRecord(value.inventory)) return false;
  const inventory = value.inventory;
  if (inventory.policyVersion !== "processor-inventory-v1" ||
      !isOneOf(inventory.hostname, ["grumphya.com", "desarrolloseguro.org"] as const) ||
      !isIsoTimestamp(inventory.observedAt) || !isIsoTimestamp(inventory.validUntil) ||
      typeof inventory.deploymentDigest !== "string" || !/^sha256:[a-f0-9]{64}$/u.test(inventory.deploymentDigest) ||
      !isOneOf(inventory.inventoryStatus, ["complete", "incomplete"] as const) ||
      !isRecord(inventory.privacyPolicy) ||
      typeof inventory.privacyPolicy.revision !== "string" || !/^v[1-9][0-9]*$/u.test(inventory.privacyPolicy.revision) ||
      !isRecord(inventory.attestation) || inventory.attestation.verified !== true ||
      typeof inventory.attestation.keyId !== "string" || !Array.isArray(inventory.processors) ||
      inventory.processors.length > 32 || !inventory.processors.every(isProcessorDisclosure)) return false;
  const grumphyaInventory = inventory.hostname === "grumphya.com" &&
    inventory.privacyPolicy.url === "https://grumphya.com/politica-de-privacidad" &&
    inventory.attestation.keyId === "grumphya-release-2026" &&
    (inventory.evidenceSource === undefined || inventory.evidenceSource === "grumphya_signed_attestation");
  const selfInventory = inventory.hostname === "desarrolloseguro.org" &&
    inventory.privacyPolicy.url === "https://desarrolloseguro.org/desarrollo-seguro/politica-de-privacidad.html" &&
    inventory.attestation.keyId === "desarrolloseguro-source-registry-v1" &&
    inventory.evidenceSource === "desarrolloseguro_source_registry" &&
    inventory.inventoryStatus === "complete";
  if (!grumphyaInventory && !selfInventory) return false;
  const expected = inventory.inventoryStatus === "incomplete"
    ? ["fail", "inventory_incomplete"]
    : inventory.processors.some((processor) => isRecord(processor) && processor.disclosureStatus === "missing")
      ? ["fail", "processor_not_disclosed"]
      : inventory.processors.length === 0
        ? ["pass", "inventory_complete_empty"]
        : ["pass", "inventory_complete_and_disclosed"];
  return value.status === expected[0] && value.reasonCode === expected[1];
}

function isProcessorDisclosure(value: unknown): value is PublicProcessorDisclosure {
  if (!isRecord(value) || typeof value.providerId !== "string" || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/u.test(value.providerId) ||
      !isBoundedString(value.displayName, 120) || !isBoundedString(value.product, 120)) return false;
  if (value.disclosureStatus === "missing") {
    return Object.keys(value).sort((left, right) => left.localeCompare(right, "en")).join(",") === "disclosureStatus,displayName,product,providerId";
  }
  return value.disclosureStatus === "published" &&
    Object.keys(value).sort((left, right) => left.localeCompare(right, "en")).join(",") === "declaredStatements,disclosureStatus,displayName,policyUrl,product,providerId,purpose" &&
    isBoundedString(value.purpose, 500) && typeof value.policyUrl === "string" &&
    (value.policyUrl.startsWith("https://grumphya.com/politica-de-privacidad#") ||
      value.policyUrl.startsWith("https://desarrolloseguro.org/desarrollo-seguro/politica-de-privacidad.html#")) &&
    Array.isArray(value.declaredStatements) && value.declaredStatements.length <= 10 &&
    value.declaredStatements.every((statement) => isBoundedString(statement, 500));
}

function isScope(value: unknown, profileVersion: string): value is string[] {
  if (profileVersion === "domain-v5") {
    return Array.isArray(value) && value.length === 1 &&
      typeof value[0] === "string" && isSafePublicTargetPath(value[0]);
  }
  return (
    Array.isArray(value) &&
    value.length >= 1 &&
    value.length <= PUBLIC_SCOPE_PATHS.length &&
    value.every((path) => isOneOf(path, PUBLIC_SCOPE_PATHS)) &&
    value.includes("/") &&
    new Set(value).size === value.length
  );
}

function isPublicCheck(value: unknown): value is PublicCheck {
  return (
    isRecord(value) &&
    typeof value.controlId === "string" &&
    /^DS-[A-Z]{2,8}-\d{2}$/u.test(value.controlId) &&
    isOneOf(value.status, CHECK_STATUSES) &&
    value.required === true &&
    isOneOf(value.severity, CHECK_SEVERITIES) &&
    isIsoTimestamp(value.observedAt) &&
    isSafePublicTargetPath(value.targetPath) &&
    isOneOf(value.method, CHECK_METHODS) &&
    isBoundedString(value.summary, 500) &&
    isBoundedString(value.limitation, 220) &&
    isRecord(value.evidence) &&
    Object.keys(value.evidence).length <= 20 &&
    Object.entries(value.evidence).every(([key, item]) =>
      /^[a-z][a-zA-Z0-9]{0,39}$/u.test(key) &&
      ((typeof item === "string" && item.length <= 40) ||
        (typeof item === "number" && Number.isSafeInteger(item) && item >= 0 && item <= 64 * 1024 * 1024) ||
        typeof item === "boolean"),
    )
  );
}
