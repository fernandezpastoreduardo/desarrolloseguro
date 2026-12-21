import { describe, expect, it } from "vitest";
import {
  decidePublicAuditLunaEvidenceErasureV1,
  PublicAuditLunaEvidenceErasureErrorV1,
} from "./public-audit-luna-evidence-erasure-v1.js";
import {
  liftPublicAuditLunaLegalHoldV1,
  placePublicAuditLunaLegalHoldV1,
  PublicAuditLunaLegalHoldErrorV1,
} from "./public-audit-luna-evidence-legal-hold-v1.js";

const activeHold = placePublicAuditLunaLegalHoldV1({ placedAt: "2027-01-05T00:00:00.000Z" });
const liftedHold = liftPublicAuditLunaLegalHoldV1(activeHold, {
  liftedAt: "2027-02-01T00:00:00.000Z",
  reason: "Reclamación resuelta tras revisión jurídica",
  legalReviewDate: "2027-02-01T00:00:00.000Z",
});

describe("decisión de borrado de evidencias de Luna", () => {
  it("procede sin reclamación abierta y sin conservación excepcional (art. 17.1 RGPD)", () => {
    expect(decidePublicAuditLunaEvidenceErasureV1({ claimOpen: false, legalHold: null })).toEqual({
      outcome: "proceeds",
      legalBasis: "art_17_1_rgpd",
    });
  });

  it("se rechaza con reclamación abierta (art. 17.3.e RGPD)", () => {
    expect(decidePublicAuditLunaEvidenceErasureV1({ claimOpen: true, legalHold: null })).toEqual({
      outcome: "rejected",
      legalBasis: "art_17_3_e_rgpd",
      reason: "open_claim",
    });
  });

  it("se rechaza con conservación excepcional activa aunque no haya reclamación (art. 17.3.e RGPD)", () => {
    expect(decidePublicAuditLunaEvidenceErasureV1({ claimOpen: false, legalHold: activeHold })).toEqual({
      outcome: "rejected",
      legalBasis: "art_17_3_e_rgpd",
      reason: "legal_hold_active",
    });
  });

  it("con conservación activa y reclamación abierta, el motivo es la reclamación", () => {
    expect(decidePublicAuditLunaEvidenceErasureV1({ claimOpen: true, legalHold: activeHold })).toEqual({
      outcome: "rejected",
      legalBasis: "art_17_3_e_rgpd",
      reason: "open_claim",
    });
  });

  it("con conservación levantada y sin reclamación abierta, procede", () => {
    expect(decidePublicAuditLunaEvidenceErasureV1({ claimOpen: false, legalHold: liftedHold })).toEqual({
      outcome: "proceeds",
      legalBasis: "art_17_1_rgpd",
    });
  });

  it("con conservación levantada pero reclamación todavía abierta, se rechaza por la reclamación", () => {
    expect(decidePublicAuditLunaEvidenceErasureV1({ claimOpen: true, legalHold: liftedHold })).toEqual({
      outcome: "rejected",
      legalBasis: "art_17_3_e_rgpd",
      reason: "open_claim",
    });
  });

  it.each([
    ["ausente", {}],
    ["cadena 'false'", { claimOpen: "false", legalHold: null }],
    ["número 0", { claimOpen: 0, legalHold: null }],
    ["null", { claimOpen: null, legalHold: null }],
    ["claimOpen sin legalHold", { claimOpen: false }],
    ["legalHold indefinido", { claimOpen: false, legalHold: undefined }],
  ])("rechaza un estado de reclamación o de conservación incompleto (%s) en lugar de decidir", (_label, input) => {
    expect(() =>
      decidePublicAuditLunaEvidenceErasureV1(input as unknown as Parameters<typeof decidePublicAuditLunaEvidenceErasureV1>[0]),
    ).toThrow(PublicAuditLunaEvidenceErasureErrorV1);
  });

  it("rechaza una conservación con forma inválida y no la trata como ausente", () => {
    expect(() =>
      decidePublicAuditLunaEvidenceErasureV1({
        claimOpen: false,
        legalHold: { status: "closed" } as unknown as typeof activeHold,
      }),
    ).toThrow(PublicAuditLunaLegalHoldErrorV1);
  });
});
