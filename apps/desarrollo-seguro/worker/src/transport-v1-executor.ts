import type { PublicAuditHstsPolicyV2, TlsCertificateForensicsInputV1, TlsCertificateForensicsWireRejectionV1 } from "@desarrolloseguro/core";
import { randomUUID } from "node:crypto";
import {
  assessPublicPolicyTransparency,
  parsePublicServiceDeclarations,
  type PublicServiceDeclarationEvidence,
  evaluateVerdict,
  sanitizeScanObservations,
  parseScanTargetUrl,
} from "@desarrolloseguro/core";
import type { ScanFailureDiagnostic } from "@desarrolloseguro/core";
import type { ClaimedScanJob, ScanCheck, ScanRunInput } from "@desarrolloseguro/persistence";
import { createTransportV1EgressBroker } from "./transport-v1-egress-broker.js";
import type { PublicAuditV2NetworkPhaseEvent } from "./public-audit-v2-network-progress-line.js";
import { createNetworkPhaseTracker } from "./transport-v1-network-phase-tracker.js";
import { safeTransportErrorCode, type PinnedTransportErrorCode } from "./pinned-transport-error.js";
import { isScanProfileVersion, type ScanProfileVersion } from "./scan-profile-contract.js";
import {
  NetworkObservationUnavailableError,
  type NetworkProbeFailureCode,
  NETWORK_PROBE_OPERATIONS,
} from "./transport-v1-probe-failure-contract.js";
import {
  parsePublicPolicyDiscoveredDocumentsJson,
  type PublicPolicyDiscoveredDocument,
  type ScanExecutorResult,
} from "./public-policy-document-boundary.js";

export {
  isScanProfileVersion,
  SUPPORTED_SCAN_PROFILE_VERSIONS,
  type ScanProfileVersion,
} from "./scan-profile-contract.js";
export {
  isNetworkProbeFailureList,
  NETWORK_PROBE_FAILURE_CODES,
  NETWORK_PROBE_OPERATIONS,
  NetworkObservationUnavailableError,
  type NetworkProbeFailure,
  type NetworkProbeFailureCode,
  type NetworkProbeOperation,
} from "./transport-v1-probe-failure-contract.js";

const TRANSPORT_PROFILE_VERSION = "transport-v1";
const DOMAIN_PROFILE_VERSION = "domain-v1";
const DOMAIN_PROFILE_VERSION_V2 = "domain-v2";
const DOMAIN_PROFILE_VERSION_V3 = "domain-v3";
const DOMAIN_PROFILE_VERSION_V4 = "domain-v4";
const FIXTURE_SCANNER_VERSION = "transport-v1-fixture-adapter-1";
const DOMAIN_FIXTURE_SCANNER_VERSION = "domain-v1-fixture-adapter-1";
const DOMAIN_V2_FIXTURE_SCANNER_VERSION = "domain-v2-fixture-adapter-1";
const DOMAIN_V3_FIXTURE_SCANNER_VERSION = "domain-v3-fixture-adapter-1";
const DOMAIN_V4_FIXTURE_SCANNER_VERSION = "domain-v4-fixture-adapter-1";
const NETWORK_SCANNER_VERSION = "transport-v1-network-adapter-1";
const DOMAIN_SCANNER_VERSION = "domain-v1-network-adapter-1";
const DOMAIN_V2_SCANNER_VERSION = "domain-v2-network-adapter-1";
const DOMAIN_V3_SCANNER_VERSION = "domain-v3-network-adapter-1";
const DOMAIN_V4_SCANNER_VERSION = "domain-v4-network-adapter-1";
const DOMAIN_V4_PUBLIC_POLICY_SCANNER_VERSION = "domain-v4-network-adapter-7";
const DOMAIN_V5_SCANNER_VERSION = "domain-v5-network-adapter-2";
const MAX_CONCURRENT_NETWORK_PROBES = 2;
const CHECKS = [
  { controlId: "DS-DNS-01", method: "DNS", severity: "high" },
  { controlId: "DS-TLS-01", method: "TLS", severity: "high" },
  { controlId: "DS-HTTP-01", method: "HEAD", severity: "medium" },
  { controlId: "DS-HTTP-01", method: "GET", severity: "medium" },
  { controlId: "DS-HDR-01", method: "GET", severity: "medium" },
] as const;

