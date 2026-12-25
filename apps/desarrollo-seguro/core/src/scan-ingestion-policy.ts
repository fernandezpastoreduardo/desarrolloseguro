import { normalizeHostname } from "./scan-policy.js";
import { sanitizeDomainV5Scope } from "./domain-v5-scope-policy.js";
import { isPlainRecord, sanitizeScanEvidence } from "./scan-evidence-sanitizer.js";
import {
  deriveSafeStatus,
  getSafeCheckLimitation,
  getSafeCheckSummary,
} from "./scan-check-result-policy.js";
import {
  assertCompleteProfileCoverage,
  getAllowedControlIds,
  getCanonicalScanPaths,
  getControlContract,
  isProfileVersion,
  isPublicAuditV2OnlyEvidence,
  sanitizeProfileScope,
  PROFILE_VERSION_V2,
  PROFILE_VERSION_V3,
  PROFILE_VERSION_TRANSPORT_V1,
  PROFILE_VERSION_DOMAIN_V1,
  PROFILE_VERSION_DOMAIN_V2,
  PROFILE_VERSION_DOMAIN_V3,
  PROFILE_VERSION_DOMAIN_V4,
  PROFILE_VERSION_DOMAIN_V5,
  MAX_CHECKS,
  type ProfileVersion,
  type SafeEvidenceValue,
  type ScanCheckStatus,
} from "./scan-profile-contract-policy.js";

export { getCanonicalScanPaths };

const ALLOWED_SEVERITIES = ["critical", "high", "medium", "low", "info"];
const ALLOWED_STATUSES = ["pass", "fail", "unknown", "not_applicable"];

export type SanitizedScanCheck = {
  controlId: string;
  status: ScanCheckStatus;
  required: true;
  severity: string;
  observedAt: Date;
  targetPath: string;
  method: string;
  summary: string;
  limitation: string;
  evidence: Record<string, SafeEvidenceValue>;
};

export type SanitizedScanObservations = {
  scope: readonly string[];
  checks: readonly SanitizedScanCheck[];
};

export function sanitizeScanObservations(
  hostname: unknown,
  profileVersion: unknown,
  scope: unknown,
  checks: unknown,
): SanitizedScanObservations {
  const safeHostname = normalizeHostname(hostname);
  if (!isProfileVersion(profileVersion)) {
    throw new Error("scan_profile_not_allowlisted");
  }

  const allowedPaths = getCanonicalScanPaths(safeHostname);
  const profilePaths =
    profileVersion === PROFILE_VERSION_TRANSPORT_V1 ||
    profileVersion === PROFILE_VERSION_DOMAIN_V1 ||
    profileVersion === PROFILE_VERSION_DOMAIN_V2 ||
    profileVersion === PROFILE_VERSION_DOMAIN_V3 ||
    profileVersion === PROFILE_VERSION_DOMAIN_V4 ||
    profileVersion === PROFILE_VERSION_DOMAIN_V5
      ? ["/"]
      : allowedPaths;
  const safeScope = profileVersion === PROFILE_VERSION_DOMAIN_V5
    ? sanitizeDomainV5Scope(scope)
    : sanitizeProfileScope(scope, profilePaths);
  if (
    !Array.isArray(checks) ||
    checks.length === 0 ||
    checks.length > MAX_CHECKS
  ) {
    throw new Error("scan_checks_required");
  }

  const allowedControlIds = getAllowedControlIds(profileVersion);
  const safeChecks = checks.map((check) =>
    sanitizeCheck(check, safeHostname, safeScope, profileVersion, allowedControlIds),
  );
  const controlPaths = new Set(
    safeChecks.map(
      (check) => `${check.controlId}:${check.targetPath}:${check.method}`,
    ),
  );
  if (controlPaths.size !== safeChecks.length) {
    throw new Error("scan_check_duplicate");
  }
  if (
    profileVersion === PROFILE_VERSION_V2 ||
    profileVersion === PROFILE_VERSION_V3 ||
    profileVersion === PROFILE_VERSION_TRANSPORT_V1 ||
    profileVersion === PROFILE_VERSION_DOMAIN_V1 ||
    profileVersion === PROFILE_VERSION_DOMAIN_V2 ||
    profileVersion === PROFILE_VERSION_DOMAIN_V3 ||
    profileVersion === PROFILE_VERSION_DOMAIN_V4 ||
    profileVersion === PROFILE_VERSION_DOMAIN_V5
  ) {
    assertCompleteProfileCoverage(safeScope, safeChecks, allowedControlIds, profileVersion);
  }

  return { scope: safeScope, checks: safeChecks };
}

/** Lo que se guarda en un escaneo nunca lleva hechos exclusivos de la auditoría V2, tampoco con `transport-v1`. */
export function withoutPublicAuditV2OnlyEvidence(
  checks: readonly SanitizedScanCheck[],
): readonly SanitizedScanCheck[] {
  return checks.map((check) => ({
    ...check,
    evidence: Object.fromEntries(
      Object.entries(check.evidence).filter(([field]) => !isPublicAuditV2OnlyEvidence(check.controlId, field)),
    ),
  }));
}

function sanitizeCheck(
  check: unknown,
  scanHostname: string,
  scope: readonly string[],
  profileVersion: ProfileVersion,
  allowedControlIds: readonly string[],
): SanitizedScanCheck {
  if (!isPlainRecord(check)) throw new Error("scan_check_invalid");

  const controlId = check.controlId;
  if (
    typeof controlId !== "string" ||
    !allowedControlIds.includes(controlId) ||
    !getControlContract(controlId)
  ) {
    throw new Error("scan_control_not_allowlisted");
  }
  const contract = getControlContract(controlId);
  if (!contract) throw new Error("scan_control_not_allowlisted");
  const targetPath = check.targetPath;
  const method = check.method;
  if (typeof targetPath !== "string" || typeof method !== "string") {
    throw new Error("scan_check_scope_not_allowlisted");
  }
  const contractPath = profileVersion === PROFILE_VERSION_DOMAIN_V5 ? "/" : targetPath;
  if (
    !contract.methodsByPath[contractPath]?.includes(method) ||
    (profileVersion === PROFILE_VERSION_DOMAIN_V5
      ? !scope.includes(targetPath)
      : method !== "DNS" && method !== "TLS" && !scope.includes(targetPath))
  ) {
    throw new Error("scan_check_scope_not_allowlisted");
  }

  if (
    !ALLOWED_STATUSES.includes(String(check.status)) ||
    check.required !== true ||
    typeof check.severity !== "string" ||
    !ALLOWED_SEVERITIES.includes(check.severity) ||
    !isValidDate(check.observedAt)
  ) {
    throw new Error("scan_check_invalid");
  }

  const evidence = sanitizeScanEvidence(
    contract,
    controlId,
    scanHostname,
    profileVersion,
    check.evidence,
  );
  if (
    controlId === "DS-DNS-01" &&
    ["private", "reserved"].includes(String(evidence.addressClass))
  ) {
    throw new Error("scan_destination_not_public");
  }
  const status = deriveSafeStatus(
    profileVersion,
    controlId,
    method,
    String(check.status),
    evidence,
  );

  return {
    controlId,
    status,
    required: true,
    severity: check.severity,
    observedAt: new Date(check.observedAt),
    targetPath,
    method,
    summary: getSafeCheckSummary(controlId, status, evidence),
    limitation: getSafeCheckLimitation(controlId, profileVersion, evidence),
    evidence,
  };
}

function isValidDate(value: unknown): value is string | Date {
  if (!(typeof value === "string" || value instanceof Date)) return false;
  return Number.isFinite(new Date(value).getTime());
}
