import { X509Certificate } from "node:crypto";
import { isIPv4 } from "node:net";
import { lstat, readFile } from "node:fs/promises";
import { isAbsolute } from "node:path";
import process from "node:process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { PRIVACY_BROWSER_BUDGET } from "@desarrolloseguro/core";
import { createPrivacyEgressProxy } from "../../dist/privacy-egress-proxy.js";
import { createPublicAuditCaptureProxyDnsCollectorV1 } from "../../dist/public-audit-capture-proxy-dns-collector-v1.js";
import { startPublicAuditCaptureProxyDnsControlServerV1 } from "../../dist/public-audit-capture-proxy-dns-control-server-v1.js";
import { PUBLIC_AUDIT_CAPTURE_PROXY_DNS_CONTROL_MAX_ATTEMPTS_V1 } from "../../dist/public-audit-capture-proxy-dns-control-protocol-v1.js";
import { createLabEgressAdapters } from "./egress-adapters.mjs";

const RUN_ID_PATTERN = /^[a-z0-9](?:[a-z0-9-]{0,46}[a-z0-9])?$/iu;
const MAX_CERTIFICATE_BYTES = 64 * 1024;
const DEFAULT_PROXY_PORT = 3_128;
const DEFAULT_HTTPS_PORT = 8_443;
const DEFAULT_HTTP_PORT = 8_080;
const PUBLIC_DNS_ENABLED_ENV = "DS_PUBLIC_AUDIT_CAPTURE_DNS_ENABLED";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;
const SAFE_CONFIGURATION_ERRORS = new Set([
  "lab_run_id_invalid",
  "lab_hostname_mismatch",
  "lab_fixture_alias_mismatch",
  "lab_fixture_certificate_path_invalid",
  "lab_fixture_certificate_invalid",
  "lab_fixture_certificate_hostname_mismatch",
  "lab_port_invalid",
  "lab_ports_conflict",
  "lab_byte_limit_invalid",
  "lab_egress_hostname_invalid",
  "lab_fixture_host_invalid",
  "lab_fixture_address_invalid",
  "lab_fixture_port_invalid",
  "lab_fixture_certificate_required",
  "privacy_proxy_public_capture_config_invalid",
]);

/** Reads and validates only the run-scoped, test-only privacy proxy configuration. */
export async function resolveLabPrivacyEgressConfiguration(environment = process.env) {
  const runId = readRunId(environment.DS_LAB_RUN_ID);
  const hostname = readHostname(environment.DS_LAB_HOSTNAME, runId);
  const fixtureAlias = readFixtureAlias(environment.DS_LAB_FIXTURE_ALIAS, runId);
  const fixtureAddress = readFixtureAddress(environment.DS_LAB_FIXTURE_ADDRESS);
  const proxyPort = readPort(environment.DS_LAB_PRIVACY_PROXY_PORT, DEFAULT_PROXY_PORT);
  const httpsPort = readPort(environment.DS_LAB_FIXTURE_HTTPS_PORT, DEFAULT_HTTPS_PORT);
  const httpPort = readPort(environment.DS_LAB_FIXTURE_HTTP_PORT, DEFAULT_HTTP_PORT);
  if (new Set([proxyPort, httpsPort, httpPort]).size !== 3) {
    throw new Error("lab_ports_conflict");
  }
  const maxReceivedBytes = readByteLimit(
    environment.DS_LAB_PRIVACY_MAX_RECEIVED_BYTES ?? environment.DS_PRIVACY_MAX_RECEIVED_BYTES,
  );
  const certificatePem = await readFixtureCertificate(environment.DS_LAB_FIXTURE_CA_FILE, hostname);
  const publicDnsConfiguration = readPublicDnsConfiguration(environment);

  return Object.freeze({
    runId,
    hostname,
    fixtureAlias,
    fixtureAddress,
    proxyPort,
    httpsPort,
    httpPort,
    maxReceivedBytes,
    certificatePem,
    publicDnsConfiguration,
  });
}

