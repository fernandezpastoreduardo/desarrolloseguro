import { describe, expect, it } from "vitest";
import {
  buildHistoryEntryHref,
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
    expect(buildHistoryEntryHref()).toBe("/app/v2/?view=history");
    expect(buildReportHref(JOB, "example.org")).toBe(`/app/v2/?audit-report=${JOB}&audit-host=example.org`);
    expect(buildJobHref(JOB, "example.org")).toBe(`/app/v2/?audit-job=${JOB}&audit-host=example.org`);
  });

  it("reads the report, job and host parameters", () => {
    expect(readPublicAuditV2Route(`?audit-job=${JOB}&audit-host=example.org`))
      .toEqual({ reportId: null, jobId: JOB, hostname: "example.org", view: null, reused: false });
    expect(readPublicAuditV2Route("")).toEqual({ reportId: null, jobId: null, hostname: null, view: null, reused: false });
    expect(readPublicAuditV2Route("?view=history").view).toBe("history");
    expect(readPublicAuditV2Route("?view=otra").view).toBeNull();
  });

  it("marks a reused report in the job and report links", () => {
    expect(buildJobHref(JOB, "example.org", true)).toBe(`/app/v2/?audit-job=${JOB}&audit-host=example.org&audit-reused=1`);
    expect(buildReportHref(JOB, "example.org", true)).toBe(`/app/v2/?audit-report=${JOB}&audit-host=example.org&audit-reused=1`);
    expect(readPublicAuditV2Route(`?audit-job=${JOB}&audit-host=example.org&audit-reused=1`).reused).toBe(true);
    expect(readPublicAuditV2Route("?audit-reused=2").reused).toBe(false);
  });

  it("validates the job target before any API call", () => {
    expect(parsePublicAuditV2JobTarget({ jobId: JOB.toUpperCase(), hostname: "EXAMPLE.org." }))
      .toEqual({ jobId: JOB, hostname: "example.org" });
    expect(parsePublicAuditV2JobTarget({ jobId: "no-es-uuid", hostname: "example.org" })).toBeNull();
    expect(parsePublicAuditV2JobTarget({ jobId: JOB, hostname: null })).toBeNull();
    expect(parsePublicAuditV2JobTarget({ jobId: JOB, hostname: "http://nope/" })).toBeNull();
    expect(parsePublicAuditV2JobTarget({ jobId: null, hostname: "example.org" })).toBeNull();
  });
});
