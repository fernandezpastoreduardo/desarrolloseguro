import { execFile as execFileCallback } from "node:child_process";
import { chmod, lstat, mkdir, realpath, readdir, rmdir, unlink, writeFile } from "node:fs/promises";
import { basename, join, resolve } from "node:path";
import process from "node:process";
import { promisify } from "node:util";
import { createChromiumSmokeCertificatePlan } from "./chromium-smoke-v2/certificates.mjs";

const RUN_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
const TIMEOUT_MS = 15_000;
const MAX_BUFFER_BYTES = 16 * 1024;
const DEFAULT_TEMPORARY_ROOT = "/private/tmp";
const RUN_DIRECTORY_PREFIX = "public-audit-v2-";
const CERTIFICATE_FILES = new Set(["ca.key", "ca.pem", "ca.srl", "leaf.key", "leaf.pem", "leaf.csr", "leaf.ext"]);
const PREPARED_FILES = new Set(["ca.pem", "leaf.key", "leaf.pem"]);
const defaultExecFile = promisify(execFileCallback);
const defaultFileSystem = Object.freeze({ chmod, lstat, mkdir, realpath, readdir, rmdir, unlink, writeFile });

/** Creates run-scoped local certificate preparation and safe cleanup ports. */
export async function createLabExecutorV2SupportCertificates({
  temporaryRoot,
  fileSystem = defaultFileSystem,
  execFile = defaultExecFile,
  uid = process.getuid?.(),
  gid = process.getgid?.(),
} = {}) {
  const requestedRoot = temporaryRoot ?? DEFAULT_TEMPORARY_ROOT;
  validateDependencies({ resolvedRoot: requestedRoot, fileSystem, execFile, uid, gid });
  const canonicalTemporaryRoot = await fileSystem.realpath(requestedRoot).catch(() => undefined);
  if (!canonicalTemporaryRoot || canonicalTemporaryRoot !== requestedRoot || /[,\r\n:\\]/u.test(canonicalTemporaryRoot)) {
    fail("support_certificates_root_invalid");
  }
  validateDependencies({ resolvedRoot: canonicalTemporaryRoot, fileSystem, execFile, uid, gid });

  return Object.freeze({
    prepareCertificates: async (input) => prepareCertificates(input, { resolvedRoot: canonicalTemporaryRoot, fileSystem, execFile, uid, gid }),
    removeCertificates: async (input) => removeCertificates(input, { resolvedRoot: canonicalTemporaryRoot, fileSystem, uid, gid }),
    discardPreparedCertificates: async (input) => discardPreparedCertificates(input, { resolvedRoot: canonicalTemporaryRoot, fileSystem, uid, gid }),
  });
}

async function prepareCertificates(input, dependencies) {
  assertOperationInput(input, ["runId", "timeoutMs", "signal"]);
  const { runId, timeoutMs, signal } = input;
  if (!RUN_ID_PATTERN.test(runId) || timeoutMs !== TIMEOUT_MS || (signal !== undefined && !isAbortSignal(signal))) {
    fail("support_certificates_input_invalid");
  }
  throwIfAborted(signal);
  const paths = runPaths(dependencies.resolvedRoot, runId);
  let runCreated = false;
  let certificateCreated = false;
  try {
    await ensureRoot(paths.root, dependencies);
    await dependencies.fileSystem.mkdir(paths.run, { mode: 0o700 });
    runCreated = true;
    await assertOwnedDirectoryLocation(paths.run, dependencies);
    await dependencies.fileSystem.chmod(paths.run, 0o700);
    await assertOwnedDirectory(paths.run, dependencies);
    await dependencies.fileSystem.mkdir(paths.certificates, { mode: 0o700 });
    certificateCreated = true;
    await assertOwnedDirectoryLocation(paths.certificates, dependencies);
    await dependencies.fileSystem.chmod(paths.certificates, 0o700);
    await assertOwnedDirectory(paths.certificates, dependencies);
    throwIfAborted(signal);

    const plan = createChromiumSmokeCertificatePlan({
      runId,
      hostname: `scan-${runId}.example.net`,
      directory: paths.certificates,
    });
    await dependencies.fileSystem.writeFile(plan.files[0].path, plan.files[0].contents, { mode: 0o600, flag: "wx" });
    for (const step of plan.commands) {
      throwIfAborted(signal);
      const result = await dependencies.execFile(step.command, step.args, {
        shell: false,
        windowsHide: true,
        maxBuffer: MAX_BUFFER_BYTES,
        encoding: "utf8",
        timeout: timeoutMs,
        signal,
      });
      if (step.args.includes("-text")) verifySan(result?.stdout, plan.hostname);
      if (step.args[0] === "genpkey") {
        const keyPath = step.args[step.args.indexOf("-out") + 1];
        await dependencies.fileSystem.chmod(keyPath, 0o600);
      }
    }
    for (const entry of plan.chmod) await dependencies.fileSystem.chmod(entry.path, entry.mode);
    await removeTemporaryCertificateFiles(paths.certificates, dependencies, CERTIFICATE_FILES, PREPARED_FILES);
    await assertPreparedDirectory(paths.certificates, dependencies);
    return Object.freeze({
      certificateDirectory: paths.certificates,
      fixtureIdentity: Object.freeze({ uid: dependencies.uid, gid: dependencies.gid }),
    });
  } catch {
    if (certificateCreated) {
      try { await removeScopedDirectory(runId, paths.certificates, dependencies); }
      catch { /* Leave uncertain filesystem state for operator reconciliation. */ }
    } else if (runCreated) {
      try { await removeEmptyRunDirectory(runId, paths.run, dependencies); }
      catch { /* Leave uncertain filesystem state for operator reconciliation. */ }
    }
    fail("support_certificates_preparation_failed");
  }
}

