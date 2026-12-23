// Clasificación de la cookie `didomi_dcs` (especificación: didomi-procedure-custom-domains-v1.md, sección 4).

export const DIDOMI_DCS_COOKIE_NAME = "didomi_dcs";

export const DIDOMI_DCS_TECHNICAL_LITERAL =
  "`didomi_dcs` se clasifica como almacenamiento técnico de gestión del consentimiento cuando su contenido y uso observado se limitan a conservar y aplicar las decisiones del usuario.";

export type DidomiDcsClassification = "technical_consent_management" | "not_automatically_exempt" | "undetermined";

export interface DidomiDcsUsageEvidence {
  readonly contentLimitedToConsentState?: boolean;
  readonly usedOnlyByCmp?: boolean;
  readonly advertisingAnalyticsOrTracking?: boolean;
  readonly sharedWithThirdParties?: boolean;
  readonly correlatesUsersAcrossSites?: boolean;
}

// Solo el nombre exacto; variantes cercanas no se clasifican con esta regla.
export function isDidomiDcsCookieName(name: string): boolean {
  return name === DIDOMI_DCS_COOKIE_NAME;
}

export function classifyDidomiDcs(evidence: DidomiDcsUsageEvidence): DidomiDcsClassification {
  const disqualified =
    evidence.contentLimitedToConsentState === false ||
    evidence.usedOnlyByCmp === false ||
    evidence.advertisingAnalyticsOrTracking === true ||
    evidence.sharedWithThirdParties === true ||
    evidence.correlatesUsersAcrossSites === true;

  if (disqualified) {
    return "not_automatically_exempt";
  }

  const exempt =
    evidence.contentLimitedToConsentState === true &&
    evidence.usedOnlyByCmp === true &&
    evidence.advertisingAnalyticsOrTracking === false &&
    evidence.sharedWithThirdParties === false &&
    evidence.correlatesUsersAcrossSites === false;

  return exempt ? "technical_consent_management" : "undetermined";
}