export type TransportV1Evidence = Record<string, boolean | number | string>;

export type TransportV1ProbeResult = {
  evidence: TransportV1Evidence;
  requestsCount: number;
  bytesCount: number;
  errorCode?: PinnedTransportErrorCode;
  /** Solo la sonda `headers` con TLS autorizado. Canal aparte de la evidencia: no entra en `evidence`. */
  hstsPolicy?: PublicAuditHstsPolicyV2;
  /** Solo la sonda `tls` con diagnóstico de certificado (TLS-E). Canal interno: no entra en `evidence` ni en métricas. */
  certificateForensics?: TlsCertificateForensicsInputV1;
  /** Solo la sonda `tls`: motivo cerrado por el que se descartó el registro. Nunca lleva datos del certificado. */
  certificateForensicsRejection?: TlsCertificateForensicsWireRejectionV1;
};

export type TransportV1ScanJob = Pick<
  ClaimedScanJob,
  "hostname" | "profileVersion" | "targetUrl"
>;

/**
 * Observation boundary for the reduced profile. Implementations must return
 * only derived evidence, never response bodies, raw headers, or IPs.
 */
export interface TransportV1ObservationSource {
  readonly sourceKind: "network";
  observeDns(hostname: string, signal: AbortSignal, targetPath?: string): Promise<TransportV1ProbeResult>;
  observeTls(hostname: string, signal: AbortSignal, targetPath?: string): Promise<TransportV1ProbeResult>;
  observeHttp(
    hostname: string,
    method: "HEAD" | "GET",
    signal: AbortSignal,
    targetPath?: string,
  ): Promise<TransportV1ProbeResult>;
  observeHeaders(hostname: string, signal: AbortSignal, targetPath?: string): Promise<TransportV1ProbeResult>;
}

export interface TransportV1FixtureObservationSource {
  readonly sourceKind: "fixture";
  observeDns(hostname: string, signal: AbortSignal, targetPath?: string): Promise<TransportV1Evidence>;
  observeTls(hostname: string, signal: AbortSignal, targetPath?: string): Promise<TransportV1Evidence>;
  observeHttp(
    hostname: string,
    method: "HEAD" | "GET",
    signal: AbortSignal,
    targetPath?: string,
  ): Promise<TransportV1Evidence>;
  observeHeaders(hostname: string, signal: AbortSignal, targetPath?: string): Promise<TransportV1Evidence>;
}

