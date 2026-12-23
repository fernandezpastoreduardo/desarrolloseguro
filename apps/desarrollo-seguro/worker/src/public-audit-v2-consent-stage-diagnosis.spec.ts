import { describe, expect, it } from "vitest";
import {
  consentDecisionDetailOf,
  consentStageCodesOf,
  readPublicAuditV2ConsentDiagnosis,
} from "./public-audit-v2-consent-stage-diagnosis.js";
import { failedBrowser, cleanObservedLoad } from "./public-audit-v2-consent-stage-observation-fixtures.js";
import type { ConsentStagePublicationLoad } from "./public-audit-v2-consent-stage-publication-types.js";

function publicationLoad(overrides: Partial<ConsentStagePublicationLoad> = {}): ConsentStagePublicationLoad {
  const load = cleanObservedLoad();
  const publication: ConsentStagePublicationLoad = {
    browser: load.browser,
    snapshot: load.snapshot,
    controlNodes: load.controlNodes,
    cleanProfile: load.cleanProfile,
    passiveObservation: load.passiveObservation,
    storageReadComplete: load.storageReadComplete,
    viewport: load.viewport,
  };
  return { ...publication, ...overrides };
}

describe("consentStageCodesOf", () => {
  it("emits no code for two complete loads with storage read complete and no policy or glue problem", () => {
    const loads = [publicationLoad(), publicationLoad()] as const;

    expect(consentStageCodesOf({ loads, policyFailed: false, diagnostic: null })).toEqual([]);
  });

  it("emits consent_storage_read_incomplete for an observed load without storage read completeness", () => {
    const loads = [publicationLoad({ storageReadComplete: false }), publicationLoad()] as const;

    expect(consentStageCodesOf({ loads, policyFailed: false, diagnostic: null })).toEqual(["consent_storage_read_incomplete"]);
  });

  it("keeps the closed failure code and navigation cause of a failed load without inventing storage codes", () => {
    const failed = failedBrowser("navigation_timeout");
    const loads = [
      publicationLoad({ browser: { ...failed, navigationCauseCode: "proxy_missing" } as never, storageReadComplete: false }),
      publicationLoad(),
    ] as const;

    const codes = consentStageCodesOf({ loads, policyFailed: false, diagnostic: null });

    expect(codes).toEqual(["navigation_timeout", "proxy_missing"]);
    expect(codes).not.toContain("consent_storage_read_incomplete");
  });

  it("emits consent_policy_failed when the cookie policy reading throws", () => {
    const loads = [publicationLoad(), publicationLoad()] as const;

    expect(consentStageCodesOf({ loads, policyFailed: true, diagnostic: null })).toEqual(["consent_policy_failed"]);
  });

  it.each([
    ["a truncation reason", { stage: "stage", code: "tree" }, ["consent_observation_truncated"]],
    ["a glue contract error", { stage: "input", code: "consent_stage_input_invalid" }, ["consent_stage_input_invalid"]],
    ["an unexpected glue error", { stage: "adapter", code: "unexpected_error" }, ["consent_stage_unexpected_error"]],
    ["a browser failure code of the read", { stage: "adapter", code: "observation_read_failed" }, ["observation_read_failed"]],
  ])("maps the glue diagnostic with %s to a closed code", (_label, diagnostic, expected) => {
    const loads = [publicationLoad(), publicationLoad()] as const;

    expect(consentStageCodesOf({ loads, policyFailed: false, diagnostic: diagnostic as never })).toEqual(expected);
  });
});

describe("consentDecisionDetailOf", () => {
  it("returns null when the decision has no diagnostic", () => {
    expect(consentDecisionDetailOf(null)).toBeNull();
  });

  it("returns the closed code of the diagnostic", () => {
    expect(consentDecisionDetailOf({ stage: "stage", code: "time" })).toBe("consent_observation_truncated");
  });
});

describe("readPublicAuditV2ConsentDiagnosis", () => {
  it("accepts a closed diagnosis with decision and codes", () => {
    const value = {
      codes: ["consent_storage_read_incomplete"],
      decision: { status: "indeterminate", motive: "storage_read_incomplete", detail: null },
    };

    expect(readPublicAuditV2ConsentDiagnosis(value)).toEqual(value);
  });

  it.each([
    ["an unknown code", { codes: ["https://example.org/?token=1"] }],
    ["an unknown motive", { codes: [], decision: { status: "indeterminate", motive: "free text", detail: null } }],
    ["an unknown status", { codes: [], decision: { status: "maybe", motive: "decided", detail: null } }],
    ["an extra field", { codes: [], targetUrl: "https://example.org" }],
    ["duplicated codes", { codes: ["consent_policy_failed", "consent_policy_failed"] }],
  ])("rejects a diagnosis with %s", (_label, value) => {
    expect(readPublicAuditV2ConsentDiagnosis(value)).toBeNull();
  });

  it("rejects a diagnosis without the codes list", () => {
    expect(readPublicAuditV2ConsentDiagnosis({ decision: null })).toBeNull();
  });
});

describe("readPublicAuditV2ConsentDiagnosis response shape", () => {
  const responseShape = { bytes: 3, lines: 1, nonJsonLines: 1, firstInvalidPosition: 0, firstInvalidCharCode: 91, empty: false };

  it("accepts a valid shape only together with coordinator_response_invalid", () => {
    expect(readPublicAuditV2ConsentDiagnosis({ codes: ["coordinator_response_invalid", "json_invalid"], decision: null, responseShape }))
      .toEqual({ codes: ["coordinator_response_invalid", "json_invalid"], decision: null, responseShape });
    expect(readPublicAuditV2ConsentDiagnosis({ codes: ["json_invalid"], decision: null, responseShape })).toBeNull();
    expect(readPublicAuditV2ConsentDiagnosis({ codes: ["coordinator_response_invalid"], decision: null, responseShape: { bytes: -1 } })).toBeNull();
  });
});

