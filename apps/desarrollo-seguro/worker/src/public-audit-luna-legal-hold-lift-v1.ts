/**
 * Registro del levantamiento de una conservación excepcional (`legal_hold`) de evidencias de Luna (LV5c,
 * `public-audit-v2-luna-vision.md`, secciones 8.1 y 14.3; dictamen #14 §7.a).
 * Módulo puro: no escribe en base de datos, no borra evidencias y no consulta reclamaciones; recibe el estado ya resuelto.
 *
 * Resultados de la decisión (`resultado mantener/levantar/revisar`):
 * - `levantar`: la conservación pasa a `lifted` con `liftPublicAuditLunaLegalHoldV1` y exige fecha de revisión jurídica.
 * - `mantener`: la conservación sigue `active`; el registro documenta por qué no se levanta.
 * - `revisar`: la conservación sigue `active` y la decisión se aplaza; el registro documenta el aplazamiento.
 *
 * El levantamiento no borra por sí mismo. Solo registra la decisión y, si procede, cambia el estado de la conservación.
 * La eliminación la decide después `decidePublicAuditLunaEvidenceErasureV1`, y el plazo ordinario restante que se
 * registra aquí indica cuánto queda de la conservación ordinaria en el momento de la decisión.
 */

import { parseCanonicalUtcInstantV1 } from "./public-audit-luna-evidence-calendar-v1.js";
import {
  assertValidPublicAuditLunaLegalHoldV1,
  liftPublicAuditLunaLegalHoldV1,
  type PublicAuditLunaLegalHoldV1,
} from "./public-audit-luna-evidence-legal-hold-v1.js";
import {
  computePublicAuditLunaEvidenceRetentionV1,
  type PublicAuditLunaEvidenceOrdinaryRetentionInputV1,
} from "./public-audit-luna-evidence-retention-v1.js";
import {
  type PublicAuditLunaClaimStatusV1,
  requireClaimStatusV1,
  requireRecordTextV1,
} from "./public-audit-luna-legal-hold-record-fields-v1.js";

export const PUBLIC_AUDIT_LUNA_LEGAL_HOLD_LIFT_RESULTS_V1 = ["mantener", "levantar", "revisar"] as const;

export type PublicAuditLunaLegalHoldLiftResultV1 = (typeof PUBLIC_AUDIT_LUNA_LEGAL_HOLD_LIFT_RESULTS_V1)[number];

export type PublicAuditLunaLegalHoldLiftRequestV1 = {
  legalHoldId: string;
  /** Identificador de la reclamación que motiva la conservación. */
  claimId: string;
  /** Evidencias afectadas por la conservación; no puede estar vacía ni repetir identificadores. */
  affectedEvidenceIds: readonly string[];
  /** Motivo de la conservación excepcional. */
  holdReason: string;
  claimStatus: PublicAuditLunaClaimStatusV1;
  /** Motivo del levantamiento o, si no se levanta, de la decisión de mantener o revisar. */
  reason: string;
  result: PublicAuditLunaLegalHoldLiftResultV1;
  /** Persona expresamente autorizada para la decisión. */
  authorizedBy: string;
  /** Fecha y hora de la decisión (instante UTC canónico). */
  decidedAt: string;
  /** Fecha de la revisión jurídica: obligatoria si `result` es `levantar`, `null` en los demás casos. */
  legalReviewDate: string | null;
  /** Estado actual de la conservación. Debe estar `active`. */
  hold: PublicAuditLunaLegalHoldV1;
  /** Régimen ordinario de la evidencia, para calcular el plazo ordinario restante. */
  ordinary: PublicAuditLunaEvidenceOrdinaryRetentionInputV1;
};

export type PublicAuditLunaLegalHoldLiftRecordV1 = {
  legalHoldId: string;
  claimId: string;
  affectedEvidenceIds: string[];
  holdReason: string;
  claimStatus: PublicAuditLunaClaimStatusV1;
  reason: string;
  result: PublicAuditLunaLegalHoldLiftResultV1;
  authorizedBy: string;
  decidedAt: string;
  legalReviewDate: string | null;
  /** Vencimiento del plazo ordinario, o `null` si la evidencia no tiene vencimiento fijo. */
  ordinaryExpiresAt: string | null;
  /** Días completos de plazo ordinario restantes en `decidedAt` (0 si ya venció), o `null` sin vencimiento fijo. */
  ordinaryRemainingDays: number | null;
  holdStatusAfter: "active" | "lifted";
};

export type PublicAuditLunaLegalHoldLiftOutcomeV1 = {
  record: PublicAuditLunaLegalHoldLiftRecordV1;
  /** Estado de la conservación tras la decisión: `lifted` solo con `levantar`; en otro caso, sin cambios. */
  hold: PublicAuditLunaLegalHoldV1;
};

