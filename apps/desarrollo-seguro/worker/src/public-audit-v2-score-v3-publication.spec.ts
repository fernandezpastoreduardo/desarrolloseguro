import { parseOptionalPublishedScoreV3V2 } from "@desarrolloseguro/core/public-audit-published-score-v3-v2";
import { describe, expect, it } from "vitest";
import {
  publishPublicAuditScoreV3,
  resolvePublicAuditScoreV3ForReport,
  type PublicAuditScoreV3PublicationSource,
} from "./public-audit-v2-score-v3-publication.js";

const scored = (score: number) => ({ status: "scored" as const, score });

const COMPLETE_SOURCE: PublicAuditScoreV3PublicationSource = {
  dimensions: { privacy: scored(50), legal: scored(100), performance: scored(70) },
  consentStage: "not_applicable",
  nonExemptCookiesBeforeChoice: false,
  activeFindings: [],
};

describe("publishPublicAuditScoreV3", () => {
  it("publishes the module note from a complete observation and a buildable input", () => {
    expect(publishPublicAuditScoreV3({ essentialObservation: "complete", source: COMPLETE_SOURCE })).toEqual({
      score: 74,
      unavailableReason: null,
      appliedCap: null,
      coverage: 100,
      completeness: "complete",
      provisional: false,
      resolvedChecks: 5,
      totalChecks: 5,
      appliedCapFindingRef: null,
      methodologyVersion: "public-audit-score-v3-methodology-v2",
    });
  });

  it("publishes a provisional note without any seal field when the absence stage is pending", () => {
    const published = publishPublicAuditScoreV3({
      essentialObservation: "complete",
      source: { ...COMPLETE_SOURCE, nonExemptCookiesBeforeChoice: true },
    });
    expect(published).toMatchObject({ score: 74, completeness: "partial", provisional: true, resolvedChecks: 4, totalChecks: 5 });
    expect(published).not.toHaveProperty("sealAllowed");
  });

  it("publishes a provisional note, accepted by the report parser invariants, when a dimension of the note is not evaluated", () => {
    const published = publishPublicAuditScoreV3({
      essentialObservation: "complete",
      publishDimensions: true,
      source: { ...COMPLETE_SOURCE, dimensions: { ...COMPLETE_SOURCE.dimensions, performance: { status: "not_evaluated" } } },
    });
    expect(published).toMatchObject({ score: 75, completeness: "partial", provisional: true, resolvedChecks: 4, totalChecks: 5 });
    expect(parseOptionalPublishedScoreV3V2({ scoreV3: published }, []).scoreV3).toEqual(published);
  });

  it("publishes the closed reason essential_observation_incomplete when the observation is not complete", () => {
    for (const essentialObservation of ["incomplete", "failed"] as const) {
      expect(publishPublicAuditScoreV3({ essentialObservation })).toEqual({
        score: null,
        unavailableReason: "essential_observation_incomplete",
        appliedCap: null,
        coverage: 0,
        completeness: "partial",
        provisional: false,
        resolvedChecks: 0,
        totalChecks: 5,
        appliedCapFindingRef: null,
        methodologyVersion: "public-audit-score-v3-methodology-v2",
      });
      expect(publishPublicAuditScoreV3({ essentialObservation, source: COMPLETE_SOURCE }))
        .toMatchObject({ score: null, unavailableReason: "essential_observation_incomplete" });
    }
  });

  it("publishes v3_input_unavailable, with no numeric note, when a complete observation has no buildable input", () => {
    expect(publishPublicAuditScoreV3({ essentialObservation: "complete" })).toEqual({
      score: null,
      unavailableReason: "v3_input_unavailable",
      appliedCap: null,
      coverage: 0,
      completeness: "partial",
      provisional: false,
      resolvedChecks: 0,
      totalChecks: 5,
      appliedCapFindingRef: null,
      methodologyVersion: "public-audit-score-v3-methodology-v2",
    });
  });

  it("turns an invalid input rejected by the scoring module into v3_input_unavailable", () => {
    const invalid = { ...COMPLETE_SOURCE, dimensions: { privacy: scored(101), legal: scored(100), performance: scored(70) } };
    expect(publishPublicAuditScoreV3({ essentialObservation: "complete", source: invalid }))
      .toMatchObject({ score: null, unavailableReason: "v3_input_unavailable" });
  });
});

