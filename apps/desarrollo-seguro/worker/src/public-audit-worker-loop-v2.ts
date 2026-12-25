import { isPublicAuditV2TransparencyUnmeasuredList, type PublicAuditV2TransparencyUnmeasured } from "./public-audit-v2-transparency-causes.js";
import type { PublicAuditSealedClarityEvidenceV1, PublicAuditSealedVisualEvidenceV1 } from "@desarrolloseguro/persistence/public-audit-v2-report-store";
import { normalizeHostname } from "@desarrolloseguro/core";
import type { PublicAuditV2ResponseShape } from "./public-audit-v2-browser-response-shape.js";
import { writeSafeStageError } from "./public-audit-safe-error.js";
import {
  isAssemblyRejectionV2,
  type AssemblyFieldV2, type AssemblyRejectionV2, type AssemblyValidatorCodeV2,
} from "./public-audit-assembly-rejection-v2.js";
import {
  readPublicAuditV2ConsentDiagnosis,
  type PublicAuditV2ConsentDecisionSummary,
  type PublicAuditV2ConsentDiagnosis,
} from "./public-audit-v2-consent-stage-diagnosis.js";
import type {
  PublishedConsentStageMotiveV2,
  PublishedConsentStageStatusV2,
} from "@desarrolloseguro/core/public-audit-published-consent-stage-v2";
import type { PublicAuditRequestedUrl404AdmissionContextV1 } from "@desarrolloseguro/core";
import { PUBLIC_AUDIT_V2_PROGRESS_CODES, PUBLIC_AUDIT_V2_PROGRESS_STAGES } from "@desarrolloseguro/core";
import type { PublicAuditFailureCodeV1 } from "@desarrolloseguro/persistence/public-audit-job-store";
import type { PublicAuditV2FailureCategory } from "@desarrolloseguro/core";
import {
  PUBLIC_AUDIT_FAILURE_CAUSES_V2,
  publicAuditFailureCategoryOf,
  type PublicAuditFailureCauseV2,
} from "./public-audit-failure-category-map.js";
import {
  type PublicAuditV2BrowserDiagnosticCode,
  readPublicAuditV2BrowserDiagnostic,
  type PublicAuditV2BrowserDiagnostic,
} from "./public-audit-v2-browser-diagnostic.js";
import {
  RUNTIME_COORDINATOR_CLIENT_TIMEOUT_MS,
  RUNTIME_COORDINATOR_EXECUTION_TIMEOUT_MS,
} from "./runtime-coordinator-timeouts.js";
import {
  createPublicAuditV2StallWatch,
  PUBLIC_AUDIT_V2_STALL_TIMEOUT_MS,
  type PublicAuditV2StallWatch,
} from "./public-audit-v2-stall-watch.js";

const DEFAULT_LEASE_DURATION_MS = 60_000;
const DEFAULT_HEARTBEAT_INTERVAL_MS = 20_000;
const DEFAULT_IDLE_DELAY_MS = 1_000;
const DEFAULT_ERROR_DELAY_MS = 5_000;
const DEFAULT_CLEANUP_GRACE_MS = RUNTIME_COORDINATOR_CLIENT_TIMEOUT_MS - RUNTIME_COORDINATOR_EXECUTION_TIMEOUT_MS;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
const FAILURE_CODES: readonly PublicAuditFailureCodeV1[] = [
  "capture_failed", "consent_incomplete", "deterministic_check_failed", "luna_unavailable",
  "report_validation_failed", "persistence_failed", "lease_expired",
];

export type PublicAuditJobClaimV2 = {
  jobId: string;
  hostname: string;
  profileVersion: "public-audit-v1";
  targetUrl: string;
  leaseToken: string;
};

export type PublicAuditProcessorClaimV2 = PublicAuditJobClaimV2 & { analysisId: string };

export type PublicAuditJobProgressV2 = {
  stage: (typeof PUBLIC_AUDIT_V2_PROGRESS_STAGES)[number];
  code: (typeof PUBLIC_AUDIT_V2_PROGRESS_CODES)[number];
};

export type PublicAuditProcessorSuccessV2 = {
  outcome: "ready_for_persistence" | "incomplete";
  analysisId: string;
  runId: string;
  requestId: string;
  reportId: string;
  run: Record<string, unknown>;
  captureFacts: Record<string, unknown>;
  report: Record<string, unknown>;
  /** Solo si el informe publica hashes de evidencia visual. */
  readonly visualEvidence?: readonly PublicAuditSealedVisualEvidenceV1[];
  /** Registro cifrado de Clarity; solo con un informe que publica `clarityBeforeChoice`. */
  readonly clarityEvidence?: readonly PublicAuditSealedClarityEvidenceV1[];
  requestedUrl404Context: PublicAuditRequestedUrl404AdmissionContextV1;
  /**
   * Internal closed diagnosis of an incomplete browser observation. Only the loop reads it: it is emitted on the
   * diagnostic channel and never handed to the report store.
   */
  browserDiagnostic?: PublicAuditV2BrowserDiagnostic;
  /** Diagnóstico cerrado de la etapa de consentimiento (spec «no aplica», sección 22). Solo lo lee el bucle. */
  consentDiagnosis?: PublicAuditV2ConsentDiagnosis;
  /** Señales de Transparencia sin medir con su causa cerrada. Solo lo lee el bucle. */
  transparencyUnmeasured?: PublicAuditV2TransparencyUnmeasured[];
};

