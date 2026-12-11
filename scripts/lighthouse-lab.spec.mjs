import assert from "node:assert/strict";
import test from "node:test";
import {
  createLighthouseAuditTargets,
  getBlockingAuditDiagnostics,
  INFORMATIONAL_CATEGORIES,
  inspectLighthouseReport,
  lighthouseChromeFlags,
  REQUIRED_CATEGORIES,
} from "./lighthouse-lab.mjs";
import { LIGHTHOUSE_REPORT_ID } from "./lighthouse-static-server.mjs";

function makeReport(scores = {}) {
  return {
    categories: Object.fromEntries([...REQUIRED_CATEGORIES, ...INFORMATIONAL_CATEGORIES].map((id) => [id, { score: (scores[id] ?? 100) / 100 }])),
    audits: {
      "network-requests": {
        details: { items: [{ url: "https://127.0.0.1:4173/app/" }, { url: "data:image/svg+xml,icon" }] },
      },
    },
  };
}

test("measures the app entry and the loaded V2 report with a fixed local fixture ID", () => {
  assert.deepEqual(createLighthouseAuditTargets("https://127.0.0.1:4173/app/"), [
    { label: "app", url: "https://127.0.0.1:4173/app/", publicReport: false },
    {
      label: "public-report",
      url: `https://127.0.0.1:4173/app/?audit-report=${LIGHTHOUSE_REPORT_ID}&audit-host=example.org`,
      publicReport: true,
    },
  ]);
});

test("requires each gating Lighthouse category to meet the minimum", () => {
  const result = inspectLighthouseReport(makeReport({ performance: 95 }), "https://127.0.0.1:4173");
  assert.deepEqual(result.failures, ["performance: 95 < 96"]);
});

test("rejects a report with a missing category score", () => {
  const report = makeReport();
  delete report.categories.performance;
  const result = inspectLighthouseReport(report, "https://127.0.0.1:4173");
  assert.deepEqual(result.failures, ["performance: missing score"]);
});

test("reports SEO informationally while the app uses noindex", () => {
  const result = inspectLighthouseReport(makeReport({ seo: 63 }), "https://127.0.0.1:4173");
  assert.equal(result.categories.seo, 63);
  assert.deepEqual(result.failures, []);
});

test("reports missing SEO score without blocking the other categories", () => {
  const report = makeReport();
  delete report.categories.seo;
  const result = inspectLighthouseReport(report, "https://127.0.0.1:4173");
  assert.equal(result.categories.seo, null);
  assert.deepEqual(result.failures, []);
});

test("lists weighted failed audits without exposing raw audit detail", () => {
  const report = makeReport();
  report.categories.performance.auditRefs = [
    { id: "largest-contentful-paint", weight: 10 },
    { id: "not-applicable", weight: 0 },
  ];
  report.audits = {
    "largest-contentful-paint": {
      score: 0.5,
      title: "Largest Contentful Paint",
      displayValue: "3.4 s",
      numericValue: 3400,
      details: { items: [{ url: "https://sensitive.example/private" }] },
    },
    "not-applicable": { score: null, title: "Not applicable" },
  };

  assert.deepEqual(getBlockingAuditDiagnostics(report, "performance"), [{
    id: "largest-contentful-paint",
    title: "Largest Contentful Paint",
    score: 0.5,
    displayValue: "3.4 s",
    numericValue: 3400,
  }]);
});

test("rejects Lighthouse reports that show a third-party request", () => {
  const report = makeReport();
  report.audits["network-requests"].details.items.push({ url: "https://tracker.example/pixel" });
  const result = inspectLighthouseReport(report, "https://127.0.0.1:4173");
  assert.deepEqual(result.failures, ["privacy: external request to https://tracker.example"]);
});

test("fails closed when network request evidence is missing", () => {
  const report = makeReport();
  delete report.audits["network-requests"];
  const result = inspectLighthouseReport(report, "https://127.0.0.1:4173");
  assert.deepEqual(result.failures, ["privacy: network request evidence is missing"]);
});

test("uses the CI-only Chromium flags needed by the isolated Linux runner", () => {
  assert.equal(
    lighthouseChromeFlags({ ci: true, platform: "linux" }),
    "--headless --disable-extensions --no-sandbox --disable-dev-shm-usage",
  );
  assert.equal(
    lighthouseChromeFlags({ ci: false, platform: "darwin" }),
    "--headless --disable-extensions",
  );
  assert.equal(
    lighthouseChromeFlags({ ci: false, platform: "linux", testCertificateSpki: "base64-fingerprint" }),
    "--headless --disable-extensions --ignore-certificate-errors-spki-list=base64-fingerprint",
  );
});
