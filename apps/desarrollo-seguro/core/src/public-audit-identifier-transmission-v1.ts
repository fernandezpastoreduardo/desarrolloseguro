import { hasExactKeys, isOneOf, isRecord } from "./public-audit-strict-guards-v2.js";

/**
 * Resultado categórico de la medición sin cookies (C3b-1). Solo estado y, por proveedor, la prueba que lo acredita.
 * Nunca valores, huellas, sal, nombres de parámetro ni URLs. Spec: agentic-guidelines/desarrollo-seguro/
 * public-audit-v2-cookieless-identifier-tracking.md.
 */

export const PUBLIC_AUDIT_IDENTIFIER_MEASUREMENT_STATUSES_V1 = [
  "measured", "not_measured_budget", "not_measured_failed",
] as const;
export const PUBLIC_AUDIT_IDENTIFIER_PROOFS_V1 = ["stored", "repeated", "both"] as const;
export const PUBLIC_AUDIT_IDENTIFIER_MAX_PROVIDERS_V1 = 64;

export type PublicAuditIdentifierMeasurementStatusV1 = (typeof PUBLIC_AUDIT_IDENTIFIER_MEASUREMENT_STATUSES_V1)[number];
export type PublicAuditIdentifierProofV1 = (typeof PUBLIC_AUDIT_IDENTIFIER_PROOFS_V1)[number];

export type PublicAuditIdentifierProviderV1 = {
  providerId: string;
  proof: PublicAuditIdentifierProofV1;
};

export type PublicAuditIdentifierTransmissionV1 = {
  status: PublicAuditIdentifierMeasurementStatusV1;
  providers: PublicAuditIdentifierProviderV1[];
};

const PROVIDER_ID = /^[a-z0-9-]{1,64}$/u;
const TRANSMISSION_KEYS = ["status", "providers"] as const;
const PROVIDER_KEYS = ["providerId", "proof"] as const;

/**
 * Coherencia estado-prueba de la tabla de estados de C2b: `measured` admite cualquier prueba; `not_measured_budget`
 * solo «almacenado»; `not_measured_failed` admite «almacenado» o «repetido», nunca `both`.
 */
export function isIdentifierProofAllowedForStatusV1(
  status: PublicAuditIdentifierMeasurementStatusV1,
  proof: PublicAuditIdentifierProofV1,
): boolean {
  if (status === "measured") return true;
  if (status === "not_measured_budget") return proof === "stored";
  return proof !== "both";
}

/** Acepta solo la forma categórica exacta. Cualquier otro valor (extra, valor no canónico, orden) falla. */
export function parsePublicAuditIdentifierTransmissionV1(input: unknown): PublicAuditIdentifierTransmissionV1 {
  try {
    if (!hasExactKeys(input, TRANSMISSION_KEYS) || !isOneOf(PUBLIC_AUDIT_IDENTIFIER_MEASUREMENT_STATUSES_V1, input.status) ||
        !Array.isArray(input.providers) || input.providers.length > PUBLIC_AUDIT_IDENTIFIER_MAX_PROVIDERS_V1) invalid();
    const status = input.status;
    const providers = input.providers.map((provider) => parseProvider(provider, status));
    for (let index = 1; index < providers.length; index += 1) {
      if (!(providers[index - 1]!.providerId < providers[index]!.providerId)) invalid();
    }
    return { status, providers };
  } catch {
    throw new Error("public_audit_identifier_transmission_invalid");
  }
}

function parseProvider(input: unknown, status: PublicAuditIdentifierMeasurementStatusV1): PublicAuditIdentifierProviderV1 {
  if (!isRecord(input) || !hasExactKeys(input, PROVIDER_KEYS) || typeof input.providerId !== "string" ||
      !PROVIDER_ID.test(input.providerId) || !isOneOf(PUBLIC_AUDIT_IDENTIFIER_PROOFS_V1, input.proof) ||
      !isIdentifierProofAllowedForStatusV1(status, input.proof)) invalid();
  return { providerId: input.providerId, proof: input.proof };
}

function invalid(): never {
  throw new Error("public_audit_identifier_transmission_invalid");
}