export type PublicAuditProcessorFailureV2 = {
  outcome: "failed";
  analysisId: string;
  failureCode: PublicAuditFailureCodeV1;
  stage: "admission" | "capture" | "deterministic_checks" | "luna" | "assembly" | "cleanup";
  /** Causa interna cerrada del fallo. Sin causa declarada, la categoría es `undetermined_cause`. Nunca sale del worker. */
  failureCause?: PublicAuditFailureCauseV2;
  /** Con un fallo de ensamblado: código cerrado del validador y campo que rechaza. Solo sale como diagnóstico cerrado. */
  assemblyRejection?: AssemblyRejectionV2;
};

export type PublicAuditProcessorResultV2 = PublicAuditProcessorSuccessV2 | PublicAuditProcessorFailureV2;

/** Closed vocabulary of the loop diagnostic channel. Only these values may leave the worker. */
export const PUBLIC_AUDIT_WORKER_LOOP_DIAGNOSTIC_STAGES_V2 = [
  "claim", "heartbeat", "progress", "processor", "publish", "fail",
] as const;
export const PUBLIC_AUDIT_WORKER_LOOP_DIAGNOSTIC_CODES_V2 = [
  "public_store_unavailable", "public_claim_invalid", "public_progress_invalid",
  "public_progress_rejected", "public_processor_failed", "public_processor_result_invalid",
  "public_publish_failed", "public_fail_rejected", "public_job_failed", "public_job_lease_lost",
  "public_processor_stalled",
  "public_browser_observation_incomplete",
  "public_consent_stage_incomplete", "public_consent_stage_decided", "public_report_published",
  "public_transparency_unmeasured",
  "public_assembly_rejected",
] as const;

export type PublicAuditWorkerLoopEventV2 = {
  stage: (typeof PUBLIC_AUDIT_WORKER_LOOP_DIAGNOSTIC_STAGES_V2)[number];
  code: (typeof PUBLIC_AUDIT_WORKER_LOOP_DIAGNOSTIC_CODES_V2)[number];
  /** With `public_browser_observation_incomplete` and `public_consent_stage_incomplete`: the closed codes. */
  browserCodes?: PublicAuditV2BrowserDiagnosticCode[];
  /** With `public_transparency_unmeasured`: `signal:closed_cause`. */
  transparencyCauses?: PublicAuditV2TransparencyUnmeasured[];
  /** With `coordinator_response_invalid` in `browserCodes`: the safe, content-free shape of the non-JSON answer. */
  responseShape?: PublicAuditV2ResponseShape;
  /** With `public_consent_stage_decided` and `public_report_published`: the published status (`none` without stage). */
  consentStatus?: PublishedConsentStageStatusV2 | "none";
  /** With `public_consent_stage_decided` and `public_report_published` (stage present): the published motive. */
  consentMotive?: PublishedConsentStageMotiveV2;
  /** With `public_consent_stage_decided`: the closed detail (truncation or failure code), when there is one. */
  consentDetail?: PublicAuditV2BrowserDiagnosticCode;
  /** With `public_report_published`: the report published for the job. */
  reportId?: string;
  /** With `public_assembly_rejected`: the closed code of the validator that rejected the assembly. */
  assemblyValidator?: AssemblyValidatorCodeV2;
  /** With `public_assembly_rejected`: the closed field the validator rejected (`undetermined` when not declared). */
  assemblyField?: AssemblyFieldV2;
};

/** Diagnostic emitted by the loop. `jobId` is present once the claim is known (absent for claim-stage failures). */
export type PublicAuditWorkerLoopDiagnosticV2 = PublicAuditWorkerLoopEventV2 & { jobId?: string };

type PublicAuditJobStorePortV2 = {
  claimNext(leaseDurationMs: number): Promise<unknown | null>;
  renewLease(jobId: string, leaseToken: string, leaseDurationMs: number): Promise<boolean>;
  updateProgress(jobId: string, leaseToken: string, progress: PublicAuditJobProgressV2): Promise<boolean>;
  fail(jobId: string, leaseToken: string, failureCode: PublicAuditFailureCodeV1, failureCategory: PublicAuditV2FailureCategory): Promise<boolean>;
};

type PublicAuditReportPublisherPortV2 = {
  publishV2UnderLease(
    jobId: string,
    leaseToken: string,
    aggregate: { run: unknown; captureFacts: unknown; report: unknown },
    requestedUrl404Context: PublicAuditRequestedUrl404AdmissionContextV1,
    evidenceRefs: readonly string[],
    visualEvidence?: readonly PublicAuditSealedVisualEvidenceV1[],
    clarityEvidence?: readonly PublicAuditSealedClarityEvidenceV1[],
  ): Promise<string>;
};

export type PublicAuditWorkerLoopDependenciesV2 = {
  jobStore: PublicAuditJobStorePortV2;
  reportStore: PublicAuditReportPublisherPortV2;
  /** `onActivity`: el procesador ha terminado un paso interno que no publica progreso (no es un latido del proceso). */
  createProcessor(onProgress: (input: unknown) => void, onActivity?: () => void): {
    execute(claim: PublicAuditProcessorClaimV2, signal: AbortSignal): Promise<unknown>;
  };
  leaseDurationMs?: number;
  heartbeatIntervalMs?: number;
  processorTimeoutMs?: number;
  /** Plazo sin avance (progreso o paso interno). Por defecto, cinco minutos. */
  stallTimeoutMs?: number;
  cleanupGraceMs?: number;
  idleDelayMs?: number;
  errorDelayMs?: number;
  sleep?: (delayMs: number, signal: AbortSignal) => Promise<void>;
  onDiagnostic?: (event: PublicAuditWorkerLoopDiagnosticV2) => void;
};

