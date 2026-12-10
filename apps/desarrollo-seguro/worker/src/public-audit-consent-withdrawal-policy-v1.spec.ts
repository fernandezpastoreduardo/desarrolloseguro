import { describe, expect, it } from "vitest";
import { authorizePublicAuditConsentWithdrawalV1 } from "./public-audit-consent-withdrawal-policy-v1.js";

const capture = {
  status: "complete",
  causeCode: null,
  phase: "accepted",
  viewport: { width: 1280, height: 800 },
  screenshot: Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  nodes: [
    { role: "button", text: "Withdraw consent", states: { disabled: false } },
    { role: "button", text: "Manage preferences", states: { disabled: false } },
  ],
};
const interpretation = {
  policyVersion: "public-audit-consent-ui-interpretation-v1",
  bannerPresence: "visible",
  certainty: "confirmed",
  controls: [{ intent: "withdraw", role: "button", label: "Withdraw consent", nodeIndex: 0, certainty: "confirmed" }],
};

describe("public audit consent withdrawal policy v1", () => {
  it("authorizes one confirmed withdrawal control bound to the accepted capture", () => {
    expect(authorizePublicAuditConsentWithdrawalV1(interpretation, capture)).toEqual({
      status: "authorized",
      selection: { intent: "withdraw", role: "button", label: "Withdraw consent", nodeIndex: 0 },
    });
  });

  it("authorizes an explicit reject-all control as a withdrawal action", () => {
    expect(authorizePublicAuditConsentWithdrawalV1({
      ...interpretation,
      controls: [{ ...interpretation.controls[0], intent: "reject_all", label: "Withdraw consent" }],
    }, capture)).toMatchObject({ status: "authorized", selection: { intent: "reject_all" } });
  });

  it.each([
    ["incomplete capture", { ...capture, status: "incomplete" }],
    ["wrong phase", { ...capture, phase: "before_consent" }],
    ["preferences only", { ...interpretation, controls: [{ ...interpretation.controls[0], intent: "manage_preferences", label: "Manage preferences", nodeIndex: 1 }] }],
    ["ambiguous withdrawals", { ...interpretation, controls: [
      interpretation.controls[0], { ...interpretation.controls[0], label: "Withdraw all", nodeIndex: 1 },
    ] }],
    ["uncertain control", { ...interpretation, controls: [{ ...interpretation.controls[0], certainty: "uncertain" }] }],
    ["unconfirmed banner", { ...interpretation, certainty: "candidate" }],
  ])("fails closed for %s", (_reason, input) => {
    expect(authorizePublicAuditConsentWithdrawalV1(
      "controls" in input ? input : interpretation,
      "status" in input ? input : capture,
    )).toMatchObject({ status: "not_authorized" });
  });

  it("rejects an interpretation bound to a different node", () => {
    expect(authorizePublicAuditConsentWithdrawalV1(interpretation, {
      ...capture,
      nodes: [{ role: "button", text: "Withdraw all", states: { disabled: false } }],
    })).toEqual({ status: "not_authorized", causeCode: "consent_interpretation_invalid" });
  });
});
