/**
 * Registro de retención por evidencia (`retention.json`), spec `agentic-guidelines/desarrollo-seguro/public-audit-evidence-retention-v1.md`,
 * sección «Registro de retención por evidencia» (decidido por el desarrollador, 2026-12-22).
 *
 * Módulo puro: parsea el registro, aplica las transiciones auditadas (publicar, retirar, colocar y levantar conservación)
 * y calcula la expiración efectiva para el purgado. No toca el sistema de ficheros.
 */

import {
  computePublicAuditLunaEvidenceRetentionV1,
  PublicAuditLunaEvidenceRetentionErrorV1,
  type PublicAuditLunaEvidenceOrdinaryRetentionInputV1,
  type PublicAuditLunaEvidenceRetentionInputV1,
} from "./public-audit-luna-evidence-retention-v1.js";
import {
  liftPublicAuditLunaLegalHoldV1,
  PublicAuditLunaLegalHoldErrorV1,
  placePublicAuditLunaLegalHoldV1,
  type PublicAuditLunaLegalHoldV1,
} from "./public-audit-luna-evidence-legal-hold-v1.js";

export const PUBLIC_AUDIT_EVIDENCE_RETENTION_RECORD_VERSION_V1 = "public-audit-evidence-retention-record-v1" as const;
export const PUBLIC_AUDIT_EVIDENCE_RETENTION_RECORD_FILE_V1 = "retention.json" as const;

export type PublicAuditEvidencePublicationV1 = {
  clase: "candidato_publicado" | "acreditado_publicado";
  publishedAt: string;
  /** `null` mientras el hallazgo sigue publicado. */
  withdrawnAt: string | null;
};

export type PublicAuditEvidenceRetentionRecordV1 = {
  policyVersion: typeof PUBLIC_AUDIT_EVIDENCE_RETENTION_RECORD_VERSION_V1;
  runId: string;
  evidenceRef: string;
  publication: PublicAuditEvidencePublicationV1 | null;
  hold: PublicAuditLunaLegalHoldV1 | null;
};

export type PublicAuditEvidenceRetentionRecordErrorCodeV1 =
  | "invalid_record"
  | "invalid_transition"
  | "already_published"
  | "not_published"
  | "already_withdrawn"
  | "hold_already_recorded"
  | "hold_not_active";

export class PublicAuditEvidenceRetentionRecordErrorV1 extends Error {
  readonly code: PublicAuditEvidenceRetentionRecordErrorCodeV1;

