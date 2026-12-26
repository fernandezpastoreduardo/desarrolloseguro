import { describe, expect, it } from "vitest";
import { INTERNAL_AUDIT_CRITERIA } from "./internal-audit-contract.js";
import { toPrivateReviewPublicV2 } from "./private-review-public-v2.js";
import { parsePrivateReviewPublicV2 } from "./private-review-public-v2-contract.js";

// Spec: agentic-guidelines/desarrollo-seguro/public-audit-v2-private-review.md. Solo datos sintéticos.
const IDS = Object.keys(INTERNAL_AUDIT_CRITERIA);
const NOW = new Date("2026-12-25T12:00:00.000Z");
const OBSERVED = "2026-12-24T23:59:00.000Z";

function summary(statuses: readonly string[] = [], observedAt: string | null = OBSERVED, status = "complete") {
  return {
    policyVersion: "internal-audit-public-v1",
    status,
    observedAt,
    criteria: IDS.map((id, index) => ({ id, status: statuses[index] ?? (status === "review" ? "unknown" : "pass") })),
  };
}

describe("resumen público V2 de la revisión interna", () => {
  it("publica solo día y resultado global", () => {
    expect(toPrivateReviewPublicV2(summary(), NOW)).toStrictEqual({
      policyVersion: "private-review-public-v2",
      reviewedOn: "2026-12-24",
      outcome: "sin_incidencias",
    });
  });

  it("no caduca: publica la comprobación antigua con su fecha (decisión del usuario, 2026-12-26)", () => {
    expect(toPrivateReviewPublicV2(summary([], "2026-09-01T08:00:00.000Z"), NOW)).toStrictEqual({
      policyVersion: "private-review-public-v2",
      reviewedOn: "2026-09-01",
      outcome: "sin_incidencias",
    });
  });

  it("no distingue cuál ni cuántos criterios fallan", () => {
    const one = toPrivateReviewPublicV2(summary(["fail"]), NOW);
    const all = toPrivateReviewPublicV2(summary(IDS.map(() => "fail")), NOW);
    expect(one).toStrictEqual(all);
    expect(one?.outcome).toBe("con_aspectos_a_mejorar");
  });

  it.each([
    ["en revisión", summary([], OBSERVED, "review")],
    ["en revisión sin fecha", summary([], null, "review")],
    ["fechada en el futuro", summary([], "2026-12-25T12:06:00.000Z")],
    ["sin nada aplicable", summary(IDS.map(() => "not_applicable"))],
  ])("no publica nada si está %s", (_name, input) => {
    expect(toPrivateReviewPublicV2(input, NOW)).toBeNull();
  });

  it("falla ante una proyección mal formada en lugar de inventar un resultado", () => {
    expect(() => toPrivateReviewPublicV2({ ...summary(), extra: true }, NOW)).toThrow("private_review_summary_invalid");
  });

  it.each([
    ["clave de más", { policyVersion: "private-review-public-v2", reviewedOn: "2026-12-24", outcome: "sin_incidencias", criteria: [] }],
    ["hora en la fecha", { policyVersion: "private-review-public-v2", reviewedOn: OBSERVED, outcome: "sin_incidencias" }],
    ["día imposible", { policyVersion: "private-review-public-v2", reviewedOn: "2026-02-30", outcome: "sin_incidencias" }],
    ["resultado desconocido", { policyVersion: "private-review-public-v2", reviewedOn: "2026-12-24", outcome: "sin_resultado" }],
  ])("el contrato rechaza %s", (_name, input) => {
    expect(parsePrivateReviewPublicV2(input)).toBeNull();
  });
});
