import { mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { URL } from "node:url";
import {
  DEFAULT_BROKER_BASE_IMAGE,
  DEFAULT_PRIVACY_BROWSER_BASE_IMAGE,
  DEFAULT_PRIVACY_EGRESS_BASE_IMAGE,
  LAB_BROKER_IMAGE_REPOSITORY,
  LAB_CERTIFICATE_PATH,
  LAB_IMAGE_RUN_LABEL,
  LAB_PRIVACY_BROWSER_IMAGE_REPOSITORY,
  LAB_PRIVACY_EGRESS_IMAGE_REPOSITORY,
  createLabImageBuildArguments,
  createLabImageSmokeArguments,
  createCurrentWorkerBuildArguments,
  copyWorkerDist,
  normalizeLabImageBuildArguments,
  readPublicFixtureCertificate,
  resolveLabImageBuildConfiguration,
} from "./build-public-audit-lab-images.mjs";

const { createEphemeralCertificateAuthority, createEphemeralHttpsFixture } = createRequire(import.meta.url)(
  "../../test/fixtures/https-fixture.cjs",
);
const LAB_DOCKERFILE = await readFile(new URL("./images/Dockerfile", import.meta.url), "utf8");
const BUILDER_SOURCE = await readFile(new URL("./build-public-audit-lab-images.mjs", import.meta.url), "utf8");
const RUN_ID = "fixture";
let temporaryDirectory;
let certificatePem;
let certificatePath;

beforeAll(async () => {
  temporaryDirectory = await mkdtemp(join(tmpdir(), "ds-lab-image-builder-test-"));
  certificatePem = createEphemeralCertificateAuthority(`public-audit-lab-ca-${RUN_ID}`).certificate;
  certificatePath = join(temporaryDirectory, "fixture.pem");
  await writeFile(certificatePath, certificatePem, { mode: 0o600 });
});

afterAll(async () => {
  if (temporaryDirectory) await rm(temporaryDirectory, { recursive: true, force: true });
});

describe("public audit lab test image builder", () => {
  it("normalizes pnpm's argument separator while keeping direct Node arguments", () => {
    const argumentsList = [RUN_ID, "/tmp/fixture.pem"];
    expect(normalizeLabImageBuildArguments(argumentsList)).toEqual(argumentsList);
    expect(normalizeLabImageBuildArguments(["--", ...argumentsList])).toEqual(argumentsList);
  });

  it("resolves exact per-run image refs and prebuilt production base refs", () => {
    expect(resolveLabImageBuildConfiguration([RUN_ID, certificatePath])).toMatchObject({
      runId: RUN_ID,
      brokerImage: `${LAB_BROKER_IMAGE_REPOSITORY}:${RUN_ID}`,
      privacyEgressImage: `${LAB_PRIVACY_EGRESS_IMAGE_REPOSITORY}:${RUN_ID}`,
      privacyBrowserImage: `${LAB_PRIVACY_BROWSER_IMAGE_REPOSITORY}:${RUN_ID}`,
      brokerBaseImage: DEFAULT_BROKER_BASE_IMAGE,
      privacyEgressBaseImage: DEFAULT_PRIVACY_EGRESS_BASE_IMAGE,
      privacyBrowserBaseImage: DEFAULT_PRIVACY_BROWSER_BASE_IMAGE,
      certificatePath,
    });
    expect(() => resolveLabImageBuildConfiguration(["../other", certificatePath]))
      .toThrow("lab_image_build_run_id_invalid");
    expect(() => resolveLabImageBuildConfiguration([RUN_ID, certificatePath, "unrelated:local"]))
      .toThrow("lab_image_build_base_image_invalid");
    expect(() => resolveLabImageBuildConfiguration([RUN_ID, certificatePath,
      DEFAULT_BROKER_BASE_IMAGE, DEFAULT_BROKER_BASE_IMAGE]))
      .toThrow("lab_image_build_base_image_invalid");
  });

  it("accepts only a public CA certificate and rejects server leaves and private keys", async () => {
    expect(await readPublicFixtureCertificate(certificatePath)).toBe(certificatePem);
    const leafPath = join(temporaryDirectory, "server-leaf.pem");
    await writeFile(leafPath, createEphemeralHttpsFixture().certificate);
    await expect(readPublicFixtureCertificate(leafPath))
      .rejects.toThrow("lab_image_build_certificate_invalid");
    const keyPath = join(temporaryDirectory, "private-key.pem");
    await writeFile(keyPath, `${certificatePem}\n-----BEGIN PRIVATE KEY-----\nnot-a-key\n-----END PRIVATE KEY-----\n`);
    await expect(readPublicFixtureCertificate(keyPath))
      .rejects.toThrow("lab_image_build_certificate_invalid");
    const linkPath = join(temporaryDirectory, "certificate-link.pem");
    await symlink(certificatePath, linkPath);
    await expect(readPublicFixtureCertificate(linkPath))
      .rejects.toThrow("lab_image_build_certificate_invalid");
  });

  it("builds only the named test target from the pinned production image refs", () => {
    const values = {
      dockerfile: "/repo/apps/desarrollo-seguro/worker/scripts/public-audit-lab/images/Dockerfile",
      contextDirectory: "/tmp/ds-lab-run",
      runId: RUN_ID,
      target: "public-audit-lab-broker",
      image: `${LAB_BROKER_IMAGE_REPOSITORY}:${RUN_ID}`,
      brokerBaseImage: "desarrolloseguro-egress-broker:0123456789abcdef",
      privacyEgressBaseImage: "desarrolloseguro-privacy-egress:0123456789abcdef",
      privacyBrowserBaseImage: "desarrolloseguro-privacy-browser:0123456789abcdef",
    };
    expect(createLabImageBuildArguments(values)).toEqual([
      "build", "--file", values.dockerfile,
      "--target", "public-audit-lab-broker",
      "--build-arg", `DS_LAB_RUN_ID=${RUN_ID}`,
      "--build-arg", `DS_LAB_BROKER_BASE_IMAGE=${values.brokerBaseImage}`,
      "--build-arg", `DS_LAB_PRIVACY_EGRESS_BASE_IMAGE=${values.privacyEgressBaseImage}`,
      "--build-arg", `DS_LAB_PRIVACY_BROWSER_BASE_IMAGE=${values.privacyBrowserBaseImage}`,
      "--tag", values.image, values.contextDirectory,
    ]);
    expect(() => createLabImageBuildArguments({ ...values, image: values.brokerBaseImage }))
      .toThrow("lab_image_build_arguments_invalid");
  });

  it("compiles the current worker package before packaging its runtime dist", () => {
    expect(createCurrentWorkerBuildArguments()).toEqual(["--filter", "@desarrolloseguro/worker", "build"]);
    expect(LAB_DOCKERFILE).toMatch(/COPY --chown=pwuser:pwuser dist\/ \/workspace\/apps\/desarrollo-seguro\/worker\/dist\//u);
    const proxyStageStart = LAB_DOCKERFILE.indexOf("AS public-audit-lab-privacy-egress");
    const browserStageStart = LAB_DOCKERFILE.indexOf("AS public-audit-lab-privacy-browser");
    expect(LAB_DOCKERFILE.slice(proxyStageStart, browserStageStart)).toMatch(
      /COPY --chown=node:node dist\/ \/workspace\/apps\/desarrollo-seguro\/worker\/dist\//u,
    );
  });

  it("copies only compiled runtime JavaScript and hashes the current capture reader", async () => {
    const source = join(temporaryDirectory, "worker-dist-source");
    const destination = join(temporaryDirectory, "worker-dist-context");
    await mkdir(source, { recursive: true });
    await writeFile(join(source, "capture-entrypoint.js"), "export {};\n");
    await writeFile(join(source, "public-audit-capture-session-line-reader-v1.js"),
      "export const PUBLIC_AUDIT_CAPTURE_SESSION_INPUT_MAX_FRAMES_V1 = 6;\n");
    await writeFile(join(source, "privacy-egress-proxy.js"), "export const proxyBuild = 'current';\n");
    await writeFile(join(source, "public-audit-capture-proxy-dns-control-cli-entrypoint-v1.js"), "process.exitCode = 0;\n");
    await writeFile(join(source, "privacy-egress-proxy-entrypoint.js"), "export {};\n");
    await writeFile(join(source, "public-audit-luna-recheck-proxy-control-cli-entrypoint-v2.js"), "export {};\n");
    await writeFile(join(source, "public-audit-luna-recheck-proxy-control-server-v2.js"), "export {};\n");
    await writeFile(join(source, "public-audit-luna-recheck-proxy-probe-v2.js"), "export {};\n");
    await writeFile(join(source, "public-audit-luna-recheck-proxy-protocol-v2.js"), "export {};\n");
    await writeFile(join(source, "capture-entrypoint.spec.js"), "test secret must not ship\n");
    await writeFile(join(source, ".env"), "SECRET=must-not-ship\n");

    const artifact = await copyWorkerDist(source, destination);
    expect(artifact.fileCount).toBe(9);
    expect(artifact.byteCount).toBeGreaterThan(0);
    expect(artifact.captureReaderSha256).toMatch(/^[a-f0-9]{64}$/u);
    expect(artifact.privacyEgressProxySha256).toMatch(/^[a-f0-9]{64}$/u);
    expect(artifact.dnsControlCliSha256).toMatch(/^[a-f0-9]{64}$/u);
    expect(artifact.privacyEgressEntrypointSha256).toMatch(/^[a-f0-9]{64}$/u);
    expect(artifact.recheckControlCliSha256).toMatch(/^[a-f0-9]{64}$/u);
    expect(artifact.recheckControlServerSha256).toMatch(/^[a-f0-9]{64}$/u);
    expect(artifact.recheckProbeSha256).toMatch(/^[a-f0-9]{64}$/u);
    expect(artifact.recheckProtocolSha256).toMatch(/^[a-f0-9]{64}$/u);
    expect((await readdir(destination)).sort()).toEqual([
      "capture-entrypoint.js", "privacy-egress-proxy-entrypoint.js", "privacy-egress-proxy.js",
      "public-audit-capture-proxy-dns-control-cli-entrypoint-v1.js", "public-audit-capture-session-line-reader-v1.js",
      "public-audit-luna-recheck-proxy-control-cli-entrypoint-v2.js", "public-audit-luna-recheck-proxy-control-server-v2.js",
      "public-audit-luna-recheck-proxy-probe-v2.js", "public-audit-luna-recheck-proxy-protocol-v2.js",
    ]);
    expect(await readFile(join(destination, "capture-entrypoint.spec.js"), "utf8").catch(() => null)).toBeNull();
    expect(await readFile(join(destination, ".env"), "utf8").catch(() => null)).toBeNull();
  });

  it("runs broker, proxy and NSS trust smoke with no network or certificate mount", () => {
    const brokerImage = `${LAB_BROKER_IMAGE_REPOSITORY}:${RUN_ID}`;
    const proxyImage = `${LAB_PRIVACY_EGRESS_IMAGE_REPOSITORY}:${RUN_ID}`;
    const browserImage = `${LAB_PRIVACY_BROWSER_IMAGE_REPOSITORY}:${RUN_ID}`;
    const brokerArgs = createLabImageSmokeArguments({ image: brokerImage, runId: RUN_ID, kind: "broker" });
    const privacyEgressProxySha256 = "b".repeat(64);
    const dnsControlCliSha256 = "c".repeat(64);
    const privacyEgressEntrypointSha256 = "d".repeat(64);
    const recheckControlCliSha256 = "e".repeat(64);
    const recheckControlServerSha256 = "f".repeat(64);
    const recheckProbeSha256 = "1".repeat(64);
    const recheckProtocolSha256 = "2".repeat(64);
    const proxyArgs = createLabImageSmokeArguments({
      image: proxyImage,
      runId: RUN_ID,
      kind: "privacy-egress",
      privacyEgressProxySha256,
      dnsControlCliSha256,
      privacyEgressEntrypointSha256,
      recheckControlCliSha256,
      recheckControlServerSha256,
      recheckProbeSha256,
      recheckProtocolSha256,
    });
    const captureReaderSha256 = "a".repeat(64);
    const browserArgs = createLabImageSmokeArguments({
      image: browserImage,
      runId: RUN_ID,
      kind: "privacy-browser",
      captureReaderSha256,
    });
    for (const args of [brokerArgs, proxyArgs, browserArgs]) {
      expect(args).toContain("--network");
      expect(args).toContain("none");
      expect(args).toContain("--entrypoint");
      expect(args).not.toContain("--mount");
      expect(args.at(-1)).toContain("new X509Certificate");
    }
    expect(brokerArgs).toContain(`DS_LAB_CA_FILE=${LAB_CERTIFICATE_PATH}`);
    expect(brokerArgs).toContain(`DS_LAB_FIXTURE_HOST=public-audit-fixture-${RUN_ID}`);
    expect(brokerArgs).toContain("DS_LAB_FIXTURE_ADDRESS=172.28.0.4");
    expect(proxyArgs).toContain(`DS_LAB_FIXTURE_CA_FILE=${LAB_CERTIFICATE_PATH}`);
    expect(proxyArgs).toContain(`DS_LAB_FIXTURE_ALIAS=public-audit-fixture-${RUN_ID}`);
    expect(proxyArgs).toContain("DS_LAB_FIXTURE_ADDRESS=172.28.0.4");
    expect(proxyArgs).toContain(`DS_LAB_PRIVACY_EGRESS_PROXY_SHA256=${privacyEgressProxySha256}`);
    expect(proxyArgs).toContain(`DS_LAB_DNS_CONTROL_CLI_SHA256=${dnsControlCliSha256}`);
    expect(proxyArgs).toContain(`DS_LAB_PRIVACY_EGRESS_ENTRYPOINT_SHA256=${privacyEgressEntrypointSha256}`);
    expect(proxyArgs).toContain(`DS_LAB_RECHECK_CONTROL_CLI_SHA256=${recheckControlCliSha256}`);
    expect(proxyArgs).toContain(`DS_LAB_RECHECK_CONTROL_SERVER_SHA256=${recheckControlServerSha256}`);
    expect(proxyArgs).toContain(`DS_LAB_RECHECK_PROBE_SHA256=${recheckProbeSha256}`);
    expect(proxyArgs).toContain(`DS_LAB_RECHECK_PROTOCOL_SHA256=${recheckProtocolSha256}`);
    expect(proxyArgs.at(-1)).toContain("privacy-egress-proxy.js");
    expect(proxyArgs.at(-1)).toContain("public-audit-capture-proxy-dns-control-cli-entrypoint-v1.js");
    expect(proxyArgs.at(-1)).toContain("public-audit-luna-recheck-proxy-probe-v2.js");
    expect(browserArgs).toContain(`DS_LAB_RUN_ID=${RUN_ID}`);
    expect(browserArgs).toContain(`DS_LAB_CAPTURE_READER_SHA256=${captureReaderSha256}`);
    expect(browserArgs).toContain("--user");
    expect(browserArgs).toContain("1001:1001");
    expect(browserArgs).toContain("HOME=/tmp");
    expect(browserArgs).toContain("/tmp:rw,noexec,nosuid,size=64m,uid=1001,gid=1001");
    expect(browserArgs.at(-1)).toContain("runLabCaptureNssBootstrap");
    expect(browserArgs.at(-1)).toContain("PUBLIC_AUDIT_CAPTURE_SESSION_INPUT_MAX_FRAMES_V1!==6");
    expect(browserArgs.at(-1)).toContain("DS_LAB_CAPTURE_READER_SHA256");
    expect(() => createLabImageSmokeArguments({ image: browserImage, runId: RUN_ID, kind: "privacy-browser" }))
      .toThrow("lab_image_smoke_arguments_invalid");
    expect(() => createLabImageSmokeArguments({ image: proxyImage, runId: RUN_ID, kind: "privacy-egress" }))
      .toThrow("lab_image_smoke_arguments_invalid");
    expect(browserArgs.at(-1)).toContain("lab-capture-nss-entrypoint.mjs");
    expect(browserArgs.at(-1)).not.toContain("--ignore-certificate-errors");
    expect(browserArgs.at(-1)).toContain("new X509Certificate(cert)");
    expect(browserArgs.at(-1)).toContain("!new X509Certificate(cert).ca");
    expect(LAB_DOCKERFILE).toMatch(/apt-get install -y --no-install-recommends libnss3-tools/u);
    expect(LAB_DOCKERFILE).toMatch(/RUN apt-get update/u);
    expect(LAB_DOCKERFILE).toMatch(/USER pwuser\s+ENTRYPOINT/u);
    expect(() => createLabImageSmokeArguments({ image: "desarrolloseguro-egress-broker:local", runId: RUN_ID, kind: "broker" }))
      .toThrow("lab_image_smoke_arguments_invalid");
    expect(LAB_IMAGE_RUN_LABEL).toBe("com.desarrolloseguro.public-audit-lab.run");
    expect(BUILDER_SOURCE).toContain('}), false, "smoke_privacy_browser");');
    expect(BUILDER_SOURCE).toContain("const failureCode = `lab_image_build_${stage}_failed`;");
    expect(BUILDER_SOURCE).toContain("lab_image_privacy_browser_nss_smoke_failed");
  });
});
