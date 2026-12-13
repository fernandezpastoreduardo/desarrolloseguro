import { assessSecurityHeaders } from "@desarrolloseguro/core";
import { request as defaultHttpRequest } from "node:http";
import type { ClientRequest, IncomingMessage, RequestOptions } from "node:http";
import { request as defaultHttpsRequest } from "node:https";
import { connect as defaultTlsConnect } from "node:tls";
import type { ConnectionOptions, TLSSocket } from "node:tls";
import {
  resolvePinnedPublicIpv4,
  resolvePublicCapturePinnedIpv4WithObservationV1,
  type PrivacyDnsLookup,
} from "./privacy-egress-policy.js";
import { PinnedTransportError, safeTransportErrorCode } from "./pinned-transport-error.js";
import {
  PUBLIC_AUDIT_LUNA_RECHECK_PROXY_MAX_BYTES_V2,
  PUBLIC_AUDIT_LUNA_RECHECK_PROXY_MAX_REQUESTS_V2,
  type PublicAuditLunaRecheckProxyRequestV2,
} from "./public-audit-luna-recheck-proxy-protocol-v2.js";

const MAX_RESPONSE_HEADER_BYTES = 16 * 1_024;
const NETWORK_TIMEOUT_MS = 8_000;
const TLS_PROBES = [
  { version: "TLSv1" as const, acceptedKey: "tls10Accepted", errorKey: "tls10ProbeError" },
  { version: "TLSv1.1" as const, acceptedKey: "tls11Accepted", errorKey: "tls11ProbeError" },
  { version: "TLSv1.2" as const, acceptedKey: "tls12Accepted", errorKey: "tls12ProbeError" },
  { version: "TLSv1.3" as const, acceptedKey: "tls13Accepted", errorKey: "tls13ProbeError" },
];

type HttpFactory = (options: RequestOptions, callback: (response: IncomingMessage) => void) => ClientRequest;
type HttpsFactory = (options: RequestOptions, callback: (response: IncomingMessage) => void) => ClientRequest;
type TlsFactory = (options: ConnectionOptions) => TLSSocket;
export type PublicAuditLunaRecheckProxyProbeDependenciesV2 = {
  dnsLookup?: PrivacyDnsLookup;
  httpRequestFactory?: HttpFactory;
  httpsRequestFactory?: HttpsFactory;
  tlsConnectFactory?: TlsFactory;
};

/** Fixed DNS/TLS/HTTP/header probes that execute in the egress proxy process. */
export function createPublicAuditLunaRecheckProxyProbeV2(
  dependencies: PublicAuditLunaRecheckProxyProbeDependenciesV2 = {},
): {
  execute(request: PublicAuditLunaRecheckProxyRequestV2, signal: AbortSignal): Promise<unknown>;
} {
  const dnsLookup = dependencies.dnsLookup;
  const httpRequest = dependencies.httpRequestFactory ?? defaultHttpRequest;
  const httpsRequest = dependencies.httpsRequestFactory ?? defaultHttpsRequest;
  const tlsConnect = dependencies.tlsConnectFactory ?? defaultTlsConnect;

  return {
    async execute(request, signal) {
      const budget = createBudget();
      try {
        throwIfAborted(signal);
        const evidence = await observe(request, signal, budget, { dnsLookup, httpRequest, httpsRequest, tlsConnect });
        return makeResponse(request, "rechecked", evidence, budget, null);
      } catch (error) {
        if (signal.aborted) return makeResponse(request, "unavailable", {}, budget, "request_aborted");
        const code = safeTransportErrorCode(error, "transport_failed");
        return makeResponse(request, "unavailable", {}, budget, code);
      }
    },
  };
}

async function observe(
  request: PublicAuditLunaRecheckProxyRequestV2,
  signal: AbortSignal,
  budget: ProbeBudget,
  dependencies: {
    dnsLookup?: PrivacyDnsLookup;
    httpRequest: HttpFactory;
    httpsRequest: HttpsFactory;
    tlsConnect: TlsFactory;
  },
): Promise<Record<string, boolean | number | string>> {
  switch (request.controlId) {
    case "DS-DNS-01": return observeDns(request.hostname, signal, budget, dependencies.dnsLookup);
    case "DS-TLS-01": return observeTls(request.hostname, signal, budget, dependencies.tlsConnect, false);
    case "DS-TLS-02": return observeTlsVersions(request.hostname, signal, budget, dependencies.tlsConnect);
    case "DS-HTTP-01": return observeHttp(request.hostname, signal, budget, dependencies.httpRequest);
    case "DS-HDR-01": return observeHeaders(request.hostname, signal, budget, dependencies.httpsRequest);
  }
}

