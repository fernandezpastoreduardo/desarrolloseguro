import assert from "node:assert/strict";
import test from "node:test";
import { resolve } from "node:path";
import { lighthouseChromeFlags, lighthouseJsonOutputDirectory } from "./lighthouse-lab.mjs";
import { GATE_BLOCKING, GATE_INFORMATIONAL, lighthouseTargets, resolveStaticSiteGate } from "./lighthouse-targets.mjs";
import { evaluateLighthouseTarget, INFORMATIONAL_CATEGORIES, inspectLighthouseReport, REQUIRED_CATEGORIES } from "./lighthouse-thresholds.mjs";
import { summarizeLighthouseResult } from "./lighthouse-summary.mjs";

const ORIGIN = "https://127.0.0.1:4173";
const APP_TARGET = { label: "portal", path: "/app/", gate: GATE_BLOCKING };
const HOME_INFORMATIONAL = { label: "home", path: "/desarrollo-seguro/", gate: GATE_INFORMATIONAL };
const HOME_BLOCKING = { label: "home", path: "/desarrollo-seguro/", gate: GATE_BLOCKING };

function makeReport(scores = {}, requests = [{ url: `${ORIGIN}/app/` }, { url: "data:image/svg+xml,icon" }]) {
  return {
    categories: Object.fromEntries([...REQUIRED_CATEGORIES, ...INFORMATIONAL_CATEGORIES].map((id) => [id, { score: (scores[id] ?? 100) / 100 }])),
    audits: {
      "network-requests": { details: { items: requests } },
    },
  };
}

test("requires each gating Lighthouse category to meet the minimum", () => {
  const result = inspectLighthouseReport(makeReport({ performance: 95 }), ORIGIN);
  assert.deepEqual(result.failures, ["performance: 95 < 96"]);
});

test("rejects a report with a missing category score", () => {
  const report = makeReport();
  delete report.categories.performance;
  const result = inspectLighthouseReport(report, ORIGIN);
  assert.deepEqual(result.failures, ["performance: missing score"]);
});

test("reports SEO informationally while the app uses noindex", () => {
  const result = inspectLighthouseReport(makeReport({ seo: 63 }), ORIGIN);
  assert.equal(result.categories.seo, 63);
  assert.deepEqual(result.failures, []);
});

test("reports missing SEO score without blocking the other categories", () => {
  const report = makeReport();
  delete report.categories.seo;
  const result = inspectLighthouseReport(report, ORIGIN);
  assert.equal(result.categories.seo, null);
  assert.deepEqual(result.failures, []);
});

test("rejects Lighthouse reports that show a third-party request", () => {
  const report = makeReport({}, [{ url: `${ORIGIN}/app/` }, { url: "https://tracker.example/pixel" }]);
  const result = inspectLighthouseReport(report, ORIGIN);
  assert.deepEqual(result.failures, ["privacy: external request to https://tracker.example"]);
});

