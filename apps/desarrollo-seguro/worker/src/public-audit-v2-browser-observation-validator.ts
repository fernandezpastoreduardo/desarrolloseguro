import { isPublicAuditV2TransparencyUnmeasuredList } from "./public-audit-v2-transparency-causes.js";
import { parseOptionalPublishedBeforeChoiceV1 } from "@desarrolloseguro/core/public-audit-before-choice-published-v1";
import { isPublicAuditBeforeChoiceConnectionsV1 } from "@desarrolloseguro/core/public-audit-before-choice-connections-v1";
import { isPublicAuditAttemptedCategoriesV1 } from "@desarrolloseguro/core";
import { parsePublicAuditTransparencyMeasurementV1 } from "@desarrolloseguro/core";
import {
  PUBLIC_AUDIT_V2_COOKIELESS_COMPLETED_PROOFS,
  PUBLIC_AUDIT_V2_COOKIELESS_PROOFS,
  PUBLIC_AUDIT_V2_COOKIELESS_STATUSES,
  type PublicAuditV2CookielessCompletedProof,
  type PublicAuditV2CookielessProof,
  MAX_COOKIES,
  MAX_STORAGE_KEYS,
  MAX_THIRD_PARTY_REQUESTS,
  PUBLIC_AUDIT_V2_AFTER_REJECT_NON_APPLIED_STATUSES,
  PUBLIC_AUDIT_V2_BROWSER_FAILURE_CODES,
} from "./public-audit-v2-browser-observation-types.js";
import { NAVIGATION_CAUSE_CODES } from "./public-audit-v2-browser-navigation-cause.js";
import { PUBLIC_AUDIT_V2_LI_NOT_EVALUABLE_REASONS } from "./public-audit-v2-li-options-types.js";
import { PUBLIC_AUDIT_V2_LI_MAX_RAW_CONTROLS_PER_FRAME } from "./public-audit-v2-li-options-panel-reader.js";
import { isClarityEvidence } from "./public-audit-v2-clarity-evidence.js";
import { consentStageCaptureIssues } from "./public-audit-v2-consent-stage-transport.js";
import { isPublicAuditV2RejectAmbiguityDetail } from "./public-audit-v2-consent-reject-ambiguity.js";
import { isPublicAuditV2ControlActionCause } from "./public-audit-v2-browser-observation-types.js";

/**
 * Códigos cerrados de incumplimiento del resultado de observación. Nunca contienen valores observados:
 * solo indican qué regla de forma falló, para que el diagnóstico sea suficiente y seguro.
 */
export const OBSERVATION_ISSUE_CODES = [
  "observation_transparency_invalid",
  "observation_shape_invalid",
  "observation_status_invalid",
  "observation_failure_code_invalid",
  "observation_failure_code_inconsistent",
  "observation_failed_lists_not_empty",
  "observation_hostname_invalid",
  "observation_observed_at_invalid",
  "observation_discarded_entries_invalid",
  "observation_page_load_invalid",
  "observation_pending_request_count_invalid",
  "observation_page_load_inconsistent",
  "observation_navigation_cause_invalid",
  "cookies_limit_exceeded",
  "cookies_entry_invalid",
  "web_storage_limit_exceeded",
  "web_storage_entry_invalid",
  "third_party_requests_limit_exceeded",
  "third_party_requests_entry_invalid",
  "observation_unread_entries_invalid",
  "observation_after_reject_unexpected",
  "observation_after_reject_missing",
  "after_reject_shape_invalid",
  "after_reject_cookieless_invalid",
  "after_reject_status_invalid",
  "after_reject_observed_at_invalid",
  "observation_cookieless_missing",
  "observation_cookieless_unexpected",
  "cookieless_shape_invalid",
  "cookieless_status_invalid",
  "cookieless_providers_invalid",
  "observation_li_options_missing",
  "observation_li_options_unexpected",
  "li_options_invalid",
  "observation_consent_stage_capture_missing",
  "observation_consent_stage_capture_unexpected",
  "consent_stage_capture_invalid",
  "consent_stage_capture_limit_exceeded",
] as const;

export type ObservationIssueCode = (typeof OBSERVATION_ISSUE_CODES)[number];

