import { describe, expect, it } from "vitest";
import {
  createPublicAuditCaptureFactsRowBudgetV2,
  PUBLIC_AUDIT_CAPTURE_FACTS_ROW_LIMIT_V2,
} from "./public-audit-capture-facts-row-budget-v2.js";

const ANALYSIS_ID = "11111111-1111-4111-8111-111111111111";

describe("public audit capture facts row budget v2", () => {
  it("caps navigation events across checkpoints and branches", () => {
    const budget = createPublicAuditCaptureFactsRowBudgetV2(ANALYSIS_ID);
    for (let index = 0; index < PUBLIC_AUDIT_CAPTURE_FACTS_ROW_LIMIT_V2; index += 1) {
      expect(budget.reserveNavigationEvent()).toBe(true);
    }
    expect(budget.reserveNavigationEvent()).toBe(false);
    expect(budget.snapshot().navigationEvents).toBe(400);
  });

  it("counts source rows across checkpoints and enforces the branch aggregate cap", () => {
    const budget = createPublicAuditCaptureFactsRowBudgetV2(ANALYSIS_ID);
    for (let index = 0; index < 200; index += 1) {
      expect(budget.reserveSourceRow("network", "accept_withdraw", "accepted")).toBe(true);
    }
    for (let index = 0; index < 200; index += 1) {
      expect(budget.reserveSourceRow("network", "accept_withdraw", "after_withdrawal")).toBe(true);
    }
    expect(budget.reserveSourceRow("network", "accept_withdraw", "accepted")).toBe(false);
    expect(budget.snapshot().rows.network.accept_withdraw).toBe(400);
  });

  it("keeps phases, branches, and sources independent until their shared ceiling", () => {
    const budget = createPublicAuditCaptureFactsRowBudgetV2(ANALYSIS_ID);
    expect(budget.reserveSourceRow("network", "reject", "before_consent")).toBe(true);
    expect(budget.reserveSourceRow("tls", "reject", "before_consent")).toBe(true);
    expect(budget.reserveSourceRow("network", "accept_withdraw", "accepted")).toBe(true);
    expect(budget.snapshot().rows).toEqual({
      network: { reject: 1, accept_withdraw: 1 },
      tls: { reject: 1, accept_withdraw: 0 },
    });
  });

  it("rejects invalid analysis identity and source attribution", () => {
    expect(() => createPublicAuditCaptureFactsRowBudgetV2("bad-id")).toThrow("row_budget_identity_invalid");
    const budget = createPublicAuditCaptureFactsRowBudgetV2(ANALYSIS_ID);
    expect(() => budget.reserveSourceRow("dns" as "network", "reject", "before_consent"))
      .toThrow("row_budget_attribution_invalid");
  });
});
