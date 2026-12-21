import {
  type PublicAuditAccessibilityCheckCodeV1,
  type PublicAuditAccessibilityLoadResultV1,
  type PublicAuditAccessibilityProfileV1,
} from "@desarrolloseguro/core";
import { AccessibilityConfirmationInputError } from "./public-audit-v2-accessibility-confirmation-error.js";
import type { AccessibilityConfirmationLoadNumberV1 } from "./public-audit-v2-accessibility-confirmation-types.js";

export type AccessibilityLoadIndexV1 = ReadonlyMap<PublicAuditAccessibilityCheckCodeV1, PublicAuditAccessibilityLoadResultV1>;

/**
 * Indexa los resultados de una carga por comprobación. Exige que pertenezcan al perfil y número de carga indicados,
 * que no se repitan y que cubran exactamente las comprobaciones esperadas. Cualquier desvío lanza un error de entrada.
 */
export function indexAccessibilityLoadV1(
  profile: PublicAuditAccessibilityProfileV1,
  loadNumber: AccessibilityConfirmationLoadNumberV1,
  results: readonly PublicAuditAccessibilityLoadResultV1[],
  expectedCodes: readonly PublicAuditAccessibilityCheckCodeV1[],
): AccessibilityLoadIndexV1 {
  const index = new Map<PublicAuditAccessibilityCheckCodeV1, PublicAuditAccessibilityLoadResultV1>();
  for (const result of results) {
    const { evidence } = result;
    if (evidence.profile !== profile) throw new AccessibilityConfirmationInputError("profile_mismatch");
    if (evidence.loadNumber !== loadNumber) throw new AccessibilityConfirmationInputError("load_number_mismatch");
    if (!expectedCodes.includes(evidence.ruleCode)) throw new AccessibilityConfirmationInputError("unexpected_check");
    if (index.has(evidence.ruleCode)) throw new AccessibilityConfirmationInputError("duplicate_check");
    index.set(evidence.ruleCode, result);
  }
  for (const code of expectedCodes) {
    if (!index.has(code)) throw new AccessibilityConfirmationInputError("missing_check");
  }
  return index;
}

/** Resultado de una comprobación dentro de un índice ya validado. Su ausencia es un error de entrada. */
export function resultOfAccessibilityCheckV1(
  index: AccessibilityLoadIndexV1,
  code: PublicAuditAccessibilityCheckCodeV1,
): PublicAuditAccessibilityLoadResultV1 {
  const result = index.get(code);
  if (result === undefined) throw new AccessibilityConfirmationInputError("missing_check");
  return result;
}
