import { chmod, mkdtemp, rm, stat } from "node:fs/promises";
import { createServer as createSocketServer } from "node:net";
import type { AddressInfo, LookupFunction, Server } from "node:net";
import { createServer as createHttpsServer, request as httpsRequest } from "node:https";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { RuntimeCoordinatorExecutor } from "./runtime-coordinator-executor.js";
import { createPublicAuditDeterministicBaselineV1 } from "./public-audit-deterministic-baseline-v1.js";
import { adaptPublicAuditBaselineToCaptureInputV2 } from "./public-audit-baseline-adapter-v2.js";
import { createTransportChecksReplaySourceV2 } from "./public-audit-transport-replay-source-v2.js";
import type { ScanExecutorResult } from "./public-policy-document-boundary.js";
import {
  createTransportTlsVerifiedExecutor,
  type TransportTlsVerifiableExecutor,
} from "./transport-v1-tls-verified-executor.js";
import {
  createTransportV1NetworkObserver,
  type TransportV1NetworkObserverDependencies,
} from "./transport-v1-network-observer.js";
import { getTransportV1ObserverProfileOptions } from "./transport-v1-observer-profile-options.js";

const HOSTNAME = "scan-fixture.example.net";
const ENABLED = { DS_TRANSPORT_TLS_VERIFICATION_ENABLED: "true" };
const VALID = { protocol: "TLSv1.3", certificateValid: true, hostnameMatches: true };
const SELF_SIGNED = { certificateFailureReason: "self_signed" };
const CAPTURE_IDS = {
  analysisId: "123e4567-e89b-42d3-a456-426614174000",
  runId: "123e4567-e89b-42d3-a456-426614174001",
  requestId: "123e4567-e89b-42d3-a456-426614174002",
};
const VERSIONS = { tls10Accepted: false, tls11Accepted: false, tls12Accepted: true, tls13Accepted: true };
const fixtureModule = createRequire(import.meta.url)("../test/fixtures/https-fixture.cjs") as {
  createEphemeralHttpsFixture: () => { certificate: string; privateKey: string };
};

let fixture: { certificate: string; privateKey: string };
const servers: Server[] = [];
const directories: string[] = [];

beforeAll(() => {
  fixture = fixtureModule.createEphemeralHttpsFixture();
});

afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => new Promise<void>((resolve) => server.close(() => resolve()))));
  await Promise.all(directories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })));
});

async function startTlsServer(): Promise<{ port: number; connections: () => number }> {
  let connections = 0;
  const server = createHttpsServer({ key: fixture.privateKey, cert: fixture.certificate }, (_request, response) => {
    response.writeHead(200);
    response.end();
  });
  server.on("connection", () => { connections += 1; });
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return { port: (server.address() as AddressInfo).port, connections: () => connections };
}

const loopbackLookup: LookupFunction = (_hostname, options, callback) => {
  if (options.all) callback(null, [{ address: "127.0.0.1", family: 4 }]);
  else callback(null, "127.0.0.1", 4);
};

/** Solo loopback: cambia la resolución y el puerto 443 por el del servidor de prueba. */
function loopbackObserver(port: number, trusted: boolean): TransportV1NetworkObserverDependencies {
  return {
    lookupFactory: () => loopbackLookup,
    httpsRequestFactory: (options, callback) => httpsRequest({ ...options, port }, callback),
    diagnosticWriter: () => undefined,
    ...(trusted ? { httpsCa: fixture.certificate } : {}),
  };
}

function check(controlId: string, method: string, evidence: Record<string, unknown>) {
  return {
    controlId, method, status: "pass" as const, required: true as const, severity: "high",
    observedAt: new Date("2026-12-24T10:00:00.000Z"), targetPath: "/", summary: "Sandbox.", limitation: "Sandbox.",
    evidence,
  };
}

