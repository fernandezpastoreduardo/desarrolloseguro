import { expect } from "vitest";

/** Claves que solo existen para cuantías, artículos sancionadores o consecuencias legales publicadas. */
const SANCTION_ONLY_KEYS = new Set([
  "sanction", "minimumAmount", "maximumAmount", "percentageOfTurnover", "conditionCodes", "provisions",
  "legalConsequences", "infringementClass", "nationalClassification", "competentAuthority", "actionRouteCode",
]);
/** Valores de clasificación sancionadora. La clasificación de hallazgos («legal», «privacy») no es sancionadora. */
const SANCTION_CLASSIFICATIONS = new Set(["infringement", "administrative_offence", "civil_liability"]);
/** Artículos sancionadores de los textos publicados (RGPD 83/84, LSSI 38.4 y 39.1, 43.1). */
const SANCTION_ARTICLE = /^(83|84|38\.4|39\.1|43\.1)(\D|$)/u;

/** Devuelve la ruta de cada valor con cuantía, artículo sancionador o clasificación sancionadora. */
export function sanctionDataPaths(value: unknown, path = "$"): string[] {
  if (Array.isArray(value)) return value.flatMap((item, index) => sanctionDataPaths(item, `${path}[${index}]`));
  if (typeof value !== "object" || value === null) return [];
  return Object.entries(value).flatMap(([key, child]) => {
    const here = `${path}.${key}`;
    const hits: string[] = [];
    if (SANCTION_ONLY_KEYS.has(key)) hits.push(here);
    if (key === "classification" && typeof child === "string" && SANCTION_CLASSIFICATIONS.has(child)) hits.push(here);
    // El artículo infringido (LSSI 22.2) sí se sirve; solo son sancionadores los de SANCTION_ARTICLE.
    if ((key === "article" || key === "articles") && sanctionArticleIn(child)) hits.push(here);
    return [...hits, ...sanctionDataPaths(child, here)];
  });
}

function sanctionArticleIn(value: unknown): boolean {
  if (typeof value === "string") return SANCTION_ARTICLE.test(value);
  if (Array.isArray(value)) return value.some(sanctionArticleIn);
  return false;
}

/** Falla si la respuesta (v1 o v2) contiene cuantías, artículos sancionadores o clasificación sancionadora. */
export function expectNoSanctionData(response: unknown): void {
  expect(sanctionDataPaths(response)).toEqual([]);
}