async function observeDns(
  hostname: string,
  signal: AbortSignal,
  budget: ProbeBudget,
  dnsLookup?: PrivacyDnsLookup,
): Promise<Record<string, boolean | number | string>> {
  budget.beginRequest();
  throwIfAborted(signal);
  const result = await resolvePublicCapturePinnedIpv4WithObservationV1(hostname, dnsLookup);
  throwIfAborted(signal);
  if (result.observation.status === "resolution_failed" || result.observation.status === "incomplete") {
    throw new PinnedTransportError("dns_resolution_failed", budget.requestsCount, budget.bytesCount);
  }
  if (result.connection.status === "failed") {
    throw new PinnedTransportError("dns_resolution_failed", budget.requestsCount, budget.bytesCount);
  }
  if (result.connection.status === "blocked") {
    const cause = result.observation.addressClass === "contains_non_public"
      ? "contains_non_public"
      : "unknown";
    return {
      addressClass: cause,
      aRecordCount: result.observation.aRecordCount,
      aaaaRecordCount: result.observation.aaaaRecordCount,
    };
  }
  return {
    addressClass: result.observation.addressClass === "all_public" ? "public" : "unknown",
    aRecordCount: result.observation.aRecordCount,
    aaaaRecordCount: result.observation.aaaaRecordCount,
  };
}

async function observeTls(
  hostname: string,
  signal: AbortSignal,
  budget: ProbeBudget,
  tlsConnect: TlsFactory,
  allowUntrustedCertificate: boolean,
): Promise<Record<string, boolean | number | string>> {
  let result: { authorized: boolean; protocol: string | null };
  try { result = await tlsHandshake(hostname, undefined, signal, budget, tlsConnect, allowUntrustedCertificate); }
  catch (error) {
    if (!allowUntrustedCertificate && safeTransportErrorCode(error, "transport_failed") === "tls_certificate_invalid") {
      return { certificateValid: false };
    }
    throw error;
  }
  if (!result.authorized || !result.protocol) {
    throw new PinnedTransportError("tls_certificate_invalid", budget.requestsCount, budget.bytesCount);
  }
  return {
    certificateValid: true,
    hostnameMatches: true,
    ...(result.protocol === "TLSv1.2" || result.protocol === "TLSv1.3" ? { protocol: result.protocol } : {}),
  };
}

async function observeTlsVersions(
  hostname: string,
  signal: AbortSignal,
  budget: ProbeBudget,
  tlsConnect: TlsFactory,
): Promise<Record<string, boolean | number | string>> {
  const evidence: Record<string, boolean | number | string> = {};
  for (const probe of TLS_PROBES) {
    throwIfAborted(signal);
    try {
      const result = await tlsHandshake(hostname, probe.version, signal, budget, tlsConnect, true);
      evidence[probe.acceptedKey] = result.protocol === probe.version;
    } catch (error) {
      if (signal.aborted) throw error;
      evidence[probe.errorKey] = safeTransportErrorCode(error, "transport_failed");
    }
  }
  return evidence;
}

async function observeHttp(
  hostname: string,
  signal: AbortSignal,
  budget: ProbeBudget,
  requestFactory: HttpFactory,
): Promise<Record<string, boolean | number | string>> {
  const response = await requestHead(hostname, "http", signal, budget, requestFactory);
  return {
    statusCode: response.statusCode,
    redirectedToHttps: isSameHostHttpsRedirect(response.location, hostname),
    finalScheme: "http",
  };
}

async function observeHeaders(
  hostname: string,
  signal: AbortSignal,
  budget: ProbeBudget,
  requestFactory: HttpsFactory,
): Promise<Record<string, boolean | number | string>> {
  const response = await requestHead(hostname, "https", signal, budget, requestFactory);
  const headers = assessSecurityHeaders(response.headers, "https").evidence;
  if (!headers) throw new PinnedTransportError("invalid_http_response", budget.requestsCount, budget.bytesCount);
  return { finalScheme: "https", ...headers };
}

