import { normalizeHostname, parseScanTargetUrl, type PublicAuditRequestedUrl404AdmissionContextV1 } from "@desarrolloseguro/core";
import { requireValidatedPublicAuditCaptureBundleV2, type PublicAuditCaptureBundleV2 } from "./public-audit-capture-bundle-v2.js";
import type { PublicAuditProcessorClaimV2, PublicAuditProcessorResultV2, PublicAuditJobProgressV2 } from "./public-audit-worker-loop-v2.js";
import type { PublicAuditRunComposerV2Result } from "./public-audit-run-composer-v2.js";
import type { PublicAuditRunLunaAnalysisResultV2 } from "./public-audit-run-luna-analysis-v2.js";
import type { PublicAuditReportComposerV2Input, PublicAuditReportComposerV2Result } from "./public-audit-report-composer-v2.js";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
const CLAIM_KEYS = ["jobId", "analysisId", "hostname", "profileVersion", "targetUrl", "leaseToken"];
const DEPENDENCY_KEYS = ["createId", "now", "nowDate", "timeoutMs", "cleanupGraceMs", "budget", "admission", "capture", "runComposer", "luna", "assessment", "finalRunComposer", "reportComposer", "cleanup"];
const REPORT_INPUT_KEYS = ["findings", "factGroups", "sources", "legalConsequences", "diagnostics", "limitations", "summaryCode"];
const SUMMARY_CODES = ["audit_complete", "audit_incomplete", "accredited_findings", "confirmed_legal_violation"] as const;
const PROCESSOR_TIMEOUT_MAX_MS = 300_000;
const CLEANUP_GRACE_MAX_MS = 30_000;

export type PublicAuditProcessorV2Ids = {
  analysisId: string;
  runId: string;
  requestId: string;
  reportId: string;
  findingId: string;
};

export type PublicAuditProcessorV2AdmissionResult = {
  requestedUrl404Context: PublicAuditRequestedUrl404AdmissionContextV1;
};

export type PublicAuditProcessorV2AssessmentResult = {
  finalRunInput: unknown;
  reportInput: Omit<PublicAuditReportComposerV2Input, "runComposition" | "reportId" | "modelAdvisories">;
};

export type PublicAuditProcessorV2Dependencies = {
  createId(): string;
  now(): number;
  nowDate(): Date;
  timeoutMs: number;
  cleanupGraceMs: number;
  budget: { reserve(byteLength: number): unknown };
  admission: { execute(input: {
    claim: PublicAuditProcessorClaimV2;
    requestId: string;
    signal: AbortSignal;
    deadlineAt: number;
    markCleanupRequired(): void;
  }): Promise<PublicAuditProcessorV2AdmissionResult> };
  capture: { execute(input: {
    claim: PublicAuditProcessorClaimV2;
    ids: PublicAuditProcessorV2Ids;
    admission: PublicAuditProcessorV2AdmissionResult;
    signal: AbortSignal;
    deadlineAt: number;
    reserveBytes(byteLength: number): void;
    markCleanupRequired(): void;
  }): Promise<{ bundle: PublicAuditCaptureBundleV2 }> };
  runComposer: { execute(input: {
    claim: PublicAuditProcessorClaimV2;
    ids: PublicAuditProcessorV2Ids;
    bundle: PublicAuditCaptureBundleV2;
    startedAt: string;
    signal: AbortSignal;
    deadlineAt: number;
  }): Promise<PublicAuditRunComposerV2Result> };
  luna: { execute(input: {
    runComposition: PublicAuditRunComposerV2Result;
    signal: AbortSignal;
    deadlineAt: number;
    reserveBytes(byteLength: number): void;
  }): Promise<PublicAuditRunLunaAnalysisResultV2> };
  assessment: { execute(input: {
    claim: PublicAuditProcessorClaimV2;
    ids: PublicAuditProcessorV2Ids;
    runComposition: PublicAuditRunComposerV2Result;
    luna: PublicAuditRunLunaAnalysisResultV2;
    admission: PublicAuditProcessorV2AdmissionResult;
    signal: AbortSignal;
    reserveBytes(byteLength: number): void;
  }): Promise<PublicAuditProcessorV2AssessmentResult> };
  finalRunComposer: { execute(input: {
    claim: PublicAuditProcessorClaimV2;
    ids: PublicAuditProcessorV2Ids;
    bundle: PublicAuditCaptureBundleV2;
    initialRunComposition: PublicAuditRunComposerV2Result;
    luna: PublicAuditRunLunaAnalysisResultV2;
    finalRunInput: unknown;
    startedAt: string;
    completedAt: string;
    signal: AbortSignal;
    deadlineAt: number;
  }): Promise<PublicAuditRunComposerV2Result> };
  reportComposer: {
    compose(input: PublicAuditReportComposerV2Input, admissionContext: PublicAuditRequestedUrl404AdmissionContextV1): PublicAuditReportComposerV2Result;
  };
  cleanup: { execute(input: { ids: PublicAuditProcessorV2Ids; signal: AbortSignal }): Promise<void> };
};