const OBSERVATION_KEYS = [
  "status", "failureCode", "requestedHostname", "observedAt", "pageLoad", "pendingRequestCount",
  "cookies", "webStorage", "thirdPartyRequests", "discardedEntries",
] as const;
const COOKIE_KEYS = ["name", "domain", "secure", "httpOnly", "sameSite", "session", "setBy"] as const;
const STORAGE_KEYS = ["storageKind", "keyName", "hostname"] as const;
/**
 * Campos opcionales: `navigationCauseCode` solo aparece en fallos de navegación sin respuesta HTTP o de arranque
 * (causa interna); `afterReject` solo aparece en observaciones observadas cuando se pidió el paso posterior.
 */
const OBSERVATION_OPTIONAL_KEYS = [
  "navigationCauseCode", "afterReject", "cookielessIdentifier", "legitimateInterestOptions", "consentStageCapture", "unreadEntries",
  "clarityEvidence",
  "egressUnverified",
  "transparency", "transparencyUnmeasured", "beforeChoiceConnections", "beforeChoiceStored",
  "loadTimedOut",
] as const;
const LI_OPTION_KEYS = ["semantics", "state"] as const;
const COOKIELESS_KEYS = ["status", "completedProofs", "providers"] as const;
const COOKIELESS_PROVIDER_KEYS = ["providerId", "proof"] as const;
/** Tope de proveedores publicables en la medición sin cookies; por encima el resultado es inválido, nunca se recorta. */
export const MAX_COOKIELESS_PROVIDERS = 64;
const COOKIELESS_PROVIDER_ID_PATTERN = /^[a-z0-9][a-z0-9-]{0,63}$/u;
const AFTER_REJECT_APPLIED_KEYS = [
  "status", "observedAt", "cookies", "webStorage", "thirdPartyRequests", "pageLoad", "pendingRequestCount",
] as const;
/** Tras rechazar, la medición sin cookies solo tiene la prueba «almacenado»: nunca «repetido» completada, ni `repeated` ni `both`. */
const AFTER_REJECT_COOKIELESS_KEYS = [...AFTER_REJECT_APPLIED_KEYS, "cookielessIdentifier"] as const;
const AFTER_REJECT_NON_APPLIED_KEYS = ["status"] as const;
const AFTER_REJECT_STATUS_VALUES: readonly unknown[] = ["applied", ...PUBLIC_AUDIT_V2_AFTER_REJECT_NON_APPLIED_STATUSES];
const NAVIGATION_FAILURE_CODES: readonly unknown[] = ["navigation_failed", "navigation_timeout", "navigation_no_response"];
/** `setup_timeout` solo puede acompañar al fallo de arranque del navegador; el resto de causas, solo a fallos de navegación. */
const SETUP_FAILURE_CODE = "browser_launch_failed";
const THIRD_PARTY_KEYS = ["hostname", "resourceType", "statusCode", "outcome", "hasIdentifierParam"] as const;

const SAME_SITE_VALUES: readonly unknown[] = ["strict", "lax", "none", "unspecified"];
const STORAGE_KIND_VALUES: readonly unknown[] = ["local_storage", "session_storage", "indexed_db"];
const OUTCOME_VALUES: readonly unknown[] = ["completed", "failed", "blocked", "pending"];
const PAGE_LOAD_VALUES: readonly unknown[] = ["complete", "incomplete"];

/** Nombre DNS en minúsculas, sin punto final ni IP literal; el dominio público se valida después en el flujo. */
const HOSTNAME_PATTERN = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/u;
/** Nombres de cookies y claves de almacenamiento: texto acotado sin caracteres de control. Nunca se persisten valores. */
const NAME_PATTERN = /^[^\p{Cc}]{0,256}$/u;
const RESOURCE_TYPE_PATTERN = /^[a-z]{1,32}$/u;

/** Qué se pidió en la entrada: el validador acepta `afterReject` y `cookielessIdentifier` solo si la entrada los solicitó. */
export type ObservationValidationOptions = {
  afterRejectRequested: boolean;
  cookielessRequested?: boolean;
  /** Se pidieron las opciones de interés legítimo: la lectura F0 (y la F1 con `afterReject`) debe estar presente. */
  legitimateInterestRequested?: boolean;
  /** Se pidió la captura previa a elegir (tarea 2 de T2b): una observación observada debe traerla. */
  consentStageRequested?: boolean;
  /** Se pidió Transparencia: una observación observada debe traerla. */
  transparencyRequested?: boolean;
};

/**
 * Devuelve los incumplimientos de forma de un resultado de observación (vacío si es válido).
 * Valida tipos, enumeraciones, límites de listas y coherencia entre status, failureCode y listas.
 * `afterReject` solo se admite si `afterRejectRequested` es true; con ese flag, debe estar en toda observación observada.
 */
