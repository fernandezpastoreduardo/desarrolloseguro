import { spawn } from "node:child_process";
import { createHash, X509Certificate } from "node:crypto";
import { readFileSync } from "node:fs";
import { access, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { createRequire } from "node:module";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { createServer } from "node:net";
import {
  createLighthouseStaticServer,
  LIGHTHOUSE_REPORT_HOST,
  LIGHTHOUSE_REPORT_ID,
} from "./lighthouse-static-server.mjs";

export const REQUIRED_CATEGORIES = [
  "performance",
  "accessibility",
  "best-practices",
];
// SEO remains informational while the explicitly noindex /app/ policy is in force.
export const INFORMATIONAL_CATEGORIES = ["seo"];
export const MINIMUM_SCORE = 96;

export function createLighthouseAuditTargets(baseUrl) {
  const reportUrl = new URL(baseUrl);
  reportUrl.searchParams.set("audit-report", LIGHTHOUSE_REPORT_ID);
  reportUrl.searchParams.set("audit-host", LIGHTHOUSE_REPORT_HOST);
  return [
    { label: "app", url: baseUrl, publicReport: false },
    { label: "public-report", url: reportUrl.href, publicReport: true },
  ];
}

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

export function getBlockingAuditDiagnostics(report, categoryId) {
  const auditRefs = report.categories?.[categoryId]?.auditRefs;
  if (!Array.isArray(auditRefs)) return [];
  return auditRefs.flatMap(({ id, weight }) => {
    const audit = report.audits?.[id];
    if (typeof id !== "string" || typeof weight !== "number" || weight <= 0 || !audit ||
        typeof audit.score !== "number" || audit.score >= 1) return [];
    return [{
      id,
      title: typeof audit.title === "string" ? audit.title : id,
      score: audit.score,
      displayValue: typeof audit.displayValue === "string" ? audit.displayValue : null,
      numericValue: typeof audit.numericValue === "number" ? audit.numericValue : null,
    }];
  });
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

async function runLighthouse({ url, outputPath, preset, onlyAudits, chromePath, testCertificateSpki, cwd }) {
  const args = [
    "exec", "lighthouse", url,
    "--output=json",
    `--output-path=${outputPath}`,
    "--quiet",
    "--no-enable-error-reporting",
    `--chrome-flags=${lighthouseChromeFlags({ testCertificateSpki })}`,
  ];
  if (onlyAudits) args.push(`--only-audits=${onlyAudits.join(",")}`);
  else args.push("--only-categories=performance,accessibility,best-practices,seo");
  if (preset) args.push(`--preset=${preset}`);
  await run("pnpm", args, {
    cwd,
    env: { ...process.env, CHROME_PATH: chromePath },
  });
  return JSON.parse(await readFile(outputPath, "utf8"));
}

async function assertPublicReportLoaded({ url, reportId, chromePath, testCertificateSpki, webDirectory }) {
  const { chromium } = createRequire(join(webDirectory, "package.json"))("@playwright/test");
  const browser = await chromium.launch({
    executablePath: chromePath,
    args: lighthouseChromeFlags({ testCertificateSpki }).split(" "),
  });
  try {
    const page = await browser.newPage();
    let reportStatus;
    let historyStatus;
    page.on("response", (response) => {
      const pathname = new URL(response.url()).pathname;
      if (pathname === `/api/desarrollo-seguro/v1/public-audit/reports/${reportId}`) reportStatus = response.status();
      if (pathname === `/api/desarrollo-seguro/v1/public-audit/domains/${LIGHTHOUSE_REPORT_HOST}/history`) {
        historyStatus = response.status();
      }
    });
    await page.goto(url, { waitUntil: "networkidle", timeout: 30_000 });
    await page.getByRole("heading", { name: `Informe público: ${LIGHTHOUSE_REPORT_HOST}`, exact: true })
      .waitFor({ state: "visible", timeout: 10_000 });
    for (const sectionId of [
      "public-audit-summary", "public-audit-timeline", "public-audit-consent", "public-audit-data",
      "public-audit-findings", "public-audit-sources", "public-audit-coverage", "public-audit-measurements",
    ]) {
      if (!await page.locator(`#${sectionId}`).isVisible()) throw new Error(`lighthouse_report_section_missing:${sectionId}`);
    }
    const largestPaint = await page.evaluate(() => {
      const entries = performance.getEntriesByType("largest-contentful-paint");
      const entry = entries.at(-1);
      if (!entry || !("element" in entry) || !entry.element) return null;
      const element = entry.element;
      const elementId = element.id ? `#${element.id}` : "";
      const elementClass = typeof element.className === "string" && element.className.trim()
        ? `.${element.className.trim().split(/\s+/u).join(".")}`
        : "";
      return {
        renderTime: entry.renderTime || entry.loadTime || entry.startTime,
        selector: `${element.tagName.toLowerCase()}${elementId}${elementClass}`,
        text: (element.textContent ?? "").replace(/\s+/gu, " ").trim().slice(0, 120),
      };
    });
    process.stdout.write(`Lighthouse public-report preflight LCP element: ${JSON.stringify(largestPaint)}\n`);
    if (reportStatus !== 200 || historyStatus !== 200) {
      throw new Error(`lighthouse_report_fixture_not_loaded:${reportStatus ?? "missing"}:${historyStatus ?? "missing"}`);
    }
  } finally {
    await browser.close();
  }
}

export async function runLighthouseLab({ cwd = process.cwd() } = {}) {
  const webDirectory = join(cwd, "apps/desarrollo-seguro/web");
  const previewPort = await findAvailablePort();
  const baseUrl = `https://127.0.0.1:${previewPort}/app/`;
  const reportFixture = JSON.parse(readFileSync(join(cwd, "scripts/fixtures/public-audit-report-v2.json"), "utf8"));
  if (reportFixture.reportId !== LIGHTHOUSE_REPORT_ID || reportFixture.hostname !== LIGHTHOUSE_REPORT_HOST ||
      reportFixture.policyVersion !== "public-audit-published-report-v2") {
    throw new Error("lighthouse_report_fixture_identity_invalid");
  }
  const artifactDirectory = await mkdtemp(join(tmpdir(), "desarrollo-seguro-lighthouse-"));
  let preview;
  let failed = false;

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
      publicAuditReportFixture: reportFixture,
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
    for (const target of createLighthouseAuditTargets(baseUrl)) {
      for (const reportSpec of reports) {
        if (target.publicReport) {
          await assertPublicReportLoaded({
            url: target.url,
            reportId: reportFixture.reportId,
            chromePath,
            testCertificateSpki,
            webDirectory,
          });
        }
        const label = `${target.label}-${reportSpec.label}`;
        const path = join(artifactDirectory, `${label}.json`);
        const report = await runLighthouse({
          url: target.url,
          outputPath: path,
          preset: reportSpec.preset,
          chromePath,
          testCertificateSpki,
          cwd,
        });
        const result = inspectLighthouseReport(report, new URL(baseUrl).origin);
        process.stdout.write(`Lighthouse ${label}: ${JSON.stringify(result.categories)}\n`);
        for (const failure of result.failures) process.stderr.write(`Lighthouse ${label} failed: ${failure}\n`);
        if (result.categories.performance !== undefined && result.categories.performance < MINIMUM_SCORE) {
          process.stderr.write(`Lighthouse ${label} performance audits: ${JSON.stringify(getBlockingAuditDiagnostics(report, "performance"))}\n`);
        }
        if (result.failures.length > 0) failed = true;

        if (target.publicReport && reportSpec.label === "mobile" && process.env.LIGHTHOUSE_DIAGNOSTIC === "true") {
          const diagnosticPath = join(artifactDirectory, "public-report-mobile-lcp-breakdown.json");
          const diagnostic = await runLighthouse({
            url: target.url,
            outputPath: diagnosticPath,
            onlyAudits: ["lcp-breakdown-insight"],
            chromePath,
            testCertificateSpki,
            cwd,
          });
          process.stdout.write(`Lighthouse public-report LCP breakdown: ${JSON.stringify(diagnostic.audits?.["lcp-breakdown-insight"]?.details ?? null)}\n`);
        }
      }
    }
    if (failed) process.exitCode = 1;
  } finally {
    if (preview) {
      await new Promise((resolveClose) => preview.close(() => resolveClose()));
    }
    if (process.env.LIGHTHOUSE_KEEP_REPORTS === "true") {
      process.stderr.write(`Lighthouse reports retained temporarily at ${artifactDirectory}\n`);
    } else {
      await rm(artifactDirectory, { recursive: true, force: true });
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await runLighthouseLab();
}