/** Orchestrates the public V2 ports. It does not implement admission, scoring, evidence, persistence or runtime I/O. */
export function createPublicAuditProcessorV2(
  dependencies: PublicAuditProcessorV2Dependencies,
  onProgress: (progress: PublicAuditJobProgressV2) => void,
): { execute(claimInput: unknown, signal: AbortSignal): Promise<PublicAuditProcessorResultV2> } {
  validateDependencies(dependencies, onProgress);
  return {
    async execute(claimInput, outerSignal) {
      let claim: PublicAuditProcessorClaimV2;
      try { claim = parseClaim(claimInput); } catch { return failed("admission", "capture_failed"); }
      const start = safeNow(dependencies.now);
      if (!Number.isFinite(start) || start < 0) return failed("admission", "capture_failed");
      let ids: PublicAuditProcessorV2Ids;
      try { ids = createIds(claim.analysisId, dependencies.createId); } catch { return failed("admission", "capture_failed"); }
      const deadlineAt = start + dependencies.timeoutMs;
      if (!Number.isFinite(deadlineAt)) return failed("admission", "capture_failed");
      const startedAt = safeDate(dependencies.nowDate);
      if (startedAt === null) return failed("admission", "capture_failed", ids);
      let control: { signal: AbortSignal; dispose(): void };
      try { control = createExecutionControl(outerSignal, dependencies.timeoutMs); }
      catch { return failed("admission", "capture_failed", ids); }
      let cleanupRequired = false;
      let currentStage: PublicAuditProcessorFailureStage = "admission";
      let primaryFailure: { stage: PublicAuditProcessorFailureStage; failureCode: PublicAuditProcessorFailureCode } | undefined;
      let admission: PublicAuditProcessorV2AdmissionResult | undefined;
      let bundle: PublicAuditCaptureBundleV2 | undefined;
      let result: PublicAuditProcessorResultV2 | undefined;

      const markCleanupRequired = (): void => { cleanupRequired = true; };
      const reserveBytes = dependencies.budget.reserve;
      const report = (stage: PublicAuditJobProgressV2["stage"], code: PublicAuditJobProgressV2["code"]): void => {
        onProgress({ stage, code });
      };
      const step = async <T>(
        stage: PublicAuditProcessorFailureStage,
        progressStage: PublicAuditJobProgressV2["stage"],
        failureCode: PublicAuditProcessorFailureCode,
        operation: () => Promise<T>,
        notify = true,
      ): Promise<T> => {
        currentStage = stage;
        assertActive(control.signal, deadlineAt, dependencies.now, stage);
        if (notify) report(progressStage, "started");
        try {
          const value = await operation();
          assertActive(control.signal, deadlineAt, dependencies.now, stage);
          if (notify) report(progressStage, "completed");
          return value;
        } catch (error) {
          if (error instanceof ProcessorFailure) throw error;
          throw new ProcessorFailure(stage, failureCode);
        }
      };

      try {
        admission = await step("admission", "target_resolution", "capture_failed", () => dependencies.admission.execute({
          claim, requestId: ids.requestId, signal: control.signal, deadlineAt, markCleanupRequired,
        }));
        validateAdmission(admission, claim, ids.requestId);

        currentStage = "capture";
        markCleanupRequired();
        bundle = await step("capture", "capture", "capture_failed", () => dependencies.capture.execute({
          claim, ids, admission: admission!, signal: control.signal, deadlineAt, reserveBytes, markCleanupRequired,
        }).then(({ bundle: captureBundle }) => requireBundle(captureBundle, claim, ids)));

        const initialRunComposition = await step("deterministic_checks", "navigation", "deterministic_check_failed", () =>
          dependencies.runComposer.execute({ claim, ids, bundle: bundle!, startedAt, signal: control.signal, deadlineAt })
            .then((composition) => validateRunComposition(composition, claim, ids, bundle!)));

        const luna = await step("luna", "luna_analysis", "luna_unavailable", () =>
          dependencies.luna.execute({ runComposition: initialRunComposition, signal: control.signal, deadlineAt, reserveBytes })
            .then((analysis) => validateLunaAnalysis(analysis)));
        if (luna.status !== "completed") throw new ProcessorFailure("luna", "luna_unavailable");

        const assessment = await step("deterministic_checks", "deterministic_checks", "deterministic_check_failed", () =>
          dependencies.assessment.execute({ claim, ids, runComposition: initialRunComposition, luna, admission: admission!,
            signal: control.signal, reserveBytes }));
        try { validateAssessment(assessment); }
        catch { throw new ProcessorFailure("assembly", "report_validation_failed"); }
        const completedAt = safeDate(dependencies.nowDate);
        if (completedAt === null) throw new ProcessorFailure("assembly", "report_validation_failed");

        report("assembly", "started");
        const finalRunComposition = await step("assembly", "assembly", "report_validation_failed", () =>
          dependencies.finalRunComposer.execute({ claim, ids, bundle: bundle!, initialRunComposition, luna,
            finalRunInput: assessment.finalRunInput, startedAt, completedAt, signal: control.signal, deadlineAt })
            .then((composition) => validateRunComposition(composition, claim, ids, bundle!)), false);
        const reportInput = {
          runComposition: finalRunComposition,
          reportId: ids.reportId,
          ...assessment.reportInput,
          modelAdvisories: luna.modelAdvisories,
        } as PublicAuditReportComposerV2Input;
        const composed = await step("assembly", "assembly", "report_validation_failed", async () => {
          const output = await dependencies.reportComposer.compose(reportInput, admission!.requestedUrl404Context);
          return validateReportComposition(output, finalRunComposition, claim, ids);
        }, false);
        report("assembly", "completed");
        result = {
          outcome: composed.report.status === "incomplete" || composed.run.status === "incomplete" ? "incomplete" : "ready_for_persistence",
          analysisId: ids.analysisId, runId: ids.runId, requestId: ids.requestId, reportId: ids.reportId,
          run: composed.run as unknown as Record<string, unknown>, captureFacts: bundle!.deterministicFacts,
          report: composed.report as unknown as Record<string, unknown>,
          requestedUrl404Context: admission.requestedUrl404Context,
        };
      } catch (error) {
        primaryFailure = error instanceof ProcessorFailure
          ? { stage: error.stage, failureCode: error.failureCode }
          : { stage: currentStage, failureCode: failureCodeForStage(currentStage) };
      } finally {
        control.dispose();
        if (cleanupRequired) {
          try { await cleanupWithinGrace(dependencies.cleanup.execute({ ids, signal: createCleanupSignal(dependencies.cleanupGraceMs) }), dependencies.cleanupGraceMs); }
          catch { primaryFailure = { stage: "cleanup", failureCode: "capture_failed" }; result = undefined; }
        }
      }
      return primaryFailure ? failed(primaryFailure.stage, primaryFailure.failureCode, ids) : result ?? failed("assembly", "report_validation_failed", ids);
    },
  };
}

