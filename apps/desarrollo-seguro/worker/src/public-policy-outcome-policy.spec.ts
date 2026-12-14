import { describe, expect, it } from "vitest";
import { resolvePublicPolicyOutcome } from "./public-policy-outcome-policy.js";

const complete = {
  accessDeniedPages: 0,
  unavailablePages: 0,
  budgetExhausted: false,
  auditorError: false,
  callerAborted: false,
  providersCount: 2,
  providersWithPurposeCount: 2,
  purposesCount: 1,
};

describe("public policy outcome policy", () => {
  it.each([
    [{ ...complete, accessDeniedPages: 1, unavailablePages: 1, budgetExhausted: true, auditorError: true }, { status: "fail", reasonCode: "access_denied" }],
    [{ ...complete, unavailablePages: 1, budgetExhausted: true, auditorError: true }, { status: "fail", reasonCode: "policy_page_unavailable" }],
    [{ ...complete, budgetExhausted: true, auditorError: true }, { status: "unknown", reasonCode: "budget_exhausted" }],
    [{ ...complete, auditorError: true }, { status: "unknown", reasonCode: "auditor_error" }],
    [{ ...complete, callerAborted: true }, { status: "unknown", reasonCode: "auditor_error" }],
    [complete, { status: "pass", reasonCode: "disclosure_found" }],
    [{ ...complete, providersWithPurposeCount: 1 }, { status: "fail", reasonCode: "disclosure_missing" }],
    [{ ...complete, providersCount: 0, providersWithPurposeCount: 0 }, { status: "fail", reasonCode: "disclosure_missing" }],
    [{ ...complete, purposesCount: 0 }, { status: "fail", reasonCode: "disclosure_missing" }],
  ])("resolves precedence and completeness case %#", (input, expected) => {
    expect(resolvePublicPolicyOutcome(input)).toEqual(expected);
  });
});
