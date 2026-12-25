import { PUBLIC_AUDIT_V2_BROWSER_RUN_ISSUE_CODES } from "./public-audit-v2-browser-run-contract.js";

/**
 * Evento por petición V2 del coordinador (spec `public-audit-v2-coordinator-request-identity.md`, sección 2). Solo
 * números, identificadores y códigos cerrados: nunca texto de la respuesta, URLs, comandos ni argumentos.
 */
/** Tipo de petición, solo para repartir el tiempo por etapa. Vocabulario cerrado. */
export const COORDINATOR_REQUEST_KINDS = ["observe", "after_reject", "cookieless", "consent_stage", "performance", "accessibility"] as const;
export type CoordinatorRequestKind = (typeof COORDINATOR_REQUEST_KINDS)[number];

export type PublicAuditV2CoordinatorRequestEvent = {
  type: "public_audit_v2_coordinator_request";
  requestId: string;
  jobId?: string;
  kind?: CoordinatorRequestKind;
  exitCode: number | null;
  networkSetupMs: number;
  browserRunMs: number;
  cleanupMs: number;
  stdoutBytes: number;
  stderrBytes: number;
  maxBytes: number;
  parseCode: string;
  outcome: "observed" | "failed";
};

export type PublicAuditV2CoordinatorRequestWriter = (event: PublicAuditV2CoordinatorRequestEvent) => void;

const EVENT_KEYS = [
  "type", "requestId", "exitCode", "networkSetupMs", "browserRunMs", "cleanupMs",
  "stdoutBytes", "stderrBytes", "maxBytes", "parseCode", "outcome",
] as const;
const OPTIONAL_KEYS = ["jobId", "kind"] as const;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;
const MAX_DURATION_MS = 3_600_000;
const PARSE_CODES: ReadonlySet<string> = new Set(["ok", "run_failure", "runtime_error", ...PUBLIC_AUDIT_V2_BROWSER_RUN_ISSUE_CODES]);

/** Una línea JSON con los campos cerrados, o `null` si algún campo está fuera de vocabulario o de rango. */
export function serializePublicAuditV2CoordinatorRequestEvent(event: unknown): string | null {
  if (!isPlainRecord(event)) return null;
  const allowed = new Set<string>([...EVENT_KEYS, ...OPTIONAL_KEYS]);
  if (Object.keys(event).some((key) => !allowed.has(key))) return null;
  if (!EVENT_KEYS.every((key) => Object.hasOwn(event, key))) return null;
  if (event.type !== "public_audit_v2_coordinator_request") return null;
  if (!isUuid(event.requestId)) return null;
  if (Object.hasOwn(event, "jobId") && !isUuid(event.jobId)) return null;
  const exitCodeValid = event.exitCode === null || (Number.isSafeInteger(event.exitCode) && (event.exitCode as number) >= 0 && (event.exitCode as number) <= 255);
  if (!exitCodeValid) return null;
  if (!isCount(event.networkSetupMs, MAX_DURATION_MS) || !isCount(event.browserRunMs, MAX_DURATION_MS) || !isCount(event.cleanupMs, MAX_DURATION_MS)) return null;
  if (!isCount(event.stdoutBytes, Number.MAX_SAFE_INTEGER) || !isCount(event.stderrBytes, Number.MAX_SAFE_INTEGER)) return null;
  if (!isCount(event.maxBytes, Number.MAX_SAFE_INTEGER) || (event.maxBytes as number) < 1) return null;
  if (typeof event.parseCode !== "string" || !PARSE_CODES.has(event.parseCode)) return null;
  if (event.outcome !== "observed" && event.outcome !== "failed") return null;
  if (Object.hasOwn(event, "kind") && !(COORDINATOR_REQUEST_KINDS as readonly unknown[]).includes(event.kind)) return null;
  const jobId = Object.hasOwn(event, "jobId") ? { jobId: event.jobId } : {};
  const kind = Object.hasOwn(event, "kind") ? { kind: event.kind } : {};
  return `${JSON.stringify({
    type: event.type,
    requestId: event.requestId,
    ...jobId,
    ...kind,
    exitCode: event.exitCode,
    networkSetupMs: event.networkSetupMs,
    browserRunMs: event.browserRunMs,
    cleanupMs: event.cleanupMs,
    stdoutBytes: event.stdoutBytes,
    stderrBytes: event.stderrBytes,
    maxBytes: event.maxBytes,
    parseCode: event.parseCode,
    outcome: event.outcome,
  })}\n`;
}

/** Escritor por defecto: una línea por petición en stderr. Nunca lanza hacia la ruta de la petición. */
export function createPublicAuditV2CoordinatorRequestWriter(
  write: (line: string) => void = (line) => process.stderr.write(line),
): PublicAuditV2CoordinatorRequestWriter {
  return (event) => {
    const line = serializePublicAuditV2CoordinatorRequestEvent(event);
    if (line === null) return;
    try {
      write(line);
    } catch {
      // El diagnóstico no cambia el resultado de la petición.
    }
  };
}

function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_PATTERN.test(value);
}

function isCount(value: unknown, max: number): boolean {
  return Number.isSafeInteger(value) && (value as number) >= 0 && (value as number) <= max;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