type ClaimStateV2 = {
  leaseLost: boolean;
  storeUnavailable: boolean;
  progressInvalid: boolean;
};

/** Polls the dedicated public queue and publishes only validated V2 aggregates through C4. */
export function createPublicAuditWorkerLoopV2(dependencies: PublicAuditWorkerLoopDependenciesV2): {
  run(signal: AbortSignal): Promise<void>;
} {
  const leaseDurationMs = dependencies.leaseDurationMs ?? DEFAULT_LEASE_DURATION_MS;
  const heartbeatIntervalMs = dependencies.heartbeatIntervalMs ?? DEFAULT_HEARTBEAT_INTERVAL_MS;
  const processorTimeoutMs = dependencies.processorTimeoutMs ?? RUNTIME_COORDINATOR_EXECUTION_TIMEOUT_MS;
  const cleanupGraceMs = dependencies.cleanupGraceMs ?? DEFAULT_CLEANUP_GRACE_MS;
  const stallTimeoutMs = dependencies.stallTimeoutMs ?? PUBLIC_AUDIT_V2_STALL_TIMEOUT_MS;
  const idleDelayMs = dependencies.idleDelayMs ?? DEFAULT_IDLE_DELAY_MS;
  const errorDelayMs = dependencies.errorDelayMs ?? DEFAULT_ERROR_DELAY_MS;
  const sleep = dependencies.sleep ?? sleepUntilAborted;
  validateOptions(dependencies, leaseDurationMs, heartbeatIntervalMs, processorTimeoutMs, cleanupGraceMs, idleDelayMs, errorDelayMs);
  if (!Number.isSafeInteger(stallTimeoutMs) || stallTimeoutMs < 1) throw new Error("public_audit_worker_loop_v2_configuration_invalid");

  return {
    async run(signal) {
      while (!signal.aborted) {
        let claim: PublicAuditJobClaimV2 | null;
        try {
          claim = parseClaim(await dependencies.jobStore.claimNext(leaseDurationMs));
        } catch {
          diagnose(dependencies, undefined, { stage: "claim", code: "public_claim_invalid" });
          await waitForDelay(sleep, errorDelayMs, signal);
          continue;
        }
        if (signal.aborted) return;
        if (!claim) {
          await waitForDelay(sleep, idleDelayMs, signal);
          continue;
        }
        await executeClaim(claim, signal, dependencies, leaseDurationMs, heartbeatIntervalMs,
          processorTimeoutMs, stallTimeoutMs, cleanupGraceMs, sleep);
      }
    },
  };
}

