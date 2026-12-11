import { describe, expect, it } from "vitest";
import {
  parsePublicAuditCaptureProxyDnsControlRequestLineV1,
  parsePublicAuditCaptureProxyDnsControlResponseLineV1,
  type PublicAuditCaptureProxyDnsControlRequestV1,
  type PublicAuditCaptureProxyDnsControlStateV1,
} from "./public-audit-capture-proxy-dns-control-protocol-v1.js";

const ANALYSIS_ID = "00000000-0000-4000-8000-000000000001";
const RUN_ID = "00000000-0000-4000-8000-000000000002";
const REQUEST_ID = "00000000-0000-4000-8000-000000000003";

function line(value: unknown): string {
  return JSON.stringify(value) + "\n";
}

function setContext(
  branch: "reject" | "accept_withdraw",
  phase: string,
  checkpoint: string,
  contextSequence: number,
  overrides: Record<string, unknown> = {},
): unknown {
  return {
    protocolVersion: 1,
    kind: "set_context",
    analysisId: ANALYSIS_ID,
    runId: RUN_ID,
    requestId: REQUEST_ID,
    branch,
    phase,
    checkpoint,
    contextSequence,
    ...overrides,
  };
}

function readDnsFacts(overrides: Record<string, unknown> = {}): unknown {
  return {
    protocolVersion: 1,
    kind: "read_dns_facts",
    analysisId: ANALYSIS_ID,
    runId: RUN_ID,
    requestId: REQUEST_ID,
    ...overrides,
  };
}

function acceptRequest(
  value: unknown,
  state?: PublicAuditCaptureProxyDnsControlStateV1,
) {
  return parsePublicAuditCaptureProxyDnsControlRequestLineV1(line(value), state);
}

function acceptContext(
  state: PublicAuditCaptureProxyDnsControlStateV1 | undefined,
  branch: "reject" | "accept_withdraw",
  phase: string,
  checkpoint: string,
  contextSequence: number,
): PublicAuditCaptureProxyDnsControlStateV1 {
  return acceptRequest(setContext(branch, phase, checkpoint, contextSequence), state).state;
}

function confirmation(request: PublicAuditCaptureProxyDnsControlRequestV1): unknown {
  if (request.kind !== "set_context") throw new Error("test_request_invalid");
  return {
    protocolVersion: 1,
    kind: "context_set",
    analysisId: request.analysisId,
    runId: request.runId,
    requestId: request.requestId,
    branch: request.branch,
    phase: request.phase,
    checkpoint: request.checkpoint,
    contextSequence: request.contextSequence,
    status: "accepted",
  };
}

function dnsFactsResponse(branch: "reject" | "accept_withdraw", overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    protocolVersion: 1,
    kind: "dns_facts",
    analysisId: ANALYSIS_ID,
    runId: RUN_ID,
    requestId: REQUEST_ID,
    branch,
    status: "complete",
    causeCode: null,
    attemptsConsumed: 1,
    observations: [{
      localSequence: 1,
      contextSequence: 1,
      phase: "before_consent",
      checkpoint: "initial",
      hostname: "audit.example.com",
      status: "resolved",
      aRecordCount: 1,
      aaaaRecordCount: 0,
      addressClass: "all_public",
      authorization: "authorized",
    }],
    ...overrides,
  };
}

