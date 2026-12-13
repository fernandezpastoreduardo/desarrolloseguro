import { describe, expect, it, vi } from "vitest";
import { createPublicAuditLunaSourceBrokerV2 } from "./public-audit-luna-source-broker-v2.js";

const evidenceRef = "123e4567-e89b-42d3-a456-426614174222";
const manifest = {
  policyVersion: "public-audit-luna-input-v2",
  capabilities: { mode: "text_only", vision: "disabled" },
  run: { runId: "123e4567-e89b-42d3-a456-426614174220", hostname: "example.org", finalHostname: "example.org",
    profileVersion: "public-audit-v1", deterministicRulesVersion: "public-deterministic-rules-v1", status: "complete",
    consentStates: { before_consent: "observed", rejected: "observed", accepted: "observed", withdrawn: "observed" },
    observations: [], coverage: { essentialObservationStatus: "complete", unobservedCount: 0, disabledTools: ["inspect_consent_ui"] } },
  evidence: [{ evidenceRef, kind: "http", phase: "rejected", observedAt: "2026-12-11T10:00:00.000Z",
    branch: "reject", checkpoint: "after_action", hostname: "example.org", scheme: "https", resourceType: "document",
    responseOutcome: "completed", statusCode: 200, transition: "initial", toHostname: null, toScheme: null, initiator: null }],
  sources: [{ sourceRef: "es-lssi", version: "es-lssi-v1", kind: "legal_primary", jurisdiction: "ES" }],
};
const request = { kind: "request_registered_source", sourceRef: "es-lssi", version: "es-lssi-v1", evidenceRefs: [evidenceRef] };
const retrieved = { status: "retrieved" as const, sourceRef: "es-lssi", version: "es-lssi-v1", title: "Ley",
  issuer: "BOE", jurisdiction: "ES", language: "es", contentType: "text/html" as const,
  sha256: "c".repeat(64), untrustedText: "Untrusted registered legal text" };

describe("public audit Luna registered-source broker V2", () => {
  it("passes only run-bound source refs to the restricted reader and emits a minimal follow-up", async () => {
    const readSource = vi.fn().mockResolvedValue(retrieved);
    const broker = createPublicAuditLunaSourceBrokerV2({ readSource });
    const result = await broker.execute(request, manifest, new AbortController().signal);
    expect(readSource).toHaveBeenCalledWith({ sourceRef: "es-lssi", version: "es-lssi-v1",
      runSources: [{ sourceRef: "es-lssi", version: "es-lssi-v1" }], signal: expect.any(AbortSignal) });
    expect(result).toEqual({ status: "available", followup: { policyVersion: "public-audit-luna-followup-v2",
      kind: "registered_source", evidenceRefs: [evidenceRef], source: {
        sourceRef: "es-lssi", version: "es-lssi-v1", sha256: "c".repeat(64), untrustedText: retrieved.untrustedText,
      } } });
    expect(JSON.stringify(result)).not.toContain("https://");
    expect(JSON.stringify(result)).not.toContain("BOE");
  });

  it("fails closed for unavailable, cancelled, oversized, mismatched and unregistered sources", async () => {
    const unavailable = createPublicAuditLunaSourceBrokerV2({ readSource: vi.fn().mockResolvedValue({
      status: "unavailable", reason: "http_unavailable",
    }) });
    await expect(unavailable.execute(request, manifest, new AbortController().signal)).resolves.toEqual({ status: "unavailable" });

    const cancelled = new AbortController();
    cancelled.abort();
    const noRead = vi.fn();
    await expect(createPublicAuditLunaSourceBrokerV2({ readSource: noRead }).execute(request, manifest, cancelled.signal))
      .resolves.toEqual({ status: "cancelled" });
    expect(noRead).not.toHaveBeenCalled();

    const oversized = createPublicAuditLunaSourceBrokerV2({ readSource: vi.fn().mockResolvedValue({
      ...retrieved, untrustedText: "x".repeat(32_769),
    }) });
    await expect(oversized.execute(request, manifest, new AbortController().signal)).resolves.toEqual({ status: "unavailable" });
    await expect(createPublicAuditLunaSourceBrokerV2({ readSource: vi.fn().mockResolvedValue(retrieved) })
      .execute({ ...request, version: "other-v1" }, manifest, new AbortController().signal))
      .rejects.toThrow("public_audit_luna_source_broker_v2_input_invalid");
    await expect(createPublicAuditLunaSourceBrokerV2({ readSource: vi.fn().mockResolvedValue({ ...retrieved, sourceRef: "evil" }) })
      .execute(request, manifest, new AbortController().signal)).resolves.toEqual({ status: "unavailable" });
  });
});
