/**
 * Campo opcional `consentChoice` del informe publicado V2 (spec
 * `agentic-guidelines/desarrollo-seguro/public-audit-v2-consent-reject-observation.md`, «Segunda carga y hecho publicado»).
 *
 * Qué se eligió en el aviso (rechazar o un botón sustituto), si después se observó rastreo o publicidad y si la segunda
 * carga limpia lo reprodujo. No lleva nombres de cookies, URL ni textos de la página, salvo el rótulo del botón.
 */
export const PUBLISHED_CONSENT_CHOICES_V2 = ["reject", "technical_only", "functional_only", "necessary_only"] as const;
/** Qué quedó en una carga tras pulsar el sustituto; `inconclusive`: se pulsó y no se pudo concluir. */
export const PUBLISHED_CONSENT_LOAD_RESULTS_V2 = [
  "tracking_continued", "nothing_remained", "inconclusive", "not_exercised",
] as const;
/** Qué excluye el sustituto según el CMP o la política (dictamen 48). */
export const PUBLISHED_CONSENT_EXCLUDED_SCOPES_V2 = [
  "all_by_cmp_config", "all_by_policy", "includes_optional", "unknown",
] as const;
export type PublishedConsentLoadResultV2 = (typeof PUBLISHED_CONSENT_LOAD_RESULTS_V2)[number];
export const PUBLISHED_CONSENT_SECOND_LOADS_V2 = ["not_run", "reproduced", "not_reproduced", "not_read"] as const;
export const PUBLISHED_CONSENT_CHOICE_LABEL_CHARS_V2 = 128;

export type PublicAuditPublishedConsentChoiceV2 = {
  version: 1;
  choice: (typeof PUBLISHED_CONSENT_CHOICES_V2)[number];
  /** Rótulo del botón sustituto pulsado; `null` si se pulsó «rechazar». */
  buttonLabel: string | null;
  /** Si el aviso explica que excluye seguimiento o publicidad; `null` si se pulsó «rechazar». */
  exclusionsExplained: "yes" | "no" | "undetermined" | null;
  /** El aviso dice que el sustituto excluye todo lo no necesario; `null` si se pulsó «rechazar». */
  nonNecessaryExcluded: boolean | null;
  /** `null` si se pulsó «rechazar». La explicación del propio aviso va en los dos campos anteriores. */
  excludedScope: (typeof PUBLISHED_CONSENT_EXCLUDED_SCOPES_V2)[number] | null;
  /** Resultado del sustituto en cada carga (control L4); `null` si se pulsó «rechazar». */
  loads: [PublishedConsentLoadResultV2, PublishedConsentLoadResultV2] | null;
  trackingObserved: boolean;
  secondLoad: (typeof PUBLISHED_CONSENT_SECOND_LOADS_V2)[number];
};

const KEYS = ["version", "choice", "buttonLabel", "exclusionsExplained", "nonNecessaryExcluded", "excludedScope", "loads",
  "trackingObserved", "secondLoad"];

/** Ausente: ninguna clave (informes anteriores o sin nada que contar). Presente: forma exacta y coherente, o error. */
export function parseOptionalPublishedConsentChoiceV2(
  input: Record<string, unknown>,
): { consentChoice?: PublicAuditPublishedConsentChoiceV2 } {
  if (!Object.hasOwn(input, "consentChoice")) return {};
  const value = input.consentChoice;
  if (!isCoherent(value)) throw new Error("invalid_public_audit_published_consent_choice_v2");
  return { consentChoice: { ...value } };
}

/** Rechazos aplicados y leídos que concuerdan, cuando hubo segunda carga. Sin ella manda la primera lectura. */
export function publicAuditConsentChoiceRejectionReproducedV2(choice: PublicAuditPublishedConsentChoiceV2 | undefined): boolean {
  return choice?.choice === "reject" && choice.secondLoad === "reproduced";
}

/** Las cuatro condiciones del dictamen 46 para que «solo técnicas» reste en L2. «Solo funcionales» nunca. */
export function publicAuditConsentChoiceTechnicalBreachV2(choice: PublicAuditPublishedConsentChoiceV2 | undefined): boolean {
  // «Solo funcionales» nunca resta en L2 (dictamen 46).
  return (choice?.choice === "technical_only" || choice?.choice === "necessary_only") &&
    (choice.exclusionsExplained === "yes" || choice.nonNecessaryExcluded === true) && choice.secondLoad === "reproduced";
}

