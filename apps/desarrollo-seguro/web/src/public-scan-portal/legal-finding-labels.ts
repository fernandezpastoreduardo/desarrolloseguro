import type { PublicLegalCookieFinding } from "@desarrolloseguro/core/legal-cookie-findings";

/**
 * Único precepto que la web muestra en un hallazgo legal (AMT1, dictamen 37 §6): el deber incumplido, art. 22.2 LSSI.
 * Los artículos sancionadores que pueda contener un dato almacenado (38.4.g, 39.1.c, 43.1) no se muestran.
 */
const PUBLISHED_PRECEPT_ARTICLE = "22.2";

export function getLegalFindingPublishedArticles(finding: PublicLegalCookieFinding): PublicLegalCookieFinding["articles"] {
  return finding.articles.filter(({ article }) => article === PUBLISHED_PRECEPT_ARTICLE);
}

export function getLegalFindingPrecept(): string {
  return `LSSI, artículo ${PUBLISHED_PRECEPT_ARTICLE}`;
}
