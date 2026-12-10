import { describe, expect, it } from "vitest";
import { parsePublicAuditConsentUiSessionWireV1 } from "./public-audit-consent-ui-wire-v1.js";

const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]).toString("base64");
const capture = {
  status: "complete",
  causeCode: null,
  phase: "before_consent",
  viewport: { width: 1440, height: 900 },
  screenshotBase64: png,
  nodes: [{ role: "button", text: "Reject optional cookies", states: { disabled: false } }],
};

describe("public audit consent session wire v1", () => {
  it("accepts only the current session phases using the bounded visual wire shape", () => {
    expect(parsePublicAuditConsentUiSessionWireV1(capture)).toEqual(capture);
    expect(parsePublicAuditConsentUiSessionWireV1({ ...capture, phase: "rejected" })).toMatchObject({ phase: "rejected" });
  });

  it("rejects phases reserved for separate acceptance and withdrawal contracts", () => {
    expect(() => parsePublicAuditConsentUiSessionWireV1({ ...capture, phase: "accepted" }))
      .toThrow("public_audit_consent_ui_wire_invalid");
    expect(() => parsePublicAuditConsentUiSessionWireV1({ ...capture, phase: "withdrawn" }))
      .toThrow("public_audit_consent_ui_wire_invalid");
  });

  it("still enforces the image, node, text, and exact-key bounds", () => {
    expect(() => parsePublicAuditConsentUiSessionWireV1({ ...capture, rawTraffic: "secret" }))
      .toThrow("public_audit_consent_ui_wire_invalid");
    expect(() => parsePublicAuditConsentUiSessionWireV1({ ...capture, nodes: Array(257).fill(capture.nodes[0]) }))
      .toThrow("public_audit_consent_ui_wire_invalid");
  });
});