async function executeClaim(
  claim: PublicAuditJobClaimV2,
  shutdownSignal: AbortSignal,
  dependencies: PublicAuditWorkerLoopDependenciesV2,
  leaseDurationMs: number,
  heartbeatIntervalMs: number,
  processorTimeoutMs: number,
  stallTimeoutMs: number,
  cleanupGraceMs: number,
  sleep: NonNullable<PublicAuditWorkerLoopDependenciesV2["sleep"]>,
): Promise<void> {
  const processorController = new AbortController();
  const heartbeatController = new AbortController();
  const state: ClaimStateV2 = { leaseLost: false, storeUnavailable: false, progressInvalid: false };
  const abortOnShutdown = () => processorController.abort();
  shutdownSignal.addEventListener("abort", abortOnShutdown, { once: true });
  if (shutdownSignal.aborted) processorController.abort();

  let acceptingProgress = true;
  let stallWatch: PublicAuditV2StallWatch | undefined;
  const onActivity = (): void => stallWatch?.touch();
  let progressWrites = Promise.resolve();
  const onProgress = (input: unknown): void => {
    if (!acceptingProgress) {
      state.progressInvalid = true;
      processorController.abort();
      diagnose(dependencies, claim.jobId, { stage: "progress", code: "public_progress_invalid" });
      return;
    }
    let progress: PublicAuditJobProgressV2;
    try {
      progress = parseProgress(input);
    } catch {
      state.progressInvalid = true;
      processorController.abort();
      diagnose(dependencies, claim.jobId, { stage: "progress", code: "public_progress_invalid" });
      return;
    }
    onActivity();
    progressWrites = progressWrites.then(async () => {
      if (state.leaseLost || state.storeUnavailable || state.progressInvalid || processorController.signal.aborted) return;
      let updated: boolean;
      try {
        updated = await dependencies.jobStore.updateProgress(claim.jobId, claim.leaseToken, progress);
      } catch {
        state.storeUnavailable = true;
        processorController.abort();
        diagnose(dependencies, claim.jobId, { stage: "progress", code: "public_store_unavailable" });
        return;
      }
      if (!updated) {
        state.leaseLost = true;
        processorController.abort();
        diagnose(dependencies, claim.jobId, { stage: "progress", code: "public_progress_rejected" });
      }
    }).catch(() => {
      state.storeUnavailable = true;
      processorController.abort();
      diagnose(dependencies, claim.jobId, { stage: "progress", code: "public_store_unavailable" });
    });
  };

  const heartbeatTask = runHeartbeat(
    claim, leaseDurationMs, heartbeatIntervalMs, heartbeatController.signal, processorController, state, sleep, dependencies,
  );
  try {
    if (shutdownSignal.aborted) return;
    let processor: ReturnType<PublicAuditWorkerLoopDependenciesV2["createProcessor"]>;
    try {
      processor = dependencies.createProcessor(onProgress, onActivity);
    } catch {
      diagnose(dependencies, claim.jobId, { stage: "processor", code: "public_processor_failed" });
      heartbeatController.abort();
      await heartbeatTask;
      if (canFinalizeFailure(shutdownSignal, state)) {
        await failResult(claim, { outcome: "failed", analysisId: claim.jobId, failureCode: "capture_failed", stage: "admission", failureCause: "processor_factory_failed" },
          dependencies, leaseDurationMs, state);
      }
      return;
    }

    stallWatch = createPublicAuditV2StallWatch(stallTimeoutMs);
    const execution = Promise.resolve().then(() =>
      processor.execute({ ...claim, analysisId: claim.jobId }, processorController.signal))
      .then((result): ProcessorSettlementV2 => ({ kind: "fulfilled", result }), (error: unknown): ProcessorSettlementV2 => {
        // Resolución V34 + DG2: se conservan el registro seguro del error de main y el vigilante de atasco de V34.
        writeSafeStageError("processor", error);
        return { kind: "rejected" };
      });
    const completion = await waitForProcessor(execution, processorController, processorTimeoutMs, stallWatch.expired, cleanupGraceMs);
    stallWatch.stop();
    acceptingProgress = false;
    await progressWrites;
    if (completion.kind === "cleanup_unconfirmed") {
      // El procesador no confirmó su parada: el job se cierra bajo el lease antes de detener el bucle. Así no queda colgado
      // hasta caducar el lease. El error posterior detiene el proceso, que puede seguir con el procesador vivo.
      diagnose(dependencies, claim.jobId, { stage: "processor", code: "public_processor_failed" });
      heartbeatController.abort();
      await heartbeatTask;
      if (canFinalizeFailure(shutdownSignal, state)) {
        await failResult(claim, { outcome: "failed", analysisId: claim.jobId, failureCode: "capture_failed", stage: "capture", failureCause: "processor_cleanup_unconfirmed" },
          dependencies, leaseDurationMs, state);
      }
      throw new Error("public_audit_processor_cleanup_unconfirmed");
    }
    // Progreso fuera del vocabulario cerrado: el procesador se aborta y el job se cierra bajo el lease. Antes salía sin
    // finalizar y el lease caducaba (`lease_expired`), con el job colgado en la última fase publicada.
    if (state.progressInvalid && !shutdownSignal.aborted && !state.leaseLost && !state.storeUnavailable) {
      heartbeatController.abort();
      await heartbeatTask;
      await failResult(claim, { outcome: "failed", analysisId: claim.jobId, failureCode: "report_validation_failed", stage: "assembly", failureCause: "progress_invalid" },
        dependencies, leaseDurationMs, state);
      return;
    }
    if (completion.kind === "aborted") return;
    if (completion.kind === "rejected") {
      diagnose(dependencies, claim.jobId, { stage: "processor", code: "public_processor_failed" });
      heartbeatController.abort();
      await heartbeatTask;
      if (canFinalizeFailure(shutdownSignal, state)) {
        await failResult(claim, { outcome: "failed", analysisId: claim.jobId, failureCode: "capture_failed", stage: "capture", failureCause: "processor_rejected" },
          dependencies, leaseDurationMs, state);
      }
      return;
    }
    if (shutdownSignal.aborted || state.leaseLost || state.storeUnavailable || state.progressInvalid) return;

    if (completion.kind === "deadline") {
      diagnose(dependencies, claim.jobId, {
        stage: "processor", code: completion.stalled ? "public_processor_stalled" : "public_processor_failed",
      });
      heartbeatController.abort();
      await heartbeatTask;
      if (canFinalizeFailure(shutdownSignal, state)) {
        await failResult(claim, { outcome: "failed", analysisId: claim.jobId, failureCode: "capture_failed", stage: "capture", failureCause: "processor_deadline" },
          dependencies, leaseDurationMs, state);
      }
      return;
    }

    const result = completion.result;
    const parsed = parseProcessorResult(result, claim);
    if (!parsed) {
      diagnose(dependencies, claim.jobId, { stage: "processor", code: "public_processor_result_invalid" });
      heartbeatController.abort();
      await heartbeatTask;
      if (canFinalizeFailure(shutdownSignal, state)) {
        await failResult(claim, {
          outcome: "failed", analysisId: claim.jobId, failureCode: "report_validation_failed", stage: "assembly", failureCause: "processor_result_invalid",
        }, dependencies, leaseDurationMs, state);
      }
      return;
    }
    if (parsed.outcome === "failed") {
      heartbeatController.abort();
      await heartbeatTask;
      if (shutdownSignal.aborted || state.leaseLost || state.storeUnavailable || state.progressInvalid) return;
      await failResult(claim, parsed, dependencies, leaseDurationMs, state);
      return;
    }

    if (shutdownSignal.aborted || processorController.signal.aborted || state.leaseLost || state.storeUnavailable) return;
    if (parsed.browserDiagnostic !== undefined) {
      diagnose(dependencies, claim.jobId, {
        stage: "processor", code: "public_browser_observation_incomplete", browserCodes: parsed.browserDiagnostic.codes,
        ...(parsed.browserDiagnostic.responseShape === undefined ? {} : { responseShape: parsed.browserDiagnostic.responseShape }),
      });
    }
    diagnoseConsentStage(dependencies, claim.jobId, parsed.consentDiagnosis);
    if (parsed.transparencyUnmeasured !== undefined && parsed.transparencyUnmeasured.length > 0) {
      diagnose(dependencies, claim.jobId, {
        stage: "processor", code: "public_transparency_unmeasured", transparencyCauses: [...parsed.transparencyUnmeasured],
      });
    }
    await publishResult(claim, parsed, dependencies);
  } finally {
    stallWatch?.stop();
    acceptingProgress = false;
    heartbeatController.abort();
    await heartbeatTask;
    shutdownSignal.removeEventListener("abort", abortOnShutdown);
  }
}

