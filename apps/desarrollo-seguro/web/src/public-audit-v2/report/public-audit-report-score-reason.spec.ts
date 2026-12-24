import { describe, expect, it } from "vitest";
import { getScoreReasonLabel } from "./public-audit-report-score-reason.js";

const NOT_FUNDED_FAILED = "Fallaron observaciones esenciales; la cifra no está suficientemente fundamentada.";
const NOT_FUNDED_INCOMPLETE = "Faltan observaciones esenciales; la cifra no está suficientemente fundamentada.";
const NOT_FUNDED_GENERIC = "La evidencia disponible no permite fundamentar una cifra.";

describe("getScoreReasonLabel", () => {
  describe("essential_observation_incomplete", () => {
    it("names the failed observation when the essential status is failed", () => {
      expect(getScoreReasonLabel("essential_observation_incomplete", "failed")).toBe(NOT_FUNDED_FAILED);
    });

    it("names the missing observation when the essential status is incomplete", () => {
      expect(getScoreReasonLabel("essential_observation_incomplete", "incomplete")).toBe(NOT_FUNDED_INCOMPLETE);
    });

    it("keeps the missing-observation wording when the status is complete (contradictory input, no crash)", () => {
      expect(getScoreReasonLabel("essential_observation_incomplete", "complete")).toBe(NOT_FUNDED_INCOMPLETE);
    });
  });

  describe("fixed reason codes ignore the observation status", () => {
    it.each(["complete", "incomplete", "failed"] as const)("required_evidence_missing with status %s", (status) => {
      expect(getScoreReasonLabel("required_evidence_missing", status))
        .toBe("Falta evidencia necesaria para fundamentar la cifra.");
    });

    it.each(["complete", "incomplete", "failed"] as const)("evidence_uncertain with status %s", (status) => {
      expect(getScoreReasonLabel("evidence_uncertain", status))
        .toBe("La evidencia disponible no permite fundamentar una cifra con suficiente certeza.");
    });

    it.each(["complete", "incomplete", "failed"] as const)("source_unavailable with status %s", (status) => {
      expect(getScoreReasonLabel("source_unavailable", status))
        .toBe("No estuvo disponible una fuente necesaria para calcular la cifra.");
    });

    it.each(["complete", "incomplete", "failed"] as const)("assessment_incomplete with status %s", (status) => {
      expect(getScoreReasonLabel("assessment_incomplete", status))
        .toBe("La evaluación quedó incompleta y no permite fundamentar una cifra.");
    });
  });

  describe("fallback when there is no reason code", () => {
    it("uses the failed wording when the status is failed", () => {
      expect(getScoreReasonLabel(undefined, "failed")).toBe(NOT_FUNDED_FAILED);
    });

    it("uses the missing wording when the status is incomplete", () => {
      expect(getScoreReasonLabel(undefined, "incomplete")).toBe(NOT_FUNDED_INCOMPLETE);
    });

    it("uses the generic wording when the status is complete", () => {
      expect(getScoreReasonLabel(undefined, "complete")).toBe(NOT_FUNDED_GENERIC);
    });
  });

  it("never returns an empty label", () => {
    const reasons = [undefined, "essential_observation_incomplete", "required_evidence_missing",
      "evidence_uncertain", "source_unavailable", "assessment_incomplete"] as const;
    const statuses = ["complete", "incomplete", "failed"] as const;
    for (const reason of reasons) {
      for (const status of statuses) {
        expect(getScoreReasonLabel(reason, status).trim().length).toBeGreaterThan(0);
      }
    }
  });
});
