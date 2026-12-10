import { describe, expect, it } from "vitest";
import {
  parsePublicAuditConsentUiWireV1,
  parsePublicAuditConsentUiSessionWireV1,
  PUBLIC_AUDIT_CONSENT_UI_WIRE_MAX_IMAGE_BYTES_V1,
  type PublicAuditConsentUiWireV1,
} from "./public-audit-consent-ui-wire-v1.js";

const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 1]).toString("base64");

describe("public audit consent UI wire v1", () => {
  it("accepts one bounded before-consent image and a sanitized semantic tree", () => {
    expect(parsePublicAuditConsentUiWireV1(capture())).toEqual(capture());
  });

  it("accepts a bounded after-withdrawal session capture", () => {
    expect(parsePublicAuditConsentUiSessionWireV1({ ...capture(), phase: "after_withdrawal" }))
      .toMatchObject({ phase: "after_withdrawal", status: "complete" });
  });

  it("accepts a bounded post-withdrawal reload session capture", () => {
    expect(parsePublicAuditConsentUiSessionWireV1({ ...capture(), phase: "after_withdrawal_reload" }))
      .toMatchObject({ phase: "after_withdrawal_reload", status: "complete" });
  });

  it("accepts the visible state marker only as a boolean", () => {
    const visibleControl = {
      ...capture(),
      nodes: [{ role: "switch", text: "Optional analytics", states: { checked: false, visible: true } }],
    };
    expect(parsePublicAuditConsentUiWireV1(visibleControl).nodes[0]?.states)
      .toEqual({ checked: false, visible: true });
    expect(() => parsePublicAuditConsentUiWireV1({
      ...visibleControl,
      nodes: [{ role: "checkbox", text: "Optional analytics", states: { visible: "true" } }],
    })).toThrow("public_audit_consent_ui_wire_invalid");
  });

  it("requires visibility evidence on toggle nodes and rejects it on other roles", () => {
    expect(parsePublicAuditConsentUiSessionWireV1({
      ...capture(),
      phase: "after_withdrawal_reload",
      nodes: [{ role: "checkbox", text: "Optional analytics", states: { checked: false, visible: false } }],
    }).nodes[0]?.states.visible).toBe(false);
    expect(() => parsePublicAuditConsentUiSessionWireV1({
      ...capture(), phase: "after_withdrawal_reload",
      nodes: [{ role: "switch", text: "Optional analytics", states: { checked: false } }],
    })).toThrow("public_audit_consent_ui_wire_invalid");
    expect(() => parsePublicAuditConsentUiSessionWireV1({
      ...capture(), phase: "after_withdrawal_reload",
      nodes: [{ role: "button", text: "Accept", states: { visible: true } }],
    })).toThrow("public_audit_consent_ui_wire_invalid");
  });

  it.each([
    (value: PublicAuditConsentUiWireV1) => ({ ...value, phase: "accepted" }),
    (value: PublicAuditConsentUiWireV1) => ({ ...value, screenshotBase64: "not-base64" }),
    (value: PublicAuditConsentUiWireV1) => ({ ...value, screenshotBase64: Buffer.from("not png").toString("base64") }),
    (value: PublicAuditConsentUiWireV1) => ({ ...value, extra: "https://example.org/?token=secret" }),
    (value: PublicAuditConsentUiWireV1) => ({ ...value, nodes: [{ role: "button", text: "OK", states: { value: "secret" } }] }),
    (value: PublicAuditConsentUiWireV1) => ({ ...value, nodes: [{ role: "button", text: "x".repeat(16 * 1024 + 1), states: {} }] }),
  ])("rejects malformed or overbroad visual data", (mutate) => {
    expect(() => parsePublicAuditConsentUiWireV1(mutate(capture()))).toThrow("public_audit_consent_ui_wire_invalid");
  });

  it("accepts incomplete capture only without an image and with a concrete budget cause", () => {
    const incomplete = { ...capture(), status: "incomplete", causeCode: "capture_budget_exceeded", screenshotBase64: null };
    expect(parsePublicAuditConsentUiWireV1(incomplete)).toMatchObject({ status: "incomplete", screenshotBase64: null });
    expect(() => parsePublicAuditConsentUiWireV1({ ...incomplete, causeCode: "capture_protocol_failed" }))
      .toThrow("public_audit_consent_ui_wire_invalid");
  });

  it("rejects images beyond 512 KiB before accepting the envelope", () => {
    const oversized = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
      Buffer.alloc(PUBLIC_AUDIT_CONSENT_UI_WIRE_MAX_IMAGE_BYTES_V1)]).toString("base64");
    expect(() => parsePublicAuditConsentUiWireV1({ ...capture(), screenshotBase64: oversized }))
      .toThrow("public_audit_consent_ui_wire_invalid");
  });
});

function capture(): PublicAuditConsentUiWireV1 {
  return {
    status: "complete",
    causeCode: null,
    phase: "before_consent",
    viewport: { width: 1280, height: 800 },
    screenshotBase64: png,
    nodes: [{ role: "button", text: "Reject optional cookies", states: { disabled: false } }],
  };
}
