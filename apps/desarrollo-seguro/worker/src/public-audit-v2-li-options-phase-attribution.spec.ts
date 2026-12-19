import { describe, expect, it } from "vitest";
import {
  attributePublicAuditV2LiRequests,
  PublicAuditV2LiPhaseOrderError,
  type PublicAuditV2LiFlowEvent,
} from "./public-audit-v2-li-options-phase-attribution.js";

const request = (requestId: string): PublicAuditV2LiFlowEvent => ({ kind: "request", requestId });
const action = (name: "observe_before_interaction" | "reject_click" | "open_preferences_panel"): PublicAuditV2LiFlowEvent => ({
  kind: "action",
  action: name,
});

describe("attributePublicAuditV2LiRequests", () => {
  it("attributes load requests to F0, requests after the reject click to F1, and panel-opening requests to F3 (A5)", () => {
    const events = [
      request("load"),
      action("observe_before_interaction"),
      request("before-click"),
      action("reject_click"),
      request("after-reject"),
      action("open_preferences_panel"),
      request("panel-open"),
    ];
    expect(attributePublicAuditV2LiRequests(events)).toEqual([
      { requestId: "load", phase: "F0" },
      { requestId: "before-click", phase: "F0" },
      { requestId: "after-reject", phase: "F1" },
      { requestId: "panel-open", phase: "F3" },
    ]);
  });

  it("never attributes panel-opening requests to the reject phase", () => {
    const attributed = attributePublicAuditV2LiRequests([
      action("observe_before_interaction"),
      action("reject_click"),
      action("open_preferences_panel"),
      request("panel"),
    ]);
    expect(attributed).toEqual([{ requestId: "panel", phase: "F3" }]);
  });

  it.each([
    ["a reject before the observation", [action("reject_click")]],
    ["a repeated observation", [action("observe_before_interaction"), action("observe_before_interaction")]],
    ["a second reject click", [action("observe_before_interaction"), action("reject_click"), action("reject_click")]],
    ["the panel before the reject", [action("observe_before_interaction"), action("open_preferences_panel"), action("reject_click")]],
  ])("rejects %s with a closed error", (_label, events) => {
    expect(() => attributePublicAuditV2LiRequests(events)).toThrow(PublicAuditV2LiPhaseOrderError);
  });
});
