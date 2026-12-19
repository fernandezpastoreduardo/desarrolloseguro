import {
  PUBLIC_AUDIT_V2_BROWSER_DIAGNOSTIC_CODES,
  type PublicAuditV2BrowserDiagnosticCode,
} from "./public-audit-v2-browser-diagnostic.js";
import {
  PUBLIC_AUDIT_WORKER_LOOP_DIAGNOSTIC_CODES_V2,
  PUBLIC_AUDIT_WORKER_LOOP_DIAGNOSTIC_STAGES_V2,
  type PublicAuditWorkerLoopDiagnosticV2,
} from "./public-audit-worker-loop-v2.js";

export type PublicAuditV2DiagnosticWriter = (line: string) => void;

const ALLOWED_KEYS: ReadonlySet<string> = new Set(["stage", "code", "jobId", "browserCodes"]);
const BROWSER_CODES: ReadonlySet<string> = new Set(PUBLIC_AUDIT_V2_BROWSER_DIAGNOSTIC_CODES);
const BROWSER_INCOMPLETE = "public_browser_observation_incomplete";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;

/**
 * Emits the worker loop diagnostic as one JSON line on the worker telemetry channel. Only closed codes, the job
 * identifier and, for an incomplete browser observation, closed browser codes are written. Any other field, value or
 * unknown code is dropped, so URLs, bodies, headers and user data cannot reach the log through this path.
 */
export function createJsonLinePublicAuditV2Diagnostic(
  write: PublicAuditV2DiagnosticWriter = (line) => {
    process.stdout.write(line);
  },
): (event: PublicAuditWorkerLoopDiagnosticV2) => void {
  return (event) => {
    const line = serializeSafeDiagnostic(event);
    if (line === null) return;
    try {
      write(line);
    } catch {
      // Diagnostics must not change job terminal behavior.
    }
  };
}

function serializeSafeDiagnostic(event: unknown): string | null {
  if (!isPlainRecord(event) || Object.keys(event).some((key) => !ALLOWED_KEYS.has(key))) return null;
  const { stage, code, jobId, browserCodes } = event;
  if (!isOneOf(PUBLIC_AUDIT_WORKER_LOOP_DIAGNOSTIC_STAGES_V2, stage) ||
      !isOneOf(PUBLIC_AUDIT_WORKER_LOOP_DIAGNOSTIC_CODES_V2, code)) return null;
  if (jobId !== undefined && (typeof jobId !== "string" || !UUID.test(jobId))) return null;
  if (code === BROWSER_INCOMPLETE) {
    if (!isBrowserCodeList(browserCodes)) return null;
  } else if (browserCodes !== undefined) {
    return null;
  }
  return `${JSON.stringify({
    type: "public_audit_v2_diagnostic",
    stage,
    code,
    ...(jobId === undefined ? {} : { jobId }),
    ...(browserCodes === undefined ? {} : { browserCodes }),
  })}\n`;
}

function isBrowserCodeList(value: unknown): value is PublicAuditV2BrowserDiagnosticCode[] {
  if (!Array.isArray(value) || value.length === 0 || new Set(value).size !== value.length) return false;
  return value.every((code) => typeof code === "string" && BROWSER_CODES.has(code));
}

function isOneOf<const T extends readonly string[]>(values: T, input: unknown): input is T[number] {
  return typeof input === "string" && (values as readonly string[]).includes(input);
}

function isPlainRecord(input: unknown): input is Record<string, unknown> {
  return typeof input === "object" && input !== null && !Array.isArray(input) && Object.getPrototypeOf(input) === Object.prototype;
}
