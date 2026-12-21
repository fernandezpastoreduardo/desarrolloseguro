/**
 * Régimen de retención de evidencias de Luna (LV5 y LV5b, `public-audit-v2-luna-vision.md`, secciones 8 y 8.1;
 * dictamen #13 §3.a y §3.b). Módulo puro: calcula la fecha de expiración según la clase de la evidencia y las fechas de
 * publicación, retirada y conservación excepcional. No borra nada, no lee base de datos y no agenda ejecuciones.
 *
 * Régimen:
 * - Sin hallazgo: 30 días desde la captura.
 * - Candidato publicado: mientras el hallazgo esté publicado y 12 meses después de su retirada.
 * - Incumplimiento acreditado publicado: mientras esté publicado y 36 meses después de su retirada.
 * - Conservación excepcional (`legal_hold`, dictamen #13 §3.a): activa, no tiene vencimiento fijo y no caduca por el
 *   transcurso del plazo ni por el cierre de la incidencia. Levantada, la expiración es la posterior entre el
 *   vencimiento ordinario y la fecha de revisión jurídica que la levanta. Mientras esté activa, su revisión periódica
 *   vence cada 6 meses.
 *
 * Convenciones: los meses se cuentan de fecha a fecha en UTC, sin sumas sucesivas (`public-audit-luna-evidence-calendar-v1.ts`).
 * Los errores de la conservación excepcional son `PublicAuditLunaLegalHoldErrorV1` (`public-audit-luna-evidence-legal-hold-v1.ts`).
 */

import {
  addUtcMonthsV1,
  laterUtcInstantV1,
  parseCanonicalUtcInstantV1,
} from "./public-audit-luna-evidence-calendar-v1.js";
import {
  assertValidPublicAuditLunaLegalHoldV1,
  computePublicAuditLunaLegalHoldReviewDueV1,
  type PublicAuditLunaLegalHoldV1,
} from "./public-audit-luna-evidence-legal-hold-v1.js";

export const PUBLIC_AUDIT_LUNA_EVIDENCE_DEFAULT_CAPTURE_DAYS_V1 = 30;
export const PUBLIC_AUDIT_LUNA_EVIDENCE_CANDIDATE_TAIL_MONTHS_V1 = 12;
export const PUBLIC_AUDIT_LUNA_EVIDENCE_ACCREDITED_TAIL_MONTHS_V1 = 36;

export const PUBLIC_AUDIT_LUNA_EVIDENCE_RETENTION_CLASSES_V1 = [
  "sin_hallazgo",
  "candidato_publicado",
  "acreditado_publicado",
  "legal_hold",
] as const;

export type PublicAuditLunaEvidenceRetentionClassV1 = (typeof PUBLIC_AUDIT_LUNA_EVIDENCE_RETENTION_CLASSES_V1)[number];

/** Clases con régimen ordinario: la evidencia se conserva por sí misma, sin conservación excepcional. */
export type PublicAuditLunaEvidenceOrdinaryRetentionInputV1 =
  | { clase: "sin_hallazgo"; capturedAt: string }
  | {
      clase: "candidato_publicado" | "acreditado_publicado";
      capturedAt: string;
      publishedAt: string;
      /** `null` mientras el hallazgo sigue publicado. */
      withdrawnAt: string | null;
    };

export type PublicAuditLunaEvidenceRetentionInputV1 =
  | PublicAuditLunaEvidenceOrdinaryRetentionInputV1
  | {
      clase: "legal_hold";
      /** Régimen ordinario que la evidencia tendría sin la conservación excepcional. */
      underlying: PublicAuditLunaEvidenceOrdinaryRetentionInputV1;
      hold: PublicAuditLunaLegalHoldV1;
    };

export type PublicAuditLunaEvidenceRetentionBasisV1 =
  | "default_capture_period"
  | "candidate_withdrawn_plus_12_months"
  | "accredited_withdrawn_plus_36_months"
  | "published_not_withdrawn"
  | "legal_hold_active"
  | "legal_hold_lifted";

/**
 * `expiresAt` es `null` cuando no hay vencimiento fijo todavía (publicada sin retirar, o conservación excepcional activa).
 * `reviewDueAt` solo tiene valor mientras la conservación excepcional está activa.
 */
export type PublicAuditLunaEvidenceRetentionResultV1 = {
  expiresAt: string | null;
  basis: PublicAuditLunaEvidenceRetentionBasisV1;
  reviewDueAt: string | null;
};

export type PublicAuditLunaEvidenceRetentionErrorCodeV1 =
  | "unknown_class"
  | "invalid_instant"
  | "publication_before_capture"
  | "withdrawal_before_publication"
  | "hold_before_capture";

