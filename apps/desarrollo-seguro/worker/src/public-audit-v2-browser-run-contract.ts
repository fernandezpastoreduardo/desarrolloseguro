import {
  parsePublicAuditAccessibilityMeasurementsV1,
  parsePublicAuditPerformanceMeasurementsV1,
  parseScanTargetUrl,
  PRIVACY_BROWSER_BUDGET,
  type PublicAuditAccessibilityMeasurementV1,
  type PublicAuditPerformanceMeasurementV1,
} from "@desarrolloseguro/core";
import type { PublicAuditV2BrowserObservation } from "./public-audit-v2-browser-observation-types.js";
import { describeNonJsonResponse, type PublicAuditV2ResponseShape } from "./public-audit-v2-browser-response-shape.js";
import { OBSERVATION_ISSUE_CODES, type ObservationIssueCode, observationIssues } from "./public-audit-v2-browser-observation-validator.js";

/**
 * Contrato entre el worker y el coordinador para una observación V2 (especificación W3).
 * Entrada: URL pública y presupuesto. La proxyUrl no forma parte del contrato: la fija el coordinador.
 * Salida: el resultado de observación serializado, con requestId de correlación.
 * Los errores solo contienen códigos cerrados; nunca textos libres, URLs ni valores de cookies.
 */
export const PUBLIC_AUDIT_V2_BROWSER_RUN_PROTOCOL_VERSION = 1;
export const PUBLIC_AUDIT_V2_BROWSER_RUN_INPUT_MAX_BYTES = 4 * 1024;
/**
 * Tope de la salida. Con 400 entradas por lista y nombres de 256 caracteres, el peor caso que admite el validador
 * mide 1 240 514 bytes (caracteres de 4 bytes en UTF-8) y 1 650 114 bytes (sustitutos aislados, escapados como
 * \uXXXX en JSON): 1 MiB no alcanzaba. Ver la prueba de tamaño del contrato.
 */
export const PUBLIC_AUDIT_V2_BROWSER_RUN_OUTPUT_MAX_BYTES = 2 * 1024 * 1024;

export type PublicAuditV2BrowserRunBudget = {
  timeoutMs: number;
  maxRequests: number;
  maxReceivedBytes: number;
};

export type PublicAuditV2BrowserRunInput = {
  protocolVersion: typeof PUBLIC_AUDIT_V2_BROWSER_RUN_PROTOCOL_VERSION;
  requestId: string;
  /** URL https pública, ya canonicalizada con `parseScanTargetUrl`. */
  targetUrl: string;
  budget: PublicAuditV2BrowserRunBudget;
  /** Pide la observación posterior al rechazo del consentimiento. Ausente equivale a false; canónico: solo aparece si es true. */
  afterReject?: true;
  /** Pide la medición sin cookies (C2a). Ausente equivale a false; canónico: solo aparece si es true. */
  cookieless?: true;
  /** Pide la lectura del panel de opciones LI antes de elegir (F0) y tras rechazar si hay `afterReject` (F1). */
  legitimateInterestOptions?: true;
  /** Pide la captura previa a elegir para la etapa de consentimiento (T2b, tarea 2). Ausente equivale a false. */
  consentStage?: true;
  /** Pide los recortes de la primera capa de una carga sin aviso. Solo con `consentStage`: el worker tiene clave. */
  visualEvidence?: true;
  /** Pide el registro de los envíos abortados a Clarity. Solo con `consentStage`: el worker tiene clave. */
  clarityEvidence?: true;
  /** Pide la medición de Transparencia antes de elegir. Ausente equivale a false. */
  transparency?: true;
  /**
   * Pide una ejecución independiente de la etapa de rendimiento: dos perfiles, cada uno en su contexto. Es excluyente con
   * el resto de peticiones (`afterReject`, `cookieless`, `legitimateInterestOptions`) y su salida no es una observación.
   */
  performance?: true;
  /**
   * Pide una ejecución independiente de la medición de accesibilidad: dos perfiles, cada uno con sus cargas. Es excluyente
   * con el resto de peticiones y su salida no es una observación ni son filas de rendimiento.
   */
  accessibility?: true;
  /** Identificador opaco del trabajo del worker (UUID). Ausente en peticiones anteriores; nunca se rellena por defecto. */
  jobId?: string;
};

