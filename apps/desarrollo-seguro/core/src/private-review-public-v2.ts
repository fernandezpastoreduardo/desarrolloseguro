import { parseInternalAuditPublicSummary } from "./internal-audit-public-summary.js";
import type { PrivateReviewPublicV2 } from "./private-review-public-v2-contract.js";

const MAX_AGE_MS = 24 * 60 * 60 * 1000;
const MAX_CLOCK_SKEW_MS = 5 * 60 * 1000;

/**
 * Reduce la proyección V1 persistida a día y resultado global. `null`: no hay resultado vigente y no se publica nada.
 * Una proyección mal formada es un error, no un resultado.
 */
export function toPrivateReviewPublicV2(input: unknown, now: Date): PrivateReviewPublicV2 | null {
  const summary = parseInternalAuditPublicSummary(input);
  if (summary === null) throw new Error("private_review_summary_invalid");
  if (summary.status !== "complete" || summary.observedAt === null) return null;

  const age = now.getTime() - Date.parse(summary.observedAt);
  if (!(age < MAX_AGE_MS && age >= -MAX_CLOCK_SKEW_MS)) return null;

  const failed = summary.criteria.some((criterion) => criterion.status === "fail");
  if (!failed && !summary.criteria.some((criterion) => criterion.status === "pass")) return null;

  return {
    policyVersion: "private-review-public-v2",
    reviewedOn: summary.observedAt.slice(0, 10),
    outcome: failed ? "con_aspectos_a_mejorar" : "sin_incidencias",
  };
}
