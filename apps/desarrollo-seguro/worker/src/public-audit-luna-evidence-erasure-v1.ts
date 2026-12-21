/**
 * Decisión sobre solicitudes de borrado de evidencias de Luna (LV5, `public-audit-v2-luna-vision.md`, sección 8).
 * Regla decidida por el desarrollador 2026-12-21: el borrado a solicitud del titular procede salvo reclamación abierta
 * (art. 17.3.e RGPD). Módulo puro: no ejecuta el borrado ni consulta el estado de las reclamaciones.
 */

export type PublicAuditLunaEvidenceErasureInputV1 = {
  /** `true` mientras haya una reclamación abierta sobre la evidencia. */
  claimOpen: boolean;
};

export type PublicAuditLunaEvidenceErasureDecisionV1 =
  | { outcome: "proceeds"; legalBasis: "art_17_1_rgpd" }
  | { outcome: "rejected"; legalBasis: "art_17_3_e_rgpd"; reason: "open_claim" };

export class PublicAuditLunaEvidenceErasureErrorV1 extends Error {
  constructor() {
    super("invalid_claim_state");
    this.name = "PublicAuditLunaEvidenceErasureErrorV1";
  }
}

/** Una reclamación abierta impide el borrado; sin ella, la solicitud del titular procede. */
export function decidePublicAuditLunaEvidenceErasureV1(
  input: PublicAuditLunaEvidenceErasureInputV1,
): PublicAuditLunaEvidenceErasureDecisionV1 {
  if (typeof input.claimOpen !== "boolean") {
    throw new PublicAuditLunaEvidenceErasureErrorV1();
  }
  if (input.claimOpen) {
    return { outcome: "rejected", legalBasis: "art_17_3_e_rgpd", reason: "open_claim" };
  }
  return { outcome: "proceeds", legalBasis: "art_17_1_rgpd" };
}