type PublicAuditProcessorFailureStage = "admission" | "capture" | "deterministic_checks" | "luna" | "assembly" | "cleanup";
type PublicAuditProcessorFailureCode = "capture_failed" | "deterministic_check_failed" | "luna_unavailable" | "report_validation_failed" | "lease_expired";

class ProcessorFailure extends Error {
  constructor(readonly stage: PublicAuditProcessorFailureStage, readonly failureCode: PublicAuditProcessorFailureCode) { super(failureCode); }
}

function parseClaim(value: unknown): PublicAuditProcessorClaimV2 {
  if (!isRecord(value) || !exactKeys(value, CLAIM_KEYS) || !isUuid(value.analysisId) || !isUuid(value.jobId) ||
      value.analysisId !== value.jobId ||
      !isUuid(value.leaseToken) || value.profileVersion !== "public-audit-v1" || typeof value.hostname !== "string" ||
      typeof value.targetUrl !== "string" || normalizeHostname(value.hostname) !== value.hostname ||
      parseScanTargetUrl(value.targetUrl).hostname !== value.hostname) throw new Error("invalid");
  return value as unknown as PublicAuditProcessorClaimV2;
}

function createIds(analysisId: string, createId: () => string): PublicAuditProcessorV2Ids {
  const values = [createId(), createId(), createId(), createId()];
  if (values.some((value) => !isUuidV4(value)) || new Set([analysisId, ...values]).size !== 5) throw new Error("invalid");
  return { analysisId, runId: values[0]!, requestId: values[1]!, reportId: values[2]!, findingId: values[3]! };
}

