import { parseInternalAuditPublicSummary } from "./internal-audit-public-summary.js";
import type { PrivateReviewPublicV2 } from "./private-review-public-v2-contract.js";

const MAX_CLOCK_SKEW_MS = 5 * 60 * 1000;

/**
 * Reduce la proyección V1 persistida a día y resultado global. Sin caducidad: la fecha dice de cuándo es
 * (decisión del usuario, 2026-12-26). `null`: no hay resultado y no se publica nada.
 * Una proyección mal formada es un error, no un resultado.
 */
export function toPrivateReviewPublicV2(input: unknown, now: Date): PrivateReviewPublicV2 | null {
  const summary = parseInternalAuditPublicSummary(input);
  if (summary === null) throw new Error("private_review_summary_invalid");
  if (summary.status !== "complete" || summary.observedAt === null) return null;

  if (!(Date.parse(summary.observedAt) - now.getTime() <= MAX_CLOCK_SKEW_MS)) return null;

  const failed = summary.criteria.some((criterion) => criterion.status === "fail");
  if (!failed && !summary.criteria.some((criterion) => criterion.status === "pass")) return null;

  return {
    policyVersion: "private-review-public-v2",
    reviewedOn: summary.observedAt.slice(0, 10),
    outcome: failed ? "con_aspectos_a_mejorar" : "sin_incidencias",
  };
}
