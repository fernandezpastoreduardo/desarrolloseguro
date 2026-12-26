import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { assemblePublicAuditBaselineAggregateV2 } from "./public-audit-baseline-aggregate-v2.js";
import type { PublicAuditV2NetworkPhaseEvent } from "./public-audit-v2-network-progress-line.js";
import { createPublicAuditV2NetworkStage, type PublicAuditTransportRunnerV2 } from "./public-audit-v2-network-stage.js";
import {
  createPublicAuditV2ProgressSequence,
  PublicAuditV2ProgressSequenceError,
  type PublicAuditV2ProgressSink,
} from "./public-audit-v2-progress-sequence.js";
import type { PublicAuditProcessorClaimV2 } from "./public-audit-worker-loop-v2.js";
import { withNetworkPhases } from "./public-audit-v2-network-runner-fixtures.js";

const CLAIM = {
  analysisId: "123e4567-e89b-42d3-a456-426614174000",
  hostname: "example.org",
  targetUrl: null,
} as unknown as PublicAuditProcessorClaimV2;

type Sink = { events: { stage: string; code: string }[]; sink: PublicAuditV2ProgressSink };

function recorder(): Sink {
  const events: { stage: string; code: string }[] = [];
  return { events, sink: (progress) => { events.push(progress); } };
}

function stageWith(runner: PublicAuditTransportRunnerV2) {
  return createPublicAuditV2NetworkStage({
    runner,
    now: () => new Date("2026-12-22T10:00:00.000Z"),
    createId: () => "5f0f3c0e-7f7b-4a57-9d2e-0c5f1b6a9e11",
  });
}

describe("public audit V2 network stage (E-2b live phases)", () => {
  it("forwards Localizar and Visitar to the sink while the run is still going", async () => {
    const { events, sink } = recorder();
    const seenBeforeResolve: { stage: string; code: string }[][] = [];
    const runner: PublicAuditTransportRunnerV2 = {
      execute: async (_job, _signal, onNetworkPhase) => {
        onNetworkPhase?.({ stage: "target_resolution", code: "completed" });
        onNetworkPhase?.({ stage: "navigation", code: "started" });
        seenBeforeResolve.push([...events]);
        onNetworkPhase?.({ stage: "navigation", code: "completed" });
        return { checks: [] };
      },
    };

    await stageWith(runner).measure(CLAIM, new AbortController().signal, createPublicAuditV2ProgressSequence(sink));

    expect(seenBeforeResolve).toEqual([[
      { stage: "target_resolution", code: "started" },
      { stage: "target_resolution", code: "completed" },
      { stage: "navigation", code: "started" },
    ]]);
    expect(events.slice(0, 4)).toEqual([
      { stage: "target_resolution", code: "started" },
      { stage: "target_resolution", code: "completed" },
      { stage: "navigation", code: "started" },
      { stage: "navigation", code: "completed" },
    ]);
  });

  it("forwards partial phases as they arrive", async () => {
    const { events, sink } = recorder();
    const runner: PublicAuditTransportRunnerV2 = {
      execute: async (_job, _signal, onNetworkPhase) => {
        const phases: PublicAuditV2NetworkPhaseEvent[] = [
          { stage: "target_resolution", code: "partial" },
          { stage: "navigation", code: "started" },
          { stage: "navigation", code: "partial" },
        ];
        for (const phase of phases) onNetworkPhase?.(phase);
        return { checks: [] };
      },
    };

    await stageWith(runner).measure(CLAIM, new AbortController().signal, createPublicAuditV2ProgressSequence(sink));

    expect(events.slice(0, 4)).toEqual([
      { stage: "target_resolution", code: "started" },
      { stage: "target_resolution", code: "partial" },
      { stage: "navigation", code: "started" },
      { stage: "navigation", code: "partial" },
    ]);
  });

  it("closes an open Visitar as failed when the run fails after it opened, and returns the closed capture failure", async () => {
    const { events, sink } = recorder();
    const runner: PublicAuditTransportRunnerV2 = {
      execute: async (_job, _signal, onNetworkPhase) => {
        onNetworkPhase?.({ stage: "target_resolution", code: "completed" });
        onNetworkPhase?.({ stage: "navigation", code: "started" });
        throw new Error("executor_failed");
      },
    };

    const outcome = await stageWith(runner).measure(CLAIM, new AbortController().signal, createPublicAuditV2ProgressSequence(sink));

    expect(outcome).toEqual({ outcome: "failed", analysisId: CLAIM.analysisId, failureCode: "capture_failed", stage: "capture", failureCause: "network_run_failed" });
    expect(events).toEqual([
      { stage: "target_resolution", code: "started" },
      { stage: "target_resolution", code: "completed" },
      { stage: "navigation", code: "started" },
      { stage: "navigation", code: "failed" },
    ]);
  });

  it("closes an open Localizar as failed when the run fails before it resolves", async () => {
    const { events, sink } = recorder();
    const runner: PublicAuditTransportRunnerV2 = { execute: async () => { throw new Error("executor_failed"); } };

    const outcome = await stageWith(runner).measure(CLAIM, new AbortController().signal, createPublicAuditV2ProgressSequence(sink));

    expect(outcome).toMatchObject({ outcome: "failed", failureCode: "capture_failed" });
    expect(events).toEqual([
      { stage: "target_resolution", code: "started" },
      { stage: "target_resolution", code: "failed" },
    ]);
  });

  it("propagates a progress order violation instead of turning it into a report failure", async () => {
    const { sink } = recorder();
    const runner: PublicAuditTransportRunnerV2 = {
      execute: async (_job, _signal, onNetworkPhase) => {
        onNetworkPhase?.({ stage: "target_resolution", code: "completed" });
        onNetworkPhase?.({ stage: "navigation", code: "completed" });
        return { checks: [] };
      },
    };

    await expect(stageWith(runner).measure(CLAIM, new AbortController().signal, createPublicAuditV2ProgressSequence(sink)))
      .rejects.toBeInstanceOf(PublicAuditV2ProgressSequenceError);
  });

  it("refuses a successful run that leaves Visitar unclosed, as an output contract violation", async () => {
    const { sink } = recorder();
    const runner: PublicAuditTransportRunnerV2 = {
      execute: async (_job, _signal, onNetworkPhase) => {
        onNetworkPhase?.({ stage: "target_resolution", code: "completed" });
        return { checks: [] };
      },
    };

    await expect(stageWith(runner).measure(CLAIM, new AbortController().signal, createPublicAuditV2ProgressSequence(sink)))
      .rejects.toBeInstanceOf(PublicAuditV2ProgressSequenceError);
  });
});

