import { describe, expect, it, vi } from "vitest";
import type { PublicDomainSnapshot, PublicScanReport } from "./scan-store.js";
import { PublicScanDomainResolver } from "./public-scan-domain-resolution.js";

const requestedHostname = "alias.example.net";
const canonicalHostname = "www.alias.example.net";
const future = new Date(Date.now() + 60_000);

function snapshot(hostname: string, report: PublicScanReport | null = null): PublicDomainSnapshot {
  return {
    hostname,
    enrollment: "on_demand",
    profileVersion: "domain-v5",
    optedOut: false,
    activeJobId: null,
    lastReport: report,
  };
}

function report(
  evidence: Record<string, unknown>,
  expiresAt = future,
  hostname = requestedHostname,
): PublicScanReport {
  return {
    id: "report-alias",
    hostname,
    profileVersion: "domain-v5",
    scannerVersion: "test",
    vantage: "same_vps",
    trigger: "requested",
    startedAt: new Date(0),
    completedAt: new Date(1),
    expiresAt,
    verdict: "pass",
    scope: ["/"],
    checks: [{
      controlId: "DS-HTTP-01",
      status: "pass",
      required: true,
      severity: "high",
      observedAt: new Date(1),
      targetPath: "/",
      method: "GET",
      summary: "redirect checked",
      limitation: "",
      evidence,
    }],
    certification: null,
    providerCatalogVersion: null,
  };
}

function redirectEvidence(statusCode: 301 | 308 = 301): Record<string, unknown> {
  return {
    requestedHostname,
    finalHostname: canonicalHostname,
    canonicalHostname,
    redirectFromHostname: requestedHostname,
    redirectToHostname: canonicalHostname,
    redirectStatusCode: statusCode,
    statusCode: 200,
  };
}

describe("PublicScanDomainResolver", () => {
  it("returns null when the base reader has no snapshot", async () => {
    const read = vi.fn().mockResolvedValue(null);
    await expect(new PublicScanDomainResolver(read).read(requestedHostname)).resolves.toBeNull();
    expect(read).toHaveBeenCalledWith(requestedHostname, null, null);
  });

  it("returns the base snapshot when it has no report", async () => {
    const base = snapshot(requestedHostname);
    const read = vi.fn().mockResolvedValue(base);
    await expect(new PublicScanDomainResolver(read).read(requestedHostname)).resolves.toBe(base);
    expect(read).toHaveBeenCalledTimes(1);
  });

  it("normalizes an exact URL and rejects a URL for another hostname", async () => {
    const base = snapshot(requestedHostname);
    const read = vi.fn().mockResolvedValue(base);
    await expect(new PublicScanDomainResolver(read).read(requestedHostname, "https://alias.example.net/careers?campaign=summer"))
      .resolves.toBe(base);
    expect(read).toHaveBeenCalledWith(requestedHostname, "/careers?campaign=summer", "https://alias.example.net/careers?campaign=summer");
    await expect(new PublicScanDomainResolver(read).read(requestedHostname, "https://other.example.net/"))
      .rejects.toThrow("invalid_scan_target_url");
  });

  it.each([
    ["resolveAlias=false", false, undefined],
    ["an exact URL", true, "https://alias.example.net/"],
  ])("does not resolve an alias for %s", async (_label, resolveAlias, targetUrl) => {
    const base = snapshot(requestedHostname, report(redirectEvidence()));
    const read = vi.fn().mockResolvedValue(base);
    const result = await new PublicScanDomainResolver(read).read(requestedHostname, targetUrl, resolveAlias);
    expect(result).toBe(base);
    expect(read).toHaveBeenCalledTimes(1);
  });

  it.each([301, 308] as const)("reads a verified %s destination and keeps the requested hostname", async (status) => {
    const aliasSnapshot = snapshot(requestedHostname, report(redirectEvidence(status)));
    const canonicalSnapshot = snapshot(canonicalHostname);
    const read = vi.fn()
      .mockResolvedValueOnce(aliasSnapshot)
      .mockResolvedValueOnce(canonicalSnapshot);
    const result = await new PublicScanDomainResolver(read).read(requestedHostname);
    expect(read.mock.calls).toEqual([
      [requestedHostname, null, null],
      [canonicalHostname, null, null],
    ]);
    expect(result).toEqual({
      ...canonicalSnapshot,
      hostname: requestedHostname,
      hostnameResolution: {
        observedReportId: "report-alias",
        requestedHostname,
        canonicalHostname,
        statusCode: status,
        responseStatusCode: 200,
        fromHostname: requestedHostname,
        toHostname: canonicalHostname,
      },
    });
  });

  it("returns the base snapshot without alias resolution for expired or unsupported redirects", async () => {
    for (const evidence of [
      { ...redirectEvidence(301), redirectStatusCode: 302 },
      { ...redirectEvidence(301), redirectToHostname: "other.example.net" },
    ]) {
      const base = snapshot(requestedHostname, report(evidence));
      const read = vi.fn().mockResolvedValue(base);
      await expect(new PublicScanDomainResolver(read).read(requestedHostname)).resolves.toBe(base);
      expect(read).toHaveBeenCalledTimes(1);
    }
    const expiredBase = snapshot(requestedHostname, report(redirectEvidence(), new Date(0)));
    const expiredRead = vi.fn().mockResolvedValue(expiredBase);
    await expect(new PublicScanDomainResolver(expiredRead).read(requestedHostname)).resolves.toBe(expiredBase);
    expect(expiredRead).toHaveBeenCalledTimes(1);
  });

  it("continues resolving a verified redirect chain as the facade did", async () => {
    const secondHostname = "edge.alias.example.net";
    const first = snapshot(requestedHostname, report(redirectEvidence(301)));
    const second = snapshot(canonicalHostname, report({
      requestedHostname: canonicalHostname,
      finalHostname: secondHostname,
      canonicalHostname: secondHostname,
      redirectFromHostname: canonicalHostname,
      redirectToHostname: secondHostname,
      redirectStatusCode: 308,
      statusCode: 200,
    }));
    const destination = snapshot(secondHostname, report({}, future, secondHostname));
    const read = vi.fn()
      .mockResolvedValueOnce(first)
      .mockResolvedValueOnce(second)
      .mockResolvedValueOnce(destination);
    await expect(new PublicScanDomainResolver(read).read(requestedHostname)).resolves.toMatchObject({
      hostname: requestedHostname,
      lastReport: { hostname: secondHostname },
      hostnameResolution: { canonicalHostname, statusCode: 301 },
    });
    expect(read.mock.calls).toEqual([
      [requestedHostname, null, null],
      [canonicalHostname, null, null],
      [secondHostname, null, null],
    ]);
  });

  it("clears the report and retains resolution evidence when the destination is absent", async () => {
    const base = snapshot(requestedHostname, report(redirectEvidence(308)));
    const read = vi.fn().mockResolvedValueOnce(base).mockResolvedValueOnce(null);
    await expect(new PublicScanDomainResolver(read).read(requestedHostname)).resolves.toMatchObject({
      hostname: requestedHostname,
      lastReport: null,
      hostnameResolution: { canonicalHostname, statusCode: 308 },
    });
  });

  it("propagates base reader failures", async () => {
    const read = vi.fn().mockRejectedValue(new Error("database_read_failed"));
    await expect(new PublicScanDomainResolver(read).read(requestedHostname)).rejects.toThrow("database_read_failed");
  });
});
