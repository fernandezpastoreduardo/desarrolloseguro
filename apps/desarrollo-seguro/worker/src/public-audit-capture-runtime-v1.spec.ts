import { describe, expect, it, vi } from "vitest";
import {
  publicAuditCaptureRuntimeV1,
  type PublicAuditCaptureRuntimeConfigurationV1,
} from "./public-audit-capture-runtime-v1.js";

const runId = "123e4567-e89b-42d3-a456-426614174000";
const configuration: PublicAuditCaptureRuntimeConfigurationV1 = {
  runId,
  hostname: "example.org",
  targetUrl: "https://example.org/privacy",
  dockerBinary: "/usr/bin/docker",
  dockerSocketPath: "/var/run/docker.sock",
  egressNetwork: "development-security-controlled-egress",
  captureImage: "registry.example/capture@sha256:" + "a".repeat(64),
  proxyImage: "registry.example/proxy@sha256:" + "b".repeat(64),
};

describe("public audit capture runtime v1", () => {
  it("creates isolated job resources, captures, validates and removes only job resources", async () => {
    const calls: string[][] = [];
    const diagnostic = vi.fn();
    const runDocker = vi.fn(async (_binary: string, args: string[]) => {
      calls.push(args);
      if (args[0] === "logs") return '{"event":"privacy_proxy_ready","port":3128}\n';
      if (args[0] === "run" && args.includes("--interactive")) return `${JSON.stringify(captureResponse())}\n`;
      return "";
    });

    const result = await publicAuditCaptureRuntimeV1({ configuration, runDocker, diagnostic });

    expect(result.captureStatus).toBe("complete");
    expect(result.consentUiCapture).toMatchObject({ status: "complete", phase: "before_consent" });
    expect(diagnostic).not.toHaveBeenCalled();
    expect(calls.map(([command, subcommand]) => [command, subcommand])).toEqual([
      ["network", "create"],
      ["run", "--detach"],
      ["network", "connect"],
      ["logs", "--tail"],
      ["run", "--interactive"],
      ["rm", "--force"],
      ["rm", "--force"],
      ["network", "rm"],
    ]);
    expect(calls[0]).toContain("--internal");
    expect(calls[0]).toContain(`development-security-public-${runId}`);
    expect(calls[1]).toContain(configuration.egressNetwork);
    expect(calls[1]).toContain("DS_PRIVACY_MAX_RECEIVED_BYTES=16777216");
    expect(calls[1]).toContain("--log-driver");
    expect(calls[1]).toContain("local");
    expect(calls[1]).toContain("max-size=1m");
    expect(calls[1]).toContain("max-file=2");
    expect(calls[1]).not.toContain("-p");
    expect(calls[1]).not.toContain("--publish");
    expect(calls[1]).not.toContain("--mount");
    expect(calls[2]).toContain("public-capture-proxy");
    const browserCommand = calls[4]!;
    expect(browserCommand).toContain(`development-security-public-${runId}`);
    expect(browserCommand).not.toContain(configuration.egressNetwork);
    expect(browserCommand).not.toContain("--mount");
    expect(calls.slice(-3).flat().join(" ")).not.toContain(configuration.egressNetwork);
  });

  it("rejects unsafe configuration before issuing Docker commands", async () => {
    const runDocker = vi.fn(async () => "");

    await expect(publicAuditCaptureRuntimeV1({
      configuration: { ...configuration, egressNetwork: "--network=host" },
      runDocker,
    })).rejects.toThrow("public_capture_runtime_config_invalid");

    expect(runDocker).not.toHaveBeenCalled();
  });

  it("cleans partial resources after a failed capture and never removes egress", async () => {
    const calls: string[][] = [];
    const runDocker = vi.fn(async (_binary: string, args: string[]) => {
      calls.push(args);
      if (args[0] === "logs") return '{"event":"privacy_proxy_ready","port":3128}\n';
      if (args[0] === "run" && args.includes("--interactive")) throw new Error("docker_runtime_command_failed");
      return "";
    });

    await expect(publicAuditCaptureRuntimeV1({ configuration, runDocker }))
      .rejects.toThrow("docker_runtime_command_failed");

    expect(calls.slice(-3).map((args) => args[0])).toEqual(["rm", "rm", "network"]);
    expect(calls.slice(-3).flat().join(" ")).not.toContain(configuration.egressNetwork);
  });

  it("does not return a result when cleanup fails", async () => {
    const runDocker = vi.fn(async (_binary: string, args: string[]) => {
      if (args[0] === "logs") return '{"event":"privacy_proxy_ready","port":3128}\n';
      if (args[0] === "run" && args.includes("--interactive")) return `${JSON.stringify(captureResponse())}\n`;
      if (args[0] === "rm") throw new Error("docker_runtime_command_failed");
      return "";
    });

    await expect(publicAuditCaptureRuntimeV1({ configuration, runDocker }))
      .rejects.toThrow("public_audit_capture_cleanup_failed");
  });
});

function captureResponse() {
  return {
    protocolVersion: 1,
    requestId: runId,
    hostname: "example.org",
    captureStatus: "complete",
    causeCode: null,
    consentUiCapture: {
      status: "complete",
      causeCode: null,
      phase: "before_consent",
      viewport: { width: 1280, height: 800 },
      screenshotBase64: Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]).toString("base64"),
      nodes: [],
    },
    run: {
      policyVersion: "public-audit-run-v1",
      runId,
      hostname: "example.org",
      finalHostname: "example.org",
      profileVersion: "public-profile-1",
      deterministicRulesVersion: "rules-1",
      lunaModelVersion: null,
      startedAt: "2026-12-09T10:00:00.000Z",
      completedAt: "2026-12-09T10:02:00.000Z",
      status: "incomplete",
      redirectChain: [],
      stages: [
        { stage: "target_resolution", state: "complete" },
        { stage: "navigation", state: "complete" },
        { stage: "capture", state: "complete" },
        { stage: "consent", state: "incomplete", causeCode: "consent_control_missing" },
        { stage: "deterministic_checks", state: "skipped", causeCode: "not_run" },
        { stage: "luna_analysis", state: "skipped", causeCode: "not_run" },
        { stage: "persistence", state: "skipped", causeCode: "not_run" },
      ],
      consentStates: {
        before_consent: "observed",
        rejected: "unavailable",
        accepted: "unavailable",
        withdrawn: "unavailable",
      },
      sources: [],
      observations: [],
      coverage: {
        observedControlIds: [],
        unobserved: [{ controlId: "DS-CONSENT-01", stage: "consent", causeCode: "consent_control_missing" }],
        essentialObservationStatus: "incomplete",
      },
    },
  };
}
