import { describe, expect, it } from "vitest";
import {
  getPublicAuditCausalRuleRefsV1,
  PUBLIC_AUDIT_CAUSAL_RULE_REFS_V1,
} from "./public-audit-causal-rule-catalog-v1.js";
import { PUBLIC_AUDIT_FACT_GROUPING_VERSION_V1 } from "./public-audit-fact-groups-v2.js";

describe("public audit causal rule catalog v1", () => {
  it("registers only the specified requested-URL 404 rule", () => {
    expect(getPublicAuditCausalRuleRefsV1(PUBLIC_AUDIT_FACT_GROUPING_VERSION_V1))
      .toEqual(["requested_url_unavailable_404_v1", "tls_certificate_failure_v1", "tls_obsolete_protocols_v1", "https_redirect_missing_v1", "security_header_absent_v1", "http_server_error_v1", "dns_no_public_address_v1", "tracker_storage_before_choice_v1", "tracker_storage_after_reject_v1", "tracker_request_after_reject_v1", "tracker_identifier_after_reject_v1", "tracker_identifier_before_choice_v1", "tracker_identifier_candidate_before_choice_v1", "tracker_identifier_accredited_after_reject_v1", "no_notice_unexempt_cookies_before_choice_v1"]);
  });

  it("exposes a frozen allowlist", () => {
    expect(Object.isFrozen(PUBLIC_AUDIT_CAUSAL_RULE_REFS_V1)).toBe(true);
  });

  it("fails closed for unknown grouping versions", () => {
    expect(() => getPublicAuditCausalRuleRefsV1("future-grouping-v2"))
      .toThrow("public_audit_causal_rule_version_unavailable");
  });
});
