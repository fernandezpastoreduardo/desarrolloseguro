import { PUBLIC_AUDIT_CAUSAL_GROUPING_VERSION_V1 } from "@desarrolloseguro/core";

export type PublicAuditCausalRuleCatalog = {
  getRuleRefs(version: string): readonly string[];
};

/**
 * No causal rules are registered for public reads yet. An empty allowlist keeps
 * V1 reports readable and lets V2 reports without groups validate; V2 groups
 * fail closed until the producer and API share a reviewed versioned registry.
 */
export class UnconfiguredPublicAuditCausalRuleCatalog implements PublicAuditCausalRuleCatalog {
  getRuleRefs(version: string): readonly string[] {
    if (version !== PUBLIC_AUDIT_CAUSAL_GROUPING_VERSION_V1) {
      throw new Error("public_audit_causal_rule_version_unavailable");
    }
    return [];
  }
}