function isCoherent(value: unknown): value is PublicAuditPublishedConsentChoiceV2 {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  const actual = Reflect.ownKeys(record);
  if (actual.length !== KEYS.length || !KEYS.every((key) => Object.hasOwn(record, key))) return false;
  if (record.version !== 1 || typeof record.trackingObserved !== "boolean" ||
      !(PUBLISHED_CONSENT_CHOICES_V2 as readonly unknown[]).includes(record.choice) ||
      !(PUBLISHED_CONSENT_SECOND_LOADS_V2 as readonly unknown[]).includes(record.secondLoad)) return false;
  if (record.choice === "reject") {
    // El rechazo solo se repite cuando la primera carga acreditó rastreo.
    return record.buttonLabel === null && record.exclusionsExplained === null && record.nonNecessaryExcluded === null &&
      record.excludedScope === null &&
      record.loads === null && record.secondLoad !== "not_run" && record.trackingObserved;
  }
  const loads = record.loads;
  if (!(PUBLISHED_CONSENT_EXCLUDED_SCOPES_V2 as readonly unknown[]).includes(record.excludedScope)) return false;
  if (typeof record.nonNecessaryExcluded !== "boolean" || !Array.isArray(loads) || loads.length !== 2 ||
      !loads.every((load) => (PUBLISHED_CONSENT_LOAD_RESULTS_V2 as readonly unknown[]).includes(load))) return false;
  if (loads[0] === "tracking_continued" && !record.trackingObserved) return false;
  if ((loads[0] === "nothing_remained" || loads[0] === "inconclusive") && record.trackingObserved) return false;
  if (record.secondLoad === "not_run" && loads[1] !== "not_exercised") return false;
  if (record.secondLoad === "reproduced" && !record.trackingObserved) return false;
  return typeof record.buttonLabel === "string" && record.buttonLabel.length > 0 &&
    record.buttonLabel.length <= PUBLISHED_CONSENT_CHOICE_LABEL_CHARS_V2 &&
    ["yes", "no", "undetermined"].includes(record.exclusionsExplained as string);
}

/**
 * Campo opcional `consentClicks`: qué se pulsó en cada carga con una elección aplicada, también en los rechazos limpios.
 * Es solo evidencia: no cambia la nota ni el hecho `consentChoice`.
 */
export const PUBLISHED_CONSENT_CLICK_TEXT_CHARS_V2 = 60;
export const PUBLISHED_CONSENT_CLICK_MECHANISMS_V2 = [
  "cookiebot", "cookieyes", "onetrust", "first_layer", "second_layer", "frame",
] as const;
export type PublishedConsentClickV2 = {
  load: 1 | 2;
  /** Texto visible del botón; `null` si no se pudo leer. */
  text: string | null;
  /** El CMP reconocido; sin él, dónde estaba el botón. */
  mechanism: (typeof PUBLISHED_CONSENT_CLICK_MECHANISMS_V2)[number];
};

/** Ausente: ninguna clave (informes anteriores). Presente: una o dos cargas en orden, con forma exacta, o error. */
export function parseOptionalPublishedConsentClicksV2(
  input: Record<string, unknown>,
): { consentClicks?: PublishedConsentClickV2[] } {
  if (!Object.hasOwn(input, "consentClicks")) return {};
  const value = input.consentClicks;
  const fail = (): never => { throw new Error("invalid_public_audit_published_consent_clicks_v2"); };
  if (!Array.isArray(value) || value.length < 1 || value.length > 2) return fail();
  let previous = 0;
  return {
    consentClicks: value.map((entry: unknown) => {
      if (typeof entry !== "object" || entry === null || Reflect.ownKeys(entry).length !== 3) return fail();
      const { load, text, mechanism } = entry as Record<string, unknown>;
      if ((load !== 1 && load !== 2) || load <= previous ||
          !(PUBLISHED_CONSENT_CLICK_MECHANISMS_V2 as readonly unknown[]).includes(mechanism) ||
          (text !== null && (typeof text !== "string" || text.length === 0 ||
            text.length > PUBLISHED_CONSENT_CLICK_TEXT_CHARS_V2))) return fail();
      previous = load;
      return { load, text, mechanism: mechanism as PublishedConsentClickV2["mechanism"] };
    }),
  };
}
