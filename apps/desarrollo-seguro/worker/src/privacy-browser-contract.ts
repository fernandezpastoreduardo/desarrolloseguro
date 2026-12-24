import type { PrivacyBrowserObservation } from "./privacy-browser-observer.js";
import type { LighthouseRuntimeFailure, PerformanceDiagnosticCode, PerformanceDiagnosticField } from "./performance-browser-observer.js";
import { DIDOMI_SIGNAL_COOKIE_NAMES, DIDOMI_SIGNAL_KINDS } from "./privacy-didomi-detection.js";
import { TRACKER_QUERY_PARAM_NAMES, isTrackerQueryParamName } from "./privacy-tracker-query-params.js";

export const PRIVACY_BROWSER_MAX_RESPONSE_BYTES = 1024 * 1024;

/** Validates the bounded browser-process response before either assessor reads it. */
export function parsePrivacyBrowserObservation(
  value: unknown,
  expected: { requestId: string; hostname: string },
): PrivacyBrowserObservation {
  if (isRecord(value) && value.code === "privacy_browser_output_too_large") {
    throw new Error("executor_response_too_large");
  }
  if (!isRecord(value) || value.protocolVersion !== 1 || value.requestId !== expected.requestId ||
      value.hostname !== expected.hostname || !["complete", "partial", "unknown"].includes(String(value.status)) ||
      !isFlow(value.initial) || !isFlow(value.accept) || !isFlow(value.reject) ||
      value.informationNoticeAcknowledgement !== undefined && !isFlow(value.informationNoticeAcknowledgement) ||
      !Array.isArray(value.vendorControls) || !Array.isArray(value.thirdPartyRequestHosts) ||
      !hasValidControlCounters(value) ||
      (value.performance !== undefined && !isPerformance(value.performance))) {
    throw new Error("executor_response_invalid");
  }
  return value as unknown as PrivacyBrowserObservation;
}

/**
 * Spec public-audit-v2-observation-counters: `bannerDetected` y `candidatesEvaluated` son obligatorios, coinciden con la
 * carga inicial y son coherentes entre sí. Sin valores por defecto: cualquier discrepancia rechaza la observación.
 */
function hasValidControlCounters(value: Record<string, unknown>): boolean {
  if (value.bannerDetected !== null && typeof value.bannerDetected !== "boolean") return false;
  if (!isCount(value.candidatesEvaluated)) return false;
  const initial = value.initial as Record<string, unknown>;
  if (value.bannerDetected !== initial.consentPromptDetected || value.candidatesEvaluated !== initial.rejectCandidatesEvaluated) return false;
  if ((value.bannerDetected === null) !== (value.candidatesEvaluated === null)) return false;
  return value.bannerDetected !== false || value.candidatesEvaluated === 0;
}

/** Recuento de candidatos: `null` (no leído) o entero seguro mayor o igual que 0. */
function isCount(value: unknown): boolean {
  return value === null || Number.isSafeInteger(value) && (value as number) >= 0;
}

function isPerformance(value: unknown): boolean {
  if (!isRecord(value) || Object.keys(value).length !== 1 || !Array.isArray(value.profiles) || value.profiles.length !== 2) return false;
  return value.profiles.every((profile, index) => {
    const baseKeys = ["profile", "status", "fcpMs", "speedIndexMs", "lcpMs", "cls", "tbtMs", "ttfbMs", "transferBytes", "score"];
    if (!isRecord(profile) || Object.keys(profile).some((key) => !baseKeys.includes(key) && key !== "diagnostic") ||
        baseKeys.some((key) => !Object.hasOwn(profile, key)) ||
        profile.profile !== (index === 0 ? "mobile" : "desktop") ||
        (profile.status !== "complete" && profile.status !== "unknown")) return false;
    if (profile.diagnostic !== undefined && !isPerformanceDiagnostic(profile.diagnostic)) return false;
    const keys = ["fcpMs", "speedIndexMs", "lcpMs", "cls", "tbtMs", "ttfbMs", "transferBytes", "score"];
    if (keys.some((key) => profile[key] !== null &&
        (typeof profile[key] !== "number" || !Number.isFinite(profile[key]) || (profile[key] as number) < 0))) return false;
    if (profile.cls !== null && (profile.cls as number) > 1) return false;
    if (profile.score !== null && (profile.score as number) > 100) return false;
    return profile.status !== "complete" || keys.filter((key) => index === 0 || key !== "speedIndexMs")
      .every((key) => typeof profile[key] === "number");
  });
}

