import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { PUBLIC_AUDIT_PROVISIONAL_HTTP_NOTE_LITERAL_V1 } from "@desarrolloseguro/core/public-audit-provisional-http-note-v1";
import { VerdictScoreNotes } from "./verdict-score-notes.js";
import { selectVerdict } from "./verdict-presenter.js";
import { reportWithScoreV3 } from "./verdict-score-v3-fixtures.js";

type ReportLike = ReturnType<typeof reportWithScoreV3>;

/**
 * Informe con observación incompleta, hallazgo `https_redirect_missing` acreditado grave y una fila
 * `transport_http_homepage` con el código indicado. Se muta el DTO publicado tal cual (sin pasar por el parser): la
 * prueba cubre el presentador y el veredicto, no la validación causal (ya cubierta en core).
 */
function reportWithHttpNote(statusCode: number | null, observation: "complete" | "incomplete" = "incomplete"): ReportLike {
  const base = reportWithScoreV3({ score: null, unavailableReason: "essential_observation_incomplete" }, observation);
  const finding = { ...base.findings[0], findingCode: "https_redirect_missing", status: "accredited", severity: "grave" };
  const evidence = statusCode === null ? base.evidence : [
    ...base.evidence,
    { type: "transport_http_homepage", hostname: base.hostname, scheme: "http", statusCode },
  ];
  return { ...base, findings: [finding], evidence } as unknown as ReportLike;
}

describe("Nota provisional por HTTP sin cifrar en informe incompleto (T1)", () => {
  afterEach(cleanup);

  it("aplica: el veredicto muestra el literal aprobado y el modelo excluye la nota de rankings", () => {
    const report = reportWithHttpNote(200);
    const model = selectVerdict(report);
    expect(model.provisionalHttpNote).toBe(PUBLIC_AUDIT_PROVISIONAL_HTTP_NOTE_LITERAL_V1);
    expect(model.rankingEligible).toBe(false);
    // El componente del veredicto pinta el literal con los elementos existentes (el DTO mutado no pasa el parser de vista).
    render(<VerdictScoreNotes model={model} />);
    expect(screen.getByText(PUBLIC_AUDIT_PROVISIONAL_HTTP_NOTE_LITERAL_V1)).toBeInTheDocument();
  });

  it("no aplica con observación completa: sin literal y ranking permitido", () => {
    const model = selectVerdict(reportWithHttpNote(200, "complete"));
    expect(model.provisionalHttpNote).toBeNull();
    expect(model.rankingEligible).toBe(true);
  });

  it("no aplica sin respuesta HTTP 2xx reproducible", () => {
    expect(selectVerdict(reportWithHttpNote(404)).provisionalHttpNote).toBeNull();
    expect(selectVerdict(reportWithHttpNote(null)).provisionalHttpNote).toBeNull();
  });
});
