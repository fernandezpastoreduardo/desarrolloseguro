import assert from "node:assert/strict";
import { test } from "node:test";
import { Buffer } from "node:buffer";
import { EventEmitter } from "node:events";
import { access, mkdtemp, readFile, readdir, realpath, rm, symlink, writeFile, mkdir as fsMkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { createChromiumSmokeNetworkAddresses as createLabNetworkAddresses } from "./chromium-smoke-v2/network-addresses.mjs";

const WORKER_DIRECTORY = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const REPOSITORY_ROOT = resolve(WORKER_DIRECTORY, "../../..");
const LOCAL_PNPM_STORE = resolve(REPOSITORY_ROOT, "node_modules/.pnpm-store/v11");

async function exists(path) {
  try { await access(path); return true; } catch { return false; }
}

const RUN_ID = "123e4567-e89b-42d3-a456-426614174030";
const HOSTNAME = `scan-${RUN_ID}.example.net`;
const NEGATIVE_HOSTNAME = `scan-negative-${RUN_ID}.example.net`;
const FIXTURE_ALIAS = `public-audit-smoke-fixture-${RUN_ID}`;
const PROXY_ALIAS = "public-audit-smoke-proxy";
const BASE_IMAGE = "mcr.microsoft.com/playwright:v1.65.0-noble@sha256:9beb546099e11f52d62e505537914870e01a67e0e6b00ae41da4775324e73dbe";
const LAB_NETWORK_ADDRESSES = createLabNetworkAddresses([], RUN_ID);

test("certificate command contract creates a run-scoped CA and TLS server leaf without shell interpolation", async () => {
  const { createChromiumSmokeCertificatePlan, applyChromiumSmokeCertificatePlan } = await import("./chromium-smoke-v2/certificates.mjs");
  const plan = createChromiumSmokeCertificatePlan({ runId: RUN_ID, hostname: HOSTNAME, directory: "/tmp/smoke-run" });

  assert.equal(plan.caPrivateKeyPath, "/tmp/smoke-run/ca.key");
  assert.equal(plan.caCertificatePath, "/tmp/smoke-run/ca.pem");
  assert.equal(plan.leafPrivateKeyPath, "/tmp/smoke-run/leaf.key");
  assert.equal(plan.leafCertificatePath, "/tmp/smoke-run/leaf.pem");
  assert.equal(plan.commands.length > 0, true);
  assert.ok(plan.commands.every(({ command, args }) => command === "/usr/bin/openssl" && Array.isArray(args)));
  assert.ok(plan.commands.every(({ args }) => !args.some((arg) => String(arg).includes(";"))));
  assert.ok(plan.commands.every(({ args }) => !args.includes("-verify_hostname")));
  assert.ok(plan.commands.some(({ args }) => args.includes("-text")));
  assert.match(plan.leafExtensions, new RegExp(`subjectAltName=DNS:${HOSTNAME}`));
  assert.match(plan.caExtensions, /basicConstraints=critical,CA:TRUE/u);
  assert.match(plan.caExtensions, /keyUsage=critical,keyCertSign,cRLSign/u);
  assert.equal(plan.serverPurpose, "sslserver");
  assert.equal(plan.privateKeyFileMode, 0o600);
  assert.deepEqual(plan.validation, ["ca_chain", "leaf_chain", "server_purpose", "subject_alt_name"]);
  assert.equal(plan.umask, 0o077);
  assert.deepEqual(plan.files.map(({ path }) => path), ["/tmp/smoke-run/leaf.ext"]);
  assert.match(plan.files[0].contents, new RegExp(`subjectAltName=DNS:${HOSTNAME}`));
  assert.deepEqual(plan.chmod, [{ path: "/tmp/smoke-run/ca.key", mode: 0o600 }, { path: "/tmp/smoke-run/leaf.key", mode: 0o400 }, { path: "/tmp/smoke-run/leaf.pem", mode: 0o444 }]);
  assert.equal(plan.chown, undefined);
  const certificateOperations = [];
  const certificateResult = await applyChromiumSmokeCertificatePlan(plan, {
    mkdir: async (...args) => certificateOperations.push(["mkdir", ...args]),
    writeFile: async (...args) => certificateOperations.push(["write", ...args]),
    chmod: async (...args) => certificateOperations.push(["chmod", ...args]),
    execFile: async (...args) => {
      certificateOperations.push(["exec", ...args]);
      return args[1].includes("-text") ? { stdout: `X509v3 Subject Alternative Name:\n    DNS:${HOSTNAME}\n` } : { stdout: "certificates verified\n" };
    },
  });
  assert.equal(certificateResult.validated, true);
  assert.ok(certificateOperations.some(([operation, path]) => operation === "write" && path === "/tmp/smoke-run/leaf.ext"));
  assert.ok(certificateOperations.some(([operation, path, mode]) => operation === "chmod" && path === "/tmp/smoke-run/leaf.key" && mode === 0o400));
  assert.equal(certificateOperations.some(([operation]) => operation === "chown"), false);
});

test("V2 subnet allocator excludes inspected Docker networks and fails closed on malformed IPAM", async () => {
  const { createChromiumSmokeNetworkAddresses } = await import("./chromium-smoke-v2/network-addresses.mjs");
  const inventory = [{ IPAM: { Config: [{ Subnet: "10.240.0.0/16" }, { Subnet: "172.18.0.0/16" }] } }];
  const allocated = createChromiumSmokeNetworkAddresses(inventory, RUN_ID);
  assert.deepEqual(allocated, createChromiumSmokeNetworkAddresses(inventory, RUN_ID));
  assert.notEqual(allocated.fixture.subnet, allocated.browser.subnet);
  assert.ok([allocated.fixture.subnet, allocated.browser.subnet].every((candidate) => !candidate.startsWith("10.240.")));
  assert.throws(() => createChromiumSmokeNetworkAddresses([{ IPAM: { Config: [{ Subnet: "broken" }] } }], RUN_ID), /ipam/u);
});

test("Playwright bundle copies only the exact lockfile versions and verifies package tree hashes", async () => {
  const { createChromiumSmokePlaywrightBundle, inspectChromiumSmokePlaywrightBundle, chromiumSmokePackageTreeSha256 } = await import("./chromium-smoke-v2/playwright-bundle.mjs");
  const bundle = await createChromiumSmokePlaywrightBundle({
    repositoryRoot: REPOSITORY_ROOT,
    workerDirectory: WORKER_DIRECTORY,
    pnpmStoreDirectory: LOCAL_PNPM_STORE,
  });
  const context = await mkdtemp(resolve(tmpdir(), "public-audit-playwright-bundle-"));
  try {
    const manifest = bundle.manifest;
    assert.equal(manifest.packageVersions.playwright, "1.65.0");
    assert.equal(manifest.packageVersions["playwright-core"], "1.65.0");
    assert.match(manifest.lockfileSha256, /^[a-f0-9]{64}$/u);
    assert.match(manifest.packages.playwright.lockIntegrity, /^sha512-[A-Za-z0-9+/]+=*$/u);
    assert.match(manifest.packages["playwright-core"].lockIntegrity, /^sha512-[A-Za-z0-9+/]+=*$/u);
    assert.match(manifest.packages.playwright.treeSha256, /^[a-f0-9]{64}$/u);
    assert.match(manifest.packages["playwright-core"].treeSha256, /^[a-f0-9]{64}$/u);
    assert.equal(manifest.packages.playwright.treeSha256, "a623daab4c7001d903e67802bfa968be9d80558e76df9852320b8d08e952a294");
    assert.equal(manifest.packages["playwright-core"].treeSha256, "9b8405c602df821a519017e4aab4e1e86e5c0e1a4866f3e0f0698f3075d9568e");
    const copied = await bundle.copyToContext(context);
    assert.deepEqual((await readdir(resolve(context, "node_modules"))).sort(), ["playwright", "playwright-core"]);
    assert.deepEqual(copied.packageVersions, manifest.packageVersions);
    assert.deepEqual(copied.treeHashes, {
      playwright: manifest.packages.playwright.treeSha256,
      "playwright-core": manifest.packages["playwright-core"].treeSha256,
    });
    const copiedManifest = await inspectChromiumSmokePlaywrightBundle({ packageDirectory: resolve(context, "node_modules"), lockfileSha256: manifest.lockfileSha256 });
    assert.deepEqual(copiedManifest.packageVersions, manifest.packageVersions);
    const requireFromContext = createRequire(resolve(context, "package.json"));
    const playwrightEntry = requireFromContext.resolve("playwright");
    const coreEntry = requireFromContext.resolve("playwright-core");
    assert.equal(playwrightEntry, await realpath(resolve(context, "node_modules/playwright/index.js")));
    assert.equal(coreEntry, await realpath(resolve(context, "node_modules/playwright-core/index.js")));
    assert.match(await readFile(resolve(context, "playwright-bundle-manifest.json"), "utf8"), /"lockfileSha256":\s*"[a-f0-9]{64}"/u);
    const { verifyChromiumSmokePlaywrightBundle } = await import("./chromium-smoke-v2/verify-playwright-bundle.mjs");
    assert.deepEqual(await verifyChromiumSmokePlaywrightBundle(context), { verified: true, code: "playwright_bundle_verified" });
    const packageRoot = resolve(context, "symlink-package");
    const outsideFile = resolve(context, "outside-secret.txt");
    await fsMkdir(packageRoot);
    await writeFile(outsideFile, "outside");
    await symlink(outsideFile, resolve(packageRoot, "escape"));
    await assert.rejects(chromiumSmokePackageTreeSha256(packageRoot), /symlink/u);
  } finally {
    await rm(context, { recursive: true, force: true });
  }
});

test("temporary image context contains only the Dockerfile, V2 entrypoints, and verified Playwright packages", async () => {
  const { createChromiumSmokeBuildContext } = await import("./chromium-smoke-v2/build-context.mjs");
  const context = await createChromiumSmokeBuildContext({
    repositoryRoot: REPOSITORY_ROOT,
    workerDirectory: WORKER_DIRECTORY,
    pnpmStoreDirectory: LOCAL_PNPM_STORE,
  });
  try {
    assert.deepEqual((await readdir(context.root)).sort(), ["Dockerfile.chromium-smoke-v2", "node_modules", "playwright-bundle-manifest.json", "scripts"]);
    assert.deepEqual((await readdir(resolve(context.root, "node_modules"))).sort(), ["playwright", "playwright-core"]);
    assert.equal(await readFile(resolve(context.root, "Dockerfile.chromium-smoke-v2"), "utf8"), `${context.dockerfile}\n`);
    assert.ok(context.sourceFiles > 0);
    assert.deepEqual(context.manifest.packageVersions, { playwright: "1.65.0", "playwright-core": "1.65.0" });
    assert.equal(await exists(resolve(context.root, ".env")), false);
    assert.equal(await exists(resolve(context.root, ".pnpm-store")), false);
    assert.equal(await exists(resolve(context.root, "workspace")), false);
    assert.equal(context.mountWorkspace, false);
    assert.equal(context.mountPnpmStore, false);
  } finally {
    await context.destroy();
  }
});

test("proxy policy accepts only the positive and SAN-negative synthetic HTTPS CONNECT destinations", async () => {
  const { createChromiumSmokeProxyPolicy, authorizeChromiumSmokeProxyRequest } = await import("./chromium-smoke-v2/proxy-policy.mjs");
  const policy = createChromiumSmokeProxyPolicy({ runId: RUN_ID, fixtureAlias: FIXTURE_ALIAS, fixturePort: 8443 });

  assert.deepEqual(policy.allowedHosts, [HOSTNAME, NEGATIVE_HOSTNAME]);
  assert.equal(authorizeChromiumSmokeProxyRequest(policy, { method: "CONNECT", authority: `${HOSTNAME}:8443` }).allowed, true);
  assert.equal(authorizeChromiumSmokeProxyRequest(policy, { method: "CONNECT", authority: `${NEGATIVE_HOSTNAME}:8443` }).allowed, true);
  for (const request of [
    { method: "GET", authority: `${HOSTNAME}:8443` },
    { method: "CONNECT", authority: `${HOSTNAME}:443` },
    { method: "CONNECT", authority: "127.0.0.1:8443" },
    { method: "CONNECT", authority: "example.com:8443" },
    { method: "CONNECT", authority: `${HOSTNAME}:8443:extra` },
  ]) assert.equal(authorizeChromiumSmokeProxyRequest(policy, request).allowed, false);
  assert.equal(policy.destinationAlias, FIXTURE_ALIAS);
  assert.equal(policy.destinationPort, 8443);
  assert.equal(policy.hasExternalEgress, false);
});

test("Docker plan pins the existing local Playwright digest and gives each resource one exact role", async () => {
  const { createChromiumSmokeDockerPlan } = await import("./chromium-smoke-v2/docker-plan.mjs");
  const plan = createChromiumSmokeDockerPlan({ runId: RUN_ID, baseImage: BASE_IMAGE, certificateDirectory: "/tmp/smoke-run", networkAddresses: LAB_NETWORK_ADDRESSES, fixtureIdentity: { uid: 501, gid: 20 } });

  assert.equal(plan.baseImage, BASE_IMAGE);
  assert.ok(plan.buildArgs.includes("--pull=false"));
  assert.ok(plan.resources.every(({ labels }) => labels["org.desarrolloseguro.lab.run"] === RUN_ID && typeof labels["org.desarrolloseguro.lab.role"] === "string"));
  assert.deepEqual(plan.resources.map(({ role }) => role), ["fixture-network", "browser-network", "fixture", "proxy", "browser", "image-v2"]);
  assert.deepEqual(plan.sentinel.labels, { "org.desarrolloseguro.lab.sentinel": "preserve-until-verified" });
  assert.equal(plan.sentinel.labels.run, undefined);
  assert.equal(plan.cleanup.phases[0].includes("sentinel"), false);
  assert.deepEqual(plan.cleanup.phases[1], ["verify_sentinel_survived", "remove_sentinel_by_exact_identity", "verify_sentinel_absent"]);
  assert.equal(plan.resources.find(({ role }) => role === "image-v2").labels["org.desarrolloseguro.lab.run"], RUN_ID);
  assert.equal(plan.baseImageDisposition, "never_remove_shared_base_image");
  assert.deepEqual(plan.resources.find(({ role }) => role === "fixture").mounts.map(({ source }) => source), ["/tmp/smoke-run/leaf.pem", "/tmp/smoke-run/leaf.key"]);
  assert.ok(plan.resources.filter(({ type, role }) => type === "container" && role !== "fixture").every(({ user, memoryLimitBytes, cpuLimit, pidsLimit, publishedPorts }) => user === "10001:10001" && memoryLimitBytes > 0 && cpuLimit > 0 && pidsLimit > 0 && publishedPorts.length === 0));
  const fixtureResource = plan.resources.find(({ role }) => role === "fixture");
  assert.equal(fixtureResource.user, "501:20");
  assert.equal(fixtureResource.mounts[1].mode, 0o400);
  assert.equal(fixtureResource.mounts[1].readOnly, true);
  assert.throws(() => createChromiumSmokeDockerPlan({ runId: RUN_ID, baseImage: BASE_IMAGE, certificateDirectory: "/tmp/smoke-run", networkAddresses: LAB_NETWORK_ADDRESSES, fixtureIdentity: { uid: 0, gid: 20 } }), /identity/u);
  assert.throws(() => createChromiumSmokeDockerPlan({ runId: RUN_ID, baseImage: BASE_IMAGE, certificateDirectory: "/tmp/smoke-run", networkAddresses: LAB_NETWORK_ADDRESSES, fixtureIdentity: { uid: 501, gid: 65535 } }), /identity/u);
  assert.ok(plan.resources.find(({ role }) => role === "browser").tmpfs.some(({ target, sizeBytes }) => target === "/tmp" && sizeBytes > 0));
  assert.ok(plan.resources.find(({ role }) => role === "browser").tmpfs.some(({ target, sizeBytes }) => target === "/tmp/public-audit-lab-v2" && sizeBytes > 0));
  assert.ok(plan.resources.find(({ role }) => role === "browser").tmpfs.some(({ target, uid, gid }) => target === "/tmp/public-audit-lab-v2" && uid === 10001 && gid === 10001));
  assert.deepEqual(plan.resources.find(({ role }) => role === "browser").mounts, [{ source: "/tmp/smoke-run/ca.pem", target: "/run/public-audit-lab/ca.pem", readOnly: true, uid: 10001, gid: 10001, mode: 0o444 }]);
  assert.ok(plan.resources.find(({ role }) => role === "fixture").mounts.some(({ target, readOnly, uid, gid, mode }) => target.endsWith("/leaf.key") && readOnly && uid === 501 && gid === 20 && mode === 0o400));
  assert.equal(plan.resources.find(({ role }) => role === "fixture-network").resourceName, plan.names.fixtureNetwork);
  assert.equal(plan.resources.find(({ role }) => role === "browser-network").resourceName, plan.names.browserNetwork);
  assert.equal(plan.resources.find(({ role }) => role === "image-v2").resourceName, plan.names.image);
  assert.deepEqual(plan.cleanup.phases[0], plan.resources.map(({ resourceName }) => resourceName));
  const fixture = plan.resources.find(({ role }) => role === "fixture");
  const proxy = plan.resources.find(({ role }) => role === "proxy");
  const browser = plan.resources.find(({ role }) => role === "browser");
  assert.deepEqual(fixture.networks, [plan.names.fixtureNetwork]);
  assert.deepEqual(fixture.networkAliases[plan.names.fixtureNetwork], [plan.names.fixture]);
  assert.deepEqual(proxy.networks, [plan.names.browserNetwork]);
  assert.deepEqual(proxy.networkAliases[plan.names.browserNetwork], [PROXY_ALIAS]);
  assert.deepEqual(plan.proxyFixtureConnection, { networkName: plan.names.fixtureNetwork, containerName: plan.names.proxy, aliases: [] });
  assert.deepEqual(browser.networks, [plan.names.browserNetwork]);
  assert.deepEqual(browser.publishedPorts, []);
  assert.equal(browser.privileged, false);
  assert.equal(browser.readOnlyRootFs, true);
  assert.equal(browser.noNewPrivileges, true);
  assert.deepEqual(browser.capabilities, []);
  assert.equal(browser.nssHome, "/tmp/public-audit-lab-v2");
  assert.equal(browser.nssDatabase, "/tmp/public-audit-lab-v2/.local/share/pki/nssdb");
  assert.ok(fixture.mounts.every(({ target, readOnly }) => readOnly && target !== "/run/public-audit-lab/ca.key"));
  assert.ok(!JSON.stringify(plan).includes("docker.sock"));
  assert.ok(!JSON.stringify(plan).includes("workspace"));
  assert.ok(plan.networks.every(({ internal }) => internal === true));
  assert.equal(plan.networks.find(({ name }) => name === plan.names.fixtureNetwork).subnet, LAB_NETWORK_ADDRESSES.fixture.subnet);
  assert.equal(plan.resources.find(({ role }) => role === "proxy").networkAddresses[plan.names.browserNetwork], LAB_NETWORK_ADDRESSES.browser.proxy);
});

test("Chromium scenarios use NSS trust only and never configure TLS bypass", async () => {
  const { createChromiumSmokeScenarioPlan } = await import("./chromium-smoke-v2/chromium-scenarios.mjs");
  const scenarios = createChromiumSmokeScenarioPlan({ runId: RUN_ID, hostname: HOSTNAME, negativeHostname: NEGATIVE_HOSTNAME });

  assert.deepEqual(scenarios.map(({ name }) => name), ["trusted_ca_redirect", "untrusted_ca_rejected", "wrong_san_rejected"]);
  assert.deepEqual(scenarios.map(({ trustCa }) => trustCa), [true, false, true]);
  assert.ok(scenarios.every(({ args }) => !args.some((arg) => /ignore-certificate-errors|allow-insecure-localhost/u.test(arg))));
  assert.equal(scenarios[0].url, `https://${HOSTNAME}:8443/redirect`);
  assert.equal(scenarios[0].expectedFinalPath, "/final");
  assert.equal(scenarios[0].expectedRedirectStatus, 302);
  assert.equal(scenarios[0].expectedFinalStatus, 200);
  assert.equal(scenarios[0].scheme, "https");
  assert.equal(scenarios[1].hostname, HOSTNAME);
  assert.equal(scenarios[2].hostname, NEGATIVE_HOSTNAME);
  assert.equal(scenarios[2].trustCa, true);
  assert.equal(scenarios[2].expectedFailureCode, "tls_hostname_mismatch");
  assert.equal(new Set(scenarios.map(({ nssHome }) => nssHome)).size, 3);
  assert.ok(scenarios.every(({ nssHome }) => nssHome.startsWith("/tmp/public-audit-lab-v2/")));
  assert.ok(scenarios.every(({ processScope, profileCleanup }) => processScope === "new_browser_process" && profileCleanup === "remove_after_process"));
});

test("NSS bootstrap imports the lab CA into Chromium's exact inherited HOME", async () => {
  const { createChromiumSmokeNssPlan, applyChromiumSmokeNssPlan } = await import("./chromium-smoke-v2/nss-bootstrap.mjs");
  const plan = createChromiumSmokeNssPlan({ home: "/tmp/public-audit-lab-v2", caCertificatePath: "/run/public-audit-lab/ca.pem" });

  assert.equal(plan.home, "/tmp/public-audit-lab-v2");
  assert.equal(plan.database, "/tmp/public-audit-lab-v2/.local/share/pki/nssdb");
  assert.deepEqual(plan.commands.map(({ command, args }) => [command, args]), [
    ["/usr/bin/certutil", ["-N", "-d", "sql:/tmp/public-audit-lab-v2/.local/share/pki/nssdb", "--empty-password"]],
    ["/usr/bin/certutil", ["-A", "-d", "sql:/tmp/public-audit-lab-v2/.local/share/pki/nssdb", "-n", "Public Audit LAB V2 CA", "-t", "C,,", "-i", "/run/public-audit-lab/ca.pem"]],
    ["/usr/bin/certutil", ["-V", "-d", "sql:/tmp/public-audit-lab-v2/.local/share/pki/nssdb", "-n", "Public Audit LAB V2 CA", "-u", "L"]],
  ]);
  assert.deepEqual(plan.directories, [{ path: plan.database, mode: 0o700 }]);
  assert.deepEqual(plan.chromiumEnvironment, { HOME: plan.home, NSS_DB: plan.database });
  assert.equal(plan.chromiumInheritsBootstrapHome, true);
  const { createChromiumSmokeScenarioPlan } = await import("./chromium-smoke-v2/chromium-scenarios.mjs");
  const scenarios = createChromiumSmokeScenarioPlan({ runId: RUN_ID, hostname: HOSTNAME, negativeHostname: NEGATIVE_HOSTNAME });
  for (const scenario of scenarios) {
    const scenarioPlan = createChromiumSmokeNssPlan({ home: scenario.nssHome, caCertificatePath: "/run/public-audit-lab/ca.pem", trustCa: scenario.trustCa });
    assert.equal(scenarioPlan.home, scenario.nssHome);
    assert.equal(scenarioPlan.chromiumEnvironment.HOME, scenario.nssHome);
    assert.ok(scenarioPlan.database.startsWith(`${scenario.nssHome}/`));
    assert.equal(scenarioPlan.commands.some(({ args }) => args.includes("-A")), scenario.trustCa);
  }
  const operations = [];
  await applyChromiumSmokeNssPlan(plan, {
    mkdir: async (...args) => operations.push(["mkdir", ...args]),
    execFile: async (...args) => operations.push(["exec", ...args]),
  });
  assert.deepEqual(operations.map(([operation]) => operation), ["mkdir", "exec", "exec", "exec"]);
  assert.deepEqual(operations[0], ["mkdir", plan.database, { recursive: true, mode: 0o700 }]);
});

test("runner cleanup is ownership checked, leaves base image untouched, and reduces output to safe fields", async () => {
  const { createChromiumSmokeCleanupPlan, sanitizeChromiumSmokeDiagnostic } = await import("./chromium-smoke-v2/runner-contract.mjs");
  const { createChromiumSmokeDockerPlan } = await import("./chromium-smoke-v2/docker-plan.mjs");
  const cleanup = createChromiumSmokeCleanupPlan({ runId: RUN_ID });

  assert.ok(cleanup.every(({ operation }) => operation === "inspect_owned_then_remove"));
  assert.ok(cleanup.every(({ expectedRunId, expectedRole }) => expectedRunId === RUN_ID && expectedRole));
  assert.ok(cleanup.every(({ resourceType }) => resourceType !== "image_base"));
  assert.ok(cleanup.every(({ resourceName }) => !resourceName.includes("prune")));
  const dockerPlan = createChromiumSmokeDockerPlan({ runId: RUN_ID, baseImage: BASE_IMAGE, certificateDirectory: "/tmp/smoke-run", networkAddresses: LAB_NETWORK_ADDRESSES, fixtureIdentity: { uid: 501, gid: 20 } });
  assert.deepEqual(cleanup.map(({ resourceName }) => resourceName).sort(), dockerPlan.resources.map(({ resourceName }) => resourceName).sort());
  const diagnostic = sanitizeChromiumSmokeDiagnostic({
    stage: "tls_positive", code: "accepted", hostname: HOSTNAME, url: `https://${HOSTNAME}:8443/redirect`,
    privateKey: "PRIVATE KEY", stderr: "raw error", stack: "stack trace", payload: "page bytes", accepted: true,
  });
  assert.deepEqual(Object.keys(diagnostic).sort(), ["accepted", "code", "stage"].sort());
  assert.equal(JSON.stringify(diagnostic).includes(HOSTNAME), false);
  assert.equal(JSON.stringify(diagnostic).includes("PRIVATE KEY"), false);
  assert.equal(JSON.stringify(diagnostic).includes("raw error"), false);
  assert.deepEqual(diagnostic, { stage: "tls_positive", code: "accepted", accepted: true });
  assert.deepEqual(sanitizeChromiumSmokeDiagnostic({ stage: "nss", code: "nss_import_failed", accepted: false }), { stage: "nss", code: "nss_import_failed", accepted: false });
  assert.deepEqual(sanitizeChromiumSmokeDiagnostic({ stage: "browser", code: "browser_launch_failed", accepted: false }), { stage: "browser", code: "browser_launch_failed", accepted: false });
  assert.throws(() => sanitizeChromiumSmokeDiagnostic({ stage: "browser", code: "permission denied: /secret" }), /code/u);
  assert.throws(() => sanitizeChromiumSmokeDiagnostic({ stage: "unknown", code: "accepted" }), /stage/u);
  assert.throws(() => sanitizeChromiumSmokeDiagnostic({ stage: "tls_positive", code: "raw_error" }), /code/u);
});

test("HTTPS fixture exposes only deterministic redirect and final routes", async () => {
  const { createChromiumSmokeFixture } = await import("./chromium-smoke-v2/https-fixture.mjs");
  const fixture = createChromiumSmokeFixture({ hostname: HOSTNAME, certificatePath: "/run/public-audit-lab/leaf.pem", privateKeyPath: "/run/public-audit-lab/leaf.key" });
  assert.equal(fixture.listenHost, "0.0.0.0");
  assert.equal(fixture.port, 8443);
  assert.deepEqual(fixture.routes, [
    { method: "GET", path: "/redirect", status: 302, location: "/final" },
    { method: "GET", path: "/final", status: 200, body: "public-audit-lab-v2-final" },
  ]);
  assert.equal(fixture.tls.rejectUnauthorized, true);
  assert.equal(fixture.unknownRouteStatus, 404);
});

test("proxy server binds only the browser network and forwards allowlisted CONNECT to fixture alias", async () => {
  const { createChromiumSmokeProxyServerPlan, createChromiumSmokeProxyServer } = await import("./chromium-smoke-v2/proxy-server.mjs");
  const plan = createChromiumSmokeProxyServerPlan({ runId: RUN_ID, fixtureAlias: FIXTURE_ALIAS, fixturePort: 8443, browserNetworkAddress: LAB_NETWORK_ADDRESSES.browser.proxy });
  assert.equal(plan.listenHost, LAB_NETWORK_ADDRESSES.browser.proxy);
  assert.equal(plan.listenPort, 3128);
  assert.equal(plan.policy.destinationAlias, FIXTURE_ALIAS);
  assert.equal(plan.onDenied, "close_without_forwarding");
  assert.equal(plan.logs, "disabled");
  assert.equal(plan.forwardsClientHeaders, false);
  assert.equal(plan.resource.user, "10001:10001");
  assert.ok(plan.resource.memoryLimitBytes > 0);
  assert.ok(plan.resource.cpuLimit > 0);
  assert.ok(plan.resource.pidsLimit > 0);
  assert.equal(plan.resource.readOnlyRootFs, true);
  assert.deepEqual(plan.resource.capabilities, []);
  assert.ok(plan.resource.tmpfs.some(({ target, sizeBytes }) => target === "/tmp" && sizeBytes > 0));
  let upstreamConnectCount = 0;
  const server = await createChromiumSmokeProxyServer(plan, { connect: () => { upstreamConnectCount += 1; throw new Error("denied destination must not connect upstream"); } });
  let denialReply;
  server.emit("connect", { method: "CONNECT", url: "example.com:8443" }, { end: (reply) => { denialReply = reply; } }, Buffer.alloc(0));
  assert.match(denialReply, /^HTTP\/1\.1 403 Forbidden/u);
  assert.equal(upstreamConnectCount, 0);
});

test("Docker image and runner contracts use only V2 artifacts and explicit sentinel lifecycle", async () => {
  const { createChromiumSmokeImagePlan, createChromiumSmokeRunnerPlan } = await import("./chromium-smoke-v2/docker-runner.mjs");
  const image = createChromiumSmokeImagePlan({ baseImage: BASE_IMAGE, runId: RUN_ID, imageName: `desarrolloseguro-public-audit-smoke-v2:${RUN_ID}` });
  const runner = createChromiumSmokeRunnerPlan({ runId: RUN_ID, baseImage: BASE_IMAGE, fixtureIdentity: { uid: 501, gid: 20 } });
  assert.equal(image.dockerfilePath, "Dockerfile.chromium-smoke-v2");
  assert.equal(image.sourceDockerfilePath, "scripts/public-audit-lab/images/Dockerfile.chromium-smoke-v2");
  assert.equal(image.contextPath, "curated_temporary_context");
  assert.equal(image.labels["org.desarrolloseguro.lab.run"], RUN_ID);
  assert.equal(image.labels["org.desarrolloseguro.lab.role"], "image-v2");
  assert.match(image.dockerfile, /FROM mcr\.microsoft\.com\/playwright:v1\.65\.0-noble@sha256:/u);
  assert.match(image.dockerfile, /libnss3-tools/u);
  assert.match(image.dockerfile, /require\.resolve|verify-playwright-bundle/u);
  assert.match(image.dockerfile, /COPY node_modules\/playwright-core/u);
  assert.doesNotMatch(image.dockerfile, /pnpm install|npm install/u);
  assert.doesNotMatch(image.dockerfile, /--ignore-certificate-errors|curl|wget/u);
  assert.equal(await readFile(resolve(WORKER_DIRECTORY, image.sourceDockerfilePath), "utf8"), `${image.dockerfile}\n`);
  assert.equal(runner.pull, false);
  assert.equal(runner.networks.every(({ internal }) => internal), true);
  assert.equal(runner.browserHasWorkspaceMount, false);
  assert.equal(runner.browserHasDockerSocket, false);
  assert.deepEqual(runner.cleanupOrder, ["owned_containers", "owned_networks", "owned_image", "verify_no_run_resources", "verify_sentinel_present", "remove_sentinel_exact_id", "verify_sentinel_absent"]);
  assert.equal(runner.neverRunPrune, true);
});

test("Chromium launch contract uses proxy, separate per-scenario HOME, and normal TLS verification", async () => {
  const { createChromiumSmokeLaunchPlan } = await import("./chromium-smoke-v2/browser-entrypoint.mjs");
  const { createChromiumSmokeScenarioPlan } = await import("./chromium-smoke-v2/chromium-scenarios.mjs");
  const scenarios = createChromiumSmokeScenarioPlan({ runId: RUN_ID, hostname: HOSTNAME, negativeHostname: NEGATIVE_HOSTNAME });
  for (const scenario of scenarios) {
    const launch = createChromiumSmokeLaunchPlan({ scenario, proxyAlias: PROXY_ALIAS });
    assert.equal(launch.headless, true);
    assert.deepEqual(launch.environment, { HOME: scenario.nssHome, NSS_DB: `${scenario.nssHome}/.local/share/pki/nssdb` });
    assert.ok(launch.args.includes(`--proxy-server=http://${PROXY_ALIAS}:3128`));
    assert.ok(launch.args.every((arg) => !arg.startsWith("--user-data-dir=")));
    assert.ok(launch.args.every((arg) => !/ignore-certificate-errors|allow-insecure-localhost/u.test(arg)));
    assert.equal(launch.processScope, "new_browser_process");
  }
});

test("Chromium launch errors reduce to safe in-memory classes without retaining messages", async () => {
  const { classifyChromiumSmokeLaunchError, summarizeChromiumSmokeLaunchError } = await import("./chromium-smoke-v2/browser-entrypoint.mjs");
  assert.equal(classifyChromiumSmokeLaunchError(new Error("No usable sandbox! user namespace unavailable")), "browser_sandbox_unavailable");
  assert.equal(classifyChromiumSmokeLaunchError(new Error("Failed to move to new namespace: Operation not permitted")), "browser_sandbox_unavailable");
  assert.equal(classifyChromiumSmokeLaunchError(new Error("executable doesn't exist at /secret/chromium")), "browser_executable_missing");
  assert.equal(classifyChromiumSmokeLaunchError(new Error("EACCES permission denied /tmp/private-profile")), "browser_profile_permission_denied");
  assert.equal(classifyChromiumSmokeLaunchError(new Error("error while loading shared libraries: libnss3.so: cannot open shared object file")), "browser_shared_library_missing");
  assert.equal(classifyChromiumSmokeLaunchError(new Error("Resource temporarily unavailable (EMFILE)")), "browser_resource_exhausted");
  assert.equal(classifyChromiumSmokeLaunchError(new Error("DevToolsActivePort file doesn't exist")), "browser_process_start_failed");
  const missingExecutable = new Error("browser launch failed");
  missingExecutable.code = "ENOENT";
  assert.equal(classifyChromiumSmokeLaunchError(missingExecutable), "browser_executable_missing");
  const targetClosed = new Error("Target page, context or browser has been closed");
  targetClosed.name = "TargetClosedError";
  assert.equal(classifyChromiumSmokeLaunchError(targetClosed), "browser_target_closed");
  const timeout = new Error("operation timed out");
  timeout.code = "ETIMEDOUT";
  assert.equal(classifyChromiumSmokeLaunchError(timeout), "browser_launch_timeout");
  const invalidArguments = new TypeError("Unknown option passed to launch: badOption");
  assert.equal(classifyChromiumSmokeLaunchError(invalidArguments), "browser_launch_arguments_invalid");
  const unknown = new Error("sensitive arbitrary error containing secret material");
  assert.equal(classifyChromiumSmokeLaunchError(unknown), "browser_launch_failed");
  assert.equal(Object.keys(unknown).includes("safeCode"), false);
  assert.deepEqual(summarizeChromiumSmokeLaunchError(unknown), {
    nameClass: "Error",
    codeClass: "none",
    signatures: { sandbox: false, namespace: false, failed_launch: false, browser_closed: false, executable: false, permission: false, shared_library: false, resource: false, DevTools: false },
  });
  const signatures = summarizeChromiumSmokeLaunchError(new Error("Failed to launch: sandbox namespace permission denied; shared library missing; ENOMEM; DevToolsActivePort; browser has been closed; executable missing"));
  assert.deepEqual(signatures, {
    nameClass: "Error",
    codeClass: "none",
    signatures: { sandbox: true, namespace: true, failed_launch: true, browser_closed: true, executable: true, permission: true, shared_library: true, resource: true, DevTools: true },
  });
  const coded = new Error("safe");
  coded.name = "TimeoutError";
  coded.code = "ETIMEDOUT";
  assert.equal(summarizeChromiumSmokeLaunchError(coded).nameClass, "TimeoutError");
  assert.equal(summarizeChromiumSmokeLaunchError(coded).codeClass, "ETIMEDOUT");
  const privateCode = new Error("safe");
  privateCode.code = "/private/path";
  assert.equal(summarizeChromiumSmokeLaunchError(privateCode).codeClass, "Other");
  const { sanitizeChromiumSmokeDiagnostic } = await import("./chromium-smoke-v2/runner-contract.mjs");
  const projected = sanitizeChromiumSmokeDiagnostic({ stage: "browser", code: "browser_launch_failed", accepted: false, launchError: signatures, message: "secret" });
  assert.deepEqual(projected, {
    stage: "browser", code: "browser_launch_failed", accepted: false,
    launchError: { nameClass: "Error", codeClass: "none", signatures: { sandbox: true, namespace: true, failed_launch: true, browser_closed: true, executable: true, permission: true, shared_library: true, resource: true, DevTools: true } },
  });
  assert.equal(JSON.stringify(projected).includes("Failed to launch"), false);
  assert.throws(() => sanitizeChromiumSmokeDiagnostic({ stage: "browser", code: "browser_launch_failed", launchError: { ...signatures, message: "secret" } }), /fields/u);
  assert.throws(() => classifyChromiumSmokeLaunchError("not an error object"), /error/u);
});

test("Chromium readiness probe is bounded to the allowlisted proxy and synthetic fixture CONNECT", async () => {
  const { createChromiumSmokeReadinessProbePlan } = await import("./chromium-smoke-v2/browser-entrypoint.mjs");
  const plan = createChromiumSmokeReadinessProbePlan({
    proxyAddress: PROXY_ALIAS,
    proxyPort: 3128,
    fixtureHostname: HOSTNAME,
    fixturePort: 8443,
  });
  assert.equal(plan.request, `CONNECT ${HOSTNAME}:8443 HTTP/1.1\r\nHost: ${HOSTNAME}:8443\r\n\r\n`);
  assert.equal(plan.attempts, 8);
  assert.equal(plan.intervalMs, 500);
  assert.equal(plan.timeoutMs, 500);
  assert.ok(plan.attempts * (plan.intervalMs + plan.timeoutMs) <= 8000);
  assert.equal(plan.proxyAddress, PROXY_ALIAS);
  assert.throws(() => createChromiumSmokeReadinessProbePlan({ proxyAddress: "example.com", proxyPort: 3128, fixtureHostname: HOSTNAME, fixturePort: 8443 }), /proxyAddress/u);
  assert.throws(() => createChromiumSmokeReadinessProbePlan({ proxyAddress: PROXY_ALIAS, proxyPort: 3128, fixtureHostname: "example.invalid", fixturePort: 8443 }), /fixtureHostname/u);
});

test("readiness probe retries only the synthetic CONNECT and returns safe proxy/fixture readiness", async () => {
  const { createChromiumSmokeReadinessProbePlan, probeChromiumSmokeProxyFixtureReadiness } = await import("./chromium-smoke-v2/browser-entrypoint.mjs");
  const plan = createChromiumSmokeReadinessProbePlan({ proxyAddress: PROXY_ALIAS, proxyPort: 3128, fixtureHostname: HOSTNAME, fixturePort: 8443 });
  let attempts = 0;
  const connect = (port, address) => {
    assert.equal(port, 3128);
    assert.equal(address, PROXY_ALIAS);
    attempts += 1;
    const socket = new EventEmitter();
    socket.write = (request) => {
      assert.equal(request, plan.request);
      globalThis.setTimeout(() => socket.emit("data", Buffer.from("HTTP/1.1 200 Connection Established\r\n\r\n")), 0);
    };
    socket.destroy = () => {};
    globalThis.setTimeout(() => attempts < 3 ? socket.emit("error", new Error("transient")) : socket.emit("connect"), 0);
    return socket;
  };
  const result = await probeChromiumSmokeProxyFixtureReadiness(plan, { connect, sleep: async () => {} });
  assert.equal(attempts, 3);
  assert.deepEqual(result.map(({ stage, code, accepted }) => ({ stage, code, accepted })), [
    { stage: "proxy", code: "proxy_ready", accepted: true },
    { stage: "fixture", code: "fixture_ready", accepted: true },
  ]);
});

test("readiness probe distinguishes proxy-unavailable from fixture-unavailable without raw errors", async () => {
  const { createChromiumSmokeReadinessProbePlan, probeChromiumSmokeProxyFixtureReadiness } = await import("./chromium-smoke-v2/browser-entrypoint.mjs");
  const plan = createChromiumSmokeReadinessProbePlan({ proxyAddress: PROXY_ALIAS, proxyPort: 3128, fixtureHostname: HOSTNAME, fixturePort: 8443 });
  const noProxy = await probeChromiumSmokeProxyFixtureReadiness(plan, {
    connect: () => { const socket = new EventEmitter(); socket.destroy = () => {}; globalThis.setTimeout(() => socket.emit("error", new Error("sensitive socket failure")), 0); return socket; },
    sleep: async () => {},
  });
  assert.deepEqual(noProxy.map(({ stage, code, accepted }) => ({ stage, code, accepted })), [
    { stage: "proxy", code: "proxy_unavailable", accepted: false },
    { stage: "fixture", code: "fixture_unavailable", accepted: false },
  ]);
  const noFixture = await probeChromiumSmokeProxyFixtureReadiness(plan, {
    connect: () => {
      const socket = new EventEmitter();
      socket.destroy = () => {};
      socket.write = () => globalThis.setTimeout(() => socket.emit("data", Buffer.from("HTTP/1.1 502 Bad Gateway\r\n\r\n")), 0);
      globalThis.setTimeout(() => socket.emit("connect"), 0);
      return socket;
    },
    sleep: async () => {},
  });
  assert.deepEqual(noFixture.map(({ stage, code, accepted }) => ({ stage, code, accepted })), [
    { stage: "proxy", code: "proxy_ready", accepted: true },
    { stage: "fixture", code: "fixture_unavailable", accepted: false },
  ]);
  assert.equal(JSON.stringify([...noProxy, ...noFixture]).includes("sensitive socket failure"), false);
});

test("Docker composition builds V2, starts fixture/proxy/browser in order, validates evidence, then cleans only owned resources", async () => {
  const { runChromiumSmokeLabV2 } = await import("./chromium-smoke-v2/run-smoke-lab-v2.mjs");
  const events = [];
  const resources = new Map();
  const resultLines = [
    { stage: "proxy", code: "proxy_ready", accepted: true },
    { stage: "fixture", code: "fixture_ready", accepted: true },
    { stage: "tls_positive", code: "redirect_302_final_200", accepted: true },
    { stage: "tls_untrusted", code: "tls_untrusted_ca", accepted: true },
    { stage: "tls_san", code: "tls_hostname_mismatch", accepted: true },
    { stage: "proxy", code: "proxy_denied", accepted: true },
    { stage: "egress", code: "egress_blocked", accepted: true },
  ];
  let browserExitCode = 0;
  let browserStartsExited = false;
  let browserOutputLines = resultLines;
  const cli = {
    sentinelPresent: false,
    async listNetworks() { events.push("listNetworks"); return []; },
    async verifyBaseImagePresent(image) { events.push("base:verify"); assert.equal(image, BASE_IMAGE); return { present: true }; },
    async createSentinel() { events.push("sentinel:create"); this.sentinelPresent = true; return { created: true, name: `public-audit-smoke-sentinel-${RUN_ID}`, id: "sentinel-id" }; },
    async inspectSentinelById() { return this.sentinelPresent ? { id: "sentinel-id", name: `public-audit-smoke-sentinel-${RUN_ID}`, sentinel: true } : { absent: true }; },
    async removeSentinelById(id) { events.push(`sentinel:remove:${id}`); this.sentinelPresent = false; return { removed: true }; },
    async build(image, context) { events.push("image:build"); assert.equal(context, "/tmp/safe-context"); resources.set(image.imageName, { name: image.imageName, runId: RUN_ID, role: "image-v2" }); return { built: true }; },
    async createNetwork(network) { events.push(`network:create:${network.name}`); resources.set(network.name, { ...network, id: network.name, runId: RUN_ID, role: network.name.includes("fixture") ? "fixture-network" : "browser-network", internal: true, subnets: [network.subnet] }); return { created: true, name: network.name }; },
    async createContainer({ resource }) { events.push(`container:create:${resource.role}`); resources.set(resource.resourceName, { ...resource, id: resource.resourceName, name: resource.resourceName, runId: RUN_ID, image: `desarrolloseguro-public-audit-smoke-v2:${RUN_ID}`, networks: Object.fromEntries(resource.networks.map((name) => [name, { ipAddress: resource.networkAddresses[name] }])), publishedPorts: 0 }); return { created: true, name: resource.resourceName, role: resource.role }; },
    async startContainer(resource, options = {}) {
      events.push(`container:start:${resource.role}`);
      if (options.attachOutput && browserStartsExited) {
        resources.get(resource.resourceName).state = "exited";
        resources.get(resource.resourceName).browserOutput = true;
        return { started: false, role: resource.role, state: "exited", exitCode: browserExitCode };
      }
      resources.get(resource.resourceName).state = "running";
      if (options.attachOutput) resources.get(resource.resourceName).browserOutput = true;
      return { started: true, role: resource.role, state: "running" };
    },
    async connectNetwork(networkName, containerName, options) { events.push(`network:connect:${containerName}`); resources.get(containerName).networks[networkName] = { ipAddress: options.ip }; return { connected: true }; },
    async waitContainer(resource) { events.push(`container:wait:${resource.role}`); resources.get(resource.resourceName).state = "exited"; return { exitCode: browserExitCode, state: "exited", role: resource.role }; },
    async readContainerOutput(resource) { return resource.role === "browser" ? browserOutputLines : [{ stage: resource.role, code: resource.role === "fixture" ? "fixture_ready" : "proxy_ready", accepted: true }]; },
    async inspectResource(kind, name) { const resource = resources.get(name); return resource && (kind === "container" || kind === "network" || kind === "image") ? resource : null; },
    async stopContainer(resource) { events.push(`container:stop:${resource.role}`); return { stopped: true }; },
    async removeOwnedResource({ name, role }) { events.push(`remove:${role}`); resources.delete(name); return { removed: true }; },
    async verifyResourceAbsent({ name, role }) {
      events.push(`verify-absent:${role}`);
      return resources.has(name) ? { absent: false, role } : { absent: true };
    },
  };
  const result = await runChromiumSmokeLabV2({ runId: RUN_ID, baseImage: BASE_IMAGE }, {
    cli,
    createCertificates: async () => ({ directory: "/tmp/safe-certificates", destroy: async () => events.push("certificates:remove") }),
    createBuildContext: async () => ({ root: "/tmp/safe-context", destroy: async () => events.push("context:remove") }),
  });
  assert.equal(result.accepted, true, JSON.stringify({ result, events }));
  assert.ok(events.indexOf("sentinel:create") < events.findIndex((event) => event.startsWith("network:create:")));
  assert.ok(events.indexOf("base:verify") < events.indexOf("sentinel:create"));
  assert.ok(events.indexOf("image:build") < events.indexOf("container:create:fixture"));
  const proxyNetworkConnect = events.findIndex((event) => event.startsWith("network:connect:public-audit-smoke-proxy-"));
  assert.ok(events.indexOf("container:create:proxy") < proxyNetworkConnect);
  assert.ok(proxyNetworkConnect < events.indexOf("container:create:browser"));
  assert.ok(events.indexOf("remove:browser") < events.indexOf("remove:proxy"));
  assert.ok(events.indexOf("remove:fixture") < events.indexOf("remove:browser-network"));
  assert.ok(events.indexOf("verify-absent:image-v2") > events.indexOf("remove:image-v2"));
  assert.ok(events.indexOf("verify-absent:fixture-network") < events.indexOf("sentinel:remove:sentinel-id"));
  assert.equal(events.filter((event) => event.startsWith("verify-absent:")).length, 6);
  assert.ok(events.indexOf("sentinel:remove:sentinel-id") > events.indexOf("remove:fixture-network"));
  assert.ok(events.includes("context:remove") && events.includes("certificates:remove"));

  browserExitCode = 1;
  browserStartsExited = true;
  browserOutputLines = [{ stage: "nss", code: "nss_import_failed", accepted: false }];
  const failedRunStart = events.length;
  const failedResult = await runChromiumSmokeLabV2({ runId: RUN_ID, baseImage: BASE_IMAGE }, {
    cli,
    createCertificates: async () => ({ directory: "/tmp/safe-certificates", destroy: async () => {} }),
    createBuildContext: async () => ({ root: "/tmp/safe-context", destroy: async () => {} }),
  });
  assert.equal(failedResult.accepted, false);
  assert.deepEqual(failedResult.diagnostics.find(({ stage }) => stage === "nss"), { stage: "nss", code: "nss_import_failed", accepted: false });
  const failedRunEvents = events.slice(failedRunStart);
  assert.ok(failedRunEvents.includes("remove:browser"));
  assert.equal(failedRunEvents.includes("container:stop:browser"), false);
});

test("container start timeout and output-limit errors map to stable allowlisted diagnostics", async () => {
  const { runChromiumSmokeLabV2 } = await import("./chromium-smoke-v2/run-smoke-lab-v2.mjs");
  for (const [errorCode, expectedCode] of [
    ["chromium_smoke_docker_container_command_timeout", "container_command_timeout"],
    ["chromium_smoke_docker_container_output_limit_exceeded", "container_output_limit"],
  ]) {
    let sentinel = false;
    const cli = {
      async listNetworks() { return []; },
      async verifyBaseImagePresent() { return { present: true }; },
      async createSentinel() { sentinel = true; return { created: true, name: `public-audit-smoke-sentinel-${RUN_ID}`, id: "sentinel-id" }; },
      async inspectSentinelById(id) { return sentinel ? { id, name: `public-audit-smoke-sentinel-${RUN_ID}`, sentinel: true } : { absent: true }; },
      async inspectSentinelByName() { return sentinel ? { id: "sentinel-id", name: `public-audit-smoke-sentinel-${RUN_ID}`, sentinel: true } : { absent: true }; },
      async removeSentinelById() { sentinel = false; },
      async createNetwork() {},
      async build() {},
      async createContainer() {},
      async startContainer() { throw new Error(errorCode); },
      async removeOwnedResource() { return { absent: true }; },
      async verifyResourceAbsent() { return { absent: true }; },
    };
    const result = await runChromiumSmokeLabV2({ runId: RUN_ID, baseImage: BASE_IMAGE }, {
      cli,
      createCertificates: async () => ({ directory: "/tmp/safe-certificates", destroy: async () => {} }),
      createBuildContext: async () => ({ root: "/tmp/safe-context", destroy: async () => {} }),
    });
    assert.ok(result.diagnostics.some(({ stage, code, accepted }) => stage === "fixture" && code === expectedCode && accepted === false));
  }
});

test("SIGINT or SIGTERM observed after a bounded mutation enters cleanup before creating the next resource", async () => {
  const { runChromiumSmokeLabV2 } = await import("./chromium-smoke-v2/run-smoke-lab-v2.mjs");
  const controller = new globalThis.AbortController();
  const events = [];
  let sentinel = false;
  const cli = {
    async listNetworks() { return []; },
    async verifyBaseImagePresent() { events.push("base:verified"); return { present: true }; },
    async createSentinel() { sentinel = true; events.push("sentinel:create"); controller.abort(); return { created: true, name: `public-audit-smoke-sentinel-${RUN_ID}`, id: "sentinel-id" }; },
    async createNetwork() { events.push("network:create"); throw new Error("must not create a network after signal"); },
    async removeOwnedResource() { return { absent: true }; },
    async verifyResourceAbsent() { return { absent: true }; },
    async inspectSentinelById(id) { return sentinel ? { id, name: `public-audit-smoke-sentinel-${RUN_ID}`, sentinel: true } : { absent: true }; },
    async inspectSentinelByName() { return sentinel ? { id: "sentinel-id", name: `public-audit-smoke-sentinel-${RUN_ID}`, sentinel: true } : null; },
    async removeSentinelById() { sentinel = false; events.push("sentinel:remove"); return { removed: true }; },
  };
  const result = await runChromiumSmokeLabV2({ runId: RUN_ID, baseImage: BASE_IMAGE, signal: controller.signal }, {
    cli,
    createCertificates: async () => ({ directory: "/tmp/safe-certificates", destroy: async () => {} }),
    createBuildContext: async () => ({ root: "/tmp/safe-context", destroy: async () => {} }),
  });
  assert.equal(result.accepted, false);
  assert.equal(events.includes("network:create"), false);
  assert.equal(events.includes("sentinel:remove"), true);
  assert.equal(sentinel, false);
});

test("cleanup failure preserves the sentinel and reports incomplete cleanup", async () => {
  const { runChromiumSmokeLabV2 } = await import("./chromium-smoke-v2/run-smoke-lab-v2.mjs");
  let sentinel = false;
  let sentinelRemoved = false;
  let failedNetworkName;
  const cli = {
    async listNetworks() { return []; },
    async verifyBaseImagePresent() { return { present: true }; },
    async createSentinel() { sentinel = true; return { created: true, name: `public-audit-smoke-sentinel-${RUN_ID}`, id: "sentinel-id" }; },
    async createNetwork(network) { failedNetworkName = network.name; throw new Error("partial network create failure"); },
    async removeOwnedResource({ name }) {
      if (name === failedNetworkName) throw new Error("cannot verify removal");
      return { absent: true };
    },
    async verifyResourceAbsent() { return { absent: true }; },
    async inspectSentinelById(id) { return sentinel ? { id, name: `public-audit-smoke-sentinel-${RUN_ID}`, sentinel: true } : { absent: true }; },
    async inspectSentinelByName() { return sentinel ? { id: "sentinel-id", name: `public-audit-smoke-sentinel-${RUN_ID}`, sentinel: true } : null; },
    async removeSentinelById() { sentinelRemoved = true; sentinel = false; return { removed: true }; },
  };
  const result = await runChromiumSmokeLabV2({ runId: RUN_ID, baseImage: BASE_IMAGE }, {
    cli,
    createCertificates: async () => ({ directory: "/tmp/safe-certificates", destroy: async () => {} }),
    createBuildContext: async () => ({ root: "/tmp/safe-context", destroy: async () => {} }),
  });
  assert.equal(result.accepted, false);
  assert.equal(sentinelRemoved, false);
  assert.equal(sentinel, true);
  assert.ok(result.diagnostics.some(({ stage, code, accepted }) => stage === "cleanup" && code === "resource_cleanup_failed" && accepted === false));
});

test("failed sentinel creation recovers by exact name and accepts an explicit absence", async () => {
  const { runChromiumSmokeLabV2 } = await import("./chromium-smoke-v2/run-smoke-lab-v2.mjs");
  const events = [];
  const cli = {
    async listNetworks() { return []; },
    async verifyBaseImagePresent() { return { present: true }; },
    async createSentinel() { throw new Error("creation result lost after daemon response"); },
    async inspectSentinelByName(name) { events.push(`sentinel:inspect-name:${name}`); return { absent: true }; },
    async removeOwnedResource() { return { absent: true }; },
    async verifyResourceAbsent() { return { absent: true }; },
  };
  const result = await runChromiumSmokeLabV2({ runId: RUN_ID, baseImage: BASE_IMAGE }, {
    cli,
    createCertificates: async () => ({ directory: "/tmp/safe-certificates", destroy: async () => {} }),
    createBuildContext: async () => ({ root: "/tmp/safe-context", destroy: async () => {} }),
  });
  assert.equal(result.accepted, false);
  assert.equal(events[0], `sentinel:inspect-name:public-audit-smoke-sentinel-${RUN_ID}`);
  assert.equal(result.diagnostics.at(-1).code, "cleanup_complete");
});

test("an exited fixture reports fixture_unavailable and prevents proxy/browser launch", async () => {
  const { runChromiumSmokeLabV2 } = await import("./chromium-smoke-v2/run-smoke-lab-v2.mjs");
  const events = [];
  let sentinel = false;
  const cli = {
    async listNetworks() { return []; },
    async verifyBaseImagePresent() { return { present: true }; },
    async createSentinel() { sentinel = true; return { created: true, name: `public-audit-smoke-sentinel-${RUN_ID}`, id: "sentinel-id" }; },
    async inspectSentinelById(id) { return sentinel ? { id, name: `public-audit-smoke-sentinel-${RUN_ID}`, sentinel: true } : { absent: true }; },
    async inspectSentinelByName() { return sentinel ? { id: "sentinel-id", name: `public-audit-smoke-sentinel-${RUN_ID}`, sentinel: true } : { absent: true }; },
    async removeSentinelById() { sentinel = false; },
    async createNetwork() {},
    async build() {},
    async createContainer({ resource }) { events.push(`create:${resource.role}`); },
    async startContainer(resource) { events.push(`start:${resource.role}`); return { started: false, role: resource.role, state: "exited", exitCode: 1 }; },
    async removeOwnedResource() { return { absent: true }; },
    async verifyResourceAbsent() { return { absent: true }; },
  };
  const result = await runChromiumSmokeLabV2({ runId: RUN_ID, baseImage: BASE_IMAGE }, {
    cli,
    createCertificates: async () => ({ directory: "/tmp/safe-certificates", destroy: async () => {} }),
    createBuildContext: async () => ({ root: "/tmp/safe-context", destroy: async () => {} }),
  });
  assert.equal(result.accepted, false);
  assert.ok(result.diagnostics.some(({ stage, code, accepted }) => stage === "fixture" && code === "fixture_unavailable" && accepted === false));
  assert.deepEqual(events, ["create:fixture", "start:fixture"]);
  assert.equal(sentinel, false);
});

test("missing base digest fails before sentinel or network creation", async () => {
  const { runChromiumSmokeLabV2 } = await import("./chromium-smoke-v2/run-smoke-lab-v2.mjs");
  const events = [];
  const cli = {
    async listNetworks() { return []; },
    async verifyBaseImagePresent() { events.push("base:verify"); return { present: false }; },
    async createSentinel() { events.push("sentinel:create"); throw new Error("must not create sentinel"); },
    async createNetwork() { events.push("network:create"); },
  };
  const result = await runChromiumSmokeLabV2({ runId: RUN_ID, baseImage: BASE_IMAGE }, {
    cli,
    createCertificates: async () => ({ directory: "/tmp/safe-certificates", destroy: async () => {} }),
    createBuildContext: async () => ({ root: "/tmp/safe-context", destroy: async () => {} }),
  });
  assert.equal(result.accepted, false);
  assert.deepEqual(events, ["base:verify"]);
  assert.equal(result.diagnostics[0].stage, "base_image");
});

test("Docker build reports only the allowlisted dependency class, never stderr", async () => {
  const { runChromiumSmokeLabV2 } = await import("./chromium-smoke-v2/run-smoke-lab-v2.mjs");
  let sentinel = false;
  const cli = {
    async listNetworks() { return []; },
    async verifyBaseImagePresent() { return { present: true }; },
    async createSentinel() { sentinel = true; return { created: true, name: `public-audit-smoke-sentinel-${RUN_ID}`, id: "sentinel-id" }; },
    async createNetwork() {},
    async build() { throw new Error("chromium_smoke_docker_build_dependency_unavailable"); },
    async removeOwnedResource() { return { absent: true }; },
    async verifyResourceAbsent() { return { absent: true }; },
    async inspectSentinelById(id) { return sentinel ? { id, name: `public-audit-smoke-sentinel-${RUN_ID}`, sentinel: true } : { absent: true }; },
    async inspectSentinelByName() { return sentinel ? { id: "sentinel-id", name: `public-audit-smoke-sentinel-${RUN_ID}`, sentinel: true } : { absent: true }; },
    async removeSentinelById() { sentinel = false; },
  };
  const result = await runChromiumSmokeLabV2({ runId: RUN_ID, baseImage: BASE_IMAGE }, {
    cli,
    createCertificates: async () => ({ directory: "/tmp/safe-certificates", destroy: async () => {} }),
    createBuildContext: async () => ({ root: "/tmp/safe-context", destroy: async () => {} }),
  });
  assert.deepEqual(result.diagnostics[0], { stage: "image_build", code: "image_build_dependency_unavailable", accepted: false });
  assert.equal(JSON.stringify(result).includes("stderr"), false);
});

test("signal during bounded browser wait stops it promptly and then cleans owned resources", async () => {
  const { runChromiumSmokeLabV2 } = await import("./chromium-smoke-v2/run-smoke-lab-v2.mjs");
  const controller = new globalThis.AbortController();
  const events = [];
  const resultLines = [
    { stage: "proxy", code: "proxy_ready", accepted: true },
    { stage: "fixture", code: "fixture_ready", accepted: true },
    { stage: "tls_positive", code: "redirect_302_final_200", accepted: true },
    { stage: "tls_untrusted", code: "tls_untrusted_ca", accepted: true },
    { stage: "tls_san", code: "tls_hostname_mismatch", accepted: true },
    { stage: "proxy", code: "proxy_denied", accepted: true },
    { stage: "egress", code: "egress_blocked", accepted: true },
  ];
  let sentinel = false;
  const resources = new Map();
  const cli = {
    async listNetworks() { return []; },
    async verifyBaseImagePresent() { return { present: true }; },
    async createSentinel() { sentinel = true; return { created: true, name: `public-audit-smoke-sentinel-${RUN_ID}`, id: "sentinel-id" }; },
    async inspectSentinelById(id) { return sentinel ? { id, name: `public-audit-smoke-sentinel-${RUN_ID}`, sentinel: true } : { absent: true }; },
    async inspectSentinelByName() { return sentinel ? { id: "sentinel-id", name: `public-audit-smoke-sentinel-${RUN_ID}`, sentinel: true } : { absent: true }; },
    async removeSentinelById(id) { events.push(`sentinel:remove:${id}`); sentinel = false; return { removed: true }; },
    async createNetwork(network) { resources.set(network.name, { ...network, id: network.name, runId: RUN_ID, role: network.name.includes("fixture-net") ? "fixture-network" : "browser-network", internal: true, name: network.name }); },
    async build(image) { resources.set(image.imageName, { id: image.imageName, name: image.imageName, runId: RUN_ID, role: "image-v2" }); },
    async createContainer({ resource }) { resources.set(resource.resourceName, { ...resource, id: resource.resourceName, name: resource.resourceName, runId: RUN_ID, image: `desarrolloseguro-public-audit-smoke-v2:${RUN_ID}`, networks: Object.fromEntries(resource.networks.map((name) => [name, { ipAddress: resource.networkAddresses[name] }])), publishedPorts: 0, state: "created" }); },
    async startContainer(resource) { resources.get(resource.resourceName).state = "running"; return { started: true, role: resource.role, state: "running" }; },
    async connectNetwork(name, container, { ip }) { resources.get(container).networks[name] = { ipAddress: ip }; },
    async waitContainer(_resource, { signal }) {
      globalThis.setTimeout(() => controller.abort(), 0);
      return new Promise((_resolve, reject) => signal.addEventListener("abort", () => reject(new Error("chromium_smoke_docker_command_aborted")), { once: true }));
    },
    async readContainerOutput() { return resultLines; },
    async inspectResource(_kind, name) { return resources.get(name); },
    async stopContainer(resource) { events.push(`container:stop:${resource.role}`); resources.get(resource.resourceName).state = "exited"; return { stopped: true }; },
    async removeOwnedResource({ name }) { resources.delete(name); return { removed: true }; },
    async verifyResourceAbsent({ name }) { return { absent: !resources.has(name) }; },
  };
  const result = await runChromiumSmokeLabV2({ runId: RUN_ID, baseImage: BASE_IMAGE, signal: controller.signal }, {
    cli,
    createCertificates: async () => ({ directory: "/tmp/safe-certificates", destroy: async () => {} }),
    createBuildContext: async () => ({ root: "/tmp/safe-context", destroy: async () => {} }),
  });
  assert.equal(result.accepted, false);
  assert.ok(events.includes("container:stop:browser"));
  assert.ok(events.includes("sentinel:remove:sentinel-id"));
});
