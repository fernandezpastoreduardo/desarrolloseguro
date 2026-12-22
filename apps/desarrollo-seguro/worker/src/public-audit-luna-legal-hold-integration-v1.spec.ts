import { describe, expect, it } from "vitest";
import { decidePublicAuditLunaEvidenceErasureV1 } from "./public-audit-luna-evidence-erasure-v1.js";
import {
  placePublicAuditLunaLegalHoldV1,
  type PublicAuditLunaLegalHoldV1,
} from "./public-audit-luna-evidence-legal-hold-v1.js";
import {
  computePublicAuditLunaEvidenceRetentionV1,
  type PublicAuditLunaEvidenceOrdinaryRetentionInputV1,
} from "./public-audit-luna-evidence-retention-v1.js";
import { transformPublicAuditLunaEvidenceFragmentV1 } from "./public-audit-luna-evidence-transformation-v1.js";
import { registerPublicAuditLunaLegalHoldLiftV1 } from "./public-audit-luna-legal-hold-lift-v1.js";
import { registerPublicAuditLunaLegalHoldReviewV1 } from "./public-audit-luna-legal-hold-review-v1.js";

/**
 * Recorrido completo de una evidencia con conservación excepcional (LV5c): captura, enmascarado, colocación,
 * decisiones registradas, revisión semestral y levantamiento. Cada etapa usa los módulos reales, sin dobles.
 */
describe("recorrido de una conservación excepcional (LV5c)", () => {
  const CAPTURED = "2027-01-01T00:00:00.000Z";
  const PLACED = "2027-03-01T10:00:00.000Z";
  const ordinary: PublicAuditLunaEvidenceOrdinaryRetentionInputV1 = { clase: "sin_hallazgo", capturedAt: CAPTURED };

  it("registra cada etapa con su resultado verificable, de la colocación al levantamiento", () => {
    // 1. Enmascarado de la evidencia original antes de conservarla.
    const transformed = transformPublicAuditLunaEvidenceFragmentV1({
      originalFragment: "Contacto: privacidad@ejemplo.es, tel. 612 345 678, ref 612345678 (ID técnico)",
      transformedAt: "2027-01-01T12:00:00.000Z",
      preserveTokens: ["612345678"],
    });
    expect(transformed.redactedFragment).toBe(
      "Contacto: [CORREO ENMASCARADO], tel. [TELÉFONO ENMASCARADO], ref 612345678 (ID técnico)",
    );
    expect(transformed.transformation.omissions).toEqual([
      { kind: "correo", placeholder: "[CORREO ENMASCARADO]", count: 1 },
      { kind: "telefono", placeholder: "[TELÉFONO ENMASCARADO]", count: 1 },
    ]);

    // 2. Antes de la colocación, la evidencia sigue su régimen ordinario.
    expect(computePublicAuditLunaEvidenceRetentionV1(ordinary).expiresAt).toBe("2027-01-31T00:00:00.000Z");
    expect(decidePublicAuditLunaEvidenceErasureV1({ claimOpen: false, legalHold: null })).toEqual({
      outcome: "proceeds",
      legalBasis: "art_17_1_rgpd",
    });

    // 3. Colocación: sin vencimiento fijo, revisión a los 6 meses y borrado bloqueado.
    let hold: PublicAuditLunaLegalHoldV1 = placePublicAuditLunaLegalHoldV1({ placedAt: PLACED });
    const activeRetention = computePublicAuditLunaEvidenceRetentionV1({ clase: "legal_hold", underlying: ordinary, hold });
    expect(activeRetention).toEqual({
      expiresAt: null,
      basis: "legal_hold_active",
      reviewDueAt: "2027-09-01T10:00:00.000Z",
    });
    expect(decidePublicAuditLunaEvidenceErasureV1({ claimOpen: false, legalHold: hold })).toEqual({
      outcome: "rejected",
      legalBasis: "art_17_3_e_rgpd",
      reason: "legal_hold_active",
    });

    // 4. Decisión «mantener» con motivo: la conservación no cambia.
    const kept = registerPublicAuditLunaLegalHoldLiftV1({
      legalHoldId: "LH-0007",
      claimId: "REC-2027-007",
      affectedEvidenceIds: ["EV-7"],
      holdReason: "reclamación abierta sobre el aviso",
      claimStatus: "abierta",
      reason: "la reclamación sigue en curso",
      result: "mantener",
      authorizedBy: "responsable-delegada",
      decidedAt: "2027-06-01T09:30:00.000Z",
      legalReviewDate: null,
      hold,
      ordinary,
    });
    expect(kept.record).toMatchObject({
      result: "mantener",
      holdStatusAfter: "active",
      ordinaryExpiresAt: "2027-01-31T00:00:00.000Z",
      ordinaryRemainingDays: 0,
    });
    expect(kept.hold).toEqual(hold);

    // 5. Revisión semestral: actualiza la última revisión y fija la siguiente a 6 meses.
    const reviewed = registerPublicAuditLunaLegalHoldReviewV1({
      legalHoldId: "LH-0007",
      reviewedAt: "2027-08-15T08:00:00.000Z",
      reviewer: "revisor-delegado",
      claimStatus: "abierta",
      justification: "necesidad probatoria vigente",
      decision: "mantener",
      hold,
    });
    expect(reviewed.record.nextReviewDueAt).toBe("2028-02-15T08:00:00.000Z");
    hold = reviewed.hold;
    expect(computePublicAuditLunaEvidenceRetentionV1({ clase: "legal_hold", underlying: ordinary, hold }).reviewDueAt).toBe(
      "2028-02-15T08:00:00.000Z",
    );

    // 6. Levantamiento autorizado con revisión jurídica: la fecha efectiva pasa a la de revisión, sin borrar nada.
    const lifted = registerPublicAuditLunaLegalHoldLiftV1({
      legalHoldId: "LH-0007",
      claimId: "REC-2027-007",
      affectedEvidenceIds: ["EV-7"],
      holdReason: "reclamación abierta sobre el aviso",
      claimStatus: "cerrada",
      reason: "reclamación resuelta y revisión jurídica favorable",
      result: "levantar",
      authorizedBy: "responsable-delegada",
      decidedAt: "2027-10-01T09:00:00.000Z",
      legalReviewDate: "2027-09-30T00:00:00.000Z",
      hold,
      ordinary,
    });
    expect(lifted.record).toMatchObject({ result: "levantar", holdStatusAfter: "lifted", ordinaryRemainingDays: 0 });
    expect(computePublicAuditLunaEvidenceRetentionV1({ clase: "legal_hold", underlying: ordinary, hold: lifted.hold })).toEqual({
      expiresAt: "2027-09-30T00:00:00.000Z",
      basis: "legal_hold_lifted",
      reviewDueAt: null,
    });

    // 7. Tras el levantamiento, la decisión de borrado depende de la reclamación y de la conservación resultante.
    expect(decidePublicAuditLunaEvidenceErasureV1({ claimOpen: false, legalHold: lifted.hold })).toEqual({
      outcome: "proceeds",
      legalBasis: "art_17_1_rgpd",
    });
    expect(decidePublicAuditLunaEvidenceErasureV1({ claimOpen: true, legalHold: lifted.hold })).toEqual({
      outcome: "rejected",
      legalBasis: "art_17_3_e_rgpd",
      reason: "open_claim",
    });
  });
});