  constructor(code: PublicAuditEvidenceRetentionRecordErrorCodeV1) {
    super(code);
    this.name = "PublicAuditEvidenceRetentionRecordErrorV1";
    this.code = code;
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;
const RECORD_KEYS = ["policyVersion", "runId", "evidenceRef", "publication", "hold"] as const;
const PUBLICATION_KEYS = ["clase", "publishedAt", "withdrawnAt"] as const;

/** Crea un registro vacío de una evidencia. Solo las transiciones lo rellenan. */
export function createEvidenceRetentionRecordV1(runId: string, evidenceRef: string): PublicAuditEvidenceRetentionRecordV1 {
  return {
    policyVersion: PUBLIC_AUDIT_EVIDENCE_RETENTION_RECORD_VERSION_V1,
    runId,
    evidenceRef,
    publication: null,
    hold: null,
  };
}

/** Publica una evidencia. Rechaza si ya hay publicación. */
export function applyEvidencePublicationV1(
  current: PublicAuditEvidenceRetentionRecordV1,
  capturedAt: string,
  input: { clase: PublicAuditEvidencePublicationV1["clase"]; publishedAt: string },
): PublicAuditEvidenceRetentionRecordV1 {
  if (current.publication !== null) throw new PublicAuditEvidenceRetentionRecordErrorV1("already_published");
  return validated(capturedAt, {
    ...current,
    publication: { clase: input.clase, publishedAt: input.publishedAt, withdrawnAt: null },
  });
}

/** Retira una publicación vigente. */
export function applyEvidenceWithdrawalV1(
  current: PublicAuditEvidenceRetentionRecordV1,
  capturedAt: string,
  withdrawnAt: string,
): PublicAuditEvidenceRetentionRecordV1 {
  if (current.publication === null) throw new PublicAuditEvidenceRetentionRecordErrorV1("not_published");
  if (current.publication.withdrawnAt !== null) throw new PublicAuditEvidenceRetentionRecordErrorV1("already_withdrawn");
  return validated(capturedAt, {
    ...current,
    publication: { ...current.publication, withdrawnAt },
  });
}

/** Coloca una conservación excepcional. Una conservación ya registrada (activa o levantada) no se re-coloca. */
export function applyEvidenceHoldPlacedV1(
  current: PublicAuditEvidenceRetentionRecordV1,
  capturedAt: string,
  placedAt: string,
): PublicAuditEvidenceRetentionRecordV1 {
  if (current.hold !== null) throw new PublicAuditEvidenceRetentionRecordErrorV1("hold_already_recorded");
  const hold = wrapHoldError(() => placePublicAuditLunaLegalHoldV1({ placedAt }));
  return validated(capturedAt, { ...current, hold });
}

/** Levanta una conservación activa con motivo y fecha de revisión jurídica. */
export function applyEvidenceHoldLiftedV1(
  current: PublicAuditEvidenceRetentionRecordV1,
  capturedAt: string,
  input: { liftedAt: string; reason: string; legalReviewDate: string },
): PublicAuditEvidenceRetentionRecordV1 {
  if (current.hold === null || current.hold.status !== "active") {
    throw new PublicAuditEvidenceRetentionRecordErrorV1("hold_not_active");
  }
  const hold = wrapHoldError(() => liftPublicAuditLunaLegalHoldV1(current.hold as PublicAuditLunaLegalHoldV1, input));
  return validated(capturedAt, { ...current, hold });
}

/**
 * Valida la forma completa de un registro leído del disco. Devuelve `null` si la forma no es válida y lanza
 * `PublicAuditEvidenceRetentionRecordErrorV1` ante estados que no cumplen el régimen.
 */
export function parseEvidenceRetentionRecordV1(
  value: unknown,
  expected: { runId: string; evidenceRef: string; capturedAt: string },
): PublicAuditEvidenceRetentionRecordV1 | null {
  if (!isRecord(value) || !hasExactKeys(value, RECORD_KEYS) ||
      value.policyVersion !== PUBLIC_AUDIT_EVIDENCE_RETENTION_RECORD_VERSION_V1 ||
      value.runId !== expected.runId || value.evidenceRef !== expected.evidenceRef ||
      !UUID.test(String(value.runId)) || !UUID.test(String(value.evidenceRef))) return null;
  if (value.publication !== null && !isValidPublicationShape(value.publication)) return null;
  if (value.publication === null && value.hold === null) return null;
  const record: PublicAuditEvidenceRetentionRecordV1 = {
    policyVersion: PUBLIC_AUDIT_EVIDENCE_RETENTION_RECORD_VERSION_V1,
    runId: expected.runId,
    evidenceRef: expected.evidenceRef,
    publication: value.publication as PublicAuditEvidencePublicationV1 | null,
    hold: value.hold === null ? null : (value.hold as PublicAuditLunaLegalHoldV1),
  };
  return validated(expected.capturedAt, record);
}

/** Forma persistible del registro. */
export function serializeEvidenceRetentionRecordV1(record: PublicAuditEvidenceRetentionRecordV1): string {
  return `${JSON.stringify({
    policyVersion: record.policyVersion,
    runId: record.runId,
    evidenceRef: record.evidenceRef,
    publication: record.publication,
    hold: record.hold,
  })}\n`;
}

/**
 * Expiración efectiva para el purgado. Sin registro, manda el `expiresAt` del sidecar (plazo de 30 días, decisión del
 * desarrollador 2026-12-22). Con registro, manda el régimen de Luna; `null` significa que no se purga.
 */
export function effectiveEvidenceExpiryV1(input: {
  sidecarExpiresAt: string;
  capturedAt: string;
  record: PublicAuditEvidenceRetentionRecordV1 | null;
}): string | null {
  if (input.record === null) return input.sidecarExpiresAt;
  return computePublicAuditLunaEvidenceRetentionV1(toRetentionInput(input.capturedAt, input.record)).expiresAt;
}

/** Un objeto se purga solo si tiene expiración fijada y ya ha llegado, comparada en instantes UTC. */
export function isEvidenceExpiredAtV1(expiresAt: string | null, now: string): boolean {
  return expiresAt !== null && Date.parse(expiresAt) <= Date.parse(now);
}

function validated(capturedAt: string, next: PublicAuditEvidenceRetentionRecordV1): PublicAuditEvidenceRetentionRecordV1 {
  try {
    computePublicAuditLunaEvidenceRetentionV1(toRetentionInput(capturedAt, next));
  } catch (error) {
    if (error instanceof PublicAuditLunaEvidenceRetentionErrorV1 || error instanceof PublicAuditLunaLegalHoldErrorV1) {
      throw new PublicAuditEvidenceRetentionRecordErrorV1("invalid_transition");
    }
    throw error;
  }
  return next;
}

function toRetentionInput(capturedAt: string, record: PublicAuditEvidenceRetentionRecordV1): PublicAuditLunaEvidenceRetentionInputV1 {
  const underlying: PublicAuditLunaEvidenceOrdinaryRetentionInputV1 = record.publication === null
    ? { clase: "sin_hallazgo", capturedAt }
    : {
        clase: record.publication.clase,
        capturedAt,
        publishedAt: record.publication.publishedAt,
        withdrawnAt: record.publication.withdrawnAt,
      };
  if (record.hold === null) return underlying;
  return { clase: "legal_hold", underlying, hold: record.hold };
}

function wrapHoldError<T>(operation: () => T): T {
  try {
    return operation();
  } catch (error) {
    if (error instanceof PublicAuditLunaLegalHoldErrorV1) {
      throw new PublicAuditEvidenceRetentionRecordErrorV1("invalid_transition");
    }
    throw error;
  }
}

function isValidPublicationShape(value: unknown): boolean {
  if (!isRecord(value) || !hasExactKeys(value, PUBLICATION_KEYS)) return false;
  return (value.clase === "candidato_publicado" || value.clase === "acreditado_publicado") &&
    typeof value.publishedAt === "string" &&
    (value.withdrawnAt === null || typeof value.withdrawnAt === "string");
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasExactKeys(value: Record<string, unknown>, expected: readonly string[]): boolean {
  return Object.keys(value).length === expected.length && expected.every((key) => Object.hasOwn(value, key));
}
