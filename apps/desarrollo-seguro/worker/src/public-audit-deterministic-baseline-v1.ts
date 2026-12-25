import { normalizeHostname } from "@desarrolloseguro/core";
import {
  MAX_TRANSPORT_BYTES_PER_SCAN,
  MAX_TRANSPORT_REQUESTS_PER_SCAN,
} from "./transport-v1-executor-protocol.js";
import {
  createTransportV1NetworkObserver,
  type TransportV1NetworkObserverDependencies,
} from "./transport-v1-network-observer.js";
import type {
  TransportV1Evidence,
  TransportV1ObservationSource,
  TransportV1ProbeResult,
} from "./transport-v1-executor.js";
import { HEADERS_PRESENCE_EVIDENCE_KEYS, HEADERS_RESPONSE_HOSTNAME_KEY, HEADERS_RESPONSE_STATUS_KEY } from "./transport-v1-headers-response-origin.js";
import { safeTransportErrorCode, type PinnedTransportErrorCode } from "./pinned-transport-error.js";

export const PUBLIC_AUDIT_DETERMINISTIC_BASELINE_VERSION_V1 =
  "public-audit-deterministic-baseline-v1" as const;

export type PublicAuditDeterministicControlIdV1 =
  | "DS-DNS-01"
  | "DS-TLS-01"
  | "DS-HTTP-01"
  | "DS-HDR-01";

export type PublicAuditDeterministicControlStatusV1 = "observed" | "unknown" | "failed";

export type PublicAuditDeterministicRedirectV1 = {
  requestedHostname: string;
  finalHostname: string;
  statusCode: number | null;
  fromHostname: string | null;
  toHostname: string | null;
  canonicalHostname: string | null;
};

export type PublicAuditDeterministicEvidenceV1 = {
  addressClass?: "public" | "reserved";
  aRecordCount?: number;
  aaaaRecordCount?: number;
  certificateValid?: boolean;
  hostnameMatches?: boolean;
  /** Solo cuando la sonda de versiones TLS se ejecutó: true = el handshake con TLS 1.0 se completó. */
  tls10Accepted?: boolean;
  /** Solo cuando la sonda de versiones TLS se ejecutó: true = el handshake con TLS 1.1 se completó. */
  tls11Accepted?: boolean;
  protocol?: "TLSv1.2" | "TLSv1.3";
  statusCode?: number;
  redirectedToHttps?: boolean;
  /** Solo con `redirectedToHttps`: código de la primera respuesta por http:// (la redirección). */
  upgradeStatusCode?: number;
  finalScheme?: "http" | "https";
  redirect?: PublicAuditDeterministicRedirectV1;
  hsts?: boolean;
  nosniff?: boolean;
  frameProtection?: boolean;
  referrerPolicy?: boolean;
  csp?: boolean;
  /** Solo DS-HDR-01: host y estado de la respuesta HTTPS final de la que salieron las cabeceras. */
  headersResponseHostname?: string;
  headersResponseStatusCode?: number;
  /** Solo DS-HDR-01: presencia de HSTS, Referrer-Policy y CSP en esa misma respuesta, y nombres de directivas CSP. */
  headersHstsPresent?: boolean;
  headersReferrerPolicyPresent?: boolean;
  headersCspPresent?: boolean;
  headersCspDirectives?: string;
};

export type PublicAuditDeterministicControlObservationV1 = {
  controlId: PublicAuditDeterministicControlIdV1;
  status: PublicAuditDeterministicControlStatusV1;
  evidence: PublicAuditDeterministicEvidenceV1;
  causeCode: PinnedTransportErrorCode | "required_evidence_missing" | "observer_result_invalid" | "analysis_budget_exceeded" | "transport_metrics_unavailable" | null;
  missingFields: string[];
};

export type PublicAuditDeterministicBaselineV1 = {
  policyVersion: typeof PUBLIC_AUDIT_DETERMINISTIC_BASELINE_VERSION_V1;
  hostname: string;
  observations: PublicAuditDeterministicControlObservationV1[];
  budget: {
    requestsCount: number | null;
    bytesCount: number | null;
    causeCode: "analysis_budget_exceeded" | "observer_result_invalid" | "transport_metrics_unavailable" | "request_aborted" | null;
  };
  coverage: {
    complete: boolean;
    controls: Array<{
      controlId: PublicAuditDeterministicControlIdV1;
      status: PublicAuditDeterministicControlStatusV1;
      causeCode: PublicAuditDeterministicControlObservationV1["causeCode"];
    }>;
  };
};

