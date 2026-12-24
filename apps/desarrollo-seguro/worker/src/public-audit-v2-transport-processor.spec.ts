import { randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import type { ScanCheck } from "@desarrolloseguro/persistence";
import { createPublicAuditV2TransportProcessor } from "./public-audit-v2-transport-processor.js";
import type { PublicAuditProcessorClaimV2 } from "./public-audit-worker-loop-v2.js";
import { withNetworkPhases } from "./public-audit-v2-network-runner-fixtures.js";

const CLAIM: PublicAuditProcessorClaimV2 = {
  jobId: "123e4567-e89b-42d3-a456-426614174001", hostname: "example.org", profileVersion: "public-audit-v1",
  targetUrl: "https://example.org/", leaseToken: "123e4567-e89b-42d3-a456-426614174002",
  analysisId: "123e4567-e89b-42d3-a456-426614174003",
};

const check = (controlId: string, evidence: Record<string, unknown>, method?: string) => ({ controlId, evidence, ...(method ? { method } : {}) }) as ScanCheck;
const GOOD = [
  check("DS-DNS-01", { addressClass: "public", aRecordCount: 1, aaaaRecordCount: 0 }),
  check("DS-TLS-01", { protocol: "TLSv1.3", certificateValid: true, hostnameMatches: true }),
  check("DS-HTTP-01", { statusCode: 200, redirectedToHttps: true, finalScheme: "https" }),
  check("DS-HDR-01", { finalScheme: "https", hsts: true, nosniff: true, frameProtection: true, referrerPolicy: true, csp: true }),
];

function clock() {
  let tick = Date.parse("2026-12-15T10:00:00.000Z");
  return () => new Date((tick += 1_000));
}

function processor(execute: (...args: never[]) => Promise<{ checks: readonly ScanCheck[] }>) {
  const onProgress = vi.fn();
  return {
    onProgress,
    instance: createPublicAuditV2TransportProcessor({
      runner: { execute: withNetworkPhases(execute as () => Promise<{ checks: readonly ScanCheck[] }>) } as never,
      onProgress,
      now: clock(),
      createId: randomUUID,
    }),
  };
}

describe("createPublicAuditV2TransportProcessor", () => {
  it("turns an isolated transport run into an incomplete, unscored report with a 404 context", async () => {
    const execute = vi.fn(async () => ({ checks: GOOD }));
    const { instance, onProgress } = processor(execute);

    const result = await instance.execute(CLAIM, new AbortController().signal);

    expect(execute).toHaveBeenCalledWith({ hostname: "example.org", profileVersion: "transport-v1", targetUrl: null }, expect.any(AbortSignal));
    expect(result).toMatchObject({
      outcome: "incomplete", analysisId: CLAIM.analysisId,
      report: { status: "incomplete", score: { state: "not_evaluable" } },
      requestedUrl404Context: { targetUrl: CLAIM.targetUrl, openedTargetUrls: { reject: CLAIM.targetUrl, accept_withdraw: CLAIM.targetUrl } },
    });
    if (result.outcome !== "incomplete") throw new Error("expected incomplete");
    expect(result.requestedUrl404Context.requestId).toBe(result.requestId);
    expect(new Set([result.analysisId, result.runId, result.requestId, result.reportId]).size).toBe(4);
    expect(onProgress.mock.calls.map(([event]) => event)).toEqual([
      { stage: "target_resolution", code: "started" },
      { stage: "target_resolution", code: "completed" },
      { stage: "navigation", code: "started" },
      { stage: "navigation", code: "completed" },
      { stage: "deterministic_checks", code: "started" },
      { stage: "deterministic_checks", code: "completed" },
      { stage: "capture", code: "unavailable" },
      { stage: "consent", code: "unavailable" },
      { stage: "luna_analysis", code: "unavailable" },
      { stage: "assembly", code: "started" },
      { stage: "assembly", code: "completed" },
    ]);
  });

  it("publishes what was measured when one source failed for its own reasons", async () => {
    const { instance } = processor(async () => ({
      checks: GOOD.map((row) => row.controlId === "DS-TLS-01" ? check("DS-TLS-01", { probeErrorCode: "request_timeout" }) : row),
    }));
    const result = await instance.execute(CLAIM, new AbortController().signal);
    if (result.outcome !== "incomplete") throw new Error("expected incomplete");
    const tls = (result.run as { deterministicMeasurements: { observations: Array<Record<string, unknown>> } })
      .deterministicMeasurements.observations.find(({ controlId, phase }) => controlId === "DS-TLS-01" && phase === "before_consent");
    expect(tls).toMatchObject({ status: "unknown", causeCode: "capture_timeout" });
  });

  it.each([
    ["expired", "expired", "unknown"],
    ["self_signed", "self_signed", "unknown"],
    ["hostname_mismatch", "valid", "mismatch"],
    ["not_verifiable", "invalid", "unknown"],
  ])("measures a diagnosed %s certificate failure instead of leaving TLS unavailable", async (reason, certificate, hostnameMatch) => {
    const { instance } = processor(async () => ({
      checks: GOOD.map((row) => row.controlId === "DS-TLS-01" ? check("DS-TLS-01", { certificateFailureReason: reason }) : row),
    }));
    const result = await instance.execute(CLAIM, new AbortController().signal);
    if (result.outcome !== "incomplete") throw new Error("expected incomplete");
    const facts = JSON.stringify(result.captureFacts);
    expect(facts).toContain(`"certificate":"${certificate}"`);
    expect(facts).toContain(`"hostnameMatch":"${hostnameMatch}"`);
  });

  it.each([
    ["expired", "tls_certificate_expired"],
    ["self_signed", "tls_certificate_self_signed"],
    ["hostname_mismatch", "tls_certificate_hostname_mismatch"],
    ["not_verifiable", "tls_certificate_not_verifiable"],
  ])("publishes an accredited technical finding for a %s certificate and keeps the report unscored", async (reason, code) => {
    const { instance } = processor(async () => ({
      checks: GOOD.map((row) => row.controlId === "DS-TLS-01" ? check("DS-TLS-01", { certificateFailureReason: reason }) : row),
    }));
    const result = await instance.execute(CLAIM, new AbortController().signal);
    if (result.outcome !== "incomplete") throw new Error("expected incomplete");
    const report = result.report as { status: string; summaryCode: string; score: { state: string }; findings: Array<Record<string, unknown>>; factGroups: unknown[] };
    expect(report).toMatchObject({ status: "incomplete", score: { state: "not_evaluable" } });
    expect(report.findings).toHaveLength(1);
    expect(report.findings[0]).toMatchObject({
      findingCode: code, classification: "technical", status: "accredited", severity: "grave", certainty: "confirmed", legalBasisRefs: [],
    });
    expect(report.factGroups).toHaveLength(1);
  });

  it.each([
    ["hsts", "security_header_hsts_absent", "moderate"],
    ["csp", "security_header_csp_absent", "moderate"],
    ["nosniff", "security_header_nosniff_absent", "low"],
    ["frameProtection", "security_header_frame_protection_absent", "low"],
    ["referrerPolicy", "security_header_referrer_policy_absent", "low"],
  ])("publishes an accredited technical finding when %s is absent", async (flag, code, severity) => {
    const { instance } = processor(async () => ({
      checks: GOOD.map((row) => row.controlId === "DS-HDR-01"
        ? check("DS-HDR-01", { finalScheme: "https", hsts: true, nosniff: true, frameProtection: true, referrerPolicy: true, csp: true, [flag]: false })
        : row),
    }));
    const result = await instance.execute(CLAIM, new AbortController().signal);
    if (result.outcome !== "incomplete") throw new Error("expected incomplete");
    const report = result.report as { score: { state: string }; findings: Array<Record<string, unknown>>; factGroups: unknown[] };
    expect(report.score.state).toBe("not_evaluable");
    expect(report.findings).toHaveLength(1);
    expect(report.findings[0]).toMatchObject({ findingCode: code, classification: "technical", status: "accredited", severity, certainty: "confirmed", legalBasisRefs: [] });
    expect(report.factGroups).toHaveLength(1);
  });

  it("publishes one finding per absent header together with a certificate finding", async () => {
    const { instance } = processor(async () => ({
      checks: GOOD.map((row) => row.controlId === "DS-HDR-01"
        ? check("DS-HDR-01", { finalScheme: "https", hsts: false, nosniff: false, frameProtection: true, referrerPolicy: true, csp: false })
        : row.controlId === "DS-TLS-01" ? check("DS-TLS-01", { certificateFailureReason: "expired" }) : row),
    }));
    const result = await instance.execute(CLAIM, new AbortController().signal);
    if (result.outcome !== "incomplete") throw new Error("expected incomplete");
    const report = result.report as { findings: Array<{ findingCode: string }>; factGroups: unknown[] };
    expect(report.findings.map(({ findingCode }) => findingCode).sort()).toEqual([
      "security_header_csp_absent", "security_header_hsts_absent", "security_header_nosniff_absent", "tls_certificate_expired",
    ]);
    expect(report.factGroups).toHaveLength(4);
  });

  const withHttp = (head: number, get: number) => [
    ...GOOD.filter((row) => row.controlId !== "DS-HTTP-01"),
    check("DS-HTTP-01", { statusCode: head, redirectedToHttps: true, finalScheme: "https" }, "HEAD"),
    check("DS-HTTP-01", { statusCode: get, redirectedToHttps: true, finalScheme: "https" }, "GET"),
  ];

  it("publishes the 5xx finding only when HEAD and GET both answered 5xx", async () => {
    const { instance } = processor(async () => ({ checks: withHttp(503, 500) }));
    const result = await instance.execute(CLAIM, new AbortController().signal);
    if (result.outcome !== "incomplete") throw new Error("expected incomplete");
    const report = result.report as { findings: Array<Record<string, unknown>>; factGroups: unknown[] };
    expect(report.findings).toHaveLength(1);
    expect(report.findings[0]).toMatchObject({ findingCode: "http_server_error", classification: "technical", status: "accredited", severity: "moderate", legalBasisRefs: [] });
    expect(report.factGroups).toHaveLength(1);
  });

  it.each([
    ["GET 5xx without a confirming HEAD", 200, 503],
    ["HEAD 5xx without a confirming GET", 503, 200],
    ["a 404 on both", 404, 404],
  ])("publishes no 5xx finding for %s", async (_name, head, get) => {
    const { instance } = processor(async () => ({ checks: withHttp(head, get) }));
    const result = await instance.execute(CLAIM, new AbortController().signal);
    if (result.outcome !== "incomplete") throw new Error("expected incomplete");
    expect((result.report as { findings: Array<{ findingCode: string }> }).findings.map(({ findingCode }) => findingCode)).not.toContain("http_server_error");
  });

  it("publishes the non-public DNS finding when every answer is non-routable, and none for a blocked or public set", async () => {
    const withDns = (evidence: Record<string, unknown>) => processor(async () => ({
      checks: GOOD.map((row) => row.controlId === "DS-DNS-01" ? check("DS-DNS-01", evidence) : row),
    })).instance.execute(CLAIM, new AbortController().signal);
    const codes = async (evidence: Record<string, unknown>) => {
      const result = await withDns(evidence);
      if (result.outcome !== "incomplete") throw new Error("expected incomplete");
      return (result.report as { findings: Array<{ findingCode: string }> }).findings.map(({ findingCode }) => findingCode);
    };
    expect(await codes({ addressClass: "reserved", aRecordCount: 1, aaaaRecordCount: 0 })).toContain("dns_no_public_address");
    expect(await codes({ addressClass: "public", aRecordCount: 1, aaaaRecordCount: 0 })).not.toContain("dns_no_public_address");
    expect(await codes({ probeErrorCode: "dns_resolution_failed" })).not.toContain("dns_no_public_address");
  });

  it("publishes no finding when the certificate verified", async () => {
    const { instance } = processor(async () => ({ checks: GOOD }));
    const result = await instance.execute(CLAIM, new AbortController().signal);
    expect((result as unknown as { report: { findings: unknown[] } }).report.findings).toEqual([]);
  });

  it("ignores an undiagnosed or unknown reason", async () => {
    const { instance } = processor(async () => ({
      checks: GOOD.map((row) => row.controlId === "DS-TLS-01" ? check("DS-TLS-01", { certificateFailureReason: "something_else" }) : row),
    }));
    const result = await instance.execute(CLAIM, new AbortController().signal);
    expect(JSON.stringify((result as { captureFacts: unknown }).captureFacts)).not.toContain('"certificate":"');
  });

  it("fails the job with a closed code, without detail, when the isolated run fails", async () => {
    const { instance, onProgress } = processor(async () => { throw new Error("secret internal detail"); });
    const result = await instance.execute(CLAIM, new AbortController().signal);
    expect(result).toEqual({ outcome: "failed", analysisId: CLAIM.analysisId, failureCode: "capture_failed", stage: "capture" });
    expect(onProgress.mock.calls.map(([event]) => event)).toEqual([
      { stage: "target_resolution", code: "started" },
      { stage: "target_resolution", code: "failed" },
    ]);
  });

  it("never turns unreadable evidence into a measurement", async () => {
    const { instance } = processor(async () => ({
      checks: [GOOD[0]!, ...GOOD.slice(1).map((row) => ({ ...row, evidence: { statusCode: { nested: true } } }) as ScanCheck)],
    }));
    const result = await instance.execute(CLAIM, new AbortController().signal);
    expect(result.outcome).toBe("incomplete");
    if (result.outcome !== "incomplete") return;
    const measurements = (result.run as { deterministicMeasurements: {
      observations: Array<Record<string, unknown>>; evidence: Array<Record<string, unknown>>;
    } }).deterministicMeasurements;
    expect(measurements.observations.filter(({ phase, status }) => phase === "before_consent" && status === "observed")).toEqual([]);
    expect(measurements.evidence.map(({ kind }) => kind)).toEqual(["dns", "dns"]);
  });
});

describe("createPublicAuditV2TransportProcessor: plain-http homepage through the report (variant A)", () => {
  // The executor always sends HEAD and GET to the homepage; both answers come from plain http:// here.
  const PLAIN_RUN = [
    ...GOOD.filter((row) => row.controlId !== "DS-HTTP-01"),
    check("DS-HTTP-01", { statusCode: 200, redirectedToHttps: false, finalScheme: "http" }, "HEAD"),
    check("DS-HTTP-01", { statusCode: 200, redirectedToHttps: false, finalScheme: "http" }, "GET"),
  ];

  function processorWith(
    checks: ScanCheck[],
    options: { transportFactsEnabled?: boolean; scoreV3?: { enabled: true }; transportHsts?: unknown },
  ) {
    const { transportHsts, ...processorOptions } = options;
    return createPublicAuditV2TransportProcessor({
      runner: { execute: withNetworkPhases(async () => ({ checks, ...(transportHsts === undefined ? {} : { transportHsts }) })) } as never,
      onProgress: vi.fn(),
      now: clock(),
      createId: randomUUID,
      ...processorOptions,
    });
  }

  // Busca el hecho publicado por su tipo en cualquier nivel del informe: el recorrido no depende de su forma exacta.
  function publishedRowsOfKind(value: unknown, kind: string): Array<Record<string, unknown>> {
    if (Array.isArray(value)) return value.flatMap((item) => publishedRowsOfKind(item, kind));
    if (typeof value !== "object" || value === null) return [];
    const record = value as Record<string, unknown>;
    const own = record.kind === kind ? [record] : [];
    return [...own, ...Object.values(record).flatMap((item) => publishedRowsOfKind(item, kind))];
  }

  it("publishes https_redirect_missing from reproduced checks when the flag is on; the network-only report stays unscored", async () => {
    const result = await processorWith(PLAIN_RUN, { transportFactsEnabled: true, scoreV3: { enabled: true } })
      .execute(CLAIM, new AbortController().signal);
    if (result.outcome !== "incomplete") throw new Error("expected incomplete");
    const report = result.report as { findings: Array<Record<string, unknown>>; score: Record<string, unknown> };
    expect(report.findings.find((candidate) => candidate.findingCode === "https_redirect_missing"))
      .toMatchObject({ classification: "technical", status: "accredited", severity: "grave", certainty: "confirmed" });
    expect(report.score).toMatchObject({ state: "not_evaluable" });
  });

  it("publishes no transport finding and no cap when the flag is off", async () => {
    const result = await processorWith(PLAIN_RUN, { scoreV3: { enabled: true } }).execute(CLAIM, new AbortController().signal);
    if (result.outcome !== "incomplete") throw new Error("expected incomplete");
    const report = result.report as { findings: Array<{ findingCode: string }>; score: Record<string, unknown> };
    expect(report.findings.map(({ findingCode }) => findingCode)).not.toContain("https_redirect_missing");
  });

  it("publishes the executor HSTS policy as transport_hsts_policy in the report when the flag is on", async () => {
    const result = await processorWith(PLAIN_RUN, {
      transportFactsEnabled: true, transportHsts: { state: "active", maxAgeSeconds: 31536000, includeSubDomains: true },
    }).execute(CLAIM, new AbortController().signal);
    if (result.outcome !== "incomplete") throw new Error("expected incomplete");
    expect(publishedRowsOfKind(result.report, "transport_hsts_policy")).toEqual([
      expect.objectContaining({ state: "active", maxAgeSeconds: 31536000, includeSubDomains: true }),
    ]);
  });

  it("publishes not_evaluated for HSTS, never an invented policy, when the executor carried none", async () => {
    const result = await processorWith(PLAIN_RUN, { transportFactsEnabled: true }).execute(CLAIM, new AbortController().signal);
    if (result.outcome !== "incomplete") throw new Error("expected incomplete");
    expect(publishedRowsOfKind(result.report, "transport_hsts_policy")).toEqual([
      expect.objectContaining({ state: "not_evaluated", maxAgeSeconds: null, includeSubDomains: null }),
    ]);
  });

  it("publishes no transport_hsts_policy with the flag off", async () => {
    const result = await processorWith(PLAIN_RUN, {
      transportHsts: { state: "active", maxAgeSeconds: 1, includeSubDomains: false },
    }).execute(CLAIM, new AbortController().signal);
    if (result.outcome !== "incomplete") throw new Error("expected incomplete");
    expect(publishedRowsOfKind(result.report, "transport_hsts_policy")).toEqual([]);
  });
});

describe("V2 network stage and the internal TLS record (TLS-E)", () => {
  const RECORD = { host: CLAIM.hostname };

  it("hands the record of the run to the recorder with the public audit job identifier", async () => {
    const recordTlsCertificateForensics = vi.fn(async () => undefined);
    const instance = createPublicAuditV2TransportProcessor({
      runner: { execute: withNetworkPhases(async () => ({ checks: GOOD, tlsCertificateForensics: RECORD })) } as never,
      onProgress: vi.fn(), now: clock(), createId: randomUUID, recordTlsCertificateForensics,
    });

    const result = await instance.execute(CLAIM, new AbortController().signal);

    expect(result.outcome).toBe("incomplete");
    expect(recordTlsCertificateForensics).toHaveBeenCalledWith({
      jobId: CLAIM.jobId, hostname: CLAIM.hostname, record: RECORD,
    });
    expect(JSON.stringify(result)).not.toContain("tlsCertificateForensics");
  });

  it("does not call the recorder when the run fails", async () => {
    const recordTlsCertificateForensics = vi.fn(async () => undefined);
    const instance = createPublicAuditV2TransportProcessor({
      runner: { execute: vi.fn().mockRejectedValue(new Error("runtime_failed")) } as never,
      onProgress: vi.fn(), now: clock(), createId: randomUUID, recordTlsCertificateForensics,
    });

    await expect(instance.execute(CLAIM, new AbortController().signal)).resolves.toMatchObject({ outcome: "failed" });
    expect(recordTlsCertificateForensics).not.toHaveBeenCalled();
  });
});
