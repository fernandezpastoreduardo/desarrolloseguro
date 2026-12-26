/**
 * Control P5 del dictamen 49: intento o comunicación con Microsoft Clarity antes de elegir (spec
 * `public-audit-v2-session-replay-request-evidence.md`, tramo 3). Módulo puro: recibe lo leído en las dos cargas limpias
 * (solo nombres de categoría, nunca valores) y las filas publicadas antes de elegir. El productor y el lector usan la
 * misma regla.
 */
import {
  isPublicAuditAttemptedCategoriesV1,
  PUBLIC_AUDIT_ATTEMPTED_CATEGORIES_V1,
  type PublicAuditAttemptedCategoryV1,
} from "./public-audit-browser-before-choice-facts-v2.js";
import {
  hasUnverifiedBeforeChoiceLoadV1,
  type PublicAuditPublishedBeforeChoiceV1,
} from "./public-audit-before-choice-published-v1.js";

export type PublicAuditClarityLoadV1 = {
  /** La carga vio alguna petición a Clarity, completada o bloqueada. */
  readonly requestObserved: boolean;
  /** Categorías que intentaban transmitir los cuerpos leídos; `null`: no se leyó ninguno. */
  readonly categories: readonly PublicAuditAttemptedCategoryV1[] | null;
};

export type PublicAuditPublishedClarityBeforeChoiceV1 = {
  readonly version: 1;
  /** Una entrada por cada carga limpia de la etapa de consentimiento que se pudo observar. */
  readonly loads: readonly PublicAuditClarityLoadV1[];
  /** El registro cifrado se guarda con el informe. Ausente: no se pudo, y P5 no resta. */
  readonly evidence?: "stored";
};

export type PublicAuditClarityP5VerdictV1 = {
  readonly status: "failed" | "not_evaluated" | "not_applicable";
  readonly deduction: number;
  readonly observation?: "evidence_not_stored";
};

/** Resta única en Privacidad, sin tope (dictamen 49 §3). */
const P5_DEDUCTION = 50;
/** Cargas limpias concordantes que exige la resta. */
const CLEAN_LOADS_TO_DEDUCT = 2;
const CLARITY_PROVIDER_ID = "microsoft-clarity";
const INVALID = "invalid_public_audit_published_clarity_before_choice_v1";

/** Petición a Clarity antes de elegir: completada o bloqueada como intento. Una petición fallida no cuenta. */
export function publicAuditClarityRequestBeforeChoiceV1(evidence: readonly unknown[]): boolean {
  return evidence.some((row) => isRecord(row) && row.type === "third_party_request" && row.phase === "before_consent" &&
    (row.documentedEndpoint === "clarity_collect" ||
      row.outcome === "completed" && isRecord(row.recognition) && row.recognition.providerId === CLARITY_PROVIDER_ID));
}

export function clarityP5VerdictV1(
  clarity: PublicAuditPublishedClarityBeforeChoiceV1 | undefined,
  evidence: readonly unknown[],
  covered: ReadonlySet<string> = new Set(),
  beforeChoice?: PublicAuditPublishedBeforeChoiceV1,
): PublicAuditClarityP5VerdictV1 {
  const loads = clarity?.loads ?? [];
  const accredited = loads.length === CLEAN_LOADS_TO_DEDUCT &&
    loads.every(({ categories }) => categories?.length === PUBLIC_AUDIT_ATTEMPTED_CATEGORIES_V1.length);
  if (accredited) {
    return clarity?.evidence === "stored" ? clarityP5WithoutDoubleV1({ status: "failed", deduction: P5_DEDUCTION }, covered)
      : { status: "not_evaluated", deduction: 0, observation: "evidence_not_stored" };
  }
  const observed = loads.some(({ requestObserved }) => requestObserved) || publicAuditClarityRequestBeforeChoiceV1(evidence);
  // Con una carga sin comprobar, no haber visto Clarity no acredita que no se le llame.
  return { status: observed || hasUnverifiedBeforeChoiceLoadV1(beforeChoice) ? "not_evaluated" : "not_applicable", deduction: 0 };
}

/** Si P1 ya puntúa a Clarity, el mismo hecho no resta otra vez en Privacidad. */
export function clarityP5WithoutDoubleV1(
  verdict: PublicAuditClarityP5VerdictV1,
  covered: ReadonlySet<string>,
): PublicAuditClarityP5VerdictV1 {
  const scored = [...covered].some((key) => key === CLARITY_PROVIDER_ID || key === "clarity.ms" || key.endsWith(".clarity.ms"));
  return scored && verdict.deduction > 0 ? { ...verdict, deduction: 0 } : verdict;
}

/** Ausente: ninguna clave. Presente: forma cerrada, con una o dos cargas y alguna petición observada. */
export function parseOptionalPublishedClarityBeforeChoiceV1(
  input: Record<string, unknown>,
): { clarityBeforeChoice?: PublicAuditPublishedClarityBeforeChoiceV1 } {
  if (!Object.hasOwn(input, "clarityBeforeChoice")) return {};
  const value = input.clarityBeforeChoice;
  if (!isRecord(value) || Object.hasOwn(value, "evidence") && value.evidence !== "stored" ||
      !hasExactKeys(value, Object.hasOwn(value, "evidence") ? ["version", "loads", "evidence"] : ["version", "loads"]) || value.version !== 1 || !Array.isArray(value.loads) ||
      value.loads.length < 1 || value.loads.length > CLEAN_LOADS_TO_DEDUCT) throw new Error(INVALID);
  const loads = value.loads.map(parseLoad);
  if (!loads.some(({ requestObserved }) => requestObserved)) throw new Error(INVALID);
  return { clarityBeforeChoice: { version: 1, loads, ...(value.evidence === "stored" ? { evidence: "stored" as const } : {}) } };
}

function parseLoad(load: unknown): PublicAuditClarityLoadV1 {
  if (!isRecord(load) || !hasExactKeys(load, ["requestObserved", "categories"]) || typeof load.requestObserved !== "boolean") {
    throw new Error(INVALID);
  }
  const { requestObserved, categories } = load;
  if (categories === null) return { requestObserved, categories };
  if (!requestObserved || !isPublicAuditAttemptedCategoriesV1(categories, "clarity_collect")) throw new Error(INVALID);
  return { requestObserved, categories: [...categories] };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasExactKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  return Object.keys(value).length === keys.length && keys.every((key) => Object.hasOwn(value, key));
}
