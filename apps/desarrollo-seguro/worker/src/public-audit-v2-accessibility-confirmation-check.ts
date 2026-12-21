import type { PublicAuditAccessibilityCheckCodeV1 } from "@desarrolloseguro/core";
import type {
  AccessibilityCheckConfirmationV1,
  AccessibilityConfirmationLoadNumberV1,
  AccessibilityLoadStatesV1,
} from "./public-audit-v2-accessibility-confirmation-types.js";

const LOAD_NUMBERS: readonly AccessibilityConfirmationLoadNumberV1[] = [1, 2, 3];

/**
 * Confirma una comprobación a partir de sus estados por carga (decisión 1 del 2026-12-21):
 * - confirmada si dos cargas evaluadas la detectan como incidencia, aunque haya una no evaluable;
 * - no evaluada si no se confirma y alguna carga es `not_evaluable` o `error`;
 * - no confirmada si alguna carga la detecta, todas son evaluadas y no se repite;
 * - sin incidencia en el resto de casos.
 */
export function confirmAccessibilityCheckV1(
  code: PublicAuditAccessibilityCheckCodeV1,
  loadStates: AccessibilityLoadStatesV1,
): AccessibilityCheckConfirmationV1 {
  const presentStates = LOAD_NUMBERS.flatMap((loadNumber) => {
    const state = loadStates[loadNumber];
    return state === null ? [] : [{ loadNumber, state }];
  });
  const issueLoadNumbers = presentStates
    .filter((item) => item.state === "evaluated_issue")
    .map((item) => item.loadNumber);
  const hasUnevaluableLoad = presentStates.some(
    (item) => item.state === "not_evaluable" || item.state === "error",
  );

  let confirmation: AccessibilityCheckConfirmationV1["confirmation"];
  if (issueLoadNumbers.length >= 2) {
    confirmation = "confirmed_issue";
  } else if (hasUnevaluableLoad) {
    confirmation = "not_evaluated";
  } else if (issueLoadNumbers.length === 1) {
    confirmation = "unconfirmed_issue";
  } else {
    confirmation = "no_issue";
  }

  return { code, confirmation, issueLoadNumbers, loadStates };
}
