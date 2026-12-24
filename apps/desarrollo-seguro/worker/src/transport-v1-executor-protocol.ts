import { parseTransportV1HstsPolicyWire } from "./transport-v1-hsts-policy-wire.js";
import { isTlsCertificateForensicsWireRejectionV1, normalizeHostname, parseScanTargetUrl, readTlsCertificateForensicsWireV1, SCAN_FAILURE_CODES, parseFirstEntryPolicyAccess, parseLegalCookieFindings, parsePrivacyAssessment, parsePublicPolicyTransparencyAssessment, parsePublicServiceComparison, parsePublicServiceDeclarations, parseScanFailureDiagnostic, type ScanFailureCode, type ScanFailureDiagnostic } from "@desarrolloseguro/core";
import type { ScanCheck, ScanRunInput } from "@desarrolloseguro/persistence";
import { isNetworkProbeFailureList, type NetworkProbeFailure } from "./transport-v1-probe-failure-contract.js";
import { isScanProfileVersion, type ScanProfileVersion } from "./scan-profile-contract.js";
import { getTransportBudget } from "./transport-budget.js";
import { parsePublicPolicyDiscoveredDocuments, type ScanExecutorResult } from "./public-policy-document-boundary.js";

export const TRANSPORT_V1_EXECUTOR_PROTOCOL_VERSION = 1;
export const MAX_EXECUTOR_REQUEST_BYTES = 4 * 1024;
export const MAX_EXECUTOR_RESPONSE_BYTES = 256 * 1024;
export const MAX_TRANSPORT_REQUESTS_PER_SCAN = 24;
export const MAX_TRANSPORT_BYTES_PER_SCAN = 2 * 1024 * 1024;
const CANONICAL_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;

export type TransportV1ExecutorRequest = {
  protocolVersion: 1;
  requestId: string;
  hostname: string;
  profileVersion: ScanProfileVersion;
  targetUrl?: string;
  publicAuditAnalysisId?: string;
  /** Solo lo pide el procesador V2 de red: el child escribe líneas de progreso antes de la respuesta final. */
  networkProgress?: true;
};

export type TransportV1ExecutorDiagnostic = {
  category: "network_observation_unavailable";
  probeFailures: NetworkProbeFailure[];
};

export type TransportV1ExecutorResponse =
  | {
      protocolVersion: 1;
      requestId: string;
      result: ScanExecutorResult;
    }
  | {
      protocolVersion: 1;
      requestId: string;
      errorCode: "request_invalid" | ScanFailureCode;
      diagnostic?: TransportV1ExecutorDiagnostic;
      failureDiagnostic?: ScanFailureDiagnostic;
    };

export function parseTransportV1ExecutorRequest(
  value: unknown,
): TransportV1ExecutorRequest {
  const hasPublicAuditAnalysisId = isRecord(value) && Object.hasOwn(value, "publicAuditAnalysisId");
  const hasNetworkProgress = isRecord(value) && Object.hasOwn(value, "networkProgress");
  if (
    !isRecord(value) ||
    Reflect.ownKeys(value).length !== (value.profileVersion === "domain-v5" ? 5 : 4) + (hasPublicAuditAnalysisId ? 1 : 0) + (hasNetworkProgress ? 1 : 0) ||
    !Object.hasOwn(value, "protocolVersion") ||
    !Object.hasOwn(value, "requestId") ||
    !Object.hasOwn(value, "hostname") ||
    !Object.hasOwn(value, "profileVersion") ||
    value.protocolVersion !== 1
  ) {
    throw new Error("executor_request_invalid");
  }
  if (
    typeof value.requestId !== "string" ||
    !/^[0-9a-f-]{36}$/iu.test(value.requestId) ||
    !isScanProfileVersion(value.profileVersion) ||
    (hasPublicAuditAnalysisId && (typeof value.publicAuditAnalysisId !== "string" || !CANONICAL_UUID.test(value.publicAuditAnalysisId))) ||
    (hasNetworkProgress && value.networkProgress !== true) ||
    (value.profileVersion === "domain-v5" ? typeof value.targetUrl !== "string" : Object.hasOwn(value, "targetUrl"))
  ) {
    throw new Error("executor_request_invalid");
  }
  let hostname: string;
  try {
    hostname = normalizeHostname(value.hostname);
  } catch {
    throw new Error("executor_request_invalid");
  }
  const request: TransportV1ExecutorRequest = {
    protocolVersion: 1,
    requestId: value.requestId,
    hostname,
    profileVersion: value.profileVersion,
    ...(hasPublicAuditAnalysisId ? { publicAuditAnalysisId: value.publicAuditAnalysisId as string } : {}),
    ...(hasNetworkProgress ? { networkProgress: true as const } : {}),
  };
  if (value.profileVersion === "domain-v5") {
    try {
      const target = parseScanTargetUrl(value.targetUrl);
      if (target.hostname !== hostname) throw new Error("target_host_mismatch");
      return { ...request, targetUrl: target.targetUrl };
    } catch {
      throw new Error("executor_request_invalid");
    }
  }
  return request;
}

