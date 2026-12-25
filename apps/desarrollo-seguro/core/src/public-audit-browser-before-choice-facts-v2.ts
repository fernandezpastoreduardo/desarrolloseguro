import { isThirdPartyPrivacyHost } from "./privacy-policy.js";
import {
  hasExactKeys,
  isRecord,
  isCanonicalHostname,
  isCanonicalUtc,
  isNullableIntegerInRange,
  isOneOf,
} from "./public-audit-strict-guards-v2.js";
import {
  parsePublicAuditTrackerRecognitionV2,
  type PublicAuditTrackerRecognitionV2,
} from "./public-audit-tracker-recognition-v2.js";

/**
 * Hechos de navegador observados en `before_consent` / checkpoint `initial` (E4-1) y en `rejected` / checkpoint
 * `after_action` (paso 2b-i tras rechazar). Observación pasiva: nunca se guardan valores de cookies ni de
 * almacenamiento, ni URLs de peticiones de terceros.
 * Especificación: agentic-guidelines/desarrollo-seguro/public-audit-v2-browser-before-choice-facts.md
 * y agentic-guidelines/desarrollo-seguro/public-audit-v2-rejected-phase-facts.md
 */

export const PUBLIC_AUDIT_CAPTURE_RESOURCE_TYPES_V2 = [
  "document", "stylesheet", "image", "media", "font", "script", "texttrack", "xhr", "fetch",
  "eventsource", "websocket", "manifest", "other",
] as const;
export const PUBLIC_AUDIT_COOKIE_SAME_SITE_V2 = ["strict", "lax", "none", "unspecified"] as const;
export const PUBLIC_AUDIT_COOKIE_SET_BY_V2 = ["http_response", "script", "unknown"] as const;
export const PUBLIC_AUDIT_WEB_STORAGE_KINDS_V2 = ["local_storage", "session_storage", "indexed_db"] as const;
export const PUBLIC_AUDIT_THIRD_PARTY_OUTCOMES_V2 = ["completed", "failed", "blocked", "pending"] as const;
export const PUBLIC_AUDIT_BROWSER_BEFORE_CHOICE_MAX_PER_BRANCH_V2 = 400;

/** Fases que pueden llevar hechos de navegador, cada una con el único checkpoint donde se miden. */
export type PublicAuditBrowserFactPhaseV2 = "before_consent" | "rejected";
export const PUBLIC_AUDIT_BROWSER_FACT_CHECKPOINT_BY_PHASE_V2: Readonly<
  Record<PublicAuditBrowserFactPhaseV2, "initial" | "after_action">
> = Object.freeze({ before_consent: "initial", rejected: "after_action" });

export function isPublicAuditBrowserFactPhaseV2(input: unknown): input is PublicAuditBrowserFactPhaseV2 {
  return input === "before_consent" || input === "rejected";
}

export type PublicAuditCaptureCookieFactV2 = {
  name: string;
  domain: string;
  secure: boolean;
  httpOnly: boolean;
  sameSite: (typeof PUBLIC_AUDIT_COOKIE_SAME_SITE_V2)[number];
  session: boolean;
  setBy: (typeof PUBLIC_AUDIT_COOKIE_SET_BY_V2)[number];
  firstParty: boolean;
  recognition: PublicAuditTrackerRecognitionV2 | null;
  observedAt: string;
};

export type PublicAuditCaptureWebStorageFactV2 = {
  storageKind: (typeof PUBLIC_AUDIT_WEB_STORAGE_KINDS_V2)[number];
  keyName: string;
  hostname: string;
  recognition: PublicAuditTrackerRecognitionV2 | null;
  observedAt: string;
};

export type PublicAuditCaptureThirdPartyRequestFactV2 = {
  hostname: string;
  resourceType: (typeof PUBLIC_AUDIT_CAPTURE_RESOURCE_TYPES_V2)[number];
  statusCode: number | null;
  outcome: (typeof PUBLIC_AUDIT_THIRD_PARTY_OUTCOMES_V2)[number];
  hasIdentifierParam: boolean;
  documentedEndpoint?: PublicAuditDocumentedEndpointV1;
  attemptedCategories?: PublicAuditAttemptedCategoryV1[];
  recognition: PublicAuditTrackerRecognitionV2 | null;
  observedAt: string;
};

export type PublicAuditCaptureBrowserBeforeChoiceFactsV2 = {
  cookies: PublicAuditCaptureCookieFactV2[];
  webStorage: PublicAuditCaptureWebStorageFactV2[];
  thirdPartyRequests: PublicAuditCaptureThirdPartyRequestFactV2[];
};

export type PublicAuditBrowserBeforeChoiceContextV2 = {
  phase: "before_consent" | "rejected" | "accepted" | "after_withdrawal";
  requestedHostname: string;
  /**
   * observedAt del checkpoint donde se miden los hechos de la fase (`initial` en `before_consent`,
   * `after_action` en `rejected`); null si no hay hora conocida o la fase no admite hechos de navegador.
   */
  factsObservedAt: string | null;
  /** true si la fuente `network` de la fase está completa (sin `pending`). */
  networkComplete: boolean;
  /**
   * true si la carga del navegador terminó (`pageLoad` "complete"). Un hecho de tercero `pending` solo es válido
   * cuando la carga es incompleta. Independiente de `networkComplete`.
   */
  browserLoadComplete: boolean;
};

