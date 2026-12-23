/**
 * Expiración efectiva de una evidencia para el purgado, según el registro `ds_public_audit_evidence_retention`
 * (migración 095; spec `agentic-guidelines/desarrollo-seguro/public-audit-evidence-retention-v1.md`).
 *
 * Módulo puro: no consulta la base de datos ni el sistema de ficheros. La fila la aporta el llamante.
 */

import type { PublicAuditEvidenceRetentionRowV1 } from "@desarrolloseguro/persistence/public-audit-evidence-retention-store";
import {
  computePublicAuditLunaEvidenceRetentionV1,
  type PublicAuditLunaEvidenceOrdinaryRetentionInputV1,
  type PublicAuditLunaEvidenceRetentionInputV1,
} from "./public-audit-luna-evidence-retention-v1.js";
import type { PublicAuditLunaLegalHoldV1 } from "./public-audit-luna-evidence-legal-hold-v1.js";

export type { PublicAuditEvidenceRetentionRowV1 };

/** Lectura del registro de una evidencia. `null` significa que no hay fila. */
export type PublicAuditEvidenceRetentionLookupV1 = (
  runId: string,
  evidenceRef: string,
) => Promise<PublicAuditEvidenceRetentionRowV1 | null>;

export class PublicAuditEvidenceRetentionExpiryErrorV1 extends Error {
  constructor() {
    super("invalid_retention_row");
    this.name = "PublicAuditEvidenceRetentionExpiryErrorV1";
  }
}

/**
 * Sin fila, manda el `expiresAt` del sidecar (plazo de 30 días; decisión del desarrollador, 2026-12-22).
 * Con fila, manda el régimen de Luna. `null` significa que la evidencia no se purga.
 */
export function effectiveEvidenceExpiryV1(input: {
  sidecarExpiresAt: string;
  capturedAt: string;
  row: PublicAuditEvidenceRetentionRowV1 | null;
}): string | null {
  if (input.row === null) return input.sidecarExpiresAt;
  let retentionInput: PublicAuditLunaEvidenceRetentionInputV1;
  try {
    retentionInput = toRetentionInputV1(input.capturedAt, input.row);
    return computePublicAuditLunaEvidenceRetentionV1(retentionInput).expiresAt;
  } catch {
    throw new PublicAuditEvidenceRetentionExpiryErrorV1();
  }
}

/** Una evidencia se purga solo si tiene expiración fijada y ya ha llegado, comparada en instantes UTC. */
export function isEvidenceExpiredAtV1(expiresAt: string | null, now: string): boolean {
  return expiresAt !== null && Date.parse(expiresAt) <= Date.parse(now);
}

/** Traduce la fila al tipo de entrada del régimen de Luna. Una fila sin publicación ni conservación es inválida. */
export function toRetentionInputV1(
  capturedAt: string,
  row: PublicAuditEvidenceRetentionRowV1,
): PublicAuditLunaEvidenceRetentionInputV1 {
  const underlying: PublicAuditLunaEvidenceOrdinaryRetentionInputV1 = row.clase === null
    ? { clase: "sin_hallazgo", capturedAt }
    : { clase: row.clase, capturedAt, publishedAt: required(row.publishedAt), withdrawnAt: row.withdrawnAt };
  if (row.clase === null && row.holdStatus === null) throw new PublicAuditEvidenceRetentionExpiryErrorV1();
  if (row.holdStatus === null) return underlying;
  return { clase: "legal_hold", underlying, hold: toLegalHoldV1(row) };
}

function toLegalHoldV1(row: PublicAuditEvidenceRetentionRowV1): PublicAuditLunaLegalHoldV1 {
  const placedAt = required(row.holdPlacedAt);
  if (row.holdStatus === "active") return { status: "active", placedAt, lastReviewedAt: placedAt };
  return {
    status: "lifted",
    placedAt,
    lastReviewedAt: placedAt,
    liftedAt: required(row.holdLiftedAt),
    liftReason: required(row.holdReason),
    legalReviewDate: `${required(row.holdLegalReviewDate)}T00:00:00.000Z`,
  };
}

function required(value: string | null): string {
  if (value === null) throw new PublicAuditEvidenceRetentionExpiryErrorV1();
  return value;
}
