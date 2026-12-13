import { describe, expect, it, vi } from "vitest";
import type { PublicAuditCaptureRuntimeDockerV2 } from "./docker-public-audit-capture-session-opener-v2.js";
import {
  createPublicAuditLunaRecheckProxyRunArgumentsV2,
  openDockerPublicAuditLunaRecheckProxyV2,
} from "./docker-public-audit-luna-recheck-proxy-opener-v2.js";

const input = {
  configuration: {
    dockerBinary: "/usr/bin/docker",
    dockerSocketPath: "/var/run/docker.sock",
    egressNetwork: "public-egress",
    proxyImage: `desarrolloseguro-privacy-egress@sha256:${"a".repeat(64)}`,
  },
  identity: {
    analysisId: "123e4567-e89b-42d3-a456-426614174220",
    runId: "123e4567-e89b-42d3-a456-426614174221",
    requestId: "123e4567-e89b-42d3-a456-426614174222",
  },
  signal: new AbortController().signal,
};
const ownedLabels = JSON.stringify({
  "io.desarrolloseguro.analysisId": input.identity.analysisId,
  "io.desarrolloseguro.runId": input.identity.runId,
  "io.desarrolloseguro.role": "public-audit-recheck-proxy-v2",
});
const containerId = "a".repeat(64);
const ownedInspection = `${containerId}|${ownedLabels}`;

describe("public audit Luna recheck proxy Docker opener V2", () => {
  it("creates a network-only, fixed-image container with run-scoped identity and hard limits", () => {
    const args = createPublicAuditLunaRecheckProxyRunArgumentsV2(input);

    expect(args).toContain("--read-only");
    expect(args).toContain("--cap-drop");
    expect(args).toContain("ALL");
    expect(args).toContain("--network");
    expect(args).toContain("public-egress");
    expect(args).toContain("--memory");
    expect(args).toContain("128m");
    expect(args).toContain("--cpus");
    expect(args).toContain("0.25");
    expect(args).toContain(input.configuration.proxyImage);
    expect(args.some((value) => value === "--publish" || value === "-p" || value === "--volume" || value === "-v")).toBe(false);
    expect(args).toContain(`DS_PUBLIC_AUDIT_LUNA_RECHECK_ANALYSIS_ID=${input.identity.analysisId}`);
    expect(args).not.toContain("OPENAI_API_KEY");
  });

  it("waits for control readiness and removes only the owned container on close", async () => {
    const events: string[] = [];
    const runDocker = vi.fn(async (_binary: string, args: string[]) => {
      events.push(args[0] ?? "");
      return args[0] === "inspect" ? ownedInspection : "container-id\n";
    }) as unknown as PublicAuditCaptureRuntimeDockerV2;
    const waitUntilReady = vi.fn(async () => { events.push("ready"); });

    const runtime = await openDockerPublicAuditLunaRecheckProxyV2(input, { runDocker, waitUntilReady });
    expect(runtime.containerName).toBe(`development-security-public-recheck-proxy-v2-${input.identity.runId}`);
    expect(events).toEqual(["run", "ready"]);
    await runtime.close();
    expect(events).toEqual(["run", "ready", "inspect", "rm"]);
    expect(runDocker).toHaveBeenLastCalledWith(input.configuration.dockerBinary, ["rm", "--force", containerId], undefined,
      undefined, 1_024, false, 3_000, input.configuration.dockerSocketPath, expect.any(RegExp));
    await runtime.close();
    expect(runDocker).toHaveBeenCalledTimes(3);
  });

  it("refuses to delete a container whose labels no longer match", async () => {
    const runDocker = vi.fn(async (_binary: string, args: string[]) => args[0] === "inspect" ? JSON.stringify({}) : "container-id\n") as unknown as PublicAuditCaptureRuntimeDockerV2;
    const runtime = await openDockerPublicAuditLunaRecheckProxyV2(input, {
      runDocker,
      waitUntilReady: async () => undefined,
    });

    await expect(runtime.close()).rejects.toThrow("public_audit_luna_recheck_proxy_v2_cleanup_failed");
    expect(runDocker).toHaveBeenCalledTimes(2);
  });

  it("rejects none network, tag-only image, and non-distinct identities before Docker", async () => {
    const runDocker = vi.fn(async () => "") as unknown as PublicAuditCaptureRuntimeDockerV2;
    await expect(openDockerPublicAuditLunaRecheckProxyV2({
      ...input, configuration: { ...input.configuration, egressNetwork: "none" },
    }, { runDocker, waitUntilReady: async () => undefined })).rejects.toThrow("public_audit_luna_recheck_proxy_v2_configuration_invalid");
    await expect(openDockerPublicAuditLunaRecheckProxyV2({
      ...input, configuration: { ...input.configuration, proxyImage: "privacy-egress:local" },
    }, { runDocker, waitUntilReady: async () => undefined })).rejects.toThrow("public_audit_luna_recheck_proxy_v2_configuration_invalid");
    await expect(openDockerPublicAuditLunaRecheckProxyV2({
      ...input, identity: { ...input.identity, requestId: input.identity.runId },
    }, { runDocker, waitUntilReady: async () => undefined })).rejects.toThrow("public_audit_luna_recheck_proxy_v2_configuration_invalid");
    expect(runDocker).not.toHaveBeenCalled();
  });

  it("cleans up an owned container after readiness fails", async () => {
    const runDocker = vi.fn(async (_binary: string, args: string[]) => args[0] === "inspect" ? ownedInspection : "") as unknown as PublicAuditCaptureRuntimeDockerV2;
    await expect(openDockerPublicAuditLunaRecheckProxyV2(input, {
      runDocker,
      waitUntilReady: async () => { throw new Error("local readiness detail"); },
    })).rejects.toThrow("public_audit_luna_recheck_proxy_v2_open_failed");
    expect(runDocker).toHaveBeenCalledTimes(3);
    expect(runDocker).toHaveBeenLastCalledWith(input.configuration.dockerBinary, ["rm", "--force", containerId], undefined, undefined, 1_024, false,
    3_000, input.configuration.dockerSocketPath, expect.any(RegExp));
  });
});
