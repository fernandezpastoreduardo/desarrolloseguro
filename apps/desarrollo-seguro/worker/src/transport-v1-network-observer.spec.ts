import { EventEmitter } from "node:events";
import type { ClientRequest, IncomingMessage } from "node:http";
import type { LookupAddress } from "node:dns";
import { Socket } from "node:net";
import type { RequestOptions as HttpsOptions } from "node:https";
import { TLSSocket } from "node:tls";
import { describe, expect, it, vi } from "vitest";
import type { RequestOptions as HttpOptions } from "node:http";
import { createTransportV1NetworkObserver } from "./transport-v1-network-observer.js";
import type { HttpRequestFactory } from "./pinned-http-upgrade.js";
import type { HttpsRequestFactory } from "./pinned-https-transport.js";
import { getTransportV1BrokerObserverOptions, getTransportV1ObserverProfileOptions } from "./transport-v1-observer-profile-options.js";

const HOSTNAME = "sample.example.net";
const PUBLIC_ADDRESSES: LookupAddress[] = [
  { address: "93.184.216.34", family: 4 },
];
const SECURE_CSP =
  "default-src 'self'; script-src 'sha256-suebgenoyDvF0MseSMQjhvmvvc00cXYsKyXaeDanRCI='; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'";

function makeTlsSocket(protocol: string = "TLSv1.3"): TLSSocket {
  const socket = Object.create(TLSSocket.prototype) as TLSSocket;
  Object.defineProperties(socket, {
    authorized: { value: true },
    getProtocol: { value: () => protocol },
  });
  return socket;
}

function responseWith(
  statusCode: number,
  headers: Record<string, string>,
  body = "",
  protocol = "TLSv1.3",
): IncomingMessage {
  const emitter = new EventEmitter();
  Object.assign(emitter, {
    statusCode,
    headers,
    socket: makeTlsSocket(protocol),
    resume() {
      if (body) emitter.emit("data", Buffer.from(body));
      emitter.emit("end");
      return this;
    },
    destroy() {
      return this;
    },
  });
  return emitter as unknown as IncomingMessage;
}

function httpsFactory(
  responseHeaders: Record<string, string> = {},
  responseBody = "",
): HttpsRequestFactory {
  return vi.fn((_options: HttpsOptions, callback) => {
    const request = new EventEmitter();
    Object.assign(request, {
      end() {
        const tlsProtocol = _options.maxVersion ?? "TLSv1.3";
        callback(
          responseWith(200, {
            "strict-transport-security": "max-age=31536000",
            "x-content-type-options": "nosniff",
            "x-frame-options": "DENY",
            "referrer-policy": "strict-origin-when-cross-origin",
            "content-security-policy": SECURE_CSP,
            ...responseHeaders,
          }, responseBody, String(tlsProtocol)),
        );
        return this;
      },
      destroy() {
        return this;
      },
    });
    return request as unknown as ClientRequest;
  });
}

function httpRedirectFactory(): HttpRequestFactory {
  return vi.fn((_options: HttpOptions, callback) => {
    const request = new EventEmitter();
    Object.assign(request, {
      end() {
        const emitter = new EventEmitter();
        Object.assign(emitter, {
          statusCode: 301,
          headers: { location: `https://${HOSTNAME}/` },
          socket: new Socket(),
          resume() {
            emitter.emit("end");
            return this;
          },
          destroy() {
            return this;
          },
        });
        callback(emitter as unknown as IncomingMessage);
        return this;
      },
      destroy() {
        return this;
      },
    });
    return request as unknown as ClientRequest;
  });
}