export type PublicAuditV2BrowserRunOutput = {
  protocolVersion: typeof PUBLIC_AUDIT_V2_BROWSER_RUN_PROTOCOL_VERSION;
  requestId: string;
  observation: PublicAuditV2BrowserObservation;
};

/** Resultado que devuelve el coordinador por una petición V2: una observación, o las dos filas de rendimiento. */
export type PublicAuditV2BrowserRunResult =
  | PublicAuditV2BrowserObservation
  | PublicAuditPerformanceMeasurementV1[]
  | PublicAuditAccessibilityMeasurementV1[];

/** Salida de una ejecución de accesibilidad: exactamente una fila por perfil, sin observación. */
export type PublicAuditV2AccessibilityRunOutput = {
  protocolVersion: typeof PUBLIC_AUDIT_V2_BROWSER_RUN_PROTOCOL_VERSION;
  requestId: string;
  accessibilityMeasurements: PublicAuditAccessibilityMeasurementV1[];
};

/** Salida de una ejecución de rendimiento: exactamente las dos filas `performance_measurement`, sin observación. */
export type PublicAuditV2PerformanceRunOutput = {
  protocolVersion: typeof PUBLIC_AUDIT_V2_BROWSER_RUN_PROTOCOL_VERSION;
  requestId: string;
  performanceMeasurements: PublicAuditPerformanceMeasurementV1[];
};

export type PublicAuditV2BrowserRunExpectation = {
  requestId: string;
  targetUrl: string;
  /** Debe coincidir con la entrada: si es true, la observación observada debe traer `afterReject`. Por defecto false. */
  afterReject?: boolean;
  /** Debe coincidir con la entrada: si es true, la observación observada debe traer `cookielessIdentifier`. Por defecto false. */
  cookieless?: boolean;
  /** Debe coincidir con la entrada: si es true, la observación observada debe traer `legitimateInterestOptions`. Por defecto false. */
  legitimateInterestOptions?: boolean;
  /** Debe coincidir con la entrada: si es true, la observación observada debe traer `consentStageCapture`. Por defecto false. */
  consentStage?: boolean;
  visualEvidence?: boolean;
  clarityEvidence?: boolean;
  /** Debe coincidir con la entrada: si es true, la observación observada debe traer `transparency`. Por defecto false. */
  transparency?: boolean;
};

/** Códigos cerrados de incumplimiento del contrato de ejecución (además de los de observación). */
export const PUBLIC_AUDIT_V2_BROWSER_RUN_ISSUE_CODES = [
  "input_too_large",
  "job_id_invalid",
  "output_too_large",
  "json_invalid",
  "input_transparency_invalid",
  "protocol_version_invalid",
  "request_id_invalid",
  "input_shape_invalid",
  "target_url_invalid",
  "budget_shape_invalid",
  "budget_timeout_out_of_range",
  "budget_requests_out_of_range",
  "budget_bytes_out_of_range",
  "input_after_reject_invalid",
  "input_cookieless_invalid",
  "input_legitimate_interest_invalid",
  "input_performance_invalid",
  "input_consent_stage_invalid",
  "input_accessibility_invalid",
  "output_shape_invalid",
  "output_request_id_mismatch",
  "output_hostname_mismatch",
] as const;

export type PublicAuditV2BrowserRunIssueCode = (typeof PUBLIC_AUDIT_V2_BROWSER_RUN_ISSUE_CODES)[number];
export type PublicAuditV2BrowserContractIssue = PublicAuditV2BrowserRunIssueCode | ObservationIssueCode;