export type PublicAuditLunaLegalHoldLiftErrorCodeV1 =
  | "invalid_evidence_list"
  | "invalid_result"
  | "invalid_instant"
  | "legal_review_date_missing"
  | "legal_review_date_unexpected"
  | "not_active"
  | "decided_before_placed";

export class PublicAuditLunaLegalHoldLiftErrorV1 extends Error {
  readonly code: PublicAuditLunaLegalHoldLiftErrorCodeV1;

  constructor(code: PublicAuditLunaLegalHoldLiftErrorCodeV1) {
    super(code);
    this.name = "PublicAuditLunaLegalHoldLiftErrorV1";
    this.code = code;
  }
}

const MS_PER_DAY = 24 * 60 * 60 * 1_000;

/**
 * Registra la decisión sobre una conservación activa. Lanza `PublicAuditLunaLegalHoldLiftErrorV1` ante campos inválidos
 * (los campos de texto lanzan `PublicAuditLunaRecordFieldErrorV1`). Una conservación ya levantada no admite decisiones.
 */
export function registerPublicAuditLunaLegalHoldLiftV1(
  request: PublicAuditLunaLegalHoldLiftRequestV1,
): PublicAuditLunaLegalHoldLiftOutcomeV1 {
  const hold = assertValidPublicAuditLunaLegalHoldV1(request.hold);
  if (hold.status !== "active") {
    throw new PublicAuditLunaLegalHoldLiftErrorV1("not_active");
  }
  const legalHoldId = requireRecordTextV1(request.legalHoldId);
  const claimId = requireRecordTextV1(request.claimId);
  const holdReason = requireRecordTextV1(request.holdReason);
  const reason = requireRecordTextV1(request.reason);
  const authorizedBy = requireRecordTextV1(request.authorizedBy);
  const claimStatus = requireClaimStatusV1(request.claimStatus);
  const affectedEvidenceIds = requireEvidenceIds(request.affectedEvidenceIds);
  if (!PUBLIC_AUDIT_LUNA_LEGAL_HOLD_LIFT_RESULTS_V1.includes(request.result)) {
    throw new PublicAuditLunaLegalHoldLiftErrorV1("invalid_result");
  }
  const decidedMs = parseCanonicalUtcInstantV1(request.decidedAt);
  if (decidedMs === null) {
    throw new PublicAuditLunaLegalHoldLiftErrorV1("invalid_instant");
  }
  if (decidedMs < Date.parse(hold.placedAt)) {
    throw new PublicAuditLunaLegalHoldLiftErrorV1("decided_before_placed");
  }
  if (request.result === "levantar" && request.legalReviewDate === null) {
    throw new PublicAuditLunaLegalHoldLiftErrorV1("legal_review_date_missing");
  }
  if (request.result !== "levantar" && request.legalReviewDate !== null) {
    throw new PublicAuditLunaLegalHoldLiftErrorV1("legal_review_date_unexpected");
  }

  const ordinaryExpiresAt = computePublicAuditLunaEvidenceRetentionV1(request.ordinary).expiresAt;
  const record: PublicAuditLunaLegalHoldLiftRecordV1 = {
    legalHoldId,
    claimId,
    affectedEvidenceIds,
    holdReason,
    claimStatus,
    reason,
    result: request.result,
    authorizedBy,
    decidedAt: request.decidedAt,
    legalReviewDate: request.legalReviewDate,
    ordinaryExpiresAt,
    ordinaryRemainingDays:
      ordinaryExpiresAt === null ? null : Math.max(0, Math.floor((Date.parse(ordinaryExpiresAt) - decidedMs) / MS_PER_DAY)),
    holdStatusAfter: request.result === "levantar" ? "lifted" : "active",
  };

  if (request.result === "levantar") {
    const lifted = liftPublicAuditLunaLegalHoldV1(hold, {
      liftedAt: request.decidedAt,
      reason,
      legalReviewDate: request.legalReviewDate as string,
    });
    return { record, hold: lifted };
  }
  return { record, hold };
}

function requireEvidenceIds(value: readonly string[]): string[] {
  if (!Array.isArray(value) || value.length === 0) {
    throw new PublicAuditLunaLegalHoldLiftErrorV1("invalid_evidence_list");
  }
  const ids = value.map((id) => requireRecordTextV1(id));
  if (new Set(ids).size !== ids.length) {
    throw new PublicAuditLunaLegalHoldLiftErrorV1("invalid_evidence_list");
  }
  return ids;
}
