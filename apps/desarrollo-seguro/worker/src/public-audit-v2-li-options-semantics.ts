import { normalizePublicAuditV2ControlName } from "./public-audit-v2-consent-reject-normalize.js";
import type {
  PublicAuditV2LiControlClassification,
  PublicAuditV2LiRawControl,
} from "./public-audit-v2-li-options-types.js";

/**
 * Clasifica un control del panel como opción de interés legítimo (LI) y interpreta su semántica. Función pura, sin
 * catálogo de proveedores ni de finalidades (pieza A, criterio A7).
 *
 * Reglas:
 * - Solo cuenta como LI si el texto de su fila contiene «interés legítimo» (o «legitimate interest»). Un control sin ese
 *   contexto no es una opción LI y se ignora.
 * - Si su etiqueta es una oposición («Me opongo», «Oponerme», «Oponerse»), la semántica es invertida: activado indica
 *   oposición ejercida, es decir, interés legítimo inactivo; desactivado indica interés legítimo activo.
 * - Si su estado no es legible, la clasificación es `unreadable`. Nunca se interpreta como inactivo.
 */

const LEGITIMATE_INTEREST_CONTEXT = /\binteres legitimo\b|\blegitimate interest\b/u;
const OPPOSITION_LABEL = /\bme opongo\b|\boponerme\b|\boponerse\b/u;

export function classifyPublicAuditV2LiControl(control: PublicAuditV2LiRawControl): PublicAuditV2LiControlClassification {
  const context = normalizePublicAuditV2ControlName(control.context);
  if (!LEGITIMATE_INTEREST_CONTEXT.test(context)) return { kind: "not_li_option" };
  if (control.checked === null) return { kind: "unreadable" };

  const label = normalizePublicAuditV2ControlName(control.label);
  if (OPPOSITION_LABEL.test(label)) {
    return { kind: "li_option", semantics: "inverted", state: control.checked ? "inactive" : "active" };
  }
  return { kind: "li_option", semantics: "direct", state: control.checked ? "active" : "inactive" };
}
