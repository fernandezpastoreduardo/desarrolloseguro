import { describe, expect, it, vi } from "vitest";
import type { TransportV1ObservationSource, TransportV1ProbeResult } from "./transport-v1-executor.js";
import { createPublicAuditDeterministicBaselineV1 } from "./public-audit-deterministic-baseline-v1.js";

const complete = {
  observeDns: { evidence: { addressClass: "public", aRecordCount: 2, aaaaRecordCount: 1 }, requestsCount: 0, bytesCount: 0 },
  observeTls: { evidence: { certificateValid: true, hostnameMatches: true, protocol: "TLSv1.3" }, requestsCount: 1, bytesCount: 384 },
  observeHttp: { evidence: { statusCode: 200, redirectedToHttps: true, finalScheme: "https" }, requestsCount: 2, bytesCount: 512 },
  observeHeaders: { evidence: { finalScheme: "https", hsts: true, nosniff: true, frameProtection: true, referrerPolicy: true, csp: false }, requestsCount: 1, bytesCount: 256 },
} satisfies Record<string, TransportV1ProbeResult>;

function makeSource(overrides: Partial<Record<keyof typeof complete, unknown>> = {}) {
  return {
    sourceKind: "network" as const,
    observeDns: vi.fn().mockResolvedValue(complete.observeDns),
    observeTls: vi.fn().mockResolvedValue(complete.observeTls),
    observeHttp: vi.fn().mockResolvedValue(complete.observeHttp),
    observeHeaders: vi.fn().mockResolvedValue(complete.observeHeaders),
    ...Object.fromEntries(Object.entries(overrides).map(([method, value]) => [method, vi.fn().mockResolvedValue(value)])),
  } as unknown as TransportV1ObservationSource;
}

