import { describe, expect, it } from "vitest";
import { authorizePublicAuditConsentAcceptanceV1 } from "./public-audit-consent-acceptance-policy-v1.js";

const capture = {
  phase: "before_consent",
  nodes: [
    { role: "button", text: "Reject optional cookies", states: {} },
    { role: "button", text: "Accept all cookies", states: {} },
  ],
};
const interpretation = {
  policyVersion: "public-audit-consent-ui-interpretation-v1",
  bannerPresence: "visible",
  certainty: "confirmed",
  controls: [{ intent: "accept_all", role: "button", label: "Accept all cookies", nodeIndex: 1, certainty: "confirmed" }],
};

describe("public audit consent acceptance policy v1", () => {
  it("authorizes one confirmed accept-all node bound to the captured snapshot", () => {
    expect(authorizePublicAuditConsentAcceptanceV1(interpretation, capture)).toEqual({
      status: "authorized",
      selection: { intent: "accept_all", role: "button", label: "Accept all cookies", nodeIndex: 1 },
    });
  });

  it.each([
    ["banner certainty is not confirmed", { ...interpretation, certainty: "candidate" }],
    ["banner is absent", { ...interpretation, bannerPresence: "not_visible" }],
    ["acceptance certainty is not confirmed", { ...interpretation, controls: [{ ...interpretation.controls[0], certainty: "uncertain" }] }],
    ["acceptance is ambiguous", { ...interpretation, controls: [
      interpretation.controls[0], { ...interpretation.controls[0], label: "Accept all", nodeIndex: 0 },
    ] }],
    ["only rejection is proposed", { ...interpretation, controls: [{ ...interpretation.controls[0], intent: "reject_all" }] }],
  ])("fails closed when %s", (_reason, input) => {
    expect(authorizePublicAuditConsentAcceptanceV1(input, capture)).toMatchObject({ status: "not_authorized" });
  });

  it("does not authorize a control that does not match the same captured node", () => {
    expect(authorizePublicAuditConsentAcceptanceV1(interpretation, {
      ...capture,
      nodes: [{ role: "button", text: "Reject optional cookies" }, { role: "button", text: "Accept cookies" }],
    })).toMatchObject({ status: "not_authorized", causeCode: "consent_interpretation_invalid" });
  });
});
