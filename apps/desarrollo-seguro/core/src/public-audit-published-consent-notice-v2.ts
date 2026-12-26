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

const combine = (...parts: ReadonlyArray<ReadonlyArray<string>>): string[] =>
  parts.reduce<string[]>((done, options) => done.flatMap((head) => options.map((next) => `${head} ${next}`.trim())), [""]);

/** «Aceptar …» acotado, con o sin «solo», en es, ca, gl, eu y en. */
function limitedAccept(es: string[], ca: string[], gl: string[], eu: string[], en: string[]): string[] {
  return [
    ...combine(["Aceptar", "Permitir", "Usar"], ["", "las", "cookies", "las cookies", "solo", "solo las", "solo cookies",
      "solo las cookies"], es),
    ...combine(["Acceptar", "Permetre"], ["", "les", "galetes", "les galetes", "cookies", "només", "només les"], ca),
    ...combine(["Aceptar", "Permitir"], ["", "as", "cookies", "só", "só as"], gl),
    ...combine(["Onartu"], eu), ...combine(eu, ["onartu"]),
    ...combine(["Accept", "Allow", "Use"], ["", "only"], en, ["", "cookies"]),
  ];
}
/** «Solo técnicas/funcionales»: no afirman qué queda excluido. */
function onlyKind(es: string, ca: string, gl: string, eu: string, en: string, fr: string[], pt: string): string[] {
  return [
    ...combine(["Solo", "Únicamente"], ["", "las", "cookies", "las cookies"], [es]),
    ...combine(["Només", "Únicament"], ["", "les", "cookies", "galetes"], [ca]),
    ...combine(["Só", "Unicamente"], ["", "as", "cookies"], [gl]),
    ...combine([eu], ["soilik", "bakarrik"]), ...combine(["Cookie"], [eu], ["soilik", "bakarrik"]),
    ...combine(["Only"], [en], ["", "cookies"]), ...combine([en], ["", "cookies"], ["only"]),
    ...combine(["Uniquement", "Seulement"], ["", "les", "cookies"], fr),
    ...combine(["Só", "Apenas", "Somente"], ["", "os", "cookies"], [pt]),
  ];
}

/**
 * Sustitutos de «Rechazar» que se pueden pulsar (dictamen 48): un «aceptar» acotado y «Solo técnicas/funcionales».
 * «Solo/Únicamente … necesarias/esenciales» no está: es un rechazo (criterio de la central por confirmar).
 */
export const PUBLISHED_CONSENT_NOTICE_CLICKABLE_SUBSTITUTES_V2 = {
  necessary_only: limitedAccept(["necesarias", "esenciales", "imprescindibles"], ["necessàries", "essencials"],
    ["necesarias", "esenciais"], ["beharrezkoak", "cookie beharrezkoak"], ["necessary", "essential", "required"]),
  technical_only: [
    ...onlyKind("técnicas", "tècniques", "técnicas", "teknikoak", "technical", ["techniques"], "técnicos"),
    ...limitedAccept(["técnicas"], ["tècniques"], ["técnicas"], ["teknikoak", "cookie teknikoak"], ["technical"]),
  ],
  functional_only: [
    ...onlyKind("funcionales", "funcionals", "funcionais", "funtzionalak", "functional", ["fonctionnels", "fonctionnelles"],
      "funcionais"),
    ...limitedAccept(["funcionales"], ["funcionals"], ["funcionais"], ["funtzionalak", "cookie funtzionalak"], ["functional"]),
  ],
};
/**
 * Nombres publicables: los pulsables y los sueltos («Necesarias», «Técnicas»…), que pueden ser una categoría y no se
 * pulsan. El nombre ni aprueba ni suspende. Solo se publica un nombre de estas listas, nunca texto de la página.
 */
export const PUBLISHED_CONSENT_NOTICE_SUBSTITUTES_V2 = {
  necessary_only: [...PUBLISHED_CONSENT_NOTICE_CLICKABLE_SUBSTITUTES_V2.necessary_only,
    "Necesarias", "Esenciales", "Necessàries", "Essencials", "Esenciais", "Beharrezkoak"],
  technical_only: [...PUBLISHED_CONSENT_NOTICE_CLICKABLE_SUBSTITUTES_V2.technical_only,
    "Técnicas", "Tècniques", "Teknikoak"],
  functional_only: [...PUBLISHED_CONSENT_NOTICE_CLICKABLE_SUBSTITUTES_V2.functional_only,
    "Funcionales", "Funcionals", "Funcionais", "Funtzionalak"],
};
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
  /** Rechazo «solo necesarias» que el propio aviso contradice (incluye analítica u opcionales). */
  onlyNecessaryContradicted?: true;
};

/** Longitud máxima del texto literal de un botón del primer paso. */
export const PUBLISHED_CONSENT_NOTICE_BUTTON_LABEL_MAX_V2 = 60;
/** Tope del número de socios declarado por el aviso. */
export const PUBLISHED_CONSENT_NOTICE_PARTNERS_MAX_V2 = 99_999;

