import { describe, expect, it } from "vitest";
import { calculatePublicAuditRubricV2, type PublicAuditFactGroupRubricV2 } from "./public-audit-rubric-v2.js";
import { calculatePublicAuditRubricV3, PUBLIC_AUDIT_RUBRIC_VERSION_V3 } from "./public-audit-rubric-v3.js";
import type { PublicAuditFindingV1 } from "./public-audit-findings-v1.js";

/*
 * PL1 (dictamen 34 y decisión del desarrollador): filas de evidencia compartidas entre grupos del mismo informe no se
 * penalizan dos veces. La V2 queda intacta para los informes publicados; la V3 es la rúbrica de los informes nuevos.
 */
const EVIDENCE = ["evidence-one", "evidence-two", "evidence-law"];
const SOURCES = ["source-law"];

describe("rúbrica V3: evidencias compartidas penalizan una vez", () => {
  it("L1 y L3 con las mismas filas suman una sola penalización de 50 (la V2 sigue sumando 100)", () => {
    const legalA = finding("legal-a", "grave", { classification: "legal" });
    const legalB = finding("legal-b", "grave", { classification: "legal" });
    const groups: PublicAuditFactGroupRubricV2[] = [
      { factGroupRef: "l1", findingIds: [legalA.findingId], evidenceRefs: ["evidence-one", "evidence-law"] },
      { factGroupRef: "l3", findingIds: [legalB.findingId], evidenceRefs: ["evidence-one", "evidence-law"] },
    ];
    const v2Input = inputOf(groups, [legalA, legalB]);

    const v2 = calculatePublicAuditRubricV2(v2Input);
    const v3 = calculatePublicAuditRubricV3(v2Input);

    expect(v2.score).toBe(0);
    expect(v3).toMatchObject({ rubricVersion: PUBLIC_AUDIT_RUBRIC_VERSION_V3, score: 50 });
    expect(v3.groups).toEqual(v2.groups);
  });

  it("grupos sin filas compartidas (L3 con filas propias) conservan cada penalización", () => {
    const a = finding("a", "grave", { evidenceRefs: ["evidence-one"] });
    const b = finding("b", "grave", { evidenceRefs: ["evidence-two"] });
    const groups: PublicAuditFactGroupRubricV2[] = [
      { factGroupRef: "g-a", findingIds: [a.findingId], evidenceRefs: ["evidence-one"] },
      { factGroupRef: "g-b", findingIds: [b.findingId], evidenceRefs: ["evidence-two"] },
    ];
    expect(calculatePublicAuditRubricV3(inputOf(groups, [a, b])).score).toBe(0);
  });

  it("un grupo compartido se penaliza por su gravedad máxima, no por la suma", () => {
    const a = finding("a", "moderate", { evidenceRefs: ["evidence-one"] });
    const b = finding("b", "critical", { evidenceRefs: ["evidence-one"] });
    const groups: PublicAuditFactGroupRubricV2[] = [
      { factGroupRef: "g-a", findingIds: [a.findingId], evidenceRefs: ["evidence-one"] },
      { factGroupRef: "g-b", findingIds: [b.findingId], evidenceRefs: ["evidence-one"] },
    ];
    const v3 = calculatePublicAuditRubricV3(inputOf(groups, [a, b]));
    expect(v3.score).toBe(39);
    expect(v3.severityCaps).toEqual(calculatePublicAuditRubricV2(inputOf(groups, [a, b])).severityCaps);
  });
});

type Group = PublicAuditFactGroupRubricV2;

function inputOf(factGroups: Group[], findings: PublicAuditFindingV1[]) {
  return {
    essentialObservationStatus: "complete" as const,
    findings,
    factGroups,
    evidenceRefs: EVIDENCE,
    sourceRefs: SOURCES,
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
