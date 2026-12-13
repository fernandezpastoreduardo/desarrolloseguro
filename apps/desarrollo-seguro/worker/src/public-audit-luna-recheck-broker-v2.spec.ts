import { describe, expect, it, vi } from "vitest";
import { createPublicAuditLunaRecheckBrokerV2 } from "./public-audit-luna-recheck-broker-v2.js";
import { PUBLIC_AUDIT_LUNA_RECHECK_PROXY_MAX_BYTES_V2 } from "./public-audit-luna-recheck-proxy-protocol-v2.js";
import { PinnedTransportError } from "./pinned-transport-error.js";

const identity = {
  analysisId: "123e4567-e89b-42d3-a456-426614174220",
  runId: "123e4567-e89b-42d3-a456-426614174221",
  requestId: "123e4567-e89b-42d3-a456-426614174222",
};
const evidenceRef = "123e4567-e89b-42d3-a456-426614174223";
const manifest = {
  policyVersion: "public-audit-luna-input-v2",
  capabilities: { mode: "text_only", vision: "disabled" },
  run: { runId: identity.runId, hostname: "example.org", finalHostname: "example.org",
    profileVersion: "public-audit-v1", deterministicRulesVersion: "public-deterministic-rules-v1", status: "complete",
    consentStates: { before_consent: "observed", rejected: "observed", accepted: "observed", withdrawn: "observed" },
    observations: [], coverage: { essentialObservationStatus: "complete", unobservedCount: 0, disabledTools: ["inspect_consent_ui"] } },
  evidence: [
    { evidenceRef, kind: "http", phase: "rejected", observedAt: "2026-12-11T10:00:00.000Z",
      branch: "reject", checkpoint: "after_action", hostname: "example.org", scheme: "https", resourceType: "document",
      responseOutcome: "completed", statusCode: 200, transition: "initial", toHostname: null, toScheme: null, initiator: null },
    { evidenceRef: "123e4567-e89b-42d3-a456-426614174224", kind: "dns", phase: "rejected",
      observedAt: "2026-12-11T10:00:00.000Z", branch: "reject", checkpoint: "after_action", hostname: "example.org",
      status: "resolved", aRecordCount: 1, aaaaRecordCount: 0, addressClass: "all_public", authorization: "authorized" },
  ],
  sources: [],
};
const request = { kind: "request_recheck", controlId: "DS-HDR-01", hostname: "example.org",
  phase: "rejected", evidenceRefs: [evidenceRef] };

function proxyResult(input: Record<string, unknown>, overrides: Record<string, unknown> = {}) {
  return {
    protocolVersion: 2, kind: "recheck_result", ...identity, controlId: input.controlId,
    hostname: input.hostname, phase: input.phase, status: "rechecked",
    evidence: { finalScheme: "https", hsts: true, nosniff: false }, requestsCount: 1, bytesCount: 128,
    causeCode: null, ...overrides,
  };
}
function makeBroker(observe: (request: Record<string, unknown>, signal: AbortSignal) => Promise<unknown>,
  reserveBytes: (length: number) => boolean = () => true) {
  return createPublicAuditLunaRecheckBrokerV2({ identity, reserveBytes, probe: { observe } });
}

describe("public audit Luna recheck broker V2", () => {
  it("reserves the full bounded allowance before invoking the proxy operation", async () => {
    const calls: string[] = [];
    const reserveBytes = vi.fn((length: number) => { calls.push(`reserve:${length}`); return true; });
    const observe = vi.fn(async (proxyRequest: Record<string, unknown>, signal: AbortSignal) => {
      calls.push("proxy-exec");
      expect(signal).toBeInstanceOf(AbortSignal);
      expect(proxyRequest).toMatchObject({ ...identity, kind: "recheck", controlId: "DS-HDR-01",
        hostname: "example.org", phase: "rejected" });
      return proxyResult(proxyRequest);
    });
    const result = await makeBroker(observe, reserveBytes).execute(request, manifest, new AbortController().signal);
    expect(result).toMatchObject({ status: "available", followup: { kind: "recheck", result: {
      status: "rechecked", controlId: "DS-HDR-01", hostname: "example.org", phase: "rejected",
      evidence: { finalScheme: "https", hsts: true, nosniff: false }, requestsCount: 1, bytesCount: 128, causeCode: null,
    } } });
    expect(reserveBytes).toHaveBeenCalledOnce();
    expect(reserveBytes).toHaveBeenCalledWith(PUBLIC_AUDIT_LUNA_RECHECK_PROXY_MAX_BYTES_V2);
    expect(calls).toEqual([`reserve:${PUBLIC_AUDIT_LUNA_RECHECK_PROXY_MAX_BYTES_V2}`, "proxy-exec"]);
  });

  it("fails closed without executing Docker when the shared ledger cannot reserve the operation", async () => {
    const observe = vi.fn();
    const reserveBytes = vi.fn(() => false);
    await expect(makeBroker(observe, reserveBytes).execute(request, manifest, new AbortController().signal))
      .resolves.toEqual({ status: "unavailable" });
    expect(reserveBytes).toHaveBeenCalledOnce();
    expect(reserveBytes).toHaveBeenCalledWith(PUBLIC_AUDIT_LUNA_RECHECK_PROXY_MAX_BYTES_V2);
    expect(observe).not.toHaveBeenCalled();
  });

  it("rejects malformed or uncorrelated proxy results before model follow-up", async () => {
    for (const invalid of [
      { ...proxyResult({ controlId: "DS-HDR-01", hostname: "example.org", phase: "rejected" }), runId: identity.analysisId },
      proxyResult({ controlId: "DS-HDR-01", hostname: "example.org", phase: "rejected" }, { bytesCount: 2_097_153 }),
      proxyResult({ controlId: "DS-HDR-01", hostname: "example.org", phase: "rejected" }, { evidence: { cookie: "secret" } }),
    ]) {
      const observe = vi.fn().mockResolvedValue(invalid);
      await expect(makeBroker(observe).execute(request, manifest, new AbortController().signal))
        .resolves.toEqual({ status: "unavailable" });
    }
  });

  it("returns only a sanitized transport error when proxy execution fails", async () => {
    const broker = makeBroker(async () => { throw new PinnedTransportError("connection_failed", 0, 0, new Error("do-not-return")); });
    const result = await broker.execute(request, manifest, new AbortController().signal);
    expect(result).toMatchObject({ status: "available", followup: { kind: "recheck", result: {
      status: "unavailable", evidence: {}, requestsCount: 0, bytesCount: 0, causeCode: "connection_failed",
    } } });
    expect(JSON.stringify(result)).not.toContain("do-not-return");
  });

  it("rejects an unsafe host before reservation or proxy execution and respects cancellation", async () => {
    const reserveBytes = vi.fn(() => true);
    const observe = vi.fn();
    const broker = makeBroker(observe, reserveBytes);
    await expect(broker.execute({ ...request, hostname: "evil.example" }, manifest, new AbortController().signal))
      .rejects.toThrow("public_audit_luna_recheck_broker_v2_input_invalid");
    expect(reserveBytes).not.toHaveBeenCalled();
    const controller = new AbortController();
    controller.abort();
    await expect(broker.execute(request, manifest, controller.signal)).resolves.toEqual({ status: "cancelled" });
    expect(observe).not.toHaveBeenCalled();
  });
});
