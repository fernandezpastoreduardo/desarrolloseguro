import { describe, expect, it } from "vitest";
import { PUBLIC_AUDIT_V2_FAILURE_CATEGORIES } from "@desarrolloseguro/core";
import {
  PUBLIC_AUDIT_FAILURE_CAUSES_V2,
  publicAuditFailureCategoryOf,
} from "./public-audit-failure-category-map.js";

describe("causa interna de fallo a categoría cerrada", () => {
  it.each([
    ["processor_deadline", "timeout_global"],
    ["processor_rejected", "undetermined_cause"],
    ["processor_factory_failed", "internal_failure"],
    ["processor_cleanup_unconfirmed", "internal_failure"],
    ["processor_result_invalid", "internal_failure"],
    ["progress_invalid", "internal_failure"],
    ["network_run_failed", "undetermined_cause"],
    ["assembly_failed", "internal_failure"],
  ] as const)("mapea %s a %s", (cause, category) => {
    expect(publicAuditFailureCategoryOf(cause)).toBe(category);
  });

  it("sin causa declarada la categoría es undetermined_cause (dictamen 27.1)", () => {
    expect(publicAuditFailureCategoryOf(undefined)).toBe("undetermined_cause");
  });

  it("rechaza una causa fuera del vocabulario en vez de inventar una categoría", () => {
    expect(() => publicAuditFailureCategoryOf("navigation_blocked" as never)).toThrow("public_audit_failure_cause_invalid");
    expect(() => publicAuditFailureCategoryOf("constructor" as never)).toThrow("public_audit_failure_cause_invalid");
  });

  it("ninguna causa produce restricted_access ni reproducible_block (dictamen 27.4, sin evidencia)", () => {
    const produced = PUBLIC_AUDIT_FAILURE_CAUSES_V2.map((cause) => publicAuditFailureCategoryOf(cause));
    expect(produced).not.toContain("restricted_access");
    expect(produced).not.toContain("reproducible_block");
  });

  it("toda categoría producida pertenece al vocabulario de core", () => {
    for (const cause of PUBLIC_AUDIT_FAILURE_CAUSES_V2) {
      expect(PUBLIC_AUDIT_V2_FAILURE_CATEGORIES).toContain(publicAuditFailureCategoryOf(cause));
    }
  });
});