describe("createTransportV1NetworkObserver", () => {
  it("composes bounded probes into the profile's minimal evidence", async () => {
    const tlsFactory = httpsFactory();
    const httpFactory = httpRedirectFactory();
    const observer = createTransportV1NetworkObserver({
      diagnosticWriter: vi.fn(),
      dnsResolver: vi.fn().mockResolvedValue(PUBLIC_ADDRESSES),
      lookupFactory: () => vi.fn(),
      httpRequestFactory: httpFactory,
      httpsRequestFactory: tlsFactory,
    });
    const signal = new AbortController().signal;

    await expect(observer.observeDns(HOSTNAME, signal)).resolves.toEqual({
      evidence: {
        addressClass: "public",
        aRecordCount: 1,
        aaaaRecordCount: 0,
      },
      requestsCount: 0,
      bytesCount: 0,
    });
    await expect(observer.observeTls(HOSTNAME, signal)).resolves.toMatchObject({
      evidence: {
        protocol: "TLSv1.3",
        certificateValid: true,
        hostnameMatches: true,
      },
      requestsCount: 1,
      bytesCount: 0,
    });
    await expect(
      observer.observeHttp(HOSTNAME, "HEAD", signal),
    ).resolves.toMatchObject({
      evidence: {
        statusCode: 200,
        redirectedToHttps: true,
        finalScheme: "https",
      },
      requestsCount: 2,
      bytesCount: 0,
    });
    await expect(observer.observeHeaders(HOSTNAME, signal)).resolves.toMatchObject({
      evidence: {
        finalScheme: "https",
        hsts: true,
        nosniff: true,
        frameProtection: true,
        referrerPolicy: true,
        csp: true,
      },
      requestsCount: 1,
      bytesCount: 0,
    });
    expect(httpFactory).toHaveBeenCalledTimes(1);
    expect(tlsFactory).toHaveBeenCalledTimes(3);
  });

  it("measures each supported TLS version with a version-pinned read-only probe", async () => {
    const requestFactory = httpsFactory();
    const observer = createTransportV1NetworkObserver({
      diagnosticWriter: vi.fn(),
      dnsResolver: vi.fn().mockResolvedValue(PUBLIC_ADDRESSES),
      lookupFactory: () => vi.fn(),
      httpsRequestFactory: requestFactory,
      probeTlsVersions: true,
    });

    await expect(observer.observeTls(HOSTNAME, new AbortController().signal)).resolves.toMatchObject({
      evidence: {
        protocol: "TLSv1.3",
        certificateValid: true,
        hostnameMatches: true,
        tls10Accepted: true,
        tls11Accepted: true,
        tls12Accepted: true,
        tls13Accepted: true,
      },
      requestsCount: 5,
    });
    expect(requestFactory).toHaveBeenCalledTimes(5);
    for (const [options] of vi.mocked(requestFactory).mock.calls.slice(1)) {
      expect(options.minVersion).toBe(options.maxVersion);
      expect(options.rejectUnauthorized).toBe(false);
      expect(options.path).toBe("/");
      expect(options.method).toBe("HEAD");
    }
  });

  it("keeps safe per-version failure categories when a TLS probe cannot connect", async () => {
    const requestFactory: HttpsRequestFactory = vi.fn((options, callback) => {
      const request = new EventEmitter();
      Object.assign(request, {
        end() {
          if (options.maxVersion) {
            const error = Object.assign(new Error("private socket detail"), { code: "ECONNRESET" });
            request.emit("error", error);
          } else {
            callback(responseWith(200, {}, "", "TLSv1.3"));
          }
          return this;
        },
        destroy() {
          return this;
        },
      });
      return request as unknown as ClientRequest;
    });
    const observer = createTransportV1NetworkObserver({
      diagnosticWriter: vi.fn(),
      lookupFactory: () => vi.fn(),
      httpsRequestFactory: requestFactory,
      probeTlsVersions: true,
    });

    const result = await observer.observeTls(HOSTNAME, new AbortController().signal);

    expect(result.evidence).toMatchObject({
      tls10ProbeError: "connection_failed",
      tls11ProbeError: "connection_failed",
      tls12ProbeError: "connection_failed",
      tls13ProbeError: "connection_failed",
    });
    expect(JSON.stringify(result)).not.toContain("private socket detail");
  });

  it("does not turn an unreachable host into TLS observation evidence, even when the version probes fail with another code", async () => {
    const requestFactory: HttpsRequestFactory = vi.fn((options) => {
      const request = new EventEmitter();
      Object.assign(request, {
        end() {
          const code = options.maxVersion ? "ENOTFOUND" : "ECONNRESET";
          request.emit("error", Object.assign(new Error("private socket detail"), { code }));
          return this;
        },
        destroy() {
          return this;
        },
      });
      return request as unknown as ClientRequest;
    });
    const observer = createTransportV1NetworkObserver({
      diagnosticWriter: vi.fn(),
      lookupFactory: () => vi.fn(),
      httpsRequestFactory: requestFactory,
      probeTlsVersions: true,
    });

    const result = await observer.observeTls(HOSTNAME, new AbortController().signal);

    expect(result.errorCode).toBe("connection_failed");
    expect(result.evidence).toEqual({});
    expect(JSON.stringify(result)).not.toContain("private socket detail");
  });

  it("records a rejected legacy TLS version as an explicit negative", async () => {
    const requestFactory: HttpsRequestFactory = vi.fn((options, callback) => {
      const request = new EventEmitter();
      Object.assign(request, {
        end() {
          if (options.maxVersion === "TLSv1" || options.maxVersion === "TLSv1.1") {
            request.emit("error", Object.assign(new Error("private protocol details"), { code: "EPROTO" }));
          } else {
            callback(responseWith(200, {}, "", String(options.maxVersion ?? "TLSv1.3")));
          }
          return this;
        },
        destroy() {
          return this;
        },
      });
      return request as unknown as ClientRequest;
    });
    const observer = createTransportV1NetworkObserver({
      diagnosticWriter: vi.fn(),
      lookupFactory: () => vi.fn(),
      httpsRequestFactory: requestFactory,
      probeTlsVersions: true,
    });

    await expect(observer.observeTls(HOSTNAME, new AbortController().signal)).resolves.toMatchObject({
      evidence: {
        tls10Accepted: false,
        tls11Accepted: false,
        tls12Accepted: true,
        tls13Accepted: true,
      },
    });
  });

  it("runs the version matrix sequentially to stay within the network concurrency budget", async () => {
    let activeRequests = 0;
    let peakActiveRequests = 0;
    const requestFactory: HttpsRequestFactory = vi.fn((options, callback) => {
      const request = new EventEmitter();
      Object.assign(request, {
        end() {
          activeRequests += 1;
          peakActiveRequests = Math.max(peakActiveRequests, activeRequests);
          setTimeout(() => {
            callback(responseWith(200, {}, "", String(options.maxVersion ?? "TLSv1.3")));
            activeRequests -= 1;
          }, 5);
          return this;
        },
        destroy() {
          return this;
        },
      });
      return request as unknown as ClientRequest;
    });
    const observer = createTransportV1NetworkObserver({
      diagnosticWriter: vi.fn(),
      lookupFactory: () => vi.fn(),
      httpsRequestFactory: requestFactory,
      probeTlsVersions: true,
    });

    const result = await observer.observeTls(HOSTNAME, new AbortController().signal);

    expect(peakActiveRequests).toBe(1);
    expect(result.evidence).toMatchObject({
      tls10Accepted: true,
      tls11Accepted: true,
      tls12Accepted: true,
      tls13Accepted: true,
    });
  });

  it("passes only aggregate cookie signals across the broker evidence boundary", async () => {
    const observer = createTransportV1NetworkObserver({
      diagnosticWriter: vi.fn(),
      lookupFactory: () => vi.fn(),
      httpsRequestFactory: httpsFactory(
        {
          "content-type": "text/html; charset=utf-8",
          "set-cookie": "_ga=secret-cookie-value; Path=/; SameSite=Lax",
        },
        "<button>Rechazar</button>",
      ),
      inspectPage: true,
    });

    const result = await observer.observeHeaders(
      HOSTNAME,
      new AbortController().signal,
    );

    expect(result.evidence).toMatchObject({
      inspected: true,
      cookieCount: 1,
      insecureCookieCount: 1,
      catalogMatchCount: 1,
      consentPromptDetected: true,
    });
    expect(JSON.stringify(result)).not.toContain("secret-cookie-value");
    expect(JSON.stringify(result)).not.toContain("_ga");
  });

  it("inspects a 278 KiB public page within the shared response bound", async () => {
    const body = `<html><body>${"x".repeat(278 * 1024)}<button>Rechazar</button></body></html>`;
    const observer = createTransportV1NetworkObserver({
      httpsRequestFactory: httpsFactory({ "content-type": "text/html; charset=utf-8" }, body),
      inspectPage: true,
      inspectPublicPolicies: true,
      allowCustomTargetPath: true,
      diagnosticWriter: vi.fn(),
    });

    const result = await observer.observeHeaders(HOSTNAME, new AbortController().signal);

    expect(result.errorCode).toBeUndefined();
    expect(result.evidence).toMatchObject({ inspected: true });
    expect(result.bytesCount).toBeGreaterThan(278 * 1024);
    expect(JSON.stringify(result)).not.toContain(body);
  });

  it("follows only discovered policy links and returns bounded classification evidence", async () => {
    const policyBody = "Google Analytics se utiliza para analítica y medición de audiencia.";
    const fetchPolicy = vi.fn().mockResolvedValue({
      statusCode: 200,
      contentType: "text/html; charset=utf-8",
      html: `<p>${policyBody}</p>`,
      requestsCount: 1,
      bytesCount: Buffer.byteLength(policyBody),
      redirectCount: 0,
    });
    const observer = createTransportV1NetworkObserver({
      diagnosticWriter: vi.fn(),
      lookupFactory: () => vi.fn(),
      httpsRequestFactory: httpsFactory(
        { "content-type": "text/html; charset=utf-8" },
        '<a href="/politica-de-privacidad?campaign=secret#tracking">Privacidad</a>',
      ),
      inspectPublicPolicies: true,
      publicPolicyFetchDocument: fetchPolicy,
    });

    const result = await observer.observeHeaders(HOSTNAME, new AbortController().signal);

    expect(fetchPolicy).toHaveBeenCalledWith(expect.objectContaining({
      method: "GET",
      hostname: HOSTNAME,
      path: "/politica-de-privacidad",
    }));
    expect(result.evidence).toMatchObject({
      publicPolicyLinksFound: 1,
      publicPolicyPagesInspected: 1,
      publicPolicyProviderMentions: 1,
      publicPolicyProvidersMissingPurpose: 0,
      publicPolicyCategories: "analytics",
      publicPolicyAuditorError: false,
      publicPolicyBudgetExhausted: false,
    });
    expect(result.evidence.publicPolicyDeclaredServices).toContain(policyBody);
    expect(JSON.stringify(result)).not.toContain("campaign=secret");
    expect(JSON.stringify(result)).not.toContain("tracking");
  });

  it("carries the HSTS policy of the final HTTPS response on the headers probe, outside the evidence", async () => {
    const observer = createTransportV1NetworkObserver({
      diagnosticWriter: vi.fn(),
      dnsResolver: vi.fn().mockResolvedValue(PUBLIC_ADDRESSES),
      lookupFactory: () => vi.fn(),
      httpsRequestFactory: httpsFactory({ "strict-transport-security": "max-age=31536000; includeSubDomains" }),
    });

    const result = await observer.observeHeaders(HOSTNAME, new AbortController().signal);

    expect(result.hstsPolicy).toEqual({ state: "active", maxAgeSeconds: 31536000, includeSubDomains: true });
    expect(result.evidence).not.toHaveProperty("hstsPolicy");
  });

  it("omits the HSTS policy when the headers request cannot connect", async () => {
    const requestFactory: HttpsRequestFactory = vi.fn(() => {
      const request = new EventEmitter();
      Object.assign(request, {
        end() {
          request.emit("error", Object.assign(new Error("private socket detail"), { code: "ECONNRESET" }));
          return this;
        },
        destroy() {
          return this;
        },
      });
      return request as unknown as ClientRequest;
    });
    const observer = createTransportV1NetworkObserver({
      diagnosticWriter: vi.fn(),
      dnsResolver: vi.fn().mockResolvedValue(PUBLIC_ADDRESSES),
      lookupFactory: () => vi.fn(),
      httpsRequestFactory: requestFactory,
    });

    const result = await observer.observeHeaders(HOSTNAME, new AbortController().signal);

    expect(result).not.toHaveProperty("hstsPolicy");
  });

  it("does not infer HTTPS header evidence from an unauthorized TLS response", async () => {
    const factory = vi.fn((_options: HttpsOptions, callback) => {
      const socket = Object.create(TLSSocket.prototype) as TLSSocket;
      Object.defineProperties(socket, {
        authorized: { value: false },
        getProtocol: { value: () => "TLSv1.3" },
      });
      const emitter = new EventEmitter();
      Object.assign(emitter, {
        statusCode: 200,
        headers: {
          "strict-transport-security": "max-age=31536000",
          "x-content-type-options": "nosniff",
          "x-frame-options": "DENY",
          "referrer-policy": "strict-origin-when-cross-origin",
          "content-security-policy": SECURE_CSP,
        },
        socket,
        resume() {
          emitter.emit("end");
          return this;
        },
      });
      const request = new EventEmitter();
      Object.assign(request, {
        end() {
          callback(emitter as unknown as IncomingMessage);
          return this;
        },
        destroy() {
          return this;
        },
      });
      return request as unknown as ClientRequest;
    });
    const observer = createTransportV1NetworkObserver({
      diagnosticWriter: vi.fn(),
      lookupFactory: () => vi.fn(),
      httpsRequestFactory: factory,
    });

    await expect(
      observer.observeHeaders(HOSTNAME, new AbortController().signal),
    ).resolves.toMatchObject({ evidence: { finalScheme: "https" } });
  });

  it("keeps attempt counts for transport failures without exposing error text", async () => {
    const httpFactory: HttpRequestFactory = vi.fn(() => {
      const request = new EventEmitter();
      Object.assign(request, {
        end() {
          request.emit("error", new Error("private transport detail"));
          return this;
        },
        destroy() {
          return this;
        },
      });
      return request as unknown as ClientRequest;
    });
    const observer = createTransportV1NetworkObserver({
      diagnosticWriter: vi.fn(),
      lookupFactory: () => vi.fn(),
      httpRequestFactory: httpFactory,
    });

    const result = await observer.observeHttp(
      HOSTNAME,
      "GET",
      new AbortController().signal,
    );

    expect(result).toEqual({
      evidence: {},
      requestsCount: 1,
      bytesCount: 0,
      errorCode: "http_request_failed",
    });
    expect(JSON.stringify(result)).not.toContain("private transport detail");
  });

  it("categorizes DNS failures without returning resolver details", async () => {
    const diagnostics: string[] = [];
    const resolverError = Object.assign(new Error("private resolver detail"), { code: "EAI_AGAIN" });
    const observer = createTransportV1NetworkObserver({
      dnsResolver: vi.fn().mockRejectedValue(resolverError),
      diagnosticWriter: (line) => diagnostics.push(line),
    });

    const result = await observer.observeDns(
      HOSTNAME,
      new AbortController().signal,
    );

    expect(result).toMatchObject({
      evidence: {},
      errorCode: "dns_resolution_failed",
    });
    expect(JSON.stringify(result)).not.toContain("private resolver detail");
    expect(diagnostics).toHaveLength(1);
    expect(JSON.parse(diagnostics[0] ?? "{}")).toMatchObject({
      type: "network_probe_exception",
      hostname: HOSTNAME,
      operation: "dns",
      errorCode: "dns_resolution_failed",
      exception: {
        message: "pinned_dns_lookup_failed",
        cause: { message: "pinned_dns_lookup_failed", cause: { message: "private resolver detail", code: "EAI_AGAIN" } },
      },
    });
  });
});

