/**
 * Campo opcional `consentNotice` del informe publicado V2 (spec
 * `agentic-guidelines/desarrollo-seguro/public-audit-v2-consent-notice-visibility.md`).
 *
 * Hecho cerrado medido en las dos cargas iniciales, sin interactuar: si había un aviso o mecanismo de consentimiento
 * visible, cuándo apareció, si se veía sin desplazarse, qué opciones ofrecía y el orden respecto a las cookies de
 * seguimiento. No contiene textos, URL ni nombres de cookies. Solo mide: no cambia lo que se acredita, resta ni topa.
 */

export const PUBLISHED_CONSENT_NOTICE_VERSION_V2 = 1 as const;
export const PUBLISHED_CONSENT_NOTICE_VISIBLE_V2 = ["yes", "no", "undetermined"] as const;
export type PublishedConsentNoticeVisibleV2 = (typeof PUBLISHED_CONSENT_NOTICE_VISIBLE_V2)[number];
/** Orden fijo de las opciones: aceptar, rechazar, configurar, pagar. */
export const PUBLISHED_CONSENT_NOTICE_OPTIONS_V2 = ["accept", "reject", "configure", "pay"] as const;
export type PublishedConsentNoticeOptionV2 = (typeof PUBLISHED_CONSENT_NOTICE_OPTIONS_V2)[number];
export const PUBLISHED_CONSENT_NOTICE_TRACKING_ORDER_V2 = [
  "no_tracking_cookies",
  "tracking_after_notice",
  "tracking_before_notice",
  "tracking_without_notice",
  "undetermined",
] as const;
export type PublishedConsentNoticeTrackingOrderV2 = (typeof PUBLISHED_CONSENT_NOTICE_TRACKING_ORDER_V2)[number];

/** Tope de milisegundos publicables (una hora): un valor mayor no es una medición de la ventana de observación. */
export const PUBLISHED_CONSENT_NOTICE_MAX_MS_V2 = 3_600_000;

/**
 * Nombres cerrados de los sustitutos de «Rechazar» (decisión de la central, lote 12): el nombre ni aprueba ni suspende el
 * control L4; decide lo observado al pulsarlos. Solo se publica un nombre de estas listas, nunca texto de la página.
 */
export const PUBLISHED_CONSENT_NOTICE_SUBSTITUTES_V2 = {
  necessary_only: [
    "Solo necesarias", "Solo las necesarias", "Solo cookies necesarias", "Solo las cookies necesarias",
    "Aceptar necesarias", "Aceptar las necesarias", "Aceptar cookies necesarias", "Aceptar solo necesarias",
    "Aceptar solo las necesarias", "Aceptar solo cookies necesarias", "Permitir necesarias", "Usar solo cookies necesarias",
    "Solo esenciales", "Solo las esenciales", "Solo cookies esenciales", "Aceptar esenciales", "Aceptar cookies esenciales",
    "Aceptar solo esenciales", "Aceptar solo cookies esenciales", "Permitir esenciales",
    "Necessary only", "Only necessary", "Only necessary cookies", "Accept necessary", "Accept necessary cookies",
    "Accept only necessary cookies", "Essential only", "Only essential cookies", "Accept essential cookies",
    "Allow essential cookies",
  ],
  functional_only: [
    "Solo funcionales", "Solo las funcionales", "Solo cookies funcionales", "Aceptar funcionales",
    "Aceptar cookies funcionales", "Aceptar solo funcionales", "Aceptar solo cookies funcionales",
  ],
  technical_only: [
    "Solo técnicas", "Solo las técnicas", "Solo cookies técnicas", "Aceptar técnicas", "Aceptar cookies técnicas",
    "Aceptar solo técnicas", "Aceptar solo cookies técnicas",
  ],
} as const;
export const PUBLISHED_CONSENT_NOTICE_REJECTION_V2 =
  ["clear", "functional_only", "technical_only", "necessary_only", "unclear", "none"] as const;
/** Lectura de la primera capa (control L4): solo categorías cerradas, sin textos. */
export type PublishedConsentNoticeFirstLayerV2 = {
  /** `false` si el aviso no se leyó entero (recorte de controles o marco sin leer). */
  readComplete: boolean;
  /** Rechazo claro, sustituto («solo necesarias/funcionales/técnicas»), texto dudoso o ninguno. */
  rejection: (typeof PUBLISHED_CONSENT_NOTICE_REJECTION_V2)[number];
  /** Solo confirma lectura («Entendido»): aviso informativo. */
  acknowledgeOnly: boolean;
  /** Nombre del sustituto, de la lista cerrada; solo y siempre con un rechazo `*_only`. */
  substitute?: string;
};

export type PublicAuditPublishedConsentNoticeV2 = {
  version: typeof PUBLISHED_CONSENT_NOTICE_VERSION_V2;
  visible: PublishedConsentNoticeVisibleV2;
  /** Instante, en ms desde el inicio de la navegación, en que el aviso se vio por primera vez; `null` si no se vio. */
  appearedAfterMs: number | null;
  /** Ventana observada, en ms desde el inicio de la navegación. */
  observedMs: number;
  /** `null` si no hubo aviso visible o no se pudo determinar. */
  visibleWithoutScrolling: boolean | null;
  options: PublishedConsentNoticeOptionV2[];
  trackingOrder: PublishedConsentNoticeTrackingOrderV2;
  /** `false` si las dos cargas no coincidieron en la visibilidad; entonces `visible` es `undetermined`. */
  loadsAgree: boolean;
  /** Solo con aviso visible. Ausente en informes anteriores. */
  firstLayer?: PublishedConsentNoticeFirstLayerV2;
};

