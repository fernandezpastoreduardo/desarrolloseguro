import type { ScanCheck } from "@desarrolloseguro/persistence";
import { CERTIFICATE_FAILURE_REASONS, type CertificateFailureReason } from "./transport-v1-certificate-failure-reason.js";
import { adaptPublicAuditBaselineToCaptureInputV2 } from "./public-audit-baseline-adapter-v2.js";
import type { PublicAuditBaselineCaptureInputV2 } from "./public-audit-baseline-capture-bundle-v2.js";
import { createPublicAuditDeterministicBaselineV1 } from "./public-audit-deterministic-baseline-v1.js";
import { createTransportChecksReplaySourceV2 } from "./public-audit-transport-replay-source-v2.js";
import { buildTransportHttpHomepageFactV2 } from "./public-audit-transport-http-homepage-fact-v2.js";
import { buildTransportHstsPolicyFactV2 } from "./public-audit-transport-hsts-policy-fact-v2.js";
import type { PublicAuditHstsPolicyV2 } from "@desarrolloseguro/core";
import type {
  PublicAuditProcessorClaimV2,
  PublicAuditProcessorFailureV2,
} from "./public-audit-worker-loop-v2.js";
import type { TransportV1ScanJob } from "./transport-v1-executor.js";
import type { ScanExecutorResult } from "./public-policy-document-boundary.js";
import type { TlsCertificateForensicsRecorder } from "./tls-certificate-forensics-recorder.js";
import {
  failOpenProgressPhase,
  PublicAuditV2ProgressSequenceError,
  type PublicAuditV2ProgressSequence,
} from "./public-audit-v2-progress-sequence.js";
import type { PublicAuditV2NetworkPhaseEvent } from "./public-audit-v2-network-progress-line.js";

/**
 * The isolated transport run, reached through the runtime coordinator; the worker itself has no egress.
 * `onNetworkPhase` (E-2b) recibe Localizar y Visitar mientras la ejecución ocurre.
 */
export type PublicAuditTransportRunnerV2 = {
  execute(
    job: TransportV1ScanJob,
    signal: AbortSignal,
    onNetworkPhase?: (event: PublicAuditV2NetworkPhaseEvent) => void,
  ): Promise<{ checks: readonly ScanCheck[]; transportHsts?: PublicAuditHstsPolicyV2 } &
    Pick<ScanExecutorResult, "tlsCertificateForensics" | "tlsCertificateForensicsRejection">>;
};

export type PublicAuditV2NetworkStageDependencies = {
  runner: PublicAuditTransportRunnerV2;
  now: () => Date;
  createId: () => string;
  /** Bandera DS_PUBLIC_AUDIT_V2_TRANSPORT_FACTS_ENABLED. Ausente o false: la medición no lleva filas de transporte. */
  transportFactsEnabled?: boolean;
  /** Registro TLS-E, solo interno. Ausente (verificación apagada): no se guarda nada. */
  recordTlsCertificateForensics?: TlsCertificateForensicsRecorder;
};

/** The network measurement of one job: the unconsented baseline capture plus the identities of its report. */
export type PublicAuditV2NetworkMeasurement = {
  analysisId: string;
  startedAt: string;
  completedAt: string;
  runId: string;
  requestId: string;
  reportId: string;
  capture: PublicAuditBaselineCaptureInputV2;
  /** Solo con la bandera encendida: filas `transport_http_homepage` construidas desde la baseline reproducida. */
  transportHttpHomepage?: readonly unknown[];
};

export type PublicAuditV2NetworkStage = {
  /** Measures the network baseline or returns the closed failure of the job. Never throws. */
  /**
   * Publica en `progress` las fases de red: `target_resolution`, `navigation` y `deterministic_checks`. El procesador
   * que la usa es dueño de la secuencia y de las fases posteriores.
   */
  measure(
    claim: PublicAuditProcessorClaimV2,
    signal: AbortSignal,
    progress: PublicAuditV2ProgressSequence,
  ): Promise<PublicAuditV2NetworkMeasurement | PublicAuditProcessorFailureV2>;
};

/**
 * The network half of the V2 processors (V2-3): one isolated transport run becomes the baseline capture input.
 * A failed run fails the job with a closed code; the browser processor reuses this stage unchanged.
 */
