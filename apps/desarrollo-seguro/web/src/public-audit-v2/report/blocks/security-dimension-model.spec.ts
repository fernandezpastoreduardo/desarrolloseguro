import { describe, expect, it } from "vitest";
import { publicAuditReportV2Fixture } from "../public-audit-report-test-fixture.js";
import { resolveSecurityCardState } from "./security-dimension-model.js";

const SCORED_SECURITY = { policyVersion: "public-audit-security-dimension-v1", evaluation: "scored", score: 95, measured: 3, applicable: 6 } as const;

describe("resolveSecurityCardState: aviso de nota global según la rúbrica", () => {
  it("informe con rúbrica V2: Seguridad no cuenta en la nota global (aviso visible)", () => {
    const report = { ...publicAuditReportV2Fixture("complete"), rubricVersion: "public-audit-rubric-v2" as const, securityDimension: SCORED_SECURITY };
    expect(resolveSecurityCardState(report)).toMatchObject({ kind: "measured", countsInGlobal: false });
  });

  it("informe con rúbrica V3: Seguridad cuenta en la nota global (sin aviso), aunque la política sea la misma", () => {
    const report = { ...publicAuditReportV2Fixture("complete"), rubricVersion: "public-audit-rubric-v3" as const, securityDimension: SCORED_SECURITY };
    expect(resolveSecurityCardState(report)).toMatchObject({ kind: "measured", countsInGlobal: true });
  });
});
