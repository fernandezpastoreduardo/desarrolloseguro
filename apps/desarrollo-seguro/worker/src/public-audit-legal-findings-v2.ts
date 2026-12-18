import type { PublicAuditPublishedEvidenceV1, PublicAuditRunV2, PublicAuditSourceV1 } from "@desarrolloseguro/core";
import { evaluatePublicAuditAfterRejectLegalFindingsV2 } from "./public-audit-after-reject-legal-findings-v2.js";
import {
  evaluatePublicAuditBeforeChoiceLegalFindingsV2,
  type PublicAuditBeforeChoiceLegalFindingsV2,
} from "./public-audit-before-choice-legal-findings-v2.js";
import { evaluatePublicAuditTrackerIdentifierAfterRejectFindingsV2 } from "./public-audit-tracker-identifier-after-reject-findings-v2.js";
import { evaluatePublicAuditTrackerIdentifierBeforeChoiceLegalFindingsV2 } from "./public-audit-tracker-identifier-before-choice-legal-findings-v2.js";
import { evaluatePublicAuditTrackerRequestAfterRejectFindingsV2 } from "./public-audit-tracker-request-after-reject-findings-v2.js";

/**
 * Hallazgos de todas las reglas de rastreadores (antes de elegir y tras rechazar) sobre un run. Las reglas acreditadas
 * (cookies, almacenamiento e identificadores transmitidos antes de elegir) citan la fuente legal; el candidato de
 * peticiones tras rechazar no tiene fuente ni consecuencia y queda como hallazgo candidato. Lo mismo para la petición
 * con parámetro identificador. `identifierEvidence` son las filas publicadas de la medición sin cookies antes de
 * elegir (C3b-2); sin medición `measured` no aportan hallazgos.
 */
export function evaluatePublicAuditLegalFindingsV2(
  run: Pick<PublicAuditRunV2, "deterministicMeasurements">,
  createId: () => string,
  identifierEvidence: readonly PublicAuditPublishedEvidenceV1[] = [],
): PublicAuditBeforeChoiceLegalFindingsV2 {
  const beforeChoice = evaluatePublicAuditBeforeChoiceLegalFindingsV2(run, createId);
  const identifierBeforeChoice = evaluatePublicAuditTrackerIdentifierBeforeChoiceLegalFindingsV2(identifierEvidence, createId);
  const afterReject = evaluatePublicAuditAfterRejectLegalFindingsV2(run, createId);
  const requestAfterReject = evaluatePublicAuditTrackerRequestAfterRejectFindingsV2(run, createId);
  const identifierAfterReject = evaluatePublicAuditTrackerIdentifierAfterRejectFindingsV2(run, createId);
  return {
    findings: [...beforeChoice.findings, ...identifierBeforeChoice.findings, ...afterReject.findings, ...requestAfterReject.findings, ...identifierAfterReject.findings],
    factGroups: [...beforeChoice.factGroups, ...identifierBeforeChoice.factGroups, ...afterReject.factGroups, ...requestAfterReject.factGroups, ...identifierAfterReject.factGroups],
    legalConsequences: [...beforeChoice.legalConsequences, ...identifierBeforeChoice.legalConsequences, ...afterReject.legalConsequences],
    sources: uniqueSources([...beforeChoice.sources, ...identifierBeforeChoice.sources, ...afterReject.sources]),
  };
}

function uniqueSources(sources: readonly PublicAuditSourceV1[]): PublicAuditSourceV1[] {
  const seen = new Map<string, PublicAuditSourceV1>();
  for (const source of sources) seen.set(`${source.sourceRef}\u0000${source.version}`, source);
  return [...seen.values()];
}