export function observationIssues(
  value: unknown,
  options?: ObservationValidationOptions,
): ObservationIssueCode[] {
  const issues = new Set<ObservationIssueCode>();
  const afterRejectRequested = options?.afterRejectRequested ?? false;
  const cookielessRequested = options?.cookielessRequested ?? false;
  const legitimateInterestRequested = options?.legitimateInterestRequested ?? false;
  const consentStageRequested = options?.consentStageRequested ?? false;
  if (!isRecord(value) || !hasOnlyKeys(value, OBSERVATION_KEYS, OBSERVATION_OPTIONAL_KEYS)) return ["observation_shape_invalid"];

  const {
    status, failureCode, requestedHostname, observedAt, pageLoad, pendingRequestCount,
    cookies, webStorage, thirdPartyRequests, discardedEntries,
  } = value;
  if (status !== "observed" && status !== "failed") issues.add("observation_status_invalid");
  if (failureCode !== null && !PUBLIC_AUDIT_V2_BROWSER_FAILURE_CODES.includes(failureCode as never)) {
    issues.add("observation_failure_code_invalid");
  }
  if ((status === "observed") !== (failureCode === null)) issues.add("observation_failure_code_inconsistent");
  if (!isHostname(requestedHostname)) issues.add("observation_hostname_invalid");
  if (!isIsoTimestamp(observedAt)) issues.add("observation_observed_at_invalid");
  if (!Number.isSafeInteger(discardedEntries) || (discardedEntries as number) < 0) issues.add("observation_discarded_entries_invalid");
  if (Object.hasOwn(value, "unreadEntries") && (!Number.isSafeInteger(value.unreadEntries) || (value.unreadEntries as number) < 0)) {
    issues.add("observation_unread_entries_invalid");
  }
  if (Object.hasOwn(value, "egressUnverified") &&
      (value.egressUnverified !== true || status !== "observed" || pageLoad !== "incomplete")) {
    issues.add("observation_shape_invalid");
  }
  if (Object.hasOwn(value, "loadTimedOut") &&
      (value.loadTimedOut !== true || status !== "observed" || pageLoad !== "incomplete")) {
    issues.add("observation_shape_invalid");
  }
  checkPageLoad(status, pageLoad, pendingRequestCount, issues);
  checkNavigationCause(value, status, failureCode, issues);
  checkAfterReject(value, status, afterRejectRequested, cookielessRequested, legitimateInterestRequested, issues);
  checkCookieless(value, status, cookielessRequested, issues);
  checkLegitimateInterest(value, status, legitimateInterestRequested, issues);
  checkConsentStageCapture(value, status, consentStageRequested, issues);
  checkTransparency(value, status, options?.transparencyRequested === true, issues);
  if (Object.hasOwn(value, "clarityEvidence") && !(status === "observed" && isClarityEvidence(value.clarityEvidence))) {
    issues.add("observation_shape_invalid");
  }

  if (Object.hasOwn(value, "beforeChoiceConnections") &&
      (status !== "observed" || !consentStageRequested || !isPublicAuditBeforeChoiceConnectionsV1(value.beforeChoiceConnections))) {
    issues.add("observation_shape_invalid");
  }

  if (Object.hasOwn(value, "beforeChoiceStored") &&
      (status !== "observed" || !consentStageRequested || !isBeforeChoiceStored(value.beforeChoiceStored))) {
    issues.add("observation_shape_invalid");
  }

  checkList(cookies, MAX_COOKIES, "cookies", isCookie, issues);
  checkList(webStorage, MAX_STORAGE_KEYS, "web_storage", isStorageEntry, issues);
  checkList(thirdPartyRequests, MAX_THIRD_PARTY_REQUESTS, "third_party_requests", isThirdPartyRequest, issues);

  if (status === "failed" && [cookies, webStorage, thirdPartyRequests].some((list) => Array.isArray(list) && list.length > 0)) {
    issues.add("observation_failed_lists_not_empty");
  }
  return [...issues];
}

/**
 * Coherencia de la carga: en "observed" pageLoad es complete o incomplete y el recuento es un entero >= 0; en "failed"
 * ambos son null. "complete" exige cero peticiones abiertas. Un valor incoherente nunca se corrige: se rechaza.
 */
