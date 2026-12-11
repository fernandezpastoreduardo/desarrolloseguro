import { getPublicAuditCausalRuleRefsV1 } from "@desarrolloseguro/core";

export type PublicAuditCausalRuleCatalog = {
  getRuleRefs(version: string): readonly string[];
};

/** Reads the Core allowlist shared by public-audit producers and consumers. */
export class VersionedPublicAuditCausalRuleCatalog implements PublicAuditCausalRuleCatalog {
  getRuleRefs(version: string): readonly string[] {
    return getPublicAuditCausalRuleRefsV1(version);
  }
}
