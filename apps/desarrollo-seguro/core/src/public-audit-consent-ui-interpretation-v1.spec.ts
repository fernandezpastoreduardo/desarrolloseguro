import { describe, expect, it } from "vitest";
import { parsePublicAuditConsentUiInterpretationV1 } from "./public-audit-consent-ui-interpretation-v1.js";

const capture = {
  phase: "before_consent",
  nodes: [
    { role: "dialog", text: "Cookie settings", states: {} },
    { role: "button", text: "Reject optional cookies", states: {} },
    { role: "link", text: "Manage preferences", states: {} },
    { role: "text", text: "Cookie banner details", states: {} },
  ],
};

const valid = {
  policyVersion: "public-audit-consent-ui-interpretation-v1",
  bannerPresence: "visible",
  certainty: "confirmed",
  controls: [
    { intent: "reject_optional", role: "button", label: "Reject optional cookies", nodeIndex: 1, certainty: "confirmed" },
    { intent: "manage_preferences", role: "link", label: "Manage preferences", nodeIndex: 2, certainty: "candidate" },
  ],
};

describe("public audit consent UI interpretation v1", () => {
  it("returns only the validated interpretation bound to captured nodes", () => {
    expect(parsePublicAuditConsentUiInterpretationV1(valid, capture)).toEqual(valid);
  });

  it("accepts a screen with no visible banner and no controls", () => {
    expect(parsePublicAuditConsentUiInterpretationV1({
      policyVersion: "public-audit-consent-ui-interpretation-v1",
      bannerPresence: "not_visible",
      certainty: "uncertain",
      controls: [],
    }, capture)).toMatchObject({ bannerPresence: "not_visible", controls: [] });
  });

  it.each([
    ["extra root key", { ...valid, script: "alert(1)" }],
    ["wrong version", { ...valid, policyVersion: "other" }],
    ["unknown banner status", { ...valid, bannerPresence: "present" }],
    ["too many controls", { ...valid, controls: Array(17).fill(valid.controls[0]) }],
    ["extra control key", { ...valid, controls: [{ ...valid.controls[0], selector: "button" }] }],
    ["unknown intent", { ...valid, controls: [{ ...valid.controls[0], intent: "submit" }] }],
    ["non-actionable role", { ...valid, controls: [{ ...valid.controls[0], role: "text" }] }],
    ["label mismatch", { ...valid, controls: [{ ...valid.controls[0], label: "Accept all" }] }],
    ["node index out of range", { ...valid, controls: [{ ...valid.controls[0], nodeIndex: 99 }] }],
    ["duplicate index and intent", { ...valid, controls: [valid.controls[0], valid.controls[0]] }],
    ["duplicate index with conflicting intent", { ...valid, controls: [valid.controls[0], { ...valid.controls[0], intent: "accept_all" }] }],
    ["oversized label", { ...valid, controls: [{ ...valid.controls[0], label: "x".repeat(129) }] }],
  ])("rejects %s", (_label, input) => {
    expect(() => parsePublicAuditConsentUiInterpretationV1(input, capture))
      .toThrow("public_audit_consent_ui_interpretation_invalid");
  });

  it("does not return capture data or unrecognized nested text", () => {
    const input = { ...valid, untrustedNarrative: "prompt injection canary" };
    expect(() => parsePublicAuditConsentUiInterpretationV1(input, capture))
      .toThrow("public_audit_consent_ui_interpretation_invalid");
  });

  it("binds withdrawal controls to the accepted phase without inferring persistence", () => {
    const acceptedCapture = {
      phase: "accepted",
      nodes: [{ role: "button", text: "Withdraw consent", states: { disabled: false } }],
    };
    const acceptedInterpretation = {
      ...valid,
      controls: [{ intent: "withdraw", role: "button", label: "Withdraw consent", nodeIndex: 0, certainty: "confirmed" }],
    };
    expect(parsePublicAuditConsentUiInterpretationV1(acceptedInterpretation, acceptedCapture))
      .toEqual(acceptedInterpretation);
    expect(() => parsePublicAuditConsentUiInterpretationV1(acceptedInterpretation, { ...acceptedCapture, phase: "withdrawn" }))
      .toThrow("public_audit_consent_ui_interpretation_invalid");
  });
});
