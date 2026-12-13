import { describe, expect, it, vi } from "vitest";
import type { PublicAuditCaptureRuntimeDockerV2 } from "./docker-public-audit-capture-session-opener-v2.js";
import { createPublicAuditLunaRecheckProxyClientV2 } from "./public-audit-luna-recheck-proxy-client-v2.js";

const request = {
  protocolVersion: 2, kind: "recheck",
  analysisId: "123e4567-e89b-42d3-a456-426614174220",
  runId: "123e4567-e89b-42d3-a456-426614174221",
  requestId: "123e4567-e89b-42d3-a456-426614174222",
  controlId: "DS-HDR-01", hostname: "example.org", phase: "rejected",
} as const;
const labels = {
  "io.desarrolloseguro.analysisId": request.analysisId,
  "io.desarrolloseguro.runId": request.runId,
  "io.desarrolloseguro.role": "public-audit-recheck-proxy-v2",
};
const response = {
  ...request, protocolVersion: 2, kind: "recheck_result",
  evidence: { finalScheme: "https", hsts: true, nosniff: true },
  status: "rechecked", requestsCount: 1, bytesCount: 100, causeCode: null,
};

function makeClient(runDocker: PublicAuditCaptureRuntimeDockerV2) {
  return createPublicAuditLunaRecheckProxyClientV2({
    dockerBinary: "/usr/local/bin/docker", dockerSocketPath: "/var/run/docker.sock", analysisId: request.analysisId,
  }, { runDocker });
}
function dockerMock(outputs: string[]): PublicAuditCaptureRuntimeDockerV2 {
  return vi.fn(async () => outputs.shift() ?? "");
}

describe("public audit Luna recheck proxy client V2", () => {
  it("inspects proxy labels before invoking the fixed loopback CLI with strict JSON", async () => {
    const runDocker = dockerMock([`true|${JSON.stringify(labels)}`, `${JSON.stringify(response)}\n`]);
    await expect(makeClient(runDocker).observe(request, new AbortController().signal)).resolves.toEqual(response);
    expect(runDocker).toHaveBeenCalledTimes(2);
    expect(runDocker).toHaveBeenNthCalledWith(1, "/usr/local/bin/docker",
      ["inspect", "--format", "{{json .State.Running}}|{{json .Config.Labels}}", `development-security-public-recheck-proxy-v2-${request.runId}`],
      undefined, expect.any(AbortSignal), 8 * 1_024, false, 5_000, "/var/run/docker.sock");
    expect(runDocker).toHaveBeenNthCalledWith(2, "/usr/local/bin/docker",
      ["exec", "--interactive", `development-security-public-recheck-proxy-v2-${request.runId}`, "node",
        "apps/desarrollo-seguro/worker/dist/public-audit-luna-recheck-proxy-control-cli-entrypoint-v2.js"],
      `${JSON.stringify(request)}\n`, expect.any(AbortSignal), 8 * 1_024, false, 30_000, "/var/run/docker.sock");
  });

  it("rejects stopped or mismatched containers before exec", async () => {
    for (const inspectResult of [
      `false|${JSON.stringify(labels)}`,
      `true|${JSON.stringify({ ...labels, "io.desarrolloseguro.analysisId": request.runId })}`,
      "not-json",
    ]) {
      const runDocker = dockerMock([inspectResult]);
      await expect(makeClient(runDocker).observe(request, new AbortController().signal))
        .rejects.toThrow("public_audit_luna_recheck_proxy_client_identity_invalid");
      expect(runDocker).toHaveBeenCalledOnce();
    }
  });

  it("rejects an invalid or oversized proxy response", async () => {
    const wrongIdentity = { ...response, runId: request.analysisId };
    const mismatch = makeClient(dockerMock([`true|${JSON.stringify(labels)}`, `${JSON.stringify(wrongIdentity)}\n`]));
    await expect(mismatch.observe(request, new AbortController().signal))
      .rejects.toThrow("public_audit_luna_recheck_proxy_response_invalid");
    const oversized = makeClient(dockerMock([`true|${JSON.stringify(labels)}`, `${"x".repeat(9_000)}\n`]));
    await expect(oversized.observe(request, new AbortController().signal))
      .rejects.toThrow("public_audit_luna_recheck_proxy_client_response_invalid");
  });

  it("does not inspect or execute with an already cancelled signal", async () => {
    const runDocker = dockerMock([]);
    const controller = new AbortController();
    controller.abort();
    await expect(makeClient(runDocker).observe(request, controller.signal))
      .rejects.toThrow("public_audit_luna_recheck_proxy_client_cancelled");
    expect(runDocker).not.toHaveBeenCalled();
  });
});