export type PublicAuditDeterministicBaselineDependenciesV1 = {
  source?: TransportV1ObservationSource;
  observer?: TransportV1NetworkObserverDependencies;
};

type ProbeField = keyof TransportV1Evidence;
type ControlDefinition = {
  controlId: PublicAuditDeterministicControlIdV1;
  allowedFields: ReadonlySet<ProbeField>;
  requiredFields: readonly ProbeField[];
  observe: (source: TransportV1ObservationSource, hostname: string, signal: AbortSignal) => Promise<TransportV1ProbeResult>;
};

const CONTROL_DEFINITIONS: readonly ControlDefinition[] = [
  {
    controlId: "DS-DNS-01",
    allowedFields: new Set(["addressClass", "aRecordCount", "aaaaRecordCount"]),
    requiredFields: ["addressClass", "aRecordCount", "aaaaRecordCount"],
    observe: (source, hostname, signal) => source.observeDns(hostname, signal),
  },
  {
    controlId: "DS-TLS-01",
    // tls10Accepted/tls11Accepted are optional: present only when the transport-v1 version probe ran.
    allowedFields: new Set(["certificateValid", "hostnameMatches", "protocol", "tls10Accepted", "tls11Accepted"]),
    requiredFields: ["certificateValid", "hostnameMatches", "protocol"],
    observe: (source, hostname, signal) => source.observeTls(hostname, signal, "/"),
  },
  {
    controlId: "DS-HTTP-01",
    allowedFields: new Set([
      "statusCode", "redirectedToHttps", "upgradeStatusCode", "finalScheme", "requestedHostname", "finalHostname",
      "redirectStatusCode", "redirectFromHostname", "redirectToHostname", "canonicalHostname",
    ]),
    requiredFields: ["statusCode", "redirectedToHttps", "finalScheme"],
    observe: (source, hostname, signal) => source.observeHttp(hostname, "GET", signal, "/"),
  },
  {
    controlId: "DS-HDR-01",
    allowedFields: new Set(["finalScheme", "hsts", "nosniff", "frameProtection", "referrerPolicy", "csp", HEADERS_RESPONSE_HOSTNAME_KEY, HEADERS_RESPONSE_STATUS_KEY, ...Object.values(HEADERS_PRESENCE_EVIDENCE_KEYS)]),
    requiredFields: ["finalScheme", "hsts", "nosniff", "frameProtection", "referrerPolicy", "csp"],
    observe: (source, hostname, signal) => source.observeHeaders(hostname, signal, "/"),
  },
];

const TRANSPORT_ERROR_CODES = new Set<PinnedTransportErrorCode>([
  "dns_resolution_failed", "connection_failed", "broker_failed", "request_aborted", "request_timeout",
  "response_size_limit_exceeded", "https_request_failed", "http_request_failed", "invalid_http_response",
  "redirect_limit_exceeded", "redirect_origin_not_allowlisted", "redirect_path_not_allowlisted",
  "tls_certificate_invalid", "tls_handshake_failed", "transport_failed",
]);

