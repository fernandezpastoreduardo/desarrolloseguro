import { describe, expect, it } from "vitest";
import { evaluatePublicAuditLegalFindingsV2 } from "./public-audit-legal-findings-v2.js";

type Run = Parameters<typeof evaluatePublicAuditLegalFindingsV2>[0];

/** Dictamen 49: la sola petición a clarity.ms/collect no acredita incumplimiento ni resta puntos. */
describe("Clarity request without cookie or storage before choice", () => {
  it("produces no finding even when the before-choice rules are accredited", () => {
    const row = (evidenceRef: string, resourceType: string, extra = {}) => ({
      evidenceRef, kind: "third_party_request", phase: "before_consent", checkpoint: "initial", branch: "reject",
      observedAt: "2026-12-25T10:00:00.000Z", hostname: "k.clarity.ms", resourceType, statusCode: 200,
      outcome: "completed", hasIdentifierParam: false,
      recognition: { catalogVersion: "v1", origin: "curated", providerId: "microsoft-clarity", category: "heatmap" }, ...extra,
    });
    const run = {
      deterministicMeasurements: { evidence: [row("a", "script"), row("b", "xhr", { documentedEndpoint: "clarity_collect" })] },
    } as unknown as Run;
    const result = evaluatePublicAuditLegalFindingsV2(run, () => "id", [], true);
    expect(result.findings).toEqual([]);
    expect(result.legalConsequences).toEqual([]);
  });
});
