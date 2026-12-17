import { describe, expect, it, vi } from "vitest";
import type { ScanCheck } from "@desarrolloseguro/persistence";
import { createPublicAuditV2BrowserProcessorFromCoordinator } from "./public-audit-v2-browser-processor-from-coordinator.js";
import type { PublicAuditV2BrowserCoordinatorExchange } from "./public-audit-v2-browser-coordinator-exchange.js";
import type { PublicAuditV2BrowserObservation } from "./public-audit-v2-browser-observation-types.js";
import { createDefaultPublicAuditTrackerCatalogV2 } from "./public-audit-v2-tracker-recognition-annotator.js";
import type { PublicAuditProcessorClaimV2 } from "./public-audit-worker-loop-v2.js";

const CLAIM: PublicAuditProcessorClaimV2 = {
  jobId: "123e4567-e89b-42d3-a456-426614174001", hostname: "example.org", profileVersion: "public-audit-v1",
  targetUrl: "https://example.org/", leaseToken: "123e4567-e89b-42d3-a456-426614174002",
  analysisId: "123e4567-e89b-42d3-a456-426614174003",
};

const check = (controlId: string, evidence: Record<string, unknown>) => ({ controlId, evidence }) as ScanCheck;
const NETWORK_CHECKS: ScanCheck[] = [
  check("DS-DNS-01", { addressClass: "public", aRecordCount: 1, aaaaRecordCount: 0 }),
  check("DS-TLS-01", { protocol: "TLSv1.3", certificateValid: true, hostnameMatches: true }),
  check("DS-HTTP-01", { statusCode: 200, redirectedToHttps: true, finalScheme: "https" }),
  check("DS-HDR-01", { finalScheme: "https", hsts: true, nosniff: true, frameProtection: true, referrerPolicy: true, csp: false }),
];

const OBSERVATION: PublicAuditV2BrowserObservation = {
  status: "observed", failureCode: null, requestedHostname: "example.org", pageLoad: "complete", pendingRequestCount: 0, observedAt: "2026-12-16T10:00:04.000Z",
  cookies: [], webStorage: [], thirdPartyRequests: [], discardedEntries: 0,
};

/** Transporte simulado que responde según la petición; la línea enviada se registra para comprobarla. */
function coordinatorReplying(answer: (requestId: string) => string) {
  return vi.fn<PublicAuditV2BrowserCoordinatorExchange>(async (line) => {
    const request = JSON.parse(line) as { requestId: string };
    return answer(request.requestId);
  });
}

function build(exchange: PublicAuditV2BrowserCoordinatorExchange, afterReject?: boolean) {
  const onProgress = vi.fn();
  const execute = vi.fn(async () => ({ checks: NETWORK_CHECKS }));
  const processor = createPublicAuditV2BrowserProcessorFromCoordinator({
    runner: { execute } as never,
    coordinator: { socketPath: "/run/ds/coordinator.sock", expectedSocketUid: 1101, expectedSocketGid: 1101 },
    catalog: createDefaultPublicAuditTrackerCatalogV2(),
    onProgress,
    exchange,
    afterReject,
  });
  return { processor, onProgress, execute };
}