const HTTP_CHECK = (finalScheme: string, statusCode = 200) => ({
  controlId: "DS-HTTP-01", method: "GET", evidence: { statusCode, redirectedToHttps: false, finalScheme },
}) as never;
const BASE_CHECKS = [
  { controlId: "DS-DNS-01", evidence: { addressClass: "public", aRecordCount: 1, aaaaRecordCount: 0 } },
  { controlId: "DS-TLS-01", evidence: { protocol: "TLSv1.3", certificateValid: true, hostnameMatches: true } },
  { controlId: "DS-HDR-01", evidence: { finalScheme: "https", hsts: true, nosniff: true, frameProtection: true, referrerPolicy: true, csp: true } },
];
const runWith = async (checks: unknown[], transportFactsEnabled?: boolean, transportHsts?: unknown) => {
  const stage = createPublicAuditV2NetworkStage({
    runner: { execute: withNetworkPhases(async () => ({ checks: [...BASE_CHECKS, ...checks] as never, ...(transportHsts === undefined ? {} : { transportHsts } as never) })) },
    now: () => new Date("2026-12-22T10:00:00.000Z"),
    createId: () => "5f0f3c0e-7f7b-4a57-9d2e-0c5f1b6a9e11",
    ...(transportFactsEnabled === undefined ? {} : { transportFactsEnabled }),
  });
  const { sink } = recorder();
  return stage.measure(CLAIM, new AbortController().signal, createPublicAuditV2ProgressSequence(sink));
};

function rowsOfKind(measurement: unknown, kind: string): Array<Record<string, unknown>> {
  return ((measurement as { transportHttpHomepage?: Array<Record<string, unknown>> }).transportHttpHomepage ?? [])
    .filter((row) => row.kind === kind);
}
const httpRows = (measurement: unknown) => rowsOfKind(measurement, "transport_http_homepage");

describe("public audit V2 network stage: transport_http_homepage behind the flag", () => {
  it("keeps the measurement exactly as before when the flag is off (no transport key)", async () => {
    const measurement = await runWith([HTTP_CHECK("http")]);
    expect(measurement).not.toHaveProperty("transportHttpHomepage");
  });

  it("builds one transport_http_homepage row from a plain-http answer when the flag is on", async () => {
    const measurement = await runWith([HTTP_CHECK("http")], true);
    expect(httpRows(measurement)).toEqual([expect.objectContaining({ kind: "transport_http_homepage", scheme: "http", statusCode: 200 })]);
  });

  it("produces no transport row when the homepage was answered over https", async () => {
    const measurement = await runWith([HTTP_CHECK("https")], true);
    expect(httpRows(measurement)).toEqual([]);
  });
});

