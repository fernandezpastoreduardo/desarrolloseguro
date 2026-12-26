import type { PublicAuditReport } from "../../report-block.js";
import type { KeyFact } from "./key-fact.js";
import { selectNoNoticeFact } from "./no-notice-fact.js";
import { selectPartnersFact } from "./partners-fact.js";
import { selectRejectAlternativeFact } from "./reject-alternative-fact.js";
import { selectSpeedFact } from "./speed-fact.js";
import { selectTechnicalFacts, type TechnicalFact } from "./technical-facts.js";
import { selectThirdPartyFact } from "./third-party-fact.js";

/** Tope de «Lo que debes saber» contando los jurídicos, que salen todos aunque lo superen. */
export const KEY_FACTS_TOTAL = 4;

export type KeyFactsSelection = {
  readonly facts: readonly KeyFact[];
  /** Hallazgos técnicos que no caben tras otro técnico que sí salió. */
  readonly omittedTechnical: number;
};

/** Orden aprobado (R15) y tope: los hechos no jurídicos solo entran mientras el total no pase de cuatro. */
export function selectKeyFacts(report: PublicAuditReport, rejectStatedByScore: boolean): KeyFactsSelection {
  const legal = report.findings.filter(({ status, classification }) => status === "accredited" && classification === "legal").length;
  const technical = selectTechnicalFacts(report);
  const ordered: (KeyFact | TechnicalFact)[] = [
    selectRejectAlternativeFact(report, rejectStatedByScore),
    selectNoNoticeFact(report),
    selectThirdPartyFact(report),
    selectPartnersFact(report),
    ...technical,
    selectSpeedFact(report),
  ].filter((fact) => fact !== null);
  const facts = ordered.slice(0, Math.max(0, KEY_FACTS_TOTAL - legal));
  const shown = technical.filter((fact) => facts.includes(fact));
  const omittedTechnical = shown.length === 0 ? 0
    : technical.filter((fact) => !facts.includes(fact)).reduce((total, fact) => total + fact.findings, 0);
  return { facts, omittedTechnical };
}
