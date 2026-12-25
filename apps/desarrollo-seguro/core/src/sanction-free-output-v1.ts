import type { ProviderDocumentationContradiction } from "./provider-documentation-contradictions.js";
import type { PublicServiceComparison } from "./public-service-comparison.js";

/** Artículos del RGPD que fijan la escala de multas (83 y 84, también con subapartados como «83(5)(b)»). Los de deber se mantienen. */
const SANCTION_ARTICLE = /^8[34](?!\d)/u;

type ProviderComparison = NonNullable<ProviderDocumentationContradiction["comparisons"]>[number];
type ProviderLegalFinding = NonNullable<ProviderComparison["legalFinding"]>;

/**
 * Hallazgo legal de la comparativa en salida pública (AMT2). Se construye con lista blanca de campos: un campo nuevo
 * del catálogo no se sirve por defecto.
 */
export type PublicProviderLegalFinding = {
  status: ProviderLegalFinding["status"];
  ruleId: ProviderLegalFinding["ruleId"];
  catalogVersion: ProviderLegalFinding["catalogVersion"];
  instrument: ProviderLegalFinding["instrument"];
  articles: readonly string[];
  authority: ProviderLegalFinding["authority"];
  officialSources: ProviderLegalFinding["officialSources"];
  supportingEvidence: ProviderLegalFinding["supportingEvidence"];
  supportingSources?: ProviderLegalFinding["supportingSources"];
};
export type PublicProviderComparison = Omit<ProviderComparison, "legalFinding"> & { legalFinding?: PublicProviderLegalFinding };
export type PublicProviderDocumentation = Omit<ProviderDocumentationContradiction, "comparisons"> & {
  comparisons: PublicProviderComparison[];
};
export type PublicServiceComparisonOutput = Omit<PublicServiceComparison, "providerDocumentation"> & {
  providerDocumentation?: PublicProviderDocumentation[];
};

/**
 * Proyecta la comparativa a la salida pública: sin escala (`sanction`), sin clasificación (`classification`,
 * `nationalClassification`) y sin artículos RGPD 83/84. No altera el almacenamiento.
 */
export function toPublicServiceComparisonWithoutSanctions(comparison: PublicServiceComparison): PublicServiceComparisonOutput {
  if (comparison.providerDocumentation === undefined) return comparison;
  return {
    ...comparison,
    providerDocumentation: comparison.providerDocumentation.map((documentation) => ({
      ...documentation,
      comparisons: documentation.comparisons.map(toPublicComparison),
    })),
  };
}

function toPublicComparison(comparison: ProviderComparison): PublicProviderComparison {
  const legalFinding = comparison.legalFinding;
  if (legalFinding === undefined) return comparison;
  return { ...comparison, legalFinding: toPublicLegalFinding(legalFinding) };
}

function toPublicLegalFinding(finding: ProviderLegalFinding): PublicProviderLegalFinding {
  return {
    status: finding.status,
    ruleId: finding.ruleId,
    catalogVersion: finding.catalogVersion,
    instrument: finding.instrument,
    articles: finding.articles.filter((article) => !SANCTION_ARTICLE.test(article)),
    authority: finding.authority,
    officialSources: finding.officialSources,
    supportingEvidence: finding.supportingEvidence,
    ...(finding.supportingSources === undefined ? {} : { supportingSources: finding.supportingSources }),
  };
}
