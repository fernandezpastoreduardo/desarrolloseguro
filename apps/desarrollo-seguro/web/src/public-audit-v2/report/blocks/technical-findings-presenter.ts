import type { PublicAuditReport } from "../report-block.js";
import { getCertaintyLabel, getFindingSeverityLabel, getPhaseLabel } from "../public-audit-report-copy.js";
import { getFindingTitle, resolveSourceTitles } from "./findings-shared.js";
import { securityHeaderFindingDescription, securityHeaderFindingText } from "./security-header-state.js";
import {
  examinedAddressSchemeForFindingCodeV1,
  fillPublicAuditExaminedAddressV1,
  removePublicAuditLegalConsequenceBlockV1,
  resolvePublicAuditFindingCopyV1,
} from "@desarrolloseguro/core/public-audit-published-copy-v1";

export type TechnicalFindingModel = {
  findingId: string;
  title: string;
  description: string;
  severityLabel: string;
  certaintyLabel: string;
  phaseLabel: string;
  sourceTitles: string[];
};

export type TechnicalFindingsModel = { findings: TechnicalFindingModel[] };

/** Hechos acreditados que no son legales (p. ej. certificado caducado). Sin ellos, no se pinta nada. */
export function selectTechnicalFindings(report: PublicAuditReport): TechnicalFindingsModel | null {
  const findings = report.findings
    .filter(({ status, classification }) => status === "accredited" && classification !== "legal")
    .map((finding): TechnicalFindingModel => ({
      findingId: finding.findingId,
      title: securityHeaderFindingText(report, finding)?.title ?? getFindingTitle(finding),
      description: securityHeaderFindingDescription(report, finding, fillPublicAuditExaminedAddressV1(
        removePublicAuditLegalConsequenceBlockV1(
          resolvePublicAuditFindingCopyV1(finding.findingCode, finding.acceptedVersions).description,
        ),
        report.hostname,
        examinedAddressSchemeForFindingCodeV1(finding.findingCode),
      )),
      severityLabel: getFindingSeverityLabel(finding.severity),
      certaintyLabel: getCertaintyLabel(finding.certainty),
      phaseLabel: getPhaseLabel(finding.phase),
      sourceTitles: resolveSourceTitles(report, finding.sourceRefs),
    }));
  return findings.length === 0 ? null : { findings };
}
