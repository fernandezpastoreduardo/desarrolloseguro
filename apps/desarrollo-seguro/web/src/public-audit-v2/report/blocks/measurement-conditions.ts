import {
  PUBLIC_AUDIT_AFTER_REJECT_INSTALLATION_TEXT_V1,
  PUBLIC_AUDIT_AFTER_REJECT_MEASUREMENT_PREFIX_V1,
  PUBLIC_AUDIT_AFTER_REJECT_OBSERVED_TEXT_V1,
  PUBLIC_AUDIT_AFTER_REJECT_TECHNOLOGY_PLACEHOLDER_V1,
  PUBLIC_AUDIT_AFTER_REJECT_UNCONFIRMED_PURPOSE_TEXT_V1,
  PUBLIC_AUDIT_BROWSER_MEASUREMENT_CONDITIONS_V1,
} from "../../legal-texts/approved-legal-texts.js";
import { quoteRejectButton } from "./after-reject-wording.js";
import { selectNoticeState } from "./notice-state.js";
import type { PublicAuditReport } from "../report-block.js";
import type { ReportFinding } from "./findings-shared.js";

/** Las condiciones de antes de elegir sin la frase sobre el aviso (la aprobada sin su última oración). */
const PASSIVE_CONDITIONS_WITHOUT_NOTICE = PUBLIC_AUDIT_BROWSER_MEASUREMENT_CONDITIONS_V1.replace(/ No se interactuó con el aviso de cookies\.$/u, "");

/** Único código que acredita una instalación ocurrida después de rechazar; `persists` ya existía antes. */
const INSTALLED_AFTER_REJECT_FINDING_CODE = "tracking_storage_appears_after_reject";

/** Nombres observados de cookies y claves citadas por el hallazgo en la fase `rejected`, sin repetir. */
function observedTechnologyNames(report: PublicAuditReport, finding: ReportFinding): string[] {
  if (!("evidence" in report)) return [];
  const names = report.evidence.flatMap((row) => {
    if (row.phase !== "rejected" || !finding.evidenceRefs.includes(row.evidenceRef)) return [];
    if (row.type === "cookie") return row.name ? [row.name] : [];
    if (row.type === "web_storage") return row.keyName ? [row.keyName] : [];
    return [];
  });
  return [...new Set(names)];
}

function afterRejectText(report: PublicAuditReport, finding: ReportFinding): string {
  if (finding.status === "candidate") return PUBLIC_AUDIT_AFTER_REJECT_UNCONFIRMED_PURPOSE_TEXT_V1;
  const names = finding.findingCode === INSTALLED_AFTER_REJECT_FINDING_CODE ? observedTechnologyNames(report, finding) : [];
  if (names.length === 0) return PUBLIC_AUDIT_AFTER_REJECT_OBSERVED_TEXT_V1;
  const list = new Intl.ListFormat("es-ES", { type: "conjunction" }).format(names.map((name) => `«${name}»`));
  return PUBLIC_AUDIT_AFTER_REJECT_INSTALLATION_TEXT_V1.replace(PUBLIC_AUDIT_AFTER_REJECT_TECHNOLOGY_PLACEHOLDER_V1, () => list);
}

/** Condiciones de medición de un hallazgo de navegador: las de antes de elegir o las de tras rechazar (dictamen 39, p.1). */
export function measurementConditions(report: PublicAuditReport, finding: ReportFinding): string {
  if (finding.phase !== "rejected") {
    // «No se interactuó con el aviso» presupone que lo hay: solo se conserva si se vio (SA-4, provisional).
    return selectNoticeState(report) === "visible" ? PUBLIC_AUDIT_BROWSER_MEASUREMENT_CONDITIONS_V1 : PASSIVE_CONDITIONS_WITHOUT_NOTICE;
  }
  return quoteRejectButton(`${PUBLIC_AUDIT_AFTER_REJECT_MEASUREMENT_PREFIX_V1} ${afterRejectText(report, finding)}`, report);
}
