import { describe, expect, it } from "vitest";
import {
  createPublicAuditCaptureProxyDnsCollectorV1,
  type PublicAuditCaptureProxyDnsCollectorConfigV1,
  type PublicAuditCaptureProxyDnsResolutionAttemptV1,
} from "./public-audit-capture-proxy-dns-collector-v1.js";
import type {
  PublicAuditCaptureProxyDnsReadFactsRequestV1,
  PublicAuditCaptureProxyDnsSetContextRequestV1,
} from "./public-audit-capture-proxy-dns-control-protocol-v1.js";

const ANALYSIS_ID = "00000000-0000-4000-8000-000000000001";
const RUN_ID = "00000000-0000-4000-8000-000000000002";
const REQUEST_ID = "00000000-0000-4000-8000-000000000003";

function config(overrides: Partial<PublicAuditCaptureProxyDnsCollectorConfigV1> = {}) {
  return {
    analysisId: ANALYSIS_ID,
    runId: RUN_ID,
    requestId: REQUEST_ID,
    branch: "accept_withdraw",
    maxAttempts: 300,
    ...overrides,
  } as PublicAuditCaptureProxyDnsCollectorConfigV1;
}

function context(
  phase: "before_consent" | "rejected" | "accepted" | "after_withdrawal",
  checkpoint: "initial" | "after_action" | "after_reload",
  contextSequence: number,
  overrides: Record<string, unknown> = {},
): PublicAuditCaptureProxyDnsSetContextRequestV1 {
  return {
    protocolVersion: 1,
    kind: "set_context",
    analysisId: ANALYSIS_ID,
    runId: RUN_ID,
    requestId: REQUEST_ID,
    branch: "accept_withdraw",
    phase,
    checkpoint,
    contextSequence,
    ...overrides,
  } as PublicAuditCaptureProxyDnsSetContextRequestV1;
}

function setContext(
  collector: ReturnType<typeof createPublicAuditCaptureProxyDnsCollectorV1>,
  phase: "before_consent" | "rejected" | "accepted" | "after_withdrawal",
  checkpoint: "initial" | "after_action" | "after_reload",
  sequence: number,
) {
  return collector.setContext(context(phase, checkpoint, sequence));
}

function readRequest(overrides: Record<string, unknown> = {}): PublicAuditCaptureProxyDnsReadFactsRequestV1 {
  return {
    protocolVersion: 1,
    kind: "read_dns_facts",
    analysisId: ANALYSIS_ID,
    runId: RUN_ID,
    requestId: REQUEST_ID,
    ...overrides,
  } as PublicAuditCaptureProxyDnsReadFactsRequestV1;
}

function resolvedObservation(overrides: Record<string, unknown> = {}) {
  return {
    hostname: "audit.example.com",
    status: "resolved",
    aRecordCount: 2,
    aaaaRecordCount: 0,
    addressClass: "all_public",
    authorization: "authorized",
    ...overrides,
  };
}

function begin(
  collector: ReturnType<typeof createPublicAuditCaptureProxyDnsCollectorV1>,
  hostname = "audit.example.com",
) {
  const attempt = collector.beginResolution(hostname);
  if (!attempt) throw new Error("test_attempt_missing");
  return attempt;
}

function complete(
  collector: ReturnType<typeof createPublicAuditCaptureProxyDnsCollectorV1>,
  attempt: PublicAuditCaptureProxyDnsResolutionAttemptV1,
  observation: unknown,
) {
  return collector.completeResolution(attempt, observation);
}

function readFacts(collector: ReturnType<typeof createPublicAuditCaptureProxyDnsCollectorV1>) {
  return collector.readFacts(readRequest());
}