async function removeCertificates(input, dependencies) {
  assertOperationInput(input, ["runId", "certificateDirectory", "timeoutMs"]);
  if (!RUN_ID_PATTERN.test(input.runId) || input.timeoutMs !== TIMEOUT_MS ||
      input.certificateDirectory !== runPaths(dependencies.resolvedRoot, input.runId).certificates) {
    fail("support_certificates_scope_invalid");
  }
  await removeScopedDirectory(input.runId, input.certificateDirectory, dependencies);
}

async function discardPreparedCertificates(input, dependencies) {
  assertOperationInput(input, ["runId", "candidateDirectory", "timeoutMs"]);
  if (!RUN_ID_PATTERN.test(input.runId) || input.timeoutMs !== TIMEOUT_MS ||
      input.candidateDirectory !== runPaths(dependencies.resolvedRoot, input.runId).certificates) {
    fail("support_certificates_scope_invalid");
  }
  await removeScopedDirectory(input.runId, input.candidateDirectory, dependencies);
}

async function removeScopedDirectory(runId, certificateDirectory, dependencies) {
  const paths = runPaths(dependencies.resolvedRoot, runId);
  if (certificateDirectory !== paths.certificates) fail("support_certificates_scope_invalid");
  try {
    if (!await maybeLstat(paths.root, dependencies.fileSystem)) return;
    await ensureRoot(paths.root, dependencies);
    if (!await maybeLstat(paths.run, dependencies.fileSystem)) return;
    await assertOwnedDirectory(paths.run, dependencies);
    if (!await maybeLstat(paths.certificates, dependencies.fileSystem)) {
      await removeEmptyRunDirectory(runId, paths.run, dependencies);
      return;
    }
    await assertOwnedDirectory(paths.certificates, dependencies);
    await removeTemporaryCertificateFiles(paths.certificates, dependencies, CERTIFICATE_FILES);
    await dependencies.fileSystem.rmdir(paths.certificates);
    await removeEmptyRunDirectory(runId, paths.run, dependencies);
  } catch {
    fail("support_certificates_cleanup_failed");
  }
}

async function removeEmptyRunDirectory(runId, runDirectory, dependencies) {
  const paths = runPaths(dependencies.resolvedRoot, runId);
  if (runDirectory !== paths.run) fail("support_certificates_scope_invalid");
  await assertOwnedDirectory(runDirectory, dependencies);
  const entries = await dependencies.fileSystem.readdir(runDirectory);
  if (entries.length !== 0) fail("support_certificates_directory_not_empty");
  await dependencies.fileSystem.rmdir(runDirectory);
}

async function removeTemporaryCertificateFiles(directory, dependencies, allowedNames, preservedNames = new Set()) {
  const entries = await dependencies.fileSystem.readdir(directory);
  if (entries.some((name) => !allowedNames.has(name))) fail("support_certificates_directory_invalid");
  const inspected = [];
  for (const name of entries) {
    const path = join(directory, name);
    const stats = await dependencies.fileSystem.lstat(path);
    if (!stats.isFile() || stats.isSymbolicLink() || stats.nlink !== 1 ||
        stats.uid !== dependencies.uid) {
      fail("support_certificates_file_invalid");
    }
    inspected.push(path);
  }
  for (const path of inspected) {
    if (!preservedNames.has(basename(path))) await dependencies.fileSystem.unlink(path);
  }
}

