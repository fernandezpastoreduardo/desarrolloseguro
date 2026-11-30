import { describe, expect, it } from "vitest";
import { createJsonLineInternalAuditDiagnostic } from "./internal-audit-diagnostic-telemetry.js";

describe("internal audit diagnostic telemetry", () => {
  it("writes an allowlisted category and private request correlation", () => {
    const lines: string[] = [];
    const write = createJsonLineInternalAuditDiagnostic((line) => lines.push(line));
    write({
      type: "internal_audit_diagnostic",
      requestId: "9e8a3aa8-649b-4e69-9cf6-71486b8c8807",
      diagnostic: {
        status: "failed",
        stage: "runtime",
        counts: { completedOperations: 2, totalOperations: 7 },
        reasonCode: "internal_audit_resource_unavailable",
        failedOperation: "dependency_inventory",
      },
    });

    expect(lines).toHaveLength(1);
    expect(JSON.parse(lines[0] ?? "{}")).toEqual({
      type: "internal_audit_diagnostic",
      requestId: "9e8a3aa8-649b-4e69-9cf6-71486b8c8807",
      diagnostic: {
        status: "failed",
        stage: "runtime",
        counts: { completedOperations: 2, totalOperations: 7 },
        reasonCode: "internal_audit_resource_unavailable",
        failedOperation: "dependency_inventory",
      },
    });
    expect(lines[0]).not.toContain("exception");
    expect(lines[0]).not.toContain("cookie");
  });

  it("drops invalid request identifiers and diagnostics with free text", () => {
    const lines: string[] = [];
    const write = createJsonLineInternalAuditDiagnostic((line) => lines.push(line));
    write({
      type: "internal_audit_diagnostic",
      requestId: "not-a-request-id",
      diagnostic: {
        status: "failed",
        stage: "runtime",
        counts: { completedOperations: 0, totalOperations: 7 },
        reasonCode: "internal_audit_run_failed",
        error: "private path /secret",
      } as never,
    });
    expect(lines).toEqual([]);
  });
});