/** Creates the real privacy proxy with lab-only, exact-host fixture adapters. */
export async function createLabPrivacyEgress(environment = process.env, dependencies = {}) {
  const configuration = await resolveLabPrivacyEgressConfiguration(environment);
  const dnsCollector = configuration.publicDnsConfiguration
    ? (dependencies.createDnsCollector ?? createPublicAuditCaptureProxyDnsCollectorV1)(configuration.publicDnsConfiguration)
    : undefined;
  const adapters = createLabEgressAdapters({
    hostname: configuration.hostname,
    fixtureHost: configuration.fixtureAlias,
    fixtureAddress: configuration.fixtureAddress,
    httpsPort: configuration.httpsPort,
    httpPort: configuration.httpPort,
    certificatePem: configuration.certificatePem,
  });
  const createProxy = dependencies.createProxy ?? createPrivacyEgressProxy;
  const proxy = createProxy({
    host: "0.0.0.0",
    port: configuration.proxyPort,
    maxReceivedBytes: configuration.maxReceivedBytes,
    maxConnections: 32,
    lookup: adapters.lookup,
    connectPinned: adapters.connectPinned,
    ...(dnsCollector ? { dnsObserver: dnsCollector } : {}),
  });
  return { configuration, adapters, proxy, dnsCollector };
}

export async function startLabPrivacyEgress(environment = process.env, dependencies = {}) {
  const { configuration, proxy, dnsCollector } = await createLabPrivacyEgress(environment, dependencies);
  const startControlServer = dependencies.startControlServer ?? startPublicAuditCaptureProxyDnsControlServerV1;
  const writeStdout = dependencies.writeStdout ?? ((line) => process.stdout.write(line));
  let controlServer;
  let address;
  try {
    if (dnsCollector) {
      controlServer = await startControlServer({
        setContext: (request) => { dnsCollector.setContext(request); },
        readFacts: (request) => dnsCollector.readFacts(request),
      });
    }
    address = await proxy.listen();
  } catch (error) {
    try { await proxy.close(); } catch { /* Preserve startup failure. */ }
    try { await controlServer?.close(); } catch { /* Preserve startup failure. */ }
    throw error;
  }
  writeStdout(`${JSON.stringify({
    event: "privacy_proxy_ready",
    runId: configuration.runId,
    hostname: configuration.hostname,
    port: address.port,
  })}\n`);

  let closePromise;
  const close = async () => {
    closePromise ??= (async () => {
      let failed = false;
      try { await proxy.close(); } catch { failed = true; }
      try { await controlServer?.close(); } catch { failed = true; }
      if (failed) throw new Error("lab_privacy_proxy_shutdown_failed");
      writeStdout(`${JSON.stringify({
        event: "privacy_proxy_stats",
        runId: configuration.runId,
        ...proxy.stats(),
      })}\n`);
    })();
    await closePromise;
  };
  process.once("SIGTERM", () => { void close().catch(writeSafeShutdownFailure); });
  process.once("SIGINT", () => { void close().catch(writeSafeShutdownFailure); });
  return { configuration, proxy, close };
}

function readPublicDnsConfiguration(environment) {
  const enabled = environment[PUBLIC_DNS_ENABLED_ENV];
  if (enabled === undefined || enabled === "0") return undefined;
  if (enabled !== "1") throw new Error("privacy_proxy_public_capture_config_invalid");

  const analysisId = environment.DS_PUBLIC_AUDIT_CAPTURE_DNS_ANALYSIS_ID;
  const runId = environment.DS_PUBLIC_AUDIT_CAPTURE_DNS_RUN_ID;
  const requestId = environment.DS_PUBLIC_AUDIT_CAPTURE_DNS_REQUEST_ID;
  const branch = environment.DS_PUBLIC_AUDIT_CAPTURE_DNS_BRANCH;
  const maxAttempts = readDnsAttemptLimit(environment.DS_PUBLIC_AUDIT_CAPTURE_DNS_MAX_ATTEMPTS);
  if (!analysisId || !runId || !requestId || !UUID.test(analysisId) || !UUID.test(runId) || !UUID.test(requestId) ||
      analysisId === runId || analysisId === requestId || runId === requestId ||
      branch !== "reject" && branch !== "accept_withdraw") {
    throw new Error("privacy_proxy_public_capture_config_invalid");
  }
  return Object.freeze({ analysisId, runId, requestId, branch, maxAttempts });
}