function checkPageLoad(
  status: unknown,
  pageLoad: unknown,
  pendingRequestCount: unknown,
  issues: Set<ObservationIssueCode>,
): void {
  if (status === "failed") {
    if (pageLoad !== null) issues.add("observation_page_load_invalid");
    if (pendingRequestCount !== null) issues.add("observation_pending_request_count_invalid");
    return;
  }
  if (status !== "observed") return;
  if (!PAGE_LOAD_VALUES.includes(pageLoad)) issues.add("observation_page_load_invalid");
  if (!Number.isSafeInteger(pendingRequestCount) || (pendingRequestCount as number) < 0) {
    issues.add("observation_pending_request_count_invalid");
  }
  if (pageLoad === "complete" && pendingRequestCount !== 0) issues.add("observation_page_load_inconsistent");
}

/**
 * `afterReject` solo existe en observaciones observadas y con el paso pedido. Pedido y observado exige la presencia;
 * en cualquier otro caso su presencia es un incumplimiento. El resultado se valida con forma estricta por status.
 */
function checkAfterReject(
  value: Record<string, unknown>,
  status: unknown,
  requested: boolean,
  cookielessRequested: boolean,
  legitimateInterestRequested: boolean,
  issues: Set<ObservationIssueCode>,
): void {
  const expected = requested && status === "observed";
  if (!Object.hasOwn(value, "afterReject")) {
    if (expected) issues.add("observation_after_reject_missing");
    return;
  }
  if (!expected) {
    issues.add("observation_after_reject_unexpected");
    return;
  }
  for (const issue of afterRejectIssues(value.afterReject, cookielessRequested, legitimateInterestRequested)) issues.add(issue);
}

/**
 * `legitimateInterestOptions` (F0) solo existe en observaciones observadas con la lectura pedida. Pedida y observada
 * exige la presencia; en cualquier otro caso su presencia es un incumplimiento.
 */
function checkLegitimateInterest(
  value: Record<string, unknown>,
  status: unknown,
  requested: boolean,
  issues: Set<ObservationIssueCode>,
): void {
  const expected = requested && status === "observed";
  if (!Object.hasOwn(value, "legitimateInterestOptions")) {
    if (expected) issues.add("observation_li_options_missing");
    return;
  }
  if (!expected) {
    issues.add("observation_li_options_unexpected");
    return;
  }
  for (const issue of legitimateInterestReadingIssues(value.legitimateInterestOptions)) issues.add(issue);
}

/**
 * `consentStageCapture` (T2b) solo existe en observaciones observadas. Pedida y observada exige la presencia (tarea 2).
 * Su forma y sus límites los valida el contrato de transporte. En cualquier otro estado su presencia es un incumplimiento.
 */
function checkConsentStageCapture(
  value: Record<string, unknown>,
  status: unknown,
  requested: boolean,
  issues: Set<ObservationIssueCode>,
): void {
  if (!Object.hasOwn(value, "consentStageCapture")) {
    if (requested && status === "observed") issues.add("observation_consent_stage_capture_missing");
    return;
  }
  if (status !== "observed") {
    issues.add("observation_consent_stage_capture_unexpected");
    return;
  }
  for (const issue of consentStageCaptureIssues(value.consentStageCapture)) issues.add(issue);
}

/** `transparency` solo en observaciones observadas, con la forma cerrada de core: ningún campo de más puede cruzar. */
function checkTransparency(value: Record<string, unknown>, status: unknown, requested: boolean, issues: Set<ObservationIssueCode>): void {
  if (Object.hasOwn(value, "transparencyUnmeasured") &&
      (!Object.hasOwn(value, "transparency") || !isPublicAuditV2TransparencyUnmeasuredList(value.transparencyUnmeasured))) {
    issues.add("observation_transparency_invalid");
  }
  if (!Object.hasOwn(value, "transparency")) {
    if (requested && status === "observed") issues.add("observation_transparency_invalid");
    return;
  }
  try {
    if (!requested || status !== "observed") throw new Error("unexpected");
    parsePublicAuditTransparencyMeasurementV1(value.transparency);
  } catch {
    issues.add("observation_transparency_invalid");
  }
}