export class PublicAuditLunaEvidenceRetentionErrorV1 extends Error {
  readonly code: PublicAuditLunaEvidenceRetentionErrorCodeV1;

  constructor(code: PublicAuditLunaEvidenceRetentionErrorCodeV1) {
    super(code);
    this.name = "PublicAuditLunaEvidenceRetentionErrorV1";
    this.code = code;
  }
}

const MS_PER_DAY = 24 * 60 * 60 * 1_000;

/** Calcula la expiración de una evidencia de Luna. Lanza `PublicAuditLunaEvidenceRetentionErrorV1` ante entradas inválidas. */
export function computePublicAuditLunaEvidenceRetentionV1(
  input: PublicAuditLunaEvidenceRetentionInputV1,
): PublicAuditLunaEvidenceRetentionResultV1 {
  if (input.clase === "legal_hold") {
    return computeLegalHold(input);
  }
  return computeOrdinary(input);
}

function computeOrdinary(input: PublicAuditLunaEvidenceOrdinaryRetentionInputV1): PublicAuditLunaEvidenceRetentionResultV1 {
  const capturedMs = parseInstant(input.capturedAt);

  switch (input.clase) {
    case "sin_hallazgo":
      return {
        expiresAt: new Date(capturedMs + PUBLIC_AUDIT_LUNA_EVIDENCE_DEFAULT_CAPTURE_DAYS_V1 * MS_PER_DAY).toISOString(),
        basis: "default_capture_period",
        reviewDueAt: null,
      };
    case "candidato_publicado":
    case "acreditado_publicado":
      return computePublishedRetention(input, capturedMs);
    default:
      throw new PublicAuditLunaEvidenceRetentionErrorV1("unknown_class");
  }
}

function computePublishedRetention(
  input: Extract<PublicAuditLunaEvidenceOrdinaryRetentionInputV1, { publishedAt: string }>,
  capturedMs: number,
): PublicAuditLunaEvidenceRetentionResultV1 {
  const publishedMs = parseInstant(input.publishedAt);
  if (publishedMs < capturedMs) {
    throw new PublicAuditLunaEvidenceRetentionErrorV1("publication_before_capture");
  }
  if (input.withdrawnAt === null) {
    return { expiresAt: null, basis: "published_not_withdrawn", reviewDueAt: null };
  }
  const withdrawnMs = parseInstant(input.withdrawnAt);
  if (withdrawnMs < publishedMs) {
    throw new PublicAuditLunaEvidenceRetentionErrorV1("withdrawal_before_publication");
  }
  if (input.clase === "candidato_publicado") {
    return {
      expiresAt: addUtcMonthsV1(input.withdrawnAt, PUBLIC_AUDIT_LUNA_EVIDENCE_CANDIDATE_TAIL_MONTHS_V1),
      basis: "candidate_withdrawn_plus_12_months",
      reviewDueAt: null,
    };
  }
  return {
    expiresAt: addUtcMonthsV1(input.withdrawnAt, PUBLIC_AUDIT_LUNA_EVIDENCE_ACCREDITED_TAIL_MONTHS_V1),
    basis: "accredited_withdrawn_plus_36_months",
    reviewDueAt: null,
  };
}

function computeLegalHold(
  input: Extract<PublicAuditLunaEvidenceRetentionInputV1, { clase: "legal_hold" }>,
): PublicAuditLunaEvidenceRetentionResultV1 {
  const ordinary = computeOrdinary(input.underlying);
  const hold = assertValidPublicAuditLunaLegalHoldV1(input.hold);
  const capturedMs = parseInstant(input.underlying.capturedAt);
  if (Date.parse(hold.placedAt) < capturedMs) {
    throw new PublicAuditLunaEvidenceRetentionErrorV1("hold_before_capture");
  }

  if (hold.status === "active") {
    // Sin fin fijado: el transcurso del plazo ordinario no levanta la conservación excepcional.
    return {
      expiresAt: null,
      basis: "legal_hold_active",
      reviewDueAt: computePublicAuditLunaLegalHoldReviewDueV1(hold),
    };
  }
  if (ordinary.expiresAt === null) {
    // La evidencia sigue publicada: no tiene vencimiento fijo aunque la conservación esté levantada.
    return { expiresAt: null, basis: "legal_hold_lifted", reviewDueAt: null };
  }
  return {
    expiresAt: laterUtcInstantV1(ordinary.expiresAt, hold.legalReviewDate),
    basis: "legal_hold_lifted",
    reviewDueAt: null,
  };
}

function parseInstant(value: unknown): number {
  const ms = parseCanonicalUtcInstantV1(value);
  if (ms === null) {
    throw new PublicAuditLunaEvidenceRetentionErrorV1("invalid_instant");
  }
  return ms;
}