describe("public audit capture proxy DNS control protocol v1", () => {
  it("parses an initial context and exact confirmation for the same branch and sequence", () => {
    const accepted = acceptRequest(setContext("reject", "before_consent", "initial", 1));
    expect(accepted.request).toMatchObject({
      kind: "set_context", branch: "reject", phase: "before_consent",
      checkpoint: "initial", contextSequence: 1,
    });
    expect(accepted.state).toMatchObject({
      branch: "reject", contextSequence: 1, phase: "before_consent", checkpoint: "initial",
      factsRead: false,
    });
    expect(parsePublicAuditCaptureProxyDnsControlResponseLineV1(
      line(confirmation(accepted.request)),
      accepted.request,
      accepted.state,
    )).toMatchObject({ kind: "context_set", status: "accepted", contextSequence: 1 });
  });

  it("accepts every legal reject-branch transition and one terminal read", () => {
    let state: PublicAuditCaptureProxyDnsControlStateV1 | undefined;
    state = acceptContext(state, "reject", "before_consent", "initial", 1);
    state = acceptContext(state, "reject", "rejected", "after_action", 2);
    const read = acceptRequest(readDnsFacts(), state);
    expect(read.request.kind).toBe("read_dns_facts");
    const response = parsePublicAuditCaptureProxyDnsControlResponseLineV1(
      line(dnsFactsResponse("reject")),
      read.request,
      read.state,
    );
    expect(response).toMatchObject({ kind: "dns_facts", branch: "reject", attemptsConsumed: 1 });
    expect(() => acceptRequest(readDnsFacts(), read.state)).toThrow("public_audit_capture_proxy_dns_control_request_invalid");
  });

  it("accepts the ordered five-checkpoint accept-withdrawal branch", () => {
    let state: PublicAuditCaptureProxyDnsControlStateV1 | undefined;
    state = acceptContext(state, "accept_withdraw", "before_consent", "initial", 1);
    state = acceptContext(state, "accept_withdraw", "accepted", "after_action", 2);
    state = acceptContext(state, "accept_withdraw", "accepted", "after_reload", 3);
    state = acceptContext(state, "accept_withdraw", "after_withdrawal", "after_action", 4);
    state = acceptContext(state, "accept_withdraw", "after_withdrawal", "after_reload", 5);
    expect(state).toMatchObject({
      branch: "accept_withdraw", contextSequence: 5,
      phase: "after_withdrawal", checkpoint: "after_reload",
    });
    const read = acceptRequest(readDnsFacts(), state);
    expect(parsePublicAuditCaptureProxyDnsControlResponseLineV1(
      line(dnsFactsResponse("accept_withdraw", { attemptsConsumed: 0, observations: [] })),
      read.request,
      read.state,
    )).toMatchObject({ status: "complete", attemptsConsumed: 0, observations: [] });
  });

  it("rejects illegal transitions, skipped/repeated sequence numbers and context after extraction", () => {
    const initial = acceptContext(undefined, "reject", "before_consent", "initial", 1);
    for (const [phase, checkpoint, sequence] of [
      ["accepted", "after_action", 2],
      ["rejected", "after_action", 3],
      ["rejected", "after_action", 1],
    ] as const) {
      expect(() => acceptRequest(setContext("reject", phase, checkpoint, sequence), initial))
        .toThrow("public_audit_capture_proxy_dns_control_request_invalid");
    }

    const accepting = acceptContext(undefined, "accept_withdraw", "before_consent", "initial", 1);
    expect(() => acceptRequest(setContext("accept_withdraw", "accepted", "after_reload", 2), accepting))
      .toThrow("public_audit_capture_proxy_dns_control_request_invalid");

    const read = acceptRequest(readDnsFacts(), initial);
    expect(() => acceptRequest(setContext("reject", "rejected", "after_action", 2), read.state))
      .toThrow("public_audit_capture_proxy_dns_control_request_invalid");
  });

  it("rejects crossed IDs, malformed UUIDs, noncanonical hosts and unknown request keys", () => {
    const badRequests = [
      setContext("reject", "before_consent", "initial", 1, { runId: ANALYSIS_ID }),
      setContext("reject", "before_consent", "initial", 1, { requestId: "not-a-uuid" }),
      setContext("reject", "before_consent", "initial", 1, { analysisId: RUN_ID }),
      setContext("reject", "before_consent", "initial", 1, { unexpected: true }),
    ];
    for (const request of badRequests) {
      expect(() => acceptRequest(request)).toThrow("public_audit_capture_proxy_dns_control_request_invalid");
    }

    const state = acceptContext(undefined, "reject", "before_consent", "initial", 1);
    const read = acceptRequest(readDnsFacts(), state);
    const response = dnsFactsResponse("reject", {
      observations: [{
        localSequence: 1, contextSequence: 1, phase: "before_consent", checkpoint: "initial", hostname: "127.1", status: "resolved",
        aRecordCount: 1, aaaaRecordCount: 0, addressClass: "all_public", authorization: "authorized",
      }],
    });
    expect(() => parsePublicAuditCaptureProxyDnsControlResponseLineV1(line(response), read.request, read.state))
      .toThrow("public_audit_capture_proxy_dns_control_response_invalid");
  });

  it("rejects malformed, oversized, multiple and unframed JSON lines", () => {
    const valid = line(setContext("reject", "before_consent", "initial", 1));
    const paddedRequest = JSON.stringify({ ...(JSON.parse(valid) as Record<string, unknown>), padding: "x".repeat(4_096) }) + "\n";
    for (const invalid of ["{", valid.slice(0, -1), valid + "\n", paddedRequest]) {
      expect(() => parsePublicAuditCaptureProxyDnsControlRequestLineV1(invalid))
        .toThrow("public_audit_capture_proxy_dns_control_request_invalid");
    }

    const state = acceptContext(undefined, "reject", "before_consent", "initial", 1);
    const read = acceptRequest(readDnsFacts(), state);
    const oversizedResponse = JSON.stringify({ ...dnsFactsResponse("reject"), padding: "x".repeat(1_048_576) }) + "\n";
    expect(() => parsePublicAuditCaptureProxyDnsControlResponseLineV1(oversizedResponse, read.request, read.state))
      .toThrow("public_audit_capture_proxy_dns_control_response_invalid");
  });

  it("validates response status, cause, attempt limit, fact counts and local sequence ordering", () => {
    const state = acceptContext(undefined, "reject", "before_consent", "initial", 1);
    const read = acceptRequest(readDnsFacts(), state);
    const invalidResponses = [
      dnsFactsResponse("accept_withdraw"),
      dnsFactsResponse("reject", { attemptsConsumed: 301 }),
      dnsFactsResponse("reject", { status: "complete", causeCode: "dns_metadata_unavailable" }),
      dnsFactsResponse("reject", { status: "incomplete", causeCode: null }),
      dnsFactsResponse("reject", { observations: [{ localSequence: 2, contextSequence: 1, phase: "before_consent", checkpoint: "initial", hostname: "audit.example.com", status: "resolved", aRecordCount: 1, aaaaRecordCount: 0, addressClass: "all_public", authorization: "authorized" }] }),
      dnsFactsResponse("reject", { observations: [{ localSequence: 1, contextSequence: 1, phase: "before_consent", checkpoint: "initial", hostname: "audit.example.com", status: "resolved", aRecordCount: 32, aaaaRecordCount: 1, addressClass: "unknown", authorization: "authorized" }] }),
      dnsFactsResponse("reject", { observations: [
        { localSequence: 2, contextSequence: 1, phase: "before_consent", checkpoint: "initial", hostname: "second.example.com", status: "resolved", aRecordCount: 1, aaaaRecordCount: 0, addressClass: "all_public", authorization: "authorized" },
        { localSequence: 1, contextSequence: 1, phase: "before_consent", checkpoint: "initial", hostname: "audit.example.com", status: "resolved", aRecordCount: 1, aaaaRecordCount: 0, addressClass: "all_public", authorization: "authorized" },
      ], attemptsConsumed: 2 }),
      dnsFactsResponse("reject", { observations: [
        { localSequence: 1, contextSequence: 1, phase: "before_consent", checkpoint: "initial", hostname: "audit.example.com", status: "resolved", aRecordCount: 1, aaaaRecordCount: 0, addressClass: "all_public", authorization: "authorized", address: "8.8.8.8" },
      ] }),
      dnsFactsResponse("reject", { observations: [{
        localSequence: 1, contextSequence: 1, phase: "before_consent", checkpoint: "initial", hostname: "audit.example.com", status: "resolution_failed",
        aRecordCount: 0, aaaaRecordCount: 0, addressClass: "unknown", authorization: "unknown",
      }] }),
      dnsFactsResponse("reject", { observations: [{
        localSequence: 1, contextSequence: 1, phase: "before_consent", checkpoint: "after_reload", hostname: "audit.example.com", status: "resolved",
        aRecordCount: 1, aaaaRecordCount: 0, addressClass: "all_public", authorization: "authorized",
      }] }),
    ];

    for (const response of invalidResponses) {
      expect(() => parsePublicAuditCaptureProxyDnsControlResponseLineV1(line(response), read.request, read.state))
        .toThrow("public_audit_capture_proxy_dns_control_response_invalid");
    }
  });

  it("accepts DNS incompleteness causes and resolved AAAA facts with unknown address class", () => {
    const state = acceptContext(undefined, "reject", "before_consent", "initial", 1);
    const read = acceptRequest(readDnsFacts(), state);
    const partial = dnsFactsResponse("reject", {
      status: "incomplete",
      causeCode: "dns_observation_limit_exceeded",
      attemptsConsumed: 2,
      observations: [
        { localSequence: 1, contextSequence: 1, phase: "before_consent", checkpoint: "initial", hostname: "audit.example.com", status: "resolved", aRecordCount: 1, aaaaRecordCount: 1, addressClass: "unknown", authorization: "authorized" },
      ],
    });
    expect(parsePublicAuditCaptureProxyDnsControlResponseLineV1(line(partial), read.request, read.state))
      .toMatchObject({ status: "incomplete", causeCode: "dns_observation_limit_exceeded" });
  });

  it("disambiguates repeated checkpoints by exact phase and context sequence", () => {
    let state: PublicAuditCaptureProxyDnsControlStateV1 | undefined;
    state = acceptContext(state, "accept_withdraw", "before_consent", "initial", 1);
    state = acceptContext(state, "accept_withdraw", "accepted", "after_action", 2);
    state = acceptContext(state, "accept_withdraw", "accepted", "after_reload", 3);
    state = acceptContext(state, "accept_withdraw", "after_withdrawal", "after_action", 4);
    state = acceptContext(state, "accept_withdraw", "after_withdrawal", "after_reload", 5);
    const read = acceptRequest(readDnsFacts(), state);
    const response = dnsFactsResponse("accept_withdraw", {
      attemptsConsumed: 3,
      observations: [
        { localSequence: 1, contextSequence: 2, phase: "accepted", checkpoint: "after_action", hostname: "audit.example.com", status: "resolved", aRecordCount: 1, aaaaRecordCount: 0, addressClass: "all_public", authorization: "authorized" },
        { localSequence: 2, contextSequence: 4, phase: "after_withdrawal", checkpoint: "after_action", hostname: "audit.example.com", status: "resolved", aRecordCount: 1, aaaaRecordCount: 0, addressClass: "all_public", authorization: "authorized" },
        { localSequence: 3, contextSequence: 5, phase: "after_withdrawal", checkpoint: "after_reload", hostname: "audit.example.com", status: "resolved", aRecordCount: 1, aaaaRecordCount: 0, addressClass: "all_public", authorization: "authorized" },
      ],
    });
    expect(parsePublicAuditCaptureProxyDnsControlResponseLineV1(line(response), read.request, read.state))
      .toMatchObject({ observations: [{ phase: "accepted" }, { phase: "after_withdrawal" }, { contextSequence: 5 }] });

    const contradictory = dnsFactsResponse("accept_withdraw", {
      attemptsConsumed: 1,
      observations: [{
        localSequence: 1, contextSequence: 2, phase: "after_withdrawal", checkpoint: "after_action",
        hostname: "audit.example.com", status: "resolved", aRecordCount: 1, aaaaRecordCount: 0,
        addressClass: "all_public", authorization: "authorized",
      }],
    });
    expect(() => parsePublicAuditCaptureProxyDnsControlResponseLineV1(line(contradictory), read.request, read.state))
      .toThrow("public_audit_capture_proxy_dns_control_response_invalid");
  });
});
