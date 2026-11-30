import { parseFirstEntryPolicyAccess, type FirstEntryPolicyAccess } from "@desarrolloseguro/core/first-entry-policy-access";
import { parseLegalCookieFindings, type LegalCookieFinding } from "@desarrolloseguro/core/legal-cookie-findings";
import { parsePublicServiceComparison } from "@desarrolloseguro/core/public-service-comparison";
import { parsePrivacyAssessment, type PrivacyAssessment } from "@desarrolloseguro/core/privacy-score";
import { parsePublicAuditProgress, type PublicAuditProgress } from "@desarrolloseguro/core/public-audit-progress";
import { parseInternalAuditDiagnostic, type InternalAuditDiagnostic as CoreInternalAuditDiagnostic } from "@desarrolloseguro/core/internal-audit-diagnostic";

export const ANALYSIS_REQUEST_STATES = [
  "queued",
  "running",
  "cached",
  "rate_limited",
  "capacity_reached",
  "unavailable",
] as const;

export const ACCEPT_JSON_HEADER = "application/json";

export const PUBLIC_HISTORY_LIMIT = 12;

export const REPORT_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;

export const DOMAIN_STATES = [
  "fresh",
  "updating",
  "stale",
  "not_scanned",
  "unavailable",
  "failed",
] as const;

export const SCAN_FAILURE_CODES = [
  "coordinator_unavailable",
  "coordinator_socket_untrusted",
  "runtime_volume_failed",
  "broker_failed",
  "egress_failed",
  "executor_failed",
  "transport_failed",
] as const;

export const ENROLLMENTS = ["monitored", "on_demand"] as const;

export const PROFILE_VERSIONS = [
  "controls-v1",
  "controls-v2",
  "controls-v3",
  "transport-v1",
  "domain-v1",
  "domain-v2",
  "domain-v3",
  "domain-v4",
  "domain-v5",
] as const;

export const SCAN_VERDICTS = ["pass", "fail", "inconclusive"] as const;

export const SCAN_TRIGGERS = ["scheduled", "requested"] as const;

export const CHECK_STATUSES = ["pass", "fail", "unknown", "not_applicable"] as const;

export const CHECK_SEVERITIES = ["critical", "high", "medium", "low", "info"] as const;

export const CHECK_METHODS = ["DNS", "TLS", "GET", "HEAD"] as const;

export const PUBLIC_SCOPE_PATHS = ["/", "/precios", "/informe"] as const;

export const MAX_REPORT_CHECKS = 32;

export type AnalysisRequestResult =
  | {
    hostname: string;
    targetUrl: string;
    state: "queued" | "running";
    jobId: string;
  }
  | {
    hostname: string;
    targetUrl: string;
    state: Exclude<(typeof ANALYSIS_REQUEST_STATES)[number], "queued" | "running">;
    jobId?: never;
  };
