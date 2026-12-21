import {
  type PublicAuditAccessibilityCandidateV1,
  type PublicAuditAccessibilityCheckCodeV1,
} from "@desarrolloseguro/core";
import { AccessibilityConfirmationInputError } from "./public-audit-v2-accessibility-confirmation-error.js";
import type { AccessibilityConfirmationLoadNumberV1 } from "./public-audit-v2-accessibility-confirmation-types.js";

/** Carga que detecta la incidencia, con sus candidatos. */
export type AccessibilityIssueLoadV1 = {
  loadNumber: AccessibilityConfirmationLoadNumberV1;
  candidates: readonly PublicAuditAccessibilityCandidateV1[];
};

/** Claves de recuento por comprobación, en el orden de los textos aprobados. Coinciden con el parser de core. */
const COUNT_KEYS_BY_CHECK: Readonly<Record<PublicAuditAccessibilityCheckCodeV1, readonly string[]>> = {
  language_not_declared: [],
  page_title_missing: [],
  image_text_alternative_missing: ["images"],
  form_field_name_missing: ["fields"],
  link_or_button_name_missing: ["links", "buttons"],
  viewport_zoom_restricted: [],
};

/**
 * Recuento publicado de una incidencia confirmada (decisión 2 del 2026-12-21): el menor total entre las cargas que la
 * detectan, con su recuento completo. Empate: la carga de número más bajo. Sin claves, no hay recuento (null).
 */
export function recountConfirmedAccessibilityIssueV1(
  code: PublicAuditAccessibilityCheckCodeV1,
  issueLoads: readonly AccessibilityIssueLoadV1[],
): Record<string, number> | null {
  if (COUNT_KEYS_BY_CHECK[code].length === 0) return null;
  if (issueLoads.length === 0) throw new AccessibilityConfirmationInputError("no_confirming_loads");

  const ordered = [...issueLoads].sort((a, b) => a.loadNumber - b.loadNumber);
  let best: { total: number; counts: Record<string, number> } | null = null;
  for (const load of ordered) {
    const counts = countsOfCandidates(code, load.candidates);
    const total = Object.values(counts).reduce((sum, value) => sum + value, 0);
    if (total < 1) throw new AccessibilityConfirmationInputError("issue_without_candidates");
    if (best === null || total < best.total) best = { total, counts };
  }
  if (best === null) throw new AccessibilityConfirmationInputError("no_confirming_loads");
  return best.counts;
}

/** Cuenta los candidatos de una carga. Enlaces son los `a`; el resto de candidatos de enlace o botón son botones. */
function countsOfCandidates(
  code: PublicAuditAccessibilityCheckCodeV1,
  candidates: readonly PublicAuditAccessibilityCandidateV1[],
): Record<string, number> {
  if (code === "image_text_alternative_missing") return { images: candidates.length };
  if (code === "form_field_name_missing") return { fields: candidates.length };
  const links = candidates.filter((candidate) => candidate.element.tag === "a").length;
  return { links, buttons: candidates.length - links };
}