function isPerformanceDiagnostic(value: unknown): value is {
  code: PerformanceDiagnosticCode;
  missingMetrics?: readonly PerformanceDiagnosticField[];
  runtimeFailure?: LighthouseRuntimeFailure;
} {
  const codes: readonly PerformanceDiagnosticCode[] = ["observation_budget_exhausted", "observation_stopped_early",
    "request_budget_exceeded", "required_measurement_missing", "browser_timeout", "browser_observation_error"];
  const fields: readonly PerformanceDiagnosticField[] = ["fcpMs", "speedIndexMs", "lcpMs", "cls", "tbtMs", "ttfbMs", "transferBytes", "score"];
  if (!isRecord(value) || !codes.includes(value.code as PerformanceDiagnosticCode) ||
      Object.keys(value).some((key) => key !== "code" && key !== "missingMetrics" && key !== "runtimeFailure")) return false;
  if (value.missingMetrics !== undefined && (!Array.isArray(value.missingMetrics) ||
      !value.missingMetrics.every((field) => fields.includes(field as PerformanceDiagnosticField)))) return false;
  if (value.runtimeFailure === undefined) return true;
  if (!isRecord(value.runtimeFailure) || Object.keys(value.runtimeFailure).length !== 2) return false;
  const stages: readonly LighthouseRuntimeFailure["stage"][] = ["launch_browser", "configure_page", "run_lighthouse", "read_result"];
  const errorClasses: readonly LighthouseRuntimeFailure["errorClass"][] = ["timeout", "target_closed", "protocol", "type", "other"];
  return stages.includes(value.runtimeFailure.stage as LighthouseRuntimeFailure["stage"]) &&
    errorClasses.includes(value.runtimeFailure.errorClass as LighthouseRuntimeFailure["errorClass"]);
}

function isFlow(value: unknown): boolean {
  if (!isRecord(value) || !isRecord(value.phaseEvidence) || !Array.isArray(value.phaseEvidence.networkRequests) ||
      !Array.isArray(value.cookiesAfterChoice) || !Array.isArray(value.storageKeysAfterChoice) ||
      !Array.isArray(value.signalHostsAfterChoice) || !Array.isArray(value.completedHostsAfterChoice) ||
      !isCount(value.rejectCandidatesEvaluated) ||
      !value.phaseEvidence.networkRequests.every(isNetworkRequestMetadata) ||
      value.withdrawal !== undefined && !isWithdrawal(value.withdrawal) ||
      value.didomi !== undefined && !isDidomiObservation(value.didomi)) return false;
  const { beforeChoice, afterChoice, afterReload } = value.phaseEvidence;
  return [beforeChoice, afterChoice, afterReload].every((snapshot) => snapshot === null ||
    isRecord(snapshot) && Array.isArray(snapshot.cookies) && Array.isArray(snapshot.storageKeys));
}

const DIDOMI_KEYS = ["captureStatus", "detection", "sdkOrigin", "sdkRequests", "cookiesCreatedAfterInit", "didomiDcs"] as const;
const DIDOMI_DETECTION_KEYS = ["status", "distinctSignalKinds", "reason"] as const;
const DIDOMI_EVIDENCE_RECORD_KEYS = ["url", "initiator", "responseStatus", "configPresent", "capturedAt"] as const;

