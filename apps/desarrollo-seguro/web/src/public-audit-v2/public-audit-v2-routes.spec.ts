import { describe, expect, it } from "vitest";
import {
  buildHistoryHref,
  buildJobHref,
  buildReportHref,
  parsePublicAuditV2JobTarget,
  readPublicAuditV2Route,
} from "./public-audit-v2-routes.js";

const JOB = "11111111-1111-4111-8111-111111111111";

describe("public audit V2 routes", () => {
  it("keeps every link inside /app/v2/", () => {
    expect(buildHistoryHref("example.org")).toBe("/app/v2/?audit-host=example.org");
    expect(buildHistoryHref("")).toBe("/app/v2/");
    expect(buildReportHref(JOB, "example.org")).toBe(`/app/v2/?audit-report=${JOB}&audit-host=example.org`);
    expect(buildJobHref(JOB, "example.org")).toBe(`/app/v2/?audit-job=${JOB}&audit-host=example.org`);
  });

  it("reads the report, job and host parameters", () => {
    expect(readPublicAuditV2Route(`?audit-job=${JOB}&audit-host=example.org`))
      .toEqual({ reportId: null, jobId: JOB, hostname: "example.org" });
    expect(readPublicAuditV2Route("")).toEqual({ reportId: null, jobId: null, hostname: null });
  });

  it("validates the job target before any API call", () => {
    expect(parsePublicAuditV2JobTarget({ reportId: null, jobId: JOB.toUpperCase(), hostname: "EXAMPLE.org." }))
      .toEqual({ jobId: JOB, hostname: "example.org" });
    expect(parsePublicAuditV2JobTarget({ reportId: null, jobId: "no-es-uuid", hostname: "example.org" })).toBeNull();
    expect(parsePublicAuditV2JobTarget({ reportId: null, jobId: JOB, hostname: null })).toBeNull();
    expect(parsePublicAuditV2JobTarget({ reportId: null, jobId: JOB, hostname: "http://nope/" })).toBeNull();
    expect(parsePublicAuditV2JobTarget({ reportId: null, jobId: null, hostname: "example.org" })).toBeNull();
  });
});