/** Error del contrato. El mensaje solo contiene la dirección y los códigos, nunca el contenido recibido. */
export class PublicAuditV2BrowserContractError extends Error {
  constructor(
    readonly direction: "input" | "output",
    readonly issues: readonly PublicAuditV2BrowserContractIssue[],
    /** Solo en una salida no JSON: forma segura de la respuesta (sin contenido). */
    readonly shape?: PublicAuditV2ResponseShape,
  ) {
    super(`public_audit_v2_browser_${direction}_invalid: ${issues.join(",")}`);
    this.name = "PublicAuditV2BrowserContractError";
  }
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;
const INPUT_KEYS = ["protocolVersion", "requestId", "targetUrl", "budget"] as const;
/** Campos opcionales de la entrada. Cualquier otra clave se rechaza. */
const INPUT_OPTIONAL_KEYS = ["afterReject", "cookieless", "legitimateInterestOptions", "consentStage", "visualEvidence", "clarityEvidence", "transparency", "performance", "accessibility", "jobId"] as const;
const BUDGET_KEYS = ["timeoutMs", "maxRequests", "maxReceivedBytes"] as const;
const OUTPUT_KEYS = ["protocolVersion", "requestId", "observation"] as const;
const PERFORMANCE_OUTPUT_KEYS = ["protocolVersion", "requestId", "performanceMeasurements"] as const;
const ACCESSIBILITY_OUTPUT_KEYS = ["protocolVersion", "requestId", "accessibilityMeasurements"] as const;

/** Valida una entrada de ejecución ya decodificada y devuelve su forma canónica. */
export function parsePublicAuditV2BrowserRunInput(value: unknown): PublicAuditV2BrowserRunInput {
  const issues = new Set<PublicAuditV2BrowserContractIssue>();
  if (!isRecord(value) || !hasOnlyKeys(value, INPUT_KEYS, INPUT_OPTIONAL_KEYS)) throw contractError("input", ["input_shape_invalid"]);

  if (value.protocolVersion !== PUBLIC_AUDIT_V2_BROWSER_RUN_PROTOCOL_VERSION) issues.add("protocol_version_invalid");
  if (!isUuid(value.requestId)) issues.add("request_id_invalid");
  const afterReject = parseOptionalFlag(value, "afterReject", "input_after_reject_invalid", issues);
  const cookieless = parseOptionalFlag(value, "cookieless", "input_cookieless_invalid", issues);
  const legitimateInterestOptions = parseOptionalFlag(
    value, "legitimateInterestOptions", "input_legitimate_interest_invalid", issues,
  );
  const consentStage = parseOptionalFlag(value, "consentStage", "input_consent_stage_invalid", issues);
  const visualEvidence = parseOptionalFlag(value, "visualEvidence", "input_consent_stage_invalid", issues);
  // Sin etapa de consentimiento no hay carga limpia que capturar.
  if (visualEvidence && !consentStage) issues.add("input_consent_stage_invalid");
  const clarityEvidence = parseOptionalFlag(value, "clarityEvidence", "input_consent_stage_invalid", issues);
  if (clarityEvidence && !consentStage) issues.add("input_consent_stage_invalid");
  const transparency = parseOptionalFlag(value, "transparency", "input_transparency_invalid", issues);
  const performance = parseOptionalFlag(value, "performance", "input_performance_invalid", issues);
  // jobId es opcional por compatibilidad con peticiones anteriores; si viene, debe ser un UUID (sin valor por defecto).
  const hasJobId = Object.hasOwn(value, "jobId");
  if (hasJobId && !isUuid(value.jobId)) issues.add("job_id_invalid");
  // La etapa de rendimiento es una ejecución aparte: no puede mezclarse con las lecturas del consentimiento.
  if (performance && (afterReject || cookieless || legitimateInterestOptions || consentStage || transparency)) issues.add("input_performance_invalid");
  const accessibility = parseOptionalFlag(value, "accessibility", "input_accessibility_invalid", issues);
  // La medición de accesibilidad es otra ejecución aparte: no se mezcla con rendimiento ni con las lecturas del consentimiento.
  if (accessibility && (performance || afterReject || cookieless || legitimateInterestOptions || consentStage || transparency)) {
    issues.add("input_accessibility_invalid");
  }

  let targetUrl = "";
  try {
    targetUrl = parseScanTargetUrl(value.targetUrl).targetUrl;
  } catch {
    issues.add("target_url_invalid");
  }

  const budget = parseBudget(value.budget, issues);
  if (issues.size > 0 || budget === null) throw contractError("input", [...issues]);
  return {
    protocolVersion: PUBLIC_AUDIT_V2_BROWSER_RUN_PROTOCOL_VERSION,
    requestId: value.requestId as string,
    targetUrl,
    budget,
    ...(afterReject ? { afterReject: true as const } : {}),
    ...(cookieless ? { cookieless: true as const } : {}),
    ...(legitimateInterestOptions ? { legitimateInterestOptions: true as const } : {}),
    ...(consentStage ? { consentStage: true as const } : {}),
    ...(visualEvidence ? { visualEvidence: true as const } : {}),
    ...(clarityEvidence ? { clarityEvidence: true as const } : {}),
    ...(transparency ? { transparency: true as const } : {}),
    ...(performance ? { performance: true as const } : {}),
    ...(accessibility ? { accessibility: true as const } : {}),
    ...(hasJobId ? { jobId: value.jobId as string } : {}),
  };
}

/** Ausente equivale a false; si está presente debe ser booleano. Nunca se rellena un valor distinto en silencio. */
function parseOptionalFlag(
  value: Record<string, unknown>,
  key: "afterReject" | "cookieless" | "legitimateInterestOptions" | "consentStage" | "visualEvidence" | "clarityEvidence" | "transparency" | "performance" | "accessibility",
  issue: PublicAuditV2BrowserRunIssueCode,
  issues: Set<PublicAuditV2BrowserContractIssue>,
): boolean {
  if (!Object.hasOwn(value, key)) return false;
  if (typeof value[key] === "boolean") return value[key] as boolean;
  issues.add(issue);
  return false;
}

/** Decodifica el texto de entrada (una línea JSON), acota su tamaño y valida su contenido. */
export function parsePublicAuditV2BrowserRunInputText(text: string): PublicAuditV2BrowserRunInput {
  if (Buffer.byteLength(text, "utf8") > PUBLIC_AUDIT_V2_BROWSER_RUN_INPUT_MAX_BYTES) {
    throw contractError("input", ["input_too_large"]);
  }
  return parsePublicAuditV2BrowserRunInput(decodeJson("input", text));
}

/** Serializa una entrada validada en una línea JSON terminada en salto de línea. */
export function serializePublicAuditV2BrowserRunInput(value: unknown): string {
  const input = parsePublicAuditV2BrowserRunInput(value);
  const serialized = `${JSON.stringify(input)}\n`;
  if (Buffer.byteLength(serialized, "utf8") > PUBLIC_AUDIT_V2_BROWSER_RUN_INPUT_MAX_BYTES) {
    throw contractError("input", ["input_too_large"]);
  }
  return serialized;
}

/** Valida una salida de ejecución frente a la petición que la originó (requestId y host pedido). */
export function parsePublicAuditV2BrowserRunOutput(
  value: unknown,
  expected: PublicAuditV2BrowserRunExpectation,
): PublicAuditV2BrowserRunOutput {
  const issues = new Set<PublicAuditV2BrowserContractIssue>();
  if (!isRecord(value) || !hasExactKeys(value, OUTPUT_KEYS)) throw contractError("output", ["output_shape_invalid"]);

  if (value.protocolVersion !== PUBLIC_AUDIT_V2_BROWSER_RUN_PROTOCOL_VERSION) issues.add("protocol_version_invalid");
  if (!isUuid(value.requestId)) issues.add("request_id_invalid");
  else if (value.requestId !== expected.requestId) issues.add("output_request_id_mismatch");

  const afterRejectRequested = expected.afterReject === true;
  const cookielessRequested = expected.cookieless === true;
  const legitimateInterestRequested = expected.legitimateInterestOptions === true;
  const consentStageRequested = expected.consentStage === true;
  for (const issue of observationIssues(value.observation, {
    afterRejectRequested, cookielessRequested, legitimateInterestRequested, consentStageRequested,
    transparencyRequested: expected.transparency === true,
  })) {
    issues.add(issue);
  }
  // Una imagen no pedida no se acepta: sin clave no debe salir ninguna del ejecutor.
  const capture = issues.size === 0 ? (value.observation as PublicAuditV2BrowserObservation).consentStageCapture : undefined;
  if (expected.visualEvidence !== true && capture !== undefined && "visualEvidence" in capture) {
    issues.add("observation_consent_stage_capture_unexpected");
  }
  if (issues.size === 0 && expected.clarityEvidence !== true &&
      Object.hasOwn(value.observation as object, "clarityEvidence")) {
    issues.add("observation_consent_stage_capture_unexpected");
  }
  if (issues.size === 0 && (value.observation as PublicAuditV2BrowserObservation).requestedHostname !== hostnameOf(expected.targetUrl)) {
    issues.add("output_hostname_mismatch");
  }
  if (issues.size > 0) throw contractError("output", [...issues]);
  return {
    protocolVersion: PUBLIC_AUDIT_V2_BROWSER_RUN_PROTOCOL_VERSION,
    requestId: value.requestId as string,
    observation: value.observation as PublicAuditV2BrowserObservation,
  };
}

/** Decodifica la salida recibida del coordinador, acota su tamaño y la valida frente a la petición. */
export function parsePublicAuditV2BrowserRunOutputText(
  text: string,
  expected: PublicAuditV2BrowserRunExpectation,
): PublicAuditV2BrowserRunOutput {
  if (Buffer.byteLength(text, "utf8") > PUBLIC_AUDIT_V2_BROWSER_RUN_OUTPUT_MAX_BYTES) {
    throw contractError("output", ["output_too_large"]);
  }
  return parsePublicAuditV2BrowserRunOutput(decodeJson("output", text), expected);
}

/** Serializa una salida validada en JSON, comprobando que cabe en el máximo del contrato. */
export function serializePublicAuditV2BrowserRunOutput(
  value: unknown,
  expected: PublicAuditV2BrowserRunExpectation,
): string {
  const output = parsePublicAuditV2BrowserRunOutput(value, expected);
  const serialized = `${JSON.stringify(output)}\n`;
  if (Buffer.byteLength(serialized, "utf8") > PUBLIC_AUDIT_V2_BROWSER_RUN_OUTPUT_MAX_BYTES) {
    throw contractError("output", ["output_too_large"]);
  }
  return serialized;
}

/**
 * Valida la salida de una ejecución de rendimiento: exactamente las dos filas del contrato de P7 y el requestId de la
 * petición. Las filas se validan con el parser de core (forma, perfiles, límites y estados); `evidenceRef` debe ser UUID.
 */
export function parsePublicAuditV2PerformanceRunOutput(
  value: unknown,
  expected: { requestId: string },
): PublicAuditV2PerformanceRunOutput {
  if (!isRecord(value) || !hasExactKeys(value, PERFORMANCE_OUTPUT_KEYS)) throw contractError("output", ["output_shape_invalid"]);
  const issues = new Set<PublicAuditV2BrowserContractIssue>();
  if (value.protocolVersion !== PUBLIC_AUDIT_V2_BROWSER_RUN_PROTOCOL_VERSION) issues.add("protocol_version_invalid");
  if (!isUuid(value.requestId)) issues.add("request_id_invalid");
  else if (value.requestId !== expected.requestId) issues.add("output_request_id_mismatch");
  if (issues.size > 0) throw contractError("output", [...issues]);
  let rows: PublicAuditPerformanceMeasurementV1[];
  try {
    rows = parsePublicAuditPerformanceMeasurementsV1(value.performanceMeasurements);
  } catch {
    throw contractError("output", ["output_shape_invalid"]);
  }
  return {
    protocolVersion: PUBLIC_AUDIT_V2_BROWSER_RUN_PROTOCOL_VERSION,
    requestId: value.requestId as string,
    performanceMeasurements: rows,
  };
}

/**
 * Valida la salida de una ejecución de accesibilidad: exactamente una fila por perfil (core) y el requestId de la petición.
 * Cualquier otra forma, como una observación, es `output_shape_invalid`.
 */
export function parsePublicAuditV2AccessibilityRunOutput(
  value: unknown,
  expected: { requestId: string },
): PublicAuditV2AccessibilityRunOutput {
  if (!isRecord(value) || !hasExactKeys(value, ACCESSIBILITY_OUTPUT_KEYS)) throw contractError("output", ["output_shape_invalid"]);
  const issues = new Set<PublicAuditV2BrowserContractIssue>();
  if (value.protocolVersion !== PUBLIC_AUDIT_V2_BROWSER_RUN_PROTOCOL_VERSION) issues.add("protocol_version_invalid");
  if (!isUuid(value.requestId)) issues.add("request_id_invalid");
  else if (value.requestId !== expected.requestId) issues.add("output_request_id_mismatch");
  if (issues.size > 0) throw contractError("output", [...issues]);
  let rows: PublicAuditAccessibilityMeasurementV1[];
  try {
    rows = parsePublicAuditAccessibilityMeasurementsV1(value.accessibilityMeasurements);
  } catch {
    throw contractError("output", ["output_shape_invalid"]);
  }
  return {
    protocolVersion: PUBLIC_AUDIT_V2_BROWSER_RUN_PROTOCOL_VERSION,
    requestId: value.requestId as string,
    accessibilityMeasurements: rows,
  };
}

/** Decodifica la salida de accesibilidad recibida del coordinador, con el mismo tope de tamaño que las demás. */
export function parsePublicAuditV2AccessibilityRunOutputText(
  text: string,
  expected: { requestId: string },
): PublicAuditV2AccessibilityRunOutput {
  if (Buffer.byteLength(text, "utf8") > PUBLIC_AUDIT_V2_BROWSER_RUN_OUTPUT_MAX_BYTES) {
    throw contractError("output", ["output_too_large"]);
  }
  return parsePublicAuditV2AccessibilityRunOutput(decodeJson("output", text), expected);
}

/** Serializa una salida de accesibilidad validada en una línea JSON. */
export function serializePublicAuditV2AccessibilityRunOutput(
  value: unknown,
  expected: { requestId: string },
): string {
  const output = parsePublicAuditV2AccessibilityRunOutput(value, expected);
  const serialized = `${JSON.stringify(output)}\n`;
  if (Buffer.byteLength(serialized, "utf8") > PUBLIC_AUDIT_V2_BROWSER_RUN_OUTPUT_MAX_BYTES) {
    throw contractError("output", ["output_too_large"]);
  }
  return serialized;
}

/** Decodifica la salida de rendimiento recibida del coordinador, con el mismo tope de tamaño que una observación. */
export function parsePublicAuditV2PerformanceRunOutputText(
  text: string,
  expected: { requestId: string },
): PublicAuditV2PerformanceRunOutput {
  if (Buffer.byteLength(text, "utf8") > PUBLIC_AUDIT_V2_BROWSER_RUN_OUTPUT_MAX_BYTES) {
    throw contractError("output", ["output_too_large"]);
  }
  return parsePublicAuditV2PerformanceRunOutput(decodeJson("output", text), expected);
}

/** Serializa una salida de rendimiento validada en una línea JSON. */
export function serializePublicAuditV2PerformanceRunOutput(
  value: unknown,
  expected: { requestId: string },
): string {
  const output = parsePublicAuditV2PerformanceRunOutput(value, expected);
  const serialized = `${JSON.stringify(output)}\n`;
  if (Buffer.byteLength(serialized, "utf8") > PUBLIC_AUDIT_V2_BROWSER_RUN_OUTPUT_MAX_BYTES) {
    throw contractError("output", ["output_too_large"]);
  }
  return serialized;
}

function parseBudget(value: unknown, issues: Set<PublicAuditV2BrowserContractIssue>): PublicAuditV2BrowserRunBudget | null {
  if (!isRecord(value) || !hasExactKeys(value, BUDGET_KEYS)) {
    issues.add("budget_shape_invalid");
    return null;
  }
  const { timeoutMs, maxRequests, maxReceivedBytes } = value;
  const timeoutValid = isBoundedInteger(timeoutMs, PRIVACY_BROWSER_BUDGET.durationMs);
  const requestsValid = isBoundedInteger(maxRequests, PRIVACY_BROWSER_BUDGET.requests);
  const bytesValid = isBoundedInteger(maxReceivedBytes, PRIVACY_BROWSER_BUDGET.receivedBytes);
  if (!timeoutValid) issues.add("budget_timeout_out_of_range");
  if (!requestsValid) issues.add("budget_requests_out_of_range");
  if (!bytesValid) issues.add("budget_bytes_out_of_range");
  if (!timeoutValid || !requestsValid || !bytesValid) return null;
  return { timeoutMs: timeoutMs as number, maxRequests: maxRequests as number, maxReceivedBytes: maxReceivedBytes as number };
}

/** Un entero seguro entre 1 y el máximo de V1: V2 nunca puede pedir más presupuesto que V1. */
function isBoundedInteger(value: unknown, max: number): boolean {
  return Number.isSafeInteger(value) && (value as number) >= 1 && (value as number) <= max;
}

function isUuid(value: unknown): boolean {
  return typeof value === "string" && UUID_PATTERN.test(value);
}

function hostnameOf(targetUrl: string): string {
  return parseScanTargetUrl(targetUrl).hostname;
}

function decodeJson(direction: "input" | "output", text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    if (direction === "output") throw contractError(direction, ["json_invalid"], describeNonJsonResponse(text));
    throw contractError(direction, ["json_invalid"]);
  }
}