export function parseTransportV1ExecutorResponse(
  value: unknown,
  expectedRequestId: string,
  profileVersion: ScanProfileVersion = "transport-v1",
  expectedTargetPath = "/",
): TransportV1ExecutorResponse {
  if (
    !isRecord(value) ||
    value.protocolVersion !== TRANSPORT_V1_EXECUTOR_PROTOCOL_VERSION ||
    value.requestId !== expectedRequestId
  ) {
    throw new Error("executor_response_invalid");
  }
  if (
    value.errorCode === "request_invalid" ||
    isScanFailureCode(value.errorCode)
  ) {
    const diagnostic = value.diagnostic === undefined
      ? undefined
      : parseExecutorDiagnostic(value.diagnostic);
    const failureDiagnostic = value.failureDiagnostic === undefined
      ? undefined
      : parseScanFailureDiagnostic(value.failureDiagnostic);
    if (value.failureDiagnostic !== undefined && failureDiagnostic === null) {
      throw new Error("executor_response_invalid");
    }
    return {
      protocolVersion: 1,
      requestId: expectedRequestId,
      errorCode: value.errorCode,
      ...(diagnostic === undefined ? {} : { diagnostic }),
      ...(failureDiagnostic == null ? {} : { failureDiagnostic }),
    };
  }
  return {
    protocolVersion: 1,
    requestId: expectedRequestId,
    result: parseExecutorResult(value.result, profileVersion, expectedTargetPath),
  };
}

function parseExecutorDiagnostic(value: unknown): TransportV1ExecutorDiagnostic {
  if (!isRecord(value) || value.category !== "network_observation_unavailable" || !isNetworkProbeFailureList(value.probeFailures)) {
    throw new Error("executor_response_invalid");
  }
  return { category: "network_observation_unavailable", probeFailures: value.probeFailures };
}

function isScanFailureCode(value: unknown): value is ScanFailureCode {
  return typeof value === "string" && SCAN_FAILURE_CODES.includes(value as ScanFailureCode);
}

