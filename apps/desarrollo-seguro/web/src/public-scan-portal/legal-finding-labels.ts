import type { LegalCookieFinding } from "@desarrolloseguro/core/legal-cookie-findings";

const INFRINGEMENT_LABELS: Record<LegalCookieFinding["infringementClass"], string> = {
  minor: "Infracción leve",
};

const CURRENCY_SYMBOLS: Record<LegalCookieFinding["sanction"]["currency"], string> = {
  EUR: "€",
};

export function getLegalFindingInfringementLabel(finding: LegalCookieFinding): string {
  return INFRINGEMENT_LABELS[finding.infringementClass];
}

export function getLegalFindingPrecept(finding: LegalCookieFinding): string {
  return `LSSI, artículos ${finding.articles.map(({ article }) => article).join(", ")}`;
}

export function getLegalFindingMaximumLabel(finding: LegalCookieFinding): string {
  const { maximum, currency } = finding.sanction;
  return `Hasta ${maximum.toLocaleString("es-ES")} ${CURRENCY_SYMBOLS[currency]}`;
}
