import assert from "node:assert/strict";
import test from "node:test";

import { summarizeTrivyReports, TRIVY_ACCEPTED_EXCEPTIONS } from "./trivy-report-summary.mjs";

test("prints blocking vulnerabilities by image and returns a failing status", () => {
  const summary = summarizeTrivyReports([
    {
      fileName: "api.json",
      report: {
        ArtifactName: "desarrolloseguro-api:sha",
        Results: [
          {
            Vulnerabilities: [
              {
                VulnerabilityID: "CVE-2026-1234",
                PkgName: "example",
                InstalledVersion: "1.0.0",
                FixedVersion: "1.0.1",
                Severity: "HIGH",
              },
              {
                VulnerabilityID: "CVE-2026-2345",
                PkgName: "other",
                InstalledVersion: "2.0.0",
                Severity: "MEDIUM",
              },
            ],
          },
        ],
      },
    },
  ]);

  assert.equal(summary.failed, true);
  assert.match(summary.lines.join("\n"), /desarrolloseguro-api:sha/);
  assert.match(summary.lines.join("\n"), /CVE-2026-1234 HIGH example 1\.0\.0 -> 1\.0\.1/);
  assert.doesNotMatch(summary.lines.join("\n"), /CVE-2026-2345/);
});

test("passes when reports have no high or critical vulnerabilities", () => {
  const summary = summarizeTrivyReports([
    {
      fileName: "web.json",
      report: { ArtifactName: "desarrolloseguro-web:sha", Results: [] },
    },
  ]);

  assert.equal(summary.failed, false);
  assert.deepEqual(summary.lines, [
    "desarrolloseguro-web:sha: no HIGH or CRITICAL vulnerabilities.",
    "No HIGH or CRITICAL vulnerabilities found.",
  ]);
});

const shadowReport = (artifactName, pkg = "login") => ({
  fileName: "x.json",
  report: {
    ArtifactName: artifactName,
    Results: [{ Vulnerabilities: [{ VulnerabilityID: "CVE-2026-150246", PkgName: pkg, InstalledVersion: "1:4.13+dfsg1-4ubuntu3.4", Severity: "HIGH" }] }],
  },
});

test("accepts the temporary shadow exception only for the privacy browser image before it expires", () => {
  const accepted = summarizeTrivyReports([shadowReport("desarrolloseguro-privacy-browser:sha")], { today: "2026-12-20" });
  assert.equal(accepted.failed, false);
  assert.match(accepted.lines.join("\n"), /accepted temporary exception CVE-2026-150246 login/);
  assert.equal(summarizeTrivyReports([shadowReport("desarrolloseguro-privacy-browser:sha")], { today: "2026-12-25" }).failed, false);
  assert.equal(summarizeTrivyReports([shadowReport("desarrolloseguro-privacy-browser:sha")], { today: "2026-12-26" }).failed, false);
  assert.equal(summarizeTrivyReports([shadowReport("desarrolloseguro-privacy-browser:sha")], { today: "2026-12-27" }).failed, false);
});

test("the temporary exception expires and never covers other images or packages", () => {
  assert.equal(summarizeTrivyReports([shadowReport("desarrolloseguro-privacy-browser:sha")], { today: "2026-12-28" }).failed, true);
  assert.equal(summarizeTrivyReports([shadowReport("desarrolloseguro-api:sha")], { today: "2026-12-20" }).failed, true);
  assert.equal(summarizeTrivyReports([shadowReport("desarrolloseguro-privacy-browser:sha", "openssl")], { today: "2026-12-20" }).failed, true);
  assert.equal(TRIVY_ACCEPTED_EXCEPTIONS.length, 1);
});