describe("certificate failure diagnosis", () => {
  function certificateFactory(authorizationError: string | null, tolerantFails = false): HttpsRequestFactory {
    return vi.fn((options: HttpsOptions, callback) => {
      const request = new EventEmitter();
      Object.assign(request, {
        end() {
          if (options.rejectUnauthorized !== false) {
            request.emit("error", Object.assign(new Error("certificate detail"), { code: authorizationError ?? "CERT_HAS_EXPIRED" }));
          } else if (tolerantFails) {
            request.emit("error", Object.assign(new Error("reset"), { code: "ECONNRESET" }));
          } else {
            const response = responseWith(200, {});
            const socket = Object.create(TLSSocket.prototype) as TLSSocket;
            Object.defineProperties(socket, {
              authorized: { value: false },
              authorizationError: { value: authorizationError ?? undefined },
              getProtocol: { value: () => "TLSv1.3" },
            });
            Object.assign(response, { socket });
            callback(response);
          }
          return this;
        },
        destroy() {
          return this;
        },
      });
      return request as unknown as ClientRequest;
    });
  }

  function observe(factory: HttpsRequestFactory, diagnoseCertificateFailure: boolean) {
    return createTransportV1NetworkObserver({
      diagnosticWriter: vi.fn(),
      dnsResolver: vi.fn().mockResolvedValue(PUBLIC_ADDRESSES),
      lookupFactory: () => vi.fn(),
      httpsRequestFactory: factory,
      diagnoseCertificateFailure,
    }).observeTls(HOSTNAME, new AbortController().signal);
  }

  it.each([
    ["CERT_HAS_EXPIRED", "expired"],
    ["DEPTH_ZERO_SELF_SIGNED_CERT", "self_signed"],
    ["ERR_TLS_CERT_ALTNAME_INVALID", "hostname_mismatch"],
    ["UNABLE_TO_VERIFY_LEAF_SIGNATURE", "not_verifiable"],
  ])("reads the reason for %s with one extra read-only handshake", async (code, reason) => {
    const factory = certificateFactory(code);
    const result = await observe(factory, true);

    expect(result.errorCode).toBe("tls_certificate_invalid");
    expect(result.evidence).toEqual({ certificateFailureReason: reason });
    expect(factory).toHaveBeenCalledTimes(2);
    const [, tolerant] = vi.mocked(factory).mock.calls;
    expect(tolerant?.[0]).toMatchObject({ method: "HEAD", path: "/", rejectUnauthorized: false });
  });

  it("keeps the V1 behavior exactly when the diagnosis is off", async () => {
    const factory = certificateFactory("CERT_HAS_EXPIRED");
    const result = await observe(factory, false);

    expect(result.errorCode).toBe("tls_certificate_invalid");
    expect(result.evidence).toEqual({});
    expect(factory).toHaveBeenCalledTimes(1);
  });

  it("does not diagnose a verification that succeeded", async () => {
    const factory = httpsFactory();
    const result = await observe(factory, true);

    expect(result.errorCode).toBeUndefined();
    expect(result.evidence).not.toHaveProperty("certificateFailureReason");
    expect(factory).toHaveBeenCalledTimes(1);
  });

  it("asserts no cause when the tolerant handshake fails or returns an unknown code", async () => {
    const failing = await observe(certificateFactory("CERT_HAS_EXPIRED", true), true);
    expect(failing.errorCode).toBe("tls_certificate_invalid");
    expect(failing.evidence).toEqual({});

    const unknown = await observe(certificateFactory("SOMETHING_NEW"), true);
    expect(unknown.evidence).toEqual({});
  });

  it("returns the internal forensic record in the tls probe result and keeps it out of the published evidence", async () => {
    const factory = certificatePeerFactory("CERT_HAS_EXPIRED", FORENSIC_LEAF_FINGERPRINT);
    const result = await createTransportV1NetworkObserver({
      diagnosticWriter: vi.fn(),
      dnsResolver: vi.fn().mockResolvedValue(PUBLIC_ADDRESSES),
      lookupFactory: () => vi.fn(),
      httpsRequestFactory: factory,
      diagnoseCertificateFailure: true,
      tlsVerificationEnabled: true,
    }).observeTls(HOSTNAME, new AbortController().signal);

    expect(result.evidence).toEqual({ certificateFailureReason: "expired" });
    expect(JSON.stringify(result.evidence)).not.toContain(FORENSIC_LEAF_FINGERPRINT);
    expect(result.certificateForensics).toMatchObject({
      host: HOSTNAME,
      authorizationErrorCode: "CERT_HAS_EXPIRED",
      derivedCategory: "expired",
      hostCertificateRelation: "covered",
      leaf: { sha256: FORENSIC_LEAF_FINGERPRINT, commonName: null, subjectAltNames: [] },
      chainSha256: [FORENSIC_LEAF_FINGERPRINT],
      trustStore: "node_default_root_store",
    });
    expect(result.certificateForensics).not.toHaveProperty("expiresAt");
  });

  it("behaves exactly as before while the verification flag is off: no cause, no record, no extra spend", async () => {
    const factory = certificatePeerFactory("CERT_HAS_EXPIRED", FORENSIC_LEAF_FINGERPRINT);
    const result = await createTransportV1NetworkObserver({
      ...getTransportV1ObserverProfileOptions("transport-v1"),
      diagnosticWriter: vi.fn(),
      dnsResolver: vi.fn().mockResolvedValue(PUBLIC_ADDRESSES),
      lookupFactory: () => vi.fn(),
      httpsRequestFactory: factory,
    }).observeTls(HOSTNAME, new AbortController().signal);

    // Resultado de main: la negociación estricta más las cuatro versiones. El handshake de diagnóstico se hace, como
    // en main, pero no llega ni a la evidencia ni al presupuesto.
    expect(result).toEqual({
      evidence: expect.not.objectContaining({ certificateFailureReason: expect.anything() }),
      requestsCount: 5,
      bytesCount: expect.any(Number),
      errorCode: "tls_certificate_invalid",
    });
    expect(factory).toHaveBeenCalledTimes(6);
  });

  it("keeps the diagnosis with the options the transport-v1 broker really uses", async () => {
    const factory = certificatePeerFactory("CERT_HAS_EXPIRED", FORENSIC_LEAF_FINGERPRINT);
    const result = await createTransportV1NetworkObserver({
      ...getTransportV1BrokerObserverOptions("transport-v1", { DS_TRANSPORT_TLS_VERIFICATION_ENABLED: "true" }),
      diagnosticWriter: vi.fn(),
      dnsResolver: vi.fn().mockResolvedValue(PUBLIC_ADDRESSES),
      lookupFactory: () => vi.fn(),
      httpsRequestFactory: factory,
    }).observeTls(HOSTNAME, new AbortController().signal);

    expect(result.evidence).toMatchObject({ certificateFailureReason: "expired" });
    expect(result.certificateForensics).toMatchObject({ host: HOSTNAME, leaf: { sha256: FORENSIC_LEAF_FINGERPRINT } });
    // Negociacion estricta, diagnostico y las cuatro versiones: todas cuentan para el presupuesto.
    expect(factory).toHaveBeenCalledTimes(6);
    expect(result.requestsCount).toBe(6);
  });

  it("returns no forensic record when the diagnosis is off", async () => {
    const factory = certificatePeerFactory("CERT_HAS_EXPIRED", FORENSIC_LEAF_FINGERPRINT);
    const result = await observe(factory, false);
    expect(result.evidence).toEqual({});
    expect(result.certificateForensics).toBeUndefined();
  });
});

