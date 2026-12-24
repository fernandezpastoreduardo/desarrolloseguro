import { normalizeHostname, parseScanTargetUrl, type PublicAuditProgressEvent } from "@desarrolloseguro/core";
import type { ScanExecutorResult } from "./public-policy-document-boundary.js";
import type { PublicAuditV2NetworkPhaseEvent } from "./public-audit-v2-network-progress-line.js";
import { getTransportBudget } from "./transport-budget.js";
import type { TransportV1ProbeResult, TransportV1ScanJob } from "./transport-v1-executor.js";
import {
  createTransportV1NetworkObserver,
  type TransportV1NetworkObserverDependencies,
} from "./transport-v1-network-observer.js";
import { getTransportV1ObserverProfileOptions } from "./transport-v1-observer-profile-options.js";
import { verifyTransportTlsFacts } from "./transport-v1-tls-fact-verification.js";
import { isScanProfileVersion, type ScanProfileVersion } from "./scan-profile-contract.js";

/** Una negociación estricta y cuatro sondas de versión (o una sola y el diagnóstico de certificado). */
const MAX_OWN_REQUESTS = 5;
/** Margen mínimo de bytes del trabajo para abrir la observación propia. */
const MIN_REMAINING_BYTES = 64 * 1024;
const OBSERVATION_TIMEOUT_MS = 20_000;

export type TransportTlsVerifiableExecutor = {
  assertReady(): Promise<void>;
  execute(
    job: TransportV1ScanJob & { id?: string },
    signal: AbortSignal,
    onProgress?: (event: PublicAuditProgressEvent) => Promise<void>,
  ): Promise<ScanExecutorResult>;
  executeWithNetworkProgress(
    job: TransportV1ScanJob,
    signal: AbortSignal,
    onNetworkPhase?: (event: PublicAuditV2NetworkPhaseEvent) => void,
  ): Promise<ScanExecutorResult>;
};

export type TransportTlsVerificationDependencies = {
  writeDiagnostic?: (line: string) => void;
  /** Solo pruebas: desvía las conexiones a loopback. La composición del worker no lo pasa. */
  observer?: TransportV1NetworkObserverDependencies;
};

/**
 * Envuelve el ejecutor del sandbox con la verificación TLS propia del proceso de confianza. Apagada por defecto:
 * encenderla exige la salida de red del worker, que se activa en el despliegue tras revisión de seguridad.
 */
export function createTransportTlsVerifiedExecutor(
  environment: NodeJS.ProcessEnv,
  executor: TransportTlsVerifiableExecutor,
  dependencies: TransportTlsVerificationDependencies = {},
): TransportTlsVerifiableExecutor {
  if (!resolveTransportTlsVerificationEnabled(environment)) return executor;
  const writeDiagnostic = dependencies.writeDiagnostic ?? ((line: string) => process.stderr.write(`${line}\n`));

  const verify = async (
    job: TransportV1ScanJob & { id?: string },
    signal: AbortSignal,
    result: ScanExecutorResult,
  ): Promise<ScanExecutorResult> => {
    if (!isScanProfileVersion(job.profileVersion)) throw new Error("unsupported_scan_profile");
    const hostname = normalizeHostname(job.hostname);
    const budget = getTransportBudget(job.profileVersion);
    const withinBudget = budget.maxRequests - result.metrics.requestsCount >= MAX_OWN_REQUESTS &&
      budget.maxBytes - result.metrics.bytesCount >= MIN_REMAINING_BYTES;
    const observation = withinBudget
      ? await observeOwnTls(job, job.profileVersion, hostname, signal, dependencies.observer)
      : { evidence: {}, requestsCount: 0, bytesCount: 0 };
    if (signal.aborted) throw new Error("request_aborted");
    const verified = verifyTransportTlsFacts({
      hostname,
      profileVersion: job.profileVersion,
      result,
      observed: observation.evidence,
      observedAt: new Date(),
    });
    for (const { controlId, code } of verified.failures) {
      writeDiagnostic(JSON.stringify({
        type: "transport_tls_verification",
        ...(job.id === undefined ? {} : { jobId: job.id }),
        controlId,
        code,
      }));
    }
    return {
      ...verified.result,
      metrics: {
        ...result.metrics,
        requestsCount: Math.min(budget.maxRequests, result.metrics.requestsCount + observation.requestsCount),
        bytesCount: Math.min(budget.maxBytes, result.metrics.bytesCount + observation.bytesCount),
      },
    };
  };

  return {
    assertReady: () => executor.assertReady(),
    execute: async (job, signal, onProgress) => verify(job, signal, await executor.execute(job, signal, onProgress)),
    executeWithNetworkProgress: async (job, signal, onNetworkPhase) =>
      verify(job, signal, await executor.executeWithNetworkProgress(job, signal, onNetworkPhase)),
  };
}

/**
 * Handshake propio con el observador existente: DNS fijado y política de destinos (`egress-destination-policy`).
 * Las dependencias opcionales solo las usan las pruebas.
 */
function observeOwnTls(
  job: TransportV1ScanJob,
  profileVersion: ScanProfileVersion,
  hostname: string,
  signal: AbortSignal,
  observerOverrides: TransportV1NetworkObserverDependencies | undefined,
): Promise<TransportV1ProbeResult> {
  const { diagnoseCertificateFailure, allowCustomTargetPath } = getTransportV1ObserverProfileOptions(profileVersion);
  // Solo los perfiles con DS-TLS-02 publican las versiones. `transport-v1` las descarta al sanear y, además, el
  // observador pierde el diagnóstico de certificado cuando se piden las dos cosas a la vez.
  const probeTlsVersions = profileVersion === "domain-v3" || profileVersion === "domain-v4" || profileVersion === "domain-v5";
  const targetPath = profileVersion === "domain-v5" ? parseScanTargetUrl(job.targetUrl).targetPath : "/";
  const observer = createTransportV1NetworkObserver({
    probeTlsVersions,
    diagnoseCertificateFailure,
    allowCustomTargetPath,
    ...observerOverrides,
  });
  return observer.observeTls(hostname, AbortSignal.any([signal, AbortSignal.timeout(OBSERVATION_TIMEOUT_MS)]), targetPath);
}

function resolveTransportTlsVerificationEnabled(environment: NodeJS.ProcessEnv): boolean {
  const value = environment.DS_TRANSPORT_TLS_VERIFICATION_ENABLED;
  if (value === undefined || value === "false") return false;
  if (value === "true") return true;
  throw new Error("transport_tls_verification_flag_invalid");
}
