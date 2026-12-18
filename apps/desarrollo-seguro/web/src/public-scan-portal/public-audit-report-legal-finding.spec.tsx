import { cleanup, render, screen, within } from "@testing-library/react";
import type { PublicAuditPublishedReportV2 } from "@desarrolloseguro/core/public-audit-published-report-v2";
import { afterEach, describe, expect, it } from "vitest";
import { PublicAuditReportFindingsSection } from "./public-audit-report-findings-section.js";
import { publicAuditReportV2Fixture } from "./public-audit-report-test-fixture.js";
import { PUBLIC_AUDIT_LEGAL_CONSEQUENCE_BLOCK_V1 } from "@desarrolloseguro/core/public-audit-published-copy-v1";

const FINDING_ID = "123e4567-e89b-42d3-a456-426614174201";
const COOKIE_EVIDENCE_REF = "123e4567-e89b-42d3-a456-426614174211";
const OBSERVED_AT = "2026-12-10T10:00:00.000Z";

/**
 * Presentation-only report: the public parser does not accept a legal finding without its measurement chain
 * (cookie rows plus causal validation), which is out of scope here. The findings section does not re-parse the DTO,
 * so the legal finding and its consequence are attached to a parser-valid report in memory.
 */
type LegalVariant = {
  findingCode: string;
  phase: "before_consent" | "rejected";
  conductCode: string;
};
const BEFORE_CHOICE_VARIANT: LegalVariant = {
  findingCode: "tracking_storage_before_choice", phase: "before_consent", conductCode: "tracker_storage_without_consent",
};

function legalPresentationReport(
  observedAt: string | null = OBSERVED_AT,
  variant: LegalVariant = BEFORE_CHOICE_VARIANT,
): PublicAuditPublishedReportV2 {
  const base = publicAuditReportV2Fixture("complete");
  const cookieRow: Record<string, unknown> = { ...base.evidence[0], evidenceRef: COOKIE_EVIDENCE_REF, type: "cookie" };
  if (observedAt === null) delete cookieRow.observedAt;
  else cookieRow.observedAt = observedAt;
  return {
    ...base,
    evidence: [cookieRow, ...base.evidence.slice(1)],
    findings: base.findings.map((finding) => ({
      ...finding,
      findingCode: variant.findingCode,
      phase: variant.phase,
      classification: "legal",
      severity: "grave",
      evidenceRefs: [COOKIE_EVIDENCE_REF],
      sourceRefs: ["es-lssi"],
      legalBasisRefs: ["es-lssi"],
    })),
    sources: [...base.sources, {
      sourceRef: "es-lssi",
      version: "es-lssi-v1",
      kind: "legal_primary",
      issuer: "Boletín Oficial del Estado",
      title: "Ley 34/2002 (texto consolidado)",
      url: "https://www.boe.es/eli/es/l/2002/07/11/34/con",
      jurisdiction: "ES",
      language: "es",
      revision: "Consolidated text; informational consolidation",
      license: "not-stated-by-publisher",
      retrievedAt: "2026-12-10T12:00:00.000Z",
      reviewedAt: "2026-12-10T12:00:00.000Z",
    }],
    legalConsequences: [{
      findingId: FINDING_ID,
      conductCode: variant.conductCode,
      provisions: [{
        lawCode: "es-lssi",
        version: "es-lssi-v1",
        article: "38.4.g",
        classification: "administrative_offence",
        competentAuthority: { code: "aepd", sourceRefs: ["es-lssi"] },
        actionRouteCode: "ex_officio_or_complaint",
        sanction: {
          currency: "EUR",
          minimumAmount: null,
          maximumAmount: 30000,
          percentageOfTurnover: null,
          conditionCodes: ["not_specified_in_source"],
        },
        sourceRefs: ["es-lssi"],
        reviewedAt: "2026-12-10T12:00:00.000Z",
      }],
    }],
  } as unknown as PublicAuditPublishedReportV2;
}