describe("public audit V2 network stage: transport_hsts_policy from the executor wire", () => {
  const HTTP_CHECK = { controlId: "DS-HTTP-01", method: "GET", evidence: { statusCode: 200, redirectedToHttps: true, finalScheme: "https" } };
  const hstsRows = (measurement: unknown) => rowsOfKind(measurement, "transport_hsts_policy");

  it("publishes the executor's HSTS policy when the flag is on", async () => {
    const measurement = await runWith([HTTP_CHECK], true, { state: "active", maxAgeSeconds: 31536000, includeSubDomains: true });
    expect(hstsRows(measurement)).toEqual([expect.objectContaining({ state: "active", maxAgeSeconds: 31536000, includeSubDomains: true })]);
  });

  it("publishes not_evaluated, never an invented state, when the executor carried no policy", async () => {
    const measurement = await runWith([HTTP_CHECK], true);
    expect(hstsRows(measurement)).toEqual([expect.objectContaining({ state: "not_evaluated", maxAgeSeconds: null, includeSubDomains: null })]);
  });

  it("adds no HSTS row when the flag is off", async () => {
    const measurement = await runWith([HTTP_CHECK], false, { state: "not_observed" });
    expect(measurement).not.toHaveProperty("transportHttpHomepage");
  });
});

describe("public audit V2 network stage: DNS y certificado del host final del salto", () => {
  const checksOf = (host: string, to: string | null) => [
    { controlId: "DS-DNS-01", evidence: { addressClass: "public", aRecordCount: host === "example.org" ? 1 : 4, aaaaRecordCount: 0 } },
    { controlId: "DS-TLS-01", evidence: { protocol: "TLSv1.3", certificateValid: true, hostnameMatches: true, tls10Accepted: false } },
    { controlId: "DS-HTTP-01", method: "GET", evidence: {
      statusCode: 200, redirectedToHttps: false, finalScheme: "https",
      ...(to === null ? {} : { requestedHostname: host, finalHostname: to, redirectStatusCode: 301, redirectFromHostname: host, redirectToHostname: to }),
    } },
    { controlId: "DS-HDR-01", evidence: { finalScheme: "https", hsts: true, nosniff: true, frameProtection: true, referrerPolicy: true, csp: true } },
  ];
  async function measure(to: string | null, options: { headersFrom?: string; finalFails?: boolean } = {}) {
    const calls: { hostname: string; phases: boolean }[] = [];
    const runner: PublicAuditTransportRunnerV2 = {
      execute: async (job, signal, onNetworkPhase) => {
        calls.push({ hostname: job.hostname, phases: onNetworkPhase !== undefined });
        const first = job.hostname === CLAIM.hostname;
        if (!first && options.finalFails === true) throw new Error("executor_failed");
        const result = {
          checks: checksOf(job.hostname, first ? to : null) as never,
          transportHeadersV2: { headersResponseHostname: options.headersFrom ?? (first ? to ?? job.hostname : job.hostname), headersResponseStatusCode: 200 },
        };
        return onNetworkPhase === undefined ? result : withNetworkPhases(async () => result)(job, signal, onNetworkPhase);
      },
    };
    const stage = createPublicAuditV2NetworkStage({
      runner, now: () => new Date("2026-12-22T10:00:00.000Z"), createId: () => "5f0f3c0e-7f7b-4a57-9d2e-0c5f1b6a9e11",
    });
    const measurement = await stage.measure(CLAIM, new AbortController().signal, createPublicAuditV2ProgressSequence(recorder().sink));
    return { calls, capture: (measurement as { capture: { finalHost?: unknown } }).capture };
  }

  it("con salto a www mide también el destino, por el mismo ejecutor aislado y sin repetir las fases", async () => {
    const { calls, capture } = await measure("www.example.org");

    expect(calls).toEqual([{ hostname: "example.org", phases: true }, { hostname: "www.example.org", phases: false }]);
    // Sin las versiones TLS del destino: el hallazgo de protocolos obsoletos sigue siendo el del nombre pedido.
    expect(capture.finalHost).toEqual({
      hostname: "www.example.org",
      dns: { state: "observed", evidence: { aRecordCount: 4, aaaaRecordCount: 0, addressClass: "all_public" } },
      tls: { state: "observed", evidence: { protocol: "TLSv1.3", certificate: "valid", hostnameMatch: "match" } },
    });
  });

  it.each([
    ["sin salto", null, {}],
    ["con las cabeceras de otro host", "www.example.org", { headersFrom: "example.org" }],
    ["con salto a otro sitio", "www.other.net", {}],
    ["con salto a un subdominio", "tienda.example.org", {}],
  ] as const)("%s no hay segunda medición", async (_name, to, options) => {
    const { calls, capture } = await measure(to, options);

    expect(calls).toHaveLength(1);
    expect(capture.finalHost).toBeUndefined();
  });

  it("si la medición del destino falla, el análisis sigue y lo anota como no medido", async () => {
    const { calls, capture } = await measure("www.example.org", { finalFails: true });

    expect(calls).toHaveLength(2);
    expect(capture.finalHost).toMatchObject({ dns: { state: "unavailable" }, tls: { state: "unavailable" } });
  });
});

