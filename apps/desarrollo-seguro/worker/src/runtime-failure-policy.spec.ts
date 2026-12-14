import { describe, expect, it } from "vitest";
import {
  getRuntimeDiagnosticCode,
  getRuntimeFailureCode,
  getStartupDiagnosticStage,
  runRuntimePhase,
  withRuntimeBoundaryDiagnostic,
} from "./runtime-failure-policy.js";
import { attachScanFailureDiagnostic } from "./runtime-diagnostics.js";

describe("runtime failure policy", () => {
  it.each([
    ["runtime_broker_ready_timeout", "broker_failed"],
    ["runtime_broker_unmapped_code", "broker_failed"],
    ["executor_failed", "executor_failed"],
    ["runtime_coordinator_unavailable", "coordinator_unavailable"],
    ["runtime_coordinator_socket_untrusted", "coordinator_socket_untrusted"],
    ["runtime_volume_prepare_failed", "runtime_volume_failed"],
    ["runtime_cleanup_failed", "runtime_volume_failed"],
    ["egress_proxy_ready_timeout", "egress_failed"],
    ["executor_response_invalid", "transport_failed"],
    ["private detail", "executor_failed"],
  ] as const)("maps %s to %s", (message, expected) => {
    expect(getRuntimeFailureCode(new Error(message))).toBe(expected);
  });

  it.each([
    ["runtime_volume_create_failed", "volume_create"],
    ["runtime_volume_prepare_failed", "volume_prepare"],
    ["runtime_broker_start_failed", "broker_start"],
    ["unclassified startup failure", "broker_ready"],
  ] as const)("maps startup failure %s to %s", (code, expected) => {
    expect(getStartupDiagnosticStage(code)).toBe(expected);
  });

  it("keeps allowlisted diagnostic codes and replaces unknown messages", () => {
    expect(getRuntimeDiagnosticCode(new Error("docker_resource_in_use"))).toBe("docker_resource_in_use");
    expect(getRuntimeDiagnosticCode(new Error("private daemon detail"))).toBe("docker_runtime_command_failed");
  });

  it("preserves an existing safe diagnostic at a runtime boundary", () => {
    const cause = attachScanFailureDiagnostic(new Error("private detail"), {
      type: "runtime_diagnostic",
      stage: "broker_start",
      code: "docker_daemon_unavailable",
    });
    const failure = withRuntimeBoundaryDiagnostic(cause, "runtime_session_create");

    expect(failure.message).toBe("executor_failed");
    expect(failure.cause).toBe(cause);
    expect((failure as Error & { scanFailureDiagnostic?: unknown }).scanFailureDiagnostic)
      .toEqual({ stage: "broker_start", code: "docker_daemon_unavailable" });
    expect(JSON.stringify(failure)).not.toContain("private detail");
  });

  it("does not wrap an aborted request", () => {
    const aborted = new Error("request_aborted");
    expect(withRuntimeBoundaryDiagnostic(aborted, "executor_execution")).toBe(aborted);
  });

  it("uses explicit boundary fallbacks while attaching only the selected safe diagnostic", () => {
    const failure = withRuntimeBoundaryDiagnostic(
      new Error("private runtime detail"),
      "response_validation",
      "transport_failed",
      "docker_command_timeout",
    );

    expect(failure.message).toBe("transport_failed");
    expect((failure as Error & { scanFailureDiagnostic?: unknown }).scanFailureDiagnostic)
      .toEqual({ stage: "response_validation", code: "docker_command_timeout" });
  });

  it("attaches bounded phase diagnostics without exposing exception text", () => {
    try {
      runRuntimePhase("service_comparison", () => { throw new Error("private target content"); });
      throw new Error("expected phase failure");
    } catch (error) {
      expect(error).toMatchObject({
        message: "executor_failed",
        scanFailureDiagnostic: { stage: "service_comparison", code: "executor_application_failed" },
      });
      expect(JSON.stringify(error)).not.toContain("private target content");
    }
  });
});
