import { normalizeHostname } from "./scan-policy.js";
import { TLS_PROBE_ERROR_CODES } from "./public-evidence.js";

export const PROFILE_VERSION_V1 = "controls-v1";
export const PROFILE_VERSION_V2 = "controls-v2";
export const PROFILE_VERSION_V3 = "controls-v3";
export const PROFILE_VERSION_TRANSPORT_V1 = "transport-v1";
export const PROFILE_VERSION_DOMAIN_V1 = "domain-v1";
export const PROFILE_VERSION_DOMAIN_V2 = "domain-v2";
export const PROFILE_VERSION_DOMAIN_V3 = "domain-v3";
export const PROFILE_VERSION_DOMAIN_V4 = "domain-v4";
export const PROFILE_VERSION_DOMAIN_V5 = "domain-v5";

export type ProfileVersion =
  | typeof PROFILE_VERSION_V1
  | typeof PROFILE_VERSION_V2
  | typeof PROFILE_VERSION_V3
  | typeof PROFILE_VERSION_TRANSPORT_V1
  | typeof PROFILE_VERSION_DOMAIN_V1
  | typeof PROFILE_VERSION_DOMAIN_V2
  | typeof PROFILE_VERSION_DOMAIN_V3
  | typeof PROFILE_VERSION_DOMAIN_V4
  | typeof PROFILE_VERSION_DOMAIN_V5;

export type ScanCheckStatus = "pass" | "fail" | "unknown" | "not_applicable";
export type SafeEvidenceValue = boolean | number | string;
export type ControlEvidenceRule =
  | "boolean"
  | "count"
  | "http_status"
  | "response_bytes"
  | "hostname"
  | "performance_ms"
  | "performance_bytes"
  | "performance_cls_milli"
  | "performance_score"
  | readonly string[];

export type ControlContract = {
  methodsByPath: Readonly<Record<string, readonly string[]>>;
  evidence: Readonly<Record<string, ControlEvidenceRule>>;
};

export const MAX_SCOPE_PATHS = 3;
export const MAX_CHECKS = 32;
export const MAX_EVIDENCE_COUNT = 100_000;
export const ALLOWED_SCOPE_PATHS = ["/", "/precios", "/informe"] as const;

const PAGE_PATHS = ALLOWED_SCOPE_PATHS;
const READ_METHODS = ["GET"] as const;
const HTTP_METHODS = ["HEAD", "GET"] as const;
const TRANSPORT_V1_CONTROLS = [
  "DS-DNS-01",
  "DS-TLS-01",
  "DS-HTTP-01",
  "DS-HDR-01",
] as const;
const DOMAIN_V1_CONTROLS = [...TRANSPORT_V1_CONTROLS, "DS-PRIV-05"] as const;
const DOMAIN_V2_CONTROLS = [...DOMAIN_V1_CONTROLS, "DS-PRIV-06", "DS-QUAL-02"] as const;
const DOMAIN_V3_CONTROLS = [...DOMAIN_V2_CONTROLS, "DS-TLS-02"] as const;
const DOMAIN_V4_CONTROLS = [...DOMAIN_V3_CONTROLS, "DS-PRIV-04"] as const;
const DOMAIN_V5_CONTROLS = DOMAIN_V4_CONTROLS;