async function requestHead(
  hostname: string,
  scheme: "http" | "https",
  signal: AbortSignal,
  budget: ProbeBudget,
  requestFactory: HttpFactory | HttpsFactory,
): Promise<{ statusCode: number; location: string | undefined; headers: IncomingMessage["headers"] }> {
  budget.beginRequest();
  throwIfAborted(signal);
  const port = scheme === "https" ? 443 : 80;
  const lookup = createPinnedLookup(hostname);
  return new Promise((resolve, reject) => {
    let response: IncomingMessage | undefined;
    let request: ClientRequest | undefined;
    let completed = false;
    let bodyBytes = 0;
    const finishError = (error: unknown): void => {
      if (completed) return;
      completed = true;
      request?.destroy();
      reject(error);
    };
    const abort = (): void => finishError(new PinnedTransportError("request_aborted", budget.requestsCount, budget.bytesCount));
    signal.addEventListener("abort", abort, { once: true });
    try {
      request = requestFactory({
        protocol: `${scheme}:`, hostname, port, path: "/", method: "HEAD", lookup,
        agent: false, maxHeaderSize: MAX_RESPONSE_HEADER_BYTES,
        headers: { host: hostname, accept: "*/*", "accept-encoding": "identity", connection: "close" },
      }, (incoming) => {
        response = incoming;
        const statusCode = incoming.statusCode;
        if (!statusCode || statusCode < 100 || statusCode > 599) {
          finishError(new PinnedTransportError("invalid_http_response", budget.requestsCount, budget.bytesCount));
          return;
        }
        const headerBytes = rawHeaderBytes(incoming.rawHeaders);
        if (headerBytes > MAX_RESPONSE_HEADER_BYTES || budget.bytesCount + headerBytes > PUBLIC_AUDIT_LUNA_RECHECK_PROXY_MAX_BYTES_V2) {
          finishError(new PinnedTransportError("response_size_limit_exceeded", budget.requestsCount, budget.bytesCount));
          return;
        }
        incoming.on("data", (chunk: Buffer | string) => {
          bodyBytes += Buffer.byteLength(chunk);
          if (budget.bytesCount + headerBytes + bodyBytes > PUBLIC_AUDIT_LUNA_RECHECK_PROXY_MAX_BYTES_V2) {
            finishError(new PinnedTransportError("response_size_limit_exceeded", budget.requestsCount, budget.bytesCount));
          }
        });
        incoming.once("error", finishError);
        incoming.once("end", () => {
          if (completed) return;
          completed = true;
          signal.removeEventListener("abort", abort);
          const bytes = headerBytes + bodyBytes;
          budget.reserveBytes(bytes);
          resolve({ statusCode, location: incoming.headers.location, headers: incoming.headers });
        });
        incoming.resume();
      });
      request.setTimeout(NETWORK_TIMEOUT_MS, () => finishError(new PinnedTransportError("request_timeout", budget.requestsCount, budget.bytesCount)));
      request.once("error", finishError);
      request.end();
    } catch (error) {
      finishError(error);
    }
    request?.once("close", () => {
      if (response === undefined && !completed) finishError(new PinnedTransportError("connection_failed", budget.requestsCount, budget.bytesCount));
    });
  });
}

function tlsHandshake(
  hostname: string,
  version: "TLSv1" | "TLSv1.1" | "TLSv1.2" | "TLSv1.3" | undefined,
  signal: AbortSignal,
  budget: ProbeBudget,
  tlsConnect: TlsFactory,
  allowUntrustedCertificate: boolean,
): Promise<{ authorized: boolean; protocol: string | null }> {
  budget.beginRequest();
  throwIfAborted(signal);
  return new Promise((resolve, reject) => {
    let socket: TLSSocket | undefined;
    let settled = false;
    const finish = (error?: unknown): void => {
      if (settled) return;
      settled = true;
      signal.removeEventListener("abort", abort);
      socket?.destroy();
      if (error !== undefined) reject(error);
      else resolve({ authorized: socket?.authorized ?? false, protocol: socket?.getProtocol() ?? null });
    };
    const abort = (): void => finish(new PinnedTransportError("request_aborted", budget.requestsCount, budget.bytesCount));
    signal.addEventListener("abort", abort, { once: true });
    try {
      const options: ConnectionOptions = {
        host: hostname,
        port: 443,
        servername: hostname,
        lookup: createPinnedLookup(hostname),
        rejectUnauthorized: !allowUntrustedCertificate,
        ...(version ? { minVersion: version, maxVersion: version } : {}),
        ...(version === "TLSv1" || version === "TLSv1.1" ? { ciphers: "DEFAULT:@SECLEVEL=0" } : {}),
      };
      socket = tlsConnect(options);
      socket.setTimeout(NETWORK_TIMEOUT_MS, () => finish(new PinnedTransportError("request_timeout", budget.requestsCount, budget.bytesCount)));
      socket.once("secureConnect", () => {
        const bytes = socket?.bytesRead ?? 0;
        if (budget.bytesCount + bytes > PUBLIC_AUDIT_LUNA_RECHECK_PROXY_MAX_BYTES_V2) {
          finish(new PinnedTransportError("response_size_limit_exceeded", budget.requestsCount, budget.bytesCount));
          return;
        }
        budget.reserveBytes(bytes);
        finish();
      });
      socket.once("error", (error) => finish(error));
    } catch (error) {
      finish(error);
    }
  });
}