export function createPublicAuditV2NetworkStage(dependencies: PublicAuditV2NetworkStageDependencies): PublicAuditV2NetworkStage {
  return {
    async measure(claim, signal, progress) {
      const fail = (stage: "capture" | "assembly", failureCode: "capture_failed" | "report_validation_failed"):
        PublicAuditProcessorFailureV2 => ({ outcome: "failed", analysisId: claim.analysisId, failureCode, stage });
      const startedAt = canonicalInstant(dependencies.now());
      progress.emit("target_resolution", "started");

      // Localizar y Visitar llegan en curso desde la ejecución aislada (E-2b). Un error del emisor es de programación:
      // se guarda y se relanza tal cual, nunca se convierte en fallo del informe.
      let sequenceError: unknown;
      let navigationClosed = false;
      const onNetworkPhase = (event: PublicAuditV2NetworkPhaseEvent): void => {
        try {
          progress.emit(event.stage, event.code);
        } catch (error) {
          sequenceError = error;
          throw error;
        }
        if (event.stage === "navigation" && event.code !== "started") navigationClosed = true;
      };

      let checks: readonly ScanCheck[];
      let transportHsts: PublicAuditHstsPolicyV2 | undefined;
      try {
        const executed = await dependencies.runner.execute({
          hostname: claim.hostname, profileVersion: "transport-v1", targetUrl: null,
        }, signal, onNetworkPhase);
        checks = executed.checks;
        transportHsts = executed.transportHsts;
        // El registro sale por su propio camino: no entra en la medición ni en el informe. El grabador no lanza.
        await dependencies.recordTlsCertificateForensics?.({
          jobId: claim.jobId,
          hostname: claim.hostname,
          ...(executed.tlsCertificateForensics === undefined ? {} : { record: executed.tlsCertificateForensics }),
          ...(executed.tlsCertificateForensicsRejection === undefined
            ? {} : { rejection: executed.tlsCertificateForensicsRejection }),
        });
      } catch {
        if (sequenceError !== undefined) throw sequenceError;
        // Una fase de red abierta (Localizar o Visitar) se cierra como fallida antes de devolver el fallo del informe.
        failOpenProgressPhase(progress);
        return fail("capture", "capture_failed");
      }
      // Una ejecución correcta debe cerrar Localizar y Visitar: si no, la salida del child rompe el contrato.
      if (progress.openStage() !== undefined || !navigationClosed) throw new PublicAuditV2ProgressSequenceError();
      progress.emit("deterministic_checks", "started");

      let measurement: PublicAuditV2NetworkMeasurement;
      try {
        const completedAt = canonicalInstant(dependencies.now());
        const baseline = await createPublicAuditDeterministicBaselineV1({ source: createTransportChecksReplaySourceV2(checks) })
          .execute(claim.hostname, signal);
        const runId = dependencies.createId();
        const requestId = dependencies.createId();
        const reportId = dependencies.createId();
        const capture = adaptPublicAuditBaselineToCaptureInputV2(
          baseline, { analysisId: claim.analysisId, runId, requestId }, completedAt, readCertificateFailureReason(checks), readHeadStatusCode(checks));
        // Con la bandera: fila HTTP (si hubo respuesta http) y política HSTS; sin política de la sonda, `not_evaluated`.
        const transportHttpHomepage = dependencies.transportFactsEnabled === true
          ? [
            ...buildTransportHttpHomepageFactV2({ baseline, evidenceRef: dependencies.createId(), observedAt: completedAt }),
            buildTransportHstsPolicyFactV2({
              policy: transportHsts ?? { state: "not_evaluated" },
              hostname: claim.hostname,
              evidenceRef: dependencies.createId(),
              observedAt: completedAt,
            }),
          ]
          : undefined;
        measurement = {
          analysisId: claim.analysisId, startedAt, completedAt, runId, requestId, reportId, capture,
          ...(transportHttpHomepage === undefined ? {} : { transportHttpHomepage }),
        };
      } catch {
        progress.emit("deterministic_checks", "failed");
        return fail("assembly", "report_validation_failed");
      }
      progress.emit("deterministic_checks", "completed");
      return measurement;
    },
  };
}

function canonicalInstant(value: Date): string {
  return value.toISOString();
}

/** Reads the closed diagnosis of a failed strict TLS verification; anything else is ignored, never guessed. */
function readCertificateFailureReason(checks: readonly ScanCheck[]): CertificateFailureReason | undefined {
  const value = checks.find((check) => check.controlId === "DS-TLS-01")?.evidence?.certificateFailureReason;
  return CERTIFICATE_FAILURE_REASONS.find((reason) => reason === value);
}

/** Reads the status of the independent HEAD request to the homepage, the confirmation of a 5xx answer. */
function readHeadStatusCode(checks: readonly ScanCheck[]): number | undefined {
  const value = checks.find((check) => check.controlId === "DS-HTTP-01" && check.method === "HEAD")?.evidence?.statusCode;
  return typeof value === "number" ? value : undefined;
}
