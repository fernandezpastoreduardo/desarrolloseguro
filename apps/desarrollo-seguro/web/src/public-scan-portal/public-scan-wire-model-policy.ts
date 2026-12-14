import type { FirstEntryPolicyAccess } from "@desarrolloseguro/core/first-entry-policy-access";
import type { LegalCookieFinding } from "@desarrolloseguro/core/legal-cookie-findings";
import type { PrivacyAssessment } from "@desarrolloseguro/core/privacy-score";
import type { PublicAuditProgress } from "@desarrolloseguro/core/public-audit-progress";
import type { InternalAuditDiagnostic as CoreInternalAuditDiagnostic } from "@desarrolloseguro/core/internal-audit-diagnostic";
import type { ScanFailureDiagnostic } from "@desarrolloseguro/core/scan-failure-diagnostic";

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
    policyVersion: "mvp-global-v2" | "mvp-global-v3";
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
  failureDiagnostic?: ScanFailureDiagnostic | null;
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

export function isIsoTimestamp(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const timestamp = new Date(value);
  return (
    Number.isFinite(timestamp.getTime()) && timestamp.toISOString() === value
  );
}

export function isSafePublicTargetPath(value: unknown): value is string {
  return typeof value === "string" && value.length <= 2_048 && value.startsWith("/") &&
    !value.startsWith("//") && !value.includes("#") && !value.includes("\\") &&
    !hasAsciiControlCharacter(value);
}

export function hasAsciiControlCharacter(value: string): boolean {
  return Array.from(value).some((character) => {
    const codePoint = character.codePointAt(0) ?? 0;
    return codePoint <= 0x1f || codePoint === 0x7f;
  });
}

export function isBoundedString(
  value: unknown,
  maximumLength: number,
): value is string {
  return (
    typeof value === "string" &&
    value.length > 0 &&
    value.length <= maximumLength
  );
}

export function isOneOf<const T extends readonly string[]>(
  value: unknown,
  allowed: T,
): value is T[number] {
  return typeof value === "string" && allowed.includes(value);
}

export function isInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value);
}

export function isEvidenceNames(value: unknown, maxLength: number): value is string[] {
  return Array.isArray(value) && value.length <= 100 && value.every((item) =>
    typeof item === "string" && item.length > 0 && item.length <= maxLength && isCleanEvidenceText(item),
  ) && new Set(value).size === value.length;
}

export function isCleanEvidenceText(value: string): boolean {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code <= 31 || code === 127) return false;
  }
  return true;
}

export function isBoundedScore(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 100 &&
    Math.abs(value * 100 - Math.round(value * 100)) < 1e-8;
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
