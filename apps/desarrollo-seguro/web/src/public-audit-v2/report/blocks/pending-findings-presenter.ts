import { removePublicAuditLegalConsequenceBlockV1, resolvePublicAuditFindingCopyV1, isPublicAuditAttemptedOnlyFindingV1 } from "@desarrolloseguro/core/public-audit-published-copy-v1";
import type { PublicAuditReport } from "../report-block.js";
import { resolvePublicAuditModelAdvisoryCopyV2 } from "../public-audit-model-advisory-copy-v2.js";
import { getCertaintyLabel, getIdentifierProofLabel, getPhaseLabel } from "../public-audit-report-copy.js";
import { findingObservedAt, resolveSourceTitles } from "./findings-shared.js";
import { measurementConditions } from "./measurement-conditions.js";

export type PendingCandidateModel = {
  findingId: string;
  title: string;
  description: string;
  certaintyAndPhase: string;
  identifierProof: string | null;
  /** Solo los candidatos legales muestran fecha y condiciones de medición. */
  measurement: { observedAt: string | null; conditions: string } | null;
};

export type ReviewHintModel = {
  advisoryRef: string;
  title: string;
  description: string;
  evidenceCount: number;
  sourceTitles: string[];
};

export type PendingFindingsModel = { candidates: PendingCandidateModel[]; hints: ReviewHintModel[] };

/** Prueba observada de una transmisión de identificador enlazada al candidato; sin fila publicada, nada. */
function identifierProof(report: PublicAuditReport, evidenceRefs: readonly string[]): string | null {
  if (!("evidence" in report)) return null;
  const row = report.evidence.find((item) => evidenceRefs.includes(item.evidenceRef) && item.type === "identifier_transmission");
  return row?.type === "identifier_transmission" ? getIdentifierProofLabel(row.proof) : null;
}

/** Candidatos y pistas de Luna: ninguno forma parte de la puntuación. Sin ninguno, el bloque no se pinta. */
export function selectPendingFindings(
  report: PublicAuditReport, include: (topic: { findingCode: string } | { summaryCode: string }) => boolean = () => true,
): PendingFindingsModel | null {
  const candidates = report.findings
    .filter((finding) => finding.status === "candidate" && include({ findingCode: finding.findingCode }))
    .map((finding): PendingCandidateModel => {
      const copy = resolvePublicAuditFindingCopyV1(finding.findingCode, finding.acceptedVersions,
        "evidence" in report && isPublicAuditAttemptedOnlyFindingV1(finding, report.evidence));
      return {
        findingId: finding.findingId,
        title: copy.title,
        description: removePublicAuditLegalConsequenceBlockV1(copy.description),
        certaintyAndPhase: `${getCertaintyLabel(finding.certainty)} · ${getPhaseLabel(finding.phase)}`,
        identifierProof: identifierProof(report, finding.evidenceRefs),
        measurement: finding.classification === "legal"
          ? { observedAt: findingObservedAt(report, finding), conditions: measurementConditions(report, finding) }
          : null,
      };
    });
  const hints = ("modelAdvisories" in report ? report.modelAdvisories : []).filter(({ summaryCode }) => include({ summaryCode })).map((advisory): ReviewHintModel => {
    const copy = resolvePublicAuditModelAdvisoryCopyV2(advisory.summaryCode);
    return {
      advisoryRef: advisory.advisoryRef,
      title: copy.title,
      description: copy.description,
      evidenceCount: advisory.evidenceRefs.length,
      sourceTitles: resolveSourceTitles(report, advisory.sourceRefs),
    };
  });
  return candidates.length === 0 && hints.length === 0 ? null : { candidates, hints };
}
