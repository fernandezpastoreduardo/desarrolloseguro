import { createRoot } from "react-dom/client";
import { LegalFindingsBlock } from "../../src/public-audit-v2/report/blocks/legal-findings-block.js";
import { selectLegalFindings } from "../../src/public-audit-v2/report/blocks/legal-findings-presenter.js";
import type { PublicAuditReport } from "../../src/public-audit-v2/report/report-block.js";
import "../../src/app-theme.scss";
import "../../src/public-audit-v2/report/public-audit-report.scss";

// Montaje aislado del bloque de incumplimientos legales con un informe mínimo de fixture (el parser público no admite
// un hallazgo legal sin su cadena de medición, y el fixture completo arrastra código de Node que no corre en el
// navegador). Parámetros: ?case=accredited (hallazgo de ausencia de aviso) | inconclusive (regla A sola).
const OBSERVED_AT = "2026-12-10T10:00:00.000Z";
const EVIDENCE_REF = "123e4567-e89b-42d3-a456-426614174211";
const FINDING_ID = "123e4567-e89b-42d3-a456-426614174201";
const isAccredited = new URLSearchParams(location.search).get("case") === "accredited";

const report = {
  evidence: [{ evidenceRef: EVIDENCE_REF, type: "cookie", observedAt: OBSERVED_AT }],
  findings: [{
    findingId: FINDING_ID,
    findingCode: isAccredited ? "no_notice_unexempt_cookies_before_choice" : "tracking_storage_before_choice",
    classification: "legal", phase: "before_consent", status: "accredited", severity: "grave", certainty: "confirmed",
    evidenceRefs: [EVIDENCE_REF], sourceRefs: ["es-lssi"], legalBasisRefs: ["es-lssi"],
  }],
  sources: [{ sourceRef: "es-lssi", title: "Ley 34/2002 (texto consolidado)" }],
  legalConsequences: [{
    findingId: FINDING_ID,
    conductCode: isAccredited ? "unexempt_cookies_without_visible_consent" : "tracker_storage_without_consent",
    provisions: [{
      lawCode: "es-lssi", version: "es-lssi-v1", article: "38.4.g", classification: "administrative_offence",
      competentAuthority: { code: "aepd", sourceRefs: ["es-lssi"] }, actionRouteCode: "ex_officio_or_complaint",
      sanction: { currency: "EUR", minimumAmount: null, maximumAmount: 30000, percentageOfTurnover: null, conditionCodes: ["not_specified_in_source"] },
      sourceRefs: ["es-lssi"], reviewedAt: "2026-12-10T12:00:00.000Z",
    }],
  }],
} as unknown as PublicAuditReport;
const model = selectLegalFindings(report);

const preferLight = window.matchMedia("(prefers-color-scheme: light)").matches;
document.documentElement.setAttribute("data-theme", preferLight ? "light" : "dark");

const root = document.getElementById("root");
if (root === null) throw new Error("harness_root_missing");
createRoot(root).render(
  <div className="ds-audit-report">
    <main className="ds-audit-report__main" aria-label="Prueba aislada del bloque legal">
      <div className="ds-audit-report__columns">{model === null ? null : <LegalFindingsBlock model={model} />}</div>
    </main>
  </div>,
);