const COOKIE_KEYS = [
  "name", "domain", "secure", "httpOnly", "sameSite", "session", "setBy", "firstParty", "recognition", "observedAt",
];
const WEB_STORAGE_KEYS = ["storageKind", "keyName", "hostname", "recognition", "observedAt"];
const THIRD_PARTY_KEYS = ["hostname", "resourceType", "statusCode", "outcome", "hasIdentifierParam", "recognition", "observedAt"];
const COOKIE_NAME = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]{1,128}$/u;

/**
 * Endpoints documentados que se anotan en una petición (solo el literal, nunca la URL ni su ruta). La clave es
 * opcional y solo existe cuando coincide, así que las mediciones e informes anteriores siguen siendo válidos.
 * Especificación: agentic-guidelines/desarrollo-seguro/public-audit-v2-session-replay-request-evidence.md
 */
export const PUBLIC_AUDIT_DOCUMENTED_ENDPOINTS_V1 = ["clarity_collect"] as const;
export type PublicAuditDocumentedEndpointV1 = (typeof PUBLIC_AUDIT_DOCUMENTED_ENDPOINTS_V1)[number];

/** Categorías que el cuerpo de un envío abortado intentaba transmitir (dictamen 49). Solo nombres, nunca valores. */
export const PUBLIC_AUDIT_ATTEMPTED_CATEGORIES_V1 = [
  "page_url", "page_title", "browser_device", "page_content", "user_session_ids",
] as const;
export type PublicAuditAttemptedCategoryV1 = (typeof PUBLIC_AUDIT_ATTEMPTED_CATEGORIES_V1)[number];

/** Lista cerrada, sin repetidos, y solo en una petición con `documentedEndpoint`. */
export function isPublicAuditAttemptedCategoriesV1(input: unknown, documentedEndpoint: unknown): input is PublicAuditAttemptedCategoryV1[] {
  return documentedEndpoint !== undefined && Array.isArray(input) && new Set(input).size === input.length &&
    input.every((item) => isOneOf(PUBLIC_AUDIT_ATTEMPTED_CATEGORIES_V1, item));
}

/** A cookie name is an RFC 6265 token of at most 128 characters: never a value. */
export function isPublicAuditCookieNameV2(input: unknown): input is string {
  return typeof input === "string" && COOKIE_NAME.test(input);
}

/** A storage key is a bounded, printable name: never a value wrapped in whitespace or control characters. */
export function isPublicAuditStorageKeyV2(input: unknown): input is string {
  if (typeof input !== "string" || input.trim() !== input) return false;
  const characters = Array.from(input);
  return characters.length >= 1 && characters.length <= 128 && characters.every((character) =>
    !/[\p{Cc}\p{Cf}]/u.test(character));
}

/**
 * Parses the three browser lists of one phase. Lists are allowed only in `before_consent` and `rejected`, and only
 * with a known timestamp for their checkpoint. Any element in another phase, any mismatched timestamp, duplicate
 * identity, or over-budget list invalidates the whole set.
 */
export function parsePublicAuditBrowserBeforeChoiceFactsV2(
  input: { cookies: unknown; webStorage: unknown; thirdPartyRequests: unknown },
  context: PublicAuditBrowserBeforeChoiceContextV2,
): PublicAuditCaptureBrowserBeforeChoiceFactsV2 {
  const { cookies, webStorage, thirdPartyRequests } = input;
  if (!Array.isArray(cookies) || !Array.isArray(webStorage) || !Array.isArray(thirdPartyRequests)) invalid();
  const max = PUBLIC_AUDIT_BROWSER_BEFORE_CHOICE_MAX_PER_BRANCH_V2;
  if (cookies.length > max || webStorage.length > max || thirdPartyRequests.length > max) invalid();

  const allowed = isPublicAuditBrowserFactPhaseV2(context.phase) && context.factsObservedAt !== null;
  if (!allowed) {
    if (cookies.length > 0 || webStorage.length > 0 || thirdPartyRequests.length > 0) invalid();
    return { cookies: [], webStorage: [], thirdPartyRequests: [] };
  }
  const observedAt = context.factsObservedAt as string;
  const parsedCookies = cookies.map((item) => parseCookie(item, context, observedAt));
  const parsedStorage = webStorage.map((item) => parseWebStorage(item, observedAt));
  const parsedThirdParty = thirdPartyRequests.map((item) => parseThirdPartyRequest(item, context, observedAt));
  assertUnique(parsedCookies.map(({ name, domain }) => `${name}\u0000${domain}`));
  assertUnique(parsedStorage.map(({ storageKind, keyName, hostname }) => `${storageKind}\u0000${keyName}\u0000${hostname}`));
  return { cookies: parsedCookies, webStorage: parsedStorage, thirdPartyRequests: parsedThirdParty };
}

