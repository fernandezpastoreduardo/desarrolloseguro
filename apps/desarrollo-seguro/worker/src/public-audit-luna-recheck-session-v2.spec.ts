import { describe, expect, it, vi } from "vitest";
import type { PublicAuditCaptureRuntimeDockerV2 } from "./docker-public-audit-capture-session-opener-v2.js";
import { createPublicAuditLunaRecheckSessionV2 } from "./public-audit-luna-recheck-session-v2.js";
import { PUBLIC_AUDIT_LUNA_RECHECK_PROXY_MAX_BYTES_V2 } from "./public-audit-luna-recheck-proxy-protocol-v2.js";

const identity = {
  analysisId: "123e4567-e89b-42d3-a456-426614174220",
  runId: "123e4567-e89b-42d3-a456-426614174221",
  requestId: "123e4567-e89b-42d3-a456-426614174222",
};
const evidenceRef = "123e4567-e89b-42d3-a456-426614174223";
const manifest = {
  policyVersion: "public-audit-luna-input-v2",
  capabilities: { mode: "text_only", vision: "disabled" },
  run: {
    runId: identity.runId, hostname: "example.org", finalHostname: "example.org",
    profileVersion: "public-audit-v1", deterministicRulesVersion: "public-deterministic-rules-v1", status: "complete",
    consentStates: { before_consent: "observed", rejected: "observed", accepted: "observed", withdrawn: "observed" },
    observations: [], coverage: { essentialObservationStatus: "complete", unobservedCount: 0, disabledTools: ["inspect_consent_ui"] },
  },
  evidence: [
    { evidenceRef, kind: "http", phase: "rejected", observedAt: "2026-12-11T10:00:00.000Z",
      branch: "reject", checkpoint: "after_action", hostname: "example.org", scheme: "https", resourceType: "document",
      responseOutcome: "completed", statusCode: 200, transition: "initial", toHostname: null, toScheme: null, initiator: null },
    { evidenceRef: "123e4567-e89b-42d3-a456-426614174224", kind: "dns", phase: "rejected",
      observedAt: "2026-12-11T10:00:00.000Z", branch: "reject", checkpoint: "after_action", hostname: "example.org",
      status: "resolved", aRecordCount: 1, aaaaRecordCount: 0, addressClass: "all_public", authorization: "authorized" },
  ],
  sources: [],
};
const request = {
  kind: "request_recheck" as const, controlId: "DS-HDR-01" as const, hostname: "example.org",
  phase: "rejected" as const, evidenceRefs: [evidenceRef],
};
const configuration = {
  dockerBinary: "/usr/bin/docker", dockerSocketPath: "/var/run/docker.sock", egressNetwork: "public-egress",
  proxyImage: `desarrolloseguro-privacy-egress@sha256:${"a".repeat(64)}`,
};
const labels = JSON.stringify({
  "io.desarrolloseguro.analysisId": identity.analysisId,
  "io.desarrolloseguro.runId": identity.runId,
  "io.desarrolloseguro.role": "public-audit-recheck-proxy-v2",
});
const response = {
  protocolVersion: 2, kind: "recheck_result", ...identity, controlId: request.controlId,
  hostname: request.hostname, phase: request.phase, status: "rechecked",
  evidence: { finalScheme: "https", hsts: true, nosniff: true }, requestsCount: 1, bytesCount: 128, causeCode: null,
};

function makeSession(runDocker: PublicAuditCaptureRuntimeDockerV2, overrides: Record<string, unknown> = {}) {
  return createPublicAuditLunaRecheckSessionV2(configuration, identity, {
    runDocker,
    reserveBytes: () => true,
    openProxy: async () => ({ close: vi.fn(async () => undefined) }),
    ...overrides,
  });
}

describe("public audit Luna recheck session V2", () => {
  it("validates before opening, reserves before Docker, and closes before returning the follow-up", async () => {
    const calls: string[] = [];
    const runDocker = vi.fn(async (_binary: string, args: string[]) => {
      calls.push(args[0] ?? "");
      return args[0] === "inspect" ? `true|${labels}` : `${JSON.stringify(response)}\n`;
    }) as unknown as PublicAuditCaptureRuntimeDockerV2;
    const reserveBytes = vi.fn((count: number) => { calls.push(`reserve:${count}`); return true; });
    const close = vi.fn(async () => { calls.push("close"); });
    const openProxy = vi.fn(async () => { calls.push("open"); return { close }; });
    const session = makeSession(runDocker, { reserveBytes, openProxy });

    const result = await session.execute(request, manifest, new AbortController().signal);

    expect(result).toMatchObject({ status: "available", followup: { kind: "recheck", result: { status: "rechecked" } } });
    expect(reserveBytes).toHaveBeenCalledWith(PUBLIC_AUDIT_LUNA_RECHECK_PROXY_MAX_BYTES_V2);
    expect(calls.slice(0, 3)).toEqual([`reserve:${PUBLIC_AUDIT_LUNA_RECHECK_PROXY_MAX_BYTES_V2}`, "open", "inspect"]);
    expect(calls.at(-1)).toBe("close");
    expect(close).toHaveBeenCalledOnce();
  });

  it("does not start the proxy when reservation is denied or request validation fails", async () => {
    const runDocker = vi.fn() as unknown as PublicAuditCaptureRuntimeDockerV2;
    const openProxy = vi.fn(async () => ({ close: vi.fn(async () => undefined) }));
    const reserveBytes = vi.fn(() => false);
    const session = makeSession(runDocker, { openProxy, reserveBytes });

    await expect(session.execute(request, manifest, new AbortController().signal)).resolves.toEqual({ status: "unavailable" });
    expect(openProxy).not.toHaveBeenCalled();
    expect(runDocker).not.toHaveBeenCalled();

    await expect(session.execute({ ...request, hostname: "other.example" }, manifest, new AbortController().signal))
      .rejects.toThrow("public_audit_luna_recheck_session_v2_input_invalid");
    expect(reserveBytes).toHaveBeenCalledOnce();
    expect(openProxy).not.toHaveBeenCalled();
  });

  it("returns only safe unavailable evidence if owned proxy cleanup fails", async () => {
    const runDocker = vi.fn(async (_binary: string, args: string[]) => args[0] === "inspect" ? `true|${labels}` : `${JSON.stringify(response)}\n`) as unknown as PublicAuditCaptureRuntimeDockerV2;
    const session = makeSession(runDocker, {
      openProxy: async () => ({ close: async () => { throw new Error("host cleanup detail"); } }),
    });

    const result = await session.execute(request, manifest, new AbortController().signal);

    expect(result).toEqual({ status: "unavailable" });
    expect(JSON.stringify(result)).not.toContain("host cleanup detail");
  });
});