function parseExecutorResult(
  value: unknown,
  profileVersion: ScanProfileVersion,
  expectedTargetPath: string,
): ScanExecutorResult {
  if (!isRecord(value)) throw new Error("executor_result_invalid");
  const startedAt = parseDate(value.startedAt);
  const completedAt = parseDate(value.completedAt);
  if (
    typeof value.scannerVersion !== "string" ||
    value.scannerVersion !== getExpectedScannerVersion(profileVersion, value.publicPolicyTransparencyAssessment !== undefined) ||
    !isVerdict(value.verdict) ||
    !Array.isArray(value.scope) ||
    value.scope.length !== 1 ||
    value.scope[0] !== expectedTargetPath ||
    !Array.isArray(value.checks) ||
    value.checks.length !== getExpectedCheckCount(profileVersion) ||
    !isRecord(value.metrics)
  ) {
    throw new Error("executor_result_invalid");
  }
  if (completedAt.getTime() < startedAt.getTime()) {
    throw new Error("executor_result_invalid");
  }
  const result: ScanExecutorResult = {
    scannerVersion: value.scannerVersion,
    startedAt,
    completedAt,
    verdict: value.verdict,
    scope: value.scope,
    checks: value.checks.map(parseCheck),
    metrics: {
      requestsCount: parseCount(value.metrics.requestsCount, getTransportBudget(profileVersion).maxRequests),
      bytesCount: parseCount(value.metrics.bytesCount, getTransportBudget(profileVersion).maxBytes),
      durationMs: parseCount(value.metrics.durationMs, getTransportBudget(profileVersion).maxDurationMs),
      pagesCount: parseCount(value.metrics.pagesCount, 0),
    },
  };
  if (value.privacyAssessment !== undefined) {
    const privacyAssessment = parsePrivacyAssessment(value.privacyAssessment);
    if (!privacyAssessment) throw new Error("executor_result_invalid");
    result.privacyAssessment = privacyAssessment;
  }
  if (value.transportHsts !== undefined) {
    // Solo el perfil transport-v1 transporta la política; la forma es la estricta del canal del ejecutor.
    const policy = profileVersion === "transport-v1" ? parseTransportV1HstsPolicyWire(value.transportHsts) : null;
    if (!policy) throw new Error("executor_result_invalid");
    result.transportHsts = policy;
  }
  if (value.publicPolicyTransparencyAssessment !== undefined) {
    if (!isPublicPolicyProfileScanner(profileVersion, value.scannerVersion)) {
      throw new Error("executor_result_invalid");
    }
    const assessment = parsePublicPolicyTransparencyAssessment(value.publicPolicyTransparencyAssessment);
    if (!assessment) throw new Error("executor_result_invalid");
    result.publicPolicyTransparencyAssessment = assessment;
  }
  if (value.publicServiceDeclarations !== undefined) {
    if (!isPublicPolicyProfileScanner(profileVersion, value.scannerVersion)) {
      throw new Error("executor_result_invalid");
    }
    const declarations = parsePublicServiceDeclarations(value.publicServiceDeclarations);
    if (!declarations) throw new Error("executor_result_invalid");
    result.publicServiceDeclarations = declarations;
  }
  if (value.publicPolicyDiscoveredDocuments !== undefined) {
    if (!isPublicPolicyProfileScanner(profileVersion, value.scannerVersion)) {
      throw new Error("executor_result_invalid");
    }
    const documents = parsePublicPolicyDiscoveredDocuments(value.publicPolicyDiscoveredDocuments);
    if (!documents) throw new Error("executor_result_invalid");
    result.publicPolicyDiscoveredDocuments = documents;
  }
  if (
    value.publicServiceComparison !== undefined ||
    value.legalCookieFindings !== undefined ||
    value.firstEntryPolicyAccess !== undefined
  ) {
    if (!isPublicPolicyProfileScanner(profileVersion, value.scannerVersion) &&
        !isTransportV1RuntimeEnrichedScanner(profileVersion, value.scannerVersion)) {
      throw new Error("executor_result_invalid");
    }
  }
  if (value.publicServiceComparison !== undefined) {
    const comparison = value.publicServiceComparison === null
      ? null
      : parsePublicServiceComparison(value.publicServiceComparison);
    if (value.publicServiceComparison !== null && !comparison) throw new Error("executor_result_invalid");
    result.publicServiceComparison = comparison;
  }
  if (value.legalCookieFindings !== undefined) {
    const findings = parseLegalCookieFindings(value.legalCookieFindings);
    if (!findings) throw new Error("executor_result_invalid");
    result.legalCookieFindings = findings;
  }
  if (value.firstEntryPolicyAccess !== undefined) {
    const access = value.firstEntryPolicyAccess === null
      ? null
      : parseFirstEntryPolicyAccess(value.firstEntryPolicyAccess);
    if (value.firstEntryPolicyAccess !== null && !access) throw new Error("executor_result_invalid");
    result.firstEntryPolicyAccess = access;
  }
  if (profileVersion === "transport-v1") {
    // Registro TLS-E: solo forma estricta y sin jobId (lo asigna el proceso de confianza). Si no cumple, no tumba el
    // análisis: se conserva solo su motivo cerrado para contarlo; el contenido del registro nunca se registra.
    if (value.tlsCertificateForensics !== undefined) {
      const read = readTlsCertificateForensicsWireV1(value.tlsCertificateForensics);
      if (read.status === "accepted") result.tlsCertificateForensics = read.record;
      else result.tlsCertificateForensicsRejection = read.rejection;
    } else if (value.tlsCertificateForensicsRejection !== undefined) {
      if (!isTlsCertificateForensicsWireRejectionV1(value.tlsCertificateForensicsRejection)) {
        throw new Error("executor_result_invalid");
      }
      result.tlsCertificateForensicsRejection = value.tlsCertificateForensicsRejection;
    }
  }
  return result;
}

