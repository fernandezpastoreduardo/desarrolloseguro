/**
 * Lo publicado de las cargas anteriores a la elección y los controles P6 y P7 (spec
 * `public-audit-v2-before-choice-connections.md`). Módulo puro: el productor y el lector usan la misma regla.
 */
import {
  classifyBeforeChoiceConnectionV1,
  isPublicAuditBeforeChoiceConnectionRowV1,
  PUBLIC_AUDIT_MAX_BEFORE_CHOICE_ROWS_V1,
  type PublicAuditBeforeChoiceConnectionRowV1,
  type PublicAuditConnectionPurposeV1,
} from "./public-audit-before-choice-connections-v1.js";

export type PublicAuditPublishedBeforeChoiceRowV1 = PublicAuditBeforeChoiceConnectionRowV1 & {
  readonly providerId: string | null;
  /** Nombre del proveedor del catálogo; `null`: no identificado. */
  readonly provider: string | null;
  /** Finalidad demostrada del dominio; `null`: no demostrada. */
  readonly purpose: PublicAuditConnectionPurposeV1 | null;
};

/** Identificador persistente de un proveedor con finalidad demostrada, guardado antes de elegir. */
export type PublicAuditBeforeChoiceStoredV1 = {
  readonly providerId: string;
  readonly provider: string;
  readonly purpose: "analytics" | "advertising";
};

export type PublicAuditBeforeChoiceRecaptchaV1 = {
  readonly persistentCookie: boolean;
  /** Formulario o campo que proteger en la vista analizada; `unknown`: algún marco no se pudo leer. */
  readonly protectedAction: "present" | "absent" | "unknown";
  /** reCAPTCHA dejó un identificador en el almacenamiento persistente. */
  readonly storedIdentifier?: true;
};

export type PublicAuditBeforeChoiceLoadV1 = {
  readonly rows: readonly PublicAuditPublishedBeforeChoiceRowV1[];
  readonly truncated?: true;
  readonly stored: readonly PublicAuditBeforeChoiceStoredV1[];
  readonly recaptcha?: PublicAuditBeforeChoiceRecaptchaV1;
  /** El proxy de egreso no permite dar la carga por entera: lo no visto en ella no se afirma ausente. */
  readonly unverified?: true;
};

export type PublicAuditPublishedBeforeChoiceV1 = {
  readonly version: 1;
  readonly loads: readonly PublicAuditBeforeChoiceLoadV1[];
  /** El registro cifrado se guarda con el informe. Ausente: no se pudo, y P6 y P7 no restan. */
  readonly evidence?: "stored";
};

export type PublicAuditBeforeChoiceVerdictV1 = {
  readonly status: "failed" | "not_evaluated" | "not_applicable";
  readonly deduction: number;
  readonly observation?: "evidence_not_stored";
};

export type PublicAuditBeforeChoiceVerdictsV1 = {
  readonly P6: PublicAuditBeforeChoiceVerdictV1;
  readonly P7: PublicAuditBeforeChoiceVerdictV1;
};

/** Resta única en Privacidad por control (dictámenes 49 y 50). */
const DEDUCTION = 50;
const CLEAN_LOADS_TO_DEDUCT = 2;
const MAX_STORED = 64;
/** Con control o regla propia: no vuelven a contar aquí. */
const OWN_RULE_PROVIDERS: ReadonlySet<string> = new Set(["microsoft-clarity"]);
const P1_RULE = "tracker_identifier_before_choice_v1";
const INVALID = "invalid_public_audit_published_before_choice_v1";

/** Clave de concordancia entre cargas: el proveedor o, sin él, el host. */
export function beforeChoiceKeyV1(row: PublicAuditPublishedBeforeChoiceRowV1): string {
  return row.providerId ?? row.hostname;
}

/** Proveedores y hosts por los que P1 ya resta: el mismo hecho no resta dos veces. */
export function beforeChoiceCoveredKeysV1(
  factGroups: readonly { readonly factGroupRef: string; readonly causalRuleRef: string; readonly evidenceRefs: readonly string[] }[],
  rubricGroups: readonly { readonly factGroupRef: string; readonly severity: string }[],
  evidence: readonly unknown[],
): ReadonlySet<string> {
  const scored = new Set(rubricGroups.filter(({ severity }) => severity !== "none").map(({ factGroupRef }) => factGroupRef));
  const refs = new Set(factGroups
    .filter((group) => group.causalRuleRef === P1_RULE && scored.has(group.factGroupRef))
    .flatMap(({ evidenceRefs }) => evidenceRefs));
  const keys = new Set<string>();
  for (const row of evidence) {
    if (!isRecord(row) || typeof row.evidenceRef !== "string" || !refs.has(row.evidenceRef)) continue;
    const recognition = isRecord(row.recognition) ? row.recognition : {};
    for (const value of [row.hostname, row.providerId, recognition.providerId]) {
      if (typeof value === "string") keys.add(value);
    }
  }
  return keys;
}

