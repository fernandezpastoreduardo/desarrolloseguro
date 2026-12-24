import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { connect, createServer, type DetailedPeerCertificate, type Server } from "node:tls";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { summarizeTlsPeerCertificateChainV1 } from "./transport-v1-certificate-forensics.js";

/*
 * Synthetic certificates are generated here with the openssl CLI in a temporary directory and served on
 * 127.0.0.1 only. No external host is contacted. A missing openssl must fail the suite, not be skipped.
 */
const SERVER_NAME = "sitio.example";
const OTHER_NAME = "otro.example";
const workdir = mkdtempSync(join(tmpdir(), "tls-e-"));

function openssl(args: string[], cwd = workdir): string {
  return execFileSync("openssl", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
}

function fingerprintOf(certPath: string): string {
  const line = openssl(["x509", "-noout", "-fingerprint", "-sha256", "-in", certPath]).trim();
  return line.replace(/^sha256 Fingerprint=/u, "");
}

type Fixture = { certPem: string; keyPem: string; chainPem: string; fingerprint: string };

let caPem = "";
let valid: Fixture;
let expired: Fixture;
let mismatch: Fixture;
let selfSigned: Fixture;

function leafFixture(certPath: string, keyPath: string, caPaths?: { cert: string }): Fixture {
  const certPem = readFileSync(certPath, "utf8");
  const keyPem = readFileSync(keyPath, "utf8");
  const chainPem = caPaths ? `${certPem}${readFileSync(caPaths.cert, "utf8")}` : certPem;
  return { certPem, keyPem, chainPem, fingerprint: fingerprintOf(certPath) };
}

beforeAll(() => {
  mkdirSync(join(workdir, "newcerts"));
  writeFileSync(join(workdir, "index.txt"), "");
  writeFileSync(join(workdir, "serial"), "1000\n");
  writeFileSync(join(workdir, "ca.cnf"), [
    "[ca]", "default_ca = CA_default", "[CA_default]",
    `dir = ${workdir}`, `database = ${join(workdir, "index.txt")}`, `new_certs_dir = ${join(workdir, "newcerts")}`,
    `certificate = ${join(workdir, "ca.pem")}`, `private_key = ${join(workdir, "ca.key")}`,
    `serial = ${join(workdir, "serial")}`, "default_md = sha256", "policy = policy_any", "copy_extensions = copy",
    "unique_subject = no", "x509_extensions = usr_cert", "[policy_any]", "commonName = supplied",
    "[usr_cert]", "basicConstraints = CA:FALSE", "keyUsage = digitalSignature", "extendedKeyUsage = serverAuth",
  ].join("\n"));
  openssl([
    "req", "-x509", "-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:prime256v1", "-nodes",
    "-keyout", join(workdir, "ca.key"), "-out", join(workdir, "ca.pem"), "-days", "3650", "-subj", "/CN=Autoridad de prueba",
    "-addext", "basicConstraints=critical,CA:TRUE", "-addext", "keyUsage=critical,keyCertSign,cRLSign",
  ]);
  caPem = readFileSync(join(workdir, "ca.pem"), "utf8");

  const issue = (name: string, san: string, startdate: string, enddate: string) => {
    openssl([
      "req", "-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:prime256v1", "-nodes", "-keyout", join(workdir, `${name}.key`),
      "-out", join(workdir, `${name}.csr`), "-subj", `/CN=${san}`, "-addext", `subjectAltName=DNS:${san}`,
    ]);
    openssl([
      "ca", "-batch", "-config", join(workdir, "ca.cnf"), "-in", join(workdir, `${name}.csr`),
      "-out", join(workdir, `${name}.pem`), "-startdate", startdate, "-enddate", enddate,
    ]);
    return leafFixture(join(workdir, `${name}.pem`), join(workdir, `${name}.key`), { cert: join(workdir, "ca.pem") });
  };
  valid = issue("valid", SERVER_NAME, "20260101000000Z", "20360101000000Z");
  expired = issue("expired", SERVER_NAME, "20200101000000Z", "20210101000000Z");
  mismatch = issue("mismatch", OTHER_NAME, "20260101000000Z", "20360101000000Z");

  openssl([
    "req", "-x509", "-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:prime256v1", "-nodes",
    "-keyout", join(workdir, "selfsigned.key"), "-out", join(workdir, "selfsigned.pem"), "-days", "30",
    "-subj", `/CN=${SERVER_NAME}`, "-addext", `subjectAltName=DNS:${SERVER_NAME}`,
  ]);
  selfSigned = leafFixture(join(workdir, "selfsigned.pem"), join(workdir, "selfsigned.key"));
});

afterAll(() => {
  rmSync(workdir, { recursive: true, force: true });
});

async function handshake(fixture: Fixture, trustCa: boolean): Promise<{ authorizationError: string | null; peer: DetailedPeerCertificate }> {
  const server: Server = createServer({ key: fixture.keyPem, cert: fixture.chainPem });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as { port: number };
  try {
    return await new Promise((resolve, reject) => {
      const socket = connect({
        host: "127.0.0.1", port, servername: SERVER_NAME, rejectUnauthorized: false,
        ...(trustCa ? { ca: caPem } : {}),
      }, () => {
        const peer = socket.getPeerCertificate(true);
        // Node sets the code string at runtime (null when verified); @types/node types it as Error.
        const authorizationError = socket.authorizationError as unknown as string | null;
        socket.end();
        resolve({ authorizationError, peer });
      });
      socket.on("error", reject);
    });
  } finally {
    server.close();
  }
}

describe("transport-v1 certificate forensics on real synthetic certificates", () => {
  it("records an expired certificate with its original code, derived category, leaf facts and chain", async () => {
    const { authorizationError, peer } = await handshake(expired, true);
    expect(authorizationError).toBe("CERT_HAS_EXPIRED");

    const facts = summarizeTlsPeerCertificateChainV1(peer, SERVER_NAME);
    expect(facts.leaf.sha256).toBe(expired.fingerprint);
    // El certificado cubre el host: el hallazgo es la caducidad, así que CN y SAN no se conservan.
    expect(facts.hostCertificateRelation).toBe("covered");
    expect(facts.leaf.commonName).toBeNull();
    expect(facts.leaf.subjectAltNames).toEqual([]);
    expect(facts.leaf.issuerCommonName).toBe("Autoridad de prueba");
    expect(facts.leaf.validFrom).toBe("2020-01-01T00:00:00.000Z");
    expect(facts.leaf.validTo).toBe("2021-01-01T00:00:00.000Z");
    expect(facts.chainSha256[0]).toBe(expired.fingerprint);
    expect(facts.chainSha256).toHaveLength(2);
  });

  it("records a self-signed certificate by its default-store verification error", async () => {
    const { authorizationError, peer } = await handshake(selfSigned, false);
    expect(authorizationError).toBe("DEPTH_ZERO_SELF_SIGNED_CERT");
    const facts = summarizeTlsPeerCertificateChainV1(peer, SERVER_NAME);
    expect(facts.leaf.sha256).toBe(selfSigned.fingerprint);
    expect(facts.chainSha256).toEqual([selfSigned.fingerprint]);
  });

  it("records a name that does not match the examined host", async () => {
    const { authorizationError, peer } = await handshake(mismatch, true);
    expect(authorizationError).toBe("ERR_TLS_CERT_ALTNAME_INVALID");
    const facts = summarizeTlsPeerCertificateChainV1(peer, SERVER_NAME);
    expect(facts.leaf.sha256).toBe(mismatch.fingerprint);
    expect(facts.hostCertificateRelation).toBe("not_covered");
    expect(facts.leaf.commonName).toBe(OTHER_NAME);
    expect(facts.leaf.subjectAltNames).toEqual([`DNS:${OTHER_NAME}`]);
  });

  it("keeps only the DNS names that show the mismatch, never IP, mail or URI entries", () => {
    const facts = summarizeTlsPeerCertificateChainV1({
      fingerprint256: "AB:CD", subject: { CN: OTHER_NAME }, issuer: {},
      subjectaltname: `DNS:${OTHER_NAME}, IP Address:203.0.113.7, email:persona@example.net, URI:https://example.net/u`,
      valid_from: "", valid_to: "", raw: Buffer.alloc(0),
    } as unknown as DetailedPeerCertificate, SERVER_NAME);
    expect(facts.hostCertificateRelation).toBe("not_covered");
    expect(facts.leaf.subjectAltNames).toEqual([`DNS:${OTHER_NAME}`]);
  });

  it("a valid certificate verifies with the trusted CA and yields no verification error", async () => {
    const { authorizationError, peer } = await handshake(valid, true);
    expect(authorizationError).toBeNull();
    expect(summarizeTlsPeerCertificateChainV1(peer, SERVER_NAME).leaf.sha256).toBe(valid.fingerprint);
  });

  it("returns null for dates it cannot read instead of inventing them", () => {
    const facts = summarizeTlsPeerCertificateChainV1({
      fingerprint256: "AB:CD", subject: { CN: "x" }, subjectaltname: "", issuer: {},
      valid_from: "no es una fecha", valid_to: "", raw: Buffer.alloc(0),
    } as unknown as DetailedPeerCertificate, "x");
    expect(facts.leaf.validFrom).toBeNull();
    expect(facts.leaf.validTo).toBeNull();
    expect(facts.leaf.issuerCommonName).toBeNull();
    expect(facts.leaf.subjectAltNames).toEqual([]);
  });
});
