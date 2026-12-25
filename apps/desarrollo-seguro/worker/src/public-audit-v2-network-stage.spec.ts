import { describe, expect, it } from "vitest";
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
  ] as const)("%s no hay segunda medición", async (_name, to, options) => {
    const { calls, capture } = await measure(to, options);

    expect(calls).toHaveLength(1);
    expect(capture.finalHost).toBeUndefined();
  });

  it("si la medición del destino falla, el análisis sigue sin ella", async () => {
    const { calls, capture } = await measure("www.example.org", { finalFails: true });

    expect(calls).toHaveLength(2);
    expect(capture.finalHost).toBeUndefined();
  });
});
