/**
 * Régimen de retención de evidencias de Luna (LV5, `public-audit-v2-luna-vision.md`, sección 8).
 * Módulo puro: calcula la fecha de expiración según la clase de la evidencia y las fechas de publicación y retirada.
 * No borra nada, no lee base de datos y no agenda ejecuciones.
 *
 * Régimen (decidido por el desarrollador 2026-12-21, sustituye los 30 días fijos de LV5):
 * - Sin hallazgo: 30 días desde la captura.
 * - Candidato publicado: mientras el hallazgo esté publicado y 12 meses después de su retirada.
 * - Incumplimiento acreditado publicado: mientras esté publicado y 36 meses después de su retirada.
 * - Reclamación abierta: sin vencimiento fijo hasta su resolución.
 *
 * Convenciones: los meses se suman en UTC; si el día no existe en el mes de destino se toma el último día
 * de ese mes (29 de febrero + 12 meses = 28 de febrero).
 */

export const PUBLIC_AUDIT_LUNA_EVIDENCE_DEFAULT_CAPTURE_DAYS_V1 = 30;
export const PUBLIC_AUDIT_LUNA_EVIDENCE_CANDIDATE_TAIL_MONTHS_V1 = 12;
export const PUBLIC_AUDIT_LUNA_EVIDENCE_ACCREDITED_TAIL_MONTHS_V1 = 36;

export const PUBLIC_AUDIT_LUNA_EVIDENCE_RETENTION_CLASSES_V1 = [
  "sin_hallazgo",
  "candidato_publicado",
  "acreditado_publicado",
  "reclamacion",
] as const;

export type PublicAuditLunaEvidenceRetentionClassV1 = (typeof PUBLIC_AUDIT_LUNA_EVIDENCE_RETENTION_CLASSES_V1)[number];

export type PublicAuditLunaEvidenceRetentionInputV1 =
  | { clase: "sin_hallazgo"; capturedAt: string }
  | {
      clase: "candidato_publicado" | "acreditado_publicado";
      capturedAt: string;
      publishedAt: string;
      /** `null` mientras el hallazgo sigue publicado. */
      withdrawnAt: string | null;
    }
  | { clase: "reclamacion"; capturedAt: string };

export type PublicAuditLunaEvidenceRetentionBasisV1 =
  | "default_capture_period"
  | "candidate_withdrawn_plus_12_months"
  | "accredited_withdrawn_plus_36_months"
  | "published_not_withdrawn"
  | "open_claim_until_resolution";

/** `expiresAt` es `null` cuando la evidencia no tiene vencimiento fijo todavía (publicada sin retirar, o reclamación abierta). */
export type PublicAuditLunaEvidenceRetentionResultV1 = {
  expiresAt: string | null;
  basis: PublicAuditLunaEvidenceRetentionBasisV1;
};

export type PublicAuditLunaEvidenceRetentionErrorCodeV1 =
  | "unknown_class"
  | "invalid_instant"
  | "publication_before_capture"
  | "withdrawal_before_publication";

export class PublicAuditLunaEvidenceRetentionErrorV1 extends Error {
  readonly code: PublicAuditLunaEvidenceRetentionErrorCodeV1;

  constructor(code: PublicAuditLunaEvidenceRetentionErrorCodeV1) {
    super(code);
    this.name = "PublicAuditLunaEvidenceRetentionErrorV1";
    this.code = code;
  }
}

const MS_PER_DAY = 24 * 60 * 60 * 1_000;
const CANONICAL_UTC_INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/;

/** Calcula la expiración de una evidencia de Luna. Lanza `PublicAuditLunaEvidenceRetentionErrorV1` ante entradas inválidas. */
export function computePublicAuditLunaEvidenceRetentionV1(
  input: PublicAuditLunaEvidenceRetentionInputV1,
): PublicAuditLunaEvidenceRetentionResultV1 {
  const capturedMs = parseCanonicalInstant(input.capturedAt);

  switch (input.clase) {
    case "sin_hallazgo":
      return {
        expiresAt: toIso(capturedMs + PUBLIC_AUDIT_LUNA_EVIDENCE_DEFAULT_CAPTURE_DAYS_V1 * MS_PER_DAY),
        basis: "default_capture_period",
      };
    case "reclamacion":
      return { expiresAt: null, basis: "open_claim_until_resolution" };
    case "candidato_publicado":
    case "acreditado_publicado":
      return computePublishedRetention(input, capturedMs);
    default:
      throw new PublicAuditLunaEvidenceRetentionErrorV1("unknown_class");
  }
}

function computePublishedRetention(
  input: Extract<PublicAuditLunaEvidenceRetentionInputV1, { publishedAt: string }>,
  capturedMs: number,
): PublicAuditLunaEvidenceRetentionResultV1 {
  const publishedMs = parseCanonicalInstant(input.publishedAt);
  if (publishedMs < capturedMs) {
    throw new PublicAuditLunaEvidenceRetentionErrorV1("publication_before_capture");
  }
  if (input.withdrawnAt === null) {
    return { expiresAt: null, basis: "published_not_withdrawn" };
  }
  const withdrawnMs = parseCanonicalInstant(input.withdrawnAt);
  if (withdrawnMs < publishedMs) {
    throw new PublicAuditLunaEvidenceRetentionErrorV1("withdrawal_before_publication");
  }
  if (input.clase === "candidato_publicado") {
    return {
      expiresAt: addUtcMonths(withdrawnMs, PUBLIC_AUDIT_LUNA_EVIDENCE_CANDIDATE_TAIL_MONTHS_V1),
      basis: "candidate_withdrawn_plus_12_months",
    };
  }
  return {
    expiresAt: addUtcMonths(withdrawnMs, PUBLIC_AUDIT_LUNA_EVIDENCE_ACCREDITED_TAIL_MONTHS_V1),
    basis: "accredited_withdrawn_plus_36_months",
  };
}

function parseCanonicalInstant(value: unknown): number {
  if (typeof value !== "string" || !CANONICAL_UTC_INSTANT.test(value)) {
    throw new PublicAuditLunaEvidenceRetentionErrorV1("invalid_instant");
  }
  const ms = Date.parse(value);
  // Rechaza fechas que el parser normaliza en silencio (p. ej. 30 de febrero).
  if (Number.isNaN(ms) || toIso(ms).slice(0, 19) !== value.slice(0, 19)) {
    throw new PublicAuditLunaEvidenceRetentionErrorV1("invalid_instant");
  }
  return ms;
}

function addUtcMonths(ms: number, months: number): string {
  const source = new Date(ms);
  const target = new Date(
    Date.UTC(
      source.getUTCFullYear(),
      source.getUTCMonth() + months,
      1,
      source.getUTCHours(),
      source.getUTCMinutes(),
      source.getUTCSeconds(),
      source.getUTCMilliseconds(),
    ),
  );
  const lastDayOfTargetMonth = new Date(
    Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0),
  ).getUTCDate();
  target.setUTCDate(Math.min(source.getUTCDate(), lastDayOfTargetMonth));
  return target.toISOString();
}

function toIso(ms: number): string {
  return new Date(ms).toISOString();
}
