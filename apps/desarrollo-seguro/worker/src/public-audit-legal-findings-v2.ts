import type { PublicAuditPublishedEvidenceV1, PublicAuditRunV2, PublicAuditSourceV1 } from "@desarrolloseguro/core";
import { evaluatePublicAuditAfterRejectLegalFindingsV2 } from "./public-audit-after-reject-legal-findings-v2.js";
import {
  evaluatePublicAuditBeforeChoiceLegalFindingsV2,
  type PublicAuditBeforeChoiceLegalFindingsV2,
} from "./public-audit-before-choice-legal-findings-v2.js";
import { evaluatePublicAuditTrackerIdentifierAfterRejectFindingsV2 } from "./public-audit-tracker-identifier-after-reject-findings-v2.js";
import { evaluatePublicAuditTrackerIdentifierAccreditedAfterRejectLegalFindingsV2 } from "./public-audit-tracker-identifier-accredited-after-reject-legal-findings-v2.js";
import { evaluatePublicAuditTrackerIdentifierBeforeChoiceLegalFindingsV2 } from "./public-audit-tracker-identifier-before-choice-legal-findings-v2.js";
import { evaluatePublicAuditTrackerIdentifierCandidateFindingsV2 } from "./public-audit-tracker-identifier-candidate-before-choice-findings-v2.js";
import { evaluatePublicAuditTrackerRequestAfterRejectFindingsV2 } from "./public-audit-tracker-request-after-reject-findings-v2.js";

/**
 * Hallazgos de todas las reglas de rastreadores (antes de elegir y tras rechazar) sobre un run. Las reglas acreditadas
 * (cookies, almacenamiento e identificadores transmitidos antes de elegir) citan la fuente legal; el candidato de
 * peticiones tras rechazar no tiene fuente ni consecuencia y queda como hallazgo candidato. Lo mismo para la petición
 * con parámetro identificador y para la transmisión de identificador antes de elegir. `identifierEvidence` son las filas
 * publicadas de la medición sin cookies antes de elegir: sus pruebas «almacenado» y «ambas» producen hallazgo acreditado y
 * la prueba «repetido» produce candidato. Sin medición `measured` no aportan hallazgos.
 */
export function evaluatePublicAuditLegalFindingsV2(
  run: Pick<PublicAuditRunV2, "deterministicMeasurements">,
  createId: () => string,
  identifierEvidence: readonly PublicAuditPublishedEvidenceV1[] = [],
  /** `publicAuditSingleScoreBeforeChoiceAccreditedV1` sobre el aviso medido. */
  beforeChoiceAccredited = false,
): PublicAuditBeforeChoiceLegalFindingsV2 & { installedBeforeChoiceWithheld: boolean } {
  const measured = evaluatePublicAuditBeforeChoiceLegalFindingsV2(run, createId);
  // Dictamen 44: fuera de sus dos casos la instalación previa es un hecho (evidencia), no un hallazgo.
  const beforeChoice = beforeChoiceAccredited ? measured : { findings: [], factGroups: [], legalConsequences: [], sources: [] };
  const identifierAccredited = evaluatePublicAuditTrackerIdentifierBeforeChoiceLegalFindingsV2(identifierEvidence, createId);
  const identifierCandidate = evaluatePublicAuditTrackerIdentifierCandidateFindingsV2(identifierEvidence, createId);
  const identifierAcceptedAfterReject = evaluatePublicAuditTrackerIdentifierAccreditedAfterRejectLegalFindingsV2(identifierEvidence, createId);
  const afterReject = evaluatePublicAuditAfterRejectLegalFindingsV2(run, createId);
  const requestAfterReject = evaluatePublicAuditTrackerRequestAfterRejectFindingsV2(run, createId);
  const identifierAfterReject = evaluatePublicAuditTrackerIdentifierAfterRejectFindingsV2(run, createId);
  return {
    installedBeforeChoiceWithheld: !beforeChoiceAccredited && measured.findings.length > 0,
    findings: [
      ...beforeChoice.findings, ...identifierAccredited.findings, ...afterReject.findings, ...requestAfterReject.findings,
      ...identifierAfterReject.findings, ...identifierCandidate.findings, ...identifierAcceptedAfterReject.findings,
    ],
    factGroups: [
      ...beforeChoice.factGroups, ...identifierAccredited.factGroups, ...afterReject.factGroups, ...requestAfterReject.factGroups,
      ...identifierAfterReject.factGroups, ...identifierCandidate.factGroups, ...identifierAcceptedAfterReject.factGroups,
    ],
    legalConsequences: [
      ...beforeChoice.legalConsequences, ...identifierAccredited.legalConsequences, ...afterReject.legalConsequences,
      ...identifierAcceptedAfterReject.legalConsequences,
    ],
    sources: uniqueSources([
      ...beforeChoice.sources, ...identifierAccredited.sources, ...afterReject.sources, ...identifierAcceptedAfterReject.sources,
    ]),
  };
}

function uniqueSources(sources: readonly PublicAuditSourceV1[]): PublicAuditSourceV1[] {
  const seen = new Map<string, PublicAuditSourceV1>();
  for (const source of sources) seen.set(`${source.sourceRef}\u0000${source.version}`, source);
  return [...seen.values()];
}
