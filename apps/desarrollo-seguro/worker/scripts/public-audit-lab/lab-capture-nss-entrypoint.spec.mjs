import { describe, expect, it, vi } from "vitest";
import {
  createNssCertificateCommands,
  resolveLabCaptureNssConfiguration,
  runLabCaptureNssBootstrap,
} from "./lab-capture-nss-entrypoint.mjs";

const CONFIG = {
  home: "/tmp",
  userId: 1001,
  certificatePath: "/run/public-audit-lab/fixture.pem",
  entrypoint: "apps/desarrollo-seguro/worker/dist/public-audit-capture-session-executor-entrypoint.js",
  hostname: "scan-7f2e9120.example.net",
};

describe("public audit LAB Chromium NSS bootstrap", () => {
  it("requires the capture user's tmpfs home, UID and exact mounted fixture/session paths", () => {
    expect(resolveLabCaptureNssConfiguration(CONFIG)).toEqual({
      home: "/tmp",
      userId: 1001,
      certificatePath: "/run/public-audit-lab/fixture.pem",
      entrypoint: CONFIG.entrypoint,
      hostname: "scan-7f2e9120.example.net",
      databaseDirectory: "/tmp/.local/share/pki/nssdb",
      certificateNickname: "development-seguro-lab-fixture-ca",
    });
    expect(() => resolveLabCaptureNssConfiguration({ ...CONFIG, home: "/home/pwuser" }))
      .toThrow("lab_capture_nss_environment_invalid");
    expect(() => resolveLabCaptureNssConfiguration({ ...CONFIG, userId: 0 }))
      .toThrow("lab_capture_nss_environment_invalid");
    expect(() => resolveLabCaptureNssConfiguration({ ...CONFIG, certificatePath: "/tmp/other.pem" }))
      .toThrow("lab_capture_nss_environment_invalid");
    expect(() => resolveLabCaptureNssConfiguration({ ...CONFIG, entrypoint: "other.js" }))
      .toThrow("lab_capture_nss_environment_invalid");
  });

  it("creates a passwordless SQL NSS DB, trusts only the fixture CA for SSL, and verifies it", () => {
    const config = resolveLabCaptureNssConfiguration(CONFIG);
    expect(createNssCertificateCommands(config)).toEqual([
      ["-N", "-d", "sql:/tmp/.local/share/pki/nssdb", "--empty-password"],
      ["-A", "-d", "sql:/tmp/.local/share/pki/nssdb", "-t", "C,,", "-n",
        "development-seguro-lab-fixture-ca", "-i", "/run/public-audit-lab/fixture.pem"],
      ["-V", "-d", "sql:/tmp/.local/share/pki/nssdb", "-u", "L", "-n",
        "development-seguro-lab-fixture-ca"],
    ]);
  });

  it("runs all NSS trust commands in order and fails closed before launching the original entrypoint", async () => {
    const config = resolveLabCaptureNssConfiguration(CONFIG);
    const runCommand = vi.fn().mockResolvedValueOnce(undefined).mockResolvedValueOnce(undefined)
      .mockResolvedValueOnce(undefined);
    const ensureDirectory = vi.fn().mockResolvedValue(undefined);
    await runLabCaptureNssBootstrap(config, runCommand, ensureDirectory);
    expect(ensureDirectory).toHaveBeenCalledWith(config.databaseDirectory, { recursive: true, mode: 0o700 });
    expect(runCommand).toHaveBeenCalledTimes(3);
    expect(runCommand.mock.calls.map(([binary]) => binary)).toEqual(["certutil", "certutil", "certutil"]);
    expect(runCommand.mock.calls.map(([, args]) => args)).toEqual(createNssCertificateCommands(config));

    const failed = vi.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error("certutil_failed"));
    await expect(runLabCaptureNssBootstrap(config, failed, ensureDirectory))
      .rejects.toThrow("lab_capture_nss_bootstrap_failed");
    expect(failed).toHaveBeenCalledTimes(2);
  });
});