describe("public audit capture proxy DNS collector v1", () => {
  it("snapshots context at lookup start and preserves facts in local sequence despite out-of-order completion", () => {
    const collector = createPublicAuditCaptureProxyDnsCollectorV1(config());
    setContext(collector, "before_consent", "initial", 1);
    const first = begin(collector, "redirect.example.com");
    setContext(collector, "accepted", "after_action", 2);
    const second = begin(collector);

    expect(complete(collector, second, resolvedObservation())).toBe(true);
    expect(complete(collector, first, resolvedObservation({ hostname: "redirect.example.com", aRecordCount: 1 }))).toBe(true);

    const response = readFacts(collector);
    expect(response).toMatchObject({ status: "complete", attemptsConsumed: 2, branch: "accept_withdraw" });
    expect(response.observations).toEqual([
      {
        localSequence: 1,
        contextSequence: 1,
        phase: "before_consent",
        checkpoint: "initial",
        hostname: "redirect.example.com",
        status: "resolved",
        aRecordCount: 1,
        aaaaRecordCount: 0,
        addressClass: "all_public",
        authorization: "authorized",
      },
      {
        localSequence: 2,
        contextSequence: 2,
        phase: "accepted",
        checkpoint: "after_action",
        hostname: "audit.example.com",
        status: "resolved",
        aRecordCount: 2,
        aaaaRecordCount: 0,
        addressClass: "all_public",
        authorization: "authorized",
      },
    ]);
  });

  it("marks an unsupported or missing context incomplete without fabricating a fact", () => {
    const missing = createPublicAuditCaptureProxyDnsCollectorV1(config());
    expect(missing.beginResolution("audit.example.com")).toBeNull();
    expect(readFacts(missing)).toMatchObject({ status: "incomplete", causeCode: "dns_metadata_unavailable", observations: [] });

    const unsupported = createPublicAuditCaptureProxyDnsCollectorV1(config());
    expect(() => unsupported.setContext(context("accepted", "after_action", 1)))
      .toThrow("public_audit_capture_proxy_dns_collector_context_invalid");
    expect(readFacts(unsupported)).toMatchObject({ status: "incomplete", causeCode: "dns_metadata_unavailable" });
  });

  it("omits an observation over 32 answers and marks the source incomplete", () => {
    const collector = createPublicAuditCaptureProxyDnsCollectorV1(config());
    setContext(collector, "before_consent", "initial", 1);
    const attempt = begin(collector);
    expect(complete(collector, attempt, resolvedObservation({ aRecordCount: 20, aaaaRecordCount: 13 }))).toBe(false);
    expect(readFacts(collector)).toMatchObject({
      status: "incomplete", causeCode: "dns_observation_limit_exceeded", attemptsConsumed: 1, observations: [],
    });
  });

  it("preserves an explicit DNS observation limit cause without publishing a truncated fact", () => {
    const collector = createPublicAuditCaptureProxyDnsCollectorV1(config());
    setContext(collector, "before_consent", "initial", 1);
    const attempt = begin(collector);

    expect(complete(collector, attempt, {
      hostname: "audit.example.com",
      status: "incomplete",
      causeCode: "dns_observation_limit_exceeded",
    })).toBe(false);
    expect(readFacts(collector)).toMatchObject({
      status: "incomplete",
      causeCode: "dns_observation_limit_exceeded",
      attemptsConsumed: 1,
      observations: [],
    });
  });

  it("preserves a resolver failure as a failure observation with null counts", () => {
    const collector = createPublicAuditCaptureProxyDnsCollectorV1(config());
    setContext(collector, "before_consent", "initial", 1);
    const attempt = begin(collector);
    complete(collector, attempt, {
      hostname: "audit.example.com",
      status: "resolution_failed",
      aRecordCount: null,
      aaaaRecordCount: null,
      addressClass: "unknown",
      authorization: "unknown",
    });
    expect(readFacts(collector)).toMatchObject({
      status: "complete",
      observations: [{ status: "resolution_failed", aRecordCount: null, aaaaRecordCount: null }],
    });
  });

  it("enforces the configured 300 attempt cap and counts only started attempts", () => {
    const collector = createPublicAuditCaptureProxyDnsCollectorV1(config());
    setContext(collector, "before_consent", "initial", 1);
    for (let index = 0; index < 300; index += 1) expect(begin(collector)).toBeDefined();
    expect(collector.beginResolution("audit.example.com")).toBeNull();
    expect(readFacts(collector)).toMatchObject({
      status: "incomplete", causeCode: "dns_observation_limit_exceeded", attemptsConsumed: 300, observations: [],
    });
  });

  it("binds response IDs and branch to configuration and rejects extra or raw IP fields", () => {
    const collector = createPublicAuditCaptureProxyDnsCollectorV1(config({ branch: "reject" }));
    collector.setContext(context("before_consent", "initial", 1, { branch: "reject" }));
    const attempt = begin(collector);
    expect(complete(collector, attempt, resolvedObservation({ ip: "203.0.113.1" }))).toBe(false);
    const response = readFacts(collector);
    expect(response).toMatchObject({ analysisId: ANALYSIS_ID, runId: RUN_ID, requestId: REQUEST_ID, branch: "reject" });
    expect(JSON.stringify(response)).not.toContain("203.0.113.1");
    expect(response).toMatchObject({ status: "incomplete", causeCode: "dns_metadata_unavailable", observations: [] });
  });

  it("reads facts once, rejects crossed requests and invalid collector configuration", () => {
    const collector = createPublicAuditCaptureProxyDnsCollectorV1(config());
    setContext(collector, "before_consent", "initial", 1);
    expect(readFacts(collector)).toMatchObject({ status: "complete", attemptsConsumed: 0, observations: [] });
    expect(() => collector.readFacts(readRequest())).toThrow("public_audit_capture_proxy_dns_collector_read_invalid");
    expect(() => collector.readFacts(readRequest({ analysisId: RUN_ID })))
      .toThrow("public_audit_capture_proxy_dns_collector_read_invalid");
    expect(() => createPublicAuditCaptureProxyDnsCollectorV1(config({ maxAttempts: 0 } as Partial<PublicAuditCaptureProxyDnsCollectorConfigV1>)))
      .toThrow("public_audit_capture_proxy_dns_collector_config_invalid");
    expect(() => createPublicAuditCaptureProxyDnsCollectorV1({ ...config(), unexpected: true } as never))
      .toThrow("public_audit_capture_proxy_dns_collector_config_invalid");
  });

  it("marks malformed observations incomplete and refuses completing an attempt twice", () => {
    const collector = createPublicAuditCaptureProxyDnsCollectorV1(config());
    setContext(collector, "before_consent", "initial", 1);
    const attempt = begin(collector);
    expect(complete(collector, attempt, resolvedObservation({ hostname: "127.1" }))).toBe(false);
    expect(complete(collector, attempt, resolvedObservation())).toBe(false);
    expect(readFacts(collector)).toMatchObject({ status: "incomplete", causeCode: "dns_metadata_unavailable", observations: [] });
  });
});
