import { PUBLIC_AUDIT_CAUSAL_GROUPING_VERSION_V1 } from "@desarrolloseguro/core";
import { describe, expect, it } from "vitest";
import { VersionedPublicAuditCausalRuleCatalog } from "./public-audit-causal-rule-catalog.js";

describe("versioned public audit causal rule catalog", () => {
  it("uses the reviewed Core allowlist for V1 grouping", () => {
    expect(new VersionedPublicAuditCausalRuleCatalog().getRuleRefs(PUBLIC_AUDIT_CAUSAL_GROUPING_VERSION_V1))
      .toEqual(["requested_url_unavailable_404_v1"]);
  });

  it("fails closed for an unknown grouping version", () => {
    expect(() => new VersionedPublicAuditCausalRuleCatalog().getRuleRefs("future-grouping-v2"))
      .toThrow("public_audit_causal_rule_version_unavailable");
  });
});
