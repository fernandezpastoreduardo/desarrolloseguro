import { EventEmitter } from "node:events";
import { describe, expect, it, vi } from "vitest";
import {
  createLabCaptureNssV2Commands,
  resolveLabCaptureNssV2Configuration,
  runLabCaptureNssV2Bootstrap,
  runLabCaptureNssV2Entrypoint,
  runLabCaptureNssV2Session,
} from "./lab-capture-nss-entrypoint-v2.mjs";

const CONFIG = {
  runId: "lab-run-20261213-a7c9",
  userId: 1001,
  certificatePath: "/run/public-audit-lab/fixture-ca.pem",
  entrypoint: "apps/desarrollo-seguro/worker/dist/public-audit-capture-session-executor-entrypoint-v2.js",
  hostname: "scan-lab-run-20261213-a7c9.example.net",
};

describe("public audit LAB Chromium executor V2 NSS wrapper", () => {
  it("requires the exact V2 entrypoint, non-root LAB user, run id and synthetic hostname", () => {
    expect(resolveLabCaptureNssV2Configuration(CONFIG)).toEqual({
      ...CONFIG,
      home: "/tmp/ds-public-audit-executor-v2-lab-run-20261213-a7c9",
      databaseDirectory: "/tmp/ds-public-audit-executor-v2-lab-run-20261213-a7c9/.local/share/pki/nssdb",
      certificateNickname: "development-seguro-lab-executor-v2-ca",
    });
    for (const invalid of [
      { ...CONFIG, userId: 0 },
      { ...CONFIG, runId: "../etc" },
      { ...CONFIG, certificatePath: "/tmp/attacker.pem" },
      { ...CONFIG, entrypoint: "apps/desarrollo-seguro/worker/dist/public-audit-capture-session-executor-entrypoint.js" },
      { ...CONFIG, entrypoint: "../../tmp/attacker.js" },
      { ...CONFIG, hostname: "scan-other.example.net" },
    ]) {
      expect(() => resolveLabCaptureNssV2Configuration(invalid)).toThrow("lab_capture_executor_v2_environment_invalid");
    }
  });

  it("creates a run-scoped NSS DB and imports and verifies only the mounted fixture CA", () => {
    const configuration = resolveLabCaptureNssV2Configuration(CONFIG);
    expect(createLabCaptureNssV2Commands(configuration)).toEqual([
      ["-N", "-d", `sql:${configuration.databaseDirectory}`, "--empty-password"],
      ["-A", "-d", `sql:${configuration.databaseDirectory}`, "-t", "C,,", "-n",
        "development-seguro-lab-executor-v2-ca", "-i", "/run/public-audit-lab/fixture-ca.pem"],
      ["-V", "-d", `sql:${configuration.databaseDirectory}`, "-u", "L", "-n",
        "development-seguro-lab-executor-v2-ca"],
    ]);
  });

  it("creates a private database before running certutil and fails closed on any command failure", async () => {
    const configuration = resolveLabCaptureNssV2Configuration(CONFIG);
    const ensureDirectory = vi.fn().mockResolvedValue(undefined);
    const runCommand = vi.fn().mockResolvedValue(undefined);
    await runLabCaptureNssV2Bootstrap(configuration, { ensureDirectory, runCommand });
    expect(ensureDirectory.mock.calls).toEqual([
      [configuration.home, { recursive: false, mode: 0o700 }],
      [configuration.databaseDirectory, { recursive: true, mode: 0o700 }],
    ]);
    expect(runCommand.mock.calls).toEqual(createLabCaptureNssV2Commands(configuration).map((args) => ["/usr/bin/certutil", args]));

    const failed = vi.fn().mockRejectedValue(new Error("untrusted raw certutil diagnostic"));
    await expect(runLabCaptureNssV2Bootstrap(configuration, { ensureDirectory, runCommand: failed }))
      .rejects.toThrow("lab_capture_executor_v2_nss_failed");
  });

  it("passes only a minimal safe environment to the exact compiled V2 child and propagates its exit code", async () => {
    const configuration = resolveLabCaptureNssV2Configuration(CONFIG);
    const child = new EventEmitter();
    child.kill = vi.fn();
    const spawnChild = vi.fn(() => child);
    const run = runLabCaptureNssV2Session(configuration, {
      spawnChild,
      execPath: "/usr/bin/node",
      environment: { PATH: "/usr/bin", OPENAI_API_KEY: "must-not-pass", NODE_OPTIONS: "--require attacker.js" },
    });

    expect(spawnChild).toHaveBeenCalledWith(
      "/usr/bin/node",
      [CONFIG.entrypoint],
      expect.objectContaining({
        stdio: "inherit",
        shell: false,
        cwd: "/workspace",
        env: {
          PATH: "/usr/bin:/bin",
          HOME: configuration.home,
          NSS_DB: configuration.databaseDirectory,
          PLAYWRIGHT_BROWSERS_PATH: "/ms-playwright",
        },
      }),
    );
    child.emit("exit", 17, null);
    await expect(run).resolves.toBe(17);
  });

  it("reports an entrypoint spawn failure with a stable code and no raw diagnostic", async () => {
    const configuration = resolveLabCaptureNssV2Configuration(CONFIG);
    const child = new EventEmitter();
    child.kill = vi.fn();
    const run = runLabCaptureNssV2Session(configuration, { spawnChild: () => child, execPath: "/usr/bin/node", environment: {} });
    child.emit("error", new Error("secret-bearing system diagnostic"));
    await expect(run).rejects.toThrow("lab_capture_executor_v2_entrypoint_start_failed");
  });

  it("verifies a CA certificate, bootstraps NSS, then launches V2; rejects a non-CA certificate", async () => {
    const configuration = resolveLabCaptureNssV2Configuration(CONFIG);
    const calls = [];
    const dependencies = {
      userId: () => 1001,
      readCertificate: vi.fn(async () => "-----BEGIN CERTIFICATE-----\nfixture-ca\n-----END CERTIFICATE-----"),
      isCaCertificate: vi.fn(() => true),
      ensureDirectory: vi.fn(async () => calls.push("mkdir")),
      runCommand: vi.fn(async () => calls.push("certutil")),
      runSession: vi.fn(async () => { calls.push("entrypoint"); return 0; }),
    };
    await expect(runLabCaptureNssV2Entrypoint(CONFIG, dependencies)).resolves.toBe(0);
    expect(calls).toEqual(["mkdir", "mkdir", "certutil", "certutil", "certutil", "entrypoint"]);
    expect(dependencies.runSession).toHaveBeenCalledWith(configuration, {});

    const nonCa = { ...dependencies, isCaCertificate: vi.fn(() => false), runSession: vi.fn() };
    await expect(runLabCaptureNssV2Entrypoint(CONFIG, nonCa)).rejects.toThrow("lab_capture_executor_v2_certificate_invalid");
    expect(nonCa.runSession).not.toHaveBeenCalled();
  });
});
