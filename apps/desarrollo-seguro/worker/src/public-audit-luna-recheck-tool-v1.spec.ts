import { describe, expect, it, vi } from "vitest";
import { PUBLIC_AUDIT_SOURCES_V2 } from "@desarrolloseguro/core";
import type { TransportV1ObservationSource } from "./transport-v1-executor.js";
import { createPublicAuditLunaRecheckToolV1 } from "./public-audit-luna-recheck-tool-v1.js";

const validRun = () => ({
  policyVersion: "public-audit-run-v1",
  runId: "123e4567-e89b-42d3-a456-426614174000",
  hostname: "example.org",
  finalHostname: "example.org",
  profileVersion: "public-profile-1",
  deterministicRulesVersion: "rules-1",
  lunaModelVersion: "luna-production-1",
  startedAt: "2026-12-09T10:00:00.000Z",
  completedAt: "2026-12-09T10:02:00.000Z",
  status: "incomplete",
  redirectChain: [],
  stages: [
    { stage: "target_resolution", state: "complete" },
    { stage: "navigation", state: "complete" },
    { stage: "capture", state: "complete" },
    { stage: "consent", state: "complete" },
    { stage: "deterministic_checks", state: "complete" },
    { stage: "luna_analysis", state: "complete" },
    { stage: "persistence", state: "complete" },
  ],
  consentStates: { before_consent: "observed", rejected: "observed", accepted: "observed", withdrawn: "unavailable" },
  sources: [{ sourceRef: "es-lssi", version: "es-lssi-v1" }],
  observations: [{ controlId: "DS-HDR-01", phase: "before_consent", observedAt: "2026-12-09T10:00:10.000Z", outcome: "fail", severity: "moderate", certainty: "confirmed", summaryCode: "header_missing", evidenceRefs: ["evidence:headers-01"], sourceRefs: ["es-lssi"] }],
  coverage: { observedControlIds: ["DS-HDR-01"], unobserved: [{ controlId: "DS-DNS-01", stage: "deterministic_checks", causeCode: "resolver_timeout" }], essentialObservationStatus: "incomplete" },
});

const noRequest = { policyVersion: "public-audit-luna-response-v1", findings: [], toolRequest: null };

function requested(controlId: string, hostname = "example.org", phase = "rejected") {
  return {
    policyVersion: "public-audit-luna-response-v1",
    findings: [],
    toolRequest: { kind: "recheck_control", controlId, hostname, phase },
  };
}

function makeSource(overrides: Partial<TransportV1ObservationSource> = {}) {
  return {
    sourceKind: "network" as const,
    observeDns: vi.fn().mockResolvedValue({ evidence: { addressClass: "public", aRecordCount: 2, aaaaRecordCount: 0 }, requestsCount: 0, bytesCount: 0 }),
    observeTls: vi.fn().mockResolvedValue({ evidence: { certificateValid: true, hostnameMatches: true, protocol: "TLSv1.3", ignored: "secret" }, requestsCount: 1, bytesCount: 256 }),
    observeHttp: vi.fn().mockResolvedValue({ evidence: { statusCode: 200, finalScheme: "https", hostname: "example.org", rawHeader: "secret" }, requestsCount: 1, bytesCount: 128 }),
    observeHeaders: vi.fn().mockResolvedValue({ evidence: { finalScheme: "https", hsts: true, nosniff: true, rawHeader: "secret" }, requestsCount: 1, bytesCount: 256 }),
    ...overrides,
  } as unknown as TransportV1ObservationSource;
}

