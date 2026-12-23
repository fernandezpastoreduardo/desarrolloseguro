import { describe, expect, it } from "vitest";
import { resolvePublicAuditV2TransportFactsEnabled, resolvePublicAuditV2WorkerEnabled } from "./public-audit-v2-worker-config.js";

describe("resolvePublicAuditV2WorkerEnabled", () => {
  it("is disabled by default and when false", () => {
    expect(resolvePublicAuditV2WorkerEnabled({})).toBe(false);
    expect(resolvePublicAuditV2WorkerEnabled({ DS_PUBLIC_AUDIT_V2_WORKER_ENABLED: "false" })).toBe(false);
  });

  it("is enabled only by the exact value true", () => {
    expect(resolvePublicAuditV2WorkerEnabled({ DS_PUBLIC_AUDIT_V2_WORKER_ENABLED: "true" })).toBe(true);
  });

  it.each(["TRUE", "1", "", "yes", " true"])("rejects %j", (value) => {
    expect(() => resolvePublicAuditV2WorkerEnabled({ DS_PUBLIC_AUDIT_V2_WORKER_ENABLED: value }))
      .toThrow("public_audit_v2_worker_flag_invalid");
  });
});

describe("resolvePublicAuditV2TransportFactsEnabled", () => {
  it("is off unless DS_PUBLIC_AUDIT_V2_TRANSPORT_FACTS_ENABLED is exactly true", () => {
    expect(resolvePublicAuditV2TransportFactsEnabled({})).toBe(false);
    expect(resolvePublicAuditV2TransportFactsEnabled({ DS_PUBLIC_AUDIT_V2_TRANSPORT_FACTS_ENABLED: "false" })).toBe(false);
    expect(resolvePublicAuditV2TransportFactsEnabled({ DS_PUBLIC_AUDIT_V2_TRANSPORT_FACTS_ENABLED: "true" })).toBe(true);
  });

  it("fails closed on any other value", () => {
    expect(() => resolvePublicAuditV2TransportFactsEnabled({ DS_PUBLIC_AUDIT_V2_TRANSPORT_FACTS_ENABLED: "1" }))
      .toThrow("public_audit_v2_worker_flag_invalid");
  });
});
