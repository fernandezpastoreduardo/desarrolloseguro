import { describe, expect, it, vi } from "vitest";
import { PRIVACY_BROWSER_BUDGET } from "@desarrolloseguro/core";
import { createPublicAuditV2BrowserCoordinatorClient } from "./public-audit-v2-browser-coordinator-client.js";
import type { PublicAuditV2BrowserCoordinatorExchange } from "./public-audit-v2-browser-coordinator-exchange.js";
import { PublicAuditV2BrowserRunFailedError } from "./public-audit-v2-browser-run-contract.js";
import type { PublicAuditV2AfterReject, PublicAuditV2BrowserObservation } from "./public-audit-v2-browser-observation-types.js";

const REQUEST_ID = "123e4567-e89b-42d3-a456-426614174010";
const OBSERVED_AT = "2026-12-16T10:00:04.000Z";

const observation = (changes: Partial<PublicAuditV2BrowserObservation> = {}): PublicAuditV2BrowserObservation => ({
  status: "observed", failureCode: null, requestedHostname: "example.org", pageLoad: "complete", pendingRequestCount: 0, observedAt: OBSERVED_AT,
  cookies: [], webStorage: [], thirdPartyRequests: [], discardedEntries: 0, unreadEntries: 0, ...changes,
});

/** Transporte simulado: registra la línea enviada y responde con el texto indicado. */
function simulatedExchange(response: (line: string) => string) {
  const exchange = vi.fn<PublicAuditV2BrowserCoordinatorExchange>(async (line) => response(line));
  return exchange;
}

function requestOf(line: string): { requestId: string; targetUrl: string; budget: unknown } {
  return JSON.parse(line) as { requestId: string; targetUrl: string; budget: unknown };
}

describe("createPublicAuditV2BrowserCoordinatorClient", () => {
  it("sends the canonical target with the maximum V1 budget and returns the validated observation", async () => {
    const exchange = simulatedExchange((line) => JSON.stringify({
      protocolVersion: 1,
      requestId: requestOf(line).requestId,
      observation: observation(),
    }) + "\n");
    const client = createPublicAuditV2BrowserCoordinatorClient({ exchange, createRequestId: () => REQUEST_ID });

    const result = await client.observe("https://EXAMPLE.org/ruta", new AbortController().signal);

    expect(result).toEqual(observation());
    expect(exchange).toHaveBeenCalledOnce();
    const sent = requestOf(exchange.mock.calls[0][0]);
    expect(sent).toEqual({
      protocolVersion: 1,
      requestId: REQUEST_ID,
      targetUrl: "https://example.org/ruta",
      budget: {
        timeoutMs: PRIVACY_BROWSER_BUDGET.durationMs,
        maxRequests: PRIVACY_BROWSER_BUDGET.requests,
        maxReceivedBytes: PRIVACY_BROWSER_BUDGET.receivedBytes,
      },
    });
    expect(exchange.mock.calls[0][0]).not.toContain("proxyUrl");
  });

  it("raises the closed failure codes when the coordinator answers with a failure line", async () => {
    const client = createPublicAuditV2BrowserCoordinatorClient({
      exchange: simulatedExchange(() => '{"protocolVersion":1,"failure":{"codes":["proxy_stats_unavailable"]}}\n'),
      createRequestId: () => REQUEST_ID,
    });

    const error = await client.observe("https://example.org/", new AbortController().signal).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(PublicAuditV2BrowserRunFailedError);
    expect((error as PublicAuditV2BrowserRunFailedError).codes).toEqual(["proxy_stats_unavailable"]);
  });

  it("rejects an output that echoes another request, without returning its observation", async () => {
    const client = createPublicAuditV2BrowserCoordinatorClient({
      exchange: simulatedExchange(() => JSON.stringify({
        protocolVersion: 1,
        requestId: "123e4567-e89b-42d3-a456-426614174099",
        observation: observation(),
      })),
      createRequestId: () => REQUEST_ID,
    });

    await expect(client.observe("https://example.org/", new AbortController().signal))
      .rejects.toThrow("public_audit_v2_browser_output_invalid: output_request_id_mismatch");
  });

  it("rejects an output whose host does not match the requested target", async () => {
    const client = createPublicAuditV2BrowserCoordinatorClient({
      exchange: simulatedExchange((line) => JSON.stringify({
        protocolVersion: 1,
        requestId: requestOf(line).requestId,
        observation: observation({ requestedHostname: "other.example.net" }),
      })),
      createRequestId: () => REQUEST_ID,
    });

    await expect(client.observe("https://example.org/", new AbortController().signal))
      .rejects.toThrow("output_hostname_mismatch");
  });

  it("sends the jobId of the claim in the request line when the caller provides it", async () => {
    const jobId = "0b6f2a4e-1c3d-4e5f-8a9b-0c1d2e3f4a5b";
    const exchange = simulatedExchange((line) => JSON.stringify({
      protocolVersion: 1, requestId: requestOf(line).requestId, observation: observation(),
    }));
    const client = createPublicAuditV2BrowserCoordinatorClient({ exchange, createRequestId: () => REQUEST_ID });

    await client.observe("https://example.org/", new AbortController().signal, { jobId });

    expect(JSON.parse(exchange.mock.calls[0]![0]).jobId).toBe(jobId);
  });

  it("does not send anything for a target that is not a public https URL", async () => {
    const exchange = simulatedExchange(() => "");
    const client = createPublicAuditV2BrowserCoordinatorClient({ exchange, createRequestId: () => REQUEST_ID });

    await expect(client.observe("http://example.org/", new AbortController().signal)).rejects.toThrow();
    await expect(client.observe("https://127.0.0.1/", new AbortController().signal)).rejects.toThrow();
    expect(exchange).not.toHaveBeenCalled();
  });

  it("treats an empty answer as an invalid output instead of an observation", async () => {
    const client = createPublicAuditV2BrowserCoordinatorClient({
      exchange: simulatedExchange(() => ""),
      createRequestId: () => REQUEST_ID,
    });

    await expect(client.observe("https://example.org/", new AbortController().signal))
      .rejects.toThrow("public_audit_v2_browser_output_invalid: json_invalid");
  });

  it("propagates transport errors without adding content", async () => {
    const client = createPublicAuditV2BrowserCoordinatorClient({
      exchange: vi.fn(async () => { throw new Error("coordinator_unavailable"); }),
      createRequestId: () => REQUEST_ID,
    });

    await expect(client.observe("https://example.org/", new AbortController().signal))
      .rejects.toThrow("coordinator_unavailable");
  });
});

