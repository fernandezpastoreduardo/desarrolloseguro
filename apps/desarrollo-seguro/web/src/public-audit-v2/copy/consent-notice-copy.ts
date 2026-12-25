import type {
  PublishedConsentNoticeOptionV2,
  PublishedConsentNoticeTrackingOrderV2,
} from "@desarrolloseguro/core/public-audit-published-consent-notice-v2";

/**
 * Textos PROVISIONALES (pendientes de revisión del abogado) del hecho medido «aviso de consentimiento visible al entrar».
 * Solo describen lo medido en las dos cargas iniciales, sin interactuar; no califican jurídicamente.
 */
export const CONSENT_NOTICE_OPTION_LABELS: Readonly<Record<PublishedConsentNoticeOptionV2, string>> = {
  accept: "aceptar",
  reject: "rechazar",
  configure: "configurar",
  pay: "pagar",
};

export const CONSENT_NOTICE_COPY = {
  label: "Aviso al entrar",
  visibleWithOptions: (options: string, when: string) => `Al entrar se veía un aviso con las opciones ${options}. ${when}`,
  visibleWithoutOptions: (when: string) => `Al entrar se veía un aviso de cookies, sin opciones que pudiéramos reconocer. ${when}`,
  appeared: (seconds: string) => `Apareció a los ${seconds} segundos`,
  withoutScrolling: " y se veía sin desplazarse.",
  needsScrolling: " y hacía falta desplazarse para verlo.",
  none: (seconds: string) => `No vimos ningún aviso en ${seconds} segundos.`,
  undetermined: "No pudimos determinar si había un aviso al entrar.",
  undeterminedDisagree: "No pudimos determinar si había un aviso al entrar: las dos cargas no coincidieron.",
} as const;

export const CONSENT_NOTICE_ORDER_COPY: Readonly<Record<PublishedConsentNoticeTrackingOrderV2, string | null>> = {
  no_tracking_cookies: "No vimos cookies de seguimiento al entrar.",
  tracking_after_notice: "Las cookies de seguimiento aparecieron después de que el aviso fuera visible.",
  tracking_before_notice: "Las cookies de seguimiento aparecieron antes de que el aviso fuera visible.",
  tracking_without_notice: "Se instalaron cookies de seguimiento y no vimos ningún aviso.",
  undetermined: null,
};
