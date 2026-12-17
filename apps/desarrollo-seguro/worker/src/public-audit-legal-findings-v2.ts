import type { PublicAuditRunV2, PublicAuditSourceV1 } from "@desarrolloseguro/core";
import { evaluatePublicAuditAfterRejectLegalFindingsV2 } from "./public-audit-after-reject-legal-findings-v2.js";
import {
  evaluatePublicAuditBeforeChoiceLegalFindingsV2,
  type PublicAuditBeforeChoiceLegalFindingsV2,
} from "./public-audit-before-choice-legal-findings-v2.js";
import { evaluatePublicAuditTrackerIdentifierAfterRejectFindingsV2 } from "./public-audit-tracker-identifier-after-reject-findings-v2.js";
import { evaluatePublicAuditTrackerRequestAfterRejectFindingsV2 } from "./public-audit-tracker-request-after-reject-findings-v2.js";

/**
 * Hallazgos de todas las reglas de rastreadores (antes de elegir y tras rechazar) sobre un run. Las reglas acreditadas
 * (cookies y almacenamiento) citan la fuente legal; el candidato de peticiones tras rechazar no tiene fuente ni
 * consecuencia y queda como hallazgo pendiente de revisión jurídica. Lo mismo para la petición con identificador.
 */
export function evaluatePublicAuditLegalFindingsV2(
  run: Pick<PublicAuditRunV2, "deterministicMeasurements">,
  createId: () => string,
): PublicAuditBeforeChoiceLegalFindingsV2 {
  const beforeChoice = evaluatePublicAuditBeforeChoiceLegalFindingsV2(run, createId);
  const afterReject = evaluatePublicAuditAfterRejectLegalFindingsV2(run, createId);
  const requestAfterReject = evaluatePublicAuditTrackerRequestAfterRejectFindingsV2(run, createId);
  const identifierAfterReject = evaluatePublicAuditTrackerIdentifierAfterRejectFindingsV2(run, createId);
  return {
    findings: [...beforeChoice.findings, ...afterReject.findings, ...requestAfterReject.findings, ...identifierAfterReject.findings],
    factGroups: [...beforeChoice.factGroups, ...afterReject.factGroups, ...requestAfterReject.factGroups, ...identifierAfterReject.factGroups],
    legalConsequences: [...beforeChoice.legalConsequences, ...afterReject.legalConsequences],
    sources: uniqueSources([...beforeChoice.sources, ...afterReject.sources]),
  };
}

function uniqueSources(sources: readonly PublicAuditSourceV1[]): PublicAuditSourceV1[] {
  const seen = new Map<string, PublicAuditSourceV1>();
  for (const source of sources) seen.set(`${source.sourceRef}\u0000${source.version}`, source);
  return [...seen.values()];
}
