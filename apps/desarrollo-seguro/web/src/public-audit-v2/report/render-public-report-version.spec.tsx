import { describe, expect, it } from "vitest";
import { publicAuditReportV2Fixture } from "./public-audit-report-test-fixture.js";
import { renderPublicReportVersion } from "./render-public-report-version.js";

const mark = { reviewedAt: "2026-12-24T10:00:00.000Z", element: { kind: "score" }, siteChange: false };

// Spec: public-audit-finding-rectification-procedure.md («Versiones de cada texto público»).
describe("public text of a report version", () => {
  it("renders the complete published report, with its verdict and results", () => {
    const report = publicAuditReportV2Fixture();
    const version = renderPublicReportVersion(report, []);

    expect(version).toContain("<h1");
    expect(version).toContain(report.hostname);
    expect(version).not.toContain("Informe marcado como rectificado");
  });

  it("adds the notices of the version and keeps the rest of the text", () => {
    const report = publicAuditReportV2Fixture();
    const before = renderPublicReportVersion(report, []);
    const after = renderPublicReportVersion(report, [mark]);
    const notice = /<div class="ds-audit-report__rectification".*?<\/div>/u;

    expect(after).toContain("Informe marcado como rectificado");
    expect(after.replace(notice, "")).toBe(before);
  });

  it.each<[string, unknown, unknown]>([
    ["an invalid report", { hostname: "example.org" }, []],
    ["an invalid mark", publicAuditReportV2Fixture(), [{ ...mark, reason: "wording_error" }]],
  ])("fails for %s instead of rendering something else", (_case, report, marks) => {
    expect(() => renderPublicReportVersion(report, marks)).toThrow();
  });
});
