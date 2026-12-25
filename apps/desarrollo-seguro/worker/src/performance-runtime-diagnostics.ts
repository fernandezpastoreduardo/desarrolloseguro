import type { PerformanceDiagnosticField } from "./performance-browser-observer.js";
import type { PerformanceBudgetProfile } from "./public-audit-v2-performance-budget-types.js";
import type {
  PerformanceBudgetExhaustedDimension,
  PerformanceCollectorFailureCode,
  PerformanceErrorClass,
} from "./public-audit-v2-performance-collector-types.js";
import type { PerformanceCaptureIssue } from "./public-audit-v2-performance-collector-capture.js";
import type { PerformanceMetricKey } from "./public-audit-v2-performance-collector-types.js";
import type { PerformanceStageDiagnosticCode } from "./public-audit-v2-performance-stage-types.js";

type RuntimeErrorClass = "timeout" | "target_closed" | "protocol" | "type" | "other";
type MobileResultShape = {
  performanceCategoryPresent: boolean;
  performanceScorePresent: boolean;
  auditsObjectPresent: boolean;
  requiredAuditsPresent: readonly string[];
  runtimeErrorPresent: boolean;
};

type ProfileLineCode = Exclude<PerformanceStageDiagnosticCode, "measured">;

/** Línea de un perfil de rendimiento V2 fallido o parcial. Solo códigos cerrados y cifras: sin dominio, URL ni valores. */
export type PublicAuditV2PerformanceProfileLine = {
  type: "public_audit_v2_performance_profile";
  profile: PerformanceBudgetProfile;
  code: ProfileLineCode;
  failureCode: PerformanceCollectorFailureCode | null;
  errorClass: PerformanceErrorClass | null;
  budgetDimension: PerformanceBudgetExhaustedDimension | null;
  /** Motivo cerrado de una captura mal formada (`capture_malformed`). */
  captureIssue: PerformanceCaptureIssue | null;
  /** Métricas que faltaban (`incomplete_metrics`). */
  missingMetrics: readonly PerformanceMetricKey[];
  /** Consumo del perfil (cifras, sin contenido). `null` si no se conoce. */
  requests: number | null;
  receivedBytes: number | null;
  elapsedMs: number | null;
  limitMs: number;
};

export type PerformanceRuntimeDiagnostic =
  | PublicAuditV2PerformanceProfileLine
  | { type: "lighthouse_mobile_runtime_error"; stage: "launch_browser" | "configure_page" | "run_lighthouse" | "read_result"; errorClass: RuntimeErrorClass }
  | { type: "performance_desktop_runtime_error"; stage: "create_context" | "configure_page" | "enable_network" | "navigate" | "wait_network_idle" | "settle" | "read_metrics" | "score_metrics"; errorClass: RuntimeErrorClass }
  | { type: "lighthouse_mobile_result_incomplete"; missingMetrics: readonly PerformanceDiagnosticField[]; resultShape: MobileResultShape };

const METRIC_FIELDS: readonly PerformanceDiagnosticField[] = [
  "fcpMs", "speedIndexMs", "lcpMs", "cls", "tbtMs", "ttfbMs", "transferBytes", "score",
];
const REQUIRED_AUDITS = [
  "first-contentful-paint", "speed-index", "largest-contentful-paint", "cumulative-layout-shift",
  "total-blocking-time", "total-byte-weight", "metrics",
] as const;

// Los `Record` obligan a que estas listas sigan a sus tipos.
const PROFILE_LINE_CODES: Record<ProfileLineCode, true> = {
  partial_time_limit: true, budget_exhausted: true, collector_failed: true, score_unavailable: true,
  budget_input_invalid: true, collector_threw: true, run_failed: true,
};
const PROFILE_FAILURE_CODES: Record<PerformanceCollectorFailureCode, true> = {
  invalid_target: true, session_open_failed: true, throttling_failed: true, navigation_failed: true, time_limit: true,
  capture_failed: true, capture_malformed: true, byte_count_failed: true, incomplete_metrics: true, context_close_failed: true,
};
const PROFILE_CAPTURE_ISSUES: Record<PerformanceCaptureIssue, true> = {
  capture_not_object: true, observer_unsupported: true, entry_list_malformed: true, navigation_entry_count: true,
  entry_field_malformed: true,
};
const PROFILE_METRIC_KEYS: Record<PerformanceMetricKey, true> = {
  fcpMs: true, lcpMs: true, tbtMs: true, cls: true, ttfbMs: true, transferBytes: true,
};
const PROFILE_BUDGET_DIMENSIONS: Record<PerformanceBudgetExhaustedDimension, true> = {
  requests: true, receivedBytes: true, stage_requests: true, stage_bytes: true,
};

