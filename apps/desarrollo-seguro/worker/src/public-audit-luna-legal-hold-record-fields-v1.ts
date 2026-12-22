/**
 * Campos compartidos por los registros de conservación excepcional de evidencias de Luna (LV5c,
 * `public-audit-v2-luna-vision.md`, sección 14.3; dictamen #14 §7.a y §7.b). Módulo puro, sin estado.
 *
 * `estado de la reclamación`: `abierta` mientras la reclamación no esté resuelta; `cerrada` cuando lo esté. Coincide con
 * el `claimOpen` de `public-audit-luna-evidence-erasure-v1.ts`.
 */

export const PUBLIC_AUDIT_LUNA_CLAIM_STATUSES_V1 = ["abierta", "cerrada"] as const;

export type PublicAuditLunaClaimStatusV1 = (typeof PUBLIC_AUDIT_LUNA_CLAIM_STATUSES_V1)[number];

export type PublicAuditLunaRecordFieldErrorCodeV1 = "missing_field" | "invalid_claim_status";

export class PublicAuditLunaRecordFieldErrorV1 extends Error {
  readonly code: PublicAuditLunaRecordFieldErrorCodeV1;

  constructor(code: PublicAuditLunaRecordFieldErrorCodeV1) {
    super(code);
    this.name = "PublicAuditLunaRecordFieldErrorV1";
    this.code = code;
  }
}

/** Devuelve el texto sin espacios laterales. Lanza si no es cadena o si queda vacío. */
export function requireRecordTextV1(value: unknown): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new PublicAuditLunaRecordFieldErrorV1("missing_field");
  }
  return value.trim();
}

/** Valida el estado de la reclamación contra la lista cerrada. */
export function requireClaimStatusV1(value: unknown): PublicAuditLunaClaimStatusV1 {
  if (!PUBLIC_AUDIT_LUNA_CLAIM_STATUSES_V1.includes(value as PublicAuditLunaClaimStatusV1)) {
    throw new PublicAuditLunaRecordFieldErrorV1("invalid_claim_status");
  }
  return value as PublicAuditLunaClaimStatusV1;
}