export function beforeChoiceVerdictsV1(
  published: PublicAuditPublishedBeforeChoiceV1 | undefined,
  covered: ReadonlySet<string>,
): PublicAuditBeforeChoiceVerdictsV1 {
  const loads = published?.loads ?? [];
  const sent = loads.map(findingKeys);
  const accreditedSent = inEveryCleanLoad(sent);
  const stored = loads.map(({ stored: entries }) =>
    new Set(entries.map(({ providerId }) => providerId).filter((id) => !OWN_RULE_PROVIDERS.has(id))));
  const accreditedStored = inEveryCleanLoad(stored);
  const unprotected = loads.length === CLEAN_LOADS_TO_DEDUCT && loads.every(isUnprotectedRecaptchaV1);
  const unresolved = stored.some((keys) => keys.size > 0) ||
    loads.some(({ recaptcha }) => recaptcha !== undefined && recaptcha.protectedAction !== "present");

  // Deja de restar solo si P1 ya puntúa todo lo que viaja: la clave o cada uno de sus proveedores.
  const alreadyCounted = (key: string): boolean => {
    const providers = [...providersSentTo(loads, key)];
    return covered.has(key) || providers.length > 0 && providers.every((id) => covered.has(id));
  };
  const unsettled = sent.some((keys) => keys.size > 0) || loads.some(({ rows }) => rows.some((row) => {
    const found = classifyBeforeChoiceConnectionV1(row, row.purpose);
    return found.kind === "observed_fact" && found.reason === "unvarying_identifier";
  }));
  const P6: PublicAuditBeforeChoiceVerdictV1 = accreditedSent.length > 0
    ? { status: "failed", deduction: accreditedSent.every(alreadyCounted) ? 0 : DEDUCTION }
    : { status: unsettled ? "not_evaluated" : "not_applicable", deduction: 0 };
  // La cookie cuyo valor ya cuenta como envío no vuelve a restar como guardada.
  const sentProviders = new Set(accreditedSent.flatMap((key) => [...providersSentTo(loads, key)]));
  const newStored = accreditedStored.some((key) =>
    !covered.has(key) && !accreditedSent.includes(key) && !sentProviders.has(key));
  const P7: PublicAuditBeforeChoiceVerdictV1 = accreditedStored.length > 0 || unprotected
    ? { status: "failed", deduction: unprotected || newStored ? DEDUCTION : 0 }
    : { status: unresolved ? "not_evaluated" : "not_applicable", deduction: 0 };
  const settled = (verdict: PublicAuditBeforeChoiceVerdictV1): PublicAuditBeforeChoiceVerdictV1 =>
    verdict.status === "not_applicable" && hasUnverifiedBeforeChoiceLoadV1(published)
      ? { status: "not_evaluated", deduction: 0 } : verdict;
  return published?.evidence === "stored" ? { P6: settled(P6), P7: settled(P7) }
    : { P6: settled(withoutEvidence(P6)), P7: settled(withoutEvidence(P7)) };
}

export function hasUnverifiedBeforeChoiceLoadV1(published: PublicAuditPublishedBeforeChoiceV1 | undefined): boolean {
  return published?.loads.some(({ unverified }) => unverified === true) === true;
}

function withoutEvidence(verdict: PublicAuditBeforeChoiceVerdictV1): PublicAuditBeforeChoiceVerdictV1 {
  return verdict.status === "failed" ? { status: "not_evaluated", deduction: 0, observation: "evidence_not_stored" } : verdict;
}

/**
 * reCAPTCHA que resta (dictamen 53, punto 5): carga pasiva, guarda o envía un identificador y no hay en la vista
 * ningún formulario ni campo que proteger.
 */
export function isUnprotectedRecaptchaV1({ rows, recaptcha }: PublicAuditBeforeChoiceLoadV1): boolean {
  return recaptcha?.protectedAction === "absent" && (recaptcha.persistentCookie || recaptcha.storedIdentifier === true ||
    rows.some((row) => row.service === "recaptcha" && row.identifiers.length > 0));
}