describe("public audit deterministic baseline v1", () => {
  it("checks the requested path and keeps it out of projected evidence", async () => {
    const source = makeSource({
      observeHttp: {
        evidence: { statusCode: 404, redirectedToHttps: true, finalScheme: "https" },
        requestsCount: 1,
        bytesCount: 64,
      },
    });
    const baseline = createPublicAuditDeterministicBaselineV1({ source });

    const result = await baseline.executeTarget({
      hostname: "example.org",
      targetUrl: "https://example.org/privacy/policy",
    }, new AbortController().signal);

    expect(source.observeDns).toHaveBeenCalledWith("example.org", expect.any(AbortSignal));
    expect(source.observeTls).toHaveBeenCalledWith("example.org", expect.any(AbortSignal), "/privacy/policy");
    expect(source.observeHttp).toHaveBeenCalledWith("example.org", "GET", expect.any(AbortSignal), "/privacy/policy");
    expect(source.observeHeaders).toHaveBeenCalledWith("example.org", expect.any(AbortSignal), "/privacy/policy");
    expect(source.observeHttp).toHaveBeenCalledOnce();
    expect(result.observations[2].evidence.statusCode).toBe(404);
    expect(JSON.stringify(result)).not.toContain("/privacy/policy");
  });

  it.each([
    ["another hostname", { hostname: "example.org", targetUrl: "https://other.example/privacy" }],
    ["credentials", { hostname: "example.org", targetUrl: "https://user:pass@example.org/privacy" }],
    ["query", { hostname: "example.org", targetUrl: "https://example.org/privacy?token=x" }],
    ["fragment", { hostname: "example.org", targetUrl: "https://example.org/privacy#section" }],
    ["non-http scheme", { hostname: "example.org", targetUrl: "file:///etc/passwd" }],
  ])("rejects a requested target with %s before network calls", async (_label, target) => {
    const source = makeSource();

    await expect(createPublicAuditDeterministicBaselineV1({ source }).executeTarget(
      target,
      new AbortController().signal,
    )).rejects.toThrow("invalid_public_audit_target_url");
    expect(source.observeDns).not.toHaveBeenCalled();
  });

  it("runs only the four fixed deterministic checks for a normalized hostname", async () => {
    const source = makeSource();
    const baseline = createPublicAuditDeterministicBaselineV1({ source });
    const signal = new AbortController().signal;

    const result = await baseline.execute(" WWW.Example.org. ", signal);

    expect(source.observeDns).toHaveBeenCalledWith("www.example.org", expect.any(AbortSignal));
    expect(source.observeTls).toHaveBeenCalledWith("www.example.org", expect.any(AbortSignal), "/");
    expect(source.observeHttp).toHaveBeenCalledWith("www.example.org", "GET", expect.any(AbortSignal), "/");
    expect(source.observeHeaders).toHaveBeenCalledWith("www.example.org", expect.any(AbortSignal), "/");
    const probeSignals = [vi.mocked(source.observeDns).mock.calls[0][1], vi.mocked(source.observeTls).mock.calls[0][1], vi.mocked(source.observeHttp).mock.calls[0][2], vi.mocked(source.observeHeaders).mock.calls[0][1]];
    expect(new Set(probeSignals).size).toBe(1);
    expect(result.observations.map(({ controlId }) => controlId)).toEqual([
      "DS-DNS-01", "DS-TLS-01", "DS-HTTP-01", "DS-HDR-01",
    ]);
    expect(result.coverage.complete).toBe(true);
    expect(result.budget).toEqual({ requestsCount: 4, bytesCount: 1152, causeCode: null });
    expect(result.observations.every(({ status }) => status === "observed")).toBe(true);
    expect(result.observations[2].evidence).toEqual({ statusCode: 200, redirectedToHttps: true, finalScheme: "https" });
  });

  it("projects only allowlisted HTTP redirect evidence after validating the observed hostnames", async () => {
    const source = makeSource({
      observeHttp: {
        evidence: {
          statusCode: 200, redirectedToHttps: true, finalScheme: "https",
          requestedHostname: "example.org", finalHostname: "www.example.org", redirectStatusCode: 301,
          redirectFromHostname: "example.org", redirectToHostname: "www.example.org", canonicalHostname: "www.example.org",
          remoteAddress: "203.0.113.12", url: "https://www.example.org/?secret=x",
        },
        requestsCount: 2, bytesCount: 512,
      },
    });

    const result = await createPublicAuditDeterministicBaselineV1({ source }).execute("example.org", new AbortController().signal);
    const http = result.observations[2];

    expect(http).toMatchObject({ status: "observed", evidence: { redirect: {
      requestedHostname: "example.org", finalHostname: "www.example.org", statusCode: 301,
      fromHostname: "example.org", toHostname: "www.example.org", canonicalHostname: "www.example.org",
    } } });
    expect(JSON.stringify(http)).not.toMatch(/remoteAddress|203\.0\.113|url|secret/u);
  });

  it("keeps partial evidence unknown and reports exactly which required fields are missing", async () => {
    const source = makeSource({ observeTls: { evidence: { certificateValid: true }, requestsCount: 1, bytesCount: 90 } });

    const result = await createPublicAuditDeterministicBaselineV1({ source }).execute("example.org", new AbortController().signal);

    expect(result.observations[1]).toMatchObject({
      status: "unknown", causeCode: "required_evidence_missing",
      evidence: { certificateValid: true }, missingFields: ["hostnameMatches", "protocol"],
    });
    expect(result.coverage.complete).toBe(false);
    expect(result.coverage.controls[1]).toEqual({ controlId: "DS-TLS-01", status: "unknown", causeCode: "required_evidence_missing" });
  });

  it("returns the observer's safe transport failure as unknown without leaking exception data", async () => {
    const source = makeSource({ observeDns: { evidence: {}, requestsCount: 0, bytesCount: 0, errorCode: "dns_resolution_failed" } });

    const result = await createPublicAuditDeterministicBaselineV1({ source }).execute("example.org", new AbortController().signal);

    expect(result.observations[0]).toMatchObject({ status: "unknown", causeCode: "dns_resolution_failed", evidence: {} });
  });

  it("keeps later controls running after a categorized DNS probe result", async () => {
    const source = makeSource({ observeDns: { evidence: {}, requestsCount: 0, bytesCount: 0, errorCode: "dns_resolution_failed" } });

    const result = await createPublicAuditDeterministicBaselineV1({ source }).execute("example.org", new AbortController().signal);

    expect(result.observations[0]).toMatchObject({ status: "unknown", causeCode: "dns_resolution_failed" });
    expect(result.observations[1].status).toBe("observed");
    expect(result.observations[2].status).toBe("observed");
    expect(source.observeTls).toHaveBeenCalledOnce();
    expect(source.observeHttp).toHaveBeenCalledOnce();
    expect(result.budget).toEqual({ requestsCount: 4, bytesCount: 1152, causeCode: null });
  });

  it("stops after a thrown transport failure without metrics and keeps it separate from invalid observer data", async () => {
    const source = makeSource();
    vi.mocked(source.observeDns).mockRejectedValue(new Error("secret stack and API key"));

    const result = await createPublicAuditDeterministicBaselineV1({ source }).execute("example.org", new AbortController().signal);

    expect(result.observations[0]).toMatchObject({ status: "unknown", causeCode: "transport_failed", evidence: {} });
    expect(result.observations[1]).toMatchObject({ status: "unknown", causeCode: "transport_metrics_unavailable", evidence: {} });
    expect(result.observations[2]).toMatchObject({ status: "unknown", causeCode: "transport_metrics_unavailable", evidence: {} });
    expect(result.budget).toMatchObject({ requestsCount: null, bytesCount: null, causeCode: "transport_metrics_unavailable" });
    expect(source.observeHttp).not.toHaveBeenCalled();
    expect(JSON.stringify(result)).not.toMatch(/secret|API key|stack/u);
  });

  it.each([
    ["invalid counters", { evidence: complete.observeDns.evidence, requestsCount: 25, bytesCount: 0 }],
    ["unknown error code", { evidence: {}, requestsCount: 0, bytesCount: 0, errorCode: "api_key=secret" }],
    ["invalid allowlisted value", { evidence: { addressClass: "private", aRecordCount: 1, aaaaRecordCount: 0 }, requestsCount: 0, bytesCount: 0 }],
  ])("fails closed for %s", async (_label, dnsResult) => {
    const source = makeSource({ observeDns: dnsResult });

    const result = await createPublicAuditDeterministicBaselineV1({ source }).execute("example.org", new AbortController().signal);

    expect(result.observations[0]).toMatchObject({ status: "failed", causeCode: "observer_result_invalid", evidence: {} });
    expect(JSON.stringify(result)).not.toMatch(/secret|private|api_key/u);
  });

  it("rejects malformed or inconsistent redirect evidence instead of publishing a destination", async () => {
    const source = makeSource({
      observeHttp: {
        evidence: {
          statusCode: 200, redirectedToHttps: true, finalScheme: "https",
          requestedHostname: "example.org", finalHostname: "www.example.org", redirectStatusCode: 301,
          redirectFromHostname: "other.example", redirectToHostname: "www.example.org",
        }, requestsCount: 2, bytesCount: 512,
      },
    });

    const result = await createPublicAuditDeterministicBaselineV1({ source }).execute("example.org", new AbortController().signal);

    expect(result.observations[2]).toMatchObject({ status: "failed", causeCode: "observer_result_invalid", evidence: {} });
  });

  it("marks every check unknown when already cancelled and does not call the observer", async () => {
    const source = makeSource();
    const controller = new AbortController();
    controller.abort();

    const result = await createPublicAuditDeterministicBaselineV1({ source }).execute("example.org", controller.signal);

    expect(result.coverage.complete).toBe(false);
    expect(result.observations.every(({ status, causeCode }) => status === "unknown" && causeCode === "request_aborted")).toBe(true);
    expect(source.observeDns).not.toHaveBeenCalled();
    expect(source.observeTls).not.toHaveBeenCalled();
  });

  it("discards observations that complete after cancellation", async () => {
    const controller = new AbortController();
    const source = makeSource();
    vi.mocked(source.observeDns).mockImplementation(async () => {
      controller.abort();
      return complete.observeDns;
    });

    const result = await createPublicAuditDeterministicBaselineV1({ source }).execute("example.org", controller.signal);

    expect(result.observations[0]).toMatchObject({ status: "unknown", causeCode: "request_aborted", evidence: {} });
  });

  it("never runs more than two source probes at once and retains fixed output order", async () => {
    const source = makeSource();
    let active = 0;
    let peak = 0;
    const delay = async (result: TransportV1ProbeResult) => {
      active += 1;
      peak = Math.max(peak, active);
      await new Promise((resolve) => setTimeout(resolve, 5));
      active -= 1;
      return result;
    };
    vi.mocked(source.observeDns).mockImplementation(() => delay(complete.observeDns));
    vi.mocked(source.observeTls).mockImplementation(() => delay(complete.observeTls));
    vi.mocked(source.observeHttp).mockImplementation(() => delay(complete.observeHttp));
    vi.mocked(source.observeHeaders).mockImplementation(() => delay(complete.observeHeaders));

    const result = await createPublicAuditDeterministicBaselineV1({ source }).execute("example.org", new AbortController().signal);

    expect(peak).toBe(2);
    expect(result.observations.map(({ controlId }) => controlId)).toEqual([
      "DS-DNS-01", "DS-TLS-01", "DS-HTTP-01", "DS-HDR-01",
    ]);
  });

  it.each([
    ["requests", { ...complete.observeDns, requestsCount: 20 }, { ...complete.observeTls, requestsCount: 5 }],
    ["bytes", { ...complete.observeDns, bytesCount: 1_500_000 }, { ...complete.observeTls, bytesCount: 600_000 }],
  ])("cuts later probes and suppresses evidence/counts when aggregate %s exceed scan quota", async (dimension, dns, tls) => {
    const source = makeSource({ observeDns: dns, observeTls: tls });

    const result = await createPublicAuditDeterministicBaselineV1({ source }).execute("example.org", new AbortController().signal);

    expect(result.budget).toEqual({ requestsCount: null, bytesCount: null, causeCode: "analysis_budget_exceeded" });
    expect(result.coverage.complete).toBe(false);
    expect(result.observations[0]).toMatchObject({ status: "observed" });
    expect(result.observations[1]).toMatchObject({ status: "unknown", causeCode: "analysis_budget_exceeded", evidence: {} });
    expect(result.observations[2]).toMatchObject({ status: "unknown", causeCode: "analysis_budget_exceeded", evidence: {} });
    expect(result.observations[3]).toMatchObject({ status: "unknown", causeCode: "analysis_budget_exceeded", evidence: {} });
    expect(source.observeHttp).not.toHaveBeenCalled();
    expect(source.observeHeaders).not.toHaveBeenCalled();
    expect(result.observations[0]).not.toHaveProperty("requestsCount");
    expect(dimension).toBeTruthy();
  });

  it("aborts a cooperative probe still in flight when the completed result crosses aggregate bytes", async () => {
    const source = makeSource({
      observeDns: { ...complete.observeDns, bytesCount: 500_000 },
      observeHttp: { ...complete.observeHttp, bytesCount: 1_700_000 },
    });
    let activeProbeSignal: AbortSignal | undefined;
    vi.mocked(source.observeHeaders).mockImplementation((_hostname, signal) => new Promise((resolve) => {
      activeProbeSignal = signal;
      signal.addEventListener("abort", () => resolve({
        evidence: {}, requestsCount: 0, bytesCount: 0, errorCode: "request_aborted",
      }), { once: true });
    }));

    const result = await createPublicAuditDeterministicBaselineV1({ source }).execute("example.org", new AbortController().signal);

    expect(activeProbeSignal?.aborted).toBe(true);
    expect(result.budget).toMatchObject({ requestsCount: null, bytesCount: null, causeCode: "analysis_budget_exceeded" });
    expect(result.observations[2]).toMatchObject({ status: "unknown", causeCode: "analysis_budget_exceeded", evidence: {} });
    expect(result.observations[3]).toMatchObject({ status: "unknown", causeCode: "analysis_budget_exceeded", evidence: {} });
  });

  it("aborts a cooperative concurrent probe when an observer returns an invalid shape", async () => {
    const source = makeSource({ observeDns: { evidence: {}, requestsCount: 25, bytesCount: 0 } });
    let activeProbeSignal: AbortSignal | undefined;
    vi.mocked(source.observeTls).mockImplementation((_hostname, signal) => new Promise((resolve) => {
      activeProbeSignal = signal;
      signal.addEventListener("abort", () => resolve({
        evidence: {}, requestsCount: 0, bytesCount: 0, errorCode: "request_aborted",
      }), { once: true });
    }));

    const result = await createPublicAuditDeterministicBaselineV1({ source }).execute("example.org", new AbortController().signal);

    expect(activeProbeSignal?.aborted).toBe(true);
    expect(result.observations[0]).toMatchObject({ status: "failed", causeCode: "observer_result_invalid" });
    expect(result.observations[1]).toMatchObject({ status: "unknown", causeCode: "observer_result_invalid" });
    expect(source.observeHttp).not.toHaveBeenCalled();
  });

  it("processes concurrent probe decisions in control order when promises resolve out of order", async () => {
    const source = makeSource({
      observeDns: { ...complete.observeDns, bytesCount: 500_000 },
      observeHeaders: { ...complete.observeHeaders, bytesCount: 1_700_000 },
    });
    let releaseHttp: () => void = () => undefined;
    let httpSignal: AbortSignal | undefined;
    vi.mocked(source.observeHttp).mockImplementation((_hostname, _method, signal) => new Promise((resolve) => {
      httpSignal = signal;
      releaseHttp = () => resolve({ ...complete.observeHttp, bytesCount: 100_000 });
      signal.addEventListener("abort", () => resolve({
        evidence: {}, requestsCount: 0, bytesCount: 0, errorCode: "request_aborted",
      }), { once: true });
    }));

    const resultPending = createPublicAuditDeterministicBaselineV1({ source }).execute("example.org", new AbortController().signal);
    await vi.waitFor(() => expect(source.observeHeaders).toHaveBeenCalledOnce());
    expect(httpSignal?.aborted).toBe(false);
    releaseHttp();
    const result = await resultPending;

    expect(result.observations[2]).toMatchObject({ status: "observed", evidence: { statusCode: 200 } });
    expect(result.observations[3]).toMatchObject({ status: "unknown", causeCode: "analysis_budget_exceeded", evidence: {} });
    expect(result.budget).toEqual({ requestsCount: null, bytesCount: null, causeCode: "analysis_budget_exceeded" });
  });

  it("does not treat a null HTTP status as an observed response", async () => {
    const source = makeSource({
      observeHttp: { evidence: { statusCode: null, redirectedToHttps: false, finalScheme: "http" }, requestsCount: 1, bytesCount: 0 },
    });

    const result = await createPublicAuditDeterministicBaselineV1({ source }).execute("example.org", new AbortController().signal);

    expect(result.observations[2]).toMatchObject({ status: "failed", causeCode: "observer_result_invalid", evidence: {} });
  });

  it("rejects an invalid hostname before calling any observer", async () => {
    const source = makeSource();

    await expect(createPublicAuditDeterministicBaselineV1({ source }).execute("http://127.0.0.1/?token=x", new AbortController().signal))
      .rejects.toThrow("invalid_hostname");
    expect(source.observeDns).not.toHaveBeenCalled();
  });
});
