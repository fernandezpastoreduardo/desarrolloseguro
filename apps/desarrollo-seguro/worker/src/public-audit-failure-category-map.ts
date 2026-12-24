import type { PublicAuditV2FailureCategory } from "@desarrolloseguro/core";

/**
 * Causas internas cerradas por las que un trabajo V2 termina en `failed`. Solo las conoce el worker; el contrato público
 * recibe únicamente la categoría (`failureCategory`). Un fallo sin causa declarada es `undetermined_cause`.
 * Especificación: agentic-guidelines/desarrollo-seguro/public-audit-v2-failure-categories.md (sección 3).
 */
export const PUBLIC_AUDIT_FAILURE_CAUSES_V2 = [
  "processor_deadline",
  "processor_rejected",
  "processor_factory_failed",
  "processor_cleanup_unconfirmed",
  "processor_result_invalid",
  "progress_invalid",
  "network_run_failed",
  "assembly_failed",
] as const;

export type PublicAuditFailureCauseV2 = (typeof PUBLIC_AUDIT_FAILURE_CAUSES_V2)[number];

const CAUSE_CATEGORY: Readonly<Record<PublicAuditFailureCauseV2, PublicAuditV2FailureCategory>> = {
  processor_deadline: "timeout_global",
  processor_rejected: "undetermined_cause",
  processor_factory_failed: "internal_failure",
  processor_cleanup_unconfirmed: "internal_failure",
  processor_result_invalid: "internal_failure",
  progress_invalid: "internal_failure",
  network_run_failed: "undetermined_cause",
  assembly_failed: "internal_failure",
};

/** Categoría de una causa interna. Sin causa, `undetermined_cause`; una causa desconocida es un error de programación. */
export function publicAuditFailureCategoryOf(cause: PublicAuditFailureCauseV2 | undefined): PublicAuditV2FailureCategory {
  if (cause === undefined) return "undetermined_cause";
  if (!Object.hasOwn(CAUSE_CATEGORY, cause)) throw new Error("public_audit_failure_cause_invalid");
  return CAUSE_CATEGORY[cause];
}