function contractError(
  direction: "input" | "output",
  issues: readonly PublicAuditV2BrowserContractIssue[],
  shape?: PublicAuditV2ResponseShape,
): PublicAuditV2BrowserContractError {
  return new PublicAuditV2BrowserContractError(direction, issues, shape);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasExactKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  return Object.keys(value).length === keys.length && keys.every((key) => Object.hasOwn(value, key));
}

function hasOnlyKeys(value: Record<string, unknown>, required: readonly string[], optional: readonly string[]): boolean {
  return required.every((key) => Object.hasOwn(value, key)) &&
    Object.keys(value).every((key) => required.includes(key) || optional.includes(key));
}

/**
 * Códigos cerrados de fallo de ejecución (W4). Los emite el entrypoint V2 y el coordinador en lugar de una salida.
 * Incluyen todos los códigos de contrato y de observación de entrada/salida, más los propios del proceso.
 */
export const PUBLIC_AUDIT_V2_BROWSER_RUN_FAILURE_CODES = [
  ...PUBLIC_AUDIT_V2_BROWSER_RUN_ISSUE_CODES,
  ...OBSERVATION_ISSUE_CODES,
  "proxy_missing",
  "proxy_invalid",
  "budget_unsupported",
  "after_reject_unsupported",
  "after_reject_disabled",
  "cookieless_disabled",
  "runtime_failed",
  "browser_run_failed",
  "proxy_stats_unavailable",
  "proxy_budget_exceeded",
  "cleanup_failed",
  "chromium_target_closed",
  "chromium_timeout",
  "chromium_network_error",
] as const;