describe("createPublicAuditV2BrowserCoordinatorClient: paso 2a afterReject", () => {
  const AFTER_REJECT: PublicAuditV2AfterReject = {
    status: "applied",
    observedAt: "2026-12-16T10:00:09.000Z",
    cookies: [],
    webStorage: [],
    thirdPartyRequests: [],
    pageLoad: "complete",
    pendingRequestCount: 0,
  };

  it("omits afterReject from the request line when the option is absent or false", async () => {
    const exchange = simulatedExchange((line) => JSON.stringify({
      protocolVersion: 1,
      requestId: requestOf(line).requestId,
      observation: observation(),
    }) + "\n");
    const client = createPublicAuditV2BrowserCoordinatorClient({ exchange, createRequestId: () => REQUEST_ID });

    await client.observe("https://example.org/", new AbortController().signal);
    await client.observe("https://example.org/", new AbortController().signal, { afterReject: false });

    expect(exchange.mock.calls[0][0]).not.toContain("afterReject");
    expect(exchange.mock.calls[1][0]).not.toContain("afterReject");
  });

  it("sends afterReject true and accepts the observation that carries it", async () => {
    const exchange = simulatedExchange((line) => JSON.stringify({
      protocolVersion: 1,
      requestId: requestOf(line).requestId,
      observation: observation({ afterReject: AFTER_REJECT }),
    }) + "\n");
    const client = createPublicAuditV2BrowserCoordinatorClient({ exchange, createRequestId: () => REQUEST_ID });

    const result = await client.observe("https://example.org/", new AbortController().signal, { afterReject: true });

    expect(JSON.parse(exchange.mock.calls[0][0]).afterReject).toBe(true);
    expect(result.afterReject).toEqual(AFTER_REJECT);
  });

  it("rejects an observation carrying afterReject when the request did not ask for it", async () => {
    const client = createPublicAuditV2BrowserCoordinatorClient({
      exchange: simulatedExchange((line) => JSON.stringify({
        protocolVersion: 1,
        requestId: requestOf(line).requestId,
        observation: observation({ afterReject: AFTER_REJECT }),
      }) + "\n"),
      createRequestId: () => REQUEST_ID,
    });

    await expect(client.observe("https://example.org/", new AbortController().signal))
      .rejects.toThrow("observation_after_reject_unexpected");
  });

  it("rejects an asked observation that comes back without afterReject", async () => {
    const client = createPublicAuditV2BrowserCoordinatorClient({
      exchange: simulatedExchange((line) => JSON.stringify({
        protocolVersion: 1,
        requestId: requestOf(line).requestId,
        observation: observation(),
      }) + "\n"),
      createRequestId: () => REQUEST_ID,
    });

    await expect(client.observe("https://example.org/", new AbortController().signal, { afterReject: true }))
      .rejects.toThrow("observation_after_reject_missing");
  });
});