const CONTROLS: Readonly<Record<string, ControlContract>> = {
  "DS-DNS-01": {
    methodsByPath: { "/": ["DNS"] },
    evidence: {
      addressClass: ["public", "private", "reserved", "unresolved"],
      aRecordCount: "count",
      aaaaRecordCount: "count",
    },
  },
  "DS-TLS-01": {
    methodsByPath: { "/": ["TLS"] },
    evidence: {
      protocol: ["TLSv1.2", "TLSv1.3"],
      certificateValid: "boolean",
      hostnameMatches: "boolean",
      // Only emitted by the transport-v1 diagnosis consumed by V2; domain profiles never produce it.
      certificateFailureReason: ["expired", "self_signed", "hostname_mismatch", "not_verifiable"],
      // Only emitted by the transport-v1 version probe consumed by V2 (control C2 of the security dimension).
      tls10Accepted: "boolean",
      tls11Accepted: "boolean",
      // Only consumed by V2: the first response redirects to the hostname with or without `www.`.
      redirectsToWwwAlias: "boolean",
    },
  },
  "DS-TLS-02": {
    methodsByPath: { "/": ["TLS"] },
    evidence: {
      tls10Accepted: "boolean",
      tls11Accepted: "boolean",
      tls12Accepted: "boolean",
      tls13Accepted: "boolean",
      tls10ProbeError: TLS_PROBE_ERROR_CODES,
      tls11ProbeError: TLS_PROBE_ERROR_CODES,
      tls12ProbeError: TLS_PROBE_ERROR_CODES,
      tls13ProbeError: TLS_PROBE_ERROR_CODES,
    },
  },
  "DS-HTTP-01": {
    methodsByPath: pathsFor(HTTP_METHODS),
    evidence: {
      statusCode: "http_status",
      redirectedToHttps: "boolean",
      // Primera respuesta por http:// cuando redirige a https (control C3 de la dimensión de seguridad).
      upgradeStatusCode: "http_status",
      finalScheme: ["http", "https"],
      requestedHostname: "hostname",
      finalHostname: "hostname",
      canonicalHostname: "hostname",
      redirectStatusCode: "http_status",
      redirectFromHostname: "hostname",
      redirectToHostname: "hostname",
    },
  },
  "DS-HDR-01": {
    methodsByPath: pathsFor(READ_METHODS),
    evidence: {
      finalScheme: ["http", "https"],
      hsts: "boolean",
      nosniff: "boolean",
      frameProtection: "boolean",
      referrerPolicy: "boolean",
      csp: "boolean",
      probeErrorCode: TLS_PROBE_ERROR_CODES,
    },
  },
  "DS-PRIV-01": {
    methodsByPath: pathsFor(READ_METHODS),
    evidence: {
      thirdPartyAttempts: "count",
      blockedRequests: "count",
    },
  },
  "DS-PRIV-02": {
    methodsByPath: pathsFor(READ_METHODS),
    evidence: {
      cookieCount: "count",
      insecureCookieCount: "count",
      thirdPartyCookieCount: "count",
      inspected: "boolean",
    },
  },
  "DS-PRIV-03": {
    methodsByPath: pathsFor(READ_METHODS),
    evidence: {
      mixedContentCount: "count",
      insecureNavigationCount: "count",
    },
  },
  "DS-PRIV-04": {
    methodsByPath: pathsFor(READ_METHODS),
    evidence: {
      inspected: "boolean",
      privacyPolicyLinksFound: "count",
      policyLinksFound: "count",
      sitePrivacyPolicyFetched: "boolean",
      policyPagesFetched: "count",
      policyPagesMissing: "count",
      policyPagesDenied: "count",
      policyRecipientsMentioned: "boolean",
      policyPurposesMentioned: "boolean",
      policyTextBlocked: "boolean",
      policyProbeFailed: "boolean",
      probeErrorCode: TLS_PROBE_ERROR_CODES,
    },
  },
  "DS-PRIV-05": {
    methodsByPath: pathsFor(READ_METHODS),
    evidence: {
      inspected: "boolean",
      cookieCount: "count",
      insecureCookieCount: "count",
      catalogMatchCount: "count",
      consentPromptDetected: "boolean",
      browserObservationComplete: "boolean",
      browserCookieCount: "count",
      browserInsecureCookieCount: "count",
      browserCatalogMatchCount: "count",
      probeErrorCode: TLS_PROBE_ERROR_CODES,
    },
  },
  "DS-PRIV-06": {
    methodsByPath: pathsFor(READ_METHODS),
    evidence: {
      inspected: "boolean",
      thirdPartyResourceReferences: "count",
      knownTrackingResourceReferences: "count",
      browserObservationComplete: "boolean",
      browserThirdPartyRequestCount: "count",
      browserKnownTrackingRequestCount: "count",
      browserBlockedTrackingRequestCount: "count",
      browserTrackingResponseCount: "count",
      probeErrorCode: TLS_PROBE_ERROR_CODES,
    },
  },
  "DS-QUAL-02": {
    methodsByPath: pathsFor(READ_METHODS),
    evidence: {
      inspected: "boolean",
      responseTimeMs: "count",
      responseBytes: "response_bytes",
      probeErrorCode: TLS_PROBE_ERROR_CODES,
      mobileFcpMs: "performance_ms",
      mobileSpeedIndexMs: "performance_ms",
      mobileScoreModelVersion: ["lighthouse-13.6.0"],
      mobileLcpMs: "performance_ms",
      mobileClsMilli: "performance_cls_milli",
      mobileTbtMs: "performance_ms",
      mobileTtfbMs: "performance_ms",
      mobileTransferBytes: "performance_bytes",
      mobileScore: "performance_score",
      mobileDiagnosticCode: ["observation_budget_exhausted", "observation_stopped_early", "request_budget_exceeded", "required_measurement_missing", "browser_timeout", "browser_observation_error"],
      mobileMissingMetricsMask: "count",
      desktopFcpMs: "performance_ms",
      desktopLcpMs: "performance_ms",
      desktopClsMilli: "performance_cls_milli",
      desktopTbtMs: "performance_ms",
      desktopTtfbMs: "performance_ms",
      desktopTransferBytes: "performance_bytes",
      desktopScore: "performance_score",
      desktopDiagnosticCode: ["observation_budget_exhausted", "observation_stopped_early", "request_budget_exceeded", "required_measurement_missing", "browser_timeout", "browser_observation_error"],
      desktopMissingMetricsMask: "count",
    },
  },
  "DS-QUAL-01": {
    methodsByPath: pathsFor(READ_METHODS),
    evidence: {
      documentStatusCode: "http_status",
      failedEssentialResourceCount: "count",
    },
  },
};