// Forma exacta de initial.didomi (privacy-didomi-browser-capture.ts). Sin claves extra ni valores fuera de catálogo.
function isDidomiObservation(value: unknown): boolean {
  if (!isRecord(value) || Object.keys(value).some((key) => !(DIDOMI_KEYS as readonly string[]).includes(key)) ||
      DIDOMI_KEYS.some((key) => !Object.hasOwn(value, key))) return false;
  const { captureStatus, detection, sdkOrigin, sdkRequests, cookiesCreatedAfterInit, didomiDcs } = value;
  return ["complete", "failed"].includes(String(captureStatus)) &&
    (detection === null || isDidomiDetection(detection)) &&
    (sdkOrigin === null || ["didomi_host", "first_party_custom_domain", "other", "unknown"].includes(String(sdkOrigin))) &&
    Array.isArray(sdkRequests) && sdkRequests.every(isDidomiEvidenceEntry) &&
    Array.isArray(cookiesCreatedAfterInit) &&
    cookiesCreatedAfterInit.every((name) => (DIDOMI_SIGNAL_COOKIE_NAMES as readonly unknown[]).includes(name)) &&
    (didomiDcs === null || ["technical_consent_management", "not_automatically_exempt", "undetermined"].includes(String(didomiDcs)));
}

function isDidomiDetection(value: unknown): boolean {
  return isRecord(value) && Object.keys(value).every((key) => (DIDOMI_DETECTION_KEYS as readonly string[]).includes(key)) &&
    ["detected", "indeterminate", "not_detected"].includes(String(value.status)) &&
    Array.isArray(value.distinctSignalKinds) && value.distinctSignalKinds.every((kind) => (DIDOMI_SIGNAL_KINDS as readonly unknown[]).includes(kind)) &&
    (value.reason === undefined || value.reason === "mixed_sessions");
}

function isDidomiEvidenceEntry(value: unknown): boolean {
  if (!isRecord(value)) return false;
  if (value.ok === false) {
    return Object.keys(value).every((key) => key === "ok" || key === "code") && typeof value.code === "string";
  }
  if (value.ok !== true || Object.keys(value).some((key) => key !== "ok" && key !== "record") || !isRecord(value.record)) return false;
  const record = value.record;
  return Object.keys(record).length === DIDOMI_EVIDENCE_RECORD_KEYS.length &&
    DIDOMI_EVIDENCE_RECORD_KEYS.every((key) => Object.hasOwn(record, key)) &&
    isSanitizedHttpUrl(record.url) && isSanitizedHttpUrl(record.initiator) &&
    Number.isInteger(record.responseStatus) && (record.responseStatus as number) >= 100 && (record.responseStatus as number) <= 599 &&
    typeof record.configPresent === "boolean" && typeof record.capturedAt === "string";
}

// Solo http(s) y origen + ruta exactos: cualquier query, fragmento o credencial hace la URL inválida.
function isSanitizedHttpUrl(value: unknown): boolean {
  if (typeof value !== "string") return false;
  try {
    const parsed = new URL(value);
    return (parsed.protocol === "http:" || parsed.protocol === "https:") && value === `${parsed.origin}${parsed.pathname}`;
  } catch {
    return false;
  }
}

function isWithdrawal(value: unknown): boolean {
  const reasonCodes = ["withdrawal_persisted", "withdrawal_control_missing", "unknown_toggle", "toggle_limit_exceeded",
    "unsafe_save_control", "withdrawal_not_persisted", "withdrawal_observation_failed", "no_consent_to_withdraw"];
  if (!isRecord(value) || Object.keys(value).some((key) => !["status", "reasonCode", "actionsToWithdraw", "withdrawalPersistedAfterReload", "phaseEvidence"].includes(key)) ||
      !["evaluated", "unknown", "not_applicable"].includes(String(value.status)) || !reasonCodes.includes(String(value.reasonCode)) ||
      (value.actionsToWithdraw !== null && (!Number.isSafeInteger(value.actionsToWithdraw) || (value.actionsToWithdraw as number) < 0)) ||
      (value.withdrawalPersistedAfterReload !== null && typeof value.withdrawalPersistedAfterReload !== "boolean") ||
      !isRecord(value.phaseEvidence) || Object.keys(value.phaseEvidence).some((key) => !["beforeWithdrawal", "choiceActionAtMs", "afterWithdrawal", "reloadStartedAtMs", "afterReload"].includes(key))) return false;
  const phases = value.phaseEvidence;
  if (["beforeWithdrawal", "afterWithdrawal", "afterReload"].some((key) => phases[key] !== null &&
      (!isRecord(phases[key]) || !Array.isArray(phases[key].cookies) || !Array.isArray(phases[key].storageKeys)))) return false;
  if (["choiceActionAtMs", "reloadStartedAtMs"].some((key) => phases[key] !== null &&
      (!Number.isSafeInteger(phases[key]) || (phases[key] as number) < 0))) return false;
  if (value.status === "evaluated") return value.reasonCode === "withdrawal_persisted" && value.withdrawalPersistedAfterReload === true;
  if (value.status === "not_applicable") return value.reasonCode === "no_consent_to_withdraw" && value.withdrawalPersistedAfterReload === null;
  return value.withdrawalPersistedAfterReload === null;
}

