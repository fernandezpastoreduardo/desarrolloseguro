import { chmod, mkdir, writeFile } from "node:fs/promises";
import { execFile as execFileCallback } from "node:child_process";
import { promisify } from "node:util";

const OPENSSL = "/usr/bin/openssl";
const execFileDefault = promisify(execFileCallback);

function safeRunId(runId) {
  if (typeof runId !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu.test(runId)) {
    throw new TypeError("runId must be a UUID v4");
  }
  return runId.toLowerCase();
}

function safeHostname(hostname, runId) {
  const expected = `scan-${safeRunId(runId)}.example.net`;
  if (hostname !== expected) throw new TypeError("hostname must be the run-scoped synthetic host");
  return hostname;
}

export function createChromiumSmokeCertificatePlan({ runId, hostname, directory }) {
  const id = safeRunId(runId);
  const host = safeHostname(hostname, id);
  if (typeof directory !== "string" || !directory.startsWith("/") || directory.includes("\0")) {
    throw new TypeError("directory must be an absolute path");
  }
  const caPrivateKeyPath = `${directory}/ca.key`;
  const caCertificatePath = `${directory}/ca.pem`;
  const leafPrivateKeyPath = `${directory}/leaf.key`;
  const leafCertificatePath = `${directory}/leaf.pem`;
  const caExtensions = "basicConstraints=critical,CA:TRUE\nkeyUsage=critical,keyCertSign,cRLSign\nsubjectKeyIdentifier=hash\nauthorityKeyIdentifier=keyid:always,issuer\n";
  const leafExtensions = `basicConstraints=critical,CA:FALSE\nkeyUsage=critical,digitalSignature,keyEncipherment\nextendedKeyUsage=serverAuth\nsubjectAltName=DNS:${host}\nsubjectKeyIdentifier=hash\nauthorityKeyIdentifier=keyid,issuer\n`;
  const commands = [
    { command: OPENSSL, args: ["genpkey", "-algorithm", "RSA", "-pkeyopt", "rsa_keygen_bits:2048", "-out", caPrivateKeyPath] },
    { command: OPENSSL, args: ["req", "-x509", "-new", "-key", caPrivateKeyPath, "-out", caCertificatePath, "-days", "1", "-subj", `/CN=Public Audit LAB V2 ${id}`, "-addext", "basicConstraints=critical,CA:TRUE", "-addext", "keyUsage=critical,keyCertSign,cRLSign"] },
    { command: OPENSSL, args: ["genpkey", "-algorithm", "RSA", "-pkeyopt", "rsa_keygen_bits:2048", "-out", leafPrivateKeyPath] },
    { command: OPENSSL, args: ["req", "-new", "-key", leafPrivateKeyPath, "-out", `${directory}/leaf.csr`, "-subj", `/CN=${host}`] },
    { command: OPENSSL, args: ["x509", "-req", "-in", `${directory}/leaf.csr`, "-CA", caCertificatePath, "-CAkey", caPrivateKeyPath, "-CAcreateserial", "-out", leafCertificatePath, "-days", "1", "-extfile", `${directory}/leaf.ext`] },
    { command: OPENSSL, args: ["verify", "-CAfile", caCertificatePath, "-purpose", "sslserver", leafCertificatePath] },
    { command: OPENSSL, args: ["x509", "-in", leafCertificatePath, "-noout", "-text"] },
  ];
  return {
    runId: id,
    directory,
    hostname: host,
    caPrivateKeyPath,
    caCertificatePath,
    leafPrivateKeyPath,
    leafCertificatePath,
    caExtensions,
    leafExtensions,
    files: [{ path: `${directory}/leaf.ext`, contents: leafExtensions, mode: 0o600 }],
    commands,
    serverPurpose: "sslserver",
    validation: ["ca_chain", "leaf_chain", "server_purpose", "subject_alt_name"],
    privateKeyFileMode: 0o600,
    chmod: [
      { path: caPrivateKeyPath, mode: 0o600 },
      { path: caCertificatePath, mode: 0o444 },
      { path: leafPrivateKeyPath, mode: 0o400 },
      { path: leafCertificatePath, mode: 0o444 },
    ],
    umask: 0o077,
  };
}

export async function applyChromiumSmokeCertificatePlan(plan, dependencies = {}, { directoryAlreadyCreated = false } = {}) {
  const fileSystem = {
    mkdir: dependencies.mkdir ?? mkdir,
    writeFile: dependencies.writeFile ?? writeFile,
    chmod: dependencies.chmod ?? chmod,
  };
  const execute = dependencies.execFile ?? execFileDefault;
  if (!directoryAlreadyCreated) await fileSystem.mkdir(plan.directory, { recursive: false, mode: 0o700 });
  for (const file of plan.files) await fileSystem.writeFile(file.path, file.contents, { mode: file.mode, flag: "wx" });
  try {
    for (const step of plan.commands) {
      const result = await execute(step.command, step.args, { shell: false, windowsHide: true, maxBuffer: 16384, encoding: "utf8" });
      if (step.args.includes("-text")) {
        const output = typeof result?.stdout === "string" ? result.stdout : "";
        const san = output.match(/X509v3 Subject Alternative Name:\s*([^\n]*(?:\n\s+[^\n]+)*)/u)?.[1] ?? "";
        const names = [...san.matchAll(/DNS:([a-z0-9.-]+)/giu)].map((match) => match[1].toLowerCase());
        if (names.length !== 1 || names[0] !== plan.hostname) throw new Error("chromium_smoke_certificate_san_invalid");
      }
    }
    for (const entry of plan.chmod) await fileSystem.chmod(entry.path, entry.mode);
  } catch {
    throw new Error("chromium_smoke_certificate_preparation_failed");
  }
  return { validated: true };
}
