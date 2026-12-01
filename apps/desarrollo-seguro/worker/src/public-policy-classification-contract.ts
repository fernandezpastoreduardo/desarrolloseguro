import type { ProviderLegalDataOrigin } from "@desarrolloseguro/core";

export type PublicPolicyClassification = {
  /** Only normalized IDs from the locally reviewed knowledge catalog. */
  providerIds: readonly string[];
  /** Provider IDs whose purpose is stated alongside that provider in the policy. */
  providersWithPurpose: readonly string[];
  /** Only normalized purpose IDs from the locally reviewed knowledge catalog. */
  purposeIds: readonly string[];
  /** Only normalized category IDs from the locally reviewed knowledge catalog. */
  categories: readonly string[];
  /** Provider-specific purpose identifiers found in the same visible text block. */
  declaredServices?: readonly { providerId: string; purposeIds: readonly string[] }[];
  /** Source text excerpt and explicit site-side facts; crawler adds document provenance. */
  siteStatements?: readonly {
    providerId: string;
    factId: string;
    value: boolean;
    basis: "explicit_claim";
    excerpt: string;
  }[];
  /** Literal site declarations; crawler attaches a source receipt to every claim. */
  legalContextClaims?: readonly (
    | { kind: "data_origin"; value: ProviderLegalDataOrigin; excerpt: string }
    | { kind: "audited_entity_is_controller" | "aepd_jurisdiction_is_established"; excerpt: string }
  )[];
  documentTitle?: string;
  /** True only for an explicit, cataloged anti-bot or access-denied page. */
  accessDenied?: boolean;
};