async function runHeartbeat(
  claim: PublicAuditJobClaimV2,
  leaseDurationMs: number,
  heartbeatIntervalMs: number,
  signal: AbortSignal,
  processorController: AbortController,
  state: ClaimStateV2,
  sleep: NonNullable<PublicAuditWorkerLoopDependenciesV2["sleep"]>,
  dependencies: PublicAuditWorkerLoopDependenciesV2,
): Promise<void> {
  while (!signal.aborted) {
    try {
      await sleep(heartbeatIntervalMs, signal);
    } catch {
      if (signal.aborted) return;
      state.storeUnavailable = true;
      processorController.abort();
      diagnose(dependencies, claim.jobId, { stage: "heartbeat", code: "public_store_unavailable" });
      return;
    }
    if (signal.aborted) return;

    let renewed: boolean;
    try {
      renewed = await dependencies.jobStore.renewLease(claim.jobId, claim.leaseToken, leaseDurationMs);
    } catch {
      state.storeUnavailable = true;
      processorController.abort();
      diagnose(dependencies, claim.jobId, { stage: "heartbeat", code: "public_store_unavailable" });
      return;
    }
    if (!renewed) {
      state.leaseLost = true;
      processorController.abort();
      diagnose(dependencies, claim.jobId, { stage: "heartbeat", code: "public_job_lease_lost" });
      return;
    }
  }
}

type ProcessorSettlementV2 = { kind: "fulfilled"; result: unknown } | { kind: "rejected" };
type ProcessorCompletionV2 =
  | ProcessorSettlementV2
  | { kind: "aborted" }
  | { kind: "deadline"; stalled: boolean }
  | { kind: "cleanup_unconfirmed" };

async function waitForProcessor(
  execution: Promise<ProcessorSettlementV2>,
  controller: AbortController,
  timeoutMs: number,
  stalled: Promise<void>,
  cleanupGraceMs: number,
): Promise<ProcessorCompletionV2> {
  let deadlineTimer: ReturnType<typeof setTimeout> | undefined;
  let abortHandler: (() => void) | undefined;
  const first = await Promise.race([
    execution,
    new Promise<ProcessorCompletionV2>((resolve) => {
      deadlineTimer = setTimeout(() => resolve({ kind: "deadline", stalled: false }), timeoutMs);
    }),
    stalled.then((): ProcessorCompletionV2 => ({ kind: "deadline", stalled: true })),
    new Promise<ProcessorCompletionV2>((resolve) => {
      abortHandler = () => resolve({ kind: "aborted" });
      if (controller.signal.aborted) abortHandler();
      else controller.signal.addEventListener("abort", abortHandler, { once: true });
    }),
  ]);
  if (deadlineTimer) clearTimeout(deadlineTimer);
  if (abortHandler) controller.signal.removeEventListener("abort", abortHandler);
  if (first.kind === "fulfilled" || first.kind === "rejected") return first;

  if (first.kind === "deadline") controller.abort();
  let cleanupTimer: ReturnType<typeof setTimeout> | undefined;
  const cleanup = await Promise.race([
    execution,
    new Promise<ProcessorCompletionV2>((resolve) => {
      cleanupTimer = setTimeout(() => resolve({ kind: "cleanup_unconfirmed" }), cleanupGraceMs);
    }),
  ]);
  if (cleanupTimer) clearTimeout(cleanupTimer);
  if (cleanup.kind === "cleanup_unconfirmed") return cleanup;
  if (first.kind === "deadline") return first;
  return { kind: "aborted" };
}

/** Argumentos opcionales de publicación: sin evidencia no se pasa ninguno. */
function sealedEvidenceArguments({ visualEvidence, clarityEvidence }: PublicAuditProcessorSuccessV2): [
  visual?: readonly PublicAuditSealedVisualEvidenceV1[], clarity?: readonly PublicAuditSealedClarityEvidenceV1[],
] {
  if (clarityEvidence !== undefined) return [visualEvidence ?? [], clarityEvidence];
  return visualEvidence === undefined ? [] : [visualEvidence];
}

async function publishResult(
  claim: PublicAuditJobClaimV2,
  result: PublicAuditProcessorSuccessV2,
  dependencies: PublicAuditWorkerLoopDependenciesV2,
): Promise<void> {
  try {
    const reportId = await dependencies.reportStore.publishV2UnderLease(
      claim.jobId,
      claim.leaseToken,
      { run: result.run, captureFacts: result.captureFacts, report: result.report },
      result.requestedUrl404Context,
      // Las evidencias publicadas se asocian cuando la escritura de evidencias exista (LV7). Hasta entonces, lista vacía.
      [],
      ...sealedEvidenceArguments(result),
    );
    if (reportId !== result.reportId) {
      diagnose(dependencies, claim.jobId, { stage: "publish", code: "public_publish_failed" });
    } else {
      diagnose(dependencies, claim.jobId, reportPublishedEvent(reportId, result.consentDiagnosis?.decision));
    }
  } catch {
    // C4 performs atomic publication. Uncertain outcomes are left for its idempotent retry/recovery path.
    diagnose(dependencies, claim.jobId, { stage: "publish", code: "public_publish_failed" });
  }
}

