import { isPublicAuditV2TransparencyUnmeasuredList } from "./public-audit-v2-transparency-causes.js";
import {
  PUBLIC_AUDIT_V2_BROWSER_DIAGNOSTIC_CODES,
  type PublicAuditV2BrowserDiagnosticCode,
} from "./public-audit-v2-browser-diagnostic.js";
import { isPublicAuditV2ResponseShape, type PublicAuditV2ResponseShape } from "./public-audit-v2-browser-response-shape.js";
import {
  PUBLISHED_CONSENT_STAGE_MOTIVES_V2,
  PUBLISHED_CONSENT_STAGE_STATUSES_V2,
} from "@desarrolloseguro/core/public-audit-published-consent-stage-v2";
import { PROCESSOR_RESULT_REJECTIONS_V2 } from "./public-audit-processor-result-rejection-v2.js";
import {
  PUBLIC_AUDIT_WORKER_LOOP_DIAGNOSTIC_CODES_V2,
  PUBLIC_AUDIT_WORKER_LOOP_DIAGNOSTIC_STAGES_V2,
  type PublicAuditWorkerLoopDiagnosticV2,
} from "./public-audit-worker-loop-v2.js";

export type PublicAuditV2DiagnosticWriter = (line: string) => void;

const ALLOWED_KEYS: ReadonlySet<string> = new Set([
  "stage", "code", "jobId", "browserCodes", "responseShape", "consentStatus", "consentMotive", "consentDetail", "reportId", "transparencyCauses", "resultRejection",
]);
const RESULT_REJECTIONS: ReadonlySet<unknown> = new Set(PROCESSOR_RESULT_REJECTIONS_V2);
const BROWSER_CODES: ReadonlySet<string> = new Set(PUBLIC_AUDIT_V2_BROWSER_DIAGNOSTIC_CODES);
const BROWSER_INCOMPLETE = "public_browser_observation_incomplete";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;
const CONSENT_STATUSES: ReadonlySet<string> = new Set([...PUBLISHED_CONSENT_STAGE_STATUSES_V2, "none"]);
const CONSENT_MOTIVES: ReadonlySet<string> = new Set(PUBLISHED_CONSENT_STAGE_MOTIVES_V2);
const CONSENT_INCOMPLETE = "public_consent_stage_incomplete";
const CONSENT_DECIDED = "public_consent_stage_decided";
const REPORT_PUBLISHED = "public_report_published";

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
  const { stage, code, jobId, browserCodes, responseShape, consentStatus, consentMotive, consentDetail, reportId } = event;
  if (!isOneOf(PUBLIC_AUDIT_WORKER_LOOP_DIAGNOSTIC_STAGES_V2, stage) ||
      !isOneOf(PUBLIC_AUDIT_WORKER_LOOP_DIAGNOSTIC_CODES_V2, code)) return null;
  if (jobId !== undefined && (typeof jobId !== "string" || !UUID.test(jobId))) return null;
  if (!hasValidConsentFields(event, code)) return null;
  const { transparencyCauses } = event;
  if (code === "public_transparency_unmeasured"
    ? !isPublicAuditV2TransparencyUnmeasuredList(transparencyCauses)
    : transparencyCauses !== undefined) return null;
  const { resultRejection } = event;
  if (resultRejection !== undefined &&
      (code !== "public_processor_result_invalid" || !RESULT_REJECTIONS.has(resultRejection))) return null;
  if (code === BROWSER_INCOMPLETE || code === CONSENT_INCOMPLETE) {
    if (!isBrowserCodeList(browserCodes)) return null;
  } else if (browserCodes !== undefined) {
    return null;
  }
  // La forma solo viaja con la salida no JSON del coordinador; una forma mal formada se descarta, el evento no.
  const safeShape = responseShape !== undefined && isOwnResponseShape(responseShape, browserCodes) ? responseShape : undefined;
  return `${JSON.stringify({
    type: "public_audit_v2_diagnostic",
    stage,
    code,
    ...(jobId === undefined ? {} : { jobId }),
    ...(resultRejection === undefined ? {} : { resultRejection }),
    ...(browserCodes === undefined ? {} : { browserCodes }),
    ...(safeShape === undefined ? {} : { responseShape: safeShape }),
    ...(reportId === undefined ? {} : { reportId }),
    ...(consentStatus === undefined ? {} : { consentStatus }),
    ...(consentMotive === undefined ? {} : { consentMotive }),
    ...(consentDetail === undefined ? {} : { consentDetail }),
    ...(transparencyCauses === undefined ? {} : { transparencyCauses }),
  })}\n`;
}

/**
 * Campos de consentimiento y de informe, solo para sus códigos (spec «no aplica», sección 22.3). Un evento de decisión
 * exige estado y motivo cerrados; un informe publicado exige un UUID y un estado (`none` sin etapa, sin motivo).
 */
function hasValidConsentFields(event: Record<string, unknown>, code: string): boolean {
  const { consentStatus, consentMotive, consentDetail, reportId } = event;
  if (code === REPORT_PUBLISHED) {
    if (typeof reportId !== "string" || !UUID.test(reportId)) return false;
    if (!CONSENT_STATUSES.has(consentStatus as string)) return false;
    if (consentStatus === "none") return consentMotive === undefined && consentDetail === undefined;
    return CONSENT_MOTIVES.has(consentMotive as string) && consentDetail === undefined;
  }
  if (code === CONSENT_DECIDED) {
    if (reportId !== undefined || !(PUBLISHED_CONSENT_STAGE_STATUSES_V2 as readonly string[]).includes(consentStatus as string)) return false;
    if (!CONSENT_MOTIVES.has(consentMotive as string)) return false;
    return consentDetail === undefined || (typeof consentDetail === "string" && BROWSER_CODES.has(consentDetail));
  }
  return reportId === undefined && consentStatus === undefined && consentMotive === undefined && consentDetail === undefined;
}

function isOwnResponseShape(value: unknown, browserCodes: unknown): value is PublicAuditV2ResponseShape {
  return Array.isArray(browserCodes) && browserCodes.includes("coordinator_response_invalid") && isPublicAuditV2ResponseShape(value);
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