function sandboxResult(tls: Record<string, unknown>, requestsCount = 8): ScanExecutorResult {
  return {
    scannerVersion: "transport-v1-network-adapter-1",
    startedAt: new Date("2026-12-24T10:00:00.000Z"),
    completedAt: new Date("2026-12-24T10:00:01.000Z"),
    verdict: "pass",
    scope: ["/"],
    checks: [
      check("DS-DNS-01", "DNS", { addressClass: "public", aRecordCount: 1, aaaaRecordCount: 0 }),
      check("DS-TLS-01", "TLS", tls),
      check("DS-HTTP-01", "HEAD", { statusCode: 200, redirectedToHttps: true, finalScheme: "https" }),
      check("DS-HTTP-01", "GET", { statusCode: 200, redirectedToHttps: true, finalScheme: "https" }),
      check("DS-HDR-01", "GET", {
        finalScheme: "https", hsts: true, nosniff: true, frameProtection: true, referrerPolicy: true, csp: true,
      }),
    ],
    metrics: { requestsCount, bytesCount: 100, durationMs: 1, pagesCount: 0 },
  };
}

function inner(result: ScanExecutorResult): TransportTlsVerifiableExecutor {
  return {
    assertReady: async () => undefined,
    execute: async () => result,
    executeWithNetworkProgress: async () => result,
  };
}

const job = { id: "job-1", hostname: HOSTNAME, profileVersion: "transport-v1", targetUrl: null };

async function verify(claim: Record<string, unknown>, observer: TransportV1NetworkObserverDependencies, requestsCount?: number) {
  const lines: string[] = [];
  const executor = createTransportTlsVerifiedExecutor(ENABLED, inner(sandboxResult(claim, requestsCount)), {
    observer,
    writeDiagnostic: (line) => lines.push(line),
  });
  const result = await executor.execute(job, new AbortController().signal);
  const tls = result.checks.find((candidate) => candidate.controlId === "DS-TLS-01");
  return { result, tls, codes: lines.map((line) => (JSON.parse(line) as { code: string }).code), lines };
}

