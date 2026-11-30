import {
  assessProcessorTransparency,
  parseProcessorTransparencyAssessment,
  type ProcessorTransparencyAssessment,
} from "@desarrolloseguro/core";
import {
  PROCESSOR_AUDITOR_INTERNAL_AUDIT_TIMEOUT_MS,
  PROCESSOR_AUDITOR_MAX_STANDARD_TIMEOUT_MS,
  ProcessorAuditorTransport,
  type ProcessorAuditorTransportFailureCode,
} from "./processor-auditor-transport.js";
import {
  parseProcessorAuditorInternalAuditResponse,
  type ProcessorAuditorInternalAuditOutcome,
  type ProcessorAuditorInternalAuditResponseError,
} from "./processor-auditor-internal-audit-result.js";

const DEFAULT_TIMEOUT_MS = 8_000;
const AUDITOR_ERROR = assessProcessorTransparency({ status: "auditor_error" });
export type ProcessorAuditorInternalAuditReadResult =
  | { kind: "execution"; requestId: string; result: ProcessorAuditorInternalAuditOutcome }
  | {
    kind: "transport_failure";
    requestId: string;
    code: ProcessorAuditorTransportFailureCode | ProcessorAuditorInternalAuditResponseError;
  };

export type ProcessorAuditorClientOptions = {
  socketPath: string;
  expectedSocketUid: number;
  expectedSocketGid: number;
  timeoutMs?: number;
};

export class ProcessorAuditorClient {
  private readonly timeoutMs: number;
  private readonly transport: ProcessorAuditorTransport;

  constructor(options: ProcessorAuditorClientOptions) {
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    if (!options.socketPath || !Number.isSafeInteger(options.expectedSocketUid) || options.expectedSocketUid < 0 ||
        !Number.isSafeInteger(options.expectedSocketGid) || options.expectedSocketGid < 0 ||
        !Number.isSafeInteger(this.timeoutMs) || this.timeoutMs < 1 || this.timeoutMs > PROCESSOR_AUDITOR_MAX_STANDARD_TIMEOUT_MS) {
      throw new Error("processor_auditor_client_config_invalid");
    }
    this.transport = new ProcessorAuditorTransport(options);
  }

  async read(signal?: AbortSignal): Promise<ProcessorTransparencyAssessment> {
    const value = await this.transport.request("read_processor_transparency", this.timeoutMs, signal);
    if (!isRecord(value) || !hasExactKeys(value, ["protocolVersion", "requestId", "assessment"]) ||
        value.protocolVersion !== 1 || typeof value.requestId !== "string") return AUDITOR_ERROR;
    try {
      return parseProcessorTransparencyAssessment(value.assessment) ?? AUDITOR_ERROR;
    } catch {
      return AUDITOR_ERROR;
    }
  }

  async readInternalAuditResult(signal?: AbortSignal): Promise<ProcessorAuditorInternalAuditReadResult> {
    const transport = await this.transport.requestWithDiagnostics(
      "read_internal_audit_public_summary",
      PROCESSOR_AUDITOR_INTERNAL_AUDIT_TIMEOUT_MS,
      signal,
    );
    if (transport.kind === "failure") {
      return { kind: "transport_failure", requestId: transport.requestId, code: transport.code };
    }
    const parsed = parseProcessorAuditorInternalAuditResponse(transport.value, transport.requestId);
    if ("error" in parsed) {
      return { kind: "transport_failure", requestId: transport.requestId, code: parsed.error };
    }
    const result: ProcessorAuditorInternalAuditOutcome = parsed.response.outcome === "completed"
      ? {
        outcome: "completed",
        completedOperations: parsed.response.completedOperations,
        totalOperations: parsed.response.totalOperations,
        summary: parsed.response.summary,
      }
      : {
        outcome: "failed",
        completedOperations: parsed.response.completedOperations,
        totalOperations: parsed.response.totalOperations,
        reasonCode: parsed.response.reasonCode,
        ...(parsed.response.failedOperation === undefined ? {} : { failedOperation: parsed.response.failedOperation }),
      };
    return { kind: "execution", requestId: transport.requestId, result };
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasExactKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  const compareKeys = (left: string, right: string) => left.localeCompare(right, "en");
  const actual = Object.keys(value).sort(compareKeys);
  const expected = [...keys].sort(compareKeys);
  return actual.length === expected.length && actual.every((key, index) => key === expected[index]);
}