function providersSentTo(loads: readonly PublicAuditBeforeChoiceLoadV1[], key: string): ReadonlySet<string> {
  return new Set(loads.flatMap(({ rows }) => rows)
    .filter((row) => beforeChoiceKeyV1(row) === key && row.measurementProvider !== undefined)
    .flatMap((row) => [row.measurementProvider!, ...row.otherMeasurementProviders ?? []]));
}

/** Claves con hallazgo (a) en una carga. */
function findingKeys({ rows }: PublicAuditBeforeChoiceLoadV1): ReadonlySet<string> {
  return new Set(rows
    .filter((row) => classifyBeforeChoiceConnectionV1(row, row.purpose).kind === "finding_a")
    .map(beforeChoiceKeyV1)
    .filter((key) => !OWN_RULE_PROVIDERS.has(key)));
}

function inEveryCleanLoad(loads: readonly ReadonlySet<string>[]): string[] {
  if (loads.length !== CLEAN_LOADS_TO_DEDUCT) return [];
  return [...loads[0]!].filter((key) => loads.every((keys) => keys.has(key)));
}

/** Ausente: ninguna clave. Presente: forma cerrada con una o dos cargas. */
export function parseOptionalPublishedBeforeChoiceV1(
  input: Record<string, unknown>,
): { beforeChoiceConnections?: PublicAuditPublishedBeforeChoiceV1 } {
  if (!Object.hasOwn(input, "beforeChoiceConnections")) return {};
  const value = input.beforeChoiceConnections;
  if (!isRecord(value) || !hasKeys(value, ["version", "loads"], ["evidence"]) ||
      Object.hasOwn(value, "evidence") && value.evidence !== "stored" || value.version !== 1 || !Array.isArray(value.loads) ||
      value.loads.length < 1 || value.loads.length > CLEAN_LOADS_TO_DEDUCT || !value.loads.every(isLoad)) {
    throw new Error(INVALID);
  }
  return { beforeChoiceConnections: structuredClone(value) as PublicAuditPublishedBeforeChoiceV1 };
}

function isLoad(load: unknown): boolean {
  return isRecord(load) && hasKeys(load, ["rows", "stored"], ["truncated", "recaptcha", "unverified"]) &&
    Array.isArray(load.rows) && load.rows.length <= PUBLIC_AUDIT_MAX_BEFORE_CHOICE_ROWS_V1 && load.rows.every(isRow) &&
    Array.isArray(load.stored) && load.stored.length <= MAX_STORED && load.stored.every(isStored) &&
    (!Object.hasOwn(load, "truncated") || load.truncated === true) &&
    (!Object.hasOwn(load, "unverified") || load.unverified === true) &&
    (!Object.hasOwn(load, "recaptcha") || isRecaptcha(load.recaptcha));
}

function isRow(row: unknown): boolean {
  if (!isRecord(row)) return false;
  const { providerId, provider, purpose, ...connection } = row;
  return !Object.hasOwn(connection, "trace") && isPublicAuditBeforeChoiceConnectionRowV1(connection) && isName(providerId) && isName(provider) &&
    (purpose === null || purpose === "analytics" || purpose === "advertising" || purpose === "tracking");
}

function isStored(entry: unknown): boolean {
  return isRecord(entry) && hasKeys(entry, ["providerId", "provider", "purpose"]) &&
    typeof entry.providerId === "string" && typeof entry.provider === "string" &&
    isName(entry.providerId) && isName(entry.provider) &&
    (entry.purpose === "analytics" || entry.purpose === "advertising");
}

function isRecaptcha(value: unknown): boolean {
  return isRecord(value) && hasKeys(value, ["persistentCookie", "protectedAction"], ["storedIdentifier"]) &&
    (!Object.hasOwn(value, "storedIdentifier") || value.storedIdentifier === true) &&
    typeof value.persistentCookie === "boolean" &&
    (value.protectedAction === "present" || value.protectedAction === "absent" || value.protectedAction === "unknown");
}

function isName(value: unknown): boolean {
  return value === null || typeof value === "string" && value.length > 0 && value.length <= 128;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasKeys(value: Record<string, unknown>, required: readonly string[], optional: readonly string[] = []): boolean {
  return required.every((key) => Object.hasOwn(value, key)) &&
    Object.keys(value).every((key) => required.includes(key) || optional.includes(key));
}
