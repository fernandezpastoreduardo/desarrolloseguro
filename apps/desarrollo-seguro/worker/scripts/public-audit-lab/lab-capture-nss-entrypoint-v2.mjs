#!/usr/bin/env node
import { spawn as spawnDefault, spawnSync } from "node:child_process";
import { Buffer } from "node:buffer";
import { X509Certificate } from "node:crypto";
import { mkdir, readFile } from "node:fs/promises";
import process from "node:process";
import { pathToFileURL } from "node:url";

export const LAB_CAPTURE_EXECUTOR_V2_CERTIFICATE_PATH = "/run/public-audit-lab/fixture-ca.pem";
export const LAB_CAPTURE_EXECUTOR_V2_ENTRYPOINT =
  "apps/desarrollo-seguro/worker/dist/public-audit-capture-session-executor-entrypoint-v2.js";
export const LAB_CAPTURE_EXECUTOR_V2_NSS_NICKNAME = "development-seguro-lab-executor-v2-ca";
const RUN_ID_PATTERN = /^[a-z0-9](?:[a-z0-9-]{0,46}[a-z0-9])?$/u;
const HOSTNAME_PATTERN = /^scan-[a-z0-9](?:[a-z0-9-]{0,46}[a-z0-9])?\.example\.net$/u;
const CERTUTIL = "/usr/bin/certutil";
const CHILD_PATH = "/usr/bin:/bin";

/** Resolves the exact V2 binary and private per-run NSS home accepted by this wrapper. */
export function resolveLabCaptureNssV2Configuration(input) {
  if (!input || input.userId !== 1001 || typeof input.runId !== "string" || !RUN_ID_PATTERN.test(input.runId) ||
      input.certificatePath !== LAB_CAPTURE_EXECUTOR_V2_CERTIFICATE_PATH ||
      input.entrypoint !== LAB_CAPTURE_EXECUTOR_V2_ENTRYPOINT ||
      typeof input.hostname !== "string" || !HOSTNAME_PATTERN.test(input.hostname) ||
      input.hostname !== `scan-${input.runId}.example.net`) {
    throw new Error("lab_capture_executor_v2_environment_invalid");
  }
  const home = `/tmp/ds-public-audit-executor-v2-${input.runId}`;
  return Object.freeze({
    runId: input.runId,
    userId: input.userId,
    certificatePath: input.certificatePath,
    entrypoint: input.entrypoint,
    hostname: input.hostname,
    home,
    databaseDirectory: `${home}/.local/share/pki/nssdb`,
    certificateNickname: LAB_CAPTURE_EXECUTOR_V2_NSS_NICKNAME,
  });
}

/** Trusts only the execution CA in Chromium's NSS profile and verifies the imported certificate. */
export function createLabCaptureNssV2Commands(configuration) {
  const database = `sql:${configuration.databaseDirectory}`;
  return [
    ["-N", "-d", database, "--empty-password"],
    ["-A", "-d", database, "-t", "C,,", "-n", configuration.certificateNickname,
      "-i", configuration.certificatePath],
    ["-V", "-d", database, "-u", "L", "-n", configuration.certificateNickname],
  ];
}

export async function runLabCaptureNssV2Bootstrap(configuration, dependencies = {}) {
  const ensureDirectory = dependencies.ensureDirectory ?? mkdir;
  const runCommand = dependencies.runCommand ?? runCertutil;
  try {
    await ensureDirectory(configuration.home, { recursive: false, mode: 0o700 });
    await ensureDirectory(configuration.databaseDirectory, { recursive: true, mode: 0o700 });
    for (const args of createLabCaptureNssV2Commands(configuration)) await runCommand(CERTUTIL, args);
  } catch {
    throw new Error("lab_capture_executor_v2_nss_failed");
  }
}

