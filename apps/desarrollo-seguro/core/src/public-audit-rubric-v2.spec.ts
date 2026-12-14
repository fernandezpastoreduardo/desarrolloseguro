import { describe, expect, it } from "vitest";
import { calculatePublicAuditRubricV2 } from "./public-audit-rubric-v2.js";
import type { PublicAuditFindingV1 } from "./public-audit-findings-v1.js";
import type { PublicAuditFactGroupRubricV2 } from "./public-audit-rubric-v2.js";

const EVIDENCE = ["evidence-one", "evidence-two", "evidence-law"];
const SOURCES = ["source-law"];
type TestFactGroup = PublicAuditFactGroupRubricV2 & { testFindings: PublicAuditFindingV1[] };

describe("public audit rubric v2", () => {
  it("charges one base for a group and keeps only its most severe consequence", () => {
    const result = calculatePublicAuditRubricV2(input([
      fact("fact-a", [finding("a", "moderate"), finding("b", "critical")]),
    ]));

    expect(result).toMatchObject({ rubricVersion: "public-audit-rubric-v2", score: 39 });
    expect(result.groups).toEqual([{
      factGroupRef: "fact-a", severity: "critical", consequencePenalty: 61,
      distributionPenalty: 0, verifiedOrganizationCount: 0,
      findingIds: [id("a"), id("b")],
    }]);
    expect(result.severityCaps).toEqual([{ factGroupRef: "fact-a", severity: "critical", maximum: 39 }]);
  });

  it("keeps legal findings at least grave without downgrading critical", () => {
    const grave = calculatePublicAuditRubricV2(input([
      fact("legal-grave", [finding("legal-a", "grave", { classification: "legal" })]),
    ]));
    const critical = calculatePublicAuditRubricV2(input([
      fact("legal-critical", [finding("legal-b", "critical", { classification: "legal" })]),
    ]));

    expect(grave.groups[0]?.severity).toBe("grave");
    expect(grave.score).toBe(50);
    expect(critical.groups[0]?.severity).toBe("critical");
    expect(critical.score).toBe(39);
    expect(critical.severityCaps).toEqual([{ factGroupRef: "legal-critical", severity: "critical", maximum: 39 }]);
  });

  it("uses only evidence-backed distinct recipient organizations for distribution", () => {
    const one = calculatePublicAuditRubricV2(input([
      fact("one", [finding("a", "moderate")], 1),
    ]));
    const two = calculatePublicAuditRubricV2(input([
      fact("two", [finding("a", "moderate")], 2),
    ]));
    const twenty = calculatePublicAuditRubricV2(input([
      fact("twenty", [finding("a", "moderate")], 20),
    ]));
    const moreThanCap = calculatePublicAuditRubricV2(input([
      fact("capped", [finding("a", "moderate")], 17),
    ]));

    expect(one.groups[0]).toMatchObject({ consequencePenalty: 8, distributionPenalty: 0, verifiedOrganizationCount: 1 });
    expect(one.score).toBe(92);
    expect(two.groups[0]?.distributionPenalty).toBe(2);
    expect(two.score).toBe(90);
    expect(twenty.groups[0]?.distributionPenalty).toBe(30);
    expect(twenty.score).toBe(62);
    expect(moreThanCap.groups[0]?.distributionPenalty).toBe(30);
  });

  it("does not charge volume when repeated requests or cookies map to one recipient", () => {
    const result = calculatePublicAuditRubricV2(input([
      fact("fact-a", [finding("a", "moderate")], 1),
    ]));
    expect(result.groups[0]?.verifiedOrganizationCount).toBe(1);
    expect(result.groups[0]?.distributionPenalty).toBe(0);
    expect(result.score).toBe(92);
    const withRequestCount = {
      ...input([fact("fact-a", [finding("a", "moderate")], 1)]), requestCount: 99,
    } as unknown as Parameters<typeof calculatePublicAuditRubricV2>[0];
    expect(() => calculatePublicAuditRubricV2(withRequestCount)).toThrow("public_audit_rubric_v2_invalid");
  });

  it("does not penalize candidate findings or let them activate severity caps", () => {
    const candidate: PublicAuditFindingV1 = {
      ...finding("a", "critical"), status: "candidate", certainty: "possible",
    };
    const result = calculatePublicAuditRubricV2(input([fact("fact-a", [candidate])]));

    expect(result.score).toBe(100);
    expect(result.groups[0]).toMatchObject({ severity: "none", consequencePenalty: 0, distributionPenalty: 0 });
    expect(result.severityCaps).toEqual([]);
  });

  it("returns no score when essential observation is incomplete", () => {
    const result = calculatePublicAuditRubricV2({ ...input([]), essentialObservationStatus: "incomplete" });
    expect(result).toMatchObject({ score: null, reasonCode: "essential_observation_incomplete" });
  });

  it("rejects duplicate organizations, missing evidence, and cross-group finding reuse", () => {
    const base = input([fact("fact-a", [finding("a", "moderate")], 2)]);
    const duplicateOrganizations = structuredClone(base);
    duplicateOrganizations.factGroups[0]!.verifiedOrganizations![1]!.organizationRef = "organization-1";
    expect(() => calculatePublicAuditRubricV2(duplicateOrganizations)).toThrow("public_audit_rubric_v2_invalid");

    const missingOrgEvidence = structuredClone(base);
    missingOrgEvidence.factGroups[0]!.verifiedOrganizations![0]!.evidenceRefs = ["missing-evidence"];
    expect(() => calculatePublicAuditRubricV2(missingOrgEvidence)).toThrow("public_audit_rubric_v2_invalid");

    const duplicatedFinding = input([
      fact("fact-a", [finding("a", "moderate")]),
      { ...fact("fact-b", [finding("b", "low")]), findingIds: [id("a")] },
    ]);
    expect(() => calculatePublicAuditRubricV2(duplicatedFinding)).toThrow("public_audit_rubric_v2_invalid");
  });

  it("requires distribution to be supported by an accredited privacy finding", () => {
    const nonPrivacy = finding("a", "moderate", { classification: "technical" });
    expect(() => calculatePublicAuditRubricV2(input([fact("fact-a", [nonPrivacy], 2)])))
      .toThrow("public_audit_rubric_v2_invalid");
  });

  it("rejects more than 2,000 verified organizations before scoring", () => {
    expect(() => calculatePublicAuditRubricV2(input([
      fact("fact-a", [finding("a", "moderate")], 2_001),
    ]))).toThrow("public_audit_rubric_v2_invalid");
  });
});