/** Botón del primer paso: su opción cerrada y el texto literal con que se mostraba. */
export type PublishedConsentNoticeButtonV2 = { option: PublishedConsentNoticeOptionV2; label: string };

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
  /**
   * Opcional, aditivo. Botones del primer paso con su texto literal, en el orden en que se muestran. Solo con `yes`; su
   * conjunto de opciones coincide con `options`. Es lectura de botones, no un criterio jurídico.
   */
  buttons?: PublishedConsentNoticeButtonV2[];
  /** Opcional, aditivo. Número de socios que el propio aviso declara («Ver nuestros 889 socios»); solo con `yes`. */
  declaredPartners?: number;
  /**
   * Opcional, aditivo. `true` solo si se vio que el segundo paso («Configurar») permite rechazar finalidad por finalidad.
   * Su ausencia significa «no se vio», no «no se puede».
   */
  purposeRejectInConfigure?: true;
};

const KEYS = ["version", "visible", "appearedAfterMs", "observedMs", "visibleWithoutScrolling", "options", "trackingOrder", "loadsAgree"];

/** Ausente: ninguna clave (informes anteriores). Presente: forma exacta y coherente, o error. */
export function parseOptionalPublishedConsentNoticeV2(
  input: Record<string, unknown>,
): { consentNotice?: PublicAuditPublishedConsentNoticeV2 } {
  if (!Object.hasOwn(input, "consentNotice")) return {};
  const value = input.consentNotice;
  if (!isPlainRecord(value) || !hasKeys(value, KEYS, [...OPTIONAL_KEYS, "firstLayer"]) || !isCoherent(value) ||
      !areOfferFieldsCoherent(value) || (Object.hasOwn(value, "firstLayer") && !isFirstLayer(value))) {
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
      ...(Object.hasOwn(value, "buttons")
        ? { buttons: (value.buttons as PublishedConsentNoticeButtonV2[]).map(({ option, label }) => ({ option, label })) }
        : {}),
      ...(Object.hasOwn(value, "declaredPartners") ? { declaredPartners: value.declaredPartners as number } : {}),
      ...(Object.hasOwn(value, "purposeRejectInConfigure") ? { purposeRejectInConfigure: true as const } : {}),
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
  const keys = ["readComplete", "rejection", "acknowledgeOnly", ...(names === undefined ? [] : ["substitute"]),
    ...(Object.hasOwn(layer, "onlyNecessaryContradicted") ? ["onlyNecessaryContradicted"] : [])];
  if (Object.hasOwn(layer, "onlyNecessaryContradicted") &&
      (layer.onlyNecessaryContradicted !== true || layer.rejection !== "clear")) return false;
  return hasExactKeys(layer, keys) && typeof layer.readComplete === "boolean" && typeof layer.acknowledgeOnly === "boolean" &&
    (names === undefined || includes(names, layer.substitute));
}

const OPTIONAL_KEYS = ["buttons", "declaredPartners", "purposeRejectInConfigure"];
// eslint-disable-next-line no-control-regex
const FORBIDDEN_LABEL_CHARS = /[\u0000-\u001f\u007f<>]/u;

/** Campos de la oferta del primer paso: solo con aviso visible, coherentes con `options` y sin texto libre largo. */
function areOfferFieldsCoherent(value: Record<string, unknown>): boolean {
  const present = OPTIONAL_KEYS.some((key) => Object.hasOwn(value, key));
  if (!present) return true;
  if (value.visible !== "yes") return false;
  if (Object.hasOwn(value, "buttons") && !areCoherentButtons(value.buttons, value.options as string[])) return false;
  if (Object.hasOwn(value, "declaredPartners")) {
    const partners = value.declaredPartners;
    if (typeof partners !== "number" || !Number.isInteger(partners) || partners < 1 || partners > PUBLISHED_CONSENT_NOTICE_PARTNERS_MAX_V2) return false;
  }
  if (Object.hasOwn(value, "purposeRejectInConfigure") && value.purposeRejectInConfigure !== true) return false;
  return true;
}

function areCoherentButtons(buttons: unknown, options: readonly string[]): boolean {
  if (!Array.isArray(buttons) || buttons.length === 0 || buttons.length > 8) return false;
  for (const button of buttons) {
    if (!isPlainRecord(button) || !hasExactKeys(button, ["option", "label"])) return false;
    if (!includes(PUBLISHED_CONSENT_NOTICE_OPTIONS_V2, button.option)) return false;
    const label = button.label;
    if (typeof label !== "string" || label.length === 0 || label.length > PUBLISHED_CONSENT_NOTICE_BUTTON_LABEL_MAX_V2) return false;
    if (label !== label.trim() || FORBIDDEN_LABEL_CHARS.test(label)) return false;
  }
  const used = new Set((buttons as PublishedConsentNoticeButtonV2[]).map(({ option }) => option));
  return used.size === options.length && options.every((option) => used.has(option as PublishedConsentNoticeOptionV2));
}

function hasKeys(input: Record<string, unknown>, required: readonly string[], optional: readonly string[]): boolean {
  const actual = Reflect.ownKeys(input);
  return required.every((key) => Object.hasOwn(input, key)) && actual.every((key) => typeof key === "string" && (required.includes(key) || optional.includes(key)));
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