export type DomainState = (typeof DOMAIN_STATES)[number];
export type ScanFailureCode = (typeof SCAN_FAILURE_CODES)[number];
export type Enrollment = (typeof ENROLLMENTS)[number];
export type ProfileVersion = (typeof PROFILE_VERSIONS)[number];
export type ScanVerdict = (typeof SCAN_VERDICTS)[number];
export type ScanTrigger = (typeof SCAN_TRIGGERS)[number];
export type CheckStatus = (typeof CHECK_STATUSES)[number];
export type CheckSeverity = (typeof CHECK_SEVERITIES)[number];
export type PublicCheck = {
  controlId: string;
  status: CheckStatus;
  required: boolean;
  severity: CheckSeverity;
  observedAt: string;
  targetPath: string;
  method: string;
  summary: string;
  limitation: string;
  evidence: Record<string, string | number | boolean>;
};
export type PublicProcessorDisclosure = {
  providerId: string;
  displayName: string;
  product: string;
  disclosureStatus: "published" | "missing";
  purpose?: string;
  policyUrl?: string;
  declaredStatements?: string[];
};
export type PublicProcessorTransparencyAssessment = {
  policyVersion: "processor-inventory-v1";
  status: "pass" | "fail" | "unknown";
  reasonCode: string;
  inventory: {
    policyVersion: "processor-inventory-v1";
    observedAt: string;
    validUntil: string;
    hostname: "grumphya.com" | "desarrolloseguro.org";
    deploymentDigest: string;
    inventoryStatus: "complete" | "incomplete";
    privacyPolicy: { url: string; revision: string };
    processors: PublicProcessorDisclosure[];
    attestation: { verified: true; keyId: string };
    evidenceSource?: "grumphya_signed_attestation" | "desarrolloseguro_source_registry";
  } | null;
};
export type PublicPolicyTransparencyAssessment = {
  policyVersion: "public-policy-v1";
  status: "pass" | "fail" | "unknown";
  reasonCode: "disclosure_found" | "policy_link_missing" | "policy_content_missing" | "policy_page_unavailable" | "service_purpose_missing" | "access_denied" | "auditor_error" | "budget_exhausted";
  evidence: {
    linksFound: number;
    pagesInspected: number;
    unavailablePages: number;
    accessDeniedPages: number;
    providerMentions: number;
    providersMissingPurpose: number;
    categories: Array<"analytics" | "advertising" | "social" | "consent" | "other">;
  };
};
export type PublicServiceComparison = {
  policyVersion: "public-service-comparison-v1";
  status: "pass" | "fail" | "unknown";
  reasonCode: "services_disclosed" | "observed_service_undisclosed" | "provider_documentation_contradiction" | "public_policy_missing" | "auditor_error";
  items: Array<{
    providerId: string;
    observation: "observed" | "declared" | "observed_and_declared";
    observedDomains: string[];
    declaredPurposes: string[];
  }>;
  providerDocumentation?: Array<{
    providerId: string;
    status: "contradiction_confirmed" | "consistent" | "not_comparable" | "source_not_located" | "source_unavailable";
    sourceEvidence?: Array<{ documentId: string; title: string; url: string; status: "seeded" | "fetched" | "unavailable" | "failed" | "not_localized"; sha256: string | null; checkedAt: string }>;
    comparisons: Array<{
      factId: string;
      siteStatement: { title: string; url: string; excerpt: string };
      siteValue: boolean;
      providerFact: { title: string; url: string; excerpt: string };
      providerValue: boolean;
      relation: "opposes" | "supports";
      legalFinding?: {
        status: "infraccion_legal_acreditada";
        instrument: string;
        articles: string[];
        authority: string;
        sanction: { alternatives: Array<{ type: string; amount?: number; percentage?: number; currency?: string }> };
        officialSources?: Array<{ sourceId: string; title: string; url: string; issuer: string; version: string; checkedAt: string }>;
        supportingSources?: Record<string, Array<{ sourceId: string; title: string; url: string; excerpt: string }>>;
      };
    }>;
  }>;
};
export type PublicServiceItem = PublicServiceComparison["items"][number];
export type PublicServiceProviderDocumentation = NonNullable<PublicServiceComparison["providerDocumentation"]>[number];
export type ProcessorServiceEntry = {
  providerId: string;
  displayName: string;
  products: string[];
  processors: PublicProcessorDisclosure[];
  comparisonItems: PublicServiceItem[];
  providerDocumentation: PublicServiceProviderDocumentation[];
};
export type InternalAuditCriterionId =
  | "infrastructure.tls" | "infrastructure.headers" | "infrastructure.network"
  | "application.dependencies" | "application.secrets" | "authentication.authorization"
  | "quality.e2e" | "quality.accessibility" | "performance.page_load"
  | "privacy.cookies" | "privacy.third_parties" | "privacy.consent"
  | "ethics.transparency" | "ai.disclosure";
