import { describe, expect, it } from "vitest";
import { assessGlobalScore } from "./global-score.js";
import type { DomainEthicsAssessment } from "./domain-ethics-score.js";
import { assessDomainEthics } from "./domain-ethics-score.js";
import { assessPrivacy, type PrivacyAssessment } from "./privacy-score.js";

const ETHICS: DomainEthicsAssessment = {
  policyVersion: "domain-ethics-v3",
  score: 90,
  assessedCriteria: 8,
  totalCriteria: 8,
  maturity: "broad",
  criteria: [],
  reasons: [],
  interpretation: "",
};

const PRIVACY: PrivacyAssessment = {
  policyVersion: "privacy-v1",
  score: 99,
  assessedCriteria: 3,
  unknownCriteria: 0,
  notApplicableCriteria: 2,
  totalCriteria: 5,
  evidence: { cookieNames: [], providers: [], domains: [] },
  criteria: [],
};

describe("assessGlobalScore", () => {
  it("combines complete dimensions with equal published weights and rounds to an integer", () => {
    expect(assessGlobalScore(ETHICS, PRIVACY)).toMatchObject({
      policyVersion: "mvp-global-v3",
      status: "scored",
      score: 95,
      legalViolationAccredited: false,
      weights: { ethics: 50, privacy: 50 },
    });
  });

  it("uses the Ethics score provisionally when Privacy coverage is incomplete", () => {
    const partialEthics = { ...ETHICS, assessedCriteria: 7 };
    expect(assessGlobalScore(partialEthics, PRIVACY)).toMatchObject({
      status: "review",
      score: null,
    });
    expect(assessGlobalScore(ETHICS, { ...PRIVACY, unknownCriteria: 1, notApplicableCriteria: 1 }))
      .toMatchObject({ status: "review", score: ETHICS.score });
  });

  it("uses Ethics provisionally when Privacy is unavailable", () => {
    expect(assessGlobalScore(ETHICS, null)).toMatchObject({
      policyVersion: "mvp-global-v3",
      status: "review",
      score: ETHICS.score,
      privacyCoverage: null,
    });
    expect(assessGlobalScore({ ...ETHICS, score: null }, null)).toMatchObject({
      status: "not_available",
      score: null,
    });
  });

  it("fixes the global score at zero for an accredited legal finding even when technical coverage is partial", () => {
    expect(assessGlobalScore({ ...ETHICS, assessedCriteria: 7 }, null, true)).toMatchObject({
      policyVersion: "mvp-global-v3",
      status: "scored",
      score: 0,
      legalViolationAccredited: true,
    });
  });

  it("keeps the global score unavailable for complete Privacy when Ethics has no score", () => {
    expect(assessGlobalScore({ ...ETHICS, score: null }, PRIVACY)).toMatchObject({
      status: "review",
      score: null,
      ethicsCoverage: { assessedCriteria: 8, totalCriteria: 8 },
    });
  });

  it("keeps the global score unavailable when Ethics is fully assessed but its score is missing", () => {
    expect(assessGlobalScore({ ...ETHICS, score: null, assessedCriteria: 8 }, { ...PRIVACY, score: null }))
      .toMatchObject({ status: "review", score: null });
  });

  it("scores zero for an accredited legal violation even without any Ethics or Privacy assessment", () => {
    expect(assessGlobalScore({ ...ETHICS, score: null, assessedCriteria: 0 }, null, true)).toMatchObject({
      status: "scored",
      score: 0,
      privacyCoverage: null,
    });
  });

  it("does not turn an unscored Privacy-only input into a global score with real assessments", () => {
    const ethics = assessDomainEthics(
      ["DS-DNS-01", "DS-TLS-01", "DS-TLS-02", "DS-HTTP-01", "DS-HDR-01", "DS-PRIV-04", "DS-PRIV-05", "DS-PRIV-06", "DS-QUAL-02"]
        .map((controlId) => ({ controlId, status: "pass", summary: "Control verificado" })),
    );
    const privacy = assessPrivacy({
      criteria: [{ id: "preference-before-tracking", status: "evaluated", findings: [] }],
    });

    expect(ethics.score).toBe(100);
    expect(privacy.assessedCriteria).toBe(1);
    expect(privacy.unknownCriteria).toBe(4);
    expect(privacy.score).toBeNull();

    expect(assessGlobalScore(ethics, privacy)).toMatchObject({
      status: "review",
      score: 100,
      privacyCoverage: { assessedCriteria: 1, unknownCriteria: 4, totalCriteria: 5 },
    });
  });
});