/** Forma de una lectura del panel LI: `measured` con opciones cerradas, o `not_evaluable` con motivo cerrado. */
function legitimateInterestReadingIssues(value: unknown): ObservationIssueCode[] {
  if (!isRecord(value)) return ["li_options_invalid"];
  if (value.status === "not_evaluable") {
    const valid = hasExactKeys(value, ["status", "reason"]) &&
      PUBLIC_AUDIT_V2_LI_NOT_EVALUABLE_REASONS.includes(value.reason as never);
    return valid ? [] : ["li_options_invalid"];
  }
  if (value.status !== "measured" || !hasExactKeys(value, ["status", "options"])) return ["li_options_invalid"];
  const options = value.options;
  const valid = Array.isArray(options) && options.length > 0 && options.length <= PUBLIC_AUDIT_V2_LI_MAX_RAW_CONTROLS_PER_FRAME &&
    options.every((option) => isRecord(option) && hasExactKeys(option, LI_OPTION_KEYS) &&
      (option.semantics === "direct" || option.semantics === "inverted") &&
      (option.state === "active" || option.state === "inactive"));
  return valid ? [] : ["li_options_invalid"];
}

/**
 * `cookielessIdentifier` solo existe en observaciones observadas con la medición pedida. Pedida y observada exige la
 * presencia; en cualquier otro caso su presencia es un incumplimiento.
 */
function checkCookieless(
  value: Record<string, unknown>,
  status: unknown,
  requested: boolean,
  issues: Set<ObservationIssueCode>,
): void {
  const expected = requested && status === "observed";
  if (!Object.hasOwn(value, "cookielessIdentifier")) {
    if (expected) issues.add("observation_cookieless_missing");
    return;
  }
  if (!expected) {
    issues.add("observation_cookieless_unexpected");
    return;
  }
  const cookieless = cookielessIssues(value.cookielessIdentifier);
  for (const issue of cookieless) issues.add(issue);
  // La medición antes de elegir es `measured` solo con las dos pruebas completadas (la de tras rechazar solo tiene «almacenado»).
  const measured = isRecord(value.cookielessIdentifier) && value.cookielessIdentifier.status === "measured";
  if (cookieless.length === 0 && measured && (value.cookielessIdentifier as { completedProofs: unknown[] }).completedProofs.length !== 2) {
    issues.add("cookieless_status_invalid");
  }
}


function cookielessIssues(value: unknown): ObservationIssueCode[] {
  if (!isRecord(value) || !hasExactKeys(value, COOKIELESS_KEYS)) return ["cookieless_shape_invalid"];
  if (!PUBLIC_AUDIT_V2_COOKIELESS_STATUSES.includes(value.status as never)) return ["cookieless_status_invalid"];
  const completed = value.completedProofs;
  if (!isCanonicalCompletedProofs(completed)) return ["cookieless_shape_invalid"];
  // `measured` exige «almacenado» completada; un estado no medido no puede tener las dos pruebas completadas.
  if (value.status === "measured" && !completed.includes("stored")) return ["cookieless_status_invalid"];
  if (value.status !== "measured" && completed.length === PUBLIC_AUDIT_V2_COOKIELESS_COMPLETED_PROOFS.length) return ["cookieless_status_invalid"];
  const providers = value.providers;
  if (!Array.isArray(providers) || providers.length > MAX_COOKIELESS_PROVIDERS) return ["cookieless_providers_invalid"];
  // Sin medición de la bandera no hay proveedores ni pruebas completadas.
  if (value.status === "not_measured_disabled" && (providers.length > 0 || completed.length > 0)) return ["cookieless_providers_invalid"];
  if (!providers.every(isCookielessProvider) || !isStrictlyAscendingProviderIds(providers)) return ["cookieless_providers_invalid"];
  if (!providers.every((provider) => isProofCompleted(completed, provider.proof))) return ["cookieless_providers_invalid"];
  return [];
}

function isCanonicalCompletedProofs(value: unknown): value is PublicAuditV2CookielessCompletedProof[] {
  if (!Array.isArray(value)) return false;
  const canonical = PUBLIC_AUDIT_V2_COOKIELESS_COMPLETED_PROOFS.filter((proof) => value.includes(proof));
  return canonical.length === value.length && canonical.every((proof, index) => proof === value[index]);
}

/** Una prueba publicada solo acredita si está completada: `both` exige las dos. */
function isProofCompleted(completed: readonly string[], proof: string): boolean {
  if (proof === "stored") return completed.includes("stored");
  if (proof === "repeated") return completed.includes("repeated");
  return completed.includes("stored") && completed.includes("repeated");
}