const KEYS = ["version", "visible", "appearedAfterMs", "observedMs", "visibleWithoutScrolling", "options", "trackingOrder", "loadsAgree"];

/** Ausente: ninguna clave (informes anteriores). Presente: forma exacta y coherente, o error. */
export function parseOptionalPublishedConsentNoticeV2(
  input: Record<string, unknown>,
): { consentNotice?: PublicAuditPublishedConsentNoticeV2 } {
  if (!Object.hasOwn(input, "consentNotice")) return {};
  const value = input.consentNotice;
  if (!isPlainRecord(value) || !hasExactKeys(value, Object.hasOwn(value, "firstLayer") ? [...KEYS, "firstLayer"] : KEYS) ||
      !isCoherent(value) || (Object.hasOwn(value, "firstLayer") && !isFirstLayer(value))) {
    throw new Error("invalid_public_audit_published_consent_notice_v2");
  }
  return {
    consentNotice: {
      version: PUBLISHED_CONSENT_NOTICE_VERSION_V2,
      visible: value.visible as PublishedConsentNoticeVisibleV2,
      appearedAfterMs: value.appearedAfterMs as number | null,
      observedMs: value.observedMs as number,
      visibleWithoutScrolling: value.visibleWithoutScrolling as boolean | null,
      options: [...(value.options as PublishedConsentNoticeOptionV2[])],
      trackingOrder: value.trackingOrder as PublishedConsentNoticeTrackingOrderV2,
      loadsAgree: value.loadsAgree as boolean,
      ...(value.firstLayer === undefined ? {} : { firstLayer: { ...(value.firstLayer as PublishedConsentNoticeFirstLayerV2) } }),
    },
  };
}

function isCoherent(value: Record<string, unknown>): boolean {
  if (value.version !== PUBLISHED_CONSENT_NOTICE_VERSION_V2) return false;
  if (!includes(PUBLISHED_CONSENT_NOTICE_VISIBLE_V2, value.visible)) return false;
  if (!includes(PUBLISHED_CONSENT_NOTICE_TRACKING_ORDER_V2, value.trackingOrder)) return false;
  if (typeof value.loadsAgree !== "boolean") return false;
  if (!isBoundedMs(value.observedMs)) return false;
  if (value.appearedAfterMs !== null && !isBoundedMs(value.appearedAfterMs)) return false;
  if (value.visibleWithoutScrolling !== null && typeof value.visibleWithoutScrolling !== "boolean") return false;
  if (!isOrderedOptions(value.options)) return false;
  // `no` y `undetermined` no tienen instante, desplazamiento ni opciones; `yes` sí tiene instante y desplazamiento.
  if (value.visible === "yes") return value.appearedAfterMs !== null && value.visibleWithoutScrolling !== null;
  if (value.appearedAfterMs !== null || value.visibleWithoutScrolling !== null) return false;
  if ((value.options as unknown[]).length > 0) return false;
  return value.visible === "undetermined" || value.loadsAgree === true;
}

function isFirstLayer(notice: Record<string, unknown>): boolean {
  const layer = notice.firstLayer;
  if (notice.visible !== "yes" || !isPlainRecord(layer) ||
      !includes(PUBLISHED_CONSENT_NOTICE_REJECTION_V2, layer.rejection)) return false;
  const names = (PUBLISHED_CONSENT_NOTICE_SUBSTITUTES_V2 as Record<string, readonly string[] | undefined>)[layer.rejection];
  const keys = ["readComplete", "rejection", "acknowledgeOnly", ...(names === undefined ? [] : ["substitute"])];
  return hasExactKeys(layer, keys) && typeof layer.readComplete === "boolean" && typeof layer.acknowledgeOnly === "boolean" &&
    (names === undefined || includes(names, layer.substitute));
}

function isOrderedOptions(value: unknown): boolean {
  if (!Array.isArray(value) || value.length > PUBLISHED_CONSENT_NOTICE_OPTIONS_V2.length) return false;
  let last = -1;
  for (const option of value) {
    const index = (PUBLISHED_CONSENT_NOTICE_OPTIONS_V2 as readonly unknown[]).indexOf(option);
    if (index <= last) return false;
    last = index;
  }
  return true;
}

function isBoundedMs(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= PUBLISHED_CONSENT_NOTICE_MAX_MS_V2;
}

function includes<T extends string>(list: readonly T[], value: unknown): value is T {
  return typeof value === "string" && (list as readonly string[]).includes(value);
}

function hasExactKeys(input: Record<string, unknown>, keys: readonly string[]): boolean {
  const actual = Reflect.ownKeys(input);
  return actual.length === keys.length && keys.every((key) => Object.hasOwn(input, key));
}

function isPlainRecord(input: unknown): input is Record<string, unknown> {
  if (typeof input !== "object" || input === null || Array.isArray(input)) return false;
  const prototype = Object.getPrototypeOf(input);
  return prototype === Object.prototype || prototype === null;
}