describe("cuándo quedan «No evaluable» el DNS y el certificado (todos los caminos de la red a la observación)", () => {
  const DNS = { addressClass: "public", aRecordCount: 1, aaaaRecordCount: 0 };
  const TLS = { protocol: "TLSv1.3", certificateValid: true, hostnameMatches: true };
  const HTTP = { statusCode: 200, redirectedToHttps: false, finalScheme: "https" };
  async function statuses(probes: { dns?: object; tls?: object; http?: object | null }) {
    const checks = [
      { controlId: "DS-DNS-01", evidence: probes.dns ?? DNS },
      { controlId: "DS-TLS-01", evidence: probes.tls ?? TLS },
      ...(probes.http === null ? [] : [{ controlId: "DS-HTTP-01", method: "GET", evidence: probes.http ?? HTTP }]),
      { controlId: "DS-HDR-01", evidence: { finalScheme: "https", hsts: true, nosniff: true, frameProtection: true, referrerPolicy: true, csp: true } },
    ];
    const stage = createPublicAuditV2NetworkStage({
      runner: { execute: withNetworkPhases(async () => ({ checks: checks as never })) },
      now: () => new Date("2026-12-22T10:00:00.000Z"), createId: randomUUID,
    });
    const measurement = await stage.measure(CLAIM, new AbortController().signal, createPublicAuditV2ProgressSequence(recorder().sink));
    const { run } = assemblePublicAuditBaselineAggregateV2({
      capture: (measurement as { capture: Parameters<typeof assemblePublicAuditBaselineAggregateV2>[0]["capture"] }).capture,
      reportId: randomUUID(), startedAt: "2026-12-22T10:00:00.000Z", completedAt: "2026-12-22T10:00:10.000Z", createId: randomUUID,
    });
    return ["DS-DNS-01", "DS-TLS-01"].map((id) => run.deterministicMeasurements.observations
      .find(({ controlId, phase }) => controlId === id && phase === "before_consent")?.status);
  }

  it.each<[string, object | null]>([
    ["la portada redirige a otra ruta (p. ej. /es/)", { probeErrorCode: "redirect_path_not_allowlisted" }],
    ["redirige a otro sitio", { probeErrorCode: "redirect_origin_not_allowlisted" }],
    ["demasiados saltos", { probeErrorCode: "redirect_limit_exceeded" }],
    ["la petición HTTP agota el tiempo", { probeErrorCode: "request_timeout" }],
    ["la petición HTTP falla", { probeErrorCode: "http_request_failed" }],
    ["la respuesta supera el tamaño", { probeErrorCode: "response_size_limit_exceeded" }],
    ["la web acaba en HTTP sin cifrar", { ...HTTP, finalScheme: "http" }],
    ["un 5xx que HEAD no confirma", { ...HTTP, statusCode: 503 }],
    ["la sonda HTTP no deja resultado", null],
  ])("la sonda HTTP no decide: con %s, DNS y certificado medidos quedan observados", async (_name, http) => {
    expect(await statuses({ http })).toEqual(["observed", "observed"]);
  });

  it.each<[string, { dns?: object; tls?: object }, string[]]>([
    ["el nombre no se resuelve o mezcla direcciones públicas y privadas", { dns: { probeErrorCode: "dns_resolution_failed" } }, ["unknown", "observed"]],
    ["el DNS no devuelve direcciones", { dns: { ...DNS, aRecordCount: 0 } }, ["unknown", "observed"]],
    ["el DNS agota el tiempo", { dns: { probeErrorCode: "request_timeout" } }, ["unknown", "observed"]],
    ["no se puede conectar", { tls: { probeErrorCode: "connection_failed" } }, ["observed", "unknown"]],
    ["no hay acuerdo TLS (solo versiones antiguas)", { tls: { probeErrorCode: "tls_handshake_failed" } }, ["observed", "unknown"]],
    ["la petición TLS falla", { tls: { probeErrorCode: "https_request_failed" } }, ["observed", "unknown"]],
    ["el certificado falla sin causa diagnosticada", { tls: { probeErrorCode: "tls_certificate_invalid" } }, ["observed", "unknown"]],
    ["el certificado falla con causa diagnosticada", { tls: { probeErrorCode: "tls_certificate_invalid", certificateFailureReason: "expired" } }, ["observed", "observed"]],
    ["el nombre apunta a direcciones reservadas", { dns: { ...DNS, addressClass: "reserved" } }, ["observed", "observed"]],
  ])("cada control depende de su propia sonda: %s", async (_name, probes, expected) => {
    expect(await statuses(probes)).toEqual(expected);
  });
});

