/**
 * Decisión sobre solicitudes de borrado de evidencias de Luna (LV5 y LV5b, `public-audit-v2-luna-vision.md`, secciones 8 y 8.1).
 * Regla decidida por el desarrollador 2026-12-21: el borrado a solicitud del titular procede salvo reclamación abierta
 * (art. 17.3.e RGPD). LV5b añade, por decisión del abogado (dictamen #13 §3.a), que una conservación excepcional activa
 * (`legal_hold`) también impide el borrado: no se levanta automáticamente por el paso del plazo ni por cerrar la incidencia.
 * Módulo puro: no ejecuta el borrado ni consulta reclamaciones ni bases de datos; recibe el estado ya resuelto.
 */

import {
  assertValidPublicAuditLunaLegalHoldV1,
  type PublicAuditLunaLegalHoldV1,
} from "./public-audit-luna-evidence-legal-hold-v1.js";

export type PublicAuditLunaEvidenceErasureInputV1 = {
  /** `true` mientras haya una reclamación abierta sobre la evidencia. */
  claimOpen: boolean;
  /** Conservación excepcional de la evidencia; `null` cuando no existe. */
  legalHold: PublicAuditLunaLegalHoldV1 | null;
};

export type PublicAuditLunaEvidenceErasureDecisionV1 =
  | { outcome: "proceeds"; legalBasis: "art_17_1_rgpd" }
  | { outcome: "rejected"; legalBasis: "art_17_3_e_rgpd"; reason: "open_claim" | "legal_hold_active" };

export class PublicAuditLunaEvidenceErasureErrorV1 extends Error {
  constructor() {
    super("invalid_claim_state");
    this.name = "PublicAuditLunaEvidenceErasureErrorV1";
  }
}

/**
 * Una reclamación abierta o una conservación excepcional activa impiden el borrado. Sin ninguna de las dos, la
 * solicitud del titular procede. Una conservación levantada no bloquea. Las entradas incompletas se rechazan:
 * no se asume ausencia de reclamación ni de conservación.
 * Una conservación con forma inválida lanza `PublicAuditLunaLegalHoldErrorV1`.
 */
export function decidePublicAuditLunaEvidenceErasureV1(
  input: PublicAuditLunaEvidenceErasureInputV1,
): PublicAuditLunaEvidenceErasureDecisionV1 {
  if (typeof input.claimOpen !== "boolean" || input.legalHold === undefined) {
    throw new PublicAuditLunaEvidenceErasureErrorV1();
  }
  if (input.legalHold !== null) {
    assertValidPublicAuditLunaLegalHoldV1(input.legalHold);
  }
  if (input.claimOpen) {
    return { outcome: "rejected", legalBasis: "art_17_3_e_rgpd", reason: "open_claim" };
  }
  if (input.legalHold !== null && input.legalHold.status === "active") {
    return { outcome: "rejected", legalBasis: "art_17_3_e_rgpd", reason: "legal_hold_active" };
  }
  return { outcome: "proceeds", legalBasis: "art_17_1_rgpd" };
}
