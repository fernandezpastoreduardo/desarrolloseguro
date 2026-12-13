import { describe, expect, it } from "vitest";
import {
  PUBLIC_AUDIT_LUNA_RECHECK_PROXY_MAX_BYTES_V2,
  parsePublicAuditLunaRecheckProxyRequestV2,
  parsePublicAuditLunaRecheckProxyResponseV2,
} from "./public-audit-luna-recheck-proxy-protocol-v2.js";

const request = {
  protocolVersion: 2,
  kind: "recheck",
  analysisId: "123e4567-e89b-42d3-a456-426614174220",
  runId: "123e4567-e89b-42d3-a456-426614174221",
  requestId: "123e4567-e89b-42d3-a456-426614174222",
  controlId: "DS-HDR-01",
  hostname: "example.org",
  phase: "rejected",
};
const result = {
  protocolVersion: 2,
  kind: "recheck_result",
  analysisId: request.analysisId,
  runId: request.runId,
  requestId: request.requestId,
  controlId: request.controlId,
  hostname: request.hostname,
  phase: request.phase,
  status: "rechecked",
  evidence: { finalScheme: "https", hsts: true, nosniff: false },
  requestsCount: 1,
  bytesCount: 512,
  causeCode: null,
};

describe("public audit Luna proxy recheck protocol V2", () => {
  it("accepts a canonical fixed operation with correlated identity", () => {
    expect(parsePublicAuditLunaRecheckProxyRequestV2(request)).toEqual(request);
    expect(parsePublicAuditLunaRecheckProxyResponseV2(result, request)).toEqual(result);
  });

  it("rejects URL, path, method, headers and extra model-controlled fields", () => {
    for (const invalid of [
      { ...request, url: "https://example.org/" },
      { ...request, path: "/admin" },
      { ...request, method: "POST" },
      { ...request, headers: { cookie: "secret" } },
      { ...request, hostname: "https://example.org/" },
      { ...request, hostname: "127.0.0.1" },
      { ...request, controlId: "DS-UNKNOWN-01" },
      { ...request, analysisId: "bad" },
      { ...request, requestId: request.runId },
      { ...request, phase: "withdrawal" },
    ]) expect(() => parsePublicAuditLunaRecheckProxyRequestV2(invalid)).toThrow("public_audit_luna_recheck_proxy_request_invalid");
  });

  it("rejects identity or attribution mismatch and raw or untyped evidence", () => {
    for (const invalid of [
      { ...result, runId: request.analysisId },
      { ...result, hostname: "other.example" },
      { ...result, phase: "accepted" },
      { ...result, evidence: { ...result.evidence, setCookie: "session=secret" } },
      { ...result, evidence: { ...result.evidence, hsts: "true" } },
      { ...result, evidence: { ...result.evidence, remoteAddress: "203.0.113.1" } },
      { ...result, status: "unavailable", causeCode: null, evidence: {} },
      { ...result, status: "rechecked", evidence: {} },
      { ...result, requestsCount: 25 },
      { ...result, bytesCount: PUBLIC_AUDIT_LUNA_RECHECK_PROXY_MAX_BYTES_V2 + 1 },
      { ...result, extra: true },
    ]) expect(() => parsePublicAuditLunaRecheckProxyResponseV2(invalid, request)).toThrow("public_audit_luna_recheck_proxy_response_invalid");
  });

  it("accepts only measured, bounded failure output without evidence", () => {
    expect(parsePublicAuditLunaRecheckProxyResponseV2({
      ...result, status: "unavailable", evidence: {}, requestsCount: 0, bytesCount: 0, causeCode: "connection_failed",
    }, request)).toMatchObject({ status: "unavailable", evidence: {}, causeCode: "connection_failed" });
  });
});