describe("public audit V2 network stage: solo www y apex, aunque la sonda HTTP no llegue al destino", () => {
  type Probes = { flag?: boolean; http?: object; requested?: string; finalFails?: boolean };
  async function measure(options: Probes) {
    const requested = options.requested ?? "example.org";
    const calls: string[] = [];
    const runner: PublicAuditTransportRunnerV2 = {
      execute: async (job, signal, onNetworkPhase) => {
        calls.push(job.hostname);
        const first = job.hostname === requested;
        if (!first && options.finalFails === true) throw new Error("executor_failed");
        const result = { checks: [
          { controlId: "DS-DNS-01", evidence: { addressClass: "public", aRecordCount: 1, aaaaRecordCount: 0 } },
          { controlId: "DS-TLS-01", evidence: { protocol: "TLSv1.3", certificateValid: true, hostnameMatches: true,
            ...(first && options.flag === true ? { redirectsToWwwAlias: true } : {}) } },
          { controlId: "DS-HTTP-01", method: "GET", evidence: first && options.http !== undefined ? options.http
            : { probeErrorCode: "redirect_path_not_allowlisted" } },
        ] as never };
        return onNetworkPhase === undefined ? result : withNetworkPhases(async () => result)(job, signal, onNetworkPhase);
      },
    };
    const stage = createPublicAuditV2NetworkStage({
      runner, now: () => new Date("2026-12-22T10:00:00.000Z"), createId: randomUUID,
    });
    const measurement = await stage.measure({ ...CLAIM, hostname: requested }, new AbortController().signal,
      createPublicAuditV2ProgressSequence(recorder().sink));
    return { calls, capture: (measurement as { capture: { finalHost?: { hostname: string; dns: unknown; tls: unknown } } }).capture };
  }

  it.each([
    ["de apex a www", "example.org", "www.example.org"],
    ["de www a apex", "www.example.org", "example.org"],
  ])("portada que redirige %s a otra ruta: mide DNS y certificado del destino", async (_name, requested, destination) => {
    const { calls, capture } = await measure({ requested, flag: true });

    expect(calls).toEqual([requested, destination]);
    expect(capture.finalHost?.hostname).toBe(destination);
  });

  it("si la sonda HTTP terminó en un tercer nombre, el destino no se mide", async () => {
    const { calls } = await measure({ flag: true, http: {
      statusCode: 200, redirectedToHttps: false, finalScheme: "https",
      requestedHostname: "example.org", finalHostname: "tienda.example.org",
    } });

    expect(calls).toEqual(["example.org"]);
  });

  it("si la portada responde 200 en el nombre pedido (solo redirige HEAD), no se mide la variante", async () => {
    const { calls } = await measure({ flag: true, http: { statusCode: 200, redirectedToHttps: true, finalScheme: "https" } });

    expect(calls).toEqual(["example.org"]);
  });

  it("si la conexión con el destino no se puede medir, se conserva el hecho", async () => {
    const { capture } = await measure({ flag: true, finalFails: true });

    expect(capture.finalHost).toEqual({
      hostname: "www.example.org",
      dns: { state: "unavailable", cause: "dns_metadata_unavailable" },
      tls: { state: "unavailable", cause: "tls_metadata_unavailable" },
    });
  });
});
