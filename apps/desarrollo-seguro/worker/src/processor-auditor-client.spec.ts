import { beforeEach, describe, expect, it, vi } from "vitest";
import { assessProcessorTransparency } from "@desarrolloseguro/core";

const transport = vi.hoisted(() => ({ request: vi.fn(), requestWithDiagnostics: vi.fn() }));

vi.mock("./processor-auditor-transport.js", () => ({
  ProcessorAuditorTransport: class {
    request = transport.request;
    requestWithDiagnostics = transport.requestWithDiagnostics;
  },
  PROCESSOR_AUDITOR_INTERNAL_AUDIT_TIMEOUT_MS: 120_000,
  PROCESSOR_AUDITOR_MAX_STANDARD_TIMEOUT_MS: 30_000,
}));

import { ProcessorAuditorClient } from "./processor-auditor-client.js";

describe("ProcessorAuditorClient response validation", () => {
  beforeEach(() => {
    transport.request.mockReset();
    transport.requestWithDiagnostics.mockReset();
  });

  it("returns the existing auditor error fallback for an invalid assessment envelope", async () => {
    transport.request.mockResolvedValue({
      protocolVersion: 2,
      requestId: "00000000-0000-0000-0000-000000000000",
      assessment: { status: "passed" },
      unexpected: true,
    });
    const client = createClient();

    await expect(client.read()).resolves.toEqual(assessProcessorTransparency({ status: "auditor_error" }));
  });

  it("returns the existing auditor error fallback for an invalid assessment schema", async () => {
    transport.request.mockResolvedValue({
      protocolVersion: 1,
      requestId: "00000000-0000-0000-0000-000000000000",
      assessment: { status: "passed" },
    });
    const client = createClient();

    await expect(client.read()).resolves.toEqual(assessProcessorTransparency({ status: "auditor_error" }));
  });

  it("keeps an execution failure and its count as a separate categorical result", async () => {
    const client = createClient();
    const requestId = "b0000000-0000-0000-0000-000000000000";
    transport.requestWithDiagnostics.mockResolvedValue({
      kind: "response",
      requestId,
      value: {
        protocolVersion: 2,
        requestId,
        outcome: "failed",
        completedOperations: 4,
        totalOperations: 7,
        reasonCode: "internal_audit_resource_unavailable",
        failedOperation: "performance_observation",
      },
    });

    await expect(client.readInternalAuditResult()).resolves.toEqual({
      kind: "execution",
      requestId,
      result: {
        outcome: "failed",
        completedOperations: 4,
        totalOperations: 7,
        reasonCode: "internal_audit_resource_unavailable",
        failedOperation: "performance_observation",
      },
    });
  });

  it("keeps transport failures separate from runtime execution results", async () => {
    const client = createClient();
    const requestId = "c0000000-0000-0000-0000-000000000000";
    transport.requestWithDiagnostics.mockResolvedValue({ kind: "failure", requestId, code: "timeout" });
    await expect(client.readInternalAuditResult()).resolves.toEqual({
      kind: "transport_failure",
      requestId,
      code: "timeout",
    });
  });

  it("rejects malformed v2 envelopes as protocol failures", async () => {
    const client = createClient();
    const requestId = "d0000000-0000-0000-0000-000000000000";
    transport.requestWithDiagnostics.mockResolvedValue({
      kind: "response",
      requestId,
      value: { protocolVersion: 2, requestId, outcome: "failed", extra: "sensitive" },
    });
    await expect(client.readInternalAuditResult()).resolves.toEqual({
      kind: "transport_failure",
      requestId,
      code: "response_invalid",
    });
  });
});

function createClient(): ProcessorAuditorClient {
  return new ProcessorAuditorClient({
    socketPath: "/private/auditor.sock",
    expectedSocketUid: 1000,
    expectedSocketGid: 1000,
  });
}
