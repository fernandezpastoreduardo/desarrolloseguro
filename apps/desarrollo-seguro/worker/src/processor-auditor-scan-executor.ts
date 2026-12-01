import type { ClaimedScanJob } from "@desarrolloseguro/persistence";
import type { ScanExecutor } from "./scan-job-processor.js";
import {
  toInternalAuditPublicSummary,
  type InternalAuditDiagnostic,
  type PublicAuditProgressEvent,
} from "@desarrolloseguro/core";
import { ProcessorAuditorClient } from "./processor-auditor-client.js";
import { assessDevelopmentSecurityProcessorRegistry } from "@desarrolloseguro/core";
import { DEVELOPMENT_SECURITY_PROCESSOR_REGISTRY } from "./development-security-processor-registry.js";
import type { ScanExecutorResult } from "./public-policy-document-boundary.js";
import { withScanFailureStage } from "./runtime-diagnostics.js";
import { createJsonLineInternalAuditDiagnostic, type InternalAuditDiagnosticEvent } from "./internal-audit-diagnostic-telemetry.js";

export class ProcessorAuditorScanExecutor implements ScanExecutor {
  constructor(
    private readonly scanExecutor: ScanExecutor,
    private readonly auditor: ProcessorAuditorClient,
    private readonly deploymentRevision: string,
    private readonly writeInternalAuditDiagnostic: (event: InternalAuditDiagnosticEvent) => void = createJsonLineInternalAuditDiagnostic(),
  ) {}

  assertReady(): Promise<void> {
    return this.scanExecutor.assertReady?.() ?? Promise.resolve();
  }

  async execute(
    job: ClaimedScanJob,
    signal: AbortSignal,
    onProgress?: (event: PublicAuditProgressEvent) => Promise<void>,
  ): Promise<ScanExecutorResult> {
    const result = await withScanFailureStage("scan_runtime_executor", () =>
      this.scanExecutor.execute(job, signal, onProgress));
    if (job.hostname === "desarrolloseguro.org") {
      const processorTransparencyAssessment = await withScanFailureStage(
        "processor_registry_assessment",
        () => assessDevelopmentSecurityProcessorRegistry({
          deploymentRevision: this.deploymentRevision,
          registryRevision: DEVELOPMENT_SECURITY_PROCESSOR_REGISTRY.revision,
          processors: DEVELOPMENT_SECURITY_PROCESSOR_REGISTRY.processors,
        }),
      );
      return { ...result, processorTransparencyAssessment };
    }
    if (job.hostname !== "grumphya.com") return result;
    const processorTransparencyAssessment = await withScanFailureStage(
      "processor_auditor_read",
      () => this.auditor.read(signal),
    );
    const internalAuditRead = await withScanFailureStage(
      "internal_audit_summary",
      () => this.auditor.readInternalAuditResult(signal),
    );
    const internalAuditDiagnostic = toInternalAuditDiagnostic(internalAuditRead);
    this.writeInternalAuditDiagnostic({
      type: "internal_audit_diagnostic",
      requestId: internalAuditRead.requestId,
      diagnostic: internalAuditDiagnostic,
    });
    const internalAuditSummary = internalAuditRead.kind === "execution" && internalAuditRead.result.outcome === "completed"
      ? internalAuditRead.result.summary
      : toInternalAuditPublicSummary(null);
    return {
      ...result,
      processorTransparencyAssessment,
      internalAuditSummary,
      internalAuditDiagnostic: { policyVersion: "internal-audit-diagnostic-v1", ...internalAuditDiagnostic },
    };
  }
}

function toInternalAuditDiagnostic(
  result: Awaited<ReturnType<ProcessorAuditorClient["readInternalAuditResult"]>>,
): InternalAuditDiagnostic {
  if (result.kind === "transport_failure") {
    const protocolFailure = result.code === "response_invalid" || result.code === "protocol_version_unsupported";
    return {
      status: "transport_failure",
      stage: protocolFailure ? "protocol" : "transport",
      completedOperations: null,
      totalOperations: null,
      transportFailureCode: result.code,
    };
  }
  if (result.result.outcome === "completed") {
    return {
      status: "completed",
      stage: "complete",
      completedOperations: result.result.completedOperations,
      totalOperations: result.result.totalOperations,
      summaryStatus: result.result.summary.status,
    };
  }
  return {
    status: "failed",
    stage: result.result.reasonCode === "internal_audit_disabled" ? "configuration" : "runtime",
    counts: {
      completedOperations: result.result.completedOperations,
      totalOperations: result.result.totalOperations,
    },
    reasonCode: result.result.reasonCode,
    ...(result.result.failedOperation === undefined ? {} : { failedOperation: result.result.failedOperation }),
  };
}
