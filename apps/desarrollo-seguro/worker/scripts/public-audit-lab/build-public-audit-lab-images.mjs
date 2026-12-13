#!/usr/bin/env node
import { spawn } from "node:child_process";
import { Buffer } from "node:buffer";
import { createHash } from "node:crypto";
import { lstat, mkdir, mkdtemp, readFile, readdir, rm, writeFile, chmod, copyFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import process from "node:process";
import { X509Certificate } from "node:crypto";
import { fileURLToPath, pathToFileURL } from "node:url";

export const LAB_BROKER_IMAGE_REPOSITORY = "desarrolloseguro-public-audit-lab-broker";
export const LAB_PRIVACY_EGRESS_IMAGE_REPOSITORY = "desarrolloseguro-public-audit-lab-privacy-egress";
export const LAB_PRIVACY_BROWSER_IMAGE_REPOSITORY = "desarrolloseguro-public-audit-lab-privacy-browser";
export const LAB_CERTIFICATE_PATH = "/run/public-audit-lab/fixture.pem";
export const LAB_IMAGE_RUN_LABEL = "com.desarrolloseguro.public-audit-lab.run";
export const DEFAULT_BROKER_BASE_IMAGE = "desarrolloseguro-egress-broker:local";
export const DEFAULT_PRIVACY_EGRESS_BASE_IMAGE = "desarrolloseguro-privacy-egress:local";
export const DEFAULT_PRIVACY_BROWSER_BASE_IMAGE = "desarrolloseguro-privacy-browser:local";
export const PUBLIC_AUDIT_CAPTURE_SESSION_INPUT_MAX_FRAMES = 6;
const MAX_WORKER_DIST_FILES = 2_000;
const MAX_WORKER_DIST_BYTES = 50 * 1024 * 1024;
const CAPTURE_READER_DIST_PATH = "public-audit-capture-session-line-reader-v1.js";
const PRIVACY_EGRESS_PROXY_DIST_PATH = "privacy-egress-proxy.js";
const PRIVACY_EGRESS_ENTRYPOINT_DIST_PATH = "privacy-egress-proxy-entrypoint.js";
const DNS_CONTROL_CLI_DIST_PATH = "public-audit-capture-proxy-dns-control-cli-entrypoint-v1.js";
const RECHECK_CONTROL_CLI_DIST_PATH = "public-audit-luna-recheck-proxy-control-cli-entrypoint-v2.js";
const RECHECK_CONTROL_SERVER_DIST_PATH = "public-audit-luna-recheck-proxy-control-server-v2.js";
const RECHECK_PROBE_DIST_PATH = "public-audit-luna-recheck-proxy-probe-v2.js";
const RECHECK_PROTOCOL_DIST_PATH = "public-audit-luna-recheck-proxy-protocol-v2.js";
const PRIVACY_EGRESS_ARTIFACT_PATHS = new Map([
  [PRIVACY_EGRESS_PROXY_DIST_PATH, "privacyEgressProxySha256"],
  [DNS_CONTROL_CLI_DIST_PATH, "dnsControlCliSha256"],
  [PRIVACY_EGRESS_ENTRYPOINT_DIST_PATH, "privacyEgressEntrypointSha256"],
  [RECHECK_CONTROL_CLI_DIST_PATH, "recheckControlCliSha256"],
  [RECHECK_CONTROL_SERVER_DIST_PATH, "recheckControlServerSha256"],
  [RECHECK_PROBE_DIST_PATH, "recheckProbeSha256"],
  [RECHECK_PROTOCOL_DIST_PATH, "recheckProtocolSha256"],
]);

/** Removes pnpm's script-argument separator while retaining direct node invocation. */
export function normalizeLabImageBuildArguments(args) {
  return Array.isArray(args) && args[0] === "--" ? args.slice(1) : args;
}

const RUN_ID_PATTERN = /^[a-z0-9](?:[a-z0-9-]{0,46}[a-z0-9])?$/u;
const IMAGE_PATTERN = /^desarrolloseguro-(?:egress-broker|privacy-egress|privacy-browser):[a-z0-9][a-z0-9._-]{0,127}$/u;
const MAX_CERTIFICATE_BYTES = 64 * 1024;
const REQUIRED_BUILD_FILES = [
  "lab-egress-broker.mjs",
  "lab-privacy-egress-entrypoint.mjs",
  "lab-privacy-browser-entrypoint.mjs",
  "lab-capture-nss-entrypoint.mjs",
  "egress-adapters.mjs",
];

/** Resolves and validates the exact per-run test image identities. */
export function resolveLabImageBuildConfiguration(args, environment = process.env) {
  if (!Array.isArray(args) || args.length < 2 || args.length > 5) {
    throw new Error("lab_image_build_arguments_invalid");
  }
  const [runId, certificatePath, brokerBaseImage = environment.DS_LAB_BROKER_BASE_IMAGE ?? DEFAULT_BROKER_BASE_IMAGE,
    privacyEgressBaseImage = environment.DS_LAB_PRIVACY_EGRESS_BASE_IMAGE ?? DEFAULT_PRIVACY_EGRESS_BASE_IMAGE,
    privacyBrowserBaseImage = environment.DS_LAB_PRIVACY_BROWSER_BASE_IMAGE ?? DEFAULT_PRIVACY_BROWSER_BASE_IMAGE] = args;
  if (typeof runId !== "string" || !RUN_ID_PATTERN.test(runId)) {
    throw new Error("lab_image_build_run_id_invalid");
  }
  if (typeof certificatePath !== "string" || certificatePath.length === 0 || certificatePath.includes("\0")) {
    throw new Error("lab_image_build_certificate_path_invalid");
  }
  if (typeof brokerBaseImage !== "string" || !IMAGE_PATTERN.test(brokerBaseImage) ||
      typeof privacyEgressBaseImage !== "string" || !IMAGE_PATTERN.test(privacyEgressBaseImage) ||
      typeof privacyBrowserBaseImage !== "string" || !IMAGE_PATTERN.test(privacyBrowserBaseImage)) {
    throw new Error("lab_image_build_base_image_invalid");
  }
  if (new Set([brokerBaseImage, privacyEgressBaseImage, privacyBrowserBaseImage]).size !== 3) {
    throw new Error("lab_image_build_base_image_invalid");
  }
  const dockerBinary = environment.DS_LAB_BUILD_DOCKER_BIN ?? "docker";
  if (typeof dockerBinary !== "string" || dockerBinary.length === 0 || dockerBinary.includes("\0")) {
    throw new Error("lab_image_build_docker_binary_invalid");
  }

  return Object.freeze({
    runId,
    certificatePath,
    brokerBaseImage,
    privacyEgressBaseImage,
    privacyBrowserBaseImage,
    brokerImage: `${LAB_BROKER_IMAGE_REPOSITORY}:${runId}`,
    privacyEgressImage: `${LAB_PRIVACY_EGRESS_IMAGE_REPOSITORY}:${runId}`,
    privacyBrowserImage: `${LAB_PRIVACY_BROWSER_IMAGE_REPOSITORY}:${runId}`,
    dockerBinary,
  });
}

/** Rejects symlinks, private-key PEMs, and non-CA certificates before packaging. */
export async function readPublicFixtureCertificate(certificatePath) {
  let metadata;
  try {
    metadata = await lstat(certificatePath);
  } catch {
    throw new Error("lab_image_build_certificate_unreadable");
  }
  if (!metadata.isFile() || metadata.isSymbolicLink() || metadata.size < 64 || metadata.size > MAX_CERTIFICATE_BYTES) {
    throw new Error("lab_image_build_certificate_invalid");
  }
  const certificatePem = await readFile(certificatePath, "utf8");
  if (/-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/u.test(certificatePem) ||
      !/^\s*-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----\s*$/u.test(certificatePem)) {
    throw new Error("lab_image_build_certificate_invalid");
  }
  if (Buffer.byteLength(certificatePem, "utf8") > MAX_CERTIFICATE_BYTES) {
    throw new Error("lab_image_build_certificate_invalid");
  }
  try {
    const certificate = new X509Certificate(certificatePem);
    if (!certificate.ca) throw new Error("lab_image_build_certificate_invalid");
  } catch (error) {
    if (error instanceof Error && error.message === "lab_image_build_certificate_invalid") throw error;
    throw new Error("lab_image_build_certificate_invalid", { cause: error });
  }
  return certificatePem;
}

export function createLabImageBuildArguments({
  dockerfile,
  contextDirectory,
  runId,
  target,
  image,
  brokerBaseImage,
  privacyEgressBaseImage,
  privacyBrowserBaseImage,
}) {
  const expectedTarget = target === "public-audit-lab-broker"
    ? `${LAB_BROKER_IMAGE_REPOSITORY}:${runId}`
    : target === "public-audit-lab-privacy-egress"
      ? `${LAB_PRIVACY_EGRESS_IMAGE_REPOSITORY}:${runId}`
      : `${LAB_PRIVACY_BROWSER_IMAGE_REPOSITORY}:${runId}`;
  if (!RUN_ID_PATTERN.test(runId) || !new Set([
    "public-audit-lab-broker", "public-audit-lab-privacy-egress", "public-audit-lab-privacy-browser",
  ]).has(target) ||
      image !== expectedTarget || typeof brokerBaseImage !== "string" || !IMAGE_PATTERN.test(brokerBaseImage) ||
      typeof privacyEgressBaseImage !== "string" || !IMAGE_PATTERN.test(privacyEgressBaseImage) ||
      typeof privacyBrowserBaseImage !== "string" || !IMAGE_PATTERN.test(privacyBrowserBaseImage) ||
      !dockerfile || !contextDirectory) {
    throw new Error("lab_image_build_arguments_invalid");
  }
  return [
    "build",
    "--file", dockerfile,
    "--target", target,
    "--build-arg", `DS_LAB_RUN_ID=${runId}`,
    "--build-arg", `DS_LAB_BROKER_BASE_IMAGE=${brokerBaseImage}`,
    "--build-arg", `DS_LAB_PRIVACY_EGRESS_BASE_IMAGE=${privacyEgressBaseImage}`,
    "--build-arg", `DS_LAB_PRIVACY_BROWSER_BASE_IMAGE=${privacyBrowserBaseImage}`,
    "--tag", image,
    contextDirectory,
  ];
}

export function createLabImageSmokeArguments({
  image,
  runId,
  kind,
  captureReaderSha256,
  privacyEgressProxySha256,
  dnsControlCliSha256,
  privacyEgressEntrypointSha256,
  recheckControlCliSha256,
  recheckControlServerSha256,
  recheckProbeSha256,
  recheckProtocolSha256,
}) {
  const imageRepository = kind === "broker"
    ? LAB_BROKER_IMAGE_REPOSITORY
    : kind === "privacy-egress"
      ? LAB_PRIVACY_EGRESS_IMAGE_REPOSITORY
      : LAB_PRIVACY_BROWSER_IMAGE_REPOSITORY;
  if (!RUN_ID_PATTERN.test(runId) ||
      !new Set(["broker", "privacy-egress", "privacy-browser"]).has(kind) ||
      image !== `${imageRepository}:${runId}` ||
      (kind === "privacy-browser" && (typeof captureReaderSha256 !== "string" || !/^[a-f0-9]{64}$/u.test(captureReaderSha256))) ||
      (kind === "privacy-egress" && (
        typeof privacyEgressProxySha256 !== "string" || !/^[a-f0-9]{64}$/u.test(privacyEgressProxySha256) ||
        typeof dnsControlCliSha256 !== "string" || !/^[a-f0-9]{64}$/u.test(dnsControlCliSha256) ||
        [privacyEgressEntrypointSha256, recheckControlCliSha256, recheckControlServerSha256, recheckProbeSha256, recheckProtocolSha256]
          .some((value) => typeof value !== "string" || !/^[a-f0-9]{64}$/u.test(value))
      ))) {
    throw new Error("lab_image_smoke_arguments_invalid");
  }
  const hostname = `scan-${runId}.example.net`;
  const fixtureAlias = `public-audit-fixture-${runId}`;
  const modulePath = "/workspace/apps/desarrollo-seguro/worker/scripts/public-audit-lab";
  const configSmoke = kind === "broker"
    ? `const {parseLabEgressConfiguration,readMountedLabCertificate}=await import("${modulePath}/lab-egress-broker.mjs");
      const config=parseLabEgressConfiguration(process.env,{hostname:${JSON.stringify(hostname)},profileVersion:"domain-v5",targetPath:"/careers?source=smoke"});
      const pem=await readMountedLabCertificate(config);
      if(!new X509Certificate(pem).ca||pem.includes("PRIVATE KEY"))process.exit(1);`
    : kind === "privacy-egress"
      ? `const {createHash}=await import("node:crypto");
      const {readFile}=await import("node:fs/promises");
      const workerDist="/workspace/apps/desarrollo-seguro/worker/dist";
      const proxyBytes=await readFile(workerDist+"/${PRIVACY_EGRESS_PROXY_DIST_PATH}");
      const cliBytes=await readFile(workerDist+"/${DNS_CONTROL_CLI_DIST_PATH}");
      const artifacts=[[proxyBytes,process.env.DS_LAB_PRIVACY_EGRESS_PROXY_SHA256],[cliBytes,process.env.DS_LAB_DNS_CONTROL_CLI_SHA256],["${PRIVACY_EGRESS_ENTRYPOINT_DIST_PATH}",process.env.DS_LAB_PRIVACY_EGRESS_ENTRYPOINT_SHA256],["${RECHECK_CONTROL_CLI_DIST_PATH}",process.env.DS_LAB_RECHECK_CONTROL_CLI_SHA256],["${RECHECK_CONTROL_SERVER_DIST_PATH}",process.env.DS_LAB_RECHECK_CONTROL_SERVER_SHA256],["${RECHECK_PROBE_DIST_PATH}",process.env.DS_LAB_RECHECK_PROBE_SHA256],["${RECHECK_PROTOCOL_DIST_PATH}",process.env.DS_LAB_RECHECK_PROTOCOL_SHA256]];
      for(const [artifact,expectedHash] of artifacts){const bytes=Buffer.isBuffer(artifact)?artifact:await readFile(workerDist+"/"+artifact);if(createHash("sha256").update(bytes).digest("hex")!==expectedHash)process.exit(1);if(typeof artifact==="string")await import("file://"+workerDist+"/"+artifact);}
      const {resolveLabPrivacyEgressConfiguration}=await import("${modulePath}/lab-privacy-egress-entrypoint.mjs");
      const config=await resolveLabPrivacyEgressConfiguration(process.env);
      if(config.runId!==${JSON.stringify(runId)}||config.hostname!==${JSON.stringify(hostname)}||config.fixtureAlias!==${JSON.stringify(fixtureAlias)}||config.fixtureAddress!=="172.28.0.4"||!new X509Certificate(config.certificatePem).ca||config.certificatePem.includes("PRIVATE KEY"))process.exit(1);`
      : `const {execFileSync}=await import("node:child_process");
      const {createHash}=await import("node:crypto");
      const {readFile}=await import("node:fs/promises");
      const {resolveLabCaptureNssConfiguration,runLabCaptureNssBootstrap}=await import("${modulePath}/lab-capture-nss-entrypoint.mjs");
      const configuredRunId=process.env.DS_LAB_RUN_ID;
      const configuredHostname="scan-"+configuredRunId+".example.net";
      const captureReaderPath="/workspace/apps/desarrollo-seguro/worker/dist/${CAPTURE_READER_DIST_PATH}";
      const captureReaderBytes=await readFile(captureReaderPath);
      const captureReader=await import("file://"+captureReaderPath);
      if(createHash("sha256").update(captureReaderBytes).digest("hex")!==process.env.DS_LAB_CAPTURE_READER_SHA256||captureReader.PUBLIC_AUDIT_CAPTURE_SESSION_INPUT_MAX_FRAMES_V1!==${PUBLIC_AUDIT_CAPTURE_SESSION_INPUT_MAX_FRAMES})process.exit(1);
      const config=resolveLabCaptureNssConfiguration({home:process.env.HOME,userId:process.getuid(),certificatePath:"${LAB_CERTIFICATE_PATH}",entrypoint:"apps/desarrollo-seguro/worker/dist/public-audit-capture-session-executor-entrypoint.js",hostname:configuredHostname});
      const cert=await import("node:fs/promises").then(({readFile})=>readFile("${LAB_CERTIFICATE_PATH}","utf8"));
      if(configuredRunId!==${JSON.stringify(runId)}||process.env.HOME!=="/tmp"||process.getuid()!==1001||!new X509Certificate(cert).ca||cert.includes("PRIVATE KEY"))process.exit(1);
      try { await runLabCaptureNssBootstrap(config,(binary,args)=>execFileSync(binary,args,{stdio:"ignore"})); }
      catch { process.stderr.write("lab_image_privacy_browser_nss_smoke_failed\\n"); process.exit(1); }`;
  const smokeSource = `import {X509Certificate} from "node:crypto";${configSmoke}\nconsole.log("lab_image_config_certificate_smoke_passed");`;
  const environment = kind === "broker"
    ? [
      `DS_LAB_RUN_ID=${runId}`,
      `DS_LAB_HOSTNAME=${hostname}`,
      `DS_LAB_FIXTURE_ALIAS=${fixtureAlias}`,
      `DS_LAB_FIXTURE_HOST=${fixtureAlias}`,
      "DS_LAB_FIXTURE_ADDRESS=172.28.0.4",
      `DS_LAB_CA_FILE=${LAB_CERTIFICATE_PATH}`,
      "DS_LAB_HTTPS_PORT=8443",
      "DS_LAB_HTTP_PORT=8080",
    ]
    : kind === "privacy-egress"
      ? [
      `DS_LAB_RUN_ID=${runId}`,
      `DS_LAB_HOSTNAME=${hostname}`,
      `DS_LAB_FIXTURE_ALIAS=${fixtureAlias}`,
      "DS_LAB_FIXTURE_ADDRESS=172.28.0.4",
      `DS_LAB_FIXTURE_CA_FILE=${LAB_CERTIFICATE_PATH}`,
      `DS_LAB_PRIVACY_EGRESS_PROXY_SHA256=${privacyEgressProxySha256}`,
      `DS_LAB_DNS_CONTROL_CLI_SHA256=${dnsControlCliSha256}`,
      `DS_LAB_PRIVACY_EGRESS_ENTRYPOINT_SHA256=${privacyEgressEntrypointSha256}`,
      `DS_LAB_RECHECK_CONTROL_CLI_SHA256=${recheckControlCliSha256}`,
      `DS_LAB_RECHECK_CONTROL_SERVER_SHA256=${recheckControlServerSha256}`,
      `DS_LAB_RECHECK_PROBE_SHA256=${recheckProbeSha256}`,
      `DS_LAB_RECHECK_PROTOCOL_SHA256=${recheckProtocolSha256}`,
      "DS_LAB_PRIVACY_PROXY_PORT=3128",
      "DS_LAB_FIXTURE_HTTPS_PORT=8443",
      "DS_LAB_FIXTURE_HTTP_PORT=8080",
      ]
      : [`DS_LAB_RUN_ID=${runId}`, "HOME=/tmp", `DS_LAB_CAPTURE_READER_SHA256=${captureReaderSha256}`];
  const resourceLimits = kind === "privacy-browser"
    ? ["--memory", "512m", "--cpus", "0.5", "--shm-size", "128m"]
    : ["--memory", "128m", "--cpus", "0.25"];
  const userArguments = kind === "privacy-browser" ? ["--user", "1001:1001"] : ["--user", "1000:1000"];
  const temporaryDirectory = kind === "privacy-browser"
    ? "/tmp:rw,noexec,nosuid,size=64m,uid=1001,gid=1001"
    : "/tmp:rw,noexec,nosuid,size=16m,uid=1000,gid=1000";
  return [
    "run", "--rm", "--network", "none", "--read-only", ...userArguments,
    "--cap-drop", "ALL", "--security-opt", "no-new-privileges", "--pids-limit", "64",
    ...resourceLimits, "--tmpfs", temporaryDirectory,
    ...environment.flatMap((value) => ["--env", value]),
    "--entrypoint", "node", image, "--input-type=module", "-e", smokeSource,
  ];
}

async function buildAndSmoke(configuration) {
  const scriptDirectory = dirname(fileURLToPath(import.meta.url));
  const workerRoot = dirname(dirname(scriptDirectory));
  const repositoryRoot = dirname(dirname(dirname(workerRoot)));
  const dockerfile = join(scriptDirectory, "images", "Dockerfile");
  const certificatePem = await readPublicFixtureCertificate(configuration.certificatePath);
  await compileCurrentWorker(repositoryRoot);
  const contextDirectory = await mkdtemp(join(tmpdir(), `ds-public-audit-lab-${configuration.runId}-`));
  try {
    await writeFile(join(contextDirectory, "fixture.pem"), certificatePem, { mode: 0o444, flag: "wx" });
    for (const fileName of REQUIRED_BUILD_FILES) {
      await copyBuildFile(join(scriptDirectory, fileName), join(contextDirectory, fileName));
    }
    const workerDist = await copyWorkerDist(join(workerRoot, "dist"), join(contextDirectory, "dist"));
    await chmod(contextDirectory, 0o700);
    const dockerInspectArgs = [
      ["image", "inspect", "--format", "{{.Id}}", configuration.brokerBaseImage],
      ["image", "inspect", "--format", "{{.Id}}", configuration.privacyEgressBaseImage],
      ["image", "inspect", "--format", "{{.Id}}", configuration.privacyBrowserBaseImage],
    ];
    const dockerBuildArgs = [
      createLabImageBuildArguments({
        dockerfile,
        contextDirectory,
        runId: configuration.runId,
        target: "public-audit-lab-broker",
        image: configuration.brokerImage,
        brokerBaseImage: configuration.brokerBaseImage,
        privacyEgressBaseImage: configuration.privacyEgressBaseImage,
        privacyBrowserBaseImage: configuration.privacyBrowserBaseImage,
      }),
      createLabImageBuildArguments({
        dockerfile,
        contextDirectory,
        runId: configuration.runId,
        target: "public-audit-lab-privacy-egress",
        image: configuration.privacyEgressImage,
        brokerBaseImage: configuration.brokerBaseImage,
        privacyEgressBaseImage: configuration.privacyEgressBaseImage,
        privacyBrowserBaseImage: configuration.privacyBrowserBaseImage,
      }),
      createLabImageBuildArguments({
        dockerfile,
        contextDirectory,
        runId: configuration.runId,
        target: "public-audit-lab-privacy-browser",
        image: configuration.privacyBrowserImage,
        brokerBaseImage: configuration.brokerBaseImage,
        privacyEgressBaseImage: configuration.privacyEgressBaseImage,
        privacyBrowserBaseImage: configuration.privacyBrowserBaseImage,
      }),
    ];
    const inspectStages = ["inspect_broker_base", "inspect_privacy_egress_base", "inspect_privacy_browser_base"];
    for (const [index, args] of dockerInspectArgs.entries()) {
      await runDocker(configuration.dockerBinary, args, false, inspectStages[index] ?? "inspect_base_image");
    }
    const buildStages = ["build_broker", "build_privacy_egress", "build_privacy_browser"];
    for (const [index, args] of dockerBuildArgs.entries()) {
      await runDocker(configuration.dockerBinary, args, false, buildStages[index] ?? "build_image");
    }
    await assertImageRunLabel(configuration.dockerBinary, configuration.brokerImage, configuration.runId, "verify_broker_image");
    await assertImageRunLabel(configuration.dockerBinary, configuration.privacyEgressImage, configuration.runId, "verify_privacy_egress_image");
    await assertImageRunLabel(configuration.dockerBinary, configuration.privacyBrowserImage, configuration.runId, "verify_privacy_browser_image");
    await runDocker(configuration.dockerBinary, createLabImageSmokeArguments({
      image: configuration.brokerImage,
      runId: configuration.runId,
      kind: "broker",
    }), false, "smoke_broker");
    await runDocker(configuration.dockerBinary, createLabImageSmokeArguments({
      image: configuration.privacyEgressImage,
      runId: configuration.runId,
      kind: "privacy-egress",
      privacyEgressProxySha256: workerDist.privacyEgressProxySha256,
      dnsControlCliSha256: workerDist.dnsControlCliSha256,
      privacyEgressEntrypointSha256: workerDist.privacyEgressEntrypointSha256,
      recheckControlCliSha256: workerDist.recheckControlCliSha256,
      recheckControlServerSha256: workerDist.recheckControlServerSha256,
      recheckProbeSha256: workerDist.recheckProbeSha256,
      recheckProtocolSha256: workerDist.recheckProtocolSha256,
    }), false, "smoke_privacy_egress");
    await runDocker(configuration.dockerBinary, createLabImageSmokeArguments({
      image: configuration.privacyBrowserImage,
      runId: configuration.runId,
      kind: "privacy-browser",
      captureReaderSha256: workerDist.captureReaderSha256,
    }), false, "smoke_privacy_browser");
    process.stdout.write("Public audit lab test images built and configuration/certificate smoke passed.\n");
  } finally {
    await rm(contextDirectory, { recursive: true, force: true });
  }
}

export function createCurrentWorkerBuildArguments() {
  return ["--filter", "@desarrolloseguro/worker", "build"];
}

async function compileCurrentWorker(repositoryRoot) {
  await new Promise((resolve, reject) => {
    const child = spawn("pnpm", createCurrentWorkerBuildArguments(), {
      cwd: repositoryRoot,
      stdio: "inherit",
    });
    child.once("error", () => reject(new Error("lab_image_build_worker_compile_failed")));
    child.once("exit", (code) => {
      if (code !== 0) reject(new Error("lab_image_build_worker_compile_failed"));
      else resolve();
    });
  });
}

/** Copies only generated JavaScript runtime files, excluding tests and non-runtime files. */
export async function copyWorkerDist(sourceDirectory, destinationDirectory) {
  const rootMetadata = await lstat(sourceDirectory).catch(() => undefined);
  if (!rootMetadata?.isDirectory() || rootMetadata.isSymbolicLink()) {
    throw new Error("lab_image_build_worker_dist_invalid");
  }
  await mkdir(destinationDirectory, { recursive: true, mode: 0o700 });
  const state = {
    fileCount: 0,
    byteCount: 0,
    captureReaderSha256: undefined,
    privacyEgressProxySha256: undefined,
    dnsControlCliSha256: undefined,
    privacyEgressEntrypointSha256: undefined,
    recheckControlCliSha256: undefined,
    recheckControlServerSha256: undefined,
    recheckProbeSha256: undefined,
    recheckProtocolSha256: undefined,
  };
  await copyRuntimeDirectory(sourceDirectory, destinationDirectory, state);
  if (!Number.isSafeInteger(state.fileCount) || state.fileCount < 1 ||
      state.fileCount > MAX_WORKER_DIST_FILES || state.byteCount > MAX_WORKER_DIST_BYTES ||
      !/^[a-f0-9]{64}$/u.test(state.captureReaderSha256 ?? "") ||
      !/^[a-f0-9]{64}$/u.test(state.privacyEgressProxySha256 ?? "") ||
      !/^[a-f0-9]{64}$/u.test(state.dnsControlCliSha256 ?? "") ||
      [...PRIVACY_EGRESS_ARTIFACT_PATHS.values()].some((property) => !/^[a-f0-9]{64}$/u.test(state[property] ?? ""))) {
    throw new Error("lab_image_build_worker_dist_invalid");
  }
  return Object.freeze(state);
}

async function copyRuntimeDirectory(sourceDirectory, destinationDirectory, state) {
  for (const entry of await readdir(sourceDirectory, { withFileTypes: true })) {
    const sourcePath = join(sourceDirectory, entry.name);
    const destinationPath = join(destinationDirectory, entry.name);
    const metadata = await lstat(sourcePath);
    if (metadata.isSymbolicLink()) throw new Error("lab_image_build_worker_dist_invalid");
    if (metadata.isDirectory()) {
      await mkdir(destinationPath, { recursive: true, mode: 0o755 });
      await copyRuntimeDirectory(sourcePath, destinationPath, state);
      continue;
    }
    if (!metadata.isFile() || !entry.name.endsWith(".js") ||
        /\.(?:spec|test|fixture)\.js$/u.test(entry.name)) continue;
    state.fileCount += 1;
    state.byteCount += metadata.size;
    if (state.fileCount > MAX_WORKER_DIST_FILES || state.byteCount > MAX_WORKER_DIST_BYTES) {
      throw new Error("lab_image_build_worker_dist_invalid");
    }
    await copyFile(sourcePath, destinationPath);
    const artifactStateProperty = entry.name === CAPTURE_READER_DIST_PATH
      ? "captureReaderSha256"
      : PRIVACY_EGRESS_ARTIFACT_PATHS.get(entry.name);
    if (artifactStateProperty) {
      const contents = await readFile(destinationPath);
      const hash = createHash("sha256").update(contents).digest("hex");
      state[artifactStateProperty] = hash;
    }
  }
}

async function copyBuildFile(sourcePath, destinationPath) {
  const metadata = await lstat(sourcePath);
  if (!metadata.isFile() || metadata.isSymbolicLink()) throw new Error("lab_image_build_source_invalid");
  const contents = await readFile(sourcePath);
  await writeFile(destinationPath, contents, { mode: 0o444, flag: "wx" });
}

function assertImageRunLabel(dockerBinary, image, runId, stage) {
  return runDocker(dockerBinary, [
    "image", "inspect", "--format", `{{index .Config.Labels "${LAB_IMAGE_RUN_LABEL}"}}`, image,
  ], true, stage).then((label) => {
    if (label.trim() !== runId) throw new Error("lab_image_build_run_label_mismatch");
  });
}

function runDocker(dockerBinary, args, captureStdout = false, stage = "docker_command") {
  const failureCode = `lab_image_build_${stage}_failed`;
  return new Promise((resolve, reject) => {
    const child = spawn(dockerBinary, args, {
      stdio: captureStdout ? ["ignore", "pipe", "inherit"] : "inherit",
    });
    let stdout = "";
    if (captureStdout) child.stdout.on("data", (chunk) => {
      stdout += chunk.toString("utf8");
      if (stdout.length > 8 * 1024) child.kill("SIGTERM");
    });
    child.once("error", () => reject(new Error(failureCode)));
    child.once("exit", (code) => {
      if (code !== 0) reject(new Error(failureCode));
      else resolve(stdout);
    });
  });
}

async function main() {
  const configuration = resolveLabImageBuildConfiguration(normalizeLabImageBuildArguments(process.argv.slice(2)));
  await buildAndSmoke(configuration);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    const code = error instanceof Error && /^lab_image_build_[a-z_]+$/u.test(error.message)
      ? error.message
      : "lab_image_build_failed";
    process.stderr.write(`${code}\n`);
    process.exitCode = 1;
  });
}