describe("public audit Luna recheck tool v1", () => {
  it("returns no request without touching the network observer", async () => {
    const source = makeSource();
    const tool = createPublicAuditLunaRecheckToolV1({ source });

    await expect(tool.execute(noRequest, validRun(), PUBLIC_AUDIT_SOURCES_V2, new AbortController().signal))
      .resolves.toEqual({ status: "no_request" });
    expect(source.observeDns).not.toHaveBeenCalled();
    expect(source.observeTls).not.toHaveBeenCalled();
  });

  it.each([
    ["DS-DNS-01", "observeDns"],
    ["DS-TLS-01", "observeTls"],
    ["DS-TLS-02", "observeTls"],
    ["DS-HTTP-01", "observeHttp"],
    ["DS-HDR-01", "observeHeaders"],
  ] as const)("runs only the fixed operation for %s", async (controlId, method) => {
    const source = makeSource();
    const tool = createPublicAuditLunaRecheckToolV1({ source });
    const signal = new AbortController().signal;

    await tool.execute(requested(controlId), validRun(), PUBLIC_AUDIT_SOURCES_V2, signal);

    expect(source[method]).toHaveBeenCalledOnce();
    expect(source[method]).toHaveBeenCalledWith("example.org", ...(method === "observeHttp" ? ["GET", signal, "/"] : [signal, "/"]));
    for (const otherMethod of ["observeDns", "observeTls", "observeHttp", "observeHeaders"] as const) {
      if (otherMethod !== method) expect(source[otherMethod]).not.toHaveBeenCalled();
    }
  });

  it("filters evidence to the selected control without returning raw values", async () => {
    const source = makeSource();
    const tool = createPublicAuditLunaRecheckToolV1({ source });

    const result = await tool.execute(requested("DS-HDR-01"), validRun(), PUBLIC_AUDIT_SOURCES_V2, new AbortController().signal);

    expect(result).toMatchObject({ status: "rechecked", controlId: "DS-HDR-01", phase: "rejected", hostname: "example.org", evidence: { finalScheme: "https", hsts: true, nosniff: true }, requestsCount: 1, bytesCount: 256 });
    expect(JSON.stringify(result)).not.toContain("secret");
    expect(JSON.stringify(result)).not.toContain("rawHeader");
  });

  it("refuses an unsupported tool request before any network call", async () => {
    const source = makeSource();
    const tool = createPublicAuditLunaRecheckToolV1({ source });

    await expect(tool.execute({ ...noRequest, toolRequest: { kind: "inspect_consent_ui" } }, validRun(), PUBLIC_AUDIT_SOURCES_V2, new AbortController().signal))
      .resolves.toEqual({ status: "unsupported_request" });
    expect(source.observeDns).not.toHaveBeenCalled();
    expect(source.observeHeaders).not.toHaveBeenCalled();
  });

  it("keeps TLS version checks inconclusive when the observer did not provide probe evidence", async () => {
    const source = makeSource();
    const tool = createPublicAuditLunaRecheckToolV1({ source });

    await expect(tool.execute(requested("DS-TLS-02"), validRun(), PUBLIC_AUDIT_SOURCES_V2, new AbortController().signal))
      .resolves.toMatchObject({ status: "unavailable", causeCode: "observation_empty" });
  });

  it("rejects a host outside the run before contacting the observer", async () => {
    const source = makeSource();
    const tool = createPublicAuditLunaRecheckToolV1({ source });

    await expect(tool.execute(requested("DS-DNS-01", "other.example"), validRun(), PUBLIC_AUDIT_SOURCES_V2, new AbortController().signal))
      .rejects.toThrow("public_audit_luna_recheck_input_invalid");
    expect(source.observeDns).not.toHaveBeenCalled();
  });

  it("rejects observer counters beyond the existing transport budget", async () => {
    const source = makeSource({
      observeDns: vi.fn().mockResolvedValue({ evidence: { addressClass: "public" }, requestsCount: 25, bytesCount: 0 }),
    });
    const tool = createPublicAuditLunaRecheckToolV1({ source });

    await expect(tool.execute(requested("DS-DNS-01"), validRun(), PUBLIC_AUDIT_SOURCES_V2, new AbortController().signal))
      .resolves.toMatchObject({ status: "unavailable", causeCode: "observer_result_invalid" });
  });

  it("does not run when cancelled and exposes transport failures only categorically", async () => {
    const source = makeSource({ observeDns: vi.fn().mockRejectedValue(new Error("secret stack")) });
    const tool = createPublicAuditLunaRecheckToolV1({ source });
    const controller = new AbortController();
    controller.abort();
    await expect(tool.execute(requested("DS-DNS-01"), validRun(), PUBLIC_AUDIT_SOURCES_V2, controller.signal))
      .resolves.toEqual({ status: "cancelled" });
    expect(source.observeDns).not.toHaveBeenCalled();

    const available = createPublicAuditLunaRecheckToolV1({ source: makeSource({ observeDns: vi.fn().mockRejectedValue(new Error("secret stack")) }) });
    await expect(available.execute(requested("DS-DNS-01"), validRun(), PUBLIC_AUDIT_SOURCES_V2, new AbortController().signal))
      .resolves.toMatchObject({ status: "unavailable", causeCode: "transport_failed" });
  });
});
