/**
 * Conservación excepcional (`legal_hold`) de evidencias de Luna (LV5b, `public-audit-v2-luna-vision.md`, sección 8.1;
 * dictamen #13 §3.a). Módulo puro: no lee base de datos, no agenda revisiones y no decide cuándo se levanta.
 *
 * - Una evidencia afectada por una reclamación queda en `active`. Ese estado no se levanta por el mero transcurso del
 *   plazo ordinario ni por el cierre de la incidencia; solo lo levanta `liftPublicAuditLunaLegalHoldV1`, con motivo y
 *   fecha de revisión jurídica.
 * - La revisión periódica de un `active` vence 6 meses después de la última revisión (de fecha a fecha, en UTC).
 */

import { addUtcMonthsV1, parseCanonicalUtcInstantV1 } from "./public-audit-luna-evidence-calendar-v1.js";

export const PUBLIC_AUDIT_LUNA_LEGAL_HOLD_REVIEW_INTERVAL_MONTHS_V1 = 6;

export type PublicAuditLunaLegalHoldV1 =
  | {
      status: "active";
      /** Instante en que la reclamación o la necesidad probatoria obligó a conservar la evidencia. */
      placedAt: string;
      /** Última revisión periódica; al colocarse, coincide con `placedAt`. */
      lastReviewedAt: string;
    }
  | {
      status: "lifted";
      placedAt: string;
      lastReviewedAt: string;
      /** Instante en que se aplicó el levantamiento. */
      liftedAt: string;
      /** Motivo del levantamiento, en texto libre no vacío. */
      liftReason: string;
      /** Fecha de la revisión jurídica que autoriza el levantamiento; marca el fin de la conservación excepcional. */
      legalReviewDate: string;
    };

export type PublicAuditLunaLegalHoldLiftInputV1 = {
  liftedAt: string;
  reason: string;
  legalReviewDate: string;
};

export type PublicAuditLunaLegalHoldErrorCodeV1 =
  | "invalid_hold"
  | "invalid_instant"
  | "not_active"
  | "missing_lift_reason"
  | "lifted_before_placed"
  | "legal_review_before_placed"
  | "review_before_placed";

export class PublicAuditLunaLegalHoldErrorV1 extends Error {
  readonly code: PublicAuditLunaLegalHoldErrorCodeV1;

  constructor(code: PublicAuditLunaLegalHoldErrorCodeV1) {
    super(code);
    this.name = "PublicAuditLunaLegalHoldErrorV1";
    this.code = code;
  }
}

/** Coloca una conservación excepcional activa. La primera revisión periódica se cuenta desde `placedAt`. */
export function placePublicAuditLunaLegalHoldV1(input: { placedAt: string }): PublicAuditLunaLegalHoldV1 {
  const placedAt = requireInstant(input.placedAt);
  return { status: "active", placedAt, lastReviewedAt: placedAt };
}

/** Levanta una conservación activa con motivo y fecha de revisión jurídica. Un estado ya levantado no se relevanta. */
export function liftPublicAuditLunaLegalHoldV1(
  hold: PublicAuditLunaLegalHoldV1,
  input: PublicAuditLunaLegalHoldLiftInputV1,
): PublicAuditLunaLegalHoldV1 {
  const current = assertValidPublicAuditLunaLegalHoldV1(hold);
  if (current.status !== "active") {
    throw new PublicAuditLunaLegalHoldErrorV1("not_active");
  }
  const liftedAt = requireInstant(input.liftedAt);
  const legalReviewDate = requireInstant(input.legalReviewDate);
  if (typeof input.reason !== "string" || input.reason.trim().length === 0) {
    throw new PublicAuditLunaLegalHoldErrorV1("missing_lift_reason");
  }
  if (Date.parse(liftedAt) < Date.parse(current.placedAt)) {
    throw new PublicAuditLunaLegalHoldErrorV1("lifted_before_placed");
  }
  if (Date.parse(legalReviewDate) < Date.parse(current.placedAt)) {
    throw new PublicAuditLunaLegalHoldErrorV1("legal_review_before_placed");
  }
  return {
    status: "lifted",
    placedAt: current.placedAt,
    lastReviewedAt: current.lastReviewedAt,
    liftedAt,
    liftReason: input.reason.trim(),
    legalReviewDate,
  };
}

/** Fecha de la siguiente revisión periódica: 6 meses después de la última revisión. Solo aplica a conservaciones activas. */
export function computePublicAuditLunaLegalHoldReviewDueV1(hold: PublicAuditLunaLegalHoldV1): string | null {
  const current = assertValidPublicAuditLunaLegalHoldV1(hold);
  if (current.status !== "active") {
    return null;
  }
  return addUtcMonthsV1(current.lastReviewedAt, PUBLIC_AUDIT_LUNA_LEGAL_HOLD_REVIEW_INTERVAL_MONTHS_V1);
}

/** Valida la forma y el orden temporal de una conservación excepcional. Lanza `PublicAuditLunaLegalHoldErrorV1`. */
export function assertValidPublicAuditLunaLegalHoldV1(value: unknown): PublicAuditLunaLegalHoldV1 {
  if (typeof value !== "object" || value === null) {
    throw new PublicAuditLunaLegalHoldErrorV1("invalid_hold");
  }
  const candidate = value as Record<string, unknown>;
  const placedAt = requireInstant(candidate.placedAt);
  const lastReviewedAt = requireInstant(candidate.lastReviewedAt);
  if (Date.parse(lastReviewedAt) < Date.parse(placedAt)) {
    throw new PublicAuditLunaLegalHoldErrorV1("review_before_placed");
  }
  if (candidate.status === "active") {
    return { status: "active", placedAt, lastReviewedAt };
  }
  if (candidate.status === "lifted") {
    const liftedAt = requireInstant(candidate.liftedAt);
    const legalReviewDate = requireInstant(candidate.legalReviewDate);
    if (typeof candidate.liftReason !== "string" || candidate.liftReason.trim().length === 0) {
      throw new PublicAuditLunaLegalHoldErrorV1("missing_lift_reason");
    }
    if (Date.parse(liftedAt) < Date.parse(placedAt)) {
      throw new PublicAuditLunaLegalHoldErrorV1("lifted_before_placed");
    }
    if (Date.parse(legalReviewDate) < Date.parse(placedAt)) {
      throw new PublicAuditLunaLegalHoldErrorV1("legal_review_before_placed");
    }
    return {
      status: "lifted",
      placedAt,
      lastReviewedAt,
      liftedAt,
      liftReason: candidate.liftReason.trim(),
      legalReviewDate,
    };
  }
  throw new PublicAuditLunaLegalHoldErrorV1("invalid_hold");
}

function requireInstant(value: unknown): string {
  if (parseCanonicalUtcInstantV1(value) === null) {
    throw new PublicAuditLunaLegalHoldErrorV1("invalid_instant");
  }
  return value as string;
}