export class TransportV1FixtureExecutor {
  constructor(
    private readonly source: TransportV1FixtureObservationSource,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async execute(
    job: TransportV1ScanJob,
    signal: AbortSignal,
  ): Promise<Omit<ScanRunInput, "jobId" | "leaseToken" | "hostname" | "profileVersion">> {
    if (!isScanProfileVersion(job.profileVersion)) {
      throw new Error("unsupported_scan_profile");
    }
    const startedAt = this.now();
    const observations = await Promise.all([
      safelyObserve(() => this.source.observeDns(job.hostname, signal), signal),
      safelyObserve(() => this.source.observeTls(job.hostname, signal), signal),
      safelyObserve(
        () => this.source.observeHttp(job.hostname, "HEAD", signal),
        signal,
      ),
      safelyObserve(
        () => this.source.observeHttp(job.hostname, "GET", signal),
        signal,
      ),
      safelyObserve(
        () => this.source.observeHeaders(job.hostname, signal),
        signal,
      ),
    ]);
    const completedAt = this.now();
    const observedAt = completedAt;
    const candidateChecks: ScanCheck[] = CHECKS.map((definition, index) => ({
      ...definition,
      status: "pass",
      required: true,
      observedAt,
      targetPath: "/",
      summary: "",
      limitation: "",
      evidence: observations[index] ?? {},
    }));
    appendTlsVersionCheck(candidateChecks, job.profileVersion, observations[1] ?? {}, observedAt);
    appendInitialCookieCheck(candidateChecks, job.profileVersion, observations[4] ?? {}, observedAt);
    appendPassivePageSignalChecks(candidateChecks, job.profileVersion, observations[4] ?? {}, observedAt);
    appendPublicPolicyCheck(candidateChecks, job.profileVersion, observations[4] ?? {}, observedAt);

    const sanitized = sanitizeScanObservations(
      job.hostname,
      job.profileVersion,
      ["/"],
      candidateChecks,
    );

    return {
      scannerVersion: getFixtureScannerVersion(job.profileVersion),
      startedAt,
      completedAt,
      verdict: evaluateVerdict(sanitized.checks),
      scope: sanitized.scope,
      checks: sanitized.checks,
      metrics: {
        requestsCount: 0,
        bytesCount: 0,
        durationMs: Math.max(0, completedAt.getTime() - startedAt.getTime()),
        pagesCount: 0,
      },
    };
  }
}

export class TransportV1NetworkExecutor {
  constructor(
    private readonly source: TransportV1ObservationSource,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async execute(
    job: TransportV1ScanJob,
    signal: AbortSignal,
  ): Promise<ScanExecutorResult> {
    return this.run(job, signal);
  }

  /** Igual que `execute`, y además recibe Localizar y Visitar mientras las sondas terminan (E-2b). */
  executeWithNetworkPhases(
    job: TransportV1ScanJob,
    signal: AbortSignal,
    onNetworkPhase: (event: PublicAuditV2NetworkPhaseEvent) => void,
  ): Promise<ScanExecutorResult> {
    return this.run(job, signal, onNetworkPhase);
  }

  private async run(
    job: TransportV1ScanJob,
    signal: AbortSignal,
    onNetworkPhase?: (event: PublicAuditV2NetworkPhaseEvent) => void,
  ): Promise<ScanExecutorResult> {
    if (!isScanProfileVersion(job.profileVersion)) {
      throw new Error("unsupported_scan_profile");
    }
    const profileVersion = job.profileVersion;
    const parsedTarget = profileVersion === "domain-v5" ? parseScanTargetUrl(job.targetUrl) : null;
    if (parsedTarget && parsedTarget.hostname !== job.hostname) throw new Error("executor_request_invalid");
    const targetPath = parsedTarget?.targetPath ?? "/";

    const startedAt = this.now();
    const operations = NETWORK_PROBE_OPERATIONS;
    const probes = await runExecutorPhase("network_probe_collection", async () => {
      const broker = createTransportV1EgressBroker(job.hostname, this.source, profileVersion, targetPath);
      const tracker = onNetworkPhase === undefined ? undefined : createNetworkPhaseTracker(onNetworkPhase);
      const observations = operations.map((operation) => async () => {
        const requestId = randomUUID();
        let response: Awaited<ReturnType<typeof broker>>;
        try {
          response = await broker(
            {
              protocolVersion: 1,
              requestId,
              hostname: job.hostname,
              operation,
              targetPath,
            },
            signal,
          );
          if (response.protocolVersion !== 1 || response.requestId !== requestId) {
            throw new Error("egress_broker_response_invalid");
          }
        } catch (error) {
          tracker?.settle(operation, undefined);
          throw error;
        }
        tracker?.settle(operation, response.result);
        return response.result;
      });
      const results = await observeNetworkProbes(observations, signal, MAX_CONCURRENT_NETWORK_PROBES);
      tracker?.finish();
      return results;
    });
    if (probes.every((probe) => !probe || Object.keys(probe.evidence).length === 0)) {
      const probeFailures = operations.flatMap((operation, index) => {
        const probe = probes[index];
        if (probe && Object.keys(probe.evidence).length > 0) return [];
        const code: NetworkProbeFailureCode = probe?.errorCode ?? (probe ? "empty_evidence" : "probe_unavailable");
        return [{ operation, code }];
      });
      throw new NetworkObservationUnavailableError(probeFailures);
    }
    const { completedAt, sanitized } = await runExecutorPhase("evidence_sanitization", () => {
      const completedAt = this.now();
      const candidateChecks: ScanCheck[] = CHECKS.map((definition, index) => ({
        ...definition,
        status: "pass",
        required: true,
        observedAt: completedAt,
        targetPath,
        summary: "",
        limitation: "",
        evidence: probes[index]?.evidence ?? {},
      }));
      appendTlsVersionCheck(candidateChecks, profileVersion, probes[1]?.evidence ?? {}, completedAt, targetPath);
      appendInitialCookieCheck(candidateChecks, profileVersion, probes[4]?.evidence ?? {}, completedAt, targetPath);
      appendPassivePageSignalChecks(candidateChecks, profileVersion, probes[4]?.evidence ?? {}, completedAt, targetPath);
      appendPublicPolicyCheck(candidateChecks, profileVersion, probes[4]?.evidence ?? {}, completedAt, targetPath);
      let sanitized = sanitizeScanObservations(job.hostname, profileVersion, [targetPath], candidateChecks);
      const pageProbeError = probes[4]?.errorCode;
      if (pageProbeError) {
        for (const check of sanitized.checks) {
          const diagnosticAllowed = ["DS-HDR-01", "DS-PRIV-04", "DS-PRIV-05", "DS-PRIV-06", "DS-QUAL-02"]
            .includes(check.controlId);
          const independentPerformanceEvidence = profileVersion === "domain-v5" && check.controlId === "DS-QUAL-02";
          if (diagnosticAllowed && (check.status === "unknown" || independentPerformanceEvidence)) {
            const candidateCheck = candidateChecks.find((candidate) =>
              candidate.controlId === check.controlId && candidate.method === check.method &&
              candidate.targetPath === check.targetPath);
            if (candidateCheck) candidateCheck.evidence.probeErrorCode = pageProbeError;
          }
        }
        sanitized = sanitizeScanObservations(job.hostname, profileVersion, [targetPath], candidateChecks);
      }
      return {
        completedAt,
        sanitized,
      };
    });
    const { publicPolicyTransparencyAssessment, publicServiceDeclarations, publicPolicyDiscoveredDocuments } = await runExecutorPhase(
      "public_policy_assessment",
      () => ({
        publicPolicyTransparencyAssessment: buildPublicPolicyAssessment(profileVersion, probes[4]),
        publicServiceDeclarations: buildPublicServiceDeclarations(probes[4]?.evidence ?? {}),
        publicPolicyDiscoveredDocuments: buildPublicPolicyDiscoveredDocuments(probes[4]?.evidence ?? {}),
      }),
    );

    return await runExecutorPhase("result_assembly", () => ({
      scannerVersion: publicPolicyTransparencyAssessment && profileVersion === DOMAIN_PROFILE_VERSION_V4
        ? DOMAIN_V4_PUBLIC_POLICY_SCANNER_VERSION
        : profileVersion === "domain-v5"
          ? DOMAIN_V5_SCANNER_VERSION
        : getScannerVersion(profileVersion),
      startedAt,
      completedAt,
      verdict: evaluateVerdict(sanitized.checks),
      scope: sanitized.scope,
      checks: sanitized.checks,
      ...(publicPolicyTransparencyAssessment
        ? { publicPolicyTransparencyAssessment }
        : {}),
      ...(publicPolicyTransparencyAssessment ? { publicServiceDeclarations } : {}),
      ...(publicPolicyTransparencyAssessment ? { publicPolicyDiscoveredDocuments } : {}),
      ...(profileVersion === "transport-v1" && probes[4]?.hstsPolicy ? { transportHsts: probes[4].hstsPolicy } : {}),
      ...(profileVersion === "transport-v1" && probes[1]?.certificateForensics
        ? { tlsCertificateForensics: probes[1].certificateForensics }
        : {}),
      ...(profileVersion === "transport-v1" && probes[1]?.certificateForensicsRejection
        ? { tlsCertificateForensicsRejection: probes[1].certificateForensicsRejection }
        : {}),
      metrics: {
        requestsCount: probes.reduce((sum, probe) => sum + (probe?.requestsCount ?? 0), 0),
        bytesCount: probes.reduce((sum, probe) => sum + (probe?.bytesCount ?? 0), 0),
        durationMs: Math.max(0, completedAt.getTime() - startedAt.getTime()),
        pagesCount: 0,
      },
    }));
  }
}

function runExecutorPhase<T>(
  stage: ScanFailureDiagnostic["stage"],
  operation: () => T | Promise<T>,
): Promise<T> {
  return Promise.resolve().then(operation).catch((error: unknown) => {
    if (error instanceof Error && "scanFailureDiagnostic" in error) throw error;
    const failure = new Error("executor_failed", { cause: error });
    Object.defineProperty(failure, "scanFailureDiagnostic", {
      value: { stage, code: "executor_application_failed" } satisfies ScanFailureDiagnostic,
    });
    throw failure;
  });
}

function buildPublicPolicyDiscoveredDocuments(evidence: TransportV1Evidence): PublicPolicyDiscoveredDocument[] {
  const raw = evidence.publicPolicyDiscoveredDocuments;
  if (raw === undefined) return [];
  const documents = parsePublicPolicyDiscoveredDocumentsJson(raw);
  if (!documents) throw new Error("public_policy_discovered_documents_invalid");
  return documents;
}

function buildPublicServiceDeclarations(evidence: TransportV1Evidence): PublicServiceDeclarationEvidence[] {
  const raw = evidence.publicPolicyDeclaredServices;
  if (typeof raw !== "string" || Buffer.byteLength(raw, "utf8") > 24 * 1024) return [];
  try {
    const value: unknown = JSON.parse(raw);
    if (!Array.isArray(value) || value.length > 30) return [];
    const declarations: unknown[] = [];
    for (const item of value) {
      if (typeof item !== "object" || item === null || Array.isArray(item) ||
          Object.getPrototypeOf(item) !== Object.prototype) return [];
      const row = item as Record<string, unknown>;
      if (Object.keys(row).some((key) => !["providerId", "purposeIds", "siteStatements", "legalEvidenceContext"].includes(key)) ||
          !Object.hasOwn(row, "providerId") || !Object.hasOwn(row, "purposeIds")) return [];
      declarations.push({
        providerId: row.providerId,
        purposes: row.purposeIds,
        ...(Object.hasOwn(row, "siteStatements") ? { siteStatements: row.siteStatements } : {}),
        ...(Object.hasOwn(row, "legalEvidenceContext") ? { legalEvidenceContext: row.legalEvidenceContext } : {}),
      });
    }
    return parsePublicServiceDeclarations(declarations) ?? [];
  } catch {
    return [];
  }
}

function buildPublicPolicyAssessment(
  profileVersion: ScanProfileVersion,
  headersProbe: TransportV1ProbeResult | undefined,
): ReturnType<typeof assessPublicPolicyTransparency> | undefined {
  if (profileVersion !== DOMAIN_PROFILE_VERSION_V4 && profileVersion !== "domain-v5") return undefined;
  const evidence = headersProbe?.evidence ?? {};
  const numericKeys = [
    "publicPolicyLinksFound",
    "publicPolicyPagesInspected",
    "publicPolicyUnavailablePages",
    "publicPolicyAccessDeniedPages",
    "publicPolicyProviderMentions",
    "publicPolicyProvidersMissingPurpose",
  ] as const;
  if (numericKeys.some((key) => typeof evidence[key] !== "number")) {
    return assessPublicPolicyTransparency({
      linksFound: 0,
      pagesInspected: 0,
      unavailablePages: 0,
      accessDeniedPages: 0,
      providerMentions: 0,
      providersMissingPurpose: 0,
      categories: [],
      auditorError: true,
    });
  }
  const rawCategories = evidence.publicPolicyCategories;
  const categories = typeof rawCategories === "string" && rawCategories.length > 0
    ? rawCategories.split(",")
    : [];
  return assessPublicPolicyTransparency({
    linksFound: evidence.publicPolicyLinksFound as number,
    pagesInspected: evidence.publicPolicyPagesInspected as number,
    unavailablePages: evidence.publicPolicyUnavailablePages as number,
    accessDeniedPages: evidence.publicPolicyAccessDeniedPages as number,
    providerMentions: evidence.publicPolicyProviderMentions as number,
    providersMissingPurpose: evidence.publicPolicyProvidersMissingPurpose as number,
    categories,
    auditorError: evidence.publicPolicyAuditorError === true || Boolean(headersProbe?.errorCode),
    budgetExhausted: evidence.publicPolicyBudgetExhausted === true,
  });
}

function appendInitialCookieCheck(
  checks: ScanCheck[],
  profileVersion: ScanProfileVersion,
  headersEvidence: TransportV1Evidence,
  observedAt: Date,
  targetPath = "/",
): void {
  if (profileVersion === TRANSPORT_PROFILE_VERSION) return;
  const inspected = headersEvidence.inspected === true;
  const cookieCount = headersEvidence.cookieCount;
  const insecureCookieCount = headersEvidence.insecureCookieCount;
  const catalogMatchCount = headersEvidence.catalogMatchCount;
  const consentPromptDetected = headersEvidence.consentPromptDetected;
  const probeErrorCode = headersEvidence.probeErrorCode;
  const evidence: TransportV1Evidence = {};
  if (typeof headersEvidence.inspected === "boolean") evidence.inspected = inspected;
  if (typeof cookieCount === "number") evidence.cookieCount = cookieCount;
  if (typeof insecureCookieCount === "number") evidence.insecureCookieCount = insecureCookieCount;
  if (typeof catalogMatchCount === "number") {
    evidence.catalogMatchCount = catalogMatchCount;
  }
  if (typeof consentPromptDetected === "boolean") {
    evidence.consentPromptDetected = consentPromptDetected;
  }
  if (typeof probeErrorCode === "string") {
    evidence.probeErrorCode = probeErrorCode;
  }
  const complete = inspected &&
    typeof cookieCount === "number" &&
    typeof insecureCookieCount === "number" &&
    typeof catalogMatchCount === "number" &&
    typeof consentPromptDetected === "boolean";
  checks.push({
    controlId: "DS-PRIV-05",
    method: "GET",
    severity: "medium",
    status: !complete
      ? "unknown"
      : catalogMatchCount > 0
        ? "fail"
        : "pass",
    required: true,
    observedAt,
    targetPath,
    summary: "",
    limitation: "",
    evidence,
  });
}

function getScannerVersion(profileVersion: ScanProfileVersion): string {
  if (profileVersion === "domain-v5") return "domain-v5-network-adapter-1";
  if (profileVersion === DOMAIN_PROFILE_VERSION_V4) return DOMAIN_V4_SCANNER_VERSION;
  if (profileVersion === DOMAIN_PROFILE_VERSION_V3) return DOMAIN_V3_SCANNER_VERSION;
  if (profileVersion === DOMAIN_PROFILE_VERSION_V2) return DOMAIN_V2_SCANNER_VERSION;
  return profileVersion === DOMAIN_PROFILE_VERSION
    ? DOMAIN_SCANNER_VERSION
    : NETWORK_SCANNER_VERSION;
}

function getFixtureScannerVersion(profileVersion: ScanProfileVersion): string {
  if (profileVersion === DOMAIN_PROFILE_VERSION_V4) return DOMAIN_V4_FIXTURE_SCANNER_VERSION;
  if (profileVersion === DOMAIN_PROFILE_VERSION_V3) return DOMAIN_V3_FIXTURE_SCANNER_VERSION;
  if (profileVersion === DOMAIN_PROFILE_VERSION_V2) return DOMAIN_V2_FIXTURE_SCANNER_VERSION;
  return profileVersion === DOMAIN_PROFILE_VERSION ? DOMAIN_FIXTURE_SCANNER_VERSION : FIXTURE_SCANNER_VERSION;
}

function appendTlsVersionCheck(
  checks: ScanCheck[],
  profileVersion: ScanProfileVersion,
  evidence: TransportV1Evidence,
  observedAt: Date,
  targetPath = "/",
): void {
  if (profileVersion !== DOMAIN_PROFILE_VERSION_V3 && profileVersion !== DOMAIN_PROFILE_VERSION_V4 && profileVersion !== "domain-v5") return;
  const versionKeys = ["tls10Accepted", "tls11Accepted", "tls12Accepted", "tls13Accepted"] as const;
  const complete = versionKeys.every((key) => typeof evidence[key] === "boolean");
  let status: ScanCheck["status"] = "unknown";
  if (evidence.tls10Accepted === true || evidence.tls11Accepted === true) {
    status = "fail";
  } else if (
    complete && evidence.tls10Accepted === false && evidence.tls11Accepted === false &&
    (evidence.tls12Accepted === true || evidence.tls13Accepted === true)
  ) {
    status = "pass";
  }
  const tlsEvidence: TransportV1Evidence = {};
  for (const key of versionKeys) {
    const value = evidence[key];
    if (typeof value === "boolean") tlsEvidence[key] = value;
  }
  for (const key of ["tls10ProbeError", "tls11ProbeError", "tls12ProbeError", "tls13ProbeError"]) {
    const value = evidence[key];
    if (typeof value === "string") tlsEvidence[key] = value;
  }
  checks.push({
    controlId: "DS-TLS-02",
    method: "TLS",
    severity: "high",
    status,
    required: true,
    observedAt,
    targetPath,
    summary: complete
      ? "Se probaron por separado las cuatro versiones de TLS incluidas en este control."
      : "No se pudieron comprobar todas las versiones de TLS; el criterio queda sin conclusión.",
    limitation: "Se intenta una negociación HTTPS HEAD por versión; no evalúa todos los cifrados ni la configuración TLS completa.",
    evidence: tlsEvidence,
  });
}

function appendPassivePageSignalChecks(
  checks: ScanCheck[],
  profileVersion: ScanProfileVersion,
  headersEvidence: TransportV1Evidence,
  observedAt: Date,
  targetPath = "/",
): void {
  if (profileVersion !== DOMAIN_PROFILE_VERSION_V2 && profileVersion !== DOMAIN_PROFILE_VERSION_V3 && profileVersion !== DOMAIN_PROFILE_VERSION_V4 && profileVersion !== "domain-v5") return;

  const inspected = headersEvidence.inspected === true;
  const trackingEvidence = pickNumericEvidence(headersEvidence, [
    "thirdPartyResourceReferences",
    "knownTrackingResourceReferences",
  ]);
  const performanceEvidence = pickNumericEvidence(headersEvidence, [
    "responseTimeMs",
    "responseBytes",
  ]);
  trackingEvidence.inspected = inspected;
  performanceEvidence.inspected = inspected;

  const trackerCount = trackingEvidence.knownTrackingResourceReferences;
  const elapsedMs = performanceEvidence.responseTimeMs;
  checks.push(
    {
      controlId: "DS-PRIV-06",
      method: "GET",
      severity: "medium",
      status: !inspected || typeof trackerCount !== "number"
        ? "unknown"
        : trackerCount > 0 ? "fail" : "pass",
      required: true,
      observedAt,
      targetPath,
      summary: "",
      limitation: "Solo se contaron referencias visibles en el HTML inicial; no se ejecutó JavaScript ni se confirmó ninguna conexión.",
      evidence: trackingEvidence,
    },
    {
      controlId: "DS-QUAL-02",
      method: "GET",
      severity: "medium",
      status: !inspected || typeof elapsedMs !== "number"
        ? "unknown"
        : elapsedMs > 2_500 ? "fail" : "pass",
      required: true,
      observedAt,
      targetPath,
      summary: "Medición provisional del tiempo de respuesta y tamaño recibido de la portada; no equivale a métricas de experiencia real.",
      limitation: "Una única respuesta GET desde el VPS; no mide Core Web Vitals, carga de recursos ni experiencia del visitante.",
      evidence: performanceEvidence,
    },
  );
}

function appendPublicPolicyCheck(
  checks: ScanCheck[],
  profileVersion: ScanProfileVersion,
  sourceEvidence: TransportV1Evidence,
  observedAt: Date,
  targetPath = "/",
): void {
  if (profileVersion !== DOMAIN_PROFILE_VERSION_V4 && profileVersion !== "domain-v5") return;
  const booleanKeys = [
    "inspected", "sitePrivacyPolicyFetched", "policyRecipientsMentioned",
    "policyPurposesMentioned", "policyTextBlocked", "policyProbeFailed",
  ] as const;
  const countKeys = [
    "privacyPolicyLinksFound", "policyLinksFound", "policyPagesFetched",
    "policyPagesMissing", "policyPagesDenied",
  ] as const;
  const evidence: TransportV1Evidence = {};
  for (const key of booleanKeys) {
    if (typeof sourceEvidence[key] === "boolean") evidence[key] = sourceEvidence[key] as boolean;
  }
  for (const key of countKeys) {
    if (typeof sourceEvidence[key] === "number") evidence[key] = sourceEvidence[key] as number;
  }
  if (typeof sourceEvidence.probeErrorCode === "string") {
    evidence.probeErrorCode = sourceEvidence.probeErrorCode;
  }
  const complete = booleanKeys.every((key) => typeof evidence[key] === "boolean") &&
    countKeys.every((key) => typeof evidence[key] === "number");
  const inspected = evidence.inspected === true;
  const confirmedTransparencyFailure = inspected && (
    evidence.privacyPolicyLinksFound === 0 ||
    Number(evidence.policyPagesMissing) > 0 ||
    Number(evidence.policyPagesDenied) > 0 ||
    evidence.policyTextBlocked === true ||
    (evidence.sitePrivacyPolicyFetched === false && evidence.policyProbeFailed === false) ||
    (evidence.sitePrivacyPolicyFetched === true && (
      evidence.policyRecipientsMentioned === false || evidence.policyPurposesMentioned === false
    ))
  );
  const completeDisclosure = complete && inspected &&
    Number(evidence.privacyPolicyLinksFound) > 0 &&
    evidence.sitePrivacyPolicyFetched === true &&
    Number(evidence.policyPagesMissing) === 0 &&
    Number(evidence.policyPagesDenied) === 0 &&
    evidence.policyRecipientsMentioned === true &&
    evidence.policyPurposesMentioned === true &&
    evidence.policyTextBlocked === false &&
    evidence.policyProbeFailed === false;
  const status: ScanCheck["status"] = confirmedTransparencyFailure
    ? "fail"
    : completeDisclosure ? "pass" : "unknown";
  checks.push({
    controlId: "DS-PRIV-04",
    method: "GET",
    severity: "medium",
    status,
    required: true,
    observedAt,
    targetPath,
    summary: status === "pass"
      ? "Se encontró una política pública accesible con información sobre finalidades y destinatarios."
      : status === "fail"
        ? "Falta información pública sobre servicios externos o el acceso a su política fue denegado."
        : "El auditor no pudo terminar la revisión de la información pública sobre servicios externos.",
    limitation: "La revisión busca enlaces y expresiones conocidas; no determina por sí sola si una política cumple todos los requisitos legales ni demuestra prácticas internas.",
    evidence,
  });
}

function pickNumericEvidence(
  evidence: TransportV1Evidence,
  keys: readonly string[],
): TransportV1Evidence {
  const selected: TransportV1Evidence = {};
  for (const key of keys) {
    if (typeof evidence[key] === "number") selected[key] = evidence[key] as number;
  }
  return selected;
}

async function safelyObserve(
  observe: () => Promise<TransportV1Evidence>,
  signal: AbortSignal,
): Promise<TransportV1Evidence | undefined> {
  if (signal.aborted) return undefined;
  try {
    const evidence = await observe();
    return signal.aborted ? undefined : evidence;
  } catch {
    return undefined;
  }
}

async function safelyObserveNetwork(
  observe: () => Promise<TransportV1ProbeResult>,
  signal: AbortSignal,
): Promise<TransportV1ProbeResult | undefined> {
  if (signal.aborted) return undefined;
  try {
    const result = await observe();
    return signal.aborted ? { ...result, evidence: {} } : result;
  } catch (error) {
    return {
      evidence: {},
      requestsCount: 0,
      bytesCount: 0,
      errorCode: safeTransportErrorCode(error, "broker_failed"),
    };
  }
}

async function observeNetworkProbes(
  observations: readonly (() => Promise<TransportV1ProbeResult>)[],
  signal: AbortSignal,
  maxConcurrency: number,
): Promise<(TransportV1ProbeResult | undefined)[]> {
  const results: (TransportV1ProbeResult | undefined)[] = Array.from(
    { length: observations.length },
    () => undefined,
  );
  let nextIndex = 0;
  const workers = Array.from(
    { length: Math.min(maxConcurrency, observations.length) },
    async () => {
      while (nextIndex < observations.length) {
        const currentIndex = nextIndex;
        nextIndex += 1;
        const observe = observations[currentIndex];
        if (observe) {
          results[currentIndex] = await safelyObserveNetwork(observe, signal);
        }
      }
    },
  );
  await Promise.all(workers);
  return results;
}