/** Projects the existing deterministic transport checks into a safe baseline; it does not score or call Luna. */
export function createPublicAuditDeterministicBaselineV1(
  dependencies: PublicAuditDeterministicBaselineDependenciesV1 = {},
): {
  execute(hostnameInput: unknown, signal: AbortSignal): Promise<PublicAuditDeterministicBaselineV1>;
} {
  const source = dependencies.source ?? createTransportV1NetworkObserver(dependencies.observer);
  if (!isObservationSource(source)) throw new Error("public_audit_deterministic_baseline_source_invalid");

  return {
    async execute(hostnameInput, signal) {
      const hostname = normalizeHostname(hostnameInput);
      if (!isAbortSignal(signal)) throw new Error("public_audit_deterministic_baseline_signal_invalid");

      const observations: Array<PublicAuditDeterministicControlObservationV1 | undefined> = Array(CONTROL_DEFINITIONS.length).fill(undefined);
      const probeController = new AbortController();
      const abortProbes = () => probeController.abort();
      signal.addEventListener("abort", abortProbes, { once: true });
      let totalRequests = 0;
      let totalBytes = 0;
      let budgetCauseCode: PublicAuditDeterministicBaselineV1["budget"]["causeCode"] = null;
      let stopCauseCode: "analysis_budget_exceeded" | "observer_result_invalid" | "transport_metrics_unavailable" | "request_aborted" | null = null;

      try {
        for (let batchStart = 0; batchStart < CONTROL_DEFINITIONS.length; batchStart += 2) {
          if (totalRequests >= MAX_TRANSPORT_REQUESTS_PER_SCAN || totalBytes >= MAX_TRANSPORT_BYTES_PER_SCAN) {
            budgetCauseCode = "analysis_budget_exceeded";
            stopCauseCode = "analysis_budget_exceeded";
            probeController.abort();
            for (let index = batchStart; index < CONTROL_DEFINITIONS.length; index += 1) {
              observations[index] = unavailable(CONTROL_DEFINITIONS[index].controlId, "analysis_budget_exceeded");
            }
            break;
          }
          const batch = CONTROL_DEFINITIONS.slice(batchStart, batchStart + 2);
          const pendingResults = batch.map(async (definition) => {
            if (signal.aborted) return { kind: "aborted" as const, definition };
            try {
              const result: unknown = await definition.observe(source, hostname, probeController.signal);
              return { kind: "result" as const, definition, result };
            } catch (error) {
              return { kind: "error" as const, definition, error };
            }
          });

          for (const [batchIndex, pendingResult] of pendingResults.entries()) {
            const result = await pendingResult;
            const observationIndex = batchStart + batchIndex;
            if (stopCauseCode !== null) {
              observations[observationIndex] = unavailable(result.definition.controlId, stopCauseCode);
              continue;
            }
            if (signal.aborted) {
              observations[observationIndex] = unavailable(result.definition.controlId, "request_aborted");
              budgetCauseCode = "request_aborted";
              stopCauseCode = "request_aborted";
              probeController.abort();
              continue;
            }
            if (result.kind === "aborted") {
              observations[observationIndex] = unavailable(result.definition.controlId, "request_aborted");
              budgetCauseCode = "request_aborted";
              stopCauseCode = "request_aborted";
              probeController.abort();
              continue;
            }
            if (result.kind === "error") {
              observations[observationIndex] = unavailable(result.definition.controlId, safeTransportErrorCode(result.error, "transport_failed"));
              budgetCauseCode = "transport_metrics_unavailable";
              stopCauseCode = "transport_metrics_unavailable";
              probeController.abort();
              continue;
            }
            if (!isValidProbeResult(result.result)) {
              observations[observationIndex] = invalid(result.definition.controlId);
              budgetCauseCode = "observer_result_invalid";
              stopCauseCode = "observer_result_invalid";
              probeController.abort();
              continue;
            }

            const nextRequests = totalRequests + result.result.requestsCount;
            const nextBytes = totalBytes + result.result.bytesCount;
            if (nextRequests > MAX_TRANSPORT_REQUESTS_PER_SCAN || nextBytes > MAX_TRANSPORT_BYTES_PER_SCAN) {
              observations[observationIndex] = unavailable(result.definition.controlId, "analysis_budget_exceeded");
              budgetCauseCode = "analysis_budget_exceeded";
              stopCauseCode = "analysis_budget_exceeded";
              probeController.abort();
              continue;
            }
            totalRequests = nextRequests;
            totalBytes = nextBytes;
            observations[observationIndex] = projectProbe(result.definition, hostname, result.result);
          }

          if (stopCauseCode !== null || signal.aborted) {
            if (signal.aborted && stopCauseCode === null) {
              budgetCauseCode = "request_aborted";
              stopCauseCode = "request_aborted";
            }
            const stoppedCause = stopCauseCode ?? "request_aborted";
            probeController.abort();
            for (let index = batchStart + batch.length; index < CONTROL_DEFINITIONS.length; index += 1) {
              observations[index] = unavailable(CONTROL_DEFINITIONS[index].controlId, stoppedCause);
            }
            break;
          }
        }
      } finally {
        signal.removeEventListener("abort", abortProbes);
      }

      const completeObservations = observations.map((observation, index) => observation ?? unavailable(CONTROL_DEFINITIONS[index].controlId, "request_aborted"));

      return {
        policyVersion: PUBLIC_AUDIT_DETERMINISTIC_BASELINE_VERSION_V1,
        hostname,
        observations: completeObservations,
        budget: {
          requestsCount: budgetCauseCode === null ? totalRequests : null,
          bytesCount: budgetCauseCode === null ? totalBytes : null,
          causeCode: budgetCauseCode,
        },
        coverage: {
          complete: budgetCauseCode === null && completeObservations.every(({ status }) => status === "observed"),
          controls: completeObservations.map(({ controlId, status, causeCode }) => ({ controlId, status, causeCode })),
        },
      };
    },
  };
}

