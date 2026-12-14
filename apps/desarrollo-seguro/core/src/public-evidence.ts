import { normalizeHostname } from "./scan-policy.js";
import { MAX_PUBLIC_PAGE_RESPONSE_BYTES } from "./public-page-response-budget.js";

export type PublicEvidenceValue = string | number | boolean;

const PUBLIC_EVIDENCE_FIELDS: Readonly<Record<string, readonly string[]>> = {
  "DS-DNS-01": ["addressClass", "aRecordCount", "aaaaRecordCount"],
  "DS-TLS-01": ["protocol", "certificateValid", "hostnameMatches"],
  "DS-TLS-02": ["tls10Accepted", "tls11Accepted", "tls12Accepted", "tls13Accepted", "tls10ProbeError", "tls11ProbeError", "tls12ProbeError", "tls13ProbeError"],
  "DS-PRIV-04": ["inspected", "privacyPolicyLinksFound", "policyLinksFound", "sitePrivacyPolicyFetched", "policyPagesFetched", "policyPagesMissing", "policyPagesDenied", "policyRecipientsMentioned", "policyPurposesMentioned", "policyTextBlocked", "policyProbeFailed", "policyLanguageCatalogVersion", "probeErrorCode"],
  "DS-HTTP-01": ["statusCode", "redirectedToHttps", "finalScheme", "requestedHostname", "finalHostname", "canonicalHostname", "redirectStatusCode", "redirectFromHostname", "redirectToHostname"],
  "DS-HDR-01": ["finalScheme", "hsts", "nosniff", "frameProtection", "referrerPolicy", "csp", "probeErrorCode"],
  "DS-PRIV-05": ["inspected", "cookieCount", "insecureCookieCount", "catalogMatchCount", "consentPromptDetected", "browserObservationComplete", "browserCookieCount", "browserInsecureCookieCount", "browserCatalogMatchCount", "probeErrorCode"],
  "DS-PRIV-06": ["inspected", "thirdPartyResourceReferences", "knownTrackingResourceReferences", "browserObservationComplete", "browserThirdPartyRequestCount", "browserKnownTrackingRequestCount", "browserBlockedTrackingRequestCount", "browserTrackingResponseCount", "probeErrorCode"],
  "DS-QUAL-02": [
    "inspected", "responseTimeMs", "responseBytes",
    "mobileFcpMs", "mobileSpeedIndexMs", "mobileScoreModelVersion", "mobileLcpMs", "mobileClsMilli", "mobileTbtMs", "mobileTtfbMs",
    "mobileTransferBytes", "mobileScore", "desktopFcpMs", "desktopLcpMs",
    "desktopClsMilli", "desktopTbtMs", "desktopTtfbMs", "desktopTransferBytes",
    "desktopScore", "mobileDiagnosticCode", "mobileMissingMetricsMask",
    "desktopDiagnosticCode", "desktopMissingMetricsMask", "probeErrorCode",
  ],
};

export const TLS_PROBE_ERROR_CODES = [
  "dns_resolution_failed", "connection_failed", "broker_failed", "request_aborted",
  "request_timeout", "response_size_limit_exceeded", "https_request_failed",
  "http_request_failed", "invalid_http_response", "redirect_limit_exceeded",
  "redirect_origin_not_allowlisted", "redirect_path_not_allowlisted",
  "tls_certificate_invalid", "tls_handshake_failed", "transport_failed",
] as const;
const PUBLIC_EVIDENCE_ENUMS: Readonly<Record<string, readonly string[]>> = {
  addressClass: ["public", "private", "reserved", "unresolved"],
  protocol: ["TLSv1.2", "TLSv1.3"],
  finalScheme: ["http", "https"],
  policyLanguageCatalogVersion: ["public-policy-language-eea-v1"],
  mobileScoreModelVersion: ["lighthouse-13.6.0"],
  mobileDiagnosticCode: ["observation_budget_exhausted", "observation_stopped_early", "request_budget_exceeded", "required_measurement_missing", "browser_timeout", "browser_observation_error"],
  desktopDiagnosticCode: ["observation_budget_exhausted", "observation_stopped_early", "request_budget_exceeded", "required_measurement_missing", "browser_timeout", "browser_observation_error"],
  tls10ProbeError: TLS_PROBE_ERROR_CODES,
  tls11ProbeError: TLS_PROBE_ERROR_CODES,
  tls12ProbeError: TLS_PROBE_ERROR_CODES,
  tls13ProbeError: TLS_PROBE_ERROR_CODES,
  probeErrorCode: TLS_PROBE_ERROR_CODES,
};
const PUBLIC_EVIDENCE_BOOLEANS = new Set([
  "certificateValid", "hostnameMatches", "tls10Accepted", "tls11Accepted",
  "tls12Accepted", "tls13Accepted", "redirectedToHttps", "hsts", "nosniff",
  "frameProtection", "referrerPolicy", "csp", "inspected", "consentPromptDetected",
  "sitePrivacyPolicyFetched", "policyRecipientsMentioned", "policyPurposesMentioned",
  "policyTextBlocked", "policyProbeFailed", "browserObservationComplete",
]);

export function projectPublicEvidence(
  controlId: string,
  evidence: unknown,
): Record<string, PublicEvidenceValue> {
  if (!isRecord(evidence)) return {};
  const projected: Record<string, PublicEvidenceValue> = {};
  for (const key of PUBLIC_EVIDENCE_FIELDS[controlId] ?? []) {
    const value = evidence[key];
    if (isHostnameEvidenceField(key) && typeof value === "string") {
      try {
        projected[key] = normalizeHostname(value);
      } catch {
        // Hostnames outside the scanner's accepted public hostname syntax are omitted.
      }
      continue;
    }
    if (typeof value === "boolean" && PUBLIC_EVIDENCE_BOOLEANS.has(key)) {
      projected[key] = value;
      continue;
    }
    if (typeof value !== "number" || !Number.isSafeInteger(value)) {
      if (typeof value === "string" && PUBLIC_EVIDENCE_ENUMS[key]?.includes(value)) {
        projected[key] = value;
      }
      continue;
    }
    if (key === "statusCode" && value >= 100 && value <= 599) {
      projected[key] = value;
    } else if (key !== "statusCode" && value >= 0) {
      const maximum = key === "responseBytes"
        ? MAX_PUBLIC_PAGE_RESPONSE_BYTES
        : key === "mobileTransferBytes" || key === "desktopTransferBytes"
        ? 64 * 1024 * 1024
        : 1_000_000;
      if (value <= maximum) projected[key] = value;
    }
  }
  return projected;
}

function isHostnameEvidenceField(key: string): boolean {
  return key === "requestedHostname" || key === "finalHostname" ||
    key === "canonicalHostname" || key === "redirectFromHostname" ||
    key === "redirectToHostname";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