function isNetworkRequestMetadata(value: unknown): boolean {
  if (!isRecord(value)) return false;
  const requestContentType = value.requestContentType;
  const requestContentLength = value.requestDeclaredContentLength;
  const contentType = value.responseContentType;
  const contentLength = value.responseContentLength;
  const redirectedFromHostname = value.redirectedFromHostname;
  const redirectHostname = value.redirectToHostname;
  if (requestContentType !== undefined && requestContentType !== null &&
      (typeof requestContentType !== "string" || !/^[a-z0-9!#$&^_.+-]+\/[a-z0-9!#$&^_.+-]+$/u.test(requestContentType))) return false;
  if (requestContentLength !== undefined && requestContentLength !== null &&
      (typeof requestContentLength !== "number" || !Number.isSafeInteger(requestContentLength) || requestContentLength < 0)) return false;
  if (contentType !== undefined && contentType !== null &&
      (typeof contentType !== "string" || !/^[a-z0-9!#$&^_.+-]+\/[a-z0-9!#$&^_.+-]+$/u.test(contentType))) return false;
  if (contentLength !== undefined && contentLength !== null &&
      (typeof contentLength !== "number" || !Number.isSafeInteger(contentLength) || contentLength < 0)) return false;
  if (redirectedFromHostname !== undefined && redirectedFromHostname !== null && !isSafeHostname(redirectedFromHostname)) return false;
  if (redirectHostname !== undefined && redirectHostname !== null && !isSafeHostname(redirectHostname)) return false;
  if (value.trackerQueryParams !== undefined && !isTrackerQueryParamList(value.trackerQueryParams)) return false;
  return true;
}

// Labels as the browser's URL parser emits them: underscores stay allowed (WHATWG accepts them) and
// bracketed IPv6 literals are left to the URL parser. Only the empty-label and hyphen-edge defects are new here.
const DNS_LABEL_PATTERN = /^[a-z0-9_](?:[a-z0-9_-]{0,61}[a-z0-9_])?$/iu;
/** Solo nombres de la lista blanca, sin duplicados, como array; los valores nunca se transportan. */
function isTrackerQueryParamList(value: unknown): boolean {
  if (!Array.isArray(value) || value.length > TRACKER_QUERY_PARAM_NAMES.length) return false;
  return value.every(isTrackerQueryParamName) && new Set(value).size === value.length;
}

function isSafeHostname(value: unknown): boolean {
  if (typeof value !== "string" || value.length < 1 || value.length > 253) return false;
  if (!hasWellFormedLabels(value)) return false;
  try {
    const parsed = new URL(`https://${value}`);
    return parsed.hostname.toLowerCase() === value.toLowerCase() && !parsed.username && !parsed.password;
  } catch {
    return false;
  }
}

function hasWellFormedLabels(value: string): boolean {
  if (/^\[.*\]$/u.test(value)) return true;
  const name = value.endsWith(".") ? value.slice(0, -1) : value;
  return name.split(".").every((label) => DNS_LABEL_PATTERN.test(label));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