function createPinnedLookup(hostname: string): NonNullable<RequestOptions["lookup"]> & NonNullable<ConnectionOptions["lookup"]> {
  return ((inputHostname: string, options: number | { family?: number; all?: boolean }, callback: (...args: unknown[]) => void) => {
    if (inputHostname !== hostname) {
      callback(Object.assign(new Error("privacy_dns_hostname_blocked"), { code: "EHOSTUNREACH" }));
      return;
    }
    void resolvePinnedPublicIpv4(hostname).then((address) => {
      if (typeof options === "object" && options.all) callback(null, [{ address, family: 4 }]);
      else callback(null, address, 4);
    }, () => callback(Object.assign(new Error("dns_resolution_failed"), { code: "EHOSTUNREACH" })));
  }) as NonNullable<RequestOptions["lookup"]> & NonNullable<ConnectionOptions["lookup"]>;
}

function rawHeaderBytes(rawHeaders: readonly string[]): number {
  let total = 2;
  for (let index = 0; index < rawHeaders.length; index += 2) {
    total += Buffer.byteLength(rawHeaders[index] ?? "", "utf8") + Buffer.byteLength(rawHeaders[index + 1] ?? "", "utf8") + 4;
  }
  return total;
}

function isSameHostHttpsRedirect(location: string | undefined, hostname: string): boolean {
  if (!location) return false;
  try {
    const target = new URL(location, `http://${hostname}/`);
    return target.protocol === "https:" && target.hostname.toLowerCase() === hostname;
  } catch { return false; }
}

type ProbeBudget = { requestsCount: number; bytesCount: number; beginRequest(): void; reserveBytes(bytes: number): void };
function createBudget(): ProbeBudget {
  let requestsCount = 0;
  let bytesCount = 0;
  return {
    get requestsCount() { return requestsCount; },
    get bytesCount() { return bytesCount; },
    beginRequest() {
      if (requestsCount >= PUBLIC_AUDIT_LUNA_RECHECK_PROXY_MAX_REQUESTS_V2) {
        throw new PinnedTransportError("request_timeout", requestsCount, bytesCount);
      }
      requestsCount += 1;
    },
    reserveBytes(count) {
      if (!Number.isSafeInteger(count) || count < 0 || bytesCount + count > PUBLIC_AUDIT_LUNA_RECHECK_PROXY_MAX_BYTES_V2) {
        throw new PinnedTransportError("response_size_limit_exceeded", requestsCount, bytesCount);
      }
      bytesCount += count;
    },
  };
}

function makeResponse(
  request: PublicAuditLunaRecheckProxyRequestV2,
  status: "rechecked" | "unavailable",
  evidence: Record<string, boolean | number | string>,
  budget: ProbeBudget,
  causeCode: string | null,
) {
  return {
    protocolVersion: 2,
    kind: "recheck_result",
    analysisId: request.analysisId,
    runId: request.runId,
    requestId: request.requestId,
    controlId: request.controlId,
    hostname: request.hostname,
    phase: request.phase,
    status,
    evidence,
    requestsCount: budget.requestsCount,
    bytesCount: budget.bytesCount,
    causeCode,
  };
}

function throwIfAborted(signal: AbortSignal): void {
  if (signal.aborted) throw new PinnedTransportError("request_aborted", 0, 0);
}