async function failResult(
  claim: PublicAuditJobClaimV2,
  result: PublicAuditProcessorFailureV2,
  dependencies: PublicAuditWorkerLoopDependenciesV2,
  leaseDurationMs: number,
  state: ClaimStateV2,
): Promise<void> {
  if (!FAILURE_CODES.includes(result.failureCode)) {
    diagnose(dependencies, claim.jobId, { stage: "processor", code: "public_processor_result_invalid" });
    return;
  }
  // La causa de ensamblado se publica antes de la escritura del fallo: sale aunque el lease o el almacén fallen después.
  if (result.assemblyRejection !== undefined) {
    diagnose(dependencies, claim.jobId, {
      stage: "processor", code: "public_assembly_rejected",
      assemblyValidator: result.assemblyRejection.validator, assemblyField: result.assemblyRejection.field,
    });
  }
  let owned: boolean;
  try {
    owned = await dependencies.jobStore.renewLease(claim.jobId, claim.leaseToken, leaseDurationMs);
  } catch {
    state.storeUnavailable = true;
    diagnose(dependencies, claim.jobId, { stage: "fail", code: "public_store_unavailable" });
    return;
  }
  if (!owned) {
    state.leaseLost = true;
    diagnose(dependencies, claim.jobId, { stage: "fail", code: "public_job_lease_lost" });
    return;
  }
  try {
    const failed = await dependencies.jobStore.fail(
      claim.jobId, claim.leaseToken, result.failureCode, publicAuditFailureCategoryOf(result.failureCause),
    );
    if (!failed) diagnose(dependencies, claim.jobId, { stage: "fail", code: "public_fail_rejected" });
  } catch {
    diagnose(dependencies, claim.jobId, { stage: "fail", code: "public_store_unavailable" });
  }
}

function parseClaim(input: unknown): PublicAuditJobClaimV2 | null {
  if (input === null) return null;
  if (!isPlainRecord(input) || !exactKeys(input, ["jobId", "hostname", "profileVersion", "targetUrl", "leaseToken"]) ||
      !isUuid(input.jobId) || input.jobId !== input.jobId.toLowerCase() ||
      !isUuid(input.leaseToken) || input.leaseToken !== input.leaseToken.toLowerCase() ||
      typeof input.hostname !== "string" || parseCanonicalHostname(input.hostname) !== input.hostname ||
      input.profileVersion !== "public-audit-v1" || !validTargetUrl(input.targetUrl, input.hostname)) {
    throw new Error("public_audit_claim_response_invalid");
  }
  return input as PublicAuditJobClaimV2;
}

/** Validación del resultado del procesador antes de publicarlo. Exportada para que el laboratorio ejecute la misma. */
export function parseProcessorResult(input: unknown, claim: PublicAuditJobClaimV2): PublicAuditProcessorResultV2 | null {
  if (!isPlainRecord(input) || input.analysisId !== claim.jobId) return null;
  if (input.outcome === "ready_for_persistence" || input.outcome === "incomplete") {
    const hasDiagnostic = Object.hasOwn(input, "browserDiagnostic");
    const hasConsentDiagnosis = Object.hasOwn(input, "consentDiagnosis");
    // Los dos diagnósticos son internos y acompañan a cualquier resultado: un informe `complete` también los lleva, por
    // ejemplo `after_reject_control_not_found` en un sitio sin opción de rechazo. Solo se exige su forma cerrada.
    const diagnosticValid = !hasDiagnostic || readPublicAuditV2BrowserDiagnostic(input.browserDiagnostic) !== null;
    const consentDiagnosisValid = !hasConsentDiagnosis || readPublicAuditV2ConsentDiagnosis(input.consentDiagnosis) !== null;
    if (!diagnosticValid || !consentDiagnosisValid) return null;
    const hasUnmeasured = Object.hasOwn(input, "transparencyUnmeasured");
    if (hasUnmeasured && !isPublicAuditV2TransparencyUnmeasuredList(input.transparencyUnmeasured)) return null;
    const optionalKeys = [...(hasDiagnostic ? ["browserDiagnostic"] : []), ...(hasConsentDiagnosis ? ["consentDiagnosis"] : []),
      ...(Object.hasOwn(input, "visualEvidence") ? ["visualEvidence"] : []),
      ...(hasUnmeasured ? ["transparencyUnmeasured"] : []),
      ...(Object.hasOwn(input, "clarityEvidence") ? ["clarityEvidence"] : [])];
    if (!exactKeys(input, ["outcome", "analysisId", "runId", "requestId", "reportId", "run", "captureFacts", "report",
      "requestedUrl404Context"], optionalKeys) ||
        !isUuid(input.runId) || !isUuid(input.requestId) || !isUuid(input.reportId) ||
        new Set([claim.jobId, input.runId, input.requestId, input.reportId]).size !== 4 ||
        !isPlainRecord(input.captureFacts) || !isPlainRecord(input.run) || !isPlainRecord(input.report) ||
        !isRequestedUrl404Context(input.requestedUrl404Context, input.requestId, claim.targetUrl)) return null;
    const status = input.outcome === "incomplete" ? "incomplete" : "complete";
    const facts = input.captureFacts;
    const run = input.run;
    const report = input.report;
    if (facts.contractVersion !== 2 || facts.analysisId !== claim.jobId || facts.runId !== input.runId ||
        facts.requestId !== input.requestId || facts.requestedHostname !== claim.hostname ||
        run.policyVersion !== "public-audit-run-v2" || run.runId !== input.runId ||
        run.hostname !== claim.hostname || run.profileVersion !== claim.profileVersion || run.status !== status ||
        report.policyVersion !== "public-audit-published-report-v2" || report.reportId !== input.reportId ||
        report.runId !== input.runId || report.hostname !== claim.hostname || report.profileVersion !== claim.profileVersion ||
        report.status !== status || report.startedAt !== run.startedAt || report.completedAt !== run.completedAt ||
        report.finalHostname !== run.finalHostname || report.finalScheme !== run.finalScheme ||
        typeof run.startedAt !== "string" || typeof run.completedAt !== "string" ||
        !isSealedVisualEvidence(input, report) || !isSealedClarityEvidence(input, report)) return null;
    return input as unknown as PublicAuditProcessorSuccessV2;
  }
  if (input.outcome === "failed" && input.analysisId === claim.jobId &&
      exactKeys(input, ["outcome", "analysisId", "failureCode", "stage"], ["failureCause", "assemblyRejection"]) &&
      FAILURE_CODES.includes(input.failureCode as PublicAuditFailureCodeV1) &&
      isOneOf(["admission", "capture", "deterministic_checks", "luna", "assembly", "cleanup"] as const, input.stage) &&
      (!Object.hasOwn(input, "failureCause") || isOneOf(PUBLIC_AUDIT_FAILURE_CAUSES_V2, input.failureCause)) &&
      (!Object.hasOwn(input, "assemblyRejection") || isAssemblyRejectionV2(input.assemblyRejection))) {
    return input as unknown as PublicAuditProcessorFailureV2;
  }
  return null;
}

