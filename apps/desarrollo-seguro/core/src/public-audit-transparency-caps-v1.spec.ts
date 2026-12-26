import { describe, expect, it } from "vitest";
import type { PublicAuditSingleScoreControlV1 } from "./public-audit-single-score-v1.js";
import { publicAuditTransparencyCapsV1 } from "./public-audit-transparency-caps-v1.js";
import type { PublicAuditTransparencySignalV1 } from "./public-audit-transparency-v1.js";

const l4 = (extra: Partial<PublicAuditSingleScoreControlV1> = {}): PublicAuditSingleScoreControlV1 =>
  ({ controlId: "L4", status: "failed", deduction: 20, ...extra }) as PublicAuditSingleScoreControlV1;
const signal = (code: "TR-A1" | "TR-B3", state: PublicAuditTransparencySignalV1["state"] = "detected"): PublicAuditTransparencySignalV1 =>
  ({ code, state });

const NO_POLICY = { reason: "privacy_policy_not_located", maximum: 50, findingRef: "TR-A1" };
const NO_REJECT = { reason: "reject_not_on_first_layer", maximum: 50, findingRef: "L4" };
const LESS_VISIBLE = { reason: "reject_less_visible", maximum: 50, findingRef: "TR-B3" };

function caps(input: Partial<Parameters<typeof publicAuditTransparencyCapsV1>[0]>) {
  return publicAuditTransparencyCapsV1({ signals: [], controls: [], rejectionRequiresPayment: false, ...input });
}

describe("publicAuditTransparencyCapsV1 (PESOS §5: los tres topes que hoy se miden)", () => {
  it("limits to 50 for each accredited fact, in the order of the table", () => {
    expect(caps({ signals: [signal("TR-B3"), signal("TR-A1")], controls: [l4()] })).toEqual([NO_POLICY, NO_REJECT, LESS_VISIBLE]);
  });

  it("also applies when rejecting is only behind «Configurar»", () => {
    expect(caps({ controls: [l4({ observation: "reject_only_behind_configure" })] })).toEqual([NO_REJECT]);
  });

  it("does not apply to an L4 failed through a substitute button", () => {
    for (const observation of ["substitute_necessary_continued_tracking", "substitute_counted_in_l2"] as const) {
      expect(caps({ controls: [l4({ observation })] }), observation).toEqual([]);
    }
  });

  it("never applies with what was not measured or not found", () => {
    for (const state of ["not_measured", "not_detected", "not_applicable"] as const) {
      expect(caps({ signals: [signal("TR-A1", state), signal("TR-B3", state)] }), state).toEqual([]);
    }
    for (const status of ["not_evaluated", "not_applicable", "passed"] as const) {
      expect(caps({ controls: [l4({ status, deduction: 0 })] }), status).toEqual([]);
    }
  });

  it("does not cap the reject button cases when rejecting requires payment", () => {
    expect(caps({ signals: [signal("TR-A1"), signal("TR-B3")], controls: [l4()], rejectionRequiresPayment: true })).toEqual([NO_POLICY]);
  });
});