function validateAdmission(
  value: unknown,
  claim: PublicAuditProcessorClaimV2,
  requestId: string,
): asserts value is PublicAuditProcessorV2AdmissionResult {
  if (!isRecord(value) || !exactKeys(value, ["requestedUrl404Context"]) || !isRecord(value.requestedUrl404Context)) invalid();
  const context = value.requestedUrl404Context;
  if (!exactKeys(context, ["requestId", "targetUrl", "openedTargetUrls"]) || context.requestId !== requestId ||
      context.targetUrl !== claim.targetUrl || !isRecord(context.openedTargetUrls) ||
      !exactKeys(context.openedTargetUrls, ["reject", "accept_withdraw"]) ||
      context.openedTargetUrls.reject !== claim.targetUrl || context.openedTargetUrls.accept_withdraw !== claim.targetUrl) invalid();
}

function requireBundle(value: unknown, claim: PublicAuditProcessorClaimV2, ids: PublicAuditProcessorV2Ids): PublicAuditCaptureBundleV2 {
  const bundle = requireValidatedPublicAuditCaptureBundleV2(value);
  if (bundle.analysisId !== ids.analysisId || bundle.runId !== ids.runId || bundle.requestId !== ids.requestId ||
      bundle.requestedHostname !== claim.hostname) invalid();
  return bundle;
}

function validateRunComposition(
  value: unknown,
  claim: PublicAuditProcessorClaimV2,
  ids: PublicAuditProcessorV2Ids,
  bundle: PublicAuditCaptureBundleV2,
): PublicAuditRunComposerV2Result {
  if (!isRecord(value) || !exactKeys(value, ["run", "captureFacts", "evidence", "recipientObservationStatus", "dataFlows"]) ||
      !isRecord(value.run) || value.run.runId !== ids.runId || value.run.hostname !== claim.hostname ||
      !Array.isArray(value.evidence) || value.recipientObservationStatus !== "unknown" ||
      !Array.isArray(value.dataFlows) || value.dataFlows.length !== 0 ||
      value.captureFacts !== bundle.deterministicFacts) invalid();
  return value as unknown as PublicAuditRunComposerV2Result;
}

function validateLunaAnalysis(value: unknown): PublicAuditRunLunaAnalysisResultV2 {
  if (!isRecord(value) || !exactKeys(value, ["status", "manifest", "investigation", "modelAdvisories"]) ||
      !["completed", "cancelled"].includes(String(value.status)) || !Array.isArray(value.modelAdvisories)) invalid();
  return value as unknown as PublicAuditRunLunaAnalysisResultV2;
}

function validateAssessment(value: unknown): asserts value is PublicAuditProcessorV2AssessmentResult {
  if (!isRecord(value) || !exactKeys(value, ["finalRunInput", "reportInput"]) || !isRecord(value.reportInput) ||
      !exactKeys(value.reportInput, REPORT_INPUT_KEYS) || !Array.isArray(value.reportInput.findings) ||
      !Array.isArray(value.reportInput.factGroups) || !Array.isArray(value.reportInput.sources) ||
      !Array.isArray(value.reportInput.legalConsequences) || !oneOf(SUMMARY_CODES, value.reportInput.summaryCode) ||
      !isRecord(value.reportInput.diagnostics) || !Array.isArray(value.reportInput.limitations)) invalid();
}

function validateReportComposition(
  value: unknown,
  runComposition: PublicAuditRunComposerV2Result,
  claim: PublicAuditProcessorClaimV2,
  ids: PublicAuditProcessorV2Ids,
): PublicAuditReportComposerV2Result {
  if (!isRecord(value) || !exactKeys(value, ["run", "report"]) || value.run !== runComposition.run ||
      !isRecord(value.report) || value.report.reportId !== ids.reportId || value.report.runId !== ids.runId ||
      value.report.hostname !== claim.hostname || !["complete", "incomplete"].includes(String(value.report.status))) invalid();
  return value as unknown as PublicAuditReportComposerV2Result;
}

function createExecutionControl(outerSignal: AbortSignal, timeoutMs: number): { signal: AbortSignal; dispose(): void } {
  if (!isAbortSignal(outerSignal)) throw new Error("public_audit_processor_v2_signal_invalid");
  const controller = new AbortController();
  const abort = () => controller.abort();
  outerSignal.addEventListener("abort", abort, { once: true });
  if (outerSignal.aborted) abort();
  const timer = setTimeout(abort, timeoutMs);
  return { signal: controller.signal, dispose: () => { clearTimeout(timer); outerSignal.removeEventListener("abort", abort); } };
}

