import assert from "node:assert/strict";
import test from "node:test";
import { chmod, lstat, mkdtemp, mkdir, readFile, readdir, realpath, rename, rm, rmdir, symlink, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import process from "node:process";
import { createLabExecutorV2SupportCertificates } from "./lab-executor-v2-support-certificates.mjs";

const RUN_ID = "7f2e9120-4b6f-4f92-9b25-2b0a1cb4a8f1";
const HOSTNAME = `scan-${RUN_ID}.example.net`;
const TIMEOUT_MS = 15_000;
const UID = process.getuid();
const GID = process.getgid();

async function setup(overrides = {}) {
  const testRoot = await mkdtemp(join(await realpath(tmpdir()), "public-audit-v2-certificates-test-"));
  const events = [];
  const execFile = async (command, args, options) => {
    events.push({ command, args: [...args], options: { ...options } });
    const output = args[args.indexOf("-out") + 1];
    if (args[0] === "genpkey" || args[0] === "req" || args.includes("-req")) {
      await writeFile(output, `material for ${args[0]}`);
      if (args.includes("-CAcreateserial")) await writeFile(join(dirname(output), "ca.srl"), "01\n");
    }
    if (args.includes("-text")) {
      return { stdout: `X509v3 Subject Alternative Name:\n    DNS:${overrides.san ?? HOSTNAME}\n` };
    }
    return { stdout: args[0] === "verify" ? "leaf.pem: OK\n" : "" };
  };
  const port = await createLabExecutorV2SupportCertificates({
    temporaryRoot: testRoot,
    fileSystem: { chmod, lstat, mkdir, realpath, readdir, rmdir, unlink, writeFile },
    execFile: overrides.execFile ?? execFile,
    uid: UID,
    gid: GID,
  });
  return { testRoot, events, port, ...runPaths(testRoot, RUN_ID) };
}

function runPaths(root, runId) {
  const run = join(root, `public-audit-v2-${runId}`);
  return { run, certificates: join(run, "certificates") };
}

async function dispose(testRoot) {
  await rm(testRoot, { recursive: true, force: true });
}

test("retains the validated public CA and synthetic leaf with restrictive modes", async () => {
  const state = await setup();
  try {
    const prepared = await state.port.prepareCertificates({ runId: RUN_ID, timeoutMs: TIMEOUT_MS, signal: undefined });
    assert.deepEqual(prepared, {
      certificateDirectory: state.certificates,
      fixtureIdentity: { uid: UID, gid: GID },
    });
    assert.deepEqual((await readdir(state.certificates)).sort(), ["ca.pem", "leaf.key", "leaf.pem"]);
    const caCertificate = await lstat(join(state.certificates, "ca.pem"));
    const key = await lstat(join(state.certificates, "leaf.key"));
    const certificate = await lstat(join(state.certificates, "leaf.pem"));
    assert.equal(caCertificate.mode & 0o777, 0o444);
    assert.equal(key.mode & 0o777, 0o400);
    assert.equal(certificate.mode & 0o777, 0o444);
    assert.equal(caCertificate.uid, UID);
    assert.equal(key.uid, UID);
    assert.equal(certificate.uid, UID);
    assert.equal(await readFile(join(state.certificates, "ca.pem"), "utf8"), "material for req");
    assert.equal(await readFile(join(state.certificates, "leaf.pem"), "utf8"), "material for x509");
    assert.equal(state.events.length, 7);
    assert.deepEqual(state.events.map(({ args }) => args[0]), ["genpkey", "req", "genpkey", "req", "x509", "verify", "x509"]);
    for (const { command, options } of state.events) {
      assert.equal(command, "/usr/bin/openssl");
      assert.equal(options.shell, false);
      assert.equal(options.timeout, TIMEOUT_MS);
      assert.equal(options.maxBuffer, 16 * 1024);
      assert.equal(options.encoding, "utf8");
      assert.equal(Object.hasOwn(options, "signal"), true);
    }
    const leafPlanCommand = state.events.find(({ args }) => args.includes("-extfile"));
    assert.ok(leafPlanCommand.args.includes(join(state.certificates, "leaf.ext")));
    assert.ok(state.events.some(({ args }) => args[0] === "verify" && args.includes("sslserver")));
    assert.equal(state.events.at(-1).args.at(-1), "-text");
  } finally {
    await dispose(state.testRoot);
  }
});

test("removes a prepared run only after checking exact scope and regular owned certificate files", async () => {
  const state = await setup();
  try {
    await state.port.prepareCertificates({ runId: RUN_ID, timeoutMs: TIMEOUT_MS, signal: undefined });
    await state.port.removeCertificates({ runId: RUN_ID, certificateDirectory: state.certificates, timeoutMs: TIMEOUT_MS });
    await assert.rejects(lstat(state.run), { code: "ENOENT" });
    assert.equal(await readdir(state.testRoot).then((entries) => entries.includes("desarrolloseguro-public-audit-lab-v2")), false);
  } finally {
    await dispose(state.testRoot);
  }
});

test("discard uses only the malformed envelope candidate path and rejects paths outside its run", async () => {
  const state = await setup();
  try {
    await state.port.prepareCertificates({ runId: RUN_ID, timeoutMs: TIMEOUT_MS, signal: undefined });
    await assert.rejects(state.port.discardPreparedCertificates({ runId: RUN_ID, candidateDirectory: "/etc", timeoutMs: TIMEOUT_MS }), {
      message: "support_certificates_scope_invalid",
    });
    await state.port.discardPreparedCertificates({ runId: RUN_ID, candidateDirectory: state.certificates, timeoutMs: TIMEOUT_MS });
    await assert.rejects(lstat(state.certificates), { code: "ENOENT" });
  } finally {
    await dispose(state.testRoot);
  }
});

test("does not follow a symlinked run directory or touch its target", async () => {
  const state = await setup();
  const outside = join(state.testRoot, "outside");
  try {
    await state.port.prepareCertificates({ runId: RUN_ID, timeoutMs: TIMEOUT_MS, signal: undefined });
    await mkdir(outside, { mode: 0o700 });
    const outsideFile = join(outside, "keep.txt");
    await writeFile(outsideFile, "keep");
    const savedRun = join(state.testRoot, "saved-run");
    await rename(state.run, savedRun);
    await symlink(outside, state.run);
    await assert.rejects(state.port.discardPreparedCertificates({ runId: RUN_ID, candidateDirectory: state.certificates, timeoutMs: TIMEOUT_MS }), {
      message: "support_certificates_cleanup_failed",
    });
    assert.equal(await readFile(outsideFile, "utf8"), "keep");
  } finally {
    await dispose(state.testRoot);
  }
});

test("refuses extra files and symlink certificate members without following or deleting their targets", async () => {
  const state = await setup();
  const outside = join(state.testRoot, "outside-key");
  try {
    await state.port.prepareCertificates({ runId: RUN_ID, timeoutMs: TIMEOUT_MS, signal: undefined });
    await writeFile(outside, "keep secret");
    await unlink(join(state.certificates, "leaf.key"));
    await symlink(outside, join(state.certificates, "leaf.key"));
    await assert.rejects(state.port.removeCertificates({ runId: RUN_ID, certificateDirectory: state.certificates, timeoutMs: TIMEOUT_MS }), {
      message: "support_certificates_cleanup_failed",
    });
    assert.equal(await readFile(outside, "utf8"), "keep secret");
    assert.equal((await lstat(join(state.certificates, "leaf.key"))).isSymbolicLink(), true);
  } finally {
    await dispose(state.testRoot);
  }
});

test("sanitizes OpenSSL errors, cleans its run directory, and rejects an unexpected SAN", async () => {
  const failing = await setup({ execFile: async () => { throw new Error("private key path /secret/raw"); } });
  try {
    await assert.rejects(failing.port.prepareCertificates({ runId: RUN_ID, timeoutMs: TIMEOUT_MS, signal: undefined }), {
      message: "support_certificates_preparation_failed",
    });
    assert.equal(await readdir(failing.testRoot).then((entries) => entries.length), 0);
  } finally {
    await dispose(failing.testRoot);
  }

  const wrongSan = await setup({ san: `other-${HOSTNAME}` });
  try {
    await assert.rejects(wrongSan.port.prepareCertificates({ runId: RUN_ID, timeoutMs: TIMEOUT_MS, signal: undefined }), {
      message: "support_certificates_preparation_failed",
    });
    assert.equal(await readdir(wrongSan.testRoot).then((entries) => entries.length), 0);
  } finally {
    await dispose(wrongSan.testRoot);
  }
});

test("rejects malformed run IDs, wrong timeouts, noncanonical roots, and reused run IDs before creating files", async () => {
  const state = await setup();
  try {
    await assert.rejects(state.port.prepareCertificates({ runId: "../outside", timeoutMs: TIMEOUT_MS, signal: undefined }), {
      message: "support_certificates_input_invalid",
    });
    await assert.rejects(state.port.prepareCertificates({ runId: RUN_ID, timeoutMs: TIMEOUT_MS + 1, signal: undefined }), {
      message: "support_certificates_input_invalid",
    });
    const prepared = await state.port.prepareCertificates({ runId: RUN_ID, timeoutMs: TIMEOUT_MS, signal: undefined });
    await assert.rejects(state.port.prepareCertificates({ runId: RUN_ID, timeoutMs: TIMEOUT_MS, signal: undefined }), {
      message: "support_certificates_preparation_failed",
    });
    assert.equal(prepared.certificateDirectory, resolve(state.certificates));
    assert.deepEqual((await readdir(state.certificates)).sort(), ["ca.pem", "leaf.key", "leaf.pem"]);
  } finally {
    await dispose(state.testRoot);
  }
});

test("rejects malformed filesystem and OpenSSL dependencies with a stable code before probing paths", async () => {
  await assert.rejects(createLabExecutorV2SupportCertificates({ fileSystem: {} }), {
    message: "support_certificates_input_invalid",
  });
  await assert.rejects(createLabExecutorV2SupportCertificates({ execFile: null }), {
    message: "support_certificates_input_invalid",
  });
});
