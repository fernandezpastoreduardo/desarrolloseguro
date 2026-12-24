// M2: valida una línea y proyecta solo los campos permitidos (persistent-logs-dump.md §4).
// Denegación por defecto: cualquier línea que no cumpla una entrada de la allowlist se descarta con motivo.
import {
  ALLOWED_SERVICES, DIAGNOSTIC_CODES, DIAGNOSTIC_STAGES, SCAN_FAILURE_CODES, SCAN_JOB_ERROR_CODES,
  SCAN_JOB_OUTCOMES, SCAN_JOB_PROCESSING_STAGES, SCHEDULER_CATEGORIES,
} from "./allowlist.mjs";
import { normalizeTs } from "./partition.mjs";

// Material que nunca debe salir (§4, regla 6). Se busca en la línea entera, antes de proyectar.
const FORBIDDEN = ["?", "#", "@", "://", "Authorization", "Cookie", "Set-Cookie", "token", "secret", "password", "Bearer", "/home/", "/opt/", "/var/"];
const HOSTNAME = /^[a-z0-9.-]{1,253}$/u;
const PROFILE = /^[a-z0-9-]{1,64}$/u;
const JOB_ID = /^[0-9a-f-]{36}$/iu;
const TOKEN = /^[a-z][a-z0-9_]{0,63}$|^[A-Z0-9_]{1,64}$/u;
const TEXT_LINES = new Set(["scan_worker_startup_or_shutdown_failed"]);
const API_STARTUP = /^development_security_api_startup_failed category=(\S+)$/u;
const NEST_CONSTANT = /^\[Nest\] \d+\s+- .*ERROR \[PublicScanService\] (PUBLIC_SCAN_READ_FAILED|PUBLIC_SCAN_ADMISSION_FAILED)$/u;

const reject = (reason) => ({ ok: false, reason });
const accept = (record) => ({ ok: true, record });
const isSafeCount = (n) => Number.isSafeInteger(n) && n >= 0;

export function containsForbidden(raw) {
  return FORBIDDEN.some((f) => raw.includes(f));
}

/** @returns {{ok: true, record: object} | {ok: false, reason: 'invalid'|'unknown_type'|'forbidden'|'bad_value'}} */
export function redactLine(raw, service) {
  if (!ALLOWED_SERVICES.includes(service)) return reject("forbidden");
  if (containsForbidden(raw)) return reject("forbidden");
  let obj;
  try {
    obj = JSON.parse(raw);
  } catch {
    return redactText(raw.trim(), service);
  }
  if (obj === null || typeof obj !== "object" || Array.isArray(obj)) return reject("invalid");
  if (obj.event === "ds_scheduler_notification") return redactScheduler(obj);
  switch (obj.type) {
    case "scan_job_outcome": return redactOutcome(obj);
    case "scan_job_failure": return redactFailure(obj);
    case "scan_job_error": return redactError(obj);
    default: return reject("unknown_type");
  }
}

function redactText(text, service) {
  if (service === "development-security-worker" && TEXT_LINES.has(text)) return accept({ type: text });
  const startup = API_STARTUP.exec(text);
  if (startup && service === "development-security-api" && TOKEN.test(startup[1])) {
    return accept({ type: "development_security_api_startup_failed", category: startup[1] });
  }
  const nest = NEST_CONSTANT.exec(text);
  if (nest && service === "development-security-api") return accept({ type: "public_scan_failure", message: nest[1] });
  return reject("invalid");
}

function redactScheduler(obj) {
  if (!SCHEDULER_CATEGORIES.includes(obj.category)) return reject("bad_value");
  if (normalizeTs(obj.observedAt ?? "") === null) return reject("bad_value");
  if (obj.affectedCount !== undefined && (!isSafeCount(obj.affectedCount) || obj.affectedCount > 1000)) return reject("bad_value");
  return accept({
    event: "ds_scheduler_notification",
    category: obj.category,
    observedAt: obj.observedAt,
    ...(obj.affectedCount === undefined ? {} : { affectedCount: obj.affectedCount }),
  });
}

function redactOutcome(obj) {
  if (!SCAN_JOB_OUTCOMES.includes(obj.outcome) || !isSafeCount(obj.durationMs)) return reject("bad_value");
  return accept({ type: "scan_job_outcome", outcome: obj.outcome, durationMs: obj.durationMs });
}

function redactFailure(obj) {
  const d = obj.failureDiagnostic;
  if (!["retrying", "failed"].includes(obj.outcome) || !SCAN_FAILURE_CODES.includes(obj.failureCode) ||
      d === null || typeof d !== "object" || !DIAGNOSTIC_STAGES.includes(d.stage) || !DIAGNOSTIC_CODES.includes(d.code) ||
      !isSafeCount(obj.durationMs)) {
    return reject("bad_value");
  }
  return accept({
    type: "scan_job_failure",
    outcome: obj.outcome,
    failureCode: obj.failureCode,
    failureDiagnostic: { stage: d.stage, code: d.code },
    durationMs: obj.durationMs,
  });
}

function redactError(obj) {
  if (!SCAN_JOB_ERROR_CODES.includes(obj.code) || !SCAN_JOB_PROCESSING_STAGES.includes(obj.stage) || !isSafeCount(obj.durationMs)) {
    return reject("bad_value");
  }
  if (obj.hostname !== undefined && !HOSTNAME.test(obj.hostname)) return reject("bad_value");
  if (obj.profileVersion !== undefined && !PROFILE.test(obj.profileVersion)) return reject("bad_value");
  if (obj.jobId !== undefined && !JOB_ID.test(obj.jobId)) return reject("bad_value");
  let exception;
  if (obj.exception !== undefined) {
    exception = projectException(obj.exception);
    if (exception === null) return reject("bad_value");
  }
  return accept({
    type: "scan_job_error",
    code: obj.code,
    stage: obj.stage,
    ...(obj.hostname === undefined ? {} : { hostname: obj.hostname }),
    ...(obj.profileVersion === undefined ? {} : { profileVersion: obj.profileVersion }),
    ...(obj.jobId === undefined ? {} : { jobId: obj.jobId.replace(/-/gu, "").slice(0, 8) }),
    ...(exception === undefined ? {} : { exception }),
    durationMs: obj.durationMs,
  });
}

// Solo name, message y code. El stack y la causa se descartan (pueden llevar rutas locales).
function projectException(e) {
  if (e === null || typeof e !== "object") return null;
  if (typeof e.name !== "string" || e.name.length > 120) return null;
  if (typeof e.message !== "string" || e.message.length > 1201) return null;
  if (e.code !== undefined && !(typeof e.code === "string" && /^[A-Z0-9_]{1,64}$/u.test(e.code))) return null;
  return { name: e.name, message: e.message, ...(e.code === undefined ? {} : { code: e.code }) };
}
