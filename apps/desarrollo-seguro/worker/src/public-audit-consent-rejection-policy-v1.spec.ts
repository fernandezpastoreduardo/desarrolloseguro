import { describe, expect, it } from "vitest";
import { authorizePublicAuditConsentRejectionV1 } from "./public-audit-consent-rejection-policy-v1.js";

const capture = {
  phase: "before_consent",
  nodes: [
    { role: "dialog", text: "Cookie preferences", states: {} },
    { role: "button", text: "Reject optional cookies", states: {} },
    { role: "button", text: "Reject all", states: {} },
    { role: "checkbox", text: "Disable optional analytics", states: { checked: true } },
  ],
};

const interpretation = {
  policyVersion: "public-audit-consent-ui-interpretation-v1",
  bannerPresence: "visible",
  certainty: "confirmed",
  controls: [
    { intent: "reject_optional", role: "button", label: "Reject optional cookies", nodeIndex: 1, certainty: "confirmed" },
  ],
};

describe("public audit consent rejection policy v1", () => {
  it("authorizes one confirmed rejection control bound to the current snapshot", () => {
    expect(authorizePublicAuditConsentRejectionV1(interpretation, capture)).toEqual({
      status: "authorized",
      selection: { intent: "reject_optional", role: "button", label: "Reject optional cookies", nodeIndex: 1 },
    });
  });

  it.each([
    ["banner is uncertain", { ...interpretation, certainty: "uncertain" }],
    ["banner is not visible", { ...interpretation, bannerPresence: "not_visible" }],
    ["control certainty is not confirmed", { ...interpretation, controls: [{ ...interpretation.controls[0], certainty: "candidate" }] }],
    ["acceptance intent", { ...interpretation, controls: [{ ...interpretation.controls[0], intent: "accept_all" }] }],
    ["ambiguous rejection controls", { ...interpretation, controls: [
      interpretation.controls[0],
      { intent: "reject_all", role: "button", label: "Reject all", nodeIndex: 2, certainty: "confirmed" },
    ] }],
  ])("fails closed when %s", (_reason, input) => {
    expect(authorizePublicAuditConsentRejectionV1(input, capture)).toMatchObject({ status: "not_authorized" });
  });

  it("does not authorize an interpretation linked to another captured label", () => {
    expect(authorizePublicAuditConsentRejectionV1(interpretation, {
      ...capture,
      nodes: [{ role: "button", text: "Accept all", states: {} }],
    })).toMatchObject({ status: "not_authorized", causeCode: "consent_interpretation_invalid" });
  });

  it("does not treat a granular toggle as a global rejection action", () => {
    expect(authorizePublicAuditConsentRejectionV1({
      ...interpretation,
      controls: [{ intent: "reject_all", role: "checkbox", label: "Disable optional analytics", nodeIndex: 3, certainty: "confirmed" }],
    }, capture)).toMatchObject({ status: "not_authorized", causeCode: "consent_rejection_control_not_actionable" });
  });
});