function isCookielessProvider(value: unknown): value is { providerId: string; proof: PublicAuditV2CookielessProof } {
  return isRecord(value) && hasExactKeys(value, COOKIELESS_PROVIDER_KEYS) &&
    typeof value.providerId === "string" && COOKIELESS_PROVIDER_ID_PATTERN.test(value.providerId) &&
    PUBLIC_AUDIT_V2_COOKIELESS_PROOFS.includes(value.proof as never);
}

/** Orden ascendente estricto: sin duplicados y en orden fijo, para que el resultado sea determinista. */
function isStrictlyAscendingProviderIds(providers: readonly unknown[]): boolean {
  const ids = providers.map((provider) => (provider as { providerId: string }).providerId);
  return ids.every((id, index) => index === 0 || ids[index - 1]! < id);
}

function afterRejectIssues(value: unknown, cookielessRequested: boolean, legitimateInterestRequested: boolean): ObservationIssueCode[] {
  if (!isRecord(value)) return ["after_reject_shape_invalid"];
  if (!AFTER_REJECT_STATUS_VALUES.includes(value.status)) return ["after_reject_status_invalid"];
  if (value.status !== "applied") {
    if (Object.hasOwn(value, "equivalentOption")) {
      const { equivalentOption, ...rest } = value;
      const allowed = value.status === "control_not_found" || value.status === "control_ambiguous";
      return allowed && equivalentOptionIsValid(equivalentOption)
        ? afterRejectIssues(rest, cookielessRequested, legitimateInterestRequested)
        : ["after_reject_shape_invalid"];
    }
    // INCREJ: el motivo del clic (`causeCode`) solo con clic no aplicado o incierto, y solo si está en el vocabulario cerrado.
    if (Object.hasOwn(value, "causeCode")) {
      const onClick = value.status === "click_not_applied" || value.status === "click_uncertain";
      return onClick && hasExactKeys(value, ["status", "causeCode"]) && isPublicAuditV2ControlActionCause(value.causeCode)
        ? []
        : ["after_reject_shape_invalid"];
    }
    // Productores anteriores envían solo `status`. La ambigüedad (CUB2) añade `ambiguity` y solo se admite con su estado.
    if (Object.hasOwn(value, "ambiguity")) {
      const withDetail = value.status === "control_ambiguous" && hasExactKeys(value, ["status", "ambiguity"]) &&
        isPublicAuditV2RejectAmbiguityDetail(value.ambiguity);
      return withDetail ? [] : ["after_reject_shape_invalid"];
    }
    return hasExactKeys(value, AFTER_REJECT_NON_APPLIED_KEYS) ? [] : ["after_reject_shape_invalid"];
  }
  // Con la medición pedida, una lectura `applied` trae su medición tras rechazar; sin pedirla, no puede traerla.
  const keys = [
    ...(cookielessRequested ? AFTER_REJECT_COOKIELESS_KEYS : AFTER_REJECT_APPLIED_KEYS),
    ...(legitimateInterestRequested ? ["legitimateInterestOptions"] : []),
  ];
  const optional = ["clicked", ...(cookielessRequested ? ["cookielessAttemptedProviders", "cookielessBlockedProviders"] : [])]
    .filter((key) => Object.hasOwn(value, key));
  if (!hasExactKeys(value, [...keys, ...optional]) ||
      (Object.hasOwn(value, "clicked") && !isClickEvidence(value.clicked))) return ["after_reject_shape_invalid"];
  if (legitimateInterestRequested && legitimateInterestReadingIssues(value.legitimateInterestOptions).length > 0) {
    return ["li_options_invalid"];
  }
  if (cookielessRequested && (!afterRejectCookielessIssuesAreEmpty(value.cookielessIdentifier) ||
      (Object.hasOwn(value, "cookielessAttemptedProviders") &&
        !attemptedProvidersAreValid(value.cookielessAttemptedProviders)) ||
      (Object.hasOwn(value, "cookielessBlockedProviders") &&
        !attemptedProvidersAreValid(value.cookielessBlockedProviders)))) {
    return ["after_reject_cookieless_invalid"];
  }
  if (!Array.isArray(value.cookies) || !Array.isArray(value.webStorage) || !Array.isArray(value.thirdPartyRequests)) {
    return ["after_reject_shape_invalid"];
  }
  // Mismos topes y mismas reglas de forma de entrada que la observación previa, con sus propios códigos de lista.
  const issues = new Set<ObservationIssueCode>();
  if (!isIsoTimestamp(value.observedAt)) issues.add("after_reject_observed_at_invalid");
  checkList(value.cookies, MAX_COOKIES, "cookies", isCookie, issues);
  checkList(value.webStorage, MAX_STORAGE_KEYS, "web_storage", isStorageEntry, issues);
  checkList(value.thirdPartyRequests, MAX_THIRD_PARTY_REQUESTS, "third_party_requests", isThirdPartyRequest, issues);
  checkPageLoad("observed", value.pageLoad, value.pendingRequestCount, issues);
  return [...issues];
}