/** Las imágenes cifradas acompañan exactamente a un informe que publica sus hashes. */
function isSealedVisualEvidence(input: Record<string, unknown>, report: Record<string, unknown>): boolean {
  if (!Object.hasOwn(input, "visualEvidence")) return !Object.hasOwn(report, "visualEvidence");
  return Object.hasOwn(report, "visualEvidence") && Array.isArray(input.visualEvidence) && input.visualEvidence.length > 0 &&
    input.visualEvidence.every((row) => isPlainRecord(row) && exactKeys(row,
      ["evidenceRef", "load", "region", "url", "capturedAt", "sha256", "iv", "authTag", "ciphertext"]));
}

/** El registro cifrado de Clarity solo acompaña a un informe que dice haber visto la petición. */
function isSealedClarityEvidence(input: Record<string, unknown>, report: Record<string, unknown>): boolean {
  if (!Object.hasOwn(input, "clarityEvidence")) return true;
  return (Object.hasOwn(report, "clarityBeforeChoice") || Object.hasOwn(report, "beforeChoiceConnections")) && Array.isArray(input.clarityEvidence) && input.clarityEvidence.length > 0 &&
    input.clarityEvidence.every((row) => isPlainRecord(row) && exactKeys(row,
      [...(Object.hasOwn(row, "control") ? ["control"] : []), "evidenceRef", "load", "sequence", "observedAt", "bodySha256", "result", "iv", "authTag", "ciphertext"]));
}

function isRequestedUrl404Context(
  input: unknown,
  requestId: string,
  targetUrl: string,
): input is PublicAuditRequestedUrl404AdmissionContextV1 {
  if (!isPlainRecord(input) || !exactKeys(input, ["requestId", "targetUrl", "openedTargetUrls"]) ||
      input.requestId !== requestId || input.targetUrl !== targetUrl || !isPlainRecord(input.openedTargetUrls) ||
      !exactKeys(input.openedTargetUrls, ["reject", "accept_withdraw"])) return false;
  return input.openedTargetUrls.reject === targetUrl && input.openedTargetUrls.accept_withdraw === targetUrl;
}

function parseProgress(input: unknown): PublicAuditJobProgressV2 {
  if (!isPlainRecord(input) || !exactKeys(input, ["stage", "code"]) ||
      !isOneOf(PUBLIC_AUDIT_V2_PROGRESS_STAGES, input.stage) || !isOneOf(PUBLIC_AUDIT_V2_PROGRESS_CODES, input.code)) {
    throw new Error("invalid_public_audit_progress");
  }
  return { stage: input.stage, code: input.code };
}

