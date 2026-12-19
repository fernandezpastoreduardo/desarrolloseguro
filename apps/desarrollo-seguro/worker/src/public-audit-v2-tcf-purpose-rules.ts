/**
 * Finalidades 3 a 6 (crear perfil de publicidad personalizada, usar perfiles, seleccionar anuncios personalizados y
 * medición asociada a esos perfiles) no admiten interés legítimo desde TCF 2.2. Un bit de interés legítimo activo en
 * ellas es una incoherencia del formato: se marca para revisión y no se trata como error de lectura.
 */
export const PUBLIC_AUDIT_V2_TCF_RESTRICTED_LEGITIMATE_INTEREST_PURPOSE_IDS: readonly number[] = [3, 4, 5, 6];

export type PublicAuditV2TcfIncoherenceSource = "core" | "publisherTc";

export interface PublicAuditV2TcfIncoherence {
  readonly kind: "legitimate_interest_in_restricted_purpose";
  readonly source: PublicAuditV2TcfIncoherenceSource;
  readonly purposeId: number;
}

export function findPublicAuditV2TcfRestrictedLegitimateInterests(
  source: PublicAuditV2TcfIncoherenceSource,
  legitimateInterestPurposeIds: readonly number[],
): PublicAuditV2TcfIncoherence[] {
  return legitimateInterestPurposeIds
    .filter((purposeId) => PUBLIC_AUDIT_V2_TCF_RESTRICTED_LEGITIMATE_INTEREST_PURPOSE_IDS.includes(purposeId))
    .map((purposeId) => ({ kind: "legitimate_interest_in_restricted_purpose", source, purposeId }));
}
