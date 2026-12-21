import { describe, expect, it } from "vitest";
import {
  decidePublicAuditLunaEvidenceErasureV1,
  PublicAuditLunaEvidenceErasureErrorV1,
} from "./public-audit-luna-evidence-erasure-v1.js";

describe("decisión de borrado de evidencias de Luna", () => {
  it("procede sin reclamación abierta (art. 17.1 RGPD)", () => {
    expect(decidePublicAuditLunaEvidenceErasureV1({ claimOpen: false })).toEqual({
      outcome: "proceeds",
      legalBasis: "art_17_1_rgpd",
    });
  });

  it("se rechaza con reclamación abierta (art. 17.3.e RGPD)", () => {
    expect(decidePublicAuditLunaEvidenceErasureV1({ claimOpen: true })).toEqual({
      outcome: "rejected",
      legalBasis: "art_17_3_e_rgpd",
      reason: "open_claim",
    });
  });

  it("no depende de que la evidencia sostenga un hallazgo publicado: solo cuenta la reclamación", () => {
    const decision = decidePublicAuditLunaEvidenceErasureV1({ claimOpen: false });
    expect(decision.outcome).toBe("proceeds");
  });

  it.each([
    ["ausente", {}],
    ["cadena 'false'", { claimOpen: "false" }],
    ["número 0", { claimOpen: 0 }],
    ["null", { claimOpen: null }],
  ])("rechaza un estado de reclamación no booleano (%s) en lugar de decidir", (_label, input) => {
    expect(() => decidePublicAuditLunaEvidenceErasureV1(input as unknown as { claimOpen: boolean })).toThrow(
      PublicAuditLunaEvidenceErasureErrorV1,
    );
  });
});
