import { describe, expect, it } from "vitest";
import { describePublicAuditV2RejectAmbiguity } from "./public-audit-v2-consent-reject-ambiguity.js";
import type { PublicAuditV2ConsentControlNode } from "./public-audit-v2-consent-control-candidates.js";
import type { PublicAuditV2RejectControlMeasure } from "./public-audit-v2-consent-reject-visibility.js";

const viewport = { width: 1280, height: 800 };
const visible: PublicAuditV2RejectControlMeasure = {
  box: { x: 900, y: 600, width: 120, height: 40 },
  opacity: 1,
  visibility: "visible",
  centerCovered: false,
};
const hidden: PublicAuditV2RejectControlMeasure = { ...visible, visibility: "hidden" };

function node(overrides: Partial<PublicAuditV2ConsentControlNode> & { text: string }): PublicAuditV2ConsentControlNode {
  return { role: "button", domId: null, mechanismKey: null, consentContainer: true, measure: visible, ...overrides };
}

describe("reject control ambiguity diagnostic (CUB2)", () => {
  it("returns null when the reject control is not ambiguous", () => {
    expect(describePublicAuditV2RejectAmbiguity([node({ text: "Rechazar" })], viewport)).toBeNull();
  });

  it("counts two CMP mechanisms with one visible reject control each as multiple_mechanisms", () => {
    const nodes = [
      node({ text: "Rechazar", mechanismKey: "cmp-a" }),
      node({ text: "Rechazar todo", mechanismKey: "cmp-b" }),
    ];
    const detail = describePublicAuditV2RejectAmbiguity(nodes, viewport);
    expect(detail).toMatchObject({
      candidateCount: 2,
      mechanismCount: 2,
      perMechanismCounts: [1, 1],
      tieReason: "multiple_mechanisms",
      roleCounts: { button: 2, link: 0 },
      hiddenCount: 0,
    });
  });

  it("counts a button and a link in the same mechanism as multiple_candidates_same_mechanism", () => {
    const nodes = [
      node({ text: "Rechazar", role: "button", mechanismKey: "cmp-a" }),
      node({ text: "Rechazar cookies", role: "link", mechanismKey: "cmp-a" }),
    ];
    expect(describePublicAuditV2RejectAmbiguity(nodes, viewport)).toMatchObject({
      candidateCount: 2,
      mechanismCount: 1,
      perMechanismCounts: [2],
      tieReason: "multiple_candidates_same_mechanism",
      roleCounts: { button: 1, link: 1 },
    });
  });

  it("does not count hidden controls as candidates and reports them as hiddenCount", () => {
    const nodes = [
      node({ text: "Rechazar", mechanismKey: "cmp-a" }),
      node({ text: "Rechazar todo", mechanismKey: "cmp-b", measure: hidden }),
    ];
    expect(describePublicAuditV2RejectAmbiguity(nodes, viewport)).toBeNull();
    const twoVisible = [
      node({ text: "Rechazar", mechanismKey: "cmp-a" }),
      node({ text: "Rechazar todo", mechanismKey: "cmp-b" }),
      node({ text: "Rechazar cookies", mechanismKey: "cmp-c", measure: hidden }),
    ];
    expect(describePublicAuditV2RejectAmbiguity(twoVisible, viewport)).toMatchObject({ candidateCount: 2, hiddenCount: 1 });
  });

  it("publishes only closed codes and coarse positions, never labels, DOM ids or mechanism keys", () => {
    const nodes = [
      node({ text: "Rechazar", mechanismKey: "secreto-cmp-a", domId: "reject-all-id" }),
      node({ text: "Rechazar todo", mechanismKey: "secreto-cmp-b" }),
    ];
    const serialized = JSON.stringify(describePublicAuditV2RejectAmbiguity(nodes, viewport));
    expect(serialized).not.toMatch(/Rechazar|secreto|reject-all-id/u);
    expect(describePublicAuditV2RejectAmbiguity(nodes, viewport)?.positions).toEqual(["bottom_right", "bottom_right"]);
  });
});