function readDnsAttemptLimit(value) {
  if (typeof value !== "string" || !/^[1-9]\d*$/u.test(value)) {
    throw new Error("privacy_proxy_public_capture_config_invalid");
  }
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > PUBLIC_AUDIT_CAPTURE_PROXY_DNS_CONTROL_MAX_ATTEMPTS_V1) {
    throw new Error("privacy_proxy_public_capture_config_invalid");
  }
  return parsed;
}

function readRunId(value) {
  if (typeof value !== "string" || !RUN_ID_PATTERN.test(value)) {
    throw new Error("lab_run_id_invalid");
  }
  return value.toLowerCase();
}

function readHostname(value, runId) {
  const expected = `scan-${runId}.example.net`;
  if (typeof value !== "string" || value.toLowerCase().replace(/\.$/u, "") !== expected) {
    throw new Error("lab_hostname_mismatch");
  }
  return expected;
}

function readFixtureAlias(value, runId) {
  const expected = `public-audit-fixture-${runId}`;
  if (typeof value !== "string" || value.toLowerCase() !== expected) {
    throw new Error("lab_fixture_alias_mismatch");
  }
  return expected;
}

function readFixtureAddress(value) {
  if (typeof value !== "string" || !isIPv4(value)) throw new Error("lab_fixture_address_invalid");
  const [first, second] = value.split(".").map(Number);
  if (first !== 10 && !(first === 172 && second >= 16 && second <= 31) && !(first === 192 && second === 168)) {
    throw new Error("lab_fixture_address_invalid");
  }
  return value;
}

function readPort(value, fallback) {
  const port = value === undefined ? fallback : Number(value);
  if (!Number.isSafeInteger(port) || port < 1_024 || port > 65_535) {
    throw new Error("lab_port_invalid");
  }
  return port;
}

function readByteLimit(value) {
  const maxReceivedBytes = value === undefined
    ? PRIVACY_BROWSER_BUDGET.receivedBytes
    : Number(value);
  if (
    !Number.isSafeInteger(maxReceivedBytes) ||
    maxReceivedBytes < 1 ||
    maxReceivedBytes > PRIVACY_BROWSER_BUDGET.receivedBytes
  ) {
    throw new Error("lab_byte_limit_invalid");
  }
  return maxReceivedBytes;
}

async function readFixtureCertificate(path, hostname) {
  if (typeof path !== "string" || !isAbsolute(path)) {
    throw new Error("lab_fixture_certificate_path_invalid");
  }
  let metadata;
  try {
    metadata = await lstat(path);
  } catch {
    throw new Error("lab_fixture_certificate_path_invalid");
  }
  if (!metadata.isFile() || metadata.size < 32 || metadata.size > MAX_CERTIFICATE_BYTES) {
    throw new Error("lab_fixture_certificate_path_invalid");
  }

  let certificatePem;
  try {
    certificatePem = await readFile(path, "utf8");
    const certificate = new X509Certificate(certificatePem);
    if (certificate.checkHost(hostname) !== hostname) {
      throw new Error("lab_fixture_certificate_hostname_mismatch");
    }
  } catch (error) {
    if (error instanceof Error && error.message === "lab_fixture_certificate_hostname_mismatch") throw error;
    throw new Error("lab_fixture_certificate_invalid", { cause: error });
  }
  return certificatePem;
}

function writeSafeShutdownFailure() {
  process.stderr.write("lab_privacy_proxy_shutdown_failed\n");
}

function isMainModule() {
  const entrypoint = process.argv[1];
  return typeof entrypoint === "string" &&
    pathToFileURL(entrypoint).href === import.meta.url;
}

if (isMainModule()) {
  startLabPrivacyEgress().catch((error) => {
    const code = error instanceof Error && SAFE_CONFIGURATION_ERRORS.has(error.message)
      ? error.message
      : "lab_privacy_proxy_start_failed";
    process.stderr.write(`${code}\n`);
    process.exitCode = 1;
  });
}

export const LAB_PRIVACY_EGRESS_ENTRYPOINT_PATH = fileURLToPath(import.meta.url);