export type InternalAuditPublicSummary = {
  policyVersion: "internal-audit-public-v1";
  status: "complete" | "review";
  observedAt: string | null;
  criteria: Array<{ id: InternalAuditCriterionId; status: CheckStatus }>;
};
export type InternalAuditDiagnostic = CoreInternalAuditDiagnostic & {
  policyVersion: "internal-audit-diagnostic-v1";
};
export type PublicReport = {
  id: string;
  hostname: string;
  profileVersion: ProfileVersion;
  scannerVersion: string;
  vantage: "same_vps";
  trigger: ScanTrigger;
  startedAt: string;
  completedAt: string;
  expiresAt: string;
  verdict: ScanVerdict;
  globalAssessment: {
    policyVersion: "mvp-global-v2";
    status: "scored" | "review" | "not_available";
    score: number | null;
    legalViolationAccredited: boolean;
    weights: { ethics: 50; privacy: 50 };
    ethicsCoverage: { assessedCriteria: number; totalCriteria: number };
    privacyCoverage: {
      assessedCriteria: number;
      unknownCriteria: number;
      notApplicableCriteria: number;
      totalCriteria: number;
    } | null;
  };
  ethicsAssessment: {
    policyVersion: "domain-ethics-v3" | "domain-ethics-v4" | "domain-ethics-v5" | "domain-ethics-v6";
    score: number | null;
    assessedCriteria: number;
    totalCriteria: number;
    maturity: "preliminary" | "partial" | "broad";
    criteria: Array<{
      id: string;
      label: string;
      status: CheckStatus;
      weight: number;
    }>;
    reasons: string[];
    interpretation: string;
  };
  privacyAssessment?: PrivacyAssessment | null;
  processorTransparencyAssessment: PublicProcessorTransparencyAssessment | null;
  publicPolicyTransparencyAssessment: PublicPolicyTransparencyAssessment | null;
  publicServiceComparison?: PublicServiceComparison | null;
  legalCookieFindings?: LegalCookieFinding[];
  providerCatalogVersion?: string | null;
  firstEntryPolicyAccess?: FirstEntryPolicyAccess | null;
  internalAuditSummary?: InternalAuditPublicSummary | null;
  internalAuditDiagnostic?: InternalAuditDiagnostic | null;
  internalAuditState?: "running" | "review" | "complete" | null;
  certification: {
    policyVersion: "beta-0.1";
    state: "pending" | "active" | "suspended";
    latestAssessmentStatus: "eligible" | "pending" | "blocked";
    score: number | null;
    lastCheckedAt: string;
    certifiedReportId: string | null;
  } | null;
  scope: string[];
  checks: PublicCheck[];
};
export type DomainStatus = {
  hostname: string;
  enrollment: Enrollment;
  state: DomainState;
  failureCode: ScanFailureCode | null;
  activeJobId: string | null;
  auditProgress?: PublicAuditProgress;
  lastReport: PublicReport | null;
  hostnameResolution?: {
    observedReportId: string;
    requestedHostname: string;
    canonicalHostname: string;
    statusCode: 301 | 308;
    responseStatusCode: number;
    fromHostname: string;
    toHostname: string;
  };
  checkedAt: string;
};
export type PublicReportHistoryEntry = {
  id: string;
  hostname: string;
  profileVersion: ProfileVersion;
  completedAt: string;
  expiresAt: string;
  verdict: ScanVerdict;
  globalAssessment: PublicReport["globalAssessment"];
  score: number | null;
  assessedCriteria: number;
  totalCriteria: number;
  certificationState: "pending" | "active" | "suspended" | null;
};

