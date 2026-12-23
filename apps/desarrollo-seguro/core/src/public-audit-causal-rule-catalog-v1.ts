import { PUBLIC_AUDIT_FACT_GROUPING_VERSION_V1 } from "./public-audit-fact-groups-v2.js";

/** Domain rules whose grouping references have a reviewed public contract. */
export const PUBLIC_AUDIT_CAUSAL_RULE_REFS_V1 = Object.freeze([
  "requested_url_unavailable_404_v1",
  "tls_certificate_failure_v1",
  "tls_obsolete_protocols_v1",
  "https_redirect_missing_v1",
  "security_header_absent_v1",
  "http_server_error_v1",
  "dns_no_public_address_v1",
  "tracker_storage_before_choice_v1",
  "tracker_storage_after_reject_v1",
  "tracker_request_after_reject_v1",
  "tracker_identifier_after_reject_v1",
  "tracker_identifier_before_choice_v1",
  "tracker_identifier_candidate_before_choice_v1",
  "tracker_identifier_accredited_after_reject_v1",
  "no_notice_unexempt_cookies_before_choice_v1",
] as const);

/** Returns the shared immutable allowlist for a supported grouping version. */
export function getPublicAuditCausalRuleRefsV1(version: string): readonly string[] {
  if (version !== PUBLIC_AUDIT_FACT_GROUPING_VERSION_V1) {
    throw new Error("public_audit_causal_rule_version_unavailable");
  }
  return PUBLIC_AUDIT_CAUSAL_RULE_REFS_V1;
}