function getScannerVersion(profileVersion: ScanProfileVersion): string {
  if (profileVersion === "domain-v5") return "domain-v5-network-adapter-2";
  if (profileVersion === "domain-v3") return "domain-v3-network-adapter-1";
  if (profileVersion === "domain-v4") return "domain-v4-network-adapter-1";
  if (profileVersion === "domain-v2") return "domain-v2-network-adapter-1";
  return profileVersion === "domain-v1"
    ? "domain-v1-network-adapter-1"
    : "transport-v1-network-adapter-1";
}

function getExpectedScannerVersion(profileVersion: ScanProfileVersion, hasPublicPolicyAssessment: boolean): string {
  if (profileVersion === "domain-v5") return "domain-v5-network-adapter-2";
  return profileVersion === "domain-v4" && hasPublicPolicyAssessment
    ? "domain-v4-network-adapter-7"
    : getScannerVersion(profileVersion);
}

function isPublicPolicyProfileScanner(profileVersion: ScanProfileVersion, scannerVersion: unknown): boolean {
  return (profileVersion === "domain-v4" && scannerVersion === "domain-v4-network-adapter-7") ||
    (profileVersion === "domain-v5" && scannerVersion === "domain-v5-network-adapter-2");
}

/**
 * The coordinator runner always completes its result with privacy and first-entry facts, also for the
 * transport-v1 profile that the V2 network stage requests. Those fields are valid for that scanner.
 */
function isTransportV1RuntimeEnrichedScanner(profileVersion: ScanProfileVersion, scannerVersion: unknown): boolean {
  return profileVersion === "transport-v1" && scannerVersion === "transport-v1-network-adapter-1";
}

function getExpectedCheckCount(profileVersion: ScanProfileVersion): number {
  if (profileVersion === "domain-v3") return 9;
  if (profileVersion === "domain-v4") return 10;
  if (profileVersion === "domain-v5") return 10;
  if (profileVersion === "domain-v2") return 8;
  return profileVersion === "domain-v1" ? 6 : 5;
}

function parseCheck(value: unknown): ScanCheck {
  if (
    !isRecord(value) ||
    typeof value.controlId !== "string" ||
    !isCheckStatus(value.status) ||
    value.required !== true ||
    typeof value.severity !== "string" ||
    typeof value.targetPath !== "string" ||
    typeof value.method !== "string" ||
    typeof value.summary !== "string" ||
    typeof value.limitation !== "string" ||
    !isRecord(value.evidence)
  ) {
    throw new Error("executor_result_invalid");
  }
  return {
    controlId: value.controlId,
    status: value.status,
    required: true,
    severity: value.severity,
    observedAt: parseDate(value.observedAt),
    targetPath: value.targetPath,
    method: value.method,
    summary: value.summary,
    limitation: value.limitation,
    evidence: value.evidence,
  };
}

function parseDate(value: unknown): Date {
  if (typeof value !== "string") throw new Error("executor_result_invalid");
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) throw new Error("executor_result_invalid");
  return date;
}

function parseCount(value: unknown, maximum: number): number {
  if (
    typeof value !== "number" ||
    !Number.isSafeInteger(value) ||
    value < 0 ||
    value > maximum
  ) {
    throw new Error("executor_result_invalid");
  }
  return value;
}

function isVerdict(value: unknown): value is ScanRunInput["verdict"] {
  return value === "pass" || value === "fail" || value === "inconclusive";
}

function isCheckStatus(value: unknown): value is ScanCheck["status"] {
  return value === "pass" || value === "fail" || value === "unknown" || value === "not_applicable";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value) &&
    Object.getPrototypeOf(value) === Object.prototype
  );
}