describe("publishPublicAuditScoreV3 cap reference (T6-0a)", () => {
  it("links the applied cap to the finding that produces it, and null when no finding caps the note", () => {
    const capped = publishPublicAuditScoreV3({
      essentialObservation: "complete",
      source: { ...COMPLETE_SOURCE, activeFindings: [{ findingRef: "tracking-before-choice", capReason: "informative_breach_accredited" }] },
    });
    expect(capped).toMatchObject({ appliedCap: 50, appliedCapFindingRef: "tracking-before-choice" });
    expect(publishPublicAuditScoreV3({ essentialObservation: "complete", source: COMPLETE_SOURCE }))
      .toMatchObject({ appliedCap: null, appliedCapFindingRef: null });
  });
});

describe("resolvePublicAuditScoreV3ForReport", () => {
  it("returns nothing when the option is absent or the flag is off, so the report does not change", () => {
    expect(resolvePublicAuditScoreV3ForReport(undefined, "complete")).toBeUndefined();
    expect(resolvePublicAuditScoreV3ForReport({ enabled: false }, "complete")).toBeUndefined();
    expect(resolvePublicAuditScoreV3ForReport({ enabled: false }, "incomplete")).toBeUndefined();
  });

  it("publishes the block when the flag is on, with or without a source", () => {
    expect(resolvePublicAuditScoreV3ForReport({ enabled: true, source: COMPLETE_SOURCE }, "complete"))
      .toMatchObject({ score: 74 });
    expect(resolvePublicAuditScoreV3ForReport({ enabled: true }, "incomplete"))
      .toMatchObject({ score: null, unavailableReason: "essential_observation_incomplete" });
  });
});

describe("publishPublicAuditScoreV3 with dimensions (F3-2)", () => {
  it("without publishDimensions the block has no dimensions, as before F3-2", () => {
    expect(publishPublicAuditScoreV3({ essentialObservation: "complete", source: COMPLETE_SOURCE })).not.toHaveProperty("dimensions");
  });

  it("with publishDimensions and a V3 input it publishes exactly the input dimensions and leaves the note unchanged", () => {
    const without = publishPublicAuditScoreV3({ essentialObservation: "complete", source: COMPLETE_SOURCE });
    const withDimensions = publishPublicAuditScoreV3({ essentialObservation: "complete", source: COMPLETE_SOURCE, publishDimensions: true });
    expect(withDimensions).toEqual({ ...without, dimensions: COMPLETE_SOURCE.dimensions });
  });

  it("publishes dimensions that are not evaluated as not_evaluated, never as a score", () => {
    const published = publishPublicAuditScoreV3({
      essentialObservation: "complete",
      source: { ...COMPLETE_SOURCE, dimensions: { ...COMPLETE_SOURCE.dimensions, performance: { status: "not_evaluated" } } },
      publishDimensions: true,
    });
    expect(published.dimensions).toEqual({ privacy: scored(50), legal: scored(100), performance: { status: "not_evaluated" } });
  });

  it("without a V3 input there are no dimensions even with publishDimensions", () => {
    for (const essentialObservation of ["complete", "incomplete", "failed"] as const) {
      const published = publishPublicAuditScoreV3({ essentialObservation, publishDimensions: true });
      expect(published).not.toHaveProperty("dimensions");
      expect(published.score).toBeNull();
    }
  });

  it("resolvePublicAuditScoreV3ForReport passes publishDimensions from the option and stays undefined when off", () => {
    expect(resolvePublicAuditScoreV3ForReport({ enabled: false }, "complete")).toBeUndefined();
    expect(resolvePublicAuditScoreV3ForReport({ enabled: true, source: COMPLETE_SOURCE }, "complete")).not.toHaveProperty("dimensions");
    expect(resolvePublicAuditScoreV3ForReport({ enabled: true, publishDimensions: true, source: COMPLETE_SOURCE }, "complete"))
      .toHaveProperty("dimensions", COMPLETE_SOURCE.dimensions);
  });
});

describe("versión de metodología en los informes nuevos (dictamen 30)", () => {
  it("va en el bloque calculado y en el no disponible", () => {
    const computed = publishPublicAuditScoreV3({ essentialObservation: "complete", source: COMPLETE_SOURCE });
    const unavailable = publishPublicAuditScoreV3({ essentialObservation: "failed" });
    for (const block of [computed, unavailable]) expect(block.methodologyVersion).toBe("public-audit-score-v3-methodology-v2");
  });
});
