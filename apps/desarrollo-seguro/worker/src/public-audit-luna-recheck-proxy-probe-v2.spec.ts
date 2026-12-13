import { EventEmitter } from "node:events";
import { describe, expect, it, vi } from "vitest";
import { createPublicAuditLunaRecheckProxyProbeV2 } from "./public-audit-luna-recheck-proxy-probe-v2.js";

const request = {
  protocolVersion: 2 as const,
  kind: "recheck" as const,
  analysisId: "123e4567-e89b-42d3-a456-426614174220",
  runId: "123e4567-e89b-42d3-a456-426614174221",
  requestId: "123e4567-e89b-42d3-a456-426614174222",
  controlId: "DS-DNS-01" as const,
  hostname: "example.org",
  phase: "rejected" as const,
};

describe("public audit Luna proxy recheck probes V2", () => {
  it("returns only bounded DNS classifications and counts", async () => {
    const probe = createPublicAuditLunaRecheckProxyProbeV2({
      dnsLookup: async () => [
        { address: "93.184.216.34", family: 4 },
        { address: "2606:2800:220:1:248:1893:25c8:1946", family: 6 },
      ],
    });

    await expect(probe.execute(request, new AbortController().signal)).resolves.toEqual({
      protocolVersion: 2,
      kind: "recheck_result",
      analysisId: request.analysisId,
      runId: request.runId,
      requestId: request.requestId,
      controlId: request.controlId,
      hostname: request.hostname,
      phase: request.phase,
      status: "rechecked",
      evidence: { addressClass: "unknown", aRecordCount: 1, aaaaRecordCount: 1 },
      requestsCount: 1,
      bytesCount: 0,
      causeCode: null,
    });
  });

  it("reports a public DNS address blocked by the connection policy without exposing it", async () => {
    const dnsLookup = vi.fn(async () => [
      { address: "93.184.216.34", family: 4 },
      { address: "10.20.30.40", family: 4 },
    ]);
    const probe = createPublicAuditLunaRecheckProxyProbeV2({ dnsLookup });

    const result = await probe.execute(request, new AbortController().signal);

    expect(result).toMatchObject({
      status: "rechecked",
      evidence: { addressClass: "contains_non_public", aRecordCount: 2, aaaaRecordCount: 0 },
      requestsCount: 1,
      bytesCount: 0,
      causeCode: null,
    });
    expect(JSON.stringify(result)).not.toContain("10.20.30.40");
    expect(dnsLookup).toHaveBeenCalledOnce();
  });

  it("returns a sanitized failure when DNS resolution fails", async () => {
    const probe = createPublicAuditLunaRecheckProxyProbeV2({
      dnsLookup: async () => { throw new Error("resolver details with secret"); },
    });

    await expect(probe.execute(request, new AbortController().signal)).resolves.toMatchObject({
      status: "unavailable",
      evidence: {},
      requestsCount: 1,
      bytesCount: 0,
      causeCode: "dns_resolution_failed",
    });
  });

  it("does not start an observation after cancellation", async () => {
    const dnsLookup = vi.fn(async () => [{ address: "93.184.216.34", family: 4 }]);
    const controller = new AbortController();
    controller.abort();
    const probe = createPublicAuditLunaRecheckProxyProbeV2({ dnsLookup });

    await expect(probe.execute(request, controller.signal)).resolves.toMatchObject({
      status: "unavailable",
      requestsCount: 0,
      causeCode: "request_aborted",
    });
    expect(dnsLookup).not.toHaveBeenCalled();
  });

  it("uses one fixed HEAD request and never follows an HTTP redirect", async () => {
    const response = new EventEmitter() as EventEmitter & {
      statusCode: number; rawHeaders: string[]; headers: { location: string };
      resume(): void;
    };
    response.statusCode = 301;
    response.rawHeaders = ["Location", "https://example.org/next"];
    response.headers = { location: "https://example.org/next" };
    response.resume = () => { response.emit("end"); };
    const clientRequest = new EventEmitter() as EventEmitter & { setTimeout(): void; end(): void; destroy(): void };
    clientRequest.setTimeout = () => undefined;
    clientRequest.end = () => undefined;
    clientRequest.destroy = () => undefined;
    const httpRequestFactory = vi.fn((_options: unknown, callback: (value: unknown) => void) => {
      callback(response);
      return clientRequest;
    });
    const probe = createPublicAuditLunaRecheckProxyProbeV2({ httpRequestFactory: httpRequestFactory as never });
    const httpRequest = { ...request, controlId: "DS-HTTP-01" as const };

    const result = await probe.execute(httpRequest, new AbortController().signal);

    expect(result).toMatchObject({ status: "rechecked", evidence: { statusCode: 301, redirectedToHttps: true, finalScheme: "http" }, requestsCount: 1 });
    expect(httpRequestFactory).toHaveBeenCalledOnce();
    expect(httpRequestFactory.mock.calls[0]?.[0]).toMatchObject({ method: "HEAD", hostname: "example.org", path: "/", port: 80 });
  });

  it("records the verified TLS handshake without exposing certificate or peer details", async () => {
    const socket = new EventEmitter() as EventEmitter & {
      authorized: boolean; bytesRead: number; setTimeout(): void; destroy(): void; getProtocol(): string;
    };
    socket.authorized = true;
    socket.bytesRead = 256;
    socket.setTimeout = () => undefined;
    socket.destroy = () => undefined;
    socket.getProtocol = () => "TLSv1.3";
    const tlsConnectFactory = vi.fn(() => {
      queueMicrotask(() => socket.emit("secureConnect"));
      return socket;
    }) as never;
    const probe = createPublicAuditLunaRecheckProxyProbeV2({ tlsConnectFactory });
    const tlsRequest = { ...request, controlId: "DS-TLS-01" as const };

    const result = await probe.execute(tlsRequest, new AbortController().signal);

    expect(result).toMatchObject({
      status: "rechecked",
      evidence: { certificateValid: true, hostnameMatches: true, protocol: "TLSv1.3" },
      requestsCount: 1,
      bytesCount: 256,
    });
    expect(JSON.stringify(result)).not.toMatch(/peerCertificate|remoteAddress|BEGIN CERTIFICATE|subjectAltName/iu);
  });

  it("reports an invalid certificate as measured evidence rather than a transport outage", async () => {
    const socket = new EventEmitter() as EventEmitter & { setTimeout(): void; destroy(): void };
    socket.setTimeout = () => undefined;
    socket.destroy = () => undefined;
    const tlsConnectFactory = vi.fn(() => {
      queueMicrotask(() => socket.emit("error", Object.assign(new Error("expired certificate details"), { code: "CERT_HAS_EXPIRED" })));
      return socket;
    }) as never;
    const probe = createPublicAuditLunaRecheckProxyProbeV2({ tlsConnectFactory });

    await expect(probe.execute({ ...request, controlId: "DS-TLS-01" }, new AbortController().signal))
      .resolves.toMatchObject({ status: "rechecked", evidence: { certificateValid: false }, requestsCount: 1 });
  });
});
