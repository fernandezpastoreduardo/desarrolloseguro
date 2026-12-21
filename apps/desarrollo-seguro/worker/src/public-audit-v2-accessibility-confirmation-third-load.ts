import {
  PUBLIC_AUDIT_ACCESSIBILITY_CHECK_CODES_V1,
  type PublicAuditAccessibilityCheckCodeV1,
} from "@desarrolloseguro/core";
import {
  type AccessibilityLoadIndexV1,
  resultOfAccessibilityCheckV1,
} from "./public-audit-v2-accessibility-confirmation-loads.js";

/**
 * Comprobaciones que necesitan tercera carga: aquellas en las que exactamente una de las dos primeras cargas detecta
 * incidencia (decisión 1 del 2026-12-21). Si ambas la detectan, ya está confirmada; si ninguna, no hay candidato.
 */
export function planAccessibilityThirdLoadChecksV1(
  first: AccessibilityLoadIndexV1,
  second: AccessibilityLoadIndexV1,
): PublicAuditAccessibilityCheckCodeV1[] {
  return PUBLIC_AUDIT_ACCESSIBILITY_CHECK_CODES_V1.filter((code) =>
    isIssueState(resultOfAccessibilityCheckV1(first, code).state) !==
    isIssueState(resultOfAccessibilityCheckV1(second, code).state),
  );
}

function isIssueState(state: string): boolean {
  return state === "evaluated_issue";
}