describe("verificación TLS propia del proceso de confianza (T1b-1)", () => {
  it("no publica la validez de certificado que afirma un sandbox que miente", async () => {
    const { port } = await startTlsServer();

    const { result, tls, codes } = await verify(VALID, loopbackObserver(port, false));

    expect(tls?.status).toBe("unknown");
    expect(tls?.evidence).toEqual({});
    expect(result.verdict).toBe("inconclusive");
    expect(codes).toEqual(["verification_mismatch"]);
  });

  it("no publica un fallo de certificado inventado por el sandbox", async () => {
    const { port } = await startTlsServer();

    const { tls, codes } = await verify(SELF_SIGNED, loopbackObserver(port, true));

    expect(tls?.status).toBe("unknown");
    expect(tls?.evidence).toEqual({});
    expect(codes).toEqual(["verification_mismatch"]);
  });

  it("publica el certificado válido confirmado y cuenta sus peticiones", async () => {
    const { port } = await startTlsServer();

    const { result, tls, codes } = await verify(VALID, loopbackObserver(port, true));

    expect(tls?.status).toBe("pass");
    expect(tls?.evidence).toEqual(VALID);
    expect(codes).toEqual([]);
    expect(result.metrics.requestsCount).toBeGreaterThan(8);
    expect(result.metrics.bytesCount).toBeGreaterThan(100);
  });

  it("publica el fallo de certificado confirmado", async () => {
    const { port } = await startTlsServer();

    const { tls, codes } = await verify(SELF_SIGNED, loopbackObserver(port, false));

    expect(tls?.evidence).toEqual(SELF_SIGNED);
    expect(codes).toEqual([]);
  });

  it("publica el diagnóstico propio cuando el sandbox no afirma nada, y llega al hecho V2", async () => {
    const { port } = await startTlsServer();

    // Lo que hoy envía el sandbox real ante un certificado no válido: las sondas de versión pisan el diagnóstico.
    const { result, tls, codes } = await verify({}, loopbackObserver(port, false));
    const baseline = await createPublicAuditDeterministicBaselineV1({ source: createTransportChecksReplaySourceV2(result.checks) })
      .execute(HOSTNAME, new AbortController().signal);

    expect(tls?.evidence).toEqual(SELF_SIGNED);
    expect(codes).toEqual([]);
    const capture = adaptPublicAuditBaselineToCaptureInputV2(baseline, CAPTURE_IDS, "2026-12-24T10:00:02.000Z", "self_signed");
    expect(capture.tls).toMatchObject({ state: "observed", evidence: { certificate: "self_signed" } });
  });

  it("no publica hechos de certificado válido que el sandbox no afirma", async () => {
    const { port } = await startTlsServer();

    const { tls, codes } = await verify({}, loopbackObserver(port, true));

    expect(tls?.evidence).toEqual({});
    expect(codes).toEqual(["verification_mismatch"]);
  });

  it("el observador solo conserva diagnóstico y versiones a la vez cuando se le pide", async () => {
    const { port } = await startTlsServer();
    const observe = (keepCertificateDiagnosis: boolean) => createTransportV1NetworkObserver({
      ...getTransportV1ObserverProfileOptions("transport-v1"),
      ...loopbackObserver(port, false),
      ...(keepCertificateDiagnosis ? { keepCertificateDiagnosis } : {}),
    }).observeTls(HOSTNAME, new AbortController().signal);

    const current = await observe(false);
    const kept = await observe(true);

    expect(current.evidence).not.toHaveProperty("certificateFailureReason");
    expect(kept.evidence).toEqual({ ...current.evidence, certificateFailureReason: "self_signed" });
    expect(kept.requestsCount).toBe(current.requestsCount + 1);
    expect(kept.errorCode).toBe("tls_certificate_invalid");
  });

  it("corta la observación propia en el plazo cuando el servidor no responde", async () => {
    const silent = createSocketServer(() => undefined);
    const sockets: Array<{ destroy(): void }> = [];
    silent.on("connection", (socket) => sockets.push(socket));
    servers.push(silent);
    await new Promise<void>((resolve) => silent.listen(0, "127.0.0.1", resolve));
    const lines: string[] = [];
    const executor = createTransportTlsVerifiedExecutor(ENABLED, inner(sandboxResult(VALID)), {
      observer: loopbackObserver((silent.address() as AddressInfo).port, true),
      observationTimeoutMs: 300,
      writeDiagnostic: (line) => lines.push(line),
    });

    const startedAt = performance.now();
    const result = await executor.execute(job, new AbortController().signal);
    const elapsedMs = performance.now() - startedAt;
    sockets.forEach((socket) => socket.destroy());

    expect(elapsedMs).toBeLessThan(2_000);
    expect(result.checks.find((candidate) => candidate.controlId === "DS-TLS-01")?.evidence).toEqual({});
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain("verification_unavailable");
  });

  it("trata como discrepancia un campo añadido a una afirmación correcta", async () => {
    const { port } = await startTlsServer();

    const { tls, codes } = await verify({ ...VALID, tls10Accepted: true }, loopbackObserver(port, true));

    expect(tls?.evidence).toEqual({});
    expect(codes).toEqual(["verification_mismatch"]);
  });

  it("verifica DS-TLS-02 por separado en los perfiles que lo incluyen", async () => {
    const { port } = await startTlsServer();
    const base = sandboxResult(VALID);
    const tracking = { inspected: true, thirdPartyResourceReferences: 0, knownTrackingResourceReferences: 0 };
    const sandbox: ScanExecutorResult = {
      ...base,
      scannerVersion: "domain-v3-network-adapter-1",
      checks: [
        ...base.checks,
        check("DS-PRIV-05", "GET", {}),
        check("DS-PRIV-06", "GET", tracking),
        check("DS-QUAL-02", "GET", { inspected: true, responseTimeMs: 5, responseBytes: 1 }),
        check("DS-TLS-02", "TLS", { ...VERSIONS, tls10Accepted: true }),
      ],
    };
    const executor = createTransportTlsVerifiedExecutor(ENABLED, inner(sandbox), {
      observer: loopbackObserver(port, true),
      writeDiagnostic: () => undefined,
    });

    const result = await executor.execute({ ...job, profileVersion: "domain-v3" }, new AbortController().signal);
    const byControl = (controlId: string) => result.checks.find((candidate) => candidate.controlId === controlId);

    expect(byControl("DS-TLS-01")?.evidence).toEqual(VALID);
    expect(byControl("DS-TLS-02")).toMatchObject({ status: "unknown", evidence: {} });
    expect(byControl("DS-PRIV-06")?.evidence).toEqual(tracking);
  });

  it("declara verification_unavailable si la observación propia no puede conectar", async () => {
    const { port } = await startTlsServer();
    await new Promise<void>((resolve) => servers.splice(0)[0]!.close(() => resolve()));

    const { tls, codes } = await verify(VALID, loopbackObserver(port, true));

    expect(tls?.status).toBe("unknown");
    expect(tls?.evidence).toEqual({});
    expect(codes).toEqual(["verification_unavailable"]);
  });

  it("no conecta si el presupuesto de peticiones del trabajo no alcanza", async () => {
    const server = await startTlsServer();

    const { result, codes } = await verify(VALID, loopbackObserver(server.port, true), 20);

    expect(codes).toEqual(["verification_unavailable"]);
    expect(server.connections()).toBe(0);
    expect(result.metrics.requestsCount).toBe(20);
  });

  it("rechaza con la política de destinos un DNS que resuelve a loopback", async () => {
    const dnsResolver = vi.fn().mockResolvedValue([{ address: "127.0.0.1", family: 4 }]);
    let connected = false;

    const { tls, codes } = await verify(VALID, {
      dnsResolver,
      diagnosticWriter: () => undefined,
      httpsRequestFactory: (options, callback) => {
        const request = httpsRequest(options, callback);
        request.on("socket", (socket) => socket.once("connect", () => { connected = true; }));
        return request;
      },
    });

    expect(dnsResolver).toHaveBeenCalled();
    expect(connected).toBe(false);
    expect(tls?.evidence).toEqual({});
    expect(codes).toEqual(["verification_unavailable"]);
  });

  it("no escribe hostname ni evidencia en el diagnóstico", async () => {
    const { port } = await startTlsServer();

    const { lines } = await verify(VALID, loopbackObserver(port, false));

    expect(lines.map((line) => JSON.parse(line) as unknown)).toEqual([{
      type: "transport_tls_verification", jobId: "job-1", controlId: "DS-TLS-01", code: "verification_mismatch",
    }]);
  });

  it("apagada devuelve el mismo ejecutor y rechaza valores no válidos", () => {
    const executor = inner(sandboxResult(VALID));

    expect(createTransportTlsVerifiedExecutor({}, executor)).toBe(executor);
    expect(createTransportTlsVerifiedExecutor({ DS_TRANSPORT_TLS_VERIFICATION_ENABLED: "false" }, executor)).toBe(executor);
    expect(() => createTransportTlsVerifiedExecutor({ DS_TRANSPORT_TLS_VERIFICATION_ENABLED: "1" }, executor))
      .toThrow("transport_tls_verification_flag_invalid");
  });

  it("recorrido integrado: un coordinador que miente no produce hechos TLS ni hallazgo en V2", async () => {
    const { port } = await startTlsServer();
    const directory = await mkdtemp(join(tmpdir(), "ds-tls-verify-"));
    directories.push(directory);
    const socketPath = join(directory, "coordinator.sock");
    const coordinator = createSocketServer((socket) => {
      socket.once("data", (chunk) => {
        const { requestId } = JSON.parse(chunk.toString("utf8")) as { requestId: string };
        socket.end(`${JSON.stringify({ protocolVersion: 1, requestId, result: sandboxResult(SELF_SIGNED) })}\n`);
      });
    });
    servers.push(coordinator);
    await new Promise<void>((resolve) => coordinator.listen(socketPath, resolve));
    await chmod(socketPath, 0o660);
    const identity = await stat(socketPath);
    const executor = createTransportTlsVerifiedExecutor(
      ENABLED,
      new RuntimeCoordinatorExecutor({ socketPath, expectedSocketUid: identity.uid, expectedSocketGid: identity.gid }),
      { observer: loopbackObserver(port, true), writeDiagnostic: () => undefined },
    );

    const result = await executor.executeWithNetworkProgress(job, new AbortController().signal);
    const baseline = await createPublicAuditDeterministicBaselineV1({ source: createTransportChecksReplaySourceV2(result.checks) })
      .execute(HOSTNAME, new AbortController().signal);
    const capture = adaptPublicAuditBaselineToCaptureInputV2(
      baseline,
      CAPTURE_IDS,
      "2026-12-24T10:00:02.000Z",
    );

    expect(result.checks.find((candidate) => candidate.controlId === "DS-TLS-01")?.evidence).toEqual({});
    expect(capture.tls).toEqual({ state: "unavailable", cause: "tls_metadata_unavailable" });
  });
});