/** Runs the compiled V2 child with binary stdio and an environment that contains no inherited secrets. */
export function runLabCaptureNssV2Session(configuration, dependencies = {}) {
  const spawnChild = dependencies.spawnChild ?? spawnDefault;
  const execPath = dependencies.execPath ?? process.execPath;
  const processObject = dependencies.processObject ?? process;
  return new Promise((resolve, reject) => {
    let child;
    try {
      child = spawnChild(execPath, [configuration.entrypoint], {
        cwd: "/workspace",
        stdio: "inherit",
        shell: false,
        env: {
          PATH: CHILD_PATH,
          HOME: configuration.home,
          NSS_DB: configuration.databaseDirectory,
          PLAYWRIGHT_BROWSERS_PATH: "/ms-playwright",
        },
      });
    } catch {
      reject(new Error("lab_capture_executor_v2_entrypoint_start_failed"));
      return;
    }
    if (!child || typeof child.once !== "function" || typeof child.kill !== "function") {
      reject(new Error("lab_capture_executor_v2_entrypoint_start_failed"));
      return;
    }
    const signals = new Map();
    for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) {
      const handler = () => child.kill(signal);
      signals.set(signal, handler);
      processObject.once(signal, handler);
    }
    const cleanup = () => {
      for (const [signal, handler] of signals) processObject.removeListener(signal, handler);
    };
    child.once("error", () => {
      cleanup();
      reject(new Error("lab_capture_executor_v2_entrypoint_start_failed"));
    });
    child.once("exit", (code) => {
      cleanup();
      resolve(Number.isInteger(code) && code >= 0 ? code : 1);
    });
  });
}

/** Validates the run CA, prepares its NSS DB, then starts the exact V2 executor. */
export async function runLabCaptureNssV2Entrypoint(input, dependencies = {}) {
  let configuration;
  try {
    const userId = dependencies.userId?.() ?? (typeof process.getuid === "function" ? process.getuid() : -1);
    configuration = resolveLabCaptureNssV2Configuration({
      runId: input.runId,
      userId,
      certificatePath: input.certificatePath ?? LAB_CAPTURE_EXECUTOR_V2_CERTIFICATE_PATH,
      entrypoint: input.entrypoint,
      hostname: input.hostname,
    });
  } catch {
    throw new Error("lab_capture_executor_v2_environment_invalid");
  }
  let certificateBytes;
  try {
    certificateBytes = await (dependencies.readCertificate ?? readFile)(configuration.certificatePath);
    const validCa = dependencies.isCaCertificate
      ? dependencies.isCaCertificate(certificateBytes)
      : new X509Certificate(certificateBytes).ca;
    if (!validCa) throw new Error("certificate_invalid");
  } catch {
    wipe(certificateBytes);
    throw new Error("lab_capture_executor_v2_certificate_invalid");
  }
  wipe(certificateBytes);
  await runLabCaptureNssV2Bootstrap(configuration, dependencies);
  return (dependencies.runSession ?? runLabCaptureNssV2Session)(configuration, dependencies.sessionDependencies ?? {});
}

async function runCertutil(binary, args) {
  const result = spawnSync(binary, args, { stdio: "ignore", shell: false, windowsHide: true });
  if (result.error || result.status !== 0) throw new Error("certutil_failed");
}

function wipe(value) {
  if (Buffer.isBuffer(value) || value instanceof Uint8Array) value.fill(0);
}

async function main() {
  const exitCode = await runLabCaptureNssV2Entrypoint({
    runId: process.env.DS_LAB_RUN_ID,
    certificatePath: LAB_CAPTURE_EXECUTOR_V2_CERTIFICATE_PATH,
    entrypoint: process.argv[2],
    hostname: process.env.DS_LAB_CAPTURE_HOSTNAME,
  });
  process.exitCode = exitCode;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  void main().catch((error) => {
    const code = error instanceof Error && /^lab_capture_executor_v2_[a-z_]+$/u.test(error.message)
      ? error.message
      : "lab_capture_executor_v2_nss_failed";
    process.stderr.write(`${code}\n`);
    process.exitCode = 70;
  });
}
