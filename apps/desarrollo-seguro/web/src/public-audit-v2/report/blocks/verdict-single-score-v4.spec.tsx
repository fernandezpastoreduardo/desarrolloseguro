import { VerdictScoreNotes } from "./verdict-score-notes.js";
import { render, screen } from "@testing-library/react";
import { publishPublicAuditSingleScoreV1 } from "@desarrolloseguro/core/public-audit-published-single-score-v1";
import {
  PUBLIC_AUDIT_SINGLE_SCORE_CONTROL_IDS_V1,
  type PublicAuditSingleScoreControlV1,
  type PublicAuditSingleScoreInputV1,
} from "@desarrolloseguro/core/public-audit-single-score-v1";
import { describe, expect, it } from "vitest";
import type { PublicAuditReport } from "../report-block.js";
import { reportWithScoreV3 } from "./verdict-score-v3-fixtures.js";
import { selectVerdict } from "./verdict-presenter.js";

type Overrides = Record<string, Partial<PublicAuditSingleScoreControlV1>>;

/** Informe nuevo mínimo: el de las pruebas del veredicto con la nota única publicada en `score`. */
function reportV4(overrides: Overrides = {}, extra: Partial<PublicAuditSingleScoreInputV1> = {}): PublicAuditReport {
  const controls = PUBLIC_AUDIT_SINGLE_SCORE_CONTROL_IDS_V1.map((controlId) => ({
    controlId, status: controlId === "A1" || controlId === "T1" ? "not_evaluated" as const : "passed" as const,
    deduction: 0, ...overrides[controlId],
  }));
  const score = publishPublicAuditSingleScoreV1({ essentialObservation: "complete", consentResolved: true, controls, caps: [], ...extra },
    { noticeVisualEvidencePerLoad: false, concordantRejections: 0 });
  const base: Record<string, unknown> = { ...reportWithScoreV3({ score: 81 }) };
  delete base.scoreV3;
  return { ...base, rubricVersion: "public-audit-rubric-v4", rubric: { rubricVersion: "public-audit-rubric-v4", groups: [] }, score } as unknown as PublicAuditReport;
}

describe("veredicto de la nota única: la web solo presenta", () => {
  it("muestra score.value, su cobertura, sus dimensiones y ninguna otra cifra", () => {
    const model = selectVerdict(reportV4({ P1: { status: "failed", deduction: 25 }, C3: { status: "failed", deduction: 40 } }));

    expect(model.score).toEqual({ kind: "scored", value: 83, methodology: "current", provisional: false });
    expect(model.coverage).toEqual({ resolved: 4, total: 4 });
    expect(model.dimensions).toMatchObject({ privacy: { score: 75 }, legal: { score: 100 }, performance: { score: 100 } });
    expect(model.security).toMatchObject({ kind: "measured", score: 60, measured: 6, applicable: 6, countsInGlobal: true });
    expect(model.caps).toEqual([]);
    expect(model.rubricNotice).toBeNull();
    expect(model.rankingEligible).toBe(true);
    expect(model.candidateNote).toBeNull();
  });

  it("enseña el tope publicado y queda fuera de rankings si es provisional", () => {
    const off = { status: "not_evaluated" as const };
    const model = selectVerdict(reportV4({ L1: off, L2: off, L3: off },
      { caps: [{ reason: "no_notice_non_exempt_cookies", findingRef: "f-1" }] }));

    expect(model.score).toMatchObject({ value: 39, provisional: true });
    expect(model.capValue).toBe(39);
    expect(model.rankingEligible).toBe(false);
    expect(model.dimensions?.legal).toEqual({ status: "not_evaluated" });
  });

  it("sin cobertura mínima no hay cifra y se dice con el literal del dictamen 40", () => {
    const off = { status: "not_evaluated" as const };
    const model = selectVerdict(reportV4({ L1: off, L2: off, L3: off, C1: off, C2: off, C3: off, C4: off, C5: off, C6: off, R1: off }));

    expect(model.score).toMatchObject({ kind: "unavailable",
      reason: "Sin nota. No se ha alcanzado la cobertura mínima necesaria para calcular una nota provisional." });
    expect(model.coverage).toBeNull();
    expect(model.rankingEligible).toBe(false);
  });

  it("un indicio en P4 se explica: observado, no resta", () => {
    const model = selectVerdict(reportV4({ P4: { observation: "candidate" } }));

    expect(model.candidateNote).toBe("Privacidad: indicio observado, no resta.");
  });

  it("L4 fallado: título y texto del dictamen 47 bajo la nota", () => {
    const report = reportV4({ L4: { status: "failed", deduction: 25 } });
    expect(selectVerdict(report).firstLayerNote?.title).toContain("opción equivalente de rechazo");
    render(<VerdictScoreNotes model={selectVerdict(report)} />);
    expect(screen.getByText(/ausencia de opción equivalente de rechazo en la primera capa/)).toBeTruthy();
    expect(screen.getByText(/no una opción clara y equivalente para rechazarlas/)).toBeTruthy();
  });

  it.each([
    ["necessary", "Aceptar solo necesarias"], ["functional", "Solo funcionales"], ["technical", "Solo técnicas"],
  ] as const)("sustituto «%s» sin probar: texto neutro con el nombre del botón, sin hallazgo", (kind, button) => {
    const report = { ...reportV4({ L4: { status: "not_evaluated", observation: `substitute_${kind}_not_exercised` } }),
      consentNotice: { firstLayer: { readComplete: true, rejection: `${kind}_only`, acknowledgeOnly: false, substitute: button } },
    } as unknown as PublicAuditReport;
    expect(selectVerdict(report).firstLayerNote).toEqual({ title: null, text:
      `El aviso ofrecía «${button}» en lugar de «Rechazar». En este análisis no se ha comprobado si esa opción detiene el seguimiento y la publicidad.` });
  });

  it.each([
    [{ status: "failed", deduction: 25, observation: "substitute_necessary_continued_tracking" }],
    [{ status: "failed", deduction: 0, observation: "substitute_counted_in_l2" }],
  ] as const)("sustituto que persiste: literal del dictamen 48 con el botón", (control) => {
    const report = { ...reportV4({ L4: control }),
      consentNotice: { firstLayer: { readComplete: true, rejection: "necessary_only", acknowledgeOnly: false, substitute: "Solo necesarias" } },
    } as unknown as PublicAuditReport;
    expect(selectVerdict(report).firstLayerNote?.text).toBe("El aviso ofrecía aceptar todas las cookies y, en lugar de «Rechazar», la opción «Solo necesarias», sin explicar claramente qué finalidades excluía. Después de seleccionarla en dos cargas independientes, se siguieron observando tecnologías de seguimiento o publicidad. Este resultado describe el comportamiento observado y no determina por sí solo la existencia de una infracción administrativa.");
  });

  it("tecnologías antes de elegir con el aviso visible: título y texto del dictamen, sin tope", () => {
    const model = selectVerdict(reportV4({
      L1: { status: "failed", deduction: 50, observation: "installed_before_choice_notice_visible" } }));

    expect(model.installedBeforeChoiceNote?.title).toContain("pese a existir un aviso visible");
    expect(model.installedBeforeChoiceNote?.text).toContain("no determina por sí solo la existencia de una infracción");
    expect(model.capValue).toBeNull();
  });
});