function projectProbe(
  definition: ControlDefinition,
  hostname: string,
  input: unknown,
): PublicAuditDeterministicControlObservationV1 {
  if (!isValidProbeResult(input)) return invalid(definition.controlId);
  const projected: Record<string, unknown> = {};
  for (const [field, value] of Object.entries(input.evidence)) {
    if (!definition.allowedFields.has(field as ProbeField)) continue;
    if (!isAllowedValue(field, value)) return invalid(definition.controlId);
    projected[field] = value;
  }

  const redirect = projectRedirect(projected, hostname);
  if (redirect === INVALID_REDIRECT) return invalid(definition.controlId);
  for (const key of ["requestedHostname", "finalHostname", "redirectStatusCode", "redirectFromHostname", "redirectToHostname", "canonicalHostname"]) {
    delete projected[key];
  }
  if (redirect) projected.redirect = redirect;

  const evidence = projected as PublicAuditDeterministicEvidenceV1;
  const missingFields = definition.requiredFields.filter((field) => !hasRequiredField(definition.controlId, evidence, field));
  const observerError = input.errorCode;
  const validObserverError = observerError === undefined ? null : observerError;
  if (validObserverError !== null) {
    return observation(definition.controlId, "unknown", evidence, validObserverError, missingFields);
  }
  if (missingFields.length > 0) {
    return observation(definition.controlId, "unknown", evidence, "required_evidence_missing", missingFields);
  }
  return observation(definition.controlId, "observed", evidence, null, []);
}

const INVALID_REDIRECT = Symbol("invalid_redirect");

function projectRedirect(
  evidence: Record<string, unknown>,
  requestedHostname: string,
): PublicAuditDeterministicRedirectV1 | undefined | typeof INVALID_REDIRECT {
  const fields = ["requestedHostname", "finalHostname", "redirectStatusCode", "redirectFromHostname", "redirectToHostname", "canonicalHostname"];
  const present = fields.filter((field) => Object.hasOwn(evidence, field));
  if (present.length === 0) return undefined;
  if (!Object.hasOwn(evidence, "requestedHostname") || !Object.hasOwn(evidence, "finalHostname")) return INVALID_REDIRECT;

  const requested = safeHostname(evidence.requestedHostname);
  const final = safeHostname(evidence.finalHostname);
  if (!requested || !final || requested !== requestedHostname) return INVALID_REDIRECT;

  const statusValue = evidence.redirectStatusCode;
  const fromValue = evidence.redirectFromHostname;
  const toValue = evidence.redirectToHostname;
  const canonicalValue = evidence.canonicalHostname;
  const statusCode = statusValue === undefined || statusValue === null
    ? null
    : isHttpStatus(statusValue) ? statusValue : INVALID_REDIRECT;
  if (statusCode === INVALID_REDIRECT) return INVALID_REDIRECT;
  const fromHostname = fromValue === undefined || fromValue === null ? null : safeHostname(fromValue);
  const toHostname = toValue === undefined || toValue === null ? null : safeHostname(toValue);
  const canonicalHostname = canonicalValue === undefined || canonicalValue === null ? null : safeHostname(canonicalValue);
  if ((fromValue !== undefined && fromValue !== null && !fromHostname) ||
      (toValue !== undefined && toValue !== null && !toHostname) ||
      (canonicalValue !== undefined && canonicalValue !== null && !canonicalHostname) ||
      (fromHostname === null) !== (toHostname === null) ||
      (statusCode !== null) !== (fromHostname !== null) ||
      fromHostname !== null && fromHostname !== requestedHostname ||
      toHostname !== null && toHostname !== final ||
      canonicalHostname !== null && canonicalHostname !== final) return INVALID_REDIRECT;

  return {
    requestedHostname: requested,
    finalHostname: final,
    statusCode,
    fromHostname,
    toHostname,
    canonicalHostname,
  };
}

function hasRequiredField(
  controlId: PublicAuditDeterministicControlIdV1,
  evidence: PublicAuditDeterministicEvidenceV1,
  field: ProbeField,
): boolean {
  if (controlId === "DS-HTTP-01" && field === "finalScheme") return evidence.finalScheme === "http" || evidence.finalScheme === "https";
  if (controlId === "DS-HDR-01" && field === "finalScheme") return evidence.finalScheme === "https";
  return Object.hasOwn(evidence, field);
}