describe("createPublicAuditV2BrowserProcessorFromCoordinator", () => {
  it("asks the coordinator for the observation of the claim and attaches it to the incomplete report", async () => {
    const exchange = coordinatorReplying((requestId) => JSON.stringify({
      protocolVersion: 1, requestId, observation: OBSERVATION,
    }) + "\n");
    const { processor, onProgress, execute } = build(exchange);

    const result = await processor.execute(CLAIM, new AbortController().signal);

    expect(exchange).toHaveBeenCalledOnce();
    expect(JSON.parse(exchange.mock.calls[0][0])).toMatchObject({ targetUrl: "https://example.org/" });
    expect(execute).toHaveBeenCalledOnce();
    expect(result).toMatchObject({ outcome: "incomplete", analysisId: CLAIM.analysisId });
    expect(onProgress).toHaveBeenCalledWith({ stage: "capture", code: "completed" });
  });

  it("publishes the closed capture cause when the coordinator reports a failure line", async () => {
    const exchange = coordinatorReplying(() => '{"protocolVersion":1,"failure":{"codes":["proxy_budget_exceeded"]}}\n');
    const { processor, onProgress } = build(exchange);

    const result = await processor.execute(CLAIM, new AbortController().signal);

    expect(result).toMatchObject({ outcome: "incomplete", analysisId: CLAIM.analysisId });
    expect(onProgress).toHaveBeenCalledWith({ stage: "capture", code: "failed" });
  });

  it("keeps the network report when the transport is unavailable, without inventing browser facts", async () => {
    const exchange = vi.fn(async () => {
      throw new Error("coordinator_unavailable");
    });
    const { processor, onProgress } = build(exchange);

    const result = await processor.execute(CLAIM, new AbortController().signal);

    expect(result).toMatchObject({ outcome: "incomplete", analysisId: CLAIM.analysisId });
    expect(onProgress).toHaveBeenCalledWith({ stage: "capture", code: "failed" });
  });

  it("rejects an invalid coordinator configuration when the processor is created, not when it runs", () => {
    expect(() => createPublicAuditV2BrowserProcessorFromCoordinator({
      runner: { execute: vi.fn() } as never,
      coordinator: { socketPath: "", expectedSocketUid: 1101, expectedSocketGid: 1101 },
      catalog: createDefaultPublicAuditTrackerCatalogV2(),
      onProgress: vi.fn(),
    })).toThrow("public_audit_v2_browser_coordinator_config_invalid");
  });
});

describe("createPublicAuditV2BrowserProcessorFromCoordinator: paso 2a afterReject", () => {
  const MARKER_COOKIE = "ds_after_reject_marker";
  // This processor reads the real clock: the post-click reading must come after the network measurement it follows.
  const OBSERVATION_WITH_AFTER_REJECT: PublicAuditV2BrowserObservation = {
    ...OBSERVATION,
    afterReject: {
      status: "applied",
      observedAt: new Date(Date.now() + 60_000).toISOString(),
      cookies: [{ name: MARKER_COOKIE, domain: "example.org", secure: false, httpOnly: false, sameSite: "lax", session: true, setBy: "unknown" }],
      webStorage: [],
      thirdPartyRequests: [],
      pageLoad: "complete",
      pendingRequestCount: 0,
    },
  };

  it("sends no afterReject when the flag is off, as before", async () => {
    const exchange = coordinatorReplying((requestId) => JSON.stringify({ protocolVersion: 1, requestId, observation: OBSERVATION }) + "\n");
    const { processor } = build(exchange);

    await processor.execute(CLAIM, new AbortController().signal);

    expect(exchange.mock.calls[0][0]).not.toContain("afterReject");
  });

  it("with the flag on, asks for afterReject and publishes the applied reading in the rejected phase", async () => {
    const exchange = coordinatorReplying((requestId) => JSON.stringify({
      protocolVersion: 1, requestId, observation: OBSERVATION_WITH_AFTER_REJECT,
    }) + "\n");
    const { processor, onProgress } = build(exchange, true);

    const result = await processor.execute(CLAIM, new AbortController().signal);

    expect(JSON.parse(exchange.mock.calls[0][0]).afterReject).toBe(true);
    expect(onProgress).toHaveBeenCalledWith({ stage: "capture", code: "completed" });
    expect(result).toMatchObject({ outcome: "incomplete", analysisId: CLAIM.analysisId });
    const report = (result as unknown as { report: { consentStates: Record<string, string> } }).report;
    expect(report.consentStates.rejected).toBe("observed");
    const serialized = JSON.stringify(result);
    expect(serialized).toContain(MARKER_COOKIE);
    expect(serialized).not.toContain("afterReject");
  });
});

