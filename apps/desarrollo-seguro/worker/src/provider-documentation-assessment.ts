import {
  compareProviderDocumentation,
  type ProviderDocumentationContradiction,
} from "@desarrolloseguro/core";
import type { ProviderCatalogSnapshot } from "@desarrolloseguro/persistence/provider-catalog";
import type { PublicServiceComparison, PublicServiceDeclarationEvidence, ProviderLegalEvidenceContext as CoreProviderLegalEvidenceContext } from "@desarrolloseguro/core";
import { buildProviderLegalEvidence, type ProviderLegalEvidenceContext } from "./provider-legal-evidence-builder.js";
import { readDocumentedFacts, readSourceEvidence } from "./provider-documentation-evidence-reader.js";

export function getProviderLegalEvidenceContexts(
  declarations: readonly PublicServiceDeclarationEvidence[] | undefined,
): Readonly<Record<string, CoreProviderLegalEvidenceContext>> {
  return Object.fromEntries((declarations ?? []).flatMap((declaration) =>
    declaration.legalEvidenceContext ? [[declaration.providerId, declaration.legalEvidenceContext] as const] : [],
  ));
}

export function assessCatalogProviderDocumentation(input: {
  declarations: readonly PublicServiceDeclarationEvidence[] | undefined;
  observedProviderIds?: readonly string[];
  linkedProviderIds?: readonly string[];
  legalEvidenceContexts?: Readonly<Record<string, ProviderLegalEvidenceContext>>;
  snapshot: ProviderCatalogSnapshot;
}): ProviderDocumentationContradiction[] {
  const declarations = input.declarations ?? [];
  const observedProviderIds = input.observedProviderIds ?? [];
  const linkedProviderIds = input.linkedProviderIds ?? [];
  if (declarations.length > 30 || observedProviderIds.length > 30 || linkedProviderIds.length > 40) return [];
  const declarationsByProvider = new Map(declarations.map((declaration) => [declaration.providerId, declaration]));
  const providerIds = [...new Set([...observedProviderIds, ...linkedProviderIds, ...declarations.map(({ providerId }) => providerId)])].slice(0, 30);
  const output: ProviderDocumentationContradiction[] = [];
  for (const providerId of providerIds) {
    const declaration = declarationsByProvider.get(providerId);
    const catalogProvider = input.snapshot.providerFacts.find((candidate) =>
      isRecord(candidate) && candidate.providerId === providerId,
    );
    const providerFacts = readDocumentedFacts(catalogProvider, input.snapshot);
    const disputedSiteStatement = declaration?.siteStatements?.find(({ factId }) => factId === "provider_receives_personal_data");
    const disputedProviderFact = providerFacts.find(({ factId }) => factId === "provider_receives_personal_data");
    const legalEvidence = disputedSiteStatement && disputedProviderFact
      ? buildProviderLegalEvidence(disputedSiteStatement, disputedProviderFact, input.legalEvidenceContexts?.[providerId])
      : undefined;
    const documentationStatus = isRecord(catalogProvider) && isDocumentationStatus(catalogProvider.documentationStatus)
      ? catalogProvider.documentationStatus
      : "source_not_localized";
    const comparison = compareProviderDocumentation({
      providerId,
      sourceStatus: documentationStatus === "located" ? "located"
        : documentationStatus === "source_unavailable" ? "unavailable" : "not_located",
      siteStatements: declaration?.siteStatements ?? [],
      providerFacts: documentationStatus === "located" ? providerFacts : [],
      ...(legalEvidence ? { legalEvidence } : {}),
      legalRules: input.snapshot.legalRules,
    });
    if (comparison) {
      const sourceEvidence = readSourceEvidence(providerId, catalogProvider, input.snapshot);
      output.push({ ...comparison, ...(sourceEvidence.length ? { sourceEvidence } : {}) });
    }
  }
  return output;
}

export function mergeProviderDocumentationComparison(
  base: PublicServiceComparison | null | undefined,
  providerDocumentation: readonly ProviderDocumentationContradiction[],
): PublicServiceComparison | null {
  if (!base) return null;
  const hasContradiction = providerDocumentation.some(({ status }) => status === "contradiction_confirmed");
  return {
    ...base,
    status: base.status === "fail" || hasContradiction ? "fail" : base.status,
    reasonCode: hasContradiction
      ? "provider_documentation_contradiction"
      : base.reasonCode,
    ...(providerDocumentation.length ? { providerDocumentation: [...providerDocumentation] } : {}),
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isDocumentationStatus(value: unknown): value is "located" | "source_unavailable" | "source_not_localized" {
  return value === "located" || value === "source_unavailable" || value === "source_not_localized";
}
