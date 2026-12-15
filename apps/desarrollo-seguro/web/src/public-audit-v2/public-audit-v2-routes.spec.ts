import { describe, expect, it } from "vitest";
import { buildHistoryHref, buildReportHref } from "./public-audit-v2-routes.js";

describe("public audit V2 routes", () => {
  it("keeps every link inside /app/v2/", () => {
    expect(buildHistoryHref("example.org")).toBe("/app/v2/?audit-host=example.org");
    expect(buildHistoryHref("")).toBe("/app/v2/");
    expect(buildReportHref("11111111-1111-4111-8111-111111111111", "example.org"))
      .toBe("/app/v2/?audit-report=11111111-1111-4111-8111-111111111111&audit-host=example.org");
  });
});
