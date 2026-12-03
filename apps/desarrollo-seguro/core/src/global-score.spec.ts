import { describe, expect, it } from "vitest";
import { assessGlobalScore } from "./global-score.js";
import type { DomainEthicsAssessment } from "./domain-ethics-score.js";
import type { PrivacyAssessment } from "./privacy-score.js";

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
});