/** Extracts only exact, allowlisted diagnostic records from Docker stderr. */
export function parsePerformanceRuntimeDiagnostics(stderr: string): PerformanceRuntimeDiagnostic[] {
  const events: PerformanceRuntimeDiagnostic[] = [];
  for (const line of stderr.split(/\r?\n/u)) {
    if (!line.startsWith("{") || line.length > 2_048) continue;
    let value: unknown;
    try { value = JSON.parse(line) as unknown; } catch { continue; }
    const event = parseEvent(value);
    if (event) events.push(event);
  }
  return events;
}

function parseEvent(value: unknown): PerformanceRuntimeDiagnostic | null {
  if (!isRecord(value) || typeof value.type !== "string") return null;
  if (value.type === "public_audit_v2_performance_profile") return isProfileLine(value) ? value : null;
  if (value.type === "lighthouse_mobile_runtime_error" &&
      hasExactKeys(value, ["type", "stage", "errorClass"]) &&
      oneOf(value.stage, ["launch_browser", "configure_page", "run_lighthouse", "read_result"]) &&
      isErrorClass(value.errorClass)) {
    return { type: value.type, stage: value.stage, errorClass: value.errorClass };
  }
  if (value.type === "performance_desktop_runtime_error" &&
      hasExactKeys(value, ["type", "stage", "errorClass"]) &&
      oneOf(value.stage, ["create_context", "configure_page", "enable_network", "navigate", "wait_network_idle", "settle", "read_metrics", "score_metrics"]) &&
      isErrorClass(value.errorClass)) {
    return { type: value.type, stage: value.stage, errorClass: value.errorClass };
  }
  if (value.type === "lighthouse_mobile_result_incomplete" &&
      hasExactKeys(value, ["type", "missingMetrics", "resultShape"]) &&
      Array.isArray(value.missingMetrics) && value.missingMetrics.every((field) => METRIC_FIELDS.includes(field as PerformanceDiagnosticField)) &&
      isMobileResultShape(value.resultShape)) {
    return {
      type: value.type,
      missingMetrics: value.missingMetrics as PerformanceDiagnosticField[],
      resultShape: value.resultShape,
    };
  }
  return null;
}

function isProfileLine(value: Record<string, unknown>): value is PublicAuditV2PerformanceProfileLine {
  return hasExactKeys(value, [
    "type", "profile", "code", "failureCode", "errorClass", "budgetDimension", "captureIssue", "missingMetrics",
    "requests", "receivedBytes", "elapsedMs", "limitMs",
  ]) &&
    oneOf(value.profile, ["mobile", "desktop"]) &&
    isKeyOf(value.code, PROFILE_LINE_CODES) &&
    (value.failureCode === null || isKeyOf(value.failureCode, PROFILE_FAILURE_CODES)) &&
    (value.errorClass === null || oneOf(value.errorClass, ["timeout", "target_closed", "other"])) &&
    (value.budgetDimension === null || isKeyOf(value.budgetDimension, PROFILE_BUDGET_DIMENSIONS)) &&
    (value.captureIssue === null || isKeyOf(value.captureIssue, PROFILE_CAPTURE_ISSUES)) &&
    Array.isArray(value.missingMetrics) && value.missingMetrics.every((key) => isKeyOf(key, PROFILE_METRIC_KEYS)) &&
    (value.requests === null || isCount(value.requests)) && (value.receivedBytes === null || isCount(value.receivedBytes)) &&
    (value.elapsedMs === null || isCount(value.elapsedMs)) && isCount(value.limitMs);
}

function isKeyOf(value: unknown, record: Record<string, true>): boolean {
  return typeof value === "string" && Object.hasOwn(record, value);
}

function isCount(value: unknown): boolean {
  return Number.isSafeInteger(value) && (value as number) >= 0;
}

function isMobileResultShape(value: unknown): value is MobileResultShape {
  if (!isRecord(value) || !hasExactKeys(value, [
    "performanceCategoryPresent", "performanceScorePresent", "auditsObjectPresent", "requiredAuditsPresent", "runtimeErrorPresent",
  ])) return false;
  return typeof value.performanceCategoryPresent === "boolean" && typeof value.performanceScorePresent === "boolean" &&
    typeof value.auditsObjectPresent === "boolean" && typeof value.runtimeErrorPresent === "boolean" &&
    Array.isArray(value.requiredAuditsPresent) && value.requiredAuditsPresent.every((audit) => REQUIRED_AUDITS.includes(audit as typeof REQUIRED_AUDITS[number]));
}

function isErrorClass(value: unknown): value is RuntimeErrorClass {
  return oneOf(value, ["timeout", "target_closed", "protocol", "type", "other"]);
}

function oneOf<T extends string>(value: unknown, options: readonly T[]): value is T {
  return typeof value === "string" && options.includes(value as T);
}

function hasExactKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  return Object.keys(value).length === keys.length && keys.every((key) => Object.hasOwn(value, key));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
