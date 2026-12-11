import { PUBLIC_AUDIT_CAUSAL_GROUPING_VERSION_V1 } from "@desarrolloseguro/core";
import { describe, expect, it } from "vitest";
import { UnconfiguredPublicAuditCausalRuleCatalog } from "./public-audit-causal-rule-catalog.js";

describe("unconfigured public audit causal rule catalog", () => {
  it("keeps V1 grouping explicitly allowlisted as empty until C3 registers rules", () => {
    expect(new UnconfiguredPublicAuditCausalRuleCatalog().getRuleRefs(PUBLIC_AUDIT_CAUSAL_GROUPING_VERSION_V1)).toEqual([]);
  });

  it("fails closed for an unknown grouping version", () => {
    expect(() => new UnconfiguredPublicAuditCausalRuleCatalog().getRuleRefs("future-grouping-v2"))
      .toThrow("public_audit_causal_rule_version_unavailable");
  });
});
