import { spawn } from "node:child_process";
import { createHash, X509Certificate } from "node:crypto";
import { readFileSync } from "node:fs";
import { access, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { createRequire } from "node:module";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { createServer } from "node:net";
import { createLighthouseStaticServer } from "./lighthouse-static-server.mjs";

export const REQUIRED_CATEGORIES = [
  "performance",
  "accessibility",
  "best-practices",
];
// SEO remains informational while the explicitly noindex /app/ policy is in force.
export const INFORMATIONAL_CATEGORIES = ["seo"];
export const MINIMUM_SCORE = 96;
export const LIGHTHOUSE_TARGETS = [
  { label: "portal", path: "/app/" },
  { label: "v2", path: "/app/v2/" },
];

export function lighthouseChromeFlags({
  ci = process.env.CI === "true",
  platform = process.platform,
  testCertificateSpki,
} = {}) {
  const flags = ["--headless", "--disable-extensions"];
  if (testCertificateSpki) flags.push(`--ignore-certificate-errors-spki-list=${testCertificateSpki}`);
  if (ci && platform === "linux") flags.push("--no-sandbox", "--disable-dev-shm-usage");
  return flags.join(" ");
}

function certificateSpkiFingerprint(certificatePath) {
  const certificate = new X509Certificate(readFileSync(certificatePath));
  const publicKey = certificate.publicKey.export({ type: "spki", format: "der" });
  return createHash("sha256").update(publicKey).digest("base64");
}

export function inspectLighthouseReport(report, expectedOrigin, minimumScore = MINIMUM_SCORE) {
  const categories = {};
  const failures = [];
  for (const categoryId of REQUIRED_CATEGORIES) {
    const score = report.categories?.[categoryId]?.score;
    if (typeof score !== "number" || !Number.isFinite(score)) {
      failures.push(`${categoryId}: missing score`);
      continue;
    }
    const percentage = Math.round(score * 100);
    categories[categoryId] = percentage;
    if (percentage < minimumScore) failures.push(`${categoryId}: ${percentage} < ${minimumScore}`);
  }
  for (const categoryId of INFORMATIONAL_CATEGORIES) {
    const score = report.categories?.[categoryId]?.score;
    categories[categoryId] = typeof score === "number" && Number.isFinite(score)
      ? Math.round(score * 100)
      : null;
  }

  const requests = report.audits?.["network-requests"]?.details?.items;
  if (!Array.isArray(requests)) {
    failures.push("privacy: network request evidence is missing");
  } else {
    for (const request of requests) {
      if (typeof request.url !== "string") continue;
      let requestUrl;
      try {
        requestUrl = new URL(request.url);
      } catch {
        failures.push("privacy: malformed request URL in Lighthouse report");
        continue;
      }
      if (requestUrl.protocol !== "data:" && requestUrl.origin !== expectedOrigin) {
        failures.push(`privacy: external request to ${requestUrl.origin}`);
      }
    }
  }
  return { categories, failures };
}

async function findAvailablePort() {
  const server = createServer();
  await new Promise((resolveListen, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolveListen);
  });
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("lighthouse_port_unavailable");
  await new Promise((resolveClose, reject) => server.close((error) => error ? reject(error) : resolveClose()));
  return address.port;
}

function run(command, args, options = {}) {
  return new Promise((resolveRun, reject) => {
    const child = spawn(command, args, { stdio: ["ignore", "pipe", "pipe"], ...options });
    let stderr = "";
    child.stderr?.on("data", (chunk) => { stderr += chunk; });
    child.once("error", reject);
    child.once("close", (code, signal) => {
      if (code === 0) resolveRun();
      else reject(new Error(`lighthouse_process_failed:${code ?? signal}:${stderr.slice(-2000)}`));
    });
  });
}

async function runLighthouse({ url, outputPath, preset, chromePath, testCertificateSpki, cwd }) {
  const args = [
    "exec", "lighthouse", url,
    "--output=json",
    `--output-path=${outputPath}`,
    "--quiet",
    "--no-enable-error-reporting",
    "--only-categories=performance,accessibility,best-practices,seo",
    `--chrome-flags=${lighthouseChromeFlags({ testCertificateSpki })}`,
  ];
  if (preset) args.push(`--preset=${preset}`);
  await run("pnpm", args, {
    cwd,
    env: { ...process.env, CHROME_PATH: chromePath },
  });
  return JSON.parse(await readFile(outputPath, "utf8"));
}

export async function runLighthouseLab({ cwd = process.cwd() } = {}) {
  const webDirectory = join(cwd, "apps/desarrollo-seguro/web");
  const previewPort = await findAvailablePort();
  const origin = `https://127.0.0.1:${previewPort}`;
  const artifactDirectory = await mkdtemp(join(tmpdir(), "desarrollo-seguro-lighthouse-"));
  let preview;

  try {
    const certificatePath = join(artifactDirectory, "localhost.crt");
    const keyPath = join(artifactDirectory, "localhost.key");
    await run("openssl", [
      "req", "-x509", "-newkey", "rsa:2048", "-nodes",
      "-keyout", keyPath,
      "-out", certificatePath,
      "-subj", "/CN=127.0.0.1",
      "-addext", "subjectAltName=IP:127.0.0.1,DNS:localhost",
      "-days", "1",
    ], { cwd });
    const testCertificateSpki = certificateSpkiFingerprint(certificatePath);
    if (process.env.LIGHTHOUSE_USE_PREBUILT_DIST === "true") {
      await access(join(webDirectory, "dist/index.html"));
    } else {
      await run("pnpm", ["--filter", "@desarrolloseguro/web", "build"], { cwd });
    }
    preview = createLighthouseStaticServer({
      distDirectory: join(webDirectory, "dist"),
      key: readFileSync(keyPath),
      cert: readFileSync(certificatePath),
    });
    await new Promise((resolveListen, rejectListen) => {
      preview.once("error", rejectListen);
      preview.listen(previewPort, "127.0.0.1", resolveListen);
    });
    const requireFromWeb = createRequire(join(webDirectory, "package.json"));
    const chromePath = process.env.CHROME_PATH || requireFromWeb("@playwright/test").chromium.executablePath();
    const reports = [
      { label: "mobile", preset: undefined },
      { label: "desktop", preset: "desktop" },
    ];
    let failed = false;
    for (const target of LIGHTHOUSE_TARGETS) {
      for (const reportSpec of reports) {
        const label = `${target.label} ${reportSpec.label}`;
        const path = join(artifactDirectory, `${target.label}-${reportSpec.label}.json`);
        const report = await runLighthouse({
          url: `${origin}${target.path}`,
          outputPath: path,
          preset: reportSpec.preset,
          chromePath,
          testCertificateSpki,
          cwd,
        });
        const result = inspectLighthouseReport(report, origin);
        process.stdout.write(`Lighthouse ${label}: ${JSON.stringify(result.categories)}\n`);
        for (const failure of result.failures) process.stderr.write(`Lighthouse ${label} failed: ${failure}\n`);
        if (result.failures.length > 0) failed = true;
      }
    }
    if (failed) process.exitCode = 1;
  } finally {
    if (preview) {
      await new Promise((resolveClose) => preview.close(() => resolveClose()));
    }
    await rm(artifactDirectory, { recursive: true, force: true });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await runLighthouseLab();
}
