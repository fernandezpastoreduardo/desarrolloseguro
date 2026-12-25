import { sanitizeDomainV5PerformanceEvidence } from "./domain-v5-performance-ingestion-policy.js";
import { MAX_PUBLIC_PAGE_RESPONSE_BYTES } from "./public-page-response-budget.js";
import { normalizeHostname } from "./scan-policy.js";
import { validateHostnameRedirectEvidence } from "./scan-hostname-redirect-evidence.js";
import {
  isPublicAuditV2OnlyEvidence,
  MAX_EVIDENCE_COUNT,
  PROFILE_VERSION_DOMAIN_V5,
  PROFILE_VERSION_DOMAIN_V1,
  PROFILE_VERSION_DOMAIN_V2,
  PROFILE_VERSION_DOMAIN_V3,
  PROFILE_VERSION_DOMAIN_V4,
  PROFILE_VERSION_TRANSPORT_V1,
  PROFILE_VERSION_V3,
  type ControlContract,
  type ProfileVersion,
  type SafeEvidenceValue,
} from "./scan-profile-contract-policy.js";

/** Sanitizes the evidence fields permitted by a control contract. */
export function sanitizeScanEvidence(
  contract: ControlContract,
  controlId: string,
  scanHostname: string,
  profileVersion: ProfileVersion,
  evidence: unknown,
): Record<string, SafeEvidenceValue> {
  if (profileVersion === PROFILE_VERSION_DOMAIN_V5 && controlId === "DS-QUAL-02") {
    return sanitizeDomainV5PerformanceEvidence(evidence);
  }
  if (!isPlainRecord(evidence)) throw new Error("scan_evidence_invalid");

  const sanitized: Record<string, SafeEvidenceValue> = {};
  for (const [key, value] of Object.entries(evidence)) {
    if (
      key === "finalScheme" &&
      controlId === "DS-HDR-01" &&
      profileVersion !== PROFILE_VERSION_V3 &&
      profileVersion !== PROFILE_VERSION_TRANSPORT_V1 &&
      profileVersion !== PROFILE_VERSION_DOMAIN_V1 &&
      profileVersion !== PROFILE_VERSION_DOMAIN_V2 &&
      profileVersion !== PROFILE_VERSION_DOMAIN_V3 &&
      profileVersion !== PROFILE_VERSION_DOMAIN_V4 &&
      profileVersion !== PROFILE_VERSION_DOMAIN_V5
    ) {
      continue;
    }
    if (profileVersion !== PROFILE_VERSION_TRANSPORT_V1 && isPublicAuditV2OnlyEvidence(controlId, key)) continue;
    const rule = contract.evidence[key];
    if (!rule) continue;
    if (rule === "boolean" && typeof value === "boolean") {
      sanitized[key] = value;
      continue;
    }
    if (rule === "count" && isSafeCount(value)) {
      sanitized[key] = value;
      continue;
    }
    if (
      rule === "response_bytes" &&
      isSafeIntegerAtLeastZero(value) &&
      value <= MAX_PUBLIC_PAGE_RESPONSE_BYTES
    ) {
      sanitized[key] = value;
      continue;
    }
    if (rule === "performance_ms" && isSafeIntegerAtLeastZero(value)) {
      sanitized[key] = value;
      continue;
    }
    if (
      rule === "performance_bytes" &&
      isSafeIntegerAtLeastZero(value) &&
      value <= 64 * 1024 * 1024
    ) {
      sanitized[key] = value;
      continue;
    }
    if (
      rule === "performance_cls_milli" &&
      isSafeIntegerAtLeastZero(value) &&
      value <= 100_000
    ) {
      sanitized[key] = value;
      continue;
    }
    if (
      rule === "performance_score" &&
      isSafeIntegerAtLeastZero(value) &&
      value <= 100
    ) {
      sanitized[key] = value;
      continue;
    }
    if (rule === "http_status" && isHttpStatus(value)) {
      sanitized[key] = value;
      continue;
    }
    if (rule === "hostname" && isSafeHostname(value)) {
      sanitized[key] = normalizeHostname(value);
      continue;
    }
    if (
      Array.isArray(rule) &&
      typeof value === "string" &&
      rule.includes(value)
    ) {
      sanitized[key] = value;
      continue;
    }
    throw new Error("scan_evidence_invalid");
  }
  if (controlId === "DS-HTTP-01") {
    validateHostnameRedirectEvidence(scanHostname, sanitized);
  }
  return sanitized;
}

/** Accepts plain objects only, including records with a null prototype. */
export function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false;
  }
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function isSafeIntegerAtLeastZero(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function isSafeHostname(value: unknown): value is string {
  if (typeof value !== "string") return false;
  try {
    normalizeHostname(value);
    return true;
  } catch {
    return false;
  }
}

function isSafeCount(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isSafeInteger(value) &&
    value >= 0 &&
    value <= MAX_EVIDENCE_COUNT
  );
}

function isHttpStatus(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= 100 &&
    value <= 599
  );
}
