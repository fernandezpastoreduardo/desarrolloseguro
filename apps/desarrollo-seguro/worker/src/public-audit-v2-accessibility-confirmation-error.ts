/** Causas cerradas de un error de entrada del módulo de confirmación. Nunca se traducen en «no evaluada». */
export type AccessibilityConfirmationInputErrorCode =
  | "profile_mismatch"
  | "load_number_mismatch"
  | "duplicate_check"
  | "missing_check"
  | "unexpected_check"
  | "missing_third_load"
  | "unexpected_third_load"
  | "issue_without_candidates"
  | "no_confirming_loads";

export class AccessibilityConfirmationInputError extends Error {
  readonly code: AccessibilityConfirmationInputErrorCode;

  constructor(code: AccessibilityConfirmationInputErrorCode) {
    super(`public_audit_v2_accessibility_confirmation_${code}`);
    this.name = "AccessibilityConfirmationInputError";
    this.code = code;
  }
}