export function isDomainStatus(value: unknown): value is DomainStatus {
  if (!isRecord(value)) return false;
  if (
    !isPublicHostname(value.hostname) ||
    !isOneOf(value.state, DOMAIN_STATES) ||
    !isOneOf(value.enrollment, ENROLLMENTS) ||
    (value.failureCode !== null &&
      !isOneOf(value.failureCode, SCAN_FAILURE_CODES)) ||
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
    !(value.legalCookieFindings === undefined || parseLegalCookieFindings(value.legalCookieFindings) !== null) ||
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
  if (value.policyVersion === "privacy-v2") return parsePrivacyAssessment(value) !== null;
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
  if (!isRecord(value) || value.policyVersion !== "mvp-global-v2" ||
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
  if (value.status === "scored") return value.score !== null && value.privacyCoverage !== null;
  return value.score === null;
}

function hasAccreditedLegalViolation(cookieFindings: unknown, serviceComparison: unknown): boolean {
  const parsedCookieFindings = parseLegalCookieFindings(cookieFindings);
  const parsedServiceComparison = parsePublicServiceComparison(serviceComparison);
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
  return value === undefined || value === null || parsePublicServiceComparison(value) !== null;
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

function isInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value);
}

function isEvidenceNames(value: unknown, maxLength: number): value is string[] {
  return Array.isArray(value) && value.length <= 100 && value.every((item) =>
    typeof item === "string" && item.length > 0 && item.length <= maxLength && isCleanEvidenceText(item),
  ) && new Set(value).size === value.length;
}

function isCleanEvidenceText(value: string): boolean {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code <= 31 || code === 127) return false;
  }
  return true;
}

function isBoundedScore(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 100 &&
    Math.abs(value * 100 - Math.round(value * 100)) < 1e-8;
}

export function isAnalysisRequest(
  value: unknown,
): value is AnalysisRequestResult {
  if (!isRecord(value) ||
    !isBoundedString(value.hostname, 253) ||
    !isBoundedString(value.targetUrl, 2_048) ||
    !isOneOf(value.state, ANALYSIS_REQUEST_STATES)) return false;
  if (value.state === "queued" || value.state === "running") return isUuid(value.jobId);
  return value.jobId === undefined;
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

export function isPublicHostname(value: unknown): value is string {
  if (
    typeof value !== "string" ||
    value.length > 253 ||
    value !== value.toLowerCase() ||
    /^\d{1,3}(?:\.\d{1,3}){3}$/u.test(value)
  ) {
    return false;
  }
  const labels = value.split(".");
  return (
    labels.length >= 2 &&
    labels.every(
      (label) =>
        label.length >= 1 &&
        label.length <= 63 &&
        /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/u.test(label),
    )
  );
}

export function isUuid(value: unknown): value is string {
  return typeof value === "string" && REPORT_ID_PATTERN.test(value);
}

function isIsoTimestamp(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const timestamp = new Date(value);
  return (
    Number.isFinite(timestamp.getTime()) && timestamp.toISOString() === value
  );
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

export function isSafePublicTargetPath(value: unknown): value is string {
  return typeof value === "string" && value.length <= 2_048 && value.startsWith("/") &&
    !value.startsWith("//") && !value.includes("#") && !value.includes("\\") &&
    !hasAsciiControlCharacter(value);
}

function hasAsciiControlCharacter(value: string): boolean {
  return Array.from(value).some((character) => {
    const codePoint = character.codePointAt(0) ?? 0;
    return codePoint <= 0x1f || codePoint === 0x7f;
  });
}

function isBoundedString(
  value: unknown,
  maximumLength: number,
): value is string {
  return (
    typeof value === "string" &&
    value.length > 0 &&
    value.length <= maximumLength
  );
}

function isOneOf<const T extends readonly string[]>(
  value: unknown,
  allowed: T,
): value is T[number] {
  return typeof value === "string" && allowed.includes(value);
}

export async function readPublicJson(response: Response): Promise<unknown> {
  const contentType = response.headers
    .get("Content-Type")
    ?.split(";", 1)[0]
    .trim()
    .toLowerCase();
  if (contentType !== ACCEPT_JSON_HEADER && !contentType?.endsWith("+json")) {
    throw new Error("invalid_public_response_content_type");
  }
  return response.json() as Promise<unknown>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