const FORENSIC_LEAF_FINGERPRINT = Array.from({ length: 32 }, () => "CD").join(":");

function certificatePeerFactory(authorizationError: string, fingerprint: string): HttpsRequestFactory {
  return vi.fn((options: HttpsOptions, callback) => {
    const request = new EventEmitter();
    Object.assign(request, {
      end() {
        if (options.rejectUnauthorized !== false) {
          request.emit("error", Object.assign(new Error("certificate detail"), { code: authorizationError }));
        } else {
          const response = responseWith(200, {});
          const socket = Object.create(TLSSocket.prototype) as TLSSocket;
          const peer = {
            fingerprint256: fingerprint,
            subject: { CN: HOSTNAME },
            subjectaltname: `DNS:${HOSTNAME}`,
            issuer: { CN: "Autoridad de prueba" },
            valid_from: "Jan  1 00:00:00 2020 GMT",
            valid_to: "Jan  1 00:00:00 2021 GMT",
          };
          Object.defineProperties(socket, {
            authorized: { value: false },
            authorizationError: { value: authorizationError },
            getProtocol: { value: () => "TLSv1.3" },
            getPeerCertificate: { value: () => peer },
          });
          Object.assign(response, { socket });
          callback(response);
        }
        return this;
      },
      destroy() {
        return this;
      },
    });
    return request as unknown as ClientRequest;
  });
}
