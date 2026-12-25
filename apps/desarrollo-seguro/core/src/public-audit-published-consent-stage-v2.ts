/**
 * Campo opcional `consentStage` del informe publicado V2 (T1 de
 * agentic-guidelines/desarrollo-seguro/public-audit-v2-mvp-integration.md, sección 6).
 *
 * Solo transporta el estado, el motivo y las notas cerradas de la etapa de consentimiento. No contiene
 * texto, URL, citas ni fragmentos. La lista de motivos es una copia de `CONSENT_STAGE_MOTIVES`
 * del worker; una prueba de igualdad en el worker impide que diverjan.
 */

export const PUBLISHED_CONSENT_STAGE_STATUSES_V2 = ["not_applicable", "applicable", "indeterminate"] as const;
export type PublishedConsentStageStatusV2 = (typeof PUBLISHED_CONSENT_STAGE_STATUSES_V2)[number];

export const PUBLISHED_CONSENT_STAGE_MOTIVES_V2 = [
  "no_unexempt_cookies_two_loads",
  "consent_control_located",
  "unexempt_cookies_normal_flow",
  "cookie_policy_not_located",
  "location_not_declared",
  "clean_profile_not_observed",
  "interaction_observed",
  "page_load_incomplete",
  "observation_truncated",
  "observation_failed",
  "storage_read_incomplete",
  "loads_discordant",
  "unrecognized_declared_tracking",
  "unrecognized_undeclared",
  "unrecognized_declared_technical",
  "cookie_policy_located_unread",
  "ambiguous_consent_control",
  "consent_control_without_context",
  "recognized_exemption_undetermined",
  "third_party_unresponsive",
] as const;
export type PublishedConsentStageMotiveV2 = (typeof PUBLISHED_CONSENT_STAGE_MOTIVES_V2)[number];

/**
 * Claves con nombre de preferencia (CLAVES): lo comprobado («preferencia de la web, según lo observado» y su persistencia) o
 * lo que faltó para dejar de ser «no reconocida». Solo códigos, sin nombres ni valores.
 */
export const PUBLISHED_CONSENT_STAGE_NOTES_V2 = [
  "preference_value_not_preference",
  "preference_not_first_party",
  "preference_sent_in_request",
  "preference_no_visible_match",
  "preference_not_stable_between_loads",
  "web_preference_observed",
  "web_preference_storage_not_sent",
  "web_preference_cookie_sent_to_own_site",
  "web_preference_no_expiry",
  "web_preference_session",
  "web_preference_expires_within_year",
  "web_preference_expires_over_year",
  "site_declares_technical",
  "site_declares_preferences",
  "site_technical_contradicts_catalog",
  "web_preference_is_only_key",
  "recaptcha_exemption_undetermined",
  "informational_notice_observed",
  "consent_notice_signals_observed",
] as const;
export type PublishedConsentStageNoteV2 = (typeof PUBLISHED_CONSENT_STAGE_NOTES_V2)[number];

export type PublicAuditPublishedConsentStageV2 = {
  status: PublishedConsentStageStatusV2;
  motive: PublishedConsentStageMotiveV2;
  /** Ausente si no hay nada que añadir (también en informes anteriores). Nunca vacío. */
  notes?: PublishedConsentStageNoteV2[];
  /**
   * Solo con el motivo `third_party_unresponsive`: hosts de los servicios de terceros que no respondieron (1 a 5, únicos,
   * solo nombre de host). Ausente en cualquier otro caso y en informes anteriores.
   */
  unresponsiveThirdParties?: string[];
};

export const PUBLISHED_UNRESPONSIVE_THIRD_PARTIES_MAX_V2 = 5;
const HOST = /^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9-]{2,63}$/;

/**
 * Valida el campo opcional. Ausente: no devuelve clave alguna (informes anteriores). Presente: debe ser exactamente
 * `{ status, motive }`, con `notes` opcional, con valores de las listas cerradas; cualquier otra forma lanza error.
 */
export function parseOptionalPublishedConsentStageV2(
  input: Record<string, unknown>,
): { consentStage?: PublicAuditPublishedConsentStageV2 } {
  if (!Object.hasOwn(input, "consentStage")) return {};
  const value = input.consentStage;
  const withNotes = isPlainRecord(value) && Object.hasOwn(value, "notes");
  const withHosts = isPlainRecord(value) && Object.hasOwn(value, "unresponsiveThirdParties");
  if (!isPlainRecord(value) || !hasExactKeys(value, ["status", "motive", ...(withNotes ? ["notes"] : []), ...(withHosts ? ["unresponsiveThirdParties"] : [])]) ||
      !includes(PUBLISHED_CONSENT_STAGE_STATUSES_V2, value.status) ||
      !includes(PUBLISHED_CONSENT_STAGE_MOTIVES_V2, value.motive) ||
      (withNotes && !isNoteList(value.notes)) ||
      // Los hosts acompañan siempre a `third_party_unresponsive` y solo a él, con estado `indeterminate`.
      (value.motive === "third_party_unresponsive") !== withHosts ||
      (value.motive === "third_party_unresponsive" && value.status !== "indeterminate") ||
      (withHosts && !isHostList(value.unresponsiveThirdParties))) {
    throw new Error("invalid_public_audit_published_consent_stage_v2");
  }
  const notes = withNotes ? { notes: [...value.notes as PublishedConsentStageNoteV2[]] } : {};
  const hosts = withHosts ? { unresponsiveThirdParties: [...value.unresponsiveThirdParties as string[]] } : {};
  return { consentStage: { status: value.status, motive: value.motive, ...notes, ...hosts } };
}

function isNoteList(value: unknown): boolean {
  return Array.isArray(value) && value.length > 0 && new Set(value).size === value.length &&
    value.every((note) => includes(PUBLISHED_CONSENT_STAGE_NOTES_V2, note));
}

function isHostList(value: unknown): boolean {
  return Array.isArray(value) && value.length >= 1 && value.length <= PUBLISHED_UNRESPONSIVE_THIRD_PARTIES_MAX_V2 &&
    new Set(value).size === value.length && value.every((host) => typeof host === "string" && HOST.test(host));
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
