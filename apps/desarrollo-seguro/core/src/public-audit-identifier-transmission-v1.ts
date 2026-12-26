import { hasExactKeys, isOneOf, isRecord } from "./public-audit-strict-guards-v2.js";

/**
 * Resultado categórico de la medición sin cookies (C3b-1). Solo estado, pruebas completadas y, por proveedor, la prueba
 * que lo acredita. Nunca valores, huellas, sal, nombres de parámetro ni URLs. Spec: agentic-guidelines/desarrollo-seguro/
 * public-audit-v2-cookieless-identifier-tracking.md, «Estados publicados» y «Presupuesto de las pruebas auxiliares».
 *
 * `completedProofs` dice qué pruebas se completaron, de forma independiente del estado global. Así una medición con
 * «almacenado» completada y «repetido» no medida se publica como tal, y «almacenado» sigue acreditando sus proveedores.
 */

export const PUBLIC_AUDIT_IDENTIFIER_MEASUREMENT_STATUSES_V1 = [
  "measured", "not_measured_budget", "not_measured_failed",
] as const;
export const PUBLIC_AUDIT_IDENTIFIER_PROOFS_V1 = ["stored", "repeated", "both"] as const;
/** Pruebas completadas, en orden canónico. `measured` exige «almacenado» (y «repetido» en la fase antes de elegir). */
export const PUBLIC_AUDIT_IDENTIFIER_COMPLETED_PROOFS_V1 = ["stored", "repeated"] as const;
export const PUBLIC_AUDIT_IDENTIFIER_MAX_PROVIDERS_V1 = 64;

export type PublicAuditIdentifierMeasurementStatusV1 = (typeof PUBLIC_AUDIT_IDENTIFIER_MEASUREMENT_STATUSES_V1)[number];
export type PublicAuditIdentifierProofV1 = (typeof PUBLIC_AUDIT_IDENTIFIER_PROOFS_V1)[number];
export type PublicAuditIdentifierCompletedProofV1 = (typeof PUBLIC_AUDIT_IDENTIFIER_COMPLETED_PROOFS_V1)[number];

export type PublicAuditIdentifierProviderV1 = {
  providerId: string;
  proof: PublicAuditIdentifierProofV1;
  /** Solo tras rechazar: ninguna petición con el valor llegó a completarse (el análisis bloqueó el envío). */
  attempted?: true;
};

export type PublicAuditIdentifierTransmissionV1 = {
  status: PublicAuditIdentifierMeasurementStatusV1;
  completedProofs: PublicAuditIdentifierCompletedProofV1[];
  providers: PublicAuditIdentifierProviderV1[];
};

const PROVIDER_ID = /^[a-z0-9-]{1,64}$/u;
const TRANSMISSION_KEYS = ["status", "providers"] as const;
const TRANSMISSION_OPTIONAL_KEYS = ["completedProofs"] as const;
const PROVIDER_KEYS = ["providerId", "proof"] as const;

/**
 * Una prueba publicada solo puede acreditar al proveedor si esa prueba está completada: `stored` exige «almacenado»,
 * `repeated` exige «repetido» y `both` exige las dos.
 */
export function isIdentifierProofAllowedV1(
  completedProofs: readonly PublicAuditIdentifierCompletedProofV1[],
  proof: PublicAuditIdentifierProofV1,
): boolean {
  const stored = completedProofs.includes("stored");
  const repeated = completedProofs.includes("repeated");
  if (proof === "stored") return stored;
  if (proof === "repeated") return repeated;
  return stored && repeated;
}

