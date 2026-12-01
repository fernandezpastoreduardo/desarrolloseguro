import { describe, expect, it, vi } from "vitest";
import { createRuntimeCoordinatorTraceWriter } from "./runtime-coordinator-trace.js";

describe("runtime coordinator trace", () => {
  it("writes only safe request correlation and categorical fields", () => {
    const write = vi.fn();
    const trace = createRuntimeCoordinatorTraceWriter(write);

    trace({
      type: "runtime_coordinator_trace",
      requestId: "11111111-1111-4111-8111-111111111111",
      phase: "runner_failed",
      failureDiagnostic: { stage: "executor", code: "executor_application_failed" },
    });

    expect(write).toHaveBeenCalledOnce();
    expect(JSON.parse(write.mock.calls[0]?.[0] ?? "{}")).toEqual({
      type: "runtime_coordinator_trace",
      requestId: "11111111-1111-4111-8111-111111111111",
      phase: "runner_failed",
      failureDiagnostic: { stage: "executor", code: "executor_application_failed" },
    });
  });

  it("drops malformed identifiers and fields that could carry raw errors", () => {
    const write = vi.fn();
    const trace = createRuntimeCoordinatorTraceWriter(write);

    trace({
      type: "runtime_coordinator_trace",
      requestId: "sample.example.net/private?token=secret",
      phase: "request_accepted",
    });
    trace({
      type: "runtime_coordinator_trace",
      requestId: "11111111-1111-4111-8111-111111111111",
      phase: "request_accepted",
      failureDiagnostic: { stage: "private error text", code: "executor_application_failed" },
    });

    expect(write).not.toHaveBeenCalled();
  });
});
