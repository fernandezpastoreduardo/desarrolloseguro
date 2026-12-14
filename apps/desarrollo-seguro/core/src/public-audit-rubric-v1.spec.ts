import { describe, expect, it } from "vitest";
import { calculatePublicAuditRubricV1 } from "./public-audit-rubric-v1.js";
import type { PublicAuditFindingV1 } from "./public-audit-findings-v1.js";

const evidenceRefs = ["evidence-one", "evidence-two"];
const sourceRefs = ["source-law"];

describe("public audit rubric v1", () => {
  it("deduplicates a fact group and charges only its most severe consequence", () => {
    const result = calculatePublicAuditRubricV1(input([
      fact("fact-a", [finding("finding-a", "moderate"), finding("finding-b", "grave")]),
    ]));

    expect(result.score).toBe(50);
    expect(result.groups).toMatchObject([{ factGroupRef: "fact-a", consequencePenalty: 50, scalePenalty: 0 }]);
  });

  it("adds one bounded scale penalty for verified distinct recipient organizations", () => {
    const one = calculatePublicAuditRubricV1(input([
      fact("fact-a", [finding("finding-a", "moderate")], 1),
    ]));
    const twenty = calculatePublicAuditRubricV1(input([
      fact("fact-a", [finding("finding-a", "moderate")], 20),
    ]));

    expect(one.score).toBe(92);
    expect(twenty.score).toBe(62);
    expect(twenty.groups[0]?.scalePenalty).toBe(30);

    expect(() => calculatePublicAuditRubricV1(input([
      { ...fact("fact-a", [finding("finding-a", "moderate")], 20), scaleBasis: undefined },
    ]))).toThrow("public_audit_rubric_invalid");
  });

  it("penalizes a lower-severity accredited harm once", () => {
    const result = calculatePublicAuditRubricV1(input([
      fact("fact-a", [{ ...finding("finding-a", "moderate"), severity: "low" }]),
    ]));

    expect(result.score).toBe(97);
    expect(result.groups[0]?.consequencePenalty).toBe(3);
  });

  it("does not penalize candidates and does not publish an incomplete essential observation", () => {
    const candidate: PublicAuditFindingV1 = { ...finding("finding-a", "critical"), status: "candidate", certainty: "possible" };
    expect(calculatePublicAuditRubricV1(input([fact("fact-a", [candidate])])).score).toBe(100);

    const incomplete = calculatePublicAuditRubricV1({ ...input([]), essentialObservationStatus: "incomplete" });
    expect(incomplete).toMatchObject({ score: null, reasonCode: "essential_observation_incomplete" });
  });

  it("enforces grave and critical ceilings and raises accredited legal findings to grave", () => {
    const grave = calculatePublicAuditRubricV1(input([fact("fact-a", [finding("finding-a", "grave")])]));
    expect(grave.score).toBe(50);

    const legalFinding: PublicAuditFindingV1 = {
      ...finding("finding-a", "grave"), classification: "legal" as const,
      sourceRefs: ["source-law"], legalBasisRefs: ["source-law"],
    };
    const legal = calculatePublicAuditRubricV1(input([fact("fact-a", [legalFinding])]));
    expect(legal.groups[0]?.severity).toBe("grave");
    expect(legal.score).toBe(50);

    const critical = calculatePublicAuditRubricV1(input([fact("fact-a", [finding("finding-a", "critical")])]));
    expect(critical.score).toBe(39);
  });

  it("rejects unknown evidence references and duplicated finding assignments", () => {
    expect(() => calculatePublicAuditRubricV1(input([
      { ...fact("fact-a", [finding("finding-a", "moderate")]), evidenceRefs: ["missing"] },
    ]))).toThrow("public_audit_rubric_invalid");
    const first = finding("finding-a", "moderate");
    const second = finding("finding-b", "moderate");
    const twoFacts = input([fact("fact-a", [first]), fact("fact-b", [second])]);
    const duplicatedAssignment = {
      ...twoFacts,
      factGroups: [twoFacts.factGroups[0]!, { ...twoFacts.factGroups[1]!, findingIds: [first.findingId] }],
    };
    expect(() => calculatePublicAuditRubricV1(duplicatedAssignment)).toThrow("public_audit_rubric_invalid");
  });
});

function input(factGroups: ReturnType<typeof fact>[]) {
  return {
    essentialObservationStatus: "complete" as const,
    findings: factGroups.flatMap((group) => group.testFindings),
    factGroups,
    evidenceRefs,
    sourceRefs,
  };
}

function fact(ref: string, findings: PublicAuditFindingV1[], verifiedOrganizationCount?: number) {
  return {
    factGroupRef: ref,
    findingIds: findings.map((item) => item.findingId),
    testFindings: findings,
    evidenceRefs: ["evidence-one"],
    ...(verifiedOrganizationCount === undefined ? {} : {
      scaleBasis: "tracking_or_data_distribution" as const,
      verifiedOrganizations: Array.from({ length: verifiedOrganizationCount }, (_, index) => ({
        organizationRef: `organization-${index + 1}`,
        evidenceRefs: ["evidence-one"],
      })),
    }),
  };
}

function finding(id: string, severity: "moderate" | "grave" | "critical"): PublicAuditFindingV1 {
  return {
    findingId: id === "finding-b" ? "d38bca2f-5379-4c8f-843d-8f39d755a00b" : "d38bca2f-5379-4c8f-843d-8f39d755a00a",
    findingCode: "tracking_before_consent",
    classification: "privacy" as const,
    phase: "accepted" as const,
    status: "accredited" as const,
    severity,
    certainty: "confirmed" as const,
    evidenceRefs: ["evidence-one"],
    sourceRefs: [],
    legalBasisRefs: [],
  };
}
