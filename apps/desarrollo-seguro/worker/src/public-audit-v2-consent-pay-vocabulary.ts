/**
 * Vocabulario cerrado de los botones de pago del primer paso de un aviso de consentimiento («Pagar y rechazar»). Solo sirve
 * para LEER qué ofrece el aviso y para que el motor NUNCA los pulse: ningún localizador de rechazo los devuelve y el paso de
 * rechazo no los usa. Cada cambio exige decisión expresa (spec `public-audit-v2-consent-first-layer-offer.md`).
 */
import { createPublicAuditV2ControlMatcher, type PublicAuditV2ConsentControlNode } from "./public-audit-v2-consent-control-candidates.js";
import { normalizePublicAuditV2ConsentControlName } from "./public-audit-v2-consent-control-normalize.js";

export const PUBLIC_AUDIT_V2_PAY_CONTROL_NAMES = [
  "Pagar y rechazar",
  "Pagar para rechazar",
  "Rechazar y pagar",
  "Rechazar pagando",
  "Pagar",
  "Pay and reject",
  "Pay to reject",
  "Reject and pay",
  "Pay",
] as const;

const PAY_MATCHER = createPublicAuditV2ControlMatcher(PUBLIC_AUDIT_V2_PAY_CONTROL_NAMES, [], normalizePublicAuditV2ConsentControlName);

/** Nombre completo, o etiqueta anterior al primer «: » (nombre accesible «Etiqueta: descripción»), igual a un nombre de la lista. */
export function isPublicAuditV2PayControlName(text: string): boolean {
  if (PAY_MATCHER.names.has(PAY_MATCHER.normalize(text))) return true;
  const separator = text.indexOf(": ");
  return separator > 0 && PAY_MATCHER.names.has(PAY_MATCHER.normalize(text.slice(0, separator)));
}

export function isPublicAuditV2PayControlNode(node: Pick<PublicAuditV2ConsentControlNode, "text">): boolean {
  return isPublicAuditV2PayControlName(node.text);
}