test("fails closed when network request evidence is missing", () => {
  const report = makeReport();
  delete report.audits["network-requests"];
  const result = inspectLighthouseReport(report, ORIGIN);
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

test("keeps the full Lighthouse JSON only when an output directory is configured", () => {
  assert.equal(lighthouseJsonOutputDirectory({}), undefined);
  assert.equal(lighthouseJsonOutputDirectory({ LIGHTHOUSE_JSON_OUTPUT_DIR: "" }), undefined);
  assert.equal(lighthouseJsonOutputDirectory({ LIGHTHOUSE_JSON_OUTPUT_DIR: "lighthouse-json" }), resolve("lighthouse-json"));
});

test("measures the portal, the V2 route, the public home and one page per interior template", () => {
  const targets = lighthouseTargets({ staticSiteGate: GATE_INFORMATIONAL });
  assert.deepEqual(targets.map(({ label, path }) => [label, path]), [
    ["portal", "/app/"],
    ["v2", "/app/v2/"],
    ["v2-report", "/app/v2/?audit-report=123e4567-e89b-42d3-a456-426614174200&audit-host=example.org"],
    ["v2-report-cookies", "/app/v2/?audit-report=123e4567-e89b-42d3-a456-426614174200&audit-host=example.org&audit-view=cookies"],
    ["v2-report-conexiones", "/app/v2/?audit-report=123e4567-e89b-42d3-a456-426614174200&audit-host=example.org&audit-view=conexiones"],
    ["v2-progress", "/app/v2/?audit-job=123e4567-e89b-42d3-a456-426614174299&audit-host=example.org"],
    ["home", "/desarrollo-seguro/"],
    ["content", "/desarrollo-seguro/para-personas.html"],
    ["legal", "/desarrollo-seguro/politica-de-privacidad.html"],
    ["news", "/desarrollo-seguro/actualidad.html"],
    ["article", "/desarrollo-seguro/actualidad/brechas-2026.html"],
    ["verify", "/desarrollo-seguro/verificar.html"],
  ]);
});

test("blocks every target by default once the redesign is closed (T10)", () => {
  const targets = lighthouseTargets({ staticSiteGate: resolveStaticSiteGate({}) });
  assert.ok(targets.every(({ gate }) => gate === GATE_BLOCKING));
});

test("every V2 app target blocks, including v2-report (the 2026-12-19 exception ended with UI-21)", () => {
  const gates = Object.fromEntries(lighthouseTargets({ staticSiteGate: GATE_BLOCKING }).map(({ label, gate }) => [label, gate]));
  for (const label of ["portal", "v2", "v2-report", "v2-report-cookies", "v2-report-conexiones", "v2-progress"]) assert.equal(gates[label], GATE_BLOCKING, label);
  const result = evaluateLighthouseTarget(makeReport({ performance: 95 }), {
    target: lighthouseTargets().find(({ label }) => label === "v2-report"), origin: ORIGIN,
  });
  assert.deepEqual(result.blockingFailures, ["performance: 95 < 96"]);
  assert.deepEqual(result.informationalFailures, []);
});

test("the static gate switch is explicit: only 'informational' relaxes the static pages and anything else invalid fails", () => {
  assert.equal(resolveStaticSiteGate({}), GATE_BLOCKING);
  assert.equal(resolveStaticSiteGate({ LIGHTHOUSE_STATIC_GATE: "informational" }), GATE_INFORMATIONAL);
  assert.equal(resolveStaticSiteGate({ LIGHTHOUSE_STATIC_GATE: "blocking" }), GATE_BLOCKING);
  assert.throws(() => resolveStaticSiteGate({ LIGHTHOUSE_STATIC_GATE: "" }), /lighthouse_static_gate_invalid/u);
  assert.throws(() => resolveStaticSiteGate({ LIGHTHOUSE_STATIC_GATE: "yes" }), /lighthouse_static_gate_invalid:yes/u);
  const relaxedTargets = lighthouseTargets({ staticSiteGate: resolveStaticSiteGate({ LIGHTHOUSE_STATIC_GATE: "informational" }) });
  assert.deepEqual(relaxedTargets.filter(({ gate }) => gate === GATE_BLOCKING).map(({ label }) => label), ["portal", "v2", "v2-report", "v2-report-cookies", "v2-report-conexiones", "v2-progress"]);
});

test("an informational home below 96 is reported but does not fail the gate", () => {
  const result = evaluateLighthouseTarget(makeReport({ performance: 80, accessibility: 90 }), { target: HOME_INFORMATIONAL, origin: ORIGIN });
  assert.deepEqual(result.blockingFailures, []);
  assert.deepEqual(result.informationalFailures, ["performance: 80 < 96", "accessibility: 90 < 96"]);
  assert.equal(result.categories.performance, 80);
});

test("/app/ below 96 still fails the gate", () => {
  const result = evaluateLighthouseTarget(makeReport({ performance: 80 }), { target: APP_TARGET, origin: ORIGIN });
  assert.deepEqual(result.blockingFailures, ["performance: 80 < 96"]);
  assert.deepEqual(result.informationalFailures, []);
});

test("switching the home to blocking makes its threshold failures gating", () => {
  const result = evaluateLighthouseTarget(makeReport({ performance: 80 }), { target: HOME_BLOCKING, origin: ORIGIN });
  assert.deepEqual(result.blockingFailures, ["performance: 80 < 96"]);
  assert.deepEqual(result.informationalFailures, []);
});

test("an external request fails the gate for both the informational home and /app/", () => {
  const requests = [{ url: `${ORIGIN}/desarrollo-seguro/` }, { url: "https://fonts.example/site.woff2" }];
  for (const target of [HOME_INFORMATIONAL, APP_TARGET]) {
    const result = evaluateLighthouseTarget(makeReport({}, requests), { target, origin: ORIGIN });
    assert.deepEqual(result.blockingFailures, ["privacy: external request to https://fonts.example"], target.label);
  }
});

test("lists the failed audits of every required category below the minimum", () => {
  const report = makeReport({ performance: 70 });
  report.categories.performance.auditRefs = [
    { id: "largest-contentful-paint", weight: 25 },
    { id: "uses-optimized-images", weight: 0 },
    { id: "render-blocking-resources", weight: 0 },
  ];
  report.audits = {
    ...report.audits,
    "largest-contentful-paint": { score: 0.4, title: "Largest Contentful Paint" },
    "uses-optimized-images": { score: 0.2, title: "Optimized images" },
    "render-blocking-resources": { score: 0.5, title: "Render blocking" },
  };
  const result = evaluateLighthouseTarget(report, { target: HOME_INFORMATIONAL, origin: ORIGIN });
  assert.deepEqual(result.lowCategories, [{
    category: "performance",
    score: 70,
    audits: [{ id: "largest-contentful-paint", title: "Largest Contentful Paint" }],
  }]);
});

test("summary keeps informational failures on stdout and only blocking failures on stderr", () => {
  const informational = summarizeLighthouseResult(
    evaluateLighthouseTarget(makeReport({ performance: 80 }), { target: HOME_INFORMATIONAL, origin: ORIGIN }),
    "mobile",
  );
  assert.deepEqual(informational.stderr, []);
  assert.ok(informational.stdout.some((line) => line.includes("informativo (no bloquea): performance: 80 < 96")));

  const blocking = summarizeLighthouseResult(
    evaluateLighthouseTarget(makeReport({ performance: 80 }), { target: APP_TARGET, origin: ORIGIN }),
    "desktop",
  );
  assert.deepEqual(blocking.stderr, ["Lighthouse portal desktop failed: performance: 80 < 96"]);
});

test("the Lighthouse Docker stage uses the Playwright image of the web package that resolves Chromium", async () => {
  const { readFile } = await import("node:fs/promises");
  const dockerfile = await readFile(new URL("../Dockerfile", import.meta.url), "utf8");
  const webPackage = JSON.parse(await readFile(new URL("../apps/desarrollo-seguro/web/package.json", import.meta.url), "utf8"));
  const stage = dockerfile.match(/^FROM mcr\.microsoft\.com\/playwright:v([\d.]+)-noble AS development-security-lighthouse$/mu);
  assert.ok(stage, "the Lighthouse stage is based on an official Playwright image");
  assert.equal(stage[1], webPackage.devDependencies["@playwright/test"], "image and @playwright/test must share a version so the bundled Chromium exists");
});
