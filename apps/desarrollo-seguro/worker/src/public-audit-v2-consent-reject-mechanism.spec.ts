import { describe, expect, it } from "vitest";
import { groupPublicAuditV2RejectCandidatesByMechanism } from "./public-audit-v2-consent-reject-mechanism.js";

describe("groupPublicAuditV2RejectCandidatesByMechanism", () => {
  it("candidatos sin clave forman un único grupo", () => {
    const groups = groupPublicAuditV2RejectCandidatesByMechanism([{ nodeIndex: 1 }, { nodeIndex: 4, mechanismKey: null }]);
    expect(groups).toEqual([[{ nodeIndex: 1 }, { nodeIndex: 4, mechanismKey: null }]]);
  });

  it("cadena vacía y clave ausente se tratan como el mismo mecanismo", () => {
    const groups = groupPublicAuditV2RejectCandidatesByMechanism([{ nodeIndex: 0, mechanismKey: "" }, { nodeIndex: 2 }]);
    expect(groups).toHaveLength(1);
  });

  it("dos claves distintas producen dos grupos en orden de primera aparición", () => {
    const groups = groupPublicAuditV2RejectCandidatesByMechanism([
      { nodeIndex: 3, mechanismKey: "cmp-b" },
      { nodeIndex: 5, mechanismKey: "cmp-a" },
      { nodeIndex: 7, mechanismKey: "cmp-b" },
    ]);
    expect(groups.map((group) => group.map((candidate) => candidate.nodeIndex))).toEqual([[3, 7], [5]]);
  });

  it("conserva el orden de entrada dentro de cada grupo", () => {
    const groups = groupPublicAuditV2RejectCandidatesByMechanism([
      { nodeIndex: 9, mechanismKey: "x" },
      { nodeIndex: 2, mechanismKey: "x" },
    ]);
    expect(groups).toEqual([[{ nodeIndex: 9, mechanismKey: "x" }, { nodeIndex: 2, mechanismKey: "x" }]]);
  });

  it("sin candidatos no hay grupos", () => {
    expect(groupPublicAuditV2RejectCandidatesByMechanism([])).toEqual([]);
  });
});
