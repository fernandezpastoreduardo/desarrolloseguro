import type { PublicAuditReport } from "../../report-block.js";
import { buildConsentStageModel } from "../consent-journey-stage-presenter.js";
import type { KeyFact } from "./key-fact.js";

/**
 * (b) No se exigía aviso: el mismo párrafo que enseña la etapa de consentimiento (A1 o su sustituto cuando se vio un
 * aviso o una preferencia), para no decir aquí algo distinto.
 */
export function selectNoNoticeFact(report: PublicAuditReport): KeyFact | null {
  const stage = buildConsentStageModel(report);
  if (stage?.status !== "not_applicable") return null;
  return { id: "no-notice-required", pictogram: "shield", tag: null, title: null, sentences: [stage.paragraphs[0]!] };
}