describe("createPublicAuditV2BrowserCoordinatorClient: progreso en curso (E-2)", () => {
  const phaseLine = (requestId: string, stage: string, code: string) =>
    `${JSON.stringify({ protocolVersion: 1, requestId, progress: { stage, code } })}\n`;

  it("hands the validated phase events to onPhase before the observation resolves", async () => {
    const events: string[] = [];
    const exchange = vi.fn<PublicAuditV2BrowserCoordinatorExchange>(async (line, _signal, onProgressLine) => {
      onProgressLine?.(phaseLine(requestOf(line).requestId, "capture", "completed").trimEnd());
      onProgressLine?.(phaseLine(requestOf(line).requestId, "consent", "started").trimEnd());
      events.push("final");
      const withReject = observation({ afterReject: { status: "control_not_found" } });
      return JSON.stringify({ protocolVersion: 1, requestId: requestOf(line).requestId, observation: withReject }) + "\n";
    });
    const client = createPublicAuditV2BrowserCoordinatorClient({ exchange, createRequestId: () => REQUEST_ID });

    await client.observe("https://example.org/", new AbortController().signal, {
      afterReject: true,
      onPhase: (event) => events.push(`${event.stage}:${event.code}`),
    });

    expect(events).toEqual(["capture:completed", "consent:started", "final"]);
  });

  it("rejects a progress line that belongs to another request, before any phase is handed over", async () => {
    const onPhase = vi.fn();
    const exchange = vi.fn<PublicAuditV2BrowserCoordinatorExchange>(async (_line, _signal, onProgressLine) => {
      onProgressLine?.(phaseLine("123e4567-e89b-42d3-a456-426614174099", "capture", "completed").trimEnd());
      return "";
    });
    const client = createPublicAuditV2BrowserCoordinatorClient({ exchange, createRequestId: () => REQUEST_ID });

    await expect(client.observe("https://example.org/", new AbortController().signal, { onPhase })).rejects.toThrow("public_audit_v2_browser_output_invalid");
    expect(onPhase).not.toHaveBeenCalled();
  });

  it("without onPhase the exchange still gets a validating receiver, and progress lines do not reach the final answer", async () => {
    const exchange = vi.fn<PublicAuditV2BrowserCoordinatorExchange>(async (line, _signal, onProgressLine) => {
      const requestId = requestOf(line).requestId;
      onProgressLine?.(JSON.stringify({ protocolVersion: 1, requestId, progress: { stage: "capture", code: "completed" } }));
      return JSON.stringify({ protocolVersion: 1, requestId, observation: observation() }) + "\n";
    });
    const client = createPublicAuditV2BrowserCoordinatorClient({ exchange, createRequestId: () => REQUEST_ID });

    await expect(client.observe("https://example.org/", new AbortController().signal)).resolves.toBeDefined();
    expect(exchange.mock.calls[0][2]).toBeTypeOf("function");
  });

  it("without onPhase the exchange still rejects a progress line that belongs to another request", async () => {
    const exchange = vi.fn<PublicAuditV2BrowserCoordinatorExchange>(async (line, _signal, onProgressLine) => {
      onProgressLine?.(JSON.stringify({ protocolVersion: 1, requestId: "otra-peticion", progress: { stage: "capture", code: "completed" } }));
      return JSON.stringify({ protocolVersion: 1, requestId: requestOf(line).requestId, observation: observation() }) + "\n";
    });
    const client = createPublicAuditV2BrowserCoordinatorClient({ exchange, createRequestId: () => REQUEST_ID });

    await expect(client.observe("https://example.org/", new AbortController().signal)).rejects.toThrow();
  });
});
