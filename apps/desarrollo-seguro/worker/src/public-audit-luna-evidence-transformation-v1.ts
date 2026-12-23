/**
 * Transformación minimizada de un fragmento de evidencia de Luna antes de conservarlo (LV5b, dictamen #13 §3.c).
 * Módulo puro: combina el enmascarado con las huellas y devuelve solo lo que puede conservarse.
 *
 * Secuencia: fragmento original → SHA-256 del original (`originalHash`) → enmascarado documentado → SHA-256 del
 * fragmento enmascarado (`redactedHash`) → salida con fragmento enmascarado, hashes y metadatos de transformación.
 *
 * El original no se devuelve ni se conserva: la salida no contiene el texto original. Un fragmento enmascarado no es
 * una reproducción literal íntegra; se presenta como extracto con omisiones identificadas, nunca como copia íntegra.
 */

import { parseCanonicalUtcInstantV1 } from "./public-audit-luna-evidence-calendar-v1.js";
import {
  PUBLIC_AUDIT_LUNA_DNI_PLACEHOLDER_V1,
  PUBLIC_AUDIT_LUNA_EMAIL_PLACEHOLDER_V1,
  PUBLIC_AUDIT_LUNA_NIE_PLACEHOLDER_V1,
  PUBLIC_AUDIT_LUNA_NUMERIC_DATA_PLACEHOLDER_V1,
  PUBLIC_AUDIT_LUNA_PHONE_PLACEHOLDER_V1,
} from "./public-audit-luna-evidence-labels-v1.js";
import {
  maskPublicAuditLunaPersonalDataV1,
  PUBLIC_AUDIT_LUNA_MASKER_VERSION_V1,
  type PublicAuditLunaMaskingOptionsV1,
} from "./public-audit-luna-evidence-masking-v1.js";
import { sha256HexV1 } from "./public-audit-luna-evidence-hash-v1.js";

export type PublicAuditLunaOmissionKindV1 = "correo" | "telefono" | "dato_numerico" | "dni" | "nie";

export type PublicAuditLunaOmissionV1 = {
  kind: PublicAuditLunaOmissionKindV1;
  placeholder: string;
  count: number;
};

export type PublicAuditLunaTransformationMetadataV1 = {
  maskerVersion: string;
  /** Instante canónico UTC en que se aplicó la transformación. */
  transformedAt: string;
  /** Solo las categorías con al menos una omisión, en orden fijo. */
  omissions: PublicAuditLunaOmissionV1[];
  /** URL a las que se eliminó userinfo (LV5d, sección 8.3); 0 si no hubo. Siempre presente. */
  urlUserinfoRemovals: number;
};

export type PublicAuditLunaEvidenceTransformedV1 = {
  redactedFragment: string;
  originalHash: string;
  redactedHash: string;
  transformation: PublicAuditLunaTransformationMetadataV1;
};

export type PublicAuditLunaTransformationErrorCodeV1 = "invalid_instant";

export class PublicAuditLunaTransformationErrorV1 extends Error {
  readonly code: PublicAuditLunaTransformationErrorCodeV1;

  constructor(code: PublicAuditLunaTransformationErrorCodeV1) {
    super(code);
    this.name = "PublicAuditLunaTransformationErrorV1";
    this.code = code;
  }
}

/**
 * Transforma un fragmento original. Lanza si el texto no es cadena o si `transformedAt` no es un instante UTC canónico.
 * Los errores del enmascarador se propagan sin sustituirlos.
 */
export function transformPublicAuditLunaEvidenceFragmentV1(input: {
  originalFragment: string;
  transformedAt: string;
  /** Números técnicos necesarios para la evidencia que no se sustituyen (ver el enmascarador). */
  preserveTokens?: PublicAuditLunaMaskingOptionsV1["preserveTokens"];
}): PublicAuditLunaEvidenceTransformedV1 {
  if (parseCanonicalUtcInstantV1(input.transformedAt) === null) {
    throw new PublicAuditLunaTransformationErrorV1("invalid_instant");
  }
  const originalHash = sha256HexV1(input.originalFragment);
  const masked = maskPublicAuditLunaPersonalDataV1(input.originalFragment, { preserveTokens: input.preserveTokens });
  const redactedHash = sha256HexV1(masked.text);

  return {
    redactedFragment: masked.text,
    originalHash,
    redactedHash,
    transformation: {
      maskerVersion: PUBLIC_AUDIT_LUNA_MASKER_VERSION_V1,
      transformedAt: input.transformedAt,
      omissions: listOmissions(masked),
      urlUserinfoRemovals: masked.urlUserinfoRemovals,
    },
  };
}

function listOmissions(counts: {
  maskedEmails: number;
  maskedPhones: number;
  maskedNumericData: number;
  maskedDnis: number;
  maskedNies: number;
}): PublicAuditLunaOmissionV1[] {
  const candidates: PublicAuditLunaOmissionV1[] = [
    { kind: "correo", placeholder: PUBLIC_AUDIT_LUNA_EMAIL_PLACEHOLDER_V1, count: counts.maskedEmails },
    { kind: "telefono", placeholder: PUBLIC_AUDIT_LUNA_PHONE_PLACEHOLDER_V1, count: counts.maskedPhones },
    { kind: "dato_numerico", placeholder: PUBLIC_AUDIT_LUNA_NUMERIC_DATA_PLACEHOLDER_V1, count: counts.maskedNumericData },
    { kind: "dni", placeholder: PUBLIC_AUDIT_LUNA_DNI_PLACEHOLDER_V1, count: counts.maskedDnis },
    { kind: "nie", placeholder: PUBLIC_AUDIT_LUNA_NIE_PLACEHOLDER_V1, count: counts.maskedNies },
  ];
  return candidates.filter((omission) => omission.count > 0);
}
