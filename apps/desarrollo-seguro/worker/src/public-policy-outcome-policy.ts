export type PublicPolicyOutcomeStatus = "pass" | "fail" | "unknown";
export type PublicPolicyOutcomeReason =
  | "disclosure_found"
  | "disclosure_missing"
  | "access_denied"
  | "policy_page_unavailable"
  | "auditor_error"
  | "budget_exhausted";

export function resolvePublicPolicyOutcome(input: {
  accessDeniedPages: number;
  unavailablePages: number;
  budgetExhausted: boolean;
  auditorError: boolean;
  callerAborted: boolean;
  providersCount: number;
  providersWithPurposeCount: number;
  purposesCount: number;
}): { status: PublicPolicyOutcomeStatus; reasonCode: PublicPolicyOutcomeReason } {
  if (input.accessDeniedPages > 0) return { status: "fail", reasonCode: "access_denied" };
  if (input.unavailablePages > 0) return { status: "fail", reasonCode: "policy_page_unavailable" };
  if (input.budgetExhausted) return { status: "unknown", reasonCode: "budget_exhausted" };
  if (input.auditorError || input.callerAborted) return { status: "unknown", reasonCode: "auditor_error" };
  if (
    input.providersCount > 0 &&
    input.providersWithPurposeCount === input.providersCount &&
    input.purposesCount > 0
  ) return { status: "pass", reasonCode: "disclosure_found" };
  return { status: "fail", reasonCode: "disclosure_missing" };
}