async function assertPreparedDirectory(directory, dependencies) {
  await assertOwnedDirectory(directory, dependencies);
  const entries = (await dependencies.fileSystem.readdir(directory)).sort();
  if (entries.length !== PREPARED_FILES.size || entries.some((entry) => !PREPARED_FILES.has(entry))) {
    fail("support_certificates_output_invalid");
  }
  const caCertificate = await dependencies.fileSystem.lstat(join(directory, "ca.pem"));
  const key = await dependencies.fileSystem.lstat(join(directory, "leaf.key"));
  const certificate = await dependencies.fileSystem.lstat(join(directory, "leaf.pem"));
  if (![caCertificate, key, certificate].every((stats) => stats.isFile() && !stats.isSymbolicLink() && stats.nlink === 1 &&
      stats.uid === dependencies.uid) ||
      (caCertificate.mode & 0o777) !== 0o444 || (key.mode & 0o777) !== 0o400 || (certificate.mode & 0o777) !== 0o444) {
    fail("support_certificates_output_invalid");
  }
}

async function ensureRoot(rootDirectory, dependencies) {
  const { fileSystem, uid } = dependencies;
  const rootStats = await fileSystem.lstat(rootDirectory);
  const rootMode = rootStats.mode & 0o777;
  const rootOwnedAndPrivate = rootStats.uid === uid && (rootMode & 0o022) === 0;
  const rootStickyWorldWritable = (rootStats.mode & 0o1000) !== 0 && (rootMode & 0o002) !== 0;
  if (!rootStats.isDirectory() || rootStats.isSymbolicLink() || await fileSystem.realpath(rootDirectory) !== rootDirectory ||
      (!rootOwnedAndPrivate && !rootStickyWorldWritable)) {
    fail("support_certificates_root_invalid");
  }
}

async function assertOwnedDirectory(directory, dependencies) {
  await assertOwnedDirectoryLocation(directory, dependencies);
  const stats = await dependencies.fileSystem.lstat(directory);
  if ((stats.mode & 0o777) !== 0o700) {
    fail("support_certificates_directory_invalid");
  }
}

async function assertOwnedDirectoryLocation(directory, dependencies) {
  const stats = await dependencies.fileSystem.lstat(directory);
  if (!stats.isDirectory() || stats.isSymbolicLink() || stats.uid !== dependencies.uid ||
      await dependencies.fileSystem.realpath(directory) !== directory) {
    fail("support_certificates_directory_invalid");
  }
}

function runPaths(rootDirectory, runId) {
  const run = join(rootDirectory, `${RUN_DIRECTORY_PREFIX}${runId}`);
  const certificates = join(run, "certificates");
  if (resolve(run) !== run || resolve(certificates) !== certificates || basename(run) !== `${RUN_DIRECTORY_PREFIX}${runId}`) {
    fail("support_certificates_scope_invalid");
  }
  return { root: rootDirectory, run, certificates };
}

function verifySan(output, hostname) {
  if (typeof output !== "string") fail("support_certificates_san_invalid");
  const extension = output.match(/X509v3 Subject Alternative Name:\s*([^\n]*(?:\n\s+[^\n]+)*)/u)?.[1] ?? "";
  const dnsNames = [...extension.matchAll(/DNS:([a-z0-9.-]+)/giu)].map((match) => match[1].toLowerCase());
  if (dnsNames.length !== 1 || dnsNames[0] !== hostname) fail("support_certificates_san_invalid");
}

function validateDependencies({ resolvedRoot, fileSystem, execFile, uid, gid }) {
  if (typeof resolvedRoot !== "string" || resolve(resolvedRoot) !== resolvedRoot ||
      !fileSystem || !["chmod", "lstat", "mkdir", "realpath", "readdir", "rmdir", "unlink", "writeFile"].every((key) => typeof fileSystem[key] === "function") ||
      typeof execFile !== "function" || !Number.isSafeInteger(uid) || uid < 1 || uid > 65534 ||
      !Number.isSafeInteger(gid) || gid < 1 || gid > 65534) {
    fail("support_certificates_input_invalid");
  }
}

async function maybeLstat(path, fileSystem) {
  try { return await fileSystem.lstat(path); }
  catch (error) {
    if (error?.code === "ENOENT") return undefined;
    throw error;
  }
}

function assertOperationInput(input, keys) {
  if (!isRecord(input) || Object.keys(input).sort().join("\0") !== [...keys].sort().join("\0")) {
    fail("support_certificates_input_invalid");
  }
}

function throwIfAborted(signal) {
  if (signal?.aborted) fail("support_certificates_aborted");
}

function isAbortSignal(value) {
  return isRecord(value) && typeof value.aborted === "boolean" && typeof value.addEventListener === "function" &&
    typeof value.removeEventListener === "function";
}

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function fail(code) {
  throw new Error(code);
}
