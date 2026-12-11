#!/usr/bin/env node
import { spawn, spawnSync } from "node:child_process";
import { X509Certificate } from "node:crypto";
import { mkdir, readFile } from "node:fs/promises";
import process from "node:process";
import { pathToFileURL } from "node:url";

export const LAB_CAPTURE_CERTIFICATE_PATH = "/run/public-audit-lab/fixture.pem";
export const LAB_CAPTURE_SESSION_ENTRYPOINT =
  "apps/desarrollo-seguro/worker/dist/public-audit-capture-session-executor-entrypoint.js";
export const LAB_CAPTURE_NSS_NICKNAME = "development-seguro-lab-fixture-ca";

/** Validates the exact tmpfs/user paths provided by the LAB capture opener. */
export function resolveLabCaptureNssConfiguration({ home, userId, certificatePath, entrypoint, hostname }) {
  if (home !== "/tmp" || userId !== 1001 || certificatePath !== LAB_CAPTURE_CERTIFICATE_PATH ||
      entrypoint !== LAB_CAPTURE_SESSION_ENTRYPOINT ||
      typeof hostname !== "string" || !/^scan-[a-z0-9](?:[a-z0-9-]{0,46}[a-z0-9])?\.example\.net$/u.test(hostname)) {
    throw new Error("lab_capture_nss_environment_invalid");
  }
  return Object.freeze({
    home,
    userId,
    certificatePath,
    entrypoint,
    hostname,
    databaseDirectory: `${home}/.local/share/pki/nssdb`,
    certificateNickname: LAB_CAPTURE_NSS_NICKNAME,
  });
}

/** Returns the minimal NSS commands needed to trust only this CA for SSL. */
export function createNssCertificateCommands(configuration) {
  const database = `sql:${configuration.databaseDirectory}`;
  return [
    ["-N", "-d", database, "--empty-password"],
    ["-A", "-d", database, "-t", "C,,", "-n", configuration.certificateNickname,
      "-i", configuration.certificatePath],
    ["-V", "-d", database, "-u", "L", "-n", configuration.certificateNickname],
  ];
}

/** Initializes and verifies Chromium's NSS DB before the capture runtime starts. */
export async function runLabCaptureNssBootstrap(configuration, runCommand, ensureDirectory = mkdir) {
  try {
    await ensureDirectory(configuration.databaseDirectory, { recursive: true, mode: 0o700 });
    for (const args of createNssCertificateCommands(configuration)) await runCommand("certutil", args);
  } catch (error) {
    throw new Error("lab_capture_nss_bootstrap_failed", { cause: error });
  }
}

function runCommand(binary, args) {
  const result = spawnSync(binary, args, { stdio: "ignore" });
  if (result.error || result.status !== 0) throw new Error("lab_capture_nss_command_failed");
}

async function main() {
  const entrypoint = process.argv[2];
  const hostname = process.env.DS_LAB_CAPTURE_HOSTNAME;
  const configuration = resolveLabCaptureNssConfiguration({
    home: process.env.HOME,
    userId: typeof process.getuid === "function" ? process.getuid() : -1,
    certificatePath: LAB_CAPTURE_CERTIFICATE_PATH,
    entrypoint,
    hostname,
  });
  const certificatePem = await readFile(configuration.certificatePath, "utf8");
  const certificate = new X509Certificate(certificatePem);
  if (!certificate.ca || certificate.checkHost(configuration.hostname) !== configuration.hostname) {
    throw new Error("lab_capture_nss_certificate_invalid");
  }
  await runLabCaptureNssBootstrap(configuration, runCommand);
  await runSessionEntrypoint(configuration.entrypoint);
}

function runSessionEntrypoint(entrypoint) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [entrypoint], { stdio: "inherit" });
    const signals = new Map();
    for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) {
      const handler = () => child.kill(signal);
      signals.set(signal, handler);
      process.once(signal, handler);
    }
    child.once("error", (error) => {
      removeSignalHandlers(signals);
      reject(new Error("lab_capture_nss_session_start_failed", { cause: error }));
    });
    child.once("exit", (code) => {
      removeSignalHandlers(signals);
      process.exitCode = code ?? 1;
      resolve();
    });
  });
}

function removeSignalHandlers(signals) {
  for (const [signal, handler] of signals) process.removeListener(signal, handler);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  void main().catch((error) => {
    const code = error instanceof Error && /^lab_capture_nss_[a-z_]+$/u.test(error.message)
      ? error.message
      : "lab_capture_nss_bootstrap_failed";
    process.stderr.write(`${code}\n`);
    process.exitCode = 70;
  });
}
