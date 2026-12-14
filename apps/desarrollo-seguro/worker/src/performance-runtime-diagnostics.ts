import type { PerformanceDiagnosticField } from "./performance-browser-observer.js";

type RuntimeErrorClass = "timeout" | "target_closed" | "protocol" | "type" | "other";
type MobileResultShape = {
  performanceCategoryPresent: boolean;
  performanceScorePresent: boolean;
  auditsObjectPresent: boolean;
  requiredAuditsPresent: readonly string[];
  runtimeErrorPresent: boolean;
};

export type PerformanceRuntimeDiagnostic =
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
