import { describe, expect, it } from "vitest";
import { parsePublicAuditPublishedEvidenceV1 } from "./public-audit-published-report-evidence-v1.js";

const OBSERVED_AT = "2026-12-11T10:00:00.000Z";
const MEASUREMENT_REF = "c0000000-0000-4000-8000-000000000010";
const ALPHA_REF = "c0000000-0000-4000-8000-000000000011";
const BETA_REF = "c0000000-0000-4000-8000-000000000012";

function measurement(status = "measured", phase = "before_consent", ref = MEASUREMENT_REF) {
  return { evidenceRef: ref, type: "identifier_measurement", phase, observedAt: OBSERVED_AT, status };
}

function transmission(providerId: string, proof: string, ref: string, phase = "before_consent") {
  return { evidenceRef: ref, type: "identifier_transmission", phase, observedAt: OBSERVED_AT, providerId, proof };
}

function parse(evidence: unknown[]) {
  return parsePublicAuditPublishedEvidenceV1({ evidence, dataFlows: [], recipientObservationStatus: "unknown", sourceRefs: [] });
}

describe("public audit published evidence v1: identifier rows (C3b-1)", () => {
  it("publishes a measured state without providers as a measured row with no finding material", () => {
    const result = parse([measurement("measured")]);
    expect(result.evidence).toEqual([measurement("measured")]);
  });

  it("publishes the state with its providers and their proofs", () => {
    const result = parse([
      measurement("measured"),
      transmission("alpha-ads", "both", ALPHA_REF),
      transmission("beta-metrics", "repeated", BETA_REF),
    ]);
    expect(result.evidence).toHaveLength(3);
    expect(result.dataFlows).toEqual([]);
  });

  it("accepts the not measured states with their allowed proofs", () => {
    expect(parse([measurement("not_measured_budget"), transmission("alpha-ads", "stored", ALPHA_REF)]).evidence).toHaveLength(2);
    expect(parse([measurement("not_measured_failed"), transmission("alpha-ads", "repeated", ALPHA_REF)]).evidence).toHaveLength(2);
  });

  it("rejects a provider row without its measurement row", () => {
    expect(() => parse([transmission("alpha-ads", "stored", ALPHA_REF)])).toThrow();
  });

  it("rejects two measurement rows and a repeated provider in the same report", () => {
    expect(() => parse([measurement("measured"), measurement("measured", "before_consent", BETA_REF)])).toThrow();
    expect(() => parse([
      measurement("measured"),
      transmission("alpha-ads", "stored", ALPHA_REF),
      transmission("alpha-ads", "repeated", BETA_REF),
    ])).toThrow();
  });

  it("rejects proofs that the measured state does not allow", () => {
    expect(() => parse([measurement("not_measured_budget"), transmission("alpha-ads", "both", ALPHA_REF)])).toThrow();
    expect(() => parse([measurement("not_measured_budget"), transmission("alpha-ads", "repeated", ALPHA_REF)])).toThrow();
    expect(() => parse([measurement("not_measured_failed"), transmission("alpha-ads", "both", ALPHA_REF)])).toThrow();
  });

  it("rejects the rows outside before_consent, extra fields and non-canonical provider identifiers", () => {
    expect(() => parse([measurement("measured", "rejected")])).toThrow();
    expect(() => parse([measurement("measured"), transmission("alpha-ads", "stored", ALPHA_REF, "rejected")])).toThrow();
    expect(() => parse([{ ...measurement("measured"), hostname: "ads.example.net" }])).toThrow();
    expect(() => parse([measurement("measured"), { ...transmission("alpha-ads", "stored", ALPHA_REF), value: "abc12345" }])).toThrow();
    expect(() => parse([measurement("measured"), transmission("Alpha Ads", "stored", ALPHA_REF)])).toThrow();
    expect(() => parse([measurement("disabled")])).toThrow();
  });
});