function validateOptions(
  dependencies: PublicAuditWorkerLoopDependenciesV2,
  leaseDurationMs: number,
  heartbeatIntervalMs: number,
  processorTimeoutMs: number,
  cleanupGraceMs: number,
  idleDelayMs: number,
  errorDelayMs: number,
): void {
  if (!dependencies || !dependencies.jobStore || typeof dependencies.jobStore.claimNext !== "function" ||
      typeof dependencies.jobStore.renewLease !== "function" || typeof dependencies.jobStore.updateProgress !== "function" ||
      typeof dependencies.jobStore.fail !== "function" || !dependencies.reportStore ||
      typeof dependencies.reportStore.publishV2UnderLease !== "function" ||
      typeof dependencies.createProcessor !== "function" ||
      !Number.isSafeInteger(leaseDurationMs) || leaseDurationMs < 30_000 || leaseDurationMs > 600_000 ||
      !Number.isSafeInteger(heartbeatIntervalMs) || heartbeatIntervalMs < 1 || heartbeatIntervalMs >= leaseDurationMs ||
      !Number.isSafeInteger(processorTimeoutMs) || processorTimeoutMs < 1 ||
      !Number.isSafeInteger(cleanupGraceMs) || cleanupGraceMs < 1 || cleanupGraceMs > DEFAULT_CLEANUP_GRACE_MS ||
      !Number.isSafeInteger(idleDelayMs) || idleDelayMs < 1 || !Number.isSafeInteger(errorDelayMs) || errorDelayMs < 1 ||
      dependencies.sleep !== undefined && typeof dependencies.sleep !== "function" ||
      dependencies.onDiagnostic !== undefined && typeof dependencies.onDiagnostic !== "function") {
    throw new Error("public_audit_worker_loop_v2_configuration_invalid");
  }
}

function canFinalizeFailure(shutdownSignal: AbortSignal, state: ClaimStateV2): boolean {
  return !shutdownSignal.aborted && !state.leaseLost && !state.storeUnavailable && !state.progressInvalid;
}

async function waitForDelay(
  sleep: NonNullable<PublicAuditWorkerLoopDependenciesV2["sleep"]>,
  delayMs: number,
  signal: AbortSignal,
): Promise<void> {
  if (signal.aborted) return;
  try { await sleep(delayMs, signal); } catch { /* an aborted wait is terminal; the next poll is bounded */ }
}

async function sleepUntilAborted(delayMs: number, signal: AbortSignal): Promise<void> {
  if (signal.aborted) return;
  await new Promise<void>((resolve) => {
    const timer = setTimeout(finish, delayMs);
    const onAbort = () => finish();
    function finish() {
      clearTimeout(timer);
      signal.removeEventListener("abort", onAbort);
      resolve();
    }
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

function parseCanonicalHostname(input: unknown): string | null {
  try {
    if (typeof input !== "string") return null;
    const hostname = normalizeHostname(input);
    return hostname === input ? hostname : null;
  } catch {
    return null;
  }
}

function validTargetUrl(input: unknown, hostname: string): input is string {
  if (typeof input !== "string" || input.length === 0 || input.length > 2_048) return false;
  try {
    const url = new URL(input);
    return (url.protocol === "http:" || url.protocol === "https:") && url.username === "" && url.password === "" &&
      url.hash === "" && url.href === input && parseCanonicalHostname(url.hostname) === hostname;
  } catch {
    return false;
  }
}

function exactKeys(input: Record<string, unknown>, keys: readonly string[], optionalKeys: readonly string[] = []): boolean {
  const actual = Object.keys(input);
  const allowed = [...keys, ...optionalKeys];
  return actual.every((key) => allowed.includes(key)) && keys.every((key) => Object.hasOwn(input, key));
}

function isPlainRecord(input: unknown): input is Record<string, unknown> {
  return typeof input === "object" && input !== null && !Array.isArray(input) && Object.getPrototypeOf(input) === Object.prototype;
}

function isUuid(input: unknown): input is string {
  return typeof input === "string" && UUID.test(input);
}

function isOneOf<const T extends readonly string[]>(values: T, input: unknown): input is T[number] {
  return typeof input === "string" && values.includes(input);
}

/** Un evento por etapa de consentimiento con códigos y otro con la decisión publicada. Sin etapa no hay evento. */
function diagnoseConsentStage(
  dependencies: PublicAuditWorkerLoopDependenciesV2,
  jobId: string,
  diagnosis: PublicAuditV2ConsentDiagnosis | undefined,
): void {
  if (diagnosis === undefined) return;
  if (diagnosis.codes.length > 0) {
    diagnose(dependencies, jobId, {
      stage: "processor", code: "public_consent_stage_incomplete", browserCodes: [...diagnosis.codes],
      ...(diagnosis.responseShape === undefined ? {} : { responseShape: diagnosis.responseShape }),
    });
  }
  const decision = diagnosis.decision;
  if (decision === null) return;
  diagnose(dependencies, jobId, {
    stage: "processor", code: "public_consent_stage_decided", consentStatus: decision.status, consentMotive: decision.motive,
    ...(decision.detail === null ? {} : { consentDetail: decision.detail }),
  });
}

/** Enlaza el trabajo con el informe publicado y registra la etapa de consentimiento final (`none` sin etapa). */
function reportPublishedEvent(
  reportId: string,
  decision: PublicAuditV2ConsentDecisionSummary | null | undefined,
): PublicAuditWorkerLoopEventV2 {
  if (decision === undefined || decision === null) return { stage: "publish", code: "public_report_published", reportId, consentStatus: "none" };
  return { stage: "publish", code: "public_report_published", reportId, consentStatus: decision.status, consentMotive: decision.motive };
}

function diagnose(
  dependencies: PublicAuditWorkerLoopDependenciesV2,
  jobId: string | undefined,
  event: PublicAuditWorkerLoopEventV2,
): void {
  const diagnostic: PublicAuditWorkerLoopDiagnosticV2 = jobId === undefined ? event : { ...event, jobId };
  try { dependencies.onDiagnostic?.(diagnostic); } catch { /* diagnostics cannot change terminal behavior */ }
}