const ALL_CONTROL_IDS = Object.keys(CONTROLS).filter(
  (controlId) => !["DS-PRIV-04", "DS-PRIV-05", "DS-PRIV-06", "DS-QUAL-02"].includes(controlId),
);

const PROFILE_CONTROLS: Readonly<Record<ProfileVersion, readonly string[]>> = {
  [PROFILE_VERSION_V1]: ALL_CONTROL_IDS,
  [PROFILE_VERSION_V2]: ALL_CONTROL_IDS,
  [PROFILE_VERSION_V3]: ALL_CONTROL_IDS,
  [PROFILE_VERSION_TRANSPORT_V1]: TRANSPORT_V1_CONTROLS,
  [PROFILE_VERSION_DOMAIN_V1]: DOMAIN_V1_CONTROLS,
  [PROFILE_VERSION_DOMAIN_V2]: DOMAIN_V2_CONTROLS,
  [PROFILE_VERSION_DOMAIN_V3]: DOMAIN_V3_CONTROLS,
  [PROFILE_VERSION_DOMAIN_V4]: DOMAIN_V4_CONTROLS,
  [PROFILE_VERSION_DOMAIN_V5]: DOMAIN_V5_CONTROLS,
};

export function isProfileVersion(value: unknown): value is ProfileVersion {
  return (
    value === PROFILE_VERSION_V1 ||
    value === PROFILE_VERSION_V2 ||
    value === PROFILE_VERSION_V3 ||
    value === PROFILE_VERSION_TRANSPORT_V1 ||
    value === PROFILE_VERSION_DOMAIN_V1 ||
    value === PROFILE_VERSION_DOMAIN_V2 ||
    value === PROFILE_VERSION_DOMAIN_V3 ||
    value === PROFILE_VERSION_DOMAIN_V4 ||
    value === PROFILE_VERSION_DOMAIN_V5
  );
}

export function getAllowedControlIds(profile: ProfileVersion): readonly string[] {
  return PROFILE_CONTROLS[profile];
}

export function getControlContract(controlId: string): ControlContract | undefined {
  return CONTROLS[controlId];
}

/**
 * Hechos del observador que solo publica la auditoría V2 (perfil `transport-v1`). El escaneo clásico comparte la sonda
 * pero no los recibe: la guarda SQL de `ds_check_results` no los admite.
 */
const PUBLIC_AUDIT_V2_ONLY_EVIDENCE: Readonly<Record<string, readonly string[]>> = {
  "DS-TLS-01": ["certificateFailureReason", "tls10Accepted", "tls11Accepted", "redirectsToWwwAlias"],
  "DS-HTTP-01": ["upgradeStatusCode"],
};

export function isPublicAuditV2OnlyEvidence(controlId: string, field: string): boolean {
  return PUBLIC_AUDIT_V2_ONLY_EVIDENCE[controlId]?.includes(field) === true;
}

export function getCanonicalScanPaths(hostname: unknown): readonly string[] {
  normalizeHostname(hostname);
  return ALLOWED_SCOPE_PATHS;
}

export function sanitizeProfileScope(
  scope: unknown,
  allowedPaths: readonly string[],
): readonly string[] {
  if (
    !Array.isArray(scope) ||
    scope.length === 0 ||
    scope.length > MAX_SCOPE_PATHS ||
    scope.some(
      (path) => typeof path !== "string" || !allowedPaths.includes(path),
    ) ||
    new Set(scope).size !== scope.length ||
    !scope.includes("/")
  ) {
    throw new Error("scan_scope_not_allowlisted");
  }
  return [...scope];
}

export function assertCompleteProfileCoverage(
  scope: readonly string[],
  checks: readonly { controlId: string; targetPath: string; method: string }[],
  allowedControlIds: readonly string[],
  profileVersion: ProfileVersion,
): void {
  const expectedCoverage = new Set<string>();
  for (const controlId of allowedControlIds) {
    const contract = CONTROLS[controlId];
    if (!contract) throw new Error("scan_profile_not_allowlisted");
    for (const targetPath of scope) {
      const methods = contract.methodsByPath[
        profileVersion === PROFILE_VERSION_DOMAIN_V5 ? "/" : targetPath
      ] ?? [];
      for (const method of methods) {
        expectedCoverage.add(coverageKey(controlId, targetPath, method));
      }
    }
  }

  const submittedCoverage = new Set(
    checks.map((check) => coverageKey(check.controlId, check.targetPath, check.method)),
  );
  if (
    expectedCoverage.size !== submittedCoverage.size ||
    [...expectedCoverage].some((key) => !submittedCoverage.has(key))
  ) {
    throw new Error("scan_check_coverage_incomplete");
  }
}

export function coverageKey(controlId: string, targetPath: string, method: string): string {
  return `${controlId}:${targetPath}:${method}`;
}

function pathsFor(methods: readonly string[]): Readonly<Record<string, readonly string[]>> {
  return Object.fromEntries(PAGE_PATHS.map((path) => [path, methods]));
}