function createCleanupSignal(graceMs: number): AbortSignal {
  const controller = new AbortController();
  setTimeout(() => controller.abort(), graceMs).unref?.();
  return controller.signal;
}

async function cleanupWithinGrace(promise: Promise<void>, graceMs: number): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([promise, new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error("cleanup_timeout")), graceMs);
    })]);
  } finally { if (timer) clearTimeout(timer); }
}

function assertActive(
  signal: AbortSignal,
  deadlineAt: number,
  now: () => number,
  stage: PublicAuditProcessorFailureStage,
): void {
  if (signal.aborted) throw new ProcessorFailure(stage, "lease_expired");
  const currentTime = safeNow(now);
  if (!Number.isFinite(currentTime) || currentTime < 0 || currentTime >= deadlineAt) {
    throw new ProcessorFailure(stage, failureCodeForStage(stage));
  }
}

function safeNow(now: () => number): number {
  try { return now(); } catch { return Number.NaN; }
}

function safeDate(nowDate: () => Date): string | null {
  try {
    const date = nowDate();
    return date instanceof Date && Number.isFinite(date.getTime()) ? date.toISOString() : null;
  } catch { return null; }
}

function failureCodeForStage(stage: PublicAuditProcessorFailureStage): PublicAuditProcessorFailureCode {
  if (stage === "luna") return "luna_unavailable";
  if (stage === "deterministic_checks") return "deterministic_check_failed";
  if (stage === "assembly") return "report_validation_failed";
  return "capture_failed";
}

function failed(
  stage: PublicAuditProcessorFailureStage,
  failureCode: PublicAuditProcessorFailureCode,
  ids?: PublicAuditProcessorV2Ids,
): PublicAuditProcessorResultV2 {
  return { outcome: "failed", analysisId: ids?.analysisId ?? "00000000-0000-4000-8000-000000000000", failureCode, stage };
}

function validateDependencies(dependencies: PublicAuditProcessorV2Dependencies, onProgress: unknown): void {
  if (!isRecord(dependencies) || !exactKeys(dependencies, DEPENDENCY_KEYS) || typeof dependencies.createId !== "function" ||
      typeof dependencies.now !== "function" || typeof dependencies.nowDate !== "function" || !Number.isSafeInteger(dependencies.timeoutMs) || dependencies.timeoutMs < 1 ||
      dependencies.timeoutMs > PROCESSOR_TIMEOUT_MAX_MS || !Number.isSafeInteger(dependencies.cleanupGraceMs) ||
      dependencies.cleanupGraceMs < 1 || dependencies.cleanupGraceMs > CLEANUP_GRACE_MAX_MS ||
      !isRecord(dependencies.budget) || typeof dependencies.budget.reserve !== "function" ||
      !isPort(dependencies.admission, ["execute"]) || !isPort(dependencies.capture, ["execute"]) ||
      !isPort(dependencies.runComposer, ["execute"]) || !isPort(dependencies.luna, ["execute"]) ||
      !isPort(dependencies.assessment, ["execute"]) || !isPort(dependencies.finalRunComposer, ["execute"]) ||
      !isPort(dependencies.reportComposer, ["compose"]) || !isPort(dependencies.cleanup, ["execute"]) || typeof onProgress !== "function") {
    throw new Error("public_audit_processor_v2_dependencies_invalid");
  }
}

function isPort(value: unknown, keys: readonly string[]): boolean {
  return isRecord(value) && exactKeys(value, keys) && keys.every((key) => typeof value[key] === "function");
}

function isAbortSignal(value: unknown): value is AbortSignal {
  return value !== null && typeof value === "object" && !Array.isArray(value) &&
    typeof (value as AbortSignal).aborted === "boolean" && typeof (value as AbortSignal).addEventListener === "function" &&
    typeof (value as AbortSignal).removeEventListener === "function";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value) &&
    (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null);
}

function exactKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  const actual = Reflect.ownKeys(value);
  return actual.length === keys.length && actual.every((key) => typeof key === "string" && keys.includes(key));
}

function oneOf<T extends string>(values: readonly T[], value: unknown): value is T {
  return typeof value === "string" && values.includes(value as T);
}

function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID.test(value) && value === value.toLowerCase();
}

function isUuidV4(value: unknown): value is string {
  return typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u.test(value);
}

function invalid(): never { throw new Error("public_audit_processor_v2_protocol_invalid"); }