function input(factGroups: TestFactGroup[]) {
  return {
    essentialObservationStatus: "complete" as const,
    findings: factGroups.flatMap((group) => group.testFindings),
    factGroups: factGroups.map(({ testFindings, ...group }) => {
      void testFindings;
      return group;
    }),
    evidenceRefs: EVIDENCE,
    sourceRefs: SOURCES,
  };
}

function fact(ref: string, findings: PublicAuditFindingV1[], verifiedOrganizationCount?: number): TestFactGroup {
  return {
    factGroupRef: ref,
    findingIds: findings.map((item) => item.findingId),
    evidenceRefs: [
      "evidence-one",
      ...(findings.some((item) => item.classification === "legal") ? ["evidence-law"] : []),
      ...(verifiedOrganizationCount === undefined ? [] : ["evidence-two"]),
    ],
    ...(verifiedOrganizationCount === undefined ? {} : {
      scaleBasis: "tracking_or_data_distribution" as const,
      verifiedOrganizations: Array.from({ length: verifiedOrganizationCount }, (_, index) => ({
        organizationRef: `organization-${index + 1}`,
        evidenceRefs: ["evidence-two"],
      })),
    }),
    testFindings: findings,
  };
}

function finding(
  name: string,
  severity: "low" | "moderate" | "grave" | "critical",
  overrides: Partial<PublicAuditFindingV1> = {},
): PublicAuditFindingV1 {
  const legal = overrides.classification === "legal";
  return {
    findingId: id(name),
    findingCode: legal ? "legal_violation" : "tracking_before_consent",
    classification: "privacy",
    phase: "accepted",
    status: "accredited",
    severity,
    certainty: "confirmed",
    evidenceRefs: legal ? ["evidence-one", "evidence-law"] : ["evidence-one"],
    sourceRefs: legal ? ["source-law"] : [],
    legalBasisRefs: legal ? ["source-law"] : [],
    ...overrides,
  };
}

function id(name: string): string {
  const digit = name === "legal-a" ? "2" : name === "legal-b" ? "3" : name === "b" ? "4" : "1";
  return `${digit.repeat(8)}-${digit.repeat(4)}-4${digit.repeat(3)}-8${digit.repeat(3)}-${digit.repeat(12)}`;
}