describe("accredited legal finding presentation", () => {
  afterEach(cleanup);

  it("names the finding as an accredited legal breach once, without a doubled prefix", () => {
    render(<PublicAuditReportFindingsSection report={legalPresentationReport()} />);

    const headings = screen.getAllByRole("heading", { level: 3, name: /Cookies de seguimiento antes de elegir/iu });
    expect(headings.map((heading) => heading.textContent)).toEqual([
      "Incumplimiento legal acreditado: cookies de seguimiento antes de elegir",
    ]);
    expect(screen.queryByText(/Incumplimiento legal acreditado: Incumplimiento legal acreditado/u)).not.toBeInTheDocument();
  });

  it("shows precepto, competent authority and action route once, with the common legal block as the only fine notice", () => {
    const { container } = render(<PublicAuditReportFindingsSection report={legalPresentationReport()} />);

    const legal = screen.getByRole("heading", { name: "Incumplimientos legales acreditados y consecuencias previstas" }).closest("section")!;
    expect(within(legal).getByText(/Conducta:/u).closest("p")).toHaveTextContent(
      "Conducta: Instalación observada de cookies o almacenamiento de seguimiento antes de cualquier elección de consentimiento.",
    );
    expect(within(legal).getByText(/Precepto:/u).closest("p")).toHaveTextContent("Precepto: Ley 34/2002 (texto consolidado), art. 38.4.g.");
    expect(within(legal).getByText(/Clasificación:/u).closest("p")).toHaveTextContent("Clasificación: infracción administrativa.");
    const provision = within(legal).getByText(/Precepto:/u).closest("article")!;
    expect(within(provision).queryByText(/Calificación legal:/u)).toBeNull();
    expect(within(provision).queryByText(/Organismo competente:/u)).toBeNull();
    expect(within(provision).getByText(/Vía de actuación:/u).closest("p")).toHaveTextContent("De oficio o por denuncia; la denuncia no es requisito.");
    const block = within(legal).getAllByText(PUBLIC_AUDIT_LEGAL_CONSEQUENCE_BLOCK_V1);
    expect(block).toHaveLength(1);
    expect(block[0]).toHaveTextContent("Multa máxima legal: 30.000 €, conforme al artículo 39.1.c.");
    expect(block[0]).toHaveTextContent("no se acumula automáticamente con otros hallazgos.");
    expect(within(legal).queryByText(/Multa máxima prevista:/u)).not.toBeInTheDocument();
    expect(within(legal).queryByText(/Escala económica/u)).not.toBeInTheDocument();
    expect(container.textContent?.match(/Multa máxima/gu)).toHaveLength(1);
    expect(container.textContent?.match(/Calificación legal:/gu)).toHaveLength(1);
    expect(container.textContent?.match(/Organismo competente:/gu)).toHaveLength(1);
  });

  it("shows the common block once with observation date, methodology versions, legal evidence refs and the rectification route", () => {
    render(<PublicAuditReportFindingsSection report={legalPresentationReport()} />);
    const legal = screen.getByRole("heading", { name: "Incumplimientos legales acreditados y consecuencias previstas" }).closest("section")!;
    expect(within(legal).getByText("Fecha de observación").closest("div")).toHaveTextContent("10 dic 2026, 10:00 UTC");
    expect(within(legal).getByText("Versión de metodología").closest("div")).toHaveTextContent(
      "Reglas public-audit-rules-v1 · Rúbrica public-audit-rubric-v2",
    );
    const refs = within(legal).getByRole("list", { name: "Referencias de evidencia de los hallazgos legales" });
    expect(within(refs).getAllByRole("listitem").map((item) => item.textContent)).toEqual([COOKIE_EVIDENCE_REF]);
    expect(within(legal).getByText(/Referencias de evidencia usadas por los hallazgos legales/u)).toBeInTheDocument();
    const link = within(legal).getByRole("link", { name: "procedimiento habilitado por Desarrollo Seguro" });
    expect(link).toHaveAttribute("href", "/desarrollo-seguro/metodologia.html#si-un-informe-es-erroneo");
    expect(link.closest("p")?.textContent).toBe(
      "Los hallazgos se fundamentan en evidencias técnicas obtenidas durante la auditoría y en la metodología vigente en la fecha indicada. El titular del servicio puede solicitar su revisión o rectificación mediante el procedimiento habilitado por Desarrollo Seguro.",
    );
    expect(within(legal).getAllByText(PUBLIC_AUDIT_LEGAL_CONSEQUENCE_BLOCK_V1)).toHaveLength(1);
  });

  it("labels the audit completion date when the cited evidence has no observation date", () => {
    render(<PublicAuditReportFindingsSection report={legalPresentationReport(null)} />);
    const legal = screen.getByRole("heading", { name: "Incumplimientos legales acreditados y consecuencias previstas" }).closest("section")!;
    expect(within(legal).getByText("Fecha de observación").closest("div")).toHaveTextContent(
      "fecha de finalización de la auditoría; las evidencias citadas no tienen fecha de observación",
    );
  });

  it("lists each legal finding with its own text only, without the common legal block", () => {
    const { container } = render(<PublicAuditReportFindingsSection report={legalPresentationReport()} />);
    const finding = screen.getByRole("heading", { level: 3, name: /cookies de seguimiento antes de elegir/iu }).closest("li")!;
    expect(within(finding).getByText(/instalación observada de cookies/u)).toBeInTheDocument();
    expect(within(finding).queryByText(/Calificación legal/u)).toBeNull();
    expect(within(finding).queryByText(/Multa/u)).toBeNull();
    expect(within(finding).queryByText(/no se acumula/u)).toBeNull();
    expect(container.textContent?.match(/no se acumula automáticamente/gu)).toHaveLength(1);
  });

  it("keeps the wording contundent: a legal breach, never a signal or a risk", () => {
    const { container } = render(<PublicAuditReportFindingsSection report={legalPresentationReport()} />);
    expect(container.textContent).not.toMatch(/señal|riesgo/iu);
  });

  it("separates the internal severity from the legal qualification and never calls the breach grave", () => {
    const { container } = render(<PublicAuditReportFindingsSection report={legalPresentationReport()} />);
    const finding = screen.getByRole("heading", { level: 3, name: /cookies de seguimiento antes de elegir/iu }).closest("li")!;
    expect(within(finding).getByText("Severidad del informe (criterio interno)").closest("div")).toHaveTextContent("Grave");
    expect(container.textContent).not.toMatch(/gravedad/iu);
    expect(container.textContent).not.toMatch(/acceso a cookies/iu);
    const legal = screen.getByRole("heading", { name: "Incumplimientos legales acreditados y consecuencias previstas" }).closest("section")!;
    expect(legal.textContent).not.toMatch(/grave/iu);
  });

  it("shows the observation date, the clean-profile conditions and the measured-fact disclaimer beside the finding", () => {
    render(<PublicAuditReportFindingsSection report={legalPresentationReport()} />);
    const finding = screen.getByRole("heading", { level: 3, name: /cookies de seguimiento antes de elegir/iu }).closest("li")!;
    expect(within(finding).getByText(/Fecha de observación:/u).closest("p")).toHaveTextContent("UTC.");
    expect(within(finding).getByText(/Condiciones de medición:/u).closest("p")).toHaveTextContent(
      "perfil limpio, sin historial ni cookies previas. No se interactuó con el aviso de cookies.",
    );
    expect(within(finding).getByText(/Es un hecho medido, no una resolución sancionadora\./u)).toHaveTextContent(
      "La calificación definitiva corresponde a la Agencia Española de Protección de Datos (AEPD).",
    );
    expect(within(finding).getByText(/Es un hecho medido/u)).toHaveTextContent("artículo 22.2 de la LSSI.");
  });

  it("says the observation date is unavailable instead of inventing one", () => {
    render(<PublicAuditReportFindingsSection report={legalPresentationReport(null)} />);
    const finding = screen.getByRole("heading", { level: 3, name: /cookies de seguimiento antes de elegir/iu }).closest("li")!;
    expect(within(finding).getByText("Fecha de observación no disponible.")).toBeInTheDocument();
    expect(within(finding).queryByText(/Fecha de observación:/u)).not.toBeInTheDocument();
  });

  it.each([
    ["tracking_storage_persists_after_reject", "Incumplimiento legal acreditado: almacenamiento de seguimiento sin consentimiento que persiste tras el rechazo",
      "Dicho almacenamiento continuaba presente después de rechazarlo."],
    ["tracking_storage_appears_after_reject", "Incumplimiento legal acreditado: instalación de almacenamiento de seguimiento sin consentimiento tras el rechazo",
      "Después de ejecutar el rechazo del consentimiento se acreditó la instalación"],
  ])("presents the after-reject code %s with its own title, the rejected phase and its conduct", (findingCode, title, explanation) => {
    const report = legalPresentationReport(OBSERVED_AT, {
      findingCode, phase: "rejected", conductCode: "tracker_storage_after_reject",
    });
    render(<PublicAuditReportFindingsSection report={report} />);
    const finding = screen.getByRole("heading", { level: 3, name: title }).closest("li")!;
    expect(within(finding).getByText(explanation, { exact: false })).toBeInTheDocument();
    expect(within(finding).getByText("Fase").closest("div")).toHaveTextContent("Tras rechazar");
    const legal = screen.getByRole("heading", { name: "Incumplimientos legales acreditados y consecuencias previstas" }).closest("section")!;
    expect(within(legal).getByText(/Conducta:/u).closest("p")).toHaveTextContent(
      "Conducta: Cookies o almacenamiento de seguimiento presentes tras rechazar el consentimiento.",
    );
  });

  it("presents the accredited identifier finding in the accredited list and its legal block, not in the pending section", () => {
    const report = legalPresentationReport(OBSERVED_AT, {
      findingCode: "tracking_identifier_before_choice", phase: "before_consent", conductCode: "tracker_identifier_without_consent",
    });
    render(<PublicAuditReportFindingsSection report={report} />);
    const finding = screen.getByRole("heading", {
      level: 3,
      name: "Incumplimiento legal acreditado: acceso a identificadores de seguimiento sin consentimiento",
    }).closest("li")!;
    expect(within(finding).getByText("Acreditado")).toBeInTheDocument();
    expect(within(finding).getByText(/Durante la navegación analizada, sin haberse otorgado consentimiento/u)).toBeInTheDocument();
    expect(within(finding).getByText(/Es un hecho medido, no una resolución sancionadora\./u)).toBeInTheDocument();
    expect(screen.queryByText(/Pendiente de confirmar/u)).toBeNull();
    const legal = screen.getByRole("heading", { name: "Incumplimientos legales acreditados y consecuencias previstas" }).closest("section")!;
    expect(within(legal).getByText(/Conducta:/u).closest("p")).toHaveTextContent(
      "Conducta: Acceso a información del equipo terminal y transmisión de un identificador de seguimiento antes de cualquier elección de consentimiento.",
    );
    expect(within(finding).queryByText(/Multa máxima prevista/u)).toBeNull();
  });

  it("presents the accredited identifier finding after rejecting in the accredited list, with its phase and its conduct", () => {
    const report = legalPresentationReport(OBSERVED_AT, {
      findingCode: "tracking_identifier_after_reject", phase: "rejected", conductCode: "tracker_identifier_after_reject",
    });
    render(<PublicAuditReportFindingsSection report={report} />);
    const finding = screen.getByRole("heading", {
      level: 3,
      name: "Incumplimiento legal acreditado: acceso a identificadores de seguimiento tras rechazar el consentimiento",
    }).closest("li")!;
    expect(within(finding).getByText("Acreditado")).toBeInTheDocument();
    expect(within(finding).getByText("Fase").closest("div")).toHaveTextContent("Tras rechazar");
    expect(within(finding).getByText(/Después de rechazar el consentimiento, se acreditó el acceso/u)).toBeInTheDocument();
    expect(screen.queryByText(/Pendiente de confirmar/u)).toBeNull();
    const legal = screen.getByRole("heading", { name: "Incumplimientos legales acreditados y consecuencias previstas" }).closest("section")!;
    expect(within(legal).getByText(/Conducta:/u).closest("p")).toHaveTextContent(
      "Conducta: Acceso a información del equipo terminal y transmisión de un identificador de seguimiento tras rechazar el consentimiento.",
    );
  });

  it("presents the repeated identifier candidate in the pending section with its observed proof, with no legal wording or fine", () => {
    const base = legalPresentationReport(OBSERVED_AT, {
      findingCode: "tracking_identifier_candidate_repeated", phase: "before_consent", conductCode: "tracker_identifier_without_consent",
    });
    const report = {
      ...base,
      findings: base.findings.map((finding) => ({ ...finding, status: "candidate", certainty: "possible", sourceRefs: [], legalBasisRefs: [] })),
      legalConsequences: [],
      evidence: [
        {
          evidenceRef: COOKIE_EVIDENCE_REF, type: "identifier_transmission", phase: "before_consent",
          observedAt: OBSERVED_AT, providerId: "alpha-ads", proof: "repeated",
        },
        ...base.evidence.slice(1),
      ],
    } as unknown as PublicAuditPublishedReportV2;
    const { container } = render(<PublicAuditReportFindingsSection report={report} />);
    const candidate = screen.getByRole("heading", {
      level: 3,
      name: "Transmisión de un posible identificador de seguimiento sin consentimiento previo",
    }).closest("li")!;
    expect(within(candidate).getByText(/Prueba observada:/u).closest("p")).toHaveTextContent(
      "Prueba observada: Se repite entre cargas y no aparece en un contexto limpio.",
    );
    expect(within(candidate).getByText(/no se presenta como hecho acreditado/u)).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Incumplimientos legales acreditados y consecuencias previstas" })).toBeNull();
    expect(container.textContent).not.toMatch(/Multa|LSSI|artículo 22|Incumplimiento legal acreditado|alpha-ads|hmac|fingerprint/iu);
  });
});
