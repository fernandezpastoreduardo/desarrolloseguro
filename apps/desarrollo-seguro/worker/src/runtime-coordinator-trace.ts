export const RUNTIME_COORDINATOR_TRACE_PHASES = [
  "request_accepted",
  "runner_started",
  "runner_completed",
  "runner_failed",
  "response_sent",
] as const;

export type RuntimeCoordinatorTracePhase = (typeof RUNTIME_COORDINATOR_TRACE_PHASES)[number];

export type RuntimeCoordinatorTrace = {
  type: "runtime_coordinator_trace";
  requestId: string;
  phase: RuntimeCoordinatorTracePhase;
  failureDiagnostic?: { stage: string; code: string };
};

export type RuntimeCoordinatorTraceWriter = (event: RuntimeCoordinatorTrace) => void;

const REQUEST_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const DIAGNOSTIC_STAGE_PATTERN = /^[a-z][a-z0-9_]{0,63}$/;
const DIAGNOSTIC_CODE_PATTERN = /^[a-z][a-z0-9_]{0,63}$/;

/** Emits only protocol correlation and allowlisted categorical failure data. */
export function createRuntimeCoordinatorTraceWriter(
  write: (line: string) => void = (line) => process.stderr.write(line),
): RuntimeCoordinatorTraceWriter {
  return (event) => {
    if (!isSafeTrace(event)) return;
    try {
      const diagnostic = event.failureDiagnostic
        ? parseScanFailureDiagnostic(event.failureDiagnostic)
        : null;
      const safeEvent: RuntimeCoordinatorTrace = {
        type: "runtime_coordinator_trace",
        requestId: event.requestId,
        phase: event.phase,
        ...(diagnostic ? { failureDiagnostic: { stage: diagnostic.stage, code: diagnostic.code } } : {}),
      };
      write(`${JSON.stringify(safeEvent)}\n`);
    } catch {
      // Logging must not alter coordinator execution.
    }
  };
}

export function isSafeRuntimeCoordinatorTrace(event: RuntimeCoordinatorTrace): boolean {
  return isSafeTrace(event);
}

function isSafeTrace(event: RuntimeCoordinatorTrace): boolean {
  return event.type === "runtime_coordinator_trace" &&
    REQUEST_ID_PATTERN.test(event.requestId) &&
    RUNTIME_COORDINATOR_TRACE_PHASES.includes(event.phase) &&
    (event.failureDiagnostic === undefined || (
      DIAGNOSTIC_STAGE_PATTERN.test(event.failureDiagnostic.stage) &&
      DIAGNOSTIC_CODE_PATTERN.test(event.failureDiagnostic.code) &&
      parseScanFailureDiagnostic(event.failureDiagnostic) !== null
    ));
}
import { parseScanFailureDiagnostic } from "@desarrolloseguro/core";
