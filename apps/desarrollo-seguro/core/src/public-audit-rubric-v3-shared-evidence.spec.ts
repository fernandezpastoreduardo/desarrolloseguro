import { describe, expect, it } from "vitest";
import { calculatePublicAuditRubricV2, type PublicAuditFactGroupRubricV2 } from "./public-audit-rubric-v2.js";
import { calculatePublicAuditRubricV3 } from "./public-audit-rubric-v3.js";
import type { PublicAuditFindingV1 } from "./public-audit-findings-v1.js";

/** SEC4W, REV2 F4: la deduplicación entre grupos que comparten filas cambia la V3 y no la V2. */
const EVIDENCE = ["evidence-one", "evidence-two"];
const SOURCES: string[] = [];

function finding(digit: string, evidenceRefs: string[]): PublicAuditFindingV1 {
  const uuid = `${digit.repeat(8)}-${digit.repeat(4)}-4${digit.repeat(3)}-8${digit.repeat(3)}-${digit.repeat(12)}`;
  return {
    findingId: uuid,
    findingCode: "tracking_before_consent",
    classification: "privacy",
    phase: "accepted",
    status: "accredited",
    severity: "moderate",
    certainty: "confirmed",
    evidenceRefs,
    sourceRefs: [],
    legalBasisRefs: [],
  };
}

function group(ref: string, findingItem: PublicAuditFindingV1, evidenceRefs: string[]): PublicAuditFactGroupRubricV2 {
  return { factGroupRef: ref, findingIds: [findingItem.findingId], evidenceRefs };
}

describe("rúbrica V3 frente a V2 con filas de evidencia compartidas (SEC4W, REV2 F4)", () => {
  it("dos grupos con las mismas filas: la V3 penaliza una vez y la V2 penaliza las dos", () => {
    const a = finding("1", ["evidence-one"]);
    const b = finding("4", ["evidence-one"]);
    const input = {
      essentialObservationStatus: "complete" as const,
      findings: [a, b],
      factGroups: [group("fact-a", a, ["evidence-one"]), group("fact-b", b, ["evidence-one"])],
      evidenceRefs: EVIDENCE,
      sourceRefs: SOURCES,
    };

    expect(calculatePublicAuditRubricV2(input).score).toBe(84);
    expect(calculatePublicAuditRubricV3(input).score).toBe(92);
  });

  it("dos grupos sin filas compartidas: la V3 y la V2 dan la misma nota", () => {
    const a = finding("1", ["evidence-one"]);
    const b = finding("4", ["evidence-two"]);
    const input = {
      essentialObservationStatus: "complete" as const,
      findings: [a, b],
      factGroups: [group("fact-a", a, ["evidence-one"]), group("fact-b", b, ["evidence-two"])],
      evidenceRefs: EVIDENCE,
      sourceRefs: SOURCES,
    };

    expect(calculatePublicAuditRubricV2(input).score).toBe(84);
    expect(calculatePublicAuditRubricV3(input).score).toBe(84);
  });
});