function parseCookie(
  input: unknown,
  context: PublicAuditBrowserBeforeChoiceContextV2,
  observedAt: string,
): PublicAuditCaptureCookieFactV2 {
  if (!hasExactKeys(input, COOKIE_KEYS) || !isPublicAuditCookieNameV2(input.name) ||
      !isCanonicalHostname(input.domain) || typeof input.secure !== "boolean" || typeof input.httpOnly !== "boolean" ||
      !isOneOf(PUBLIC_AUDIT_COOKIE_SAME_SITE_V2, input.sameSite) || typeof input.session !== "boolean" ||
      !isOneOf(PUBLIC_AUDIT_COOKIE_SET_BY_V2, input.setBy) || typeof input.firstParty !== "boolean" ||
      input.observedAt !== observedAt || !isCanonicalUtc(input.observedAt)) invalid();
  // Mismo sitio = criterio de `isThirdPartyPrivacyHost` (www. y subdominios cuentan como el sitio).
  if (input.firstParty === isThirdPartyPrivacyHost(context.requestedHostname, input.domain as string)) invalid();
  return {
    name: input.name,
    domain: input.domain as string,
    secure: input.secure,
    httpOnly: input.httpOnly,
    sameSite: input.sameSite,
    session: input.session,
    setBy: input.setBy,
    firstParty: input.firstParty,
    recognition: parsePublicAuditTrackerRecognitionV2(input.recognition),
    observedAt,
  };
}

function parseWebStorage(input: unknown, observedAt: string): PublicAuditCaptureWebStorageFactV2 {
  if (!hasExactKeys(input, WEB_STORAGE_KEYS) || !isOneOf(PUBLIC_AUDIT_WEB_STORAGE_KINDS_V2, input.storageKind) ||
      !isPublicAuditStorageKeyV2(input.keyName) || !isCanonicalHostname(input.hostname) ||
      input.observedAt !== observedAt) invalid();
  return {
    storageKind: input.storageKind,
    keyName: input.keyName,
    hostname: input.hostname as string,
    recognition: parsePublicAuditTrackerRecognitionV2(input.recognition),
    observedAt,
  };
}

function parseThirdPartyRequest(
  input: unknown,
  context: PublicAuditBrowserBeforeChoiceContextV2,
  observedAt: string,
): PublicAuditCaptureThirdPartyRequestFactV2 {
  const endpointKeys = isRecord(input)
    ? ["documentedEndpoint", "attemptedCategories"].filter((key) => Object.hasOwn(input, key)) : [];
  if (!hasExactKeys(input, [...THIRD_PARTY_KEYS, ...endpointKeys]) || !isCanonicalHostname(input.hostname) ||
      (input.documentedEndpoint !== undefined && !isOneOf(PUBLIC_AUDIT_DOCUMENTED_ENDPOINTS_V1, input.documentedEndpoint)) ||
      (Object.hasOwn(input, "attemptedCategories") &&
        !isPublicAuditAttemptedCategoriesV1(input.attemptedCategories, input.documentedEndpoint)) ||
      input.hostname === context.requestedHostname || !isOneOf(PUBLIC_AUDIT_CAPTURE_RESOURCE_TYPES_V2, input.resourceType) ||
      !isNullableIntegerInRange(input.statusCode, 100, 599) ||
      !isOneOf(PUBLIC_AUDIT_THIRD_PARTY_OUTCOMES_V2, input.outcome) ||
      typeof input.hasIdentifierParam !== "boolean" || input.observedAt !== observedAt) invalid();
  if ((input.outcome === "completed") !== (input.statusCode !== null)) invalid();
  if (input.outcome === "pending" && context.browserLoadComplete) invalidField("thirdPartyRequests.outcome");
  return {
    hostname: input.hostname as string,
    resourceType: input.resourceType,
    statusCode: input.statusCode as number | null,
    outcome: input.outcome,
    hasIdentifierParam: input.hasIdentifierParam,
    ...(input.documentedEndpoint !== undefined ? { documentedEndpoint: input.documentedEndpoint as PublicAuditDocumentedEndpointV1 } : {}),
    ...(input.attemptedCategories !== undefined ? { attemptedCategories: [...input.attemptedCategories as PublicAuditAttemptedCategoryV1[]] } : {}),
    recognition: parsePublicAuditTrackerRecognitionV2(input.recognition),
    observedAt,
  };
}

function assertUnique(keys: readonly string[]): void {
  if (new Set(keys).size !== keys.length) invalid();
}

function invalid(): never {
  throw new Error("public_audit_browser_before_choice_facts_v2_invalid");
}

/** Mismo mensaje que `invalid()`, con el campo que rechaza en vocabulario cerrado (ruta, nunca contenido). */
function invalidField(validationField: "thirdPartyRequests.outcome"): never {
  throw Object.assign(new Error("public_audit_browser_before_choice_facts_v2_invalid"), { validationField });
}
