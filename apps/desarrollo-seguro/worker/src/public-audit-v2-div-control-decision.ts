import {
  isPublicAuditV2ConsentControlVisible,
  type PublicAuditV2RejectControlMeasure,
  type PublicAuditV2Viewport,
} from "./public-audit-v2-consent-reject-visibility.js";

/**
 * Decisión pura sobre un control de rechazo sin rol (DIV o SPAN con texto de consentimiento). Criterio acotado por decisión
 * del desarrollador (2026-12-23), documentado en `public-audit-v2-consent-reject-observation.md`:
 *
 * - el texto visible del elemento es exactamente la etiqueta del vocabulario cerrado de rechazo;
 * - el elemento no está dentro de un control semántico (botón, enlace, rol interactivo): ese caso ya lo cubre el árbol AX;
 * - tiene un contenedor de cookies o de diálogo de cookies, y ese contenedor es visible;
 * - el propio elemento supera la misma visibilidad mínima que los controles con rol.
 *
 * Función pura: recibe mediciones ya tomadas en el navegador y no lee la página.
 */

/** Mediciones de un elemento candidato, tomadas en el navegador. Nunca contienen texto de la página. */
export type DivRejectControlFacts = {
  /** El texto visible del elemento coincide exactamente con la etiqueta del vocabulario. */
  textEqualsLabel: boolean;
  /** Hay un ancestro interactivo (botón, enlace o rol interactivo); el árbol AX ya lo cubre. */
  interactiveAncestor: boolean;
  /** `aria-disabled="true"` en el elemento o en un ancestro cercano. */
  disabled: boolean;
  /** Hay un ancestro con marca de cookies (clase o id) o un diálogo que contiene vocabulario de cookies. */
  cookieContainer: boolean;
  /** El contenedor de cookies que se encontró está renderizado y visible. */
  containerVisible: boolean;
  /** Medición del propio elemento; `null` si no tiene caja calculable. */
  measure: PublicAuditV2RejectControlMeasure | null;
};

/** Devuelve true solo si el elemento cumple todas las condiciones del criterio. */
export function isDivRejectControlCandidate(
  facts: DivRejectControlFacts,
  viewport: PublicAuditV2Viewport | null,
): boolean {
  if (!facts.textEqualsLabel || facts.interactiveAncestor || facts.disabled) return false;
  if (!facts.cookieContainer || !facts.containerVisible) return false;
  if (facts.measure === null) return false;
  return isPublicAuditV2ConsentControlVisible(facts.measure, viewport);
}