/** Acepta solo la forma categórica. Cualquier otro valor (extra, valor no canónico, orden) falla. */
export function parsePublicAuditIdentifierTransmissionV1(input: unknown): PublicAuditIdentifierTransmissionV1 {
  try {
    if (!isRecord(input) || !hasOnlyKeys(input) || !isOneOf(PUBLIC_AUDIT_IDENTIFIER_MEASUREMENT_STATUSES_V1, input.status) ||
        !Array.isArray(input.providers) || input.providers.length > PUBLIC_AUDIT_IDENTIFIER_MAX_PROVIDERS_V1) invalid();
    const status = input.status;
    const providers = input.providers.map((provider) => parseProvider(provider));
    const completedProofs = Object.hasOwn(input, "completedProofs")
      ? parseCompletedProofs(input.completedProofs)
      : legacyCompletedProofs(status, providers);
    checkStatusCoherence(status, completedProofs);
    for (const provider of providers) {
      if (!isIdentifierProofAllowedV1(completedProofs, provider.proof)) invalid();
    }
    for (let index = 1; index < providers.length; index += 1) {
      if (!(providers[index - 1]!.providerId < providers[index]!.providerId)) invalid();
    }
    return { status, completedProofs, providers };
  } catch {
    throw new Error("public_audit_identifier_transmission_invalid");
  }
}

function hasOnlyKeys(input: Record<string, unknown>): boolean {
  const allowed: readonly string[] = [...TRANSMISSION_KEYS, ...TRANSMISSION_OPTIONAL_KEYS];
  return TRANSMISSION_KEYS.every((key) => Object.hasOwn(input, key)) && Reflect.ownKeys(input).every((key) => typeof key === "string" && allowed.includes(key));
}

function parseCompletedProofs(input: unknown): PublicAuditIdentifierCompletedProofV1[] {
  if (!Array.isArray(input) || input.length > PUBLIC_AUDIT_IDENTIFIER_COMPLETED_PROOFS_V1.length) invalid();
  const proofs = input.map((proof) => {
    if (!isOneOf(PUBLIC_AUDIT_IDENTIFIER_COMPLETED_PROOFS_V1, proof)) invalid();
    return proof;
  });
  const canonical = PUBLIC_AUDIT_IDENTIFIER_COMPLETED_PROOFS_V1.filter((proof) => proofs.includes(proof));
  if (canonical.length !== proofs.length || canonical.some((proof, index) => proof !== proofs[index])) invalid();
  return canonical;
}

/**
 * `measured` exige «almacenado» completada. Un estado no medido no puede tener las dos pruebas completadas: en ese caso
 * la medición habría sido `measured`.
 */
export function checkStatusCoherence(
  status: PublicAuditIdentifierMeasurementStatusV1,
  completedProofs: readonly PublicAuditIdentifierCompletedProofV1[],
): void {
  if (status === "measured" && !completedProofs.includes("stored")) invalid();
  if (status !== "measured" && completedProofs.length === PUBLIC_AUDIT_IDENTIFIER_COMPLETED_PROOFS_V1.length) invalid();
}

/**
 * Filas anteriores al campo `completedProofs` (antes de su publicación): se derivan del estado y de los proveedores, que
 * solo se generan a partir de pruebas completadas. Sin proveedores, un estado no medido no acredita que su prueba se
 * completara; es la lectura conservadora.
 */
export function legacyCompletedProofs(
  status: PublicAuditIdentifierMeasurementStatusV1,
  providers: readonly PublicAuditIdentifierProviderV1[],
): PublicAuditIdentifierCompletedProofV1[] {
  if (status === "measured") return [...PUBLIC_AUDIT_IDENTIFIER_COMPLETED_PROOFS_V1];
  const proofs: PublicAuditIdentifierCompletedProofV1[] = [];
  if (providers.some((provider) => provider.proof === "stored" || provider.proof === "both")) proofs.push("stored");
  if (providers.some((provider) => provider.proof === "repeated" || provider.proof === "both")) proofs.push("repeated");
  return proofs;
}

function parseProvider(input: unknown): PublicAuditIdentifierProviderV1 {
  if (!isRecord(input)) invalid();
  const attempted = Object.hasOwn(input, "attempted");
  if (!hasExactKeys(input, attempted ? [...PROVIDER_KEYS, "attempted"] : PROVIDER_KEYS) ||
      (attempted && input.attempted !== true) || typeof input.providerId !== "string" ||
      !PROVIDER_ID.test(input.providerId) || !isOneOf(PUBLIC_AUDIT_IDENTIFIER_PROOFS_V1, input.proof)) invalid();
  return { providerId: input.providerId, proof: input.proof, ...(attempted ? { attempted: true as const } : {}) };
}

function invalid(): never {
  throw new Error("public_audit_identifier_transmission_invalid");
}
