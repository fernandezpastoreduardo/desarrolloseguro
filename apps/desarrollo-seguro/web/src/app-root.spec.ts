import { describe, expect, it } from "vitest";
import { isPublicAuditV2Path } from "./app-root.js";

describe("public application routing", () => {
  it("routes only /app/v2 paths to the read-only public audit experience", () => {
    expect(isPublicAuditV2Path("/app/v2")).toBe(true);
    expect(isPublicAuditV2Path("/app/v2/")).toBe(true);
    expect(isPublicAuditV2Path("/app/v2/reports/example")).toBe(true);
    expect(isPublicAuditV2Path("/app/V2/")).toBe(true);
    expect(isPublicAuditV2Path("/app/V2")).toBe(true);
    expect(isPublicAuditV2Path("/app/V20/")).toBe(false);
    expect(isPublicAuditV2Path("/app/")).toBe(false);
    expect(isPublicAuditV2Path("/app/?audit-report=123")).toBe(false);
    expect(isPublicAuditV2Path("/app/v20/")).toBe(false);
  });
});
