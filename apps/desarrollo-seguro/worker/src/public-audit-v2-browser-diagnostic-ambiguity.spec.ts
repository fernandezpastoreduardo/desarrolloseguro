import { describe, expect, it } from "vitest";
import {
  diagnoseAcceptWithdrawNotAttempted,
  diagnoseAfterRejectNotApplied,
  readPublicAuditV2BrowserDiagnostic,
} from "./public-audit-v2-browser-diagnostic.js";
import {
  describePublicAuditV2RejectAmbiguity,
  isPublicAuditV2RejectAmbiguityDetail,
} from "./public-audit-v2-consent-reject-ambiguity.js";
import type { PublicAuditV2RejectControlMeasure } from "./public-audit-v2-consent-reject-visibility.js";

const viewport = { width: 1280, height: 800 };
const visible: PublicAuditV2RejectControlMeasure = {
  box: { x: 900, y: 600, width: 120, height: 40 }, opacity: 1, visibility: "visible", centerCovered: false,
};
const detail = describePublicAuditV2RejectAmbiguity([
  { role: "button", text: "Rechazar", mechanismKey: "cmp-a", measure: visible },
  { role: "button", text: "Rechazar todo", mechanismKey: "cmp-b", measure: visible },
], viewport);

describe("reject ambiguity detail across the diagnostic contract (CUB2)", () => {
  it("accepts the detail produced by the locator and rejects any extra or invalid field", () => {
    expect(detail).not.toBeNull();
    expect(isPublicAuditV2RejectAmbiguityDetail(detail)).toBe(true);
    expect(isPublicAuditV2RejectAmbiguityDetail({ ...detail, label: "Rechazar" })).toBe(false);
    expect(isPublicAuditV2RejectAmbiguityDetail({ ...detail, tieReason: "other" })).toBe(false);
    expect(isPublicAuditV2RejectAmbiguityDetail({ ...detail, candidateCount: -1 })).toBe(false);
    expect(isPublicAuditV2RejectAmbiguityDetail(null)).toBe(false);
  });

  it("keeps the afterReject diagnostic without detail when the status comes alone (older producers)", () => {
    expect(diagnoseAfterRejectNotApplied({ status: "control_ambiguous" })).toEqual({ codes: ["after_reject_control_ambiguous"] });
  });

  it("carries the closed detail next to the control_ambiguous code", () => {
    expect(diagnoseAfterRejectNotApplied({ status: "control_ambiguous", ambiguity: detail! })).toEqual({
      codes: ["after_reject_control_ambiguous"], rejectAmbiguity: detail,
    });
  });

  it("reads a diagnostic with the detail, and rejects a malformed detail or a detail without its code", () => {
    expect(readPublicAuditV2BrowserDiagnostic({ codes: ["after_reject_control_ambiguous"], rejectAmbiguity: detail }))
      .toEqual({ codes: ["after_reject_control_ambiguous"], rejectAmbiguity: detail });
    expect(readPublicAuditV2BrowserDiagnostic({ codes: ["after_reject_control_ambiguous"], rejectAmbiguity: { ...detail, extra: 1 } })).toBeNull();
    expect(readPublicAuditV2BrowserDiagnostic({ codes: ["after_reject_control_not_found"], rejectAmbiguity: detail })).toBeNull();
    expect(readPublicAuditV2BrowserDiagnostic({ codes: ["after_reject_control_ambiguous"] })).toEqual({ codes: ["after_reject_control_ambiguous"] });
  });

  it("diagnoses the accept_withdraw branch as not attempted by the V2 pipeline", () => {
    expect(diagnoseAcceptWithdrawNotAttempted()).toEqual({ codes: ["accept_withdraw_not_attempted"] });
    expect(readPublicAuditV2BrowserDiagnostic({ codes: ["accept_withdraw_not_attempted"] })).toEqual({ codes: ["accept_withdraw_not_attempted"] });
  });
});