const EQUIVALENT_KEYS = ["kind", "buttonLabel", "layer", "exclusionsExplained", "nonNecessaryExcluded", "cmpScope", "explanationText", "outcome"] as const;

/** Opción equivalente: forma estricta, textos acotados y la lectura con las mismas reglas que tras rechazar. */
function equivalentOptionIsValid(value: unknown): boolean {
  if (!isRecord(value) || !hasExactKeys(value, EQUIVALENT_KEYS)) return false;
  const { kind, buttonLabel, layer, exclusionsExplained, explanationText, nonNecessaryExcluded, cmpScope, outcome } = value;
  if (cmpScope !== null && cmpScope !== "all_non_necessary" && cmpScope !== "includes_optional") return false;
  if (typeof nonNecessaryExcluded !== "boolean") return false;
  const text = (input: unknown, max: number): boolean => typeof input === "string" && input.length > 0 && input.length <= max;
  if (!["necessary_only", "technical_only", "functional_only"].includes(kind as string) ||
      (layer !== "first" && layer !== "second")) return false;
  if (!text(buttonLabel, 128) || (explanationText !== null && !text(explanationText, 300))) return false;
  if (exclusionsExplained !== "yes" && exclusionsExplained !== "no" && exclusionsExplained !== "undetermined") return false;
  if (!isRecord(outcome)) return false;
  if (outcome.status !== "applied") {
    return ["click_not_applied", "click_uncertain", "reading_failed"].includes(outcome.status as string) &&
      hasExactKeys(outcome, AFTER_REJECT_NON_APPLIED_KEYS);
  }
  return afterRejectIssues(outcome, false, false).length === 0;
}

/** Tras rechazar solo cabe la prueba «almacenado» (proveedor `stored`), con el estado y la coherencia de la medición. */
function isClickEvidence(value: unknown): boolean {
  return isRecord(value) && hasExactKeys(value, ["label", "mechanism", "cmp"]) &&
    (value.label === null || (typeof value.label === "string" && value.label.length > 0 && value.label.length <= 128)) &&
    ["first_layer", "second_layer", "frame"].includes(value.mechanism as string) &&
    [null, "cookiebot", "cookieyes", "onetrust"].includes(value.cmp as string | null);
}

/** Identificadores de proveedor, sin repetir y en orden, con las mismas reglas que los de la medición. */
function attemptedProvidersAreValid(value: unknown): boolean {
  if (!Array.isArray(value) || value.length === 0 || value.length > MAX_COOKIELESS_PROVIDERS) return false;
  const providers = value.map((providerId: unknown) => ({ providerId, proof: "stored" }));
  return providers.every(isCookielessProvider) && isStrictlyAscendingProviderIds(providers);
}

function afterRejectCookielessIssuesAreEmpty(value: unknown): boolean {
  if (!isRecord(value) || !hasExactKeys(value, COOKIELESS_KEYS)) return false;
  if (value.status === "not_measured_disabled" || cookielessIssues(value).length > 0) return false;
  // Tras rechazar no hay prueba «repetido»: ni pruebas completadas de ese tipo ni proveedores con esa prueba.
  if ((value.completedProofs as string[]).includes("repeated")) return false;
  return (value.providers as Array<{ proof: string }>).every((provider) => provider.proof === "stored");
}

/** La causa interna solo puede acompañar a un fallo de navegación; nunca a un resultado observado. */
function checkNavigationCause(
  value: Record<string, unknown>,
  status: unknown,
  failureCode: unknown,
  issues: Set<ObservationIssueCode>,
): void {
  if (!Object.hasOwn(value, "navigationCauseCode")) return;
  const cause = value.navigationCauseCode;
  const isSetupCause = cause === "setup_timeout";
  const pairedWithFailure = isSetupCause
    ? failureCode === SETUP_FAILURE_CODE
    : NAVIGATION_FAILURE_CODES.includes(failureCode);
  if (status !== "failed" || !NAVIGATION_CAUSE_CODES.includes(cause as never) || !pairedWithFailure) {
    issues.add("observation_navigation_cause_invalid");
  }
}

