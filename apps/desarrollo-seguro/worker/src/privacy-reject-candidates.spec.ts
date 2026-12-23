import { describe, expect, it } from "vitest";
import { countRejectCandidates } from "./privacy-reject-candidates.js";

describe("countRejectCandidates", () => {
  it("counts only reject candidates, safe or not", () => {
    expect(countRejectCandidates([
      { kind: "reject" },
      { kind: "accept" },
      { kind: "reject" },
      { kind: "manage" },
      { kind: "save" },
    ])).toBe(2);
  });

  it("returns 0 when there are controls but none of them rejects", () => {
    expect(countRejectCandidates([{ kind: "accept" }, { kind: "manage" }])).toBe(0);
  });

  it("returns 0 for an empty first layer", () => {
    expect(countRejectCandidates([])).toBe(0);
  });
});
