/**
 * Contrato público cerrado de la revisión interna en V2: día y resultado global, nada más.
 * Spec: agentic-guidelines/desarrollo-seguro/public-audit-v2-private-review.md. Sin dependencias: lo usa la web.
 */
export const PRIVATE_REVIEW_PUBLIC_V2_HOSTNAME = "grumphya.com";

const OUTCOMES = ["sin_incidencias", "con_aspectos_a_mejorar"] as const;

export type PrivateReviewPublicV2 = {
  policyVersion: "private-review-public-v2";
  /** Día UTC, YYYY-MM-DD. */
  reviewedOn: string;
  outcome: (typeof OUTCOMES)[number];
};

export function parsePrivateReviewPublicV2(input: unknown): PrivateReviewPublicV2 | null {
  if (typeof input !== "object" || input === null || Array.isArray(input)) return null;
  const record = input as Record<string, unknown>;
  const { policyVersion, reviewedOn, outcome } = record;
  if (Object.keys(record).length !== 3 || policyVersion !== "private-review-public-v2" ||
      typeof reviewedOn !== "string" || !isDay(reviewedOn) ||
      !OUTCOMES.includes(outcome as PrivateReviewPublicV2["outcome"])) return null;
  return { policyVersion, reviewedOn, outcome: outcome as PrivateReviewPublicV2["outcome"] };
}

function isDay(value: string): boolean {
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}
