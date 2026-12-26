/**
 * Comprobación `viewport_zoom_restricted` (WCAG 2.2 1.4.4, AA). Metaetiqueta `viewport` con `user-scalable=no` o con
 * `maximum-scale` menor de 2. Es un indicio: el resultado se publica como «potencialmente restrictivo», nunca como
 * incumplimiento. Sin metaetiqueta `viewport`, o sin atributo `content`, no hay indicio y la comprobación pasa.
 *
 * Lectura del atributo `content`, como el navegador: pares `clave=valor` separados por comas o punto y coma, claves sin
 * distinguir mayúsculas, espacios alrededor ignorados. Si una clave aparece varias veces, gana la última.
 * `user-scalable=0` equivale a `no`; una `maximum-scale` negativa se ignora.
 */
import { candidateForElementV1 } from "./public-audit-v2-accessibility-check-candidate.js";
import {
  blockedOutcome,
  evaluatedIssueOutcome,
  evaluatedPassOutcome,
  type PublicAuditAccessibilityCheckOutcomeV1,
} from "./public-audit-v2-accessibility-check-outcome.js";
import { attributeValueV1 } from "./public-audit-v2-accessibility-check-element.js";
import type { PublicAuditAccessibilityViewportCheckInputV1 } from "./public-audit-v2-accessibility-check-input.js";

/** Escala máxima por debajo de la cual el zoom se considera restringido (spec, «Las seis comprobaciones»). */
const RESTRICTIVE_MAXIMUM_SCALE = 2;

export function checkPublicAuditV2AccessibilityViewportZoom(
  input: PublicAuditAccessibilityViewportCheckInputV1,
): PublicAuditAccessibilityCheckOutcomeV1 {
  if (input.observation.status === "blocked") return blockedOutcome(input.observation.reasonCode);
  const content = input.viewportMeta === null ? undefined : attributeValueV1(input.viewportMeta, "content");
  if (input.viewportMeta === null || content === undefined || !isRestrictiveViewport(content)) {
    return evaluatedPassOutcome();
  }
  return evaluatedIssueOutcome("viewport_zoom_restricted", [candidateForElementV1(input.viewportMeta)], null);
}

function isRestrictiveViewport(content: string): boolean {
  const declarations = parseViewportDeclarations(content);
  const userScalable = declarations.get("user-scalable")?.toLowerCase();
  if (userScalable === "no" || userScalable === "0") return true;
  const maximumScale = declarations.get("maximum-scale");
  if (maximumScale === undefined || maximumScale === "") return false;
  const value = Number(maximumScale);
  return Number.isFinite(value) && value >= 0 && value < RESTRICTIVE_MAXIMUM_SCALE;
}

function parseViewportDeclarations(content: string): Map<string, string> {
  const declarations = new Map<string, string>();
  for (const part of content.split(/[,;]/u)) {
    const separator = part.indexOf("=");
    if (separator === -1) continue;
    const key = part.slice(0, separator).trim().toLowerCase();
    declarations.set(key, part.slice(separator + 1).trim());
  }
  return declarations;
}
