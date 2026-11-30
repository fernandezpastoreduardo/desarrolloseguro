import { beforeEach, describe, expect, it, vi } from "vitest";
import { assessProcessorTransparency, toInternalAuditPublicSummary } from "@desarrolloseguro/core";

const transport = vi.hoisted(() => ({ request: vi.fn() }));

vi.mock("./processor-auditor-transport.js", () => ({
  ProcessorAuditorTransport: class {
    request = transport.request;
  },
  PROCESSOR_AUDITOR_INTERNAL_AUDIT_TIMEOUT_MS: 120_000,
  PROCESSOR_AUDITOR_MAX_STANDARD_TIMEOUT_MS: 30_000,
}));

import { ProcessorAuditorClient } from "./processor-auditor-client.js";

describe("ProcessorAuditorClient response validation", () => {
  beforeEach(() => transport.request.mockReset());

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

  it("returns the existing empty summary fallback for an invalid summary envelope or schema", async () => {
    const client = createClient();
    const fallback = toInternalAuditPublicSummary(null);
    transport.request.mockResolvedValue({
      protocolVersion: 1,
      requestId: "00000000-0000-0000-0000-000000000000",
      internalAuditSummary: { status: "complete", criteria: [] },
      unexpected: true,
    });
    await expect(client.readInternalAuditSummary()).resolves.toEqual(fallback);

    transport.request.mockResolvedValue({
      protocolVersion: 1,
      requestId: "00000000-0000-0000-0000-000000000000",
      internalAuditSummary: { status: "complete", criteria: [] },
    });
    await expect(client.readInternalAuditSummary()).resolves.toEqual(fallback);
  });
});

function createClient(): ProcessorAuditorClient {
  return new ProcessorAuditorClient({
    socketPath: "/private/auditor.sock",
    expectedSocketUid: 1000,
    expectedSocketGid: 1000,
  });
}
