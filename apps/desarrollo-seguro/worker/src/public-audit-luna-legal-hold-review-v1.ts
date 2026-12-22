/**
 * Registro de la revisión periódica de una conservación excepcional (`legal_hold`) de evidencias de Luna (LV5c,
 * `public-audit-v2-luna-vision.md`, secciones 8.1 y 14.3; dictamen #14 §7.b).
 * Módulo puro: no escribe en base de datos ni agenda tareas; calcula la fecha de la siguiente revisión.
 *
 * Una revisión no levanta la conservación: el levantamiento se registra con `public-audit-luna-legal-hold-lift-v1.ts`.
 * Mientras la decisión no sea `levantar`, la conservación sigue activa y la siguiente revisión vence 6 meses después de
 * esta (de fecha a fecha, en UTC).
 */

import { addUtcMonthsV1, parseCanonicalUtcInstantV1 } from "./public-audit-luna-evidence-calendar-v1.js";
import {
  assertValidPublicAuditLunaLegalHoldV1,
  computePublicAuditLunaLegalHoldReviewDueV1,
  PUBLIC_AUDIT_LUNA_LEGAL_HOLD_REVIEW_INTERVAL_MONTHS_V1,
  type PublicAuditLunaLegalHoldV1,
} from "./public-audit-luna-evidence-legal-hold-v1.js";
import {
  type PublicAuditLunaClaimStatusV1,
  requireClaimStatusV1,
  requireRecordTextV1,
} from "./public-audit-luna-legal-hold-record-fields-v1.js";

export const PUBLIC_AUDIT_LUNA_LEGAL_HOLD_REVIEW_DECISIONS_V1 = ["mantener", "levantar", "revisar"] as const;

export type PublicAuditLunaLegalHoldReviewDecisionV1 = (typeof PUBLIC_AUDIT_LUNA_LEGAL_HOLD_REVIEW_DECISIONS_V1)[number];

export type PublicAuditLunaLegalHoldReviewRequestV1 = {
  legalHoldId: string;
  /** Fecha y hora de la revisión (instante UTC canónico). */
  reviewedAt: string;
  /** Persona revisora. */
  reviewer: string;
  claimStatus: PublicAuditLunaClaimStatusV1;
  /** Justificación de la conservación que resta. */
  justification: string;
  decision: PublicAuditLunaLegalHoldReviewDecisionV1;
  /** Estado actual de la conservación. Debe estar `active`. */
  hold: PublicAuditLunaLegalHoldV1;
};

export type PublicAuditLunaLegalHoldReviewRecordV1 = {
  legalHoldId: string;
  reviewedAt: string;
  reviewer: string;
  claimStatus: PublicAuditLunaClaimStatusV1;
  justification: string;
  decision: PublicAuditLunaLegalHoldReviewDecisionV1;
  /** Vencimiento de la revisión periódica que esta revisión atiende. */
  scheduledReviewDueAt: string;
  /** Fecha de la próxima revisión si la conservación sigue activa; `null` si la decisión es `levantar`. */
  nextReviewDueAt: string | null;
};

export type PublicAuditLunaLegalHoldReviewOutcomeV1 = {
  record: PublicAuditLunaLegalHoldReviewRecordV1;
  /** Conservación con la última revisión actualizada. Sigue `active`: la revisión no levanta. */
  hold: PublicAuditLunaLegalHoldV1;
};

export type PublicAuditLunaLegalHoldReviewErrorCodeV1 =
  | "invalid_decision"
  | "invalid_instant"
  | "not_active"
  | "review_before_last_review";

export class PublicAuditLunaLegalHoldReviewErrorV1 extends Error {
  readonly code: PublicAuditLunaLegalHoldReviewErrorCodeV1;

  constructor(code: PublicAuditLunaLegalHoldReviewErrorCodeV1) {
    super(code);
    this.name = "PublicAuditLunaLegalHoldReviewErrorV1";
    this.code = code;
  }
}

/** Registra una revisión periódica de una conservación activa. Lanza el error del módulo o `PublicAuditLunaRecordFieldErrorV1`. */
export function registerPublicAuditLunaLegalHoldReviewV1(
  request: PublicAuditLunaLegalHoldReviewRequestV1,
): PublicAuditLunaLegalHoldReviewOutcomeV1 {
  const hold = assertValidPublicAuditLunaLegalHoldV1(request.hold);
  if (hold.status !== "active") {
    throw new PublicAuditLunaLegalHoldReviewErrorV1("not_active");
  }
  if (!PUBLIC_AUDIT_LUNA_LEGAL_HOLD_REVIEW_DECISIONS_V1.includes(request.decision)) {
    throw new PublicAuditLunaLegalHoldReviewErrorV1("invalid_decision");
  }
  const reviewedMs = parseCanonicalUtcInstantV1(request.reviewedAt);
  if (reviewedMs === null) {
    throw new PublicAuditLunaLegalHoldReviewErrorV1("invalid_instant");
  }
  if (reviewedMs < Date.parse(hold.lastReviewedAt)) {
    throw new PublicAuditLunaLegalHoldReviewErrorV1("review_before_last_review");
  }
  const legalHoldId = requireRecordTextV1(request.legalHoldId);
  const reviewer = requireRecordTextV1(request.reviewer);
  const justification = requireRecordTextV1(request.justification);
  const claimStatus = requireClaimStatusV1(request.claimStatus);

  const scheduledReviewDueAt = computePublicAuditLunaLegalHoldReviewDueV1(hold);
  if (scheduledReviewDueAt === null) {
    throw new PublicAuditLunaLegalHoldReviewErrorV1("not_active");
  }
  const nextReviewDueAt =
    request.decision === "levantar"
      ? null
      : addUtcMonthsV1(request.reviewedAt, PUBLIC_AUDIT_LUNA_LEGAL_HOLD_REVIEW_INTERVAL_MONTHS_V1);

  return {
    record: {
      legalHoldId,
      reviewedAt: request.reviewedAt,
      reviewer,
      claimStatus,
      justification,
      decision: request.decision,
      scheduledReviewDueAt,
      nextReviewDueAt,
    },
    hold: { status: "active", placedAt: hold.placedAt, lastReviewedAt: request.reviewedAt },
  };
}