export type PublicAuditV2BrowserRunFailureCode = (typeof PUBLIC_AUDIT_V2_BROWSER_RUN_FAILURE_CODES)[number];

const FAILURE_CODE_SET: ReadonlySet<string> = new Set(PUBLIC_AUDIT_V2_BROWSER_RUN_FAILURE_CODES);
const MAX_FAILURE_CODES = 16;

/** Fallo de ejecución con códigos cerrados; nunca contiene textos libres. */
export class PublicAuditV2BrowserRunFailedError extends Error {
  constructor(readonly codes: readonly PublicAuditV2BrowserRunFailureCode[]) {
    super(`public_audit_v2_browser_run_failed: ${codes.join(",")}`);
    this.name = "PublicAuditV2BrowserRunFailedError";
  }
}

/** Línea de fallo emitida por el entrypoint: `{"protocolVersion":1,"failure":{"codes":[...]}}`. */
export function serializePublicAuditV2BrowserRunFailure(codes: readonly PublicAuditV2BrowserRunFailureCode[]): string {
  return `${JSON.stringify({ protocolVersion: PUBLIC_AUDIT_V2_BROWSER_RUN_PROTOCOL_VERSION, failure: { codes: [...codes] } })}\n`;
}

/**
 * Devuelve los códigos si el texto es una línea de fallo válida; null si el texto no tiene forma de fallo.
 * Una línea de fallo con códigos desconocidos también devuelve null: no se acepta como fallo ni como salida.
 */
export function readPublicAuditV2BrowserRunFailureText(text: string): PublicAuditV2BrowserRunFailureCode[] | null {
  let value: unknown;
  try {
    value = JSON.parse(text) as unknown;
  } catch {
    return null;
  }
  if (!isRecord(value) || !hasExactKeys(value, ["protocolVersion", "failure"]) || value.protocolVersion !== PUBLIC_AUDIT_V2_BROWSER_RUN_PROTOCOL_VERSION) return null;
  const failure = value.failure;
  if (!isRecord(failure) || !hasExactKeys(failure, ["codes"]) || !Array.isArray(failure.codes)) return null;
  const codes = failure.codes as unknown[];
  if (codes.length === 0 || codes.length > MAX_FAILURE_CODES) return null;
  if (!codes.every((code): code is PublicAuditV2BrowserRunFailureCode => typeof code === "string" && FAILURE_CODE_SET.has(code))) return null;
  return codes as PublicAuditV2BrowserRunFailureCode[];
}
