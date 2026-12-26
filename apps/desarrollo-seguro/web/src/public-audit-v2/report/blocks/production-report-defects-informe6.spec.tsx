import { cleanup, render, screen, within } from "@testing-library/react";
import type { PublicAuditPublishedReportV2 } from "@desarrolloseguro/core/public-audit-published-report-v2";
import { CAP_TEXT_39 } from "@desarrolloseguro/core/public-audit-rubric-v4-copy";
import { afterEach, describe, expect, it } from "vitest";
import { legalPresentationReport } from "../../test-support/legal-report-fixture.js";
import { PublicAuditReportFindingsSection } from "../public-audit-report-findings-section.js";
import { buildConsentJourneyModel } from "./consent-journey-presenter.js";
import { selectKeyPoints } from "./key-points-presenter.js";
import { measurementConditions } from "./measurement-conditions.js";
import { selectSources } from "./sources-model.js";
import { selectTwoStorageFactsNote } from "./two-storage-facts.js";
import { VerdictBlock } from "./verdict-block.js";
import { selectVerdict } from "./verdict-presenter.js";
import { reportWithScoreV3 } from "./verdict-score-v3-fixtures.js";

/** Defectos vistos en informes reales (main 0ac93b9e): casarurallola.com y talentoypersonas.com. */
type Report = PublicAuditPublishedReportV2;

const CRITERION_39 = "El tope de 39 solo se aplica cuando dos cargas limpias y concordantes acreditan tanto la instalación previa de tecnologías sujetas a consentimiento como la ausencia observable de un mecanismo de consentimiento en la primera capa y durante el periodo de observación.";
const BUTTON = "Rechazar no esenciales";

const clicks = (...texts: (string | null)[]) =>
  texts.map((text, index) => ({ load: index + 1, text, mechanism: "first_layer" }));

/** Informe con cookies antes de elegir y el hallazgo tras el rechazo que se indique. */
function afterReject(code: string, consentClicks: unknown = clicks(BUTTON, BUTTON)): Report {
  const base = legalPresentationReport();
  const first = base.findings[0]!;
  return {
    ...base,
    ...(consentClicks === null ? {} : { consentClicks }),
    findings: [
      { ...first, status: "accredited", findingCode: "tracking_storage_before_choice" },
      { ...first, status: "accredited", findingId: "123e4567-e89b-42d3-a456-426614174299", findingCode: code, phase: "rejected" },
    ],
  } as unknown as Report;
}

const capped = (cap: 39 | 50, report: Report): Report => {
  const scored = reportWithScoreV3({ score: cap, appliedCap: cap });
  return { ...report, scoreV3: { ...scored.scoreV3!, appliedCapFindingRef: report.findings.at(-1)!.findingId } } as Report;
};

const capText = (report: Report): string => {
  const { container } = render(<VerdictBlock model={selectVerdict(report)} />);
  return container.querySelector(".ds-verdict__caps")!.textContent ?? "";
};

afterEach(cleanup);

describe("(1) «Normativa y procedimiento» con hallazgos jurídicos, sin legalConsequences (la API no las sirve)", () => {
  it("pinta el bloque común una vez", () => {
    const report: Record<string, unknown> = { ...legalPresentationReport() };
    delete report.legalConsequences;
    render(<PublicAuditReportFindingsSection report={report as unknown as Report} />);
    const region = screen.getByRole("region", { name: "Normativa y procedimiento" });
    expect(within(region).getByRole("link", { name: "procedimiento habilitado por Desarrollo Seguro" })).toBeInTheDocument();
  });

  it("el bloque no muestra cuantías ni clasificación sancionadora (dictamen 37 §6, amt2 §4)", () => {
    const report: Record<string, unknown> = { ...legalPresentationReport() };
    delete report.legalConsequences;
    render(<PublicAuditReportFindingsSection report={report as unknown as Report} />);
    const text = screen.getByRole("region", { name: "Normativa y procedimiento" }).textContent ?? "";
    expect(text).not.toMatch(/€|\beuros?\b|\bEUR\b|\d\s*%|\bmultas?\b|\bsanci[oó]n|infracci[oó]n leve|38\.4|39\.1|43\.1/iu);
  });
});

describe("(2) tope 39", () => {
  it("dice que la nota está limitada a 39 (dictamen 40 B3) y conserva el criterio (dictamen 44)", () => {
    const text = capText(capped(39, legalPresentationReport()));
    expect(text).toContain(CAP_TEXT_39);
    expect(text).toContain(CRITERION_39);
  });
});

describe("(3) el botón se nombra como se registró", () => {
  const report = afterReject("tracking_storage_persists_after_reject");
  const rejected = () => report.findings.at(-1)!;

  it("en el tope, los dos hechos, lo más importante, las condiciones y el recorrido", () => {
    const texts = [
      capText(capped(50, report)),
      selectTwoStorageFactsNote(report)!,
      selectKeyPoints(report).points.map(({ happens }) => happens).join(" "),
      measurementConditions(report, rejected()),
      buildConsentJourneyModel(report).map(({ caption }) => caption).join(" "),
    ];
    for (const text of texts) {
      expect(text).toContain(`«${BUTTON}»`);
      expect(text).not.toContain("«Rechazar»");
    }
  });

  it.each([
    ["sin clics publicados", null],
    ["sin texto legible", clicks(null, null)],
    ["distinto en cada carga", clicks(BUTTON, "Solo necesarias")],
  ])("%s: se mantiene «Rechazar»", (_name, consentClicks) => {
    const other = { ...afterReject("tracking_storage_persists_after_reject", consentClicks) };
    expect(selectTwoStorageFactsNote(other)).toContain("«Rechazar»");
  });
});

describe("(4) el tope y los dos hechos solo afirman lo acreditado", () => {
  it("con solo presencia tras rechazar no dice que se instalaran o transmitieran después", () => {
    const report = afterReject("tracking_storage_persists_after_reject");
    const cap = capText(capped(50, report));
    expect(cap).toContain("limitada a un máximo de 50 sobre 100");
    expect(cap).toContain("seguían presentes en el navegador");
    for (const text of [cap, selectTwoStorageFactsNote(report)!]) expect(text).not.toContain("continuaron instalándose");
    expect(selectTwoStorageFactsNote(report)).toContain("seguían presentes en el navegador");
  });

  it.each(["tracking_storage_appears_after_reject", "tracking_identifier_after_reject"])(
    "con %s acreditado se mantiene el literal del dictamen 44",
    (code) => {
      expect(capText(capped(50, afterReject(code)))).toContain("continuaron instalándose o transmitiéndose");
    },
  );
});

describe("(6) Fuentes en español", () => {
  it.each([
    ["OJ L 119, 4 May 2016", "DOUE L 119, 4 de mayo de 2016"],
    ["Consolidated text; informational consolidation", "Texto consolidado; consolidación de carácter informativo"],
    ["Consolidated text; last update published 2025-01-23; informational consolidation",
      "Texto consolidado; última actualización publicada el 23 de enero de 2025; consolidación de carácter informativo"],
    ["Guide updated May 2024", "Guía actualizada en mayo de 2024"],
    ["PA-00027-2024", "PA-00027-2024"],
  ])("revisión «%s»", (revision, shown) => {
    const base = legalPresentationReport();
    const source = { ...base.sources.at(-1)!, revision };
    const [item] = selectSources({ ...base, sources: [source] }).sources;
    expect(item!.details).toContainEqual({ term: "Revisión", value: shown });
    expect(item!.details).toContainEqual({ term: "Licencia", value: "El editor no la indica" });
  });
});