function isAllowedValue(field: string, value: unknown): boolean {
  if (["certificateValid", "hostnameMatches", "redirectedToHttps", "hsts", "nosniff", "frameProtection", "referrerPolicy", "csp", "tls10Accepted", "tls11Accepted"].includes(field)) return typeof value === "boolean";
  if (["aRecordCount", "aaaaRecordCount"].includes(field)) return Number.isSafeInteger(value) && typeof value === "number" && value >= 0 && value <= 32;
  if (field === "statusCode" || field === "upgradeStatusCode" || field === HEADERS_RESPONSE_STATUS_KEY) return isHttpStatus(value);
  if (field === HEADERS_RESPONSE_HOSTNAME_KEY) return safeHostname(value) !== null;
  if (field === HEADERS_PRESENCE_EVIDENCE_KEYS.cspDirectives) return typeof value === "string" && value.length <= 512;
  if (field === HEADERS_PRESENCE_EVIDENCE_KEYS.hstsPresent || field === HEADERS_PRESENCE_EVIDENCE_KEYS.referrerPolicyPresent ||
      field === HEADERS_PRESENCE_EVIDENCE_KEYS.cspPresent) return typeof value === "boolean";
  if (field === "redirectStatusCode") return value === null || isHttpStatus(value);
  if (field === "addressClass") return value === "public" || value === "reserved";
  if (field === "protocol") return value === "TLSv1.2" || value === "TLSv1.3";
  if (field === "finalScheme") return value === "http" || value === "https";
  if (["requestedHostname", "finalHostname", "redirectFromHostname", "redirectToHostname", "canonicalHostname"].includes(field)) {
    return value === null || safeHostname(value) !== null;
  }
  return false;
}

function isValidProbeResult(value: unknown): value is TransportV1ProbeResult {
  if (!isRecord(value) || !isRecord(value.evidence) || !isValidCount(value.requestsCount, MAX_TRANSPORT_REQUESTS_PER_SCAN) ||
      !isValidCount(value.bytesCount, MAX_TRANSPORT_BYTES_PER_SCAN) ||
      value.errorCode !== undefined && (typeof value.errorCode !== "string" || !TRANSPORT_ERROR_CODES.has(value.errorCode as PinnedTransportErrorCode))) return false;
  return Object.values(value.evidence).every((item) => typeof item === "boolean" || typeof item === "number" || typeof item === "string" || item === null);
}

function observation(
  controlId: PublicAuditDeterministicControlIdV1,
  status: PublicAuditDeterministicControlStatusV1,
  evidence: PublicAuditDeterministicEvidenceV1,
  causeCode: PublicAuditDeterministicControlObservationV1["causeCode"],
  missingFields: string[],
): PublicAuditDeterministicControlObservationV1 {
  return { controlId, status, evidence, causeCode, missingFields };
}

function unavailable(
  controlId: PublicAuditDeterministicControlIdV1,
  causeCode: NonNullable<PublicAuditDeterministicControlObservationV1["causeCode"]>,
): PublicAuditDeterministicControlObservationV1 {
  return { controlId, status: "unknown", evidence: {}, causeCode, missingFields: [] };
}

function invalid(
  controlId: PublicAuditDeterministicControlIdV1,
): PublicAuditDeterministicControlObservationV1 {
  return { controlId, status: "failed", evidence: {}, causeCode: "observer_result_invalid", missingFields: [] };
}

function isObservationSource(value: unknown): value is TransportV1ObservationSource {
  return isRecord(value) && value.sourceKind === "network" &&
    ["observeDns", "observeTls", "observeHttp", "observeHeaders"].every((method) => typeof value[method] === "function");
}

function isAbortSignal(value: unknown): value is AbortSignal {
  return typeof value === "object" && value !== null && typeof (value as AbortSignal).aborted === "boolean" &&
    typeof (value as AbortSignal).addEventListener === "function" && typeof (value as AbortSignal).removeEventListener === "function";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value) && Object.getPrototypeOf(value) === Object.prototype;
}

function isValidCount(value: unknown, maximum: number): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 && value <= maximum;
}

function isHttpStatus(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 100 && value <= 599;
}

function safeHostname(value: unknown): string | null {
  try {
    if (typeof value !== "string") return null;
    const normalized = normalizeHostname(value);
    return normalized === value ? normalized : null;
  } catch {
    return null;
  }
}