function checkList(
  value: unknown,
  max: number,
  prefix: "cookies" | "web_storage" | "third_party_requests",
  isEntry: (entry: unknown) => boolean,
  issues: Set<ObservationIssueCode>,
): void {
  if (!Array.isArray(value)) {
    issues.add("observation_shape_invalid");
    return;
  }
  if (value.length > max) issues.add(`${prefix}_limit_exceeded` as ObservationIssueCode);
  if (!value.every(isEntry)) issues.add(`${prefix}_entry_invalid` as ObservationIssueCode);
}

function isCookie(value: unknown): boolean {
  return isRecord(value) && hasExactKeys(value, COOKIE_KEYS) &&
    isNameText(value.name) && isHostname(value.domain) &&
    typeof value.secure === "boolean" && typeof value.httpOnly === "boolean" &&
    SAME_SITE_VALUES.includes(value.sameSite) && typeof value.session === "boolean" &&
    value.setBy === "unknown";
}

function isStorageEntry(value: unknown): boolean {
  return isRecord(value) && hasExactKeys(value, STORAGE_KEYS) &&
    STORAGE_KIND_VALUES.includes(value.storageKind) && isNameText(value.keyName) && isHostname(value.hostname);
}

function isThirdPartyRequest(value: unknown): boolean {
  if (!isRecord(value)) return false;
  const endpointKeys = ["documentedEndpoint", "attemptedCategories"].filter((key) => Object.hasOwn(value, key));
  return hasExactKeys(value, [...THIRD_PARTY_KEYS, ...endpointKeys]) &&
    (value.documentedEndpoint === undefined || value.documentedEndpoint === "clarity_collect") &&
    (!Object.hasOwn(value, "attemptedCategories") ||
      isPublicAuditAttemptedCategoriesV1(value.attemptedCategories, value.documentedEndpoint)) &&
    isHostname(value.hostname) && typeof value.resourceType === "string" && RESOURCE_TYPE_PATTERN.test(value.resourceType) &&
    (value.statusCode === null || (Number.isInteger(value.statusCode) && (value.statusCode as number) >= 100 && (value.statusCode as number) <= 599)) &&
    OUTCOME_VALUES.includes(value.outcome) && typeof value.hasIdentifierParam === "boolean";
}

function isHostname(value: unknown): boolean {
  return typeof value === "string" && value.length <= 253 && HOSTNAME_PATTERN.test(value);
}

function isNameText(value: unknown): boolean {
  return typeof value === "string" && NAME_PATTERN.test(value);
}

function isIsoTimestamp(value: unknown): boolean {
  if (typeof value !== "string") return false;
  const time = Date.parse(value);
  return !Number.isNaN(time) && new Date(time).toISOString() === value;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasOnlyKeys(value: Record<string, unknown>, required: readonly string[], optional: readonly string[]): boolean {
  return required.every((key) => Object.hasOwn(value, key)) &&
    Object.keys(value).every((key) => required.includes(key) || optional.includes(key));
}

function hasExactKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  return Object.keys(value).length === keys.length && keys.every((key) => Object.hasOwn(value, key));
}

/** La misma forma cerrada que se publica, con las filas aparte. */
function isBeforeChoiceStored(value: unknown): boolean {
  if (typeof value !== "object" || value === null || Object.hasOwn(value, "rows")) return false;
  const { trace, ...published } = value as Record<string, unknown>;
  if (trace !== undefined && !isStoredTrace(trace)) return false;
  try {
    parseOptionalPublishedBeforeChoiceV1({ beforeChoiceConnections: { version: 1, loads: [{ rows: [], ...published }] } });
    return true;
  } catch {
    return false;
  }
}

function isStoredTrace(value: unknown): boolean {
  if (typeof value !== "object" || value === null) return false;
  const { requestedAt, elapsedMs, names, ...rest } = value as Record<string, unknown>;
  return Object.keys(rest).length === 0 && typeof requestedAt === "string" && !Number.isNaN(Date.parse(requestedAt)) &&
    Number.isSafeInteger(elapsedMs) && Array.isArray(names) && names.length <= 20 &&
    names.every((entry: unknown) => typeof entry === "object" && entry !== null &&
      Object.values(entry).every((text) => typeof text === "string" && text.length <= 64));
}
